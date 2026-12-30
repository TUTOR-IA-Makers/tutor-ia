"""Editing a GERADA question: what is saved as typed, and what is re-derived by running.

The fake runner prints `out:<input>`, so an expected output that follows the new
solution or input is proof it was recomputed and not carried over.
"""

from xml.etree import ElementTree

import pytest

from codeexpert.accounts import AttemptLimiter
from codeexpert.api.app import create_app
from codeexpert.errors import CompilationError
from codeexpert.settings import reset_settings_cache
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


class TestAddingCases:
    def _add(self, client, question_id: str, body: dict):
        return client.post(f"/api/v1/questions/{question_id}/test-cases", json=body)

    def test_a_new_case_gets_its_output_from_the_solution(self, client, generated) -> None:
        response = self._add(
            client, generated, {"input": "5\n6\n", "expected_output": "typed by hand"}
        )

        assert response.status_code == 201
        body = response.json()
        new = body["test_cases"][-1]
        # Rule 4: the output is what the solution printed, never what was sent.
        assert (new["id"], new["input"], new["expected_output"]) == (
            "caso-3",
            "5\n6\n",
            "out:5\n6\n",
        )
        assert (new["visibility"], new["category"]) == ("privado", None)
        assert body["test_case_count"] == 3
        assert all(c["passed"] for c in body["test_cases"])

    def test_labels_can_come_with_the_new_case(self, client, generated) -> None:
        body = self._add(
            client, generated, {"input": "0\n", "category": "limite", "visibility": "publico"}
        ).json()

        assert (body["test_cases"][-1]["category"], body["test_cases"][-1]["visibility"]) == (
            "limite",
            "publico",
        )

    def test_an_input_that_does_not_finish_is_422_and_saves_nothing(
        self, client, generated
    ) -> None:
        before = _cases(client, generated)
        client.fake_runner.timeout_on = "loop\n"

        response = self._add(client, generated, {"input": "loop\n"})

        assert response.status_code == 422
        assert _cases(client, generated) == before

    def test_twenty_cases_is_the_ceiling(self, client, generated) -> None:
        for number in range(18):
            assert self._add(client, generated, {"input": f"{number}\n"}).status_code == 201

        response = self._add(client, generated, {"input": "one more\n"})

        assert response.status_code == 409
        assert len(_cases(client, generated)) == 20

    def test_an_approved_question_takes_no_new_case(self, client, generated) -> None:
        client.post(f"/api/v1/questions/{generated}/approve")

        assert self._add(client, generated, {"input": "1\n"}).status_code == 409

    def test_an_added_case_survives_a_later_solution_edit(self, client, generated) -> None:
        # The new input must reach inputs.json, which step 4 and solution edits read.
        self._add(client, generated, {"input": "8\n"})

        client.patch(f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION})

        assert [c["input"] for c in _cases(client, generated)][-1] == "8\n"


class TestExecutionLimit:
    """Each request that compiles and runs code counts against the teacher's hourly limit."""

    @pytest.fixture
    def limited(self, client, generated) -> str:
        client.app.state.test_run_limiter = AttemptLimiter(max_failures=2, window_seconds=3600)
        return generated

    def test_past_the_limit_running_is_a_429_with_retry_after(self, client, limited) -> None:
        route = f"/api/v1/questions/{limited}/test-runs"

        codes = [client.post(route).status_code for _ in range(3)]

        assert codes == [200, 200, 429]
        assert int(client.post(route).headers["Retry-After"]) > 0

    def test_every_action_that_runs_code_counts(self, client, limited) -> None:
        base = f"/api/v1/questions/{limited}"
        assert client.post(f"{base}/test-cases", json={"input": "1\n"}).status_code == 201
        assert client.patch(f"{base}/test-cases/caso-1", json={"input": "2\n"}).status_code == 200

        assert client.patch(f"{base}/solution", json={"code": NEW_SOLUTION}).status_code == 429
        assert client.delete(f"{base}/test-cases/caso-1").status_code == 429
        assert client.post(f"{base}/test-cases", json={"input": "3\n"}).status_code == 429

    def test_changing_only_labels_runs_nothing_and_costs_nothing(self, client, limited) -> None:
        base = f"/api/v1/questions/{limited}"
        for _ in range(3):
            response = client.patch(f"{base}/test-cases/caso-1", json={"visibility": "privado"})
            assert response.status_code == 200

        assert client.post(f"{base}/test-runs").status_code == 200

    def test_a_refused_edit_still_costs_one_run(self, client, limited) -> None:
        # The code was compiled and run before it was refused: that is what the limit counts.
        client.fake_runner.timeout_on = "loop\n"
        base = f"/api/v1/questions/{limited}"
        assert client.post(f"{base}/test-cases", json={"input": "loop\n"}).status_code == 422

        assert client.post(f"{base}/test-runs").status_code == 200
        assert client.post(f"{base}/test-runs").status_code == 429

    def test_the_limit_is_each_teachers_own(self, client, limited) -> None:
        for _ in range(2):
            client.post(f"/api/v1/questions/{limited}/test-runs")

        assert client.app.state.test_run_limiter.retry_after("another-teacher") is None


