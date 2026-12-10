"""The HTTP contract, including the status codes clients depend on."""

from xml.etree import ElementTree

import pytest

from codeexpert.errors import LLMError
from codeexpert.llm import get_llm_client
from codeexpert.settings import reset_settings_cache
from codeexpert.store import LocalFilesystemStore
from codeexpert.workspace import RunWorkspace

pytestmark = pytest.mark.integration

# Uses the `if` the default draft requires, so the scope check passes first time.
SOLUTION_SOURCE = "int main(void) { if (1) return 0; return 1; }"


def test_health_needs_no_configuration(client) -> None:
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["status"] == "ok"


def test_health_reports_the_deployed_commit(client, monkeypatch) -> None:
    monkeypatch.setenv("CODEEXPERT_COMMIT_SHA", "a833fc4")
    reset_settings_cache()
    assert client.get("/health").json()["commit"] == "a833fc4"


def test_health_commit_is_null_outside_a_deploy(client, monkeypatch) -> None:
    monkeypatch.delenv("CODEEXPERT_COMMIT_SHA", raising=False)
    reset_settings_cache()
    assert client.get("/health").json()["commit"] is None


def test_config_never_returns_the_key(client) -> None:
    body = client.get("/config").json()
    assert body["api_key_configured"] is True
    assert "sk-test-not-a-real-key" not in str(body)


def test_root_redirects_to_the_docs(client) -> None:
    response = client.get("/", follow_redirects=False)
    assert response.status_code == 307
    assert response.headers["location"] == "/docs"


class TestStepByStep:
    def test_first_step_opens_a_run_and_returns_its_id(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response]
        response = client.post("/gen_statement", json={"difficulty": "facil"})

        assert response.status_code == 200
        body = response.json()
        assert body["run_id"]
        assert body["name"] == "Soma de dois numeros"

    def test_named_structures_are_stored_on_the_run(
        self, client, statement_response, isolated_settings
    ) -> None:
        client.fake_llm._responses = [statement_response]
        run_id = client.post(
            "/gen_statement", json={"required": ["while"], "forbidden": ["goto"]}
        ).json()["run_id"]

        store = LocalFilesystemStore(isolated_settings.workspace_root)
        constraints = RunWorkspace.open(store, run_id).read_metadata().constraints
        assert constraints is not None
        assert constraints.required == ["while"]
        assert "goto" in constraints.forbidden
        prompt = client.fake_llm.calls[0][1]
        assert "DEVE usar cada uma destas estruturas: while (laço while)" in prompt
        assert "NÃO PODE usar nenhuma destas estruturas: goto (goto)" in prompt

    def test_the_old_booleans_are_still_accepted(self, client, statement_response) -> None:
        # Clients written before G2-1 send flags; same request, same prompt.
        client.fake_llm._responses = [statement_response, statement_response]
        legacy = client.post(
            "/gen_statement", json={"can_has_repetition": True, "can_has_else": False}
        )
        named = client.post(
            "/gen_statement",
            json={"allowed": ["for", "while", "do-while"], "forbidden": ["else"]},
        )

        assert legacy.status_code == named.status_code == 200
        assert client.fake_llm.calls[0] == client.fake_llm.calls[1]

    def test_a_contradictory_request_is_a_422(self, client) -> None:
        response = client.post("/gen_statement", json={"required": ["for"], "forbidden": ["for"]})
        assert response.status_code == 422
        assert "forbidden and also" in response.text

    def test_steps_share_state_through_the_run_id(self, client, statement_response) -> None:
        client.fake_llm._responses = [
            statement_response,
            SOLUTION_SOURCE,
            '[{"entrada": "1\\n2\\n", "categoria": "tipico"}, {"entrada": "3\\n4\\n", "categoria": "limite"}]',
        ]
        run_id = client.post("/gen_statement", json={}).json()["run_id"]

        assert client.post("/gen_code", json={"run_id": run_id}).status_code == 200
        assert client.post("/gen_inputs", json={"run_id": run_id, "qty": 2}).status_code == 200
        assert client.post("/gen_testcases", json={"run_id": run_id}).status_code == 200

        # Step 5 completes the run; the XML waits for a teacher's approval.
        refused = client.post("/export_moodle_xml_question", json={"run_id": run_id})
        assert refused.status_code == 409
        assert refused.json() == {
            "detail": (
                f"Only APROVADA questions can be exported; not approved: '{run_id}' (GERADA). "
                "Approve them or remove them from the selection."
            ),
            "run_id": run_id,
        }
        approver = {"approved_by": "Profa. Ana Lima"}
        assert client.post(f"/questions/{run_id}/approve", json=approver).status_code == 200

        export = client.post("/export_moodle_xml_question", json={"run_id": run_id})
        assert export.status_code == 200
        body = export.json()
        assert body["question_count"] == 1
        # The XML travels in the response; there is no file path to point at any more.
        assert "file_path" not in body
        assert ElementTree.fromstring(body["xml"]).findtext("question/name/text") == (
            "Soma de dois numeros"
        )

    def test_two_runs_do_not_overwrite_each_other(self, client, statement_response) -> None:
        """The reason run ids exist: the old shared cache/ made this impossible."""
        client.fake_llm._responses = [
            statement_response,
            statement_response.replace("Soma de dois numeros", "Outro exercicio"),
        ]
        first = client.post("/gen_statement", json={}).json()
        second = client.post("/gen_statement", json={}).json()

        assert first["run_id"] != second["run_id"]
        assert first["name"] == "Soma de dois numeros"
        assert second["name"] == "Outro exercicio"


