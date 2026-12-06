"""`POST /api/v1/questions/batch`: several questions from one draft, all or nothing.

Starlette's TestClient runs the background tasks before `post()` returns, one
after another, so the fake model's answers are consumed in the order of `ids`.
"""

import pytest

from codeexpert.errors import LLMError
from codeexpert.settings import reset_settings_cache
from tests.integration.test_resource_api import DRAFT_BODY, INPUTS, SOLUTION_SOURCE, _create, _poll

pytestmark = pytest.mark.integration


def _batch(client, count: int, draft: dict | None = None):
    return client.post(
        "/api/v1/questions/batch", json={"draft": draft or DRAFT_BODY, "count": count}
    )


def _limit(monkeypatch, limit: int) -> None:
    monkeypatch.setenv("CODEEXPERT_DAILY_GENERATION_LIMIT", str(limit))
    reset_settings_cache()


def _nothing_started(client, isolated_settings) -> bool:
    root = isolated_settings.workspace_root
    return client.fake_llm.calls == [] and (not root.exists() or not any(root.iterdir()))


class TestBatch:
    def test_each_question_is_generated_on_its_own(self, client, statement_response) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS] * 3

        response = _batch(client, 3)

        assert response.status_code == 202
        ids = response.json()["ids"]
        assert len(ids) == len(set(ids)) == 3
        for question_id in ids:
            assert _poll(client, question_id)["status"] == "GERADA"
            question = client.get(f"/api/v1/questions/{question_id}").json()
            assert question["structures"] == DRAFT_BODY["structures"]
            assert question["description"] == DRAFT_BODY["context"]

    def test_the_library_lists_every_question_of_the_batch(
        self, client, statement_response
    ) -> None:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS] * 2

        ids = _batch(client, 2).json()["ids"]

        listed = {item["id"] for item in client.get("/api/v1/questions").json()["items"]}
        assert listed == set(ids)

    def test_one_failure_does_not_stop_the_rest(
        self, client, statement_response, monkeypatch
    ) -> None:
        fake = client.fake_llm
        fake._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        scripted = fake.complete

        def fail_first(**kwargs: object) -> str:
            # The first question's first call; every later one is answered.
            if not fake.calls:
                fake.calls.append(("", ""))
                raise LLMError("provider down")
            return scripted(**kwargs)

        monkeypatch.setattr(fake, "complete", fail_first)

        first, second = _batch(client, 2).json()["ids"]

        assert _poll(client, first)["status"] == "FALHOU_VERIFICACAO"
        assert _poll(client, second)["status"] == "GERADA"


MIXED = {
    **DRAFT_BODY,
    "structures": {"required": ["for", "while", "vetor"], "allowed": ["if"], "forbidden": []},
}


class TestBatchStructures:
    def test_the_plan_shares_out_the_required_structures(self, client) -> None:
        response = client.post(
            "/api/v1/questions/batch/plan", json={"structures": MIXED["structures"], "count": 3}
        )

        assert response.status_code == 200
        assert response.json()["questions"] == [
            {"required": ["for", "vetor"], "allowed": ["if"], "forbidden": []},
            {"required": ["while", "vetor"], "allowed": ["if"], "forbidden": []},
            {"required": ["for", "vetor"], "allowed": ["if"], "forbidden": []},
        ]

    def test_the_plan_creates_nothing(self, client, isolated_settings) -> None:
        client.post(
            "/api/v1/questions/batch/plan", json={"structures": MIXED["structures"], "count": 3}
        )

        assert _nothing_started(client, isolated_settings)

    def test_each_question_stores_the_structures_it_was_planned(self, client) -> None:
        # No scripted answers: the generations fail, but each draft is stored first.
        plan = client.post(
            "/api/v1/questions/batch/plan", json={"structures": MIXED["structures"], "count": 3}
        ).json()["questions"]

        ids = _batch(client, 3, MIXED).json()["ids"]

        stored = [client.get(f"/api/v1/questions/{qid}").json()["structures"] for qid in ids]
        assert stored == plan


class TestBatchRejections:
    @pytest.mark.parametrize("count", [0, 11])
    def test_a_count_out_of_range_is_422_and_starts_nothing(
        self, client, count, isolated_settings
    ) -> None:
        assert _batch(client, count).status_code == 422
        assert _nothing_started(client, isolated_settings)

    def test_an_invalid_draft_is_422_and_starts_nothing(self, client, isolated_settings) -> None:
        response = _batch(client, 2, {**DRAFT_BODY, "content_id": "nao-existe"})

        assert response.status_code == 422
        assert _nothing_started(client, isolated_settings)


class TestBatchDailyLimit:
    def test_a_batch_that_does_not_fit_is_429_and_starts_nothing(
        self, client, statement_response, monkeypatch, isolated_settings
    ) -> None:
        _limit(monkeypatch, 3)
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
        _create(client)
        client.fake_llm.calls.clear()

        response = _batch(client, 3)

        assert response.status_code == 429
        assert 0 < int(response.headers["retry-after"]) <= 24 * 3600
        assert client.fake_llm.calls == []
        assert client.get("/api/v1/questions").json()["total"] == 1

    def test_a_batch_that_fills_the_limit_exactly_is_accepted(
        self, client, statement_response, monkeypatch
    ) -> None:
        _limit(monkeypatch, 3)
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS] * 3
        _create(client)

        assert _batch(client, 2).status_code == 202
        assert client.post("/api/v1/questions", json=DRAFT_BODY).status_code == 429

    def test_a_batch_larger_than_the_limit_is_422_naming_it(
        self, client, monkeypatch, isolated_settings
    ) -> None:
        _limit(monkeypatch, 2)

        response = _batch(client, 3)

        assert response.status_code == 422
        assert "daily limit of 2" in response.json()["detail"]
        assert "retry-after" not in response.headers
        assert _nothing_started(client, isolated_settings)


class TestNoLimit:
    def test_by_default_there_is_no_daily_limit(self, client) -> None:
        # 30 generations, past the old default of 20. No scripted answers: the
        # generations fail, but only the quota is under test here.
        for _ in range(3):
            assert _batch(client, 10).status_code == 202
        assert client.post("/api/v1/questions", json=DRAFT_BODY).status_code == 202

    def test_zero_turns_the_limit_off(self, client, monkeypatch) -> None:
        _limit(monkeypatch, 0)

        assert _batch(client, 10).status_code == 202
