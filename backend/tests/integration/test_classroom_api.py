"""Classes, activities and submissions through the API (docs/adr/0027).

A teacher approves a question, creates a class and publishes the question in
it; a student joins with the code, submits C and reads the grade. The runner is
a fake that looks at the source, so a wrong answer and a broken build can be
told apart without a compiler. Starlette runs background tasks before `post()`
returns, so the submission is graded by the time it is read back.
"""

import shutil
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from codeexpert.accounts import Account, Role
from codeexpert.api.app import create_app
from codeexpert.api.deps import get_current_account
from codeexpert.classroom import SubmissionState, build_classroom_store
from codeexpert.classroom.submissions import grade_pending, requeue_interrupted
from codeexpert.errors import CompilationError, ExecutionError
from codeexpert.execution import RunOutcome, get_code_runner, get_submission_runner
from codeexpert.llm import get_llm_client
from codeexpert.settings import get_settings
from tests.conftest import TEST_TEACHER, WEB_CLIENT, FakeLLM, FakeRunner
from tests.integration.test_resource_api import DRAFT_BODY, INPUTS, SOLUTION_SOURCE, _poll

pytestmark = pytest.mark.integration

STUDENT = Account(id="aluno-1", name="Bia Souza", email="bia@example.edu", role=Role.ALUNO)
OTHER_STUDENT = Account(id="aluno-2", name="Caio", email="caio@example.edu", role=Role.ALUNO)
OTHER_TEACHER = Account(id="prof-2", name="Outra Professora", email="outra@example.edu")

# FakeRunner prints `out:<input>`, so these are the expected outputs of the
# question generated from INPUTS: one public case and one private one.
RIGHT = 'int main(void) { if (1) puts("ok"); return 0; }'
WRONG = "int main(void) { if (1) return 0; return 1; } /* WRONG */"
USES_FOR = "int main(void) { int i; for (i = 0; i < 1; i++) if (1) return 0; } /* FOR */"
BROKEN = "int main(void) { /* NOCOMPILE */"


class SourceRunner(FakeRunner):
    """`FakeRunner`'s outputs for right code; wrong output or no build when the source says so."""

    def __init__(self, *, crash: bool = False) -> None:
        super().__init__()
        self.crash = crash

    def compile(self, source: Path, binary: Path) -> None:
        if self.crash:
            raise ExecutionError("sandbox unreachable")
        code = source.read_text(encoding="utf-8")
        if "NOCOMPILE" in code:
            raise CompilationError("submission.c:1: error: expected '}'")
        binary.write_text(code, encoding="utf-8")

    def run(self, binary: Path, stdin: str) -> RunOutcome:
        if "WRONG" in binary.read_text(encoding="utf-8"):
            return RunOutcome("nada\n", "", 0, timed_out=False, truncated=False)
        return super().run(binary, stdin)


class Harness:
    """One app, and a way to change who is signed in between requests."""

    def __init__(self, client: TestClient, runner: SourceRunner) -> None:
        self.client = client
        self.runner = runner

    def as_(self, account: Account) -> TestClient:
        self.client.app.dependency_overrides[get_current_account] = lambda: account
        return self.client


@pytest.fixture
def harness(isolated_settings, statement_response):
    app = create_app()
    llm = FakeLLM([statement_response, SOLUTION_SOURCE, INPUTS])
    runner = SourceRunner()
    app.dependency_overrides[get_llm_client] = lambda: llm
    app.dependency_overrides[get_code_runner] = FakeRunner
    app.dependency_overrides[get_submission_runner] = lambda: runner
    with TestClient(app, headers=WEB_CLIENT) as client:
        yield Harness(client, runner)


def _approved_question(harness: Harness) -> str:
    client = harness.as_(TEST_TEACHER)
    question_id = client.post("/api/v1/questions", json=DRAFT_BODY).json()["id"]
    assert _poll(client, question_id)["status"] == "GERADA"
    assert client.post(f"/api/v1/questions/{question_id}/approve").status_code == 200
    return question_id


def _classroom(harness: Harness) -> dict:
    response = harness.as_(TEST_TEACHER).post("/api/v1/classes", json={"name": "Algoritmos A"})
    assert response.status_code == 201
    return response.json()


def _section(
    harness: Harness, classroom_id: str, title: str = "Semana 1", who=TEST_TEACHER
) -> dict:
    response = harness.as_(who).post(
        f"/api/v1/classes/{classroom_id}/sections", json={"title": title}
    )
    assert response.status_code == 201, response.text
    return response.json()


