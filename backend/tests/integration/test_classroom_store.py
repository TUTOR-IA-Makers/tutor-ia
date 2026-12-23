"""The classroom store contract, kept by both backends (docs/adr/0027, 0028).

The Postgres run skips itself when `CODEEXPERT_TEST_DATABASE_URL` is unset, like
the other store tests. That database is shared between runs, so ids are fresh.
"""

import os
import threading
from concurrent.futures import ThreadPoolExecutor
from datetime import UTC, datetime, timedelta
from pathlib import Path
from uuid import uuid4

import pytest

from codeexpert.classroom import (
    Activity,
    ActivitySnapshot,
    Classroom,
    ClassroomStore,
    Enrollment,
    LocalClassroomStore,
    Material,
    MaterialFile,
    MaterialKind,
    Practice,
    Section,
    Submission,
    SubmissionState,
    Unit,
)
from codeexpert.domain import Constraints, Statement
from codeexpert.domain import TestCase as Case

pytestmark = pytest.mark.integration


@pytest.fixture(params=["local", "postgres"])
def store(request: pytest.FixtureRequest, tmp_path: Path) -> ClassroomStore:
    if request.param == "local":
        return LocalClassroomStore(tmp_path / "classroom.json")
    url = os.environ.get("CODEEXPERT_TEST_DATABASE_URL")
    if not url:
        pytest.skip("CODEEXPERT_TEST_DATABASE_URL is not set")

    from codeexpert.classroom.postgres import PostgresClassroomStore

    return PostgresClassroomStore(url)


def _at(minutes: int = 0) -> str:
    return (datetime(2026, 12, 1, tzinfo=UTC) + timedelta(minutes=minutes)).isoformat()


def _classroom(teacher_id: str = "", minutes: int = 0) -> Classroom:
    key = uuid4().hex
    return Classroom(
        id=key,
        name="Algoritmos A",
        teacher_id=teacher_id or f"t-{key}",
        teacher_name="Ana",
        join_code=key[:10].upper(),
        created_at=_at(minutes),
    )


def _activity(classroom: Classroom) -> Activity:
    return Activity(
        id=uuid4().hex,
        classroom_id=classroom.id,
        title="Soma",
        published_at=_at(),
        snapshot=ActivitySnapshot(
            question_id="q",
            statement=Statement(name="Soma", statement="Some."),
            constraints=Constraints(),
            testcases=[Case(input="1\n", output="1\n")],
        ),
    )


def _submission(activity: Activity, student: str, minutes: int = 0) -> Submission:
    return Submission(
        id=uuid4().hex,
        activity_id=activity.id,
        classroom_id=activity.classroom_id,
        student_id=student,
        student_name="Bia",
        source="int main(void){}",
        submitted_at=_at(minutes),
        updated_at=_at(minutes),
    )


def test_a_join_code_belongs_to_one_class(store: ClassroomStore) -> None:
    first = _classroom()
    clash = _classroom().model_copy(update={"join_code": first.join_code})

    assert store.create_classroom(first)
    assert not store.create_classroom(clash)
    assert store.classroom_by_code(first.join_code) == first
    assert store.get_classroom(first.id) == first


def test_a_teacher_sees_their_classes_newest_first(store: ClassroomStore) -> None:
    teacher = f"t-{uuid4().hex}"
    older, newer = _classroom(teacher, 0), _classroom(teacher, 5)
    store.create_classroom(older)
    store.create_classroom(newer)
    store.create_classroom(_classroom())

    assert [c.id for c in store.classrooms_of_teacher(teacher)] == [newer.id, older.id]


