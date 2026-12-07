"""`DELETE /api/v1/questions/{id}`: the question is hidden, not removed."""

import pytest

from codeexpert.api.deps import get_current_teacher
from codeexpert.generation.job import start_job
from codeexpert.settings import reset_settings_cache
from codeexpert.store import LocalFilesystemStore
from codeexpert.workspace import DRAFT, RunWorkspace
from tests.conftest import TEST_TEACHER
from tests.integration.test_resource_api import DRAFT_BODY, INPUTS, SOLUTION_SOURCE, _create, _poll
from tests.integration.test_session_api import TestOwnership

pytestmark = pytest.mark.integration


@pytest.fixture
def generated(client, statement_response) -> str:
    client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS]
    question_id = _create(client)
    _poll(client, question_id)
    return question_id


def test_a_deleted_question_leaves_the_library_and_every_route(client, generated) -> None:
    response = client.delete(f"/api/v1/questions/{generated}")

    assert response.status_code == 204
    assert client.get("/api/v1/questions").json()["total"] == 0
    assert client.get(f"/api/v1/questions/{generated}").status_code == 404
    assert client.get(f"/api/v1/questions/{generated}/generation").status_code == 404
    assert client.post(f"/api/v1/questions/{generated}/approve").status_code == 404
    assert client.post(f"/api/v1/questions/{generated}/regenerate").status_code == 404
    export = client.post("/api/v1/exports/moodle", json={"question_ids": [generated]})
    assert export.status_code == 404


def test_deleting_twice_is_404(client, generated) -> None:
    client.delete(f"/api/v1/questions/{generated}")

    assert client.delete(f"/api/v1/questions/{generated}").status_code == 404


@pytest.mark.parametrize("action", ["approve", "reject"])
def test_an_approved_or_rejected_question_can_be_deleted(client, generated, action) -> None:
    client.post(f"/api/v1/questions/{generated}/{action}")

    assert client.delete(f"/api/v1/questions/{generated}").status_code == 204


def test_a_question_still_generating_cannot_be_deleted(client, isolated_settings) -> None:
    store = LocalFilesystemStore(isolated_settings.workspace_root)
    workspace = RunWorkspace.create(store)
    start_job(workspace)
    workspace.write_json(DRAFT, DRAFT_BODY)

    response = client.delete(f"/api/v1/questions/{workspace.run_id}")

    assert response.status_code == 409
    assert client.get(f"/api/v1/questions/{workspace.run_id}").status_code == 200


def test_the_run_stays_in_the_store(client, generated, isolated_settings) -> None:
    client.delete(f"/api/v1/questions/{generated}")

    workspace = RunWorkspace.open(LocalFilesystemStore(isolated_settings.workspace_root), generated)
    assert workspace.read_json(DRAFT)["deleted_at"]


def test_a_deleted_question_still_counts_towards_the_daily_limit(
    client, generated, statement_response, monkeypatch
) -> None:
    monkeypatch.setenv("CODEEXPERT_DAILY_GENERATION_LIMIT", "1")
    reset_settings_cache()
    client.delete(f"/api/v1/questions/{generated}")

    assert client.post("/api/v1/questions", json=DRAFT_BODY).status_code == 429


def test_another_teacher_cannot_delete_it(client, generated) -> None:
    client.app.dependency_overrides[get_current_teacher] = lambda: TestOwnership.OTHER

    assert client.delete(f"/api/v1/questions/{generated}").status_code == 404
    client.app.dependency_overrides[get_current_teacher] = lambda: TEST_TEACHER
    assert client.get(f"/api/v1/questions/{generated}").status_code == 200


def test_delete_needs_the_web_client_header(client, generated) -> None:
    response = client.delete(f"/api/v1/questions/{generated}", headers={"X-Requested-With": ""})

    assert response.status_code == 403


class TestBulkDeletion:
    @pytest.fixture
    def two(self, client, statement_response) -> list[str]:
        client.fake_llm._responses = [statement_response, SOLUTION_SOURCE, INPUTS] * 2
        ids = [_create(client), _create(client)]
        for question_id in ids:
            _poll(client, question_id)
        return ids

    def test_every_selected_question_is_deleted(self, client, two) -> None:
        response = client.post("/api/v1/questions/deletions", json={"question_ids": two})

        assert response.status_code == 204
        assert client.get("/api/v1/questions").json()["total"] == 0

    def test_one_still_generating_deletes_nothing_and_is_named(
        self, client, two, isolated_settings
    ) -> None:
        store = LocalFilesystemStore(isolated_settings.workspace_root)
        workspace = RunWorkspace.create(store)
        start_job(workspace)
        workspace.write_json(DRAFT, DRAFT_BODY)

        response = client.post(
            "/api/v1/questions/deletions", json={"question_ids": [*two, workspace.run_id]}
        )

        assert response.status_code == 409
        assert workspace.run_id in response.json()["detail"]
        assert client.get("/api/v1/questions").json()["total"] == 3

    def test_an_unknown_id_deletes_nothing(self, client, two) -> None:
        response = client.post(
            "/api/v1/questions/deletions",
            json={"question_ids": [*two, "20260101T000000Z-00000000"]},
        )

        assert response.status_code == 404
        assert client.get("/api/v1/questions").json()["total"] == 2

    def test_an_empty_selection_is_422(self, client) -> None:
        assert (
            client.post("/api/v1/questions/deletions", json={"question_ids": []}).status_code == 422
        )