def _unit(harness: Harness, section_id: str, title: str = "Lista 1", who=TEST_TEACHER) -> dict:
    response = harness.as_(who).post(f"/api/v1/sections/{section_id}/units", json={"title": title})
    assert response.status_code == 201, response.text
    return response.json()


@pytest.fixture
def published(harness: Harness) -> dict:
    """An approved question published in a class the student has joined."""
    question_id = _approved_question(harness)
    classroom = _classroom(harness)
    section = _section(harness, classroom["id"])
    unit = _unit(harness, section["id"])
    response = harness.as_(TEST_TEACHER).post(
        f"/api/v1/units/{unit['id']}/activities",
        json={"question_id": question_id, "scope_penalty": 0.5},
    )
    assert response.status_code == 201
    joined = harness.as_(STUDENT).post(
        "/api/v1/enrollments", json={"join_code": classroom["join_code"].lower()}
    )
    assert joined.status_code == 200
    return {
        "classroom": classroom,
        "section": section,
        "unit": unit,
        "activity": response.json(),
        "question_id": question_id,
    }


def _submit(harness: Harness, activity_id: str, source: str, who: Account = STUDENT):
    return harness.as_(who).post(
        f"/api/v1/activities/{activity_id}/submissions", json={"source": source}
    )


class TestClasses:
    def test_a_teacher_creates_a_class_with_a_join_code(self, harness) -> None:
        body = _classroom(harness)

        assert body["name"] == "Algoritmos A"
        assert len(body["join_code"]) == 6
        assert body["students"] == [] and body["activities"] == []

    def test_no_free_join_code_is_a_503_not_a_configuration_error(
        self, harness, monkeypatch
    ) -> None:
        # Every code drawn is the one already taken, so each insert is refused.
        monkeypatch.setattr("codeexpert.classroom.service.new_join_code", lambda: "AAAAAA")
        _classroom(harness)

        response = harness.as_(TEST_TEACHER).post("/api/v1/classes", json={"name": "Turma B"})

        assert response.status_code == 503
        assert "join code" in response.json()["detail"]

    def test_a_class_is_invisible_to_other_teachers_and_outsiders(self, harness) -> None:
        classroom = _classroom(harness)

        for outsider in (OTHER_TEACHER, STUDENT):
            response = harness.as_(outsider).get(f"/api/v1/classes/{classroom['id']}")
            assert response.status_code == 404
        assert harness.as_(OTHER_TEACHER).get("/api/v1/classes").json() == []

    def test_a_student_cannot_create_a_class(self, harness) -> None:
        response = harness.as_(STUDENT).post("/api/v1/classes", json={"name": "Minha"})

        assert response.status_code == 403

    def test_a_wrong_code_joins_nothing(self, harness) -> None:
        response = harness.as_(STUDENT).post("/api/v1/enrollments", json={"join_code": "ZZZZZZ"})

        assert response.status_code == 404

    def test_the_student_sees_the_class_without_its_code_or_roster(
        self, harness, published
    ) -> None:
        classroom_id = published["classroom"]["id"]

        body = harness.as_(STUDENT).get(f"/api/v1/classes/{classroom_id}").json()

        assert body["join_code"] is None and body["students"] is None
        assert [a["title"] for a in body["activities"]] == ["Soma de dois numeros"]
        teacher_view = harness.as_(TEST_TEACHER).get(f"/api/v1/classes/{classroom_id}").json()
        assert [s["name"] for s in teacher_view["students"]] == ["Bia Souza"]


class TestRoles:
    def test_a_student_never_reaches_the_question_bank(self, harness) -> None:
        client = harness.as_(STUDENT)

        assert client.get("/api/v1/questions").status_code == 403
        assert client.post("/api/v1/questions", json=DRAFT_BODY).status_code == 403

    def test_the_session_says_which_role_it_is(self, harness) -> None:
        assert harness.as_(STUDENT).get("/api/v1/session").json()["role"] == "aluno"
        assert harness.as_(TEST_TEACHER).get("/api/v1/session").json()["role"] == "professor"