def test_enrolling_twice_keeps_one_enrolment(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    student = f"s-{uuid4().hex}"
    enrollment = Enrollment(
        classroom_id=classroom.id, student_id=student, student_name="Bia", enrolled_at=_at()
    )

    assert store.enroll(enrollment)
    assert not store.enroll(enrollment)
    assert store.enrollments(classroom.id) == [enrollment]
    assert store.is_enrolled(classroom.id, student)
    assert not store.is_enrolled(classroom.id, "someone-else")
    assert [c.id for c in store.classrooms_of_student(student)] == [classroom.id]


def test_activities_keep_their_snapshot(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)

    assert store.get_activity(activity.id) == activity
    assert store.activities(classroom.id) == [activity]


def test_only_one_grader_claims_a_submission(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    submission = _submission(activity, "s")
    store.create_submission(submission)
    claim = (submission.id, SubmissionState.ENFILEIRADA, SubmissionState.AVALIANDO, _at(1))

    assert store.claim_submission(*claim)
    assert not store.claim_submission(*claim)
    assert store.get_submission(submission.id).state is SubmissionState.AVALIANDO
    assert [s.id for s in store.pending_submissions()] == [submission.id]


def test_submissions_are_listed_per_student_newest_first(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    first, second, other = (
        _submission(activity, "s1", 0),
        _submission(activity, "s1", 1),
        _submission(activity, "s2", 2),
    )
    for item in (first, second, other):
        store.create_submission(item)

    assert [s.id for s in store.submissions(activity.id, "s1")] == [second.id, first.id]
    assert len(store.submissions(activity.id)) == 3


def test_the_retention_sweep_deletes_only_old_submissions(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    old, recent = _submission(activity, "s", 0), _submission(activity, "s", 60)
    store.create_submission(old)
    store.create_submission(recent)

    store.delete_submissions_before(datetime.fromisoformat(_at(30)))

    assert store.get_submission(old.id) is None
    assert store.get_submission(recent.id) is not None


def _section(store: ClassroomStore, classroom: Classroom, position: int = 0) -> Section:
    section = Section(
        id=uuid4().hex,
        classroom_id=classroom.id,
        title=f"Semana {position + 1}",
        position=position,
        created_at=_at(position),
    )
    store.create_section(section)
    return section


def _unit(section: Section, position: int) -> Unit:
    return Unit(
        id=uuid4().hex,
        classroom_id=section.classroom_id,
        section_id=section.id,
        title=f"Lista {position + 1}",
        position=position,
        created_at=_at(position),
    )


def test_sections_come_in_their_order(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    second = _section(store, classroom, 1)
    first = _section(store, classroom, 0)

    assert [section.id for section in store.sections(classroom.id)] == [first.id, second.id]
    assert store.get_section(first.id) == first


def test_lists_come_in_their_order_within_the_section(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    section, other = _section(store, classroom, 0), _section(store, classroom, 1)
    second, first = _unit(section, 1), _unit(section, 0)
    elsewhere = _unit(other, 0)
    for unit in (second, first, elsewhere):
        store.create_unit(unit)

    assert [unit.id for unit in store.section_units(section.id)] == [first.id, second.id]
    assert {unit.id for unit in store.units(classroom.id)} == {first.id, second.id, elsewhere.id}
    assert store.get_unit(first.id) == first


def test_a_list_holds_its_activities_in_order(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    unit = _unit(_section(store, classroom), 0)
    store.create_unit(unit)
    later = _activity(classroom).model_copy(update={"unit_id": unit.id, "position": 2})
    earlier = _activity(classroom).model_copy(update={"unit_id": unit.id, "position": 0})
    store.create_activity(later)
    store.create_activity(earlier)
    store.create_activity(_activity(classroom))  # in no list

    assert [a.id for a in store.unit_activities(unit.id)] == [earlier.id, later.id]


def test_a_file_material_keeps_its_bytes_until_deleted(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    section = _section(store, classroom)
    data = b"%PDF-1.4 slides"
    material = Material(
        id=uuid4().hex,
        classroom_id=classroom.id,
        section_id=section.id,
        title="Slides",
        kind=MaterialKind.ARQUIVO,
        file=MaterialFile(name="aula.pdf", content_type="application/pdf", size=len(data)),
        position=1,
        created_at=_at(),
    )
    link = material.model_copy(
        update={
            "id": uuid4().hex,
            "kind": MaterialKind.LINK,
            "file": None,
            "position": 0,
            "url": "https://example.edu",
        }
    )
    store.create_material(material, data)
    store.create_material(link)

    assert [m.id for m in store.materials(section.id)] == [link.id, material.id]
    assert store.material_file(material.id) == data
    assert store.material_file(link.id) is None
    assert store.delete_material(material.id)
    assert store.material_file(material.id) is None
    assert store.get_material(material.id) is None
    assert not store.delete_material(material.id)


def test_a_practice_is_recorded_once_per_student(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    student = uuid4().hex
    practice = Practice(
        activity_id=activity.id, classroom_id=classroom.id, student_id=student, solved_at=_at()
    )

    assert store.record_practice(practice)
    assert not store.record_practice(practice)
    assert store.practiced(student) == {activity.id}
    assert store.practiced(uuid4().hex) == set()


def test_the_hourly_limit_is_counted_and_applied_in_one_step(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    since = datetime.fromisoformat(_at(0))
    store.create_submission(_submission(activity, "s", -5))  # before the window: not counted

    stored = [
        store.create_submission_within_limit(_submission(activity, "s", minute), since, 2)
        for minute in (1, 2, 3)
    ]

    assert stored == [True, True, False]
    assert len(store.submissions(activity.id, "s")) == 3
    # The limit is per student: someone else still gets in.
    assert store.create_submission_within_limit(_submission(activity, "s2", 4), since, 2)


def test_simultaneous_submissions_cannot_pass_the_limit(store: ClassroomStore) -> None:
    classroom = _classroom()
    store.create_classroom(classroom)
    activity = _activity(classroom)
    store.create_activity(activity)
    since = datetime.fromisoformat(_at(0))
    barrier = threading.Barrier(8)

    def send(minute: int) -> bool:
        barrier.wait()
        return store.create_submission_within_limit(_submission(activity, "s", minute), since, 3)

    with ThreadPoolExecutor(max_workers=8) as pool:
        stored = list(pool.map(send, range(1, 9)))

    assert stored.count(True) == 3
    assert len(store.submissions(activity.id, "s")) == 3


def test_two_local_stores_on_one_file_share_its_lock(tmp_path: Path) -> None:
    # The API builds a store per request and grades in a background thread with
    # another: both must serialise on the file, not on their own instance.
    path = tmp_path / "classroom.json"
    first, second = LocalClassroomStore(path), LocalClassroomStore(path)
    classroom = _classroom()
    first.create_classroom(classroom)
    activity = _activity(classroom)
    first.create_activity(activity)
    since = datetime.fromisoformat(_at(0))
    barrier = threading.Barrier(16)

    def send(minute: int) -> bool:
        store = first if minute % 2 else second
        barrier.wait()
        return store.create_submission_within_limit(_submission(activity, "s", minute), since, 3)

    with ThreadPoolExecutor(max_workers=16) as pool:
        stored = list(pool.map(send, range(1, 17)))

    assert stored.count(True) == 3
    assert len(first.submissions(activity.id, "s")) == 3
