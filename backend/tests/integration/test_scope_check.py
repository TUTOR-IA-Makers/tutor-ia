"""The scope check as a pipeline step: persisted in `scope.json`, exposed by the API (G2-2)."""

import pytest

from codeexpert.domain import Constraints, CStructure, ScopeVerdict
from codeexpert.errors import MissingArtefactError
from codeexpert.generation import check_scope, create_question
from codeexpert.workspace import META, SCOPE, SOLUTION, RunWorkspace
from tests.conftest import FakeLLM, FakeRunner
from tests.integration.test_resource_api import DRAFT_BODY, INPUTS, _create, _poll

pytestmark = pytest.mark.integration

# Uses a `for`, which DRAFT_BODY forbids, and no `if`, which it requires.
VIOLATING = (
    "#include <stdio.h>\n"
    "int main(void) {\n"
    "    int s = 0;\n"
    "    for (int i = 0; i < 3; i++) s += i;\n"
    '    printf("%d\\n", s);\n'
    "    return 0;\n"
    "}\n"
)
# Uses the required `if`, and says "for" only where it is not a loop.
RESPECTING = (
    "#include <stdio.h>\n"
    "int main(void) {\n"
    "    int format; /* for each input */\n"
    '    if (scanf("%d", &format) == 1) printf("for: %d\\n", format);\n'
    "    return 0;\n"
    "}\n"
)


def _checks(body: dict) -> dict[tuple[str, str], dict]:
    return {(check["structure_id"], check["rule"]): check for check in body["constraints"]}


class TestStep:
    def test_the_verdict_is_saved_and_the_step_recorded(self, workspace: RunWorkspace) -> None:
        metadata = workspace.read_metadata()
        metadata.constraints = Constraints(forbidden=[CStructure.FOR])
        workspace.write_metadata(metadata)
        workspace.write_text(SOLUTION, VIOLATING)

        verdict = check_scope(workspace)

        assert ScopeVerdict.model_validate(workspace.read_json(SCOPE)) == verdict
        assert verdict.satisfied is False
        assert workspace.read_metadata().steps[-1].step == "scope"
        # No model, no prompt: nothing to trace but the step itself.
        assert workspace.read_metadata().steps[-1].model is None

    def test_without_constraints_it_says_which_step_is_missing(
        self, workspace: RunWorkspace
    ) -> None:
        workspace.write_text(SOLUTION, RESPECTING)

        with pytest.raises(MissingArtefactError, match="gen_statement"):
            check_scope(workspace)

    def test_the_pipeline_checks_between_code_and_inputs(
        self, workspace: RunWorkspace, statement_response: str
    ) -> None:
        result = create_question(
            workspace,
            Constraints(forbidden=[CStructure.FOR]),
            quantity=2,
            llm=FakeLLM([statement_response, VIOLATING, INPUTS]),
            runner=FakeRunner(),
        )

        steps = [step.step for step in workspace.read_metadata().steps]
        assert steps.index("code") < steps.index("scope") < steps.index("inputs")
        assert result.scope.satisfied is False
        # Recorded, not acted on: rejecting and regenerating is G2-3.
        assert workspace.is_complete()
        assert workspace.exists(META)


class TestResourceApi:
    def test_a_violation_is_shown_with_its_line(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response, VIOLATING, INPUTS]
        question_id = _create(client)
        _poll(client, question_id)

        checks = _checks(client.get(f"/api/v1/questions/{question_id}").json())

        assert checks[("for", "forbidden")] == {
            "structure_id": "for",
            "rule": "forbidden",
            "satisfied": False,
            "detail": "Usada na linha 4.",
        }
        assert checks[("if", "required")]["satisfied"] is False
        assert checks[("if", "required")]["detail"] == "Não aparece na solução."

    def test_decoys_do_not_count_and_required_structures_do(
        self, client, statement_response
    ) -> None:
        client.fake_llm._responses = [statement_response, RESPECTING, INPUTS]
        question_id = _create(client)
        _poll(client, question_id)

        body = client.get(f"/api/v1/questions/{question_id}").json()

        assert all(check["satisfied"] for check in body["constraints"])
        assert _checks(body)[("if", "required")]["detail"] == "Usada na linha 4."
        # The allowed `else` cannot be violated, so the screen keeps "Uso livre".
        assert all(check["rule"] != "allowed" for check in body["constraints"])

    def test_a_question_from_before_the_check_has_no_verdict(
        self, client, statement_response, isolated_settings
    ) -> None:
        client.fake_llm._responses = [statement_response, RESPECTING, INPUTS]
        question_id = _create(client)
        _poll(client, question_id)
        (isolated_settings.workspace_root / question_id / SCOPE).unlink()

        assert client.get(f"/api/v1/questions/{question_id}").json()["constraints"] == []

    def test_the_draft_structures_are_still_echoed(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response, RESPECTING, INPUTS]
        question_id = _create(client)
        _poll(client, question_id)

        body = client.get(f"/api/v1/questions/{question_id}").json()
        assert body["structures"] == DRAFT_BODY["structures"]


class TestRpc:
    def _until_code(self, client, statement_response: str, solution: str) -> str:
        client.fake_llm._responses = [statement_response, solution]
        run_id = client.post("/gen_statement", json={"forbidden": ["for"]}).json()["run_id"]
        client.post("/gen_code", json={"run_id": run_id})
        return run_id

    def test_check_scope_answers_with_the_verdict(self, client, statement_response) -> None:
        run_id = self._until_code(client, statement_response, VIOLATING)

        response = client.post("/check_scope", json={"run_id": run_id})

        assert response.status_code == 200
        body = response.json()
        assert body["run_id"] == run_id
        assert body["satisfied"] is False
        assert body["detected"] == {"for": [4]}
        assert body["analyzer"].startswith("tree-sitter-c ")

    def test_check_scope_before_code_is_a_409(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response]
        run_id = client.post("/gen_statement", json={}).json()["run_id"]

        response = client.post("/check_scope", json={"run_id": run_id})

        # Steps called out of order, like every other step (api/errors.py).
        assert response.status_code == 409
        assert "gen_code" in response.json()["detail"]

    def test_the_question_detail_carries_the_verdict(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response, VIOLATING, INPUTS]
        body = client.post(
            "/create_question", json={"statement_request": {"forbidden": ["for"]}, "qty": 2}
        ).json()

        assert body["scope"]["satisfied"] is False
        detail = client.get(f"/questions/{body['run_id']}").json()
        assert detail["scope"]["detected"] == {"for": [4]}
