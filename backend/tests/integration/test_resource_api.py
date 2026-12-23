"""The resource API the web client calls: POST → 202 → poll → read.

Starlette's TestClient runs background tasks before `post()` returns, so the
first poll already sees the finished job. The loop is kept anyway: it is the
client's contract, and it must terminate.
"""

import pytest

from codeexpert.domain import QuestionState
from codeexpert.errors import LLMError
from codeexpert.execution import RunOutcome, get_code_runner
from codeexpert.generation.job import start_job
from codeexpert.llm import get_llm_client
from codeexpert.store import LocalFilesystemStore
from codeexpert.workspace import DRAFT, RunWorkspace
from tests.conftest import TEST_TEACHER

pytestmark = pytest.mark.integration

# Uses the `if` the default draft requires, so the scope check passes first time.
SOLUTION_SOURCE = "int main(void) { if (1) return 0; return 1; }"
INPUTS = '[{"entrada": "1\\n2\\n", "categoria": "tipico"}, {"entrada": "3\\n4\\n", "categoria": "limite"}]'

DRAFT_BODY = {
    "content_id": "condicionais",
    "difficulty_min": 1200,
    "difficulty_max": 1600,
    "test_case_count": 2,
    "test_case_hints": None,
    "context": "Tarifa de estacionamento",
    "structures": {"required": ["if"], "allowed": ["else"], "forbidden": ["for"]},
}


def _poll(client, question_id: str, attempts: int = 10) -> dict:
    for _ in range(attempts):
        body = client.get(f"/api/v1/questions/{question_id}/generation").json()
        if body["status"] != "GERANDO":
            return body
    raise AssertionError(f"Generation of {question_id} never finished")


def _create(client) -> str:
    response = client.post("/api/v1/questions", json=DRAFT_BODY)
    assert response.status_code == 202
    return response.json()["id"]