class TestErrorMapping:
    def test_unknown_run_is_404(self, client) -> None:
        response = client.post("/gen_code", json={"run_id": "20260918T120000Z-deadbeef"})
        assert response.status_code == 404
        assert "not found" in response.json()["detail"].lower()

    def test_malformed_run_id_is_404_not_500(self, client) -> None:
        assert client.post("/gen_code", json={"run_id": "../../etc"}).status_code == 404

    def test_steps_out_of_order_are_409(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response]
        run_id = client.post("/gen_statement", json={}).json()["run_id"]

        response = client.post("/gen_testcases", json={"run_id": run_id})
        assert response.status_code == 409
        assert "POST /gen_code" in response.json()["detail"]

    def test_unknown_difficulty_is_422(self, client) -> None:
        response = client.post("/gen_statement", json={"difficulty": "impossivel"})
        assert response.status_code == 422

    def test_quantity_out_of_range_is_422(self, client) -> None:
        response = client.post(
            "/gen_inputs", json={"run_id": "20260918T120000Z-deadbeef", "qty": 500}
        )
        assert response.status_code == 422

    def test_provider_failure_is_502_not_500(self, client) -> None:
        class BrokenLLM:
            def complete(self, *, system: str, user: str, temperature: float = 0.7) -> str:
                raise LLMError("provider exploded")

        client.app.dependency_overrides[get_llm_client] = BrokenLLM
        response = client.post("/gen_statement", json={})
        assert response.status_code == 502
        assert "provider exploded" in response.json()["detail"]


def test_create_question_runs_every_step(client, statement_response) -> None:
    client.fake_llm._responses = [
        statement_response,
        SOLUTION_SOURCE,
        '[{"entrada": "1\\n2\\n", "categoria": "tipico"}]',
    ]
    response = client.post(
        "/create_question",
        json={"statement_request": {"difficulty": "facil"}, "qty": 1},
    )

    assert response.status_code == 200
    body = response.json()
    assert body["run_id"]
    assert len(body["testcases"]) == 1
    # No XML: a question just generated is GERADA, and only an approved one is exported.
    assert body["state"] == "GERADA"
    assert "export" not in body


def test_create_question_failure_names_the_run_to_resume(
    client, statement_response, isolated_settings
) -> None:
    """A mid-pipeline failure keeps the run on disk; the client needs its id to resume it."""
    client.fake_llm._responses = [
        statement_response,
        SOLUTION_SOURCE,
        '[{"entrada": "1\\n2\\n", "categoria": "tipico"}]',
    ]
    client.fake_runner.fail_compile = "solution.c:1:1: error: boom"

    response = client.post("/create_question", json={"statement_request": {}, "qty": 1})

    assert response.status_code == 422
    body = response.json()
    assert "boom" in body["detail"]
    assert (isolated_settings.workspace_root / body["run_id"] / "solution.c").exists()


def test_create_question_input_request_requires_a_run_id(client) -> None:
    response = client.post("/create_question", json={"input_request": {"qty": 5}})
    assert response.status_code == 422
