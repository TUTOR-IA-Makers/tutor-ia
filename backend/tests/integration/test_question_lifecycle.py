"""The question lifecycle over HTTP and through the pipeline. See docs/adr/0015.

Each request builds its own store from settings, so every read here goes back to
what was persisted, not to an object still held in memory.
"""

from datetime import datetime
from pathlib import Path

import pytest
from fastapi.testclient import TestClient
from httpx import Response

from codeexpert.domain import Constraints, QuestionState
from codeexpert.errors import CompilationError, ExecutionError
from codeexpert.generation import create_question, generate_testcases
from codeexpert.settings import get_settings
from codeexpert.store import LocalFilesystemStore
from codeexpert.workspace import TESTCASES, RunWorkspace
from tests.conftest import FakeLLM, FakeRunner

pytestmark = pytest.mark.integration

# Uses the `if` the default draft requires, so the scope check passes first time.
SOLUTION_SOURCE = "int main(void) { if (1) return 0; return 1; }"
INPUTS_RESPONSE = '[{"entrada": "1\\n2\\n", "categoria": "tipico"}, {"entrada": "10\\n20\\n", "categoria": "limite"}]'
APPROVER = {"approved_by": "Profa. Ana Lima"}


def _generate(client: TestClient, statement_response: str) -> str:
    """Run the four generation steps, leaving the question one step from complete."""
    client.fake_llm._responses.extend([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    run_id = client.post("/gen_statement", json={}).json()["run_id"]
    assert client.post("/gen_code", json={"run_id": run_id}).status_code == 200
    assert client.post("/gen_inputs", json={"run_id": run_id, "qty": 2}).status_code == 200
    assert client.post("/gen_testcases", json={"run_id": run_id}).status_code == 200
    return run_id


def _complete(client: TestClient, statement_response: str) -> str:
    """Run step 5: the run is completed, and its XML refused until it is approved."""
    run_id = _generate(client, statement_response)
    response = client.post("/export_moodle_xml_question", json={"run_id": run_id})
    assert response.status_code == 409
    assert "Only APROVADA questions can be exported" in response.json()["detail"]
    return run_id


def _failed(client: TestClient, statement_response: str) -> str:
    client.fake_runner.fail_compile = "solution.c:1: error: expected ';'"
    client.fake_llm._responses.extend([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    response = client.post("/create_question", json={"qty": 2})
    assert response.status_code == 422
    client.fake_runner.fail_compile = None
    return response.json()["run_id"]


def _review(client: TestClient, run_id: str, action: str) -> Response:
    """Approve or reject. Only approving names a responsible teacher."""
    body = APPROVER if action == "approve" else None
    return client.post(f"/questions/{run_id}/{action}", json=body)


def _state_on_disk(run_id: str) -> QuestionState:
    """Read the state with a fresh store, the way another process would."""
    return LocalFilesystemStore(get_settings().workspace_root).get_state(run_id)


# ── The valid path ────────────────────────────────────────────────────────────


def test_a_question_is_gerando_until_step_5_then_gerada(
    client: TestClient, statement_response: str
) -> None:
    run_id = _generate(client, statement_response)
    assert _state_on_disk(run_id) is QuestionState.GERANDO

    client.post("/export_moodle_xml_question", json={"run_id": run_id})

    body = client.get(f"/questions/{run_id}").json()
    assert body["state"] == "GERADA"


def test_approving_records_who_and_when_and_survives_a_fresh_read(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)

    response = client.post(f"/questions/{run_id}/approve", json=APPROVER)

    assert response.status_code == 200
    body = response.json()
    assert body["run_id"] == run_id
    assert body["state"] == "APROVADA"
    assert body["reviewed"] is True
    assert body["approved_by"] == "Profa. Ana Lima"
    assert datetime.fromisoformat(body["approved_at"]).tzinfo is not None
    # Each request builds its own store, so this reads what was persisted.
    detail = client.get(f"/questions/{run_id}").json()
    assert detail["state"] == "APROVADA"
    assert detail["metadata"]["reviewed"] is True
    assert detail["metadata"]["approved_by"] == body["approved_by"]
    assert detail["metadata"]["approved_at"] == body["approved_at"]


def test_approving_twice_keeps_the_first_record(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)
    first = client.post(f"/questions/{run_id}/approve", json=APPROVER).json()

    again = client.post(f"/questions/{run_id}/approve", json={"approved_by": "Prof. Outro"})

    assert again.status_code == 200
    assert again.json() == first
    assert client.get(f"/questions/{run_id}").json()["metadata"]["approved_by"] == (
        "Profa. Ana Lima"
    )


@pytest.mark.parametrize("body", [None, {}, {"approved_by": ""}, {"approved_by": "   "}])
def test_approving_without_a_responsible_teacher_is_422(
    client: TestClient, statement_response: str, body: dict | None
) -> None:
    run_id = _complete(client, statement_response)

    assert client.post(f"/questions/{run_id}/approve", json=body).status_code == 422
    assert _state_on_disk(run_id) is QuestionState.GERADA


def test_the_approvers_name_is_stored_trimmed(client: TestClient, statement_response: str) -> None:
    run_id = _complete(client, statement_response)
    body = client.post(f"/questions/{run_id}/approve", json={"approved_by": "  Ana  "}).json()
    assert body["approved_by"] == "Ana"


def test_a_question_nobody_approved_has_no_approval_record(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)
    _review(client, run_id, "reject")

    metadata = client.get(f"/questions/{run_id}").json()["metadata"]

    assert metadata["reviewed"] is False
    assert metadata["approved_by"] is None
    assert metadata["approved_at"] is None


def test_rejecting_a_gerada_question_is_persisted(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)

    assert client.post(f"/questions/{run_id}/reject").json()["state"] == "REJEITADA"
    assert client.get(f"/questions/{run_id}").json()["state"] == "REJEITADA"


def test_create_question_reports_the_state(client: TestClient, statement_response: str) -> None:
    client.fake_llm._responses.extend([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    body = client.post("/create_question", json={"qty": 2}).json()
    assert body["state"] == "GERADA"


# ── Refused transitions are 409, and change nothing ───────────────────────────


def test_approving_a_question_that_failed_verification_is_409(
    client: TestClient, statement_response: str
) -> None:
    run_id = _failed(client, statement_response)
    assert _state_on_disk(run_id) is QuestionState.FALHOU_VERIFICACAO

    response = client.post(f"/questions/{run_id}/approve", json=APPROVER)

    assert response.status_code == 409
    assert "failed verification cannot be approved" in response.json()["detail"]
    assert _state_on_disk(run_id) is QuestionState.FALHOU_VERIFICACAO
    store = LocalFilesystemStore(get_settings().workspace_root)
    metadata = RunWorkspace.open(store, run_id).read_metadata()
    assert metadata.approved_by is None
    assert metadata.reviewed is False


def test_a_question_that_failed_verification_can_be_rejected(
    client: TestClient, statement_response: str
) -> None:
    run_id = _failed(client, statement_response)
    response = client.post(f"/questions/{run_id}/reject")
    assert response.status_code == 200
    assert response.json()["state"] == "REJEITADA"


def test_approving_a_question_still_in_generation_is_409(
    client: TestClient, statement_response: str
) -> None:
    run_id = _generate(client, statement_response)

    response = client.post(f"/questions/{run_id}/approve", json=APPROVER)

    assert response.status_code == 409
    assert "is GERANDO and cannot become APROVADA" in response.json()["detail"]
    assert _state_on_disk(run_id) is QuestionState.GERANDO


@pytest.mark.parametrize(
    ("first", "second"),
    [("approve", "reject"), ("reject", "approve"), ("reject", "reject")],
)
def test_a_reviewed_question_is_final(
    client: TestClient, statement_response: str, first: str, second: str
) -> None:
    run_id = _complete(client, statement_response)
    final = _review(client, run_id, first).json()["state"]

    response = _review(client, run_id, second)

    assert response.status_code == 409
    assert f"{final} is final" in response.json()["detail"]
    assert client.get(f"/questions/{run_id}").json()["state"] == final


def test_reviewing_an_unknown_question_is_404(client: TestClient) -> None:
    assert (
        client.post("/questions/20260918T120000Z-deadbeef/approve", json=APPROVER).status_code
        == 404
    )
    assert client.post("/questions/not-a-run-id/reject").status_code == 404


# ── What the pipeline does to the state ───────────────────────────────────────


def test_a_timeout_also_fails_verification(
    workspace: RunWorkspace, statement_response: str
) -> None:
    llm = FakeLLM([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    with pytest.raises(ExecutionError):
        create_question(workspace, Constraints(), 2, llm, FakeRunner(timeout_on="1\n2\n"))
    assert workspace.state is QuestionState.FALHOU_VERIFICACAO


def test_retrying_verification_returns_to_generation_and_can_succeed(
    workspace: RunWorkspace, statement_response: str
) -> None:
    llm = FakeLLM([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    with pytest.raises(CompilationError):
        create_question(workspace, Constraints(), 2, llm, FakeRunner(fail_compile="boom"))
    assert workspace.state is QuestionState.FALHOU_VERIFICACAO

    generate_testcases(workspace, FakeRunner())
    assert workspace.state is QuestionState.GERANDO

    workspace.complete()
    assert workspace.state is QuestionState.GERADA


class _NoCompiler(FakeRunner):
    def compile(self, source: Path, binary: Path) -> None:
        raise ExecutionError("'gcc' was not found on PATH.")


def test_a_missing_compiler_is_not_the_questions_fault(
    workspace: RunWorkspace, statement_response: str
) -> None:
    llm = FakeLLM([statement_response, SOLUTION_SOURCE, INPUTS_RESPONSE])
    with pytest.raises(ExecutionError):
        create_question(workspace, Constraints(), 2, llm, _NoCompiler())
    assert workspace.state is QuestionState.GERANDO


def test_finishing_step_5_again_keeps_the_review_and_gives_the_xml(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)
    client.post(f"/questions/{run_id}/approve", json=APPROVER)

    response = client.post("/export_moodle_xml_question", json={"run_id": run_id})

    assert response.status_code == 200
    assert "<quiz>" in response.json()["xml"]
    assert client.get(f"/questions/{run_id}").json()["state"] == "APROVADA"


# ── Approval needs a public and a private test case (G1-4) ────────────────────


@pytest.mark.parametrize(("only", "missing"), [("publico", "privado"), ("privado", "publico")])
def test_approving_without_one_public_and_one_private_case_is_409(
    client: TestClient, statement_response: str, only: str, missing: str
) -> None:
    run_id = _complete(client, statement_response)
    workspace = RunWorkspace.open(LocalFilesystemStore(get_settings().workspace_root), run_id)
    cases = workspace.read_json(TESTCASES)["testcases"]
    workspace.write_json(TESTCASES, {"testcases": [{**c, "visibility": only} for c in cases]})

    response = client.post(f"/questions/{run_id}/approve", json=APPROVER)

    assert response.status_code == 409
    assert response.json()["detail"] == (
        f"Question '{run_id}' cannot be approved: it needs at least one publico and one "
        f"privado test case, and has no {missing} case. Change the visibility of a case first."
    )
    assert _state_on_disk(run_id) is QuestionState.GERADA


def test_generated_cases_are_one_public_and_one_private_so_approval_passes(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)

    cases = client.get(f"/questions/{run_id}").json()["testcases"]

    assert [case["visibility"] for case in cases] == ["publico", "privado"]
    assert [case["category"] for case in cases] == ["tipico", "limite"]
    assert client.post(f"/questions/{run_id}/approve", json=APPROVER).status_code == 200


def test_a_failed_reverification_of_a_reviewed_question_keeps_its_state(
    client: TestClient, statement_response: str
) -> None:
    run_id = _complete(client, statement_response)
    client.post(f"/questions/{run_id}/approve", json=APPROVER)

    client.fake_runner.fail_compile = "boom"
    assert client.post("/gen_testcases", json={"run_id": run_id}).status_code == 422
    assert _state_on_disk(run_id) is QuestionState.APROVADA