class TestSuccess:
    @pytest.fixture
    def question_id(self, client, statement_response) -> str:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        return _create(client)

    def test_generation_finishes_as_generated(self, client, question_id) -> None:
        generation = _poll(client, question_id)
        job = generation.pop("job")

        assert generation == {
            "question_id": question_id,
            "run_id": question_id,
            "status": "GERADA",
            "completed_steps": 5,
            "failure_reason": None,
        }
        assert job["state"] == "CONCLUIDO"

    def test_question_carries_the_executed_test_cases(self, client, question_id) -> None:
        _poll(client, question_id)
        body = client.get(f"/api/v1/questions/{question_id}").json()

        assert body["status"] == "GERADA"
        assert body["title"] == "Soma de dois numeros"
        assert body["solution"] == SOLUTION_SOURCE
        # Rule 4: the expected output is what running the solution printed.
        assert body["test_cases"] == [
            {
                "id": "caso-1",
                "input": "1\n2\n",
                "expected_output": "out:1\n2\n",
                "actual_output": "out:1\n2\n",
                "passed": True,
                "time_ms": None,
                # G2-5: classified by gen_inputs; the positional default makes it public.
                "category": "tipico",
                "visibility": "publico",
            },
            {
                "id": "caso-2",
                "input": "3\n4\n",
                "expected_output": "out:3\n4\n",
                "actual_output": "out:3\n4\n",
                "passed": True,
                "time_ms": None,
                "category": "limite",
                "visibility": "privado",
            },
        ]
        assert body["test_case_count"] == 2

    def test_running_the_cases_fills_obtained_output_and_result(self, client, question_id) -> None:
        _poll(client, question_id)

        response = client.post(f"/api/v1/questions/{question_id}/test-runs")

        assert response.status_code == 200
        body = response.json()
        assert body["status"] == "GERADA"
        assert [(c["actual_output"], c["passed"]) for c in body["test_cases"]] == [
            ("out:1\n2\n", True),
            ("out:3\n4\n", True),
        ]
        # The result is kept: the next read shows it without running anything.
        again = client.get(f"/api/v1/questions/{question_id}").json()
        assert [c["passed"] for c in again["test_cases"]] == [True, True]

    def test_each_case_says_how_long_it_ran(self, client, question_id) -> None:
        _poll(client, question_id)
        client.fake_runner.run = lambda binary, stdin: RunOutcome(
            f"out:{stdin.strip()}\n", "", 0, timed_out=False, truncated=False, elapsed_ms=3.6
        )

        body = client.post(f"/api/v1/questions/{question_id}/test-runs").json()

        assert [c["time_ms"] for c in body["test_cases"]] == [4, 4]

    def test_a_case_whose_output_changed_fails(self, client, question_id) -> None:
        _poll(client, question_id)
        # The solution on disk no longer prints what was recorded.
        client.fake_runner.run = lambda binary, stdin: RunOutcome(
            "other\n", "", 0, timed_out=False, truncated=False
        )

        body = client.post(f"/api/v1/questions/{question_id}/test-runs").json()

        assert [c["passed"] for c in body["test_cases"]] == [False, False]
        assert body["test_cases"][0]["actual_output"] == "other\n"
        # The expected output stays what the first execution produced (rule 4).
        assert body["test_cases"][0]["expected_output"] == "out:1\n2\n"

    def test_generation_already_runs_the_cases(self, client, question_id) -> None:
        _poll(client, question_id)
        body = client.get(f"/api/v1/questions/{question_id}").json()
        assert [c["passed"] for c in body["test_cases"]] == [True, True]

    def test_question_echoes_the_draft_and_invents_nothing(self, client, question_id) -> None:
        _poll(client, question_id)
        body = client.get(f"/api/v1/questions/{question_id}").json()

        assert body["content_id"] == "condicionais"
        assert (body["difficulty_min"], body["difficulty_max"]) == (1200, 1600)
        assert body["description"] == "Tarifa de estacionamento"
        assert body["structures"] == DRAFT_BODY["structures"]
        # The verdict is the scope check's (tests/integration/test_scope_check.py).
        assert {check["structure_id"] for check in body["constraints"]} >= {"if", "for"}
        assert body["compilation"] is None
        assert body["statement"] == {
            "text": "Leia dois numeros inteiros e escreva a soma.",
            "input": "Dois inteiros, um por linha.",
            "output": "A soma dos dois.",
            "example": None,
        }
        assert body["failure_reason"] is None

    def test_constraints_from_the_draft_reach_the_run(
        self, client, question_id, isolated_settings
    ) -> None:
        _poll(client, question_id)
        store = LocalFilesystemStore(isolated_settings.workspace_root)
        metadata = RunWorkspace.open(store, question_id).read_metadata()

        assert metadata.constraints is not None
        assert metadata.constraints.axis == "controle de fluxo"
        assert metadata.constraints.difficulty == "medio"
        # Exactly the draft's lists: no group filled in (ADR-0025).
        assert metadata.constraints.required == DRAFT_BODY["structures"]["required"]
        assert metadata.constraints.forbidden == DRAFT_BODY["structures"]["forbidden"]
        assert metadata.input_quantity == 2

    def test_the_rpc_route_still_serves_the_same_run(self, client, question_id) -> None:
        _poll(client, question_id)
        assert client.get(f"/questions/{question_id}").status_code == 200

    @pytest.mark.parametrize(
        ("action", "state"), [("approve", "APROVADA"), ("reject", "REJEITADA")]
    )
    def test_a_review_shows_in_the_resource_api(self, client, question_id, action, state) -> None:
        # The status is the lifecycle state (ADR-0015), not something this API
        # works out on its own: a reviewed question must not read as GERADA.
        _poll(client, question_id)
        body = {"approved_by": "Profa. Ana Lima"} if action == "approve" else None
        assert client.post(f"/questions/{question_id}/{action}", json=body).status_code == 200

        generation = client.get(f"/api/v1/questions/{question_id}/generation").json()
        question = client.get(f"/api/v1/questions/{question_id}").json()

        assert generation["status"] == state
        assert generation["completed_steps"] == 5
        assert question["status"] == state

    def test_a_generated_question_has_no_approval_yet(self, client, question_id) -> None:
        _poll(client, question_id)
        question = client.get(f"/api/v1/questions/{question_id}").json()
        assert question["reviewed"] is False
        assert question["approved_by"] is None
        assert question["approved_at"] is None

    def test_approve_answers_with_the_whole_question(self, client, question_id) -> None:
        # The review screen replaces its copy of the question with this response.
        _poll(client, question_id)

        response = client.post(f"/api/v1/questions/{question_id}/approve")

        assert response.status_code == 200
        body = response.json()
        assert body["id"] == question_id
        assert body["status"] == "APROVADA"
        assert body["reviewed"] is True
        assert body["approved_by"] == TEST_TEACHER.name
        assert body["approved_at"] is not None
        assert body["test_case_count"] == 2
        assert client.get(f"/api/v1/questions/{question_id}").json() == body

    def test_approving_again_through_v1_keeps_the_first_record(self, client, question_id) -> None:
        _poll(client, question_id)
        route = f"/api/v1/questions/{question_id}/approve"
        first = client.post(route, json={"approved_by": "Profa. Ana Lima"}).json()

        again = client.post(route, json={"approved_by": "Prof. Outro"})

        assert again.status_code == 200
        assert again.json() == first

    def test_the_approver_comes_from_the_session_not_the_body(self, client, question_id) -> None:
        _poll(client, question_id)
        response = client.post(
            f"/api/v1/questions/{question_id}/approve", json={"approved_by": "Outra Pessoa"}
        )
        assert response.json()["approved_by"] == TEST_TEACHER.name