class TestPublishing:
    def test_only_an_approved_question_is_published(self, harness) -> None:
        client = harness.as_(TEST_TEACHER)
        question_id = client.post("/api/v1/questions", json=DRAFT_BODY).json()["id"]
        _poll(client, question_id)
        unit = _unit(harness, _section(harness, _classroom(harness)["id"])["id"])

        response = client.post(
            f"/api/v1/units/{unit['id']}/activities", json={"question_id": question_id}
        )

        assert response.status_code == 409
        assert "APROVADA" in response.json()["detail"]

    def test_another_teachers_question_is_not_found(self, harness) -> None:
        question_id = _approved_question(harness)
        theirs = harness.as_(OTHER_TEACHER).post("/api/v1/classes", json={"name": "Turma B"})
        section = _section(harness, theirs.json()["id"], who=OTHER_TEACHER)
        unit = _unit(harness, section["id"], who=OTHER_TEACHER)

        response = harness.as_(OTHER_TEACHER).post(
            f"/api/v1/units/{unit['id']}/activities",
            json={"question_id": question_id},
        )

        assert response.status_code == 404

    def test_the_student_sees_only_the_public_cases(self, harness, published) -> None:
        body = harness.as_(STUDENT).get(f"/api/v1/activities/{published['activity']['id']}").json()

        assert body["examples"] == [{"input": "1\n2\n", "output": "out:1\n2\n"}]
        assert body["case_count"] == 2
        assert body["structures"] == {"required": ["if"], "forbidden": ["for"]}
        assert body["results"] is None
        assert "solution" not in body and SOLUTION_SOURCE not in str(body)


class TestSubmissions:
    def test_right_code_gets_ten(self, harness, published) -> None:
        response = _submit(harness, published["activity"]["id"], RIGHT)
        assert response.status_code == 202

        body = harness.as_(STUDENT).get(f"/api/v1/submissions/{response.json()['id']}").json()

        assert body["state"] == "AVALIADA"
        assert body["grade"] == 10.0
        assert body["passed_count"] == 2 and body["case_count"] == 2
        assert not any(case["crashed"] for case in body["cases"])
        assert all(check["satisfied"] for check in body["scope"])

    def test_the_student_does_not_see_what_a_private_case_was(self, harness, published) -> None:
        submission = _submit(harness, published["activity"]["id"], WRONG).json()

        mine = harness.as_(STUDENT).get(f"/api/v1/submissions/{submission['id']}").json()
        teachers = harness.as_(TEST_TEACHER).get(f"/api/v1/submissions/{submission['id']}").json()

        assert mine["grade"] == 0.0
        public, private = mine["cases"]
        assert public["input"] == "1\n2\n" and public["actual_output"] == "nada\n"
        assert private["passed"] is False
        assert private["input"] is private["expected_output"] is private["actual_output"] is None
        assert teachers["cases"][1]["input"] == "3\n4\n"

    def test_breaking_the_scope_costs_the_penalty(self, harness, published) -> None:
        submission = _submit(harness, published["activity"]["id"], USES_FOR).json()

        body = harness.as_(STUDENT).get(f"/api/v1/submissions/{submission['id']}").json()

        assert body["grade"] == 5.0
        assert body["scope_penalty_applied"] == 0.5
        violated = [check for check in body["scope"] if not check["satisfied"]]
        assert [check["structure_id"] for check in violated] == ["for"]

    def test_code_that_does_not_build_is_graded_zero_with_the_message(
        self, harness, published
    ) -> None:
        submission = _submit(harness, published["activity"]["id"], BROKEN).json()

        body = harness.as_(STUDENT).get(f"/api/v1/submissions/{submission['id']}").json()

        assert body["state"] == "AVALIADA" and body["grade"] == 0.0
        assert body["compiled"] is False and "expected '}'" in body["compiler_output"]

    def test_a_server_failure_is_never_a_grade(self, harness, published) -> None:
        harness.runner.crash = True
        submission = _submit(harness, published["activity"]["id"], RIGHT).json()

        body = harness.as_(STUDENT).get(f"/api/v1/submissions/{submission['id']}").json()

        assert body["state"] == "FALHA_INFRA"
        assert body["grade"] is None
        assert "não conta como nota" in body["failure_reason"]

    def test_the_teacher_sees_each_students_best_grade(self, harness, published) -> None:
        activity_id = published["activity"]["id"]
        _submit(harness, activity_id, WRONG)
        _submit(harness, activity_id, RIGHT)
        _submit(harness, activity_id, WRONG)

        body = harness.as_(TEST_TEACHER).get(f"/api/v1/activities/{activity_id}").json()

        assert body["results"] == [
            {
                "student_name": "Bia Souza",
                "submission_count": 3,
                "best_grade": 10.0,
                "last_state": "AVALIADA",
                "last_submission_id": body["results"][0]["last_submission_id"],
            }
        ]
        mine = harness.as_(STUDENT).get(f"/api/v1/activities/{activity_id}").json()
        assert [s["grade"] for s in mine["submissions"]] == [0.0, 10.0, 0.0]

    def test_a_student_outside_the_class_cannot_submit_or_read(self, harness, published) -> None:
        activity_id = published["activity"]["id"]
        submission = _submit(harness, activity_id, RIGHT).json()

        assert _submit(harness, activity_id, RIGHT, OTHER_STUDENT).status_code == 404
        client = harness.as_(OTHER_STUDENT)
        assert client.get(f"/api/v1/activities/{activity_id}").status_code == 404
        assert client.get(f"/api/v1/submissions/{submission['id']}").status_code == 404

    def test_a_teacher_cannot_submit(self, harness, published) -> None:
        response = _submit(harness, published["activity"]["id"], RIGHT, TEST_TEACHER)

        assert response.status_code == 403

    def test_too_many_submissions_in_an_hour_is_a_429(
        self, harness, published, monkeypatch
    ) -> None:
        monkeypatch.setenv("CODEEXPERT_SUBMISSION_HOURLY_LIMIT", "2")
        get_settings.cache_clear()
        activity_id = published["activity"]["id"]

        codes = [_submit(harness, activity_id, RIGHT).status_code for _ in range(3)]

        assert codes == [202, 202, 429]

    def test_code_over_the_size_limit_is_a_413(self, harness, published, monkeypatch) -> None:
        monkeypatch.setenv("CODEEXPERT_SUBMISSION_MAX_BYTES", "10")
        get_settings.cache_clear()

        response = _submit(harness, published["activity"]["id"], RIGHT)

        assert response.status_code == 413


