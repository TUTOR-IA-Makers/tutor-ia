"""Editing a GERADA question: what is saved as typed, and what is re-derived by running.

The fake runner prints `out:<input>`, so an expected output that follows the new
solution or input is proof it was recomputed and not carried over.
"""

import pytest

from codeexpert.errors import CompilationError
from tests.integration.test_resource_api import INPUTS, SOLUTION_SOURCE, _create, _poll

pytestmark = pytest.mark.integration

NEW_SOLUTION = "int main(void) { if (2) return 0; return 1; }"


@pytest.fixture
def generated(client, statement_response) -> str:
    client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
    question_id = _create(client)
    _poll(client, question_id)
    return question_id


def _cases(client, question_id: str) -> list[dict]:
    return client.get(f"/api/v1/questions/{question_id}").json()["test_cases"]


class TestSolution:
    def test_edit_saves_it_and_reruns_every_case(self, client, generated) -> None:
        compiled_before = len(client.fake_runner.compiled)

        response = client.patch(
            f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION}
        )

        assert response.status_code == 200
        body = response.json()
        assert body["solution"] == NEW_SOLUTION
        assert body["status"] == "GERADA"
        assert [c["expected_output"] for c in body["test_cases"]] == ["out:1\n2\n", "out:3\n4\n"]
        assert all(c["passed"] for c in body["test_cases"])
        assert len(client.fake_runner.compiled) > compiled_before
        assert client.get(f"/api/v1/questions/{generated}").json() == body

    def test_a_solution_that_does_not_compile_is_422_and_saves_nothing(
        self, client, generated
    ) -> None:
        before = client.get(f"/api/v1/questions/{generated}").json()
        client.fake_runner.fail_compile = "error: expected ';'"

        response = client.patch(
            f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION}
        )

        assert response.status_code == 422
        assert client.get(f"/api/v1/questions/{generated}").json() == before

    def test_a_solution_that_breaks_the_scope_is_422_and_saves_nothing(
        self, client, generated
    ) -> None:
        before = client.get(f"/api/v1/questions/{generated}").json()
        forbidden = "int main(void) { if (1) { for (;;) {} } return 0; }"

        response = client.patch(f"/api/v1/questions/{generated}/solution", json={"code": forbidden})

        assert response.status_code == 422
        assert "for" in response.json()["detail"]
        assert client.get(f"/api/v1/questions/{generated}").json() == before

    def test_blank_code_is_422(self, client, generated) -> None:
        route = f"/api/v1/questions/{generated}/solution"
        assert client.patch(route, json={"code": "  "}).status_code == 422

    def test_an_approved_question_cannot_be_edited(self, client, generated) -> None:
        client.post(f"/api/v1/questions/{generated}/approve")

        response = client.patch(
            f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION}
        )

        assert response.status_code == 409

    def test_the_compile_error_type_is_the_one_the_runner_raises(self) -> None:
        # Guards the 422 above: it relies on CompilationError being mapped.
        from codeexpert.api.errors import STATUS_BY_ERROR

        assert dict(STATUS_BY_ERROR)[CompilationError] == 422


class TestTestCases:
    def test_editing_an_input_recomputes_its_output(self, client, generated) -> None:
        response = client.patch(
            f"/api/v1/questions/{generated}/test-cases/caso-2",
            json={"input": "9\n9\n", "expected_output": "typed by hand"},
        )

        assert response.status_code == 200
        cases = response.json()["test_cases"]
        assert cases[0]["expected_output"] == "out:1\n2\n"
        assert (cases[1]["input"], cases[1]["expected_output"]) == ("9\n9\n", "out:9\n9\n")
        assert all(c["passed"] for c in cases)

    def test_an_input_that_does_not_finish_is_422_and_saves_nothing(
        self, client, generated
    ) -> None:
        before = _cases(client, generated)
        client.fake_runner.timeout_on = "loop\n"

        response = client.patch(
            f"/api/v1/questions/{generated}/test-cases/caso-1", json={"input": "loop\n"}
        )

        assert response.status_code == 422
        assert _cases(client, generated) == before

    def test_removing_a_case_keeps_the_others_and_renumbers(self, client, generated) -> None:
        response = client.delete(f"/api/v1/questions/{generated}/test-cases/caso-1")

        assert response.status_code == 200
        body = response.json()
        assert [(c["id"], c["input"]) for c in body["test_cases"]] == [("caso-1", "3\n4\n")]
        assert body["test_case_count"] == 1

    def test_the_last_case_cannot_be_removed(self, client, generated) -> None:
        client.delete(f"/api/v1/questions/{generated}/test-cases/caso-1")

        response = client.delete(f"/api/v1/questions/{generated}/test-cases/caso-1")

        assert response.status_code == 409
        assert len(_cases(client, generated)) == 1

    def test_an_edit_survives_a_later_solution_edit(self, client, generated) -> None:
        # The edited input must reach inputs.json, which step 4 and solution edits read.
        client.patch(f"/api/v1/questions/{generated}/test-cases/caso-1", json={"input": "7\n"})
        client.delete(f"/api/v1/questions/{generated}/test-cases/caso-2")

        client.patch(f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION})

        assert [c["input"] for c in _cases(client, generated)] == ["7\n"]

    @pytest.mark.parametrize("case_id", ["caso-0", "caso-3", "caso-x", "outro"])
    def test_an_unknown_case_is_404(self, client, generated, case_id) -> None:
        route = f"/api/v1/questions/{generated}/test-cases/{case_id}"
        assert client.patch(route, json={"input": "1\n"}).status_code == 404
        assert client.delete(route).status_code == 404

    def test_an_approved_question_cannot_be_edited(self, client, generated) -> None:
        client.post(f"/api/v1/questions/{generated}/approve")
        route = f"/api/v1/questions/{generated}/test-cases/caso-1"

        assert client.patch(route, json={"input": "1\n"}).status_code == 409
        assert client.delete(route).status_code == 409