def test_the_hourly_limit_comes_from_the_settings(isolated_settings, monkeypatch) -> None:
    monkeypatch.setenv("CODEEXPERT_TEST_RUN_HOURLY_LIMIT", "1")
    reset_settings_cache()
    limiter = create_app().state.test_run_limiter

    limiter.record("teacher")

    assert limiter.retry_after("teacher") is not None
    reset_settings_cache()


class TestLabels:
    """Category and visibility (G1-4): the teacher's to set, and kept through every edit."""

    def _patch(self, client, question_id: str, case_id: str, body: dict):
        return client.patch(f"/api/v1/questions/{question_id}/test-cases/{case_id}", json=body)

    def test_new_cases_are_unclassified_and_split_public_private(self, client, generated) -> None:
        cases = _cases(client, generated)
        assert [(c["category"], c["visibility"]) for c in cases] == [
            ("tipico", "publico"),
            ("limite", "privado"),
        ]

    def test_relabelling_runs_nothing_and_keeps_the_output(self, client, generated) -> None:
        before = _cases(client, generated)
        compiled_before = len(client.fake_runner.compiled)

        response = self._patch(
            client, generated, "caso-2", {"category": "limite", "visibility": "publico"}
        )

        assert response.status_code == 200
        after = response.json()["test_cases"]
        assert (after[1]["category"], after[1]["visibility"]) == ("limite", "publico")
        assert {k: v for k, v in after[1].items() if k not in ("category", "visibility")} == {
            k: v for k, v in before[1].items() if k not in ("category", "visibility")
        }
        assert after[0] == before[0]
        assert len(client.fake_runner.compiled) == compiled_before
        assert _cases(client, generated) == after

    def test_a_field_left_out_is_kept_and_a_null_category_clears_it(
        self, client, generated
    ) -> None:
        self._patch(client, generated, "caso-1", {"category": "borda"})
        self._patch(client, generated, "caso-1", {"visibility": "privado"})
        assert (_cases(client, generated)[0]["category"]) == "borda"

        self._patch(client, generated, "caso-1", {"category": None})

        case = _cases(client, generated)[0]
        assert (case["category"], case["visibility"]) == (None, "privado")

    def test_labels_survive_an_input_edit_a_removal_and_a_solution_edit(
        self, client, generated
    ) -> None:
        self._patch(client, generated, "caso-2", {"category": "invalido"})
        self._patch(client, generated, "caso-2", {"input": "8\n8\n"})
        client.patch(f"/api/v1/questions/{generated}/solution", json={"code": NEW_SOLUTION})
        client.delete(f"/api/v1/questions/{generated}/test-cases/caso-1")

        [case] = _cases(client, generated)
        assert (case["input"], case["expected_output"]) == ("8\n8\n", "out:8\n8\n")
        assert (case["category"], case["visibility"]) == ("invalido", "privado")

    def test_input_and_labels_in_one_request(self, client, generated) -> None:
        response = self._patch(client, generated, "caso-1", {"input": "6\n", "category": "tipico"})

        case = response.json()["test_cases"][0]
        assert (case["input"], case["expected_output"], case["category"]) == (
            "6\n",
            "out:6\n",
            "tipico",
        )

    def test_a_new_input_that_does_not_finish_leaves_the_labels_too(
        self, client, generated
    ) -> None:
        before = _cases(client, generated)
        client.fake_runner.timeout_on = "loop\n"

        response = self._patch(
            client, generated, "caso-1", {"input": "loop\n", "category": "limite"}
        )

        assert response.status_code == 422
        assert _cases(client, generated) == before

    @pytest.mark.parametrize(
        "body",
        [
            {},
            {"expected_output": "typed by hand"},
            {"visibility": None},
            {"input": None},
            {"visibility": "secreto"},
            {"category": "dificil"},
        ],
    )
    def test_an_update_with_nothing_valid_to_change_is_422(self, client, generated, body) -> None:
        before = _cases(client, generated)
        assert self._patch(client, generated, "caso-1", body).status_code == 422
        assert _cases(client, generated) == before

    def test_approval_waits_for_a_public_and_a_private_case(self, client, generated) -> None:
        self._patch(client, generated, "caso-2", {"visibility": "publico"})

        refused = client.post(f"/api/v1/questions/{generated}/approve")
        assert refused.status_code == 409
        assert "has no privado case" in refused.json()["detail"]
        assert client.get(f"/api/v1/questions/{generated}").json()["status"] == "GERADA"

        self._patch(client, generated, "caso-1", {"visibility": "privado"})
        assert client.post(f"/api/v1/questions/{generated}/approve").status_code == 200

    def test_the_exported_xml_hides_the_private_cases(self, client, generated) -> None:
        self._patch(client, generated, "caso-1", {"visibility": "privado"})
        self._patch(client, generated, "caso-2", {"visibility": "publico"})
        client.post(f"/api/v1/questions/{generated}/approve")

        response = client.post("/api/v1/exports/moodle", json={"question_ids": [generated]})

        cases = ElementTree.fromstring(response.text).iter("testcase")
        assert [
            (c.findtext("stdin/text"), c.get("useasexample"), c.findtext("display/text"))
            for c in cases
        ] == [("1\n2", "0", "HIDE"), ("3\n4", "1", "SHOW")]