class TestSnapshot:
    def test_the_grade_comes_from_the_published_copy(self, harness, published) -> None:
        # RN-ARQ-01: with every run of the question gone, the activity still grades.
        store = build_classroom_store(get_settings())
        activity = store.get_activity(published["activity"]["id"])
        assert activity.snapshot.question_id == published["question_id"]
        assert [case.input for case in activity.snapshot.testcases] == ["1\n2\n", "3\n4\n"]
        shutil.rmtree(get_settings().workspace_root)

        submission = _submit(harness, activity.id, RIGHT).json()

        body = harness.as_(STUDENT).get(f"/api/v1/submissions/{submission['id']}").json()
        assert body["grade"] == 10.0


class TestRecovery:
    def test_a_submission_left_mid_grading_is_graded_again(self, harness, published) -> None:
        store = build_classroom_store(get_settings())
        submission = _submit(harness, published["activity"]["id"], RIGHT).json()
        stuck = store.get_submission(submission["id"]).model_copy(
            update={"state": SubmissionState.AVALIANDO, "result": None}
        )
        store.save_submission(stuck)

        assert requeue_interrupted(store) == [submission["id"]]
        assert grade_pending(store, harness.runner) == 1
        assert store.get_submission(submission["id"]).result.grade == 10.0


class TestSignUpAsStudent:
    def test_a_student_signs_up_with_the_class_code_and_is_enrolled(
        self, harness, anonymous_client
    ) -> None:
        classroom = _classroom(harness)
        account = {
            "name": "Duda Alves",
            "email": "duda@example.edu",
            "password": "uma senha longa",
            "invite_code": classroom["join_code"],
            "role": "aluno",
        }

        assert anonymous_client.post("/api/v1/accounts", json=account).status_code == 201
        assert anonymous_client.get("/api/v1/session").json()["role"] == "aluno"
        classes = anonymous_client.get("/api/v1/classes").json()
        assert [c["name"] for c in classes] == ["Algoritmos A"]

    def test_a_code_of_no_class_is_refused_like_any_other_field(self, anonymous_client) -> None:
        account = {
            "name": "Duda Alves",
            "email": "duda@example.edu",
            "password": "uma senha longa",
            "invite_code": "NAOEXISTE",
            "role": "aluno",
        }

        response = anonymous_client.post("/api/v1/accounts", json=account)

        assert response.status_code == 400
        assert response.json() == {"detail": "The account could not be created with these details."}