class TestFailure:
    def test_compilation_failure_is_reported_not_generated(
        self, client, statement_response, isolated_settings
    ) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        client.fake_runner.fail_compile = "solution.c:1:1: error: boom"
        question_id = _create(client)

        generation = _poll(client, question_id)

        assert generation["status"] == "FALHOU_VERIFICACAO"
        assert generation["completed_steps"] == 3
        assert generation["failure_reason"] == (
            "A solução gerada não compilou. Gere a questão de novo."
        )
        store = LocalFilesystemStore(isolated_settings.workspace_root)
        assert not store.is_complete(question_id)
        # The same state the review routes see, so it cannot be approved.
        assert store.get_state(question_id) is QuestionState.FALHOU_VERIFICACAO

    def test_failed_question_is_readable_with_its_reason(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        client.fake_runner.fail_compile = "solution.c:1:1: error: boom"
        question_id = _create(client)
        _poll(client, question_id)

        body = client.get(f"/api/v1/questions/{question_id}").json()

        assert body["status"] == "FALHOU_VERIFICACAO"
        assert body["test_cases"] == []
        assert body["solution"] == SOLUTION_SOURCE
        assert "não compilou" in body["failure_reason"]

    def test_failure_reason_has_no_internal_detail(self, client) -> None:
        class BrokenLLM:
            def complete(self, **_: object) -> str:
                raise LLMError("provider exploded with sk-XXXX in the body")

        client.app.dependency_overrides[get_llm_client] = BrokenLLM
        question_id = _create(client)

        generation = _poll(client, question_id)

        assert generation["status"] == "FALHOU_VERIFICACAO"
        assert generation["completed_steps"] == 0
        assert "exploded" not in generation["failure_reason"]
        assert "Traceback" not in generation["failure_reason"]

    def test_a_failure_before_verification_cannot_be_approved(self, client) -> None:
        # Stopped at step 1: the lifecycle has no state for this (the job's FALHOU
        # is not a question state, ADR-0017), so the store keeps GERANDO and the
        # API reports the failure. Either way, approving is refused.
        class BrokenLLM:
            def complete(self, **_: object) -> str:
                raise LLMError("provider down")

        client.app.dependency_overrides[get_llm_client] = BrokenLLM
        question_id = _create(client)
        _poll(client, question_id)

        approve = f"/questions/{question_id}/approve"
        assert client.post(approve, json={"approved_by": "Ana"}).status_code == 409
        assert client.post(f"/api/v1{approve}", json={"approved_by": "Ana"}).status_code == 409

    def test_an_unexpected_error_still_ends_the_generation(
        self, client, statement_response
    ) -> None:
        class CrashingRunner:
            def compile(self, *_: object) -> None:
                raise RuntimeError("not a CodeExpertError")

        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        client.app.dependency_overrides[get_code_runner] = CrashingRunner
        question_id = _create(client)

        generation = _poll(client, question_id)

        assert generation["status"] == "FALHOU_VERIFICACAO"
        assert generation["failure_reason"] == (
            "A geração parou antes de terminar. Gere a questão de novo."
        )


class TestWhileGenerating:
    def test_a_started_question_reads_as_generating(self, client, isolated_settings) -> None:
        # What a poll sees between the 202 and the end of the job.
        store = LocalFilesystemStore(isolated_settings.workspace_root)
        workspace = RunWorkspace.create(store)
        start_job(workspace)
        workspace.write_json(DRAFT, DRAFT_BODY)

        generation = client.get(f"/api/v1/questions/{workspace.run_id}/generation").json()
        question = client.get(f"/api/v1/questions/{workspace.run_id}").json()

        assert generation["status"] == "GERANDO"
        assert generation["completed_steps"] == 0
        assert generation["job"]["state"] == "EM_ANDAMENTO"
        assert question["status"] == "GERANDO"
        assert question["solution"] is None
        assert question["test_cases"] == []
        assert question["test_case_count"] == 2


class TestRejections:
    @pytest.mark.parametrize(
        "change",
        [
            {"content_id": "nao-existe"},
            {"difficulty_min": 2000, "difficulty_max": 1000},
            {"test_case_count": 0},
            {"structures": {"required": ["if"], "allowed": [], "forbidden": ["if"]}},
            {"structures": {"required": ["lacos"], "allowed": [], "forbidden": []}},
        ],
        ids=["content", "difficulty", "count", "conflict", "structure"],
    )
    def test_invalid_draft_is_422_and_starts_nothing(
        self, client, change, isolated_settings
    ) -> None:
        response = client.post("/api/v1/questions", json={**DRAFT_BODY, **change})

        assert response.status_code == 422
        assert client.fake_llm.calls == []
        root = isolated_settings.workspace_root
        assert not root.exists() or not any(root.iterdir())

    def test_unknown_question_is_404(self, client) -> None:
        assert client.get("/api/v1/questions/20260101T000000Z-00000000").status_code == 404
        assert (
            client.get("/api/v1/questions/20260101T000000Z-00000000/generation").status_code == 404
        )

    def test_malformed_id_is_404(self, client) -> None:
        assert client.get("/api/v1/questions/..%2F..%2Fetc").status_code == 404

    def test_a_run_started_by_the_rpc_routes_is_not_a_question(
        self, client, statement_response
    ) -> None:
        client.fake_llm._responses = [statement_response]
        run_id = client.post("/gen_statement", json={}).json()["run_id"]

        assert client.get(f"/api/v1/questions/{run_id}").status_code == 404
        assert client.get(f"/api/v1/questions/{run_id}/generation").status_code == 404


class TestReviewActions:
    @pytest.fixture
    def generated(self, client, statement_response) -> str:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        question_id = _create(client)
        _poll(client, question_id)
        return question_id

    def test_reject_answers_with_the_whole_question(self, client, generated) -> None:
        response = client.post(f"/api/v1/questions/{generated}/reject")

        assert response.status_code == 200
        assert response.json()["status"] == "REJEITADA"

    def test_rejecting_an_approved_question_is_409(self, client, generated) -> None:
        client.post(f"/api/v1/questions/{generated}/approve", json={"approved_by": "Profa. Ana"})

        assert client.post(f"/api/v1/questions/{generated}/reject").status_code == 409

    def test_regenerate_starts_a_new_question_from_the_same_draft(
        self, client, generated, statement_response
    ) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]

        response = client.post(f"/api/v1/questions/{generated}/regenerate")

        assert response.status_code == 202
        new_id = response.json()["id"]
        assert new_id != generated
        assert _poll(client, new_id)["status"] == "GERADA"
        old = client.get(f"/api/v1/questions/{generated}").json()
        new = client.get(f"/api/v1/questions/{new_id}").json()
        assert old["status"] == "GERADA"
        assert new["structures"] == old["structures"] == DRAFT_BODY["structures"]
        assert new["description"] == DRAFT_BODY["context"]

    def test_regenerate_while_generating_is_409(self, client, isolated_settings) -> None:
        store = LocalFilesystemStore(isolated_settings.workspace_root)
        workspace = RunWorkspace.create(store)
        start_job(workspace)
        workspace.write_json(DRAFT, DRAFT_BODY)

        response = client.post(f"/api/v1/questions/{workspace.run_id}/regenerate")

        assert response.status_code == 409

    def test_edit_keeps_the_title_and_splits_the_parts(self, client, generated) -> None:
        edit = {"text": "Leia dois inteiros.\n\nSome.", "input": "A e B.", "output": "A + B."}

        response = client.patch(f"/api/v1/questions/{generated}/statement", json=edit)

        assert response.status_code == 200
        body = response.json()
        assert body["title"] == "Soma de dois numeros"
        assert body["statement"] == {**edit, "example": None}
        assert client.get(f"/api/v1/questions/{generated}").json() == body

    def test_blank_edit_is_422(self, client, generated) -> None:
        route = f"/api/v1/questions/{generated}/statement"
        assert client.patch(route, json={"text": "   "}).status_code == 422

    def test_an_approved_statement_cannot_be_edited(self, client, generated) -> None:
        client.post(f"/api/v1/questions/{generated}/approve", json={"approved_by": "Profa. Ana"})

        response = client.patch(f"/api/v1/questions/{generated}/statement", json={"text": "Novo."})

        assert response.status_code == 409

    def test_export_sends_one_file_with_the_approved_questions(
        self, client, generated, statement_response
    ) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        second = _create(client)
        _poll(client, second)
        for question_id in (generated, second):
            client.post(
                f"/api/v1/questions/{question_id}/approve", json={"approved_by": "Profa. Ana"}
            )

        response = client.post("/api/v1/exports/moodle", json={"question_ids": [generated, second]})

        assert response.status_code == 200
        assert response.headers["content-type"].startswith("application/xml")
        assert 'filename="questoes_milani.xml"' in response.headers["content-disposition"]
        assert response.text.count('<question type="coderunner"') == 2
        assert "Soma de dois numeros" in response.text

    def test_export_with_a_question_not_approved_is_409(self, client, generated) -> None:
        response = client.post("/api/v1/exports/moodle", json={"question_ids": [generated]})

        assert response.status_code == 409
        assert response.json()["run_id"] == generated

    def test_export_refusal_names_every_question_not_approved(
        self, client, generated, statement_response
    ) -> None:
        questions = [generated]
        for _ in range(2):
            client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
            questions.append(_create(client))
            _poll(client, questions[-1])
        approved, *not_approved = questions
        client.post(f"/api/v1/questions/{approved}/approve", json={"approved_by": "Profa. Ana"})

        response = client.post("/api/v1/exports/moodle", json={"question_ids": questions})

        assert response.status_code == 409
        detail = response.json()["detail"]
        assert all(f"'{question_id}' (GERADA)" in detail for question_id in not_approved)
        assert approved not in detail
        assert response.json()["run_id"] == not_approved[0]

    def test_export_with_no_questions_is_422(self, client) -> None:
        assert client.post("/api/v1/exports/moodle", json={"question_ids": []}).status_code == 422


def test_running_cases_of_a_question_still_generating_is_a_conflict(client) -> None:
    client.fake_llm._responses = []
    question_id = _create(client)
    # Generation failed at step 1 (no LLM responses), so there is nothing to run.
    assert client.post(f"/api/v1/questions/{question_id}/test-runs").status_code == 409


def test_a_program_whose_output_changes_between_runs_fails_its_cases(
    client, statement_response
) -> None:
    client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
    calls = []

    def flaky(binary, stdin):
        calls.append(stdin)
        # The first execution produces the expected output; the second differs.
        text = f"out:{stdin.strip()}\n" if len(calls) <= 2 else "different\n"
        return RunOutcome(text, "", 0, timed_out=False, truncated=False)

    client.fake_runner.run = flaky
    question_id = _create(client)
    _poll(client, question_id)

    body = client.get(f"/api/v1/questions/{question_id}").json()
    assert [c["passed"] for c in body["test_cases"]] == [False, False]