PDF = b"%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n"


def _upload(client: TestClient, section_id: str, data: bytes, filename: str, title: str = ""):
    return client.post(
        f"/api/v1/sections/{section_id}/materials/files",
        params={"filename": filename, "title": title},
        content=data,
        headers={"Content-Type": "application/octet-stream"},
    )


class TestSections:
    def test_a_section_keeps_lists_and_materials_in_the_order_they_were_added(
        self, harness, published
    ) -> None:
        teacher = harness.as_(TEST_TEACHER)
        section_id = published["section"]["id"]
        link = teacher.post(
            f"/api/v1/sections/{section_id}/materials",
            json={"title": "Slides da aula", "kind": "link", "url": "https://example.edu/s"},
        )
        assert link.status_code == 201
        assert _upload(teacher, section_id, PDF, "aula 3.pdf").status_code == 201
        _unit(harness, section_id, "Lista 2")

        body = harness.as_(STUDENT).get(f"/api/v1/classes/{published['classroom']['id']}").json()

        [section] = body["sections"]
        assert section["title"] == "Semana 1"
        assert [item["kind"] for item in section["items"]] == [
            "lista",
            "material",
            "material",
            "lista",
        ]
        assert section["items"][2]["material"]["file_name"] == "aula 3.pdf"
        assert section["items"][3]["unit"]["title"] == "Lista 2"
        assert body["unit_count"] == 2

    def test_a_list_holds_only_its_questions(self, harness, published) -> None:
        unit_id = published["unit"]["id"]

        body = harness.as_(STUDENT).get(f"/api/v1/units/{unit_id}").json()

        assert [question["id"] for question in body["questions"]] == [published["activity"]["id"]]
        assert body["questions"][0]["submission_count"] == 0
        assert body["section_title"] == "Semana 1"
        assert body["classroom_name"] == "Algoritmos A"

    def test_sections_follow_the_order_they_were_created(self, harness, published) -> None:
        _section(harness, published["classroom"]["id"], "Semana 2")

        body = harness.as_(STUDENT).get(f"/api/v1/classes/{published['classroom']['id']}").json()

        assert [section["title"] for section in body["sections"]] == ["Semana 1", "Semana 2"]
        assert body["activities"][0]["unit_id"] == published["unit"]["id"]

    def test_the_activity_says_which_list_it_is_in(self, harness, published) -> None:
        body = harness.as_(STUDENT).get(f"/api/v1/activities/{published['activity']['id']}").json()

        assert body["unit_title"] == "Lista 1"

    def test_a_student_cannot_change_a_section(self, harness, published) -> None:
        client = harness.as_(STUDENT)
        section_id = published["section"]["id"]

        assert (
            client.post(
                f"/api/v1/classes/{published['classroom']['id']}/sections",
                json={"title": "Minha"},
            ).status_code
            == 403
        )
        assert (
            client.post(f"/api/v1/sections/{section_id}/units", json={"title": "Minha"}).status_code
            == 403
        )
        assert _upload(client, section_id, PDF, "a.pdf").status_code == 403

    def test_a_section_is_closed_to_other_teachers(self, harness, published) -> None:
        response = harness.as_(OTHER_TEACHER).post(
            f"/api/v1/sections/{published['section']['id']}/units", json={"title": "Intrusa"}
        )

        assert response.status_code == 404

    def test_a_list_is_invisible_outside_the_class(self, harness, published) -> None:
        unit_id = published["unit"]["id"]

        assert harness.as_(OTHER_STUDENT).get(f"/api/v1/units/{unit_id}").status_code == 404
        assert harness.as_(OTHER_TEACHER).get(f"/api/v1/units/{unit_id}").status_code == 404

    def test_a_link_must_be_http(self, harness, published) -> None:
        response = harness.as_(TEST_TEACHER).post(
            f"/api/v1/sections/{published['section']['id']}/materials",
            json={"title": "x", "kind": "link", "url": "javascript:alert(1)"},
        )

        assert response.status_code == 422


class TestMaterialFiles:
    def test_the_class_downloads_the_file_the_teacher_uploaded(self, harness, published) -> None:
        material = _upload(
            harness.as_(TEST_TEACHER), published["section"]["id"], PDF, "Aula 3 — Vetores.pdf"
        ).json()
        assert material["title"] == "Aula 3 — Vetores.pdf"

        response = harness.as_(STUDENT).get(f"/api/v1/materials/{material['id']}/file")

        assert response.status_code == 200
        assert response.content == PDF
        assert response.headers["content-type"] == "application/pdf"
        assert response.headers["content-disposition"].startswith("inline;")
        assert response.headers["x-content-type-options"] == "nosniff"

    def test_outsiders_cannot_download(self, harness, published) -> None:
        material = _upload(
            harness.as_(TEST_TEACHER), published["section"]["id"], PDF, "a.pdf"
        ).json()

        response = harness.as_(OTHER_STUDENT).get(f"/api/v1/materials/{material['id']}/file")

        assert response.status_code == 404

    @pytest.mark.parametrize(
        ("data", "filename"),
        [
            (b"<html><script>alert(1)</script>", "slides.html"),  # a type not accepted
            (b"<html><script>alert(1)</script>", "slides.pdf"),  # a page renamed .pdf
            (b"", "vazio.pdf"),
        ],
    )
    def test_what_is_not_an_accepted_file_is_refused(
        self, harness, published, data: bytes, filename: str
    ) -> None:
        response = _upload(harness.as_(TEST_TEACHER), published["section"]["id"], data, filename)

        assert response.status_code == 422

    def test_a_file_over_the_limit_is_a_413(self, harness, published, monkeypatch) -> None:
        monkeypatch.setenv("CODEEXPERT_MATERIAL_MAX_BYTES", "10")
        get_settings.cache_clear()

        response = _upload(harness.as_(TEST_TEACHER), published["section"]["id"], PDF, "a.pdf")

        assert response.status_code == 413

    def test_deleting_a_material_takes_its_file(self, harness, published) -> None:
        teacher = harness.as_(TEST_TEACHER)
        material = _upload(teacher, published["section"]["id"], PDF, "a.pdf").json()

        assert teacher.delete(f"/api/v1/materials/{material['id']}").status_code == 204
        assert teacher.get(f"/api/v1/materials/{material['id']}/file").status_code == 404


class TestPractice:
    def _practice(self, harness, activity_id: str, answer: str, who=STUDENT):
        return harness.as_(who).post(
            f"/api/v1/activities/{activity_id}/practice", json={"answer": answer}
        )

    def test_a_wrong_reading_is_not_remembered(self, harness, published) -> None:
        activity_id = published["activity"]["id"]

        response = self._practice(harness, activity_id, "certamente não é isto")

        assert response.json() == {"correct": False, "first_time": False}
        body = harness.as_(STUDENT).get(f"/api/v1/activities/{activity_id}").json()
        assert body["practiced"] is False

    def test_the_right_reading_is_remembered_once(self, harness, published) -> None:
        activity = published["activity"]
        expected = activity["examples"][0]["output"]
        # Spacing and trailing blank lines are not what the student is asked to read.
        answer = "  " + "   ".join(expected.split(" ")) + "\n\n"

        first = self._practice(harness, activity["id"], answer).json()
        again = self._practice(harness, activity["id"], expected).json()

        assert first == {"correct": True, "first_time": True}
        assert again == {"correct": True, "first_time": False}
        unit = harness.as_(STUDENT).get(f"/api/v1/units/{published['unit']['id']}").json()
        assert unit["questions"][0]["practiced"] is True

    def test_practice_does_not_count_as_a_submission(self, harness, published) -> None:
        activity = published["activity"]
        self._practice(harness, activity["id"], activity["examples"][0]["output"])

        body = harness.as_(STUDENT).get(f"/api/v1/activities/{activity['id']}").json()

        assert body["submissions"] == []
        unit = harness.as_(STUDENT).get(f"/api/v1/units/{published['unit']['id']}").json()
        assert unit["questions"][0]["submission_count"] == 0

    def test_only_an_enrolled_student_practises(self, harness, published) -> None:
        activity_id = published["activity"]["id"]

        assert self._practice(harness, activity_id, "x", who=OTHER_STUDENT).status_code == 404
        assert self._practice(harness, activity_id, "x", who=TEST_TEACHER).status_code == 403

    def test_the_teacher_sees_no_practice_flag(self, harness, published) -> None:
        body = (
            harness.as_(TEST_TEACHER)
            .get(f"/api/v1/activities/{published['activity']['id']}")
            .json()
        )

        assert body["practiced"] is None
