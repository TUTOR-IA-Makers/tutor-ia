"""The rules of classes, sections, lists and activities (ADR-0027, 0028).

No HTTP in sight. The routes in `codeexpert.api.routes` translate requests into
these calls. Materials, submissions and practice have their own modules beside
this one, and share the helpers defined here (ids, timestamps, ownership).
"""

import logging
import secrets
import uuid
from collections.abc import Sequence
from datetime import UTC, datetime

from codeexpert.accounts import Account
from codeexpert.classroom.models import (
    Activity,
    ActivitySnapshot,
    Classroom,
    Enrollment,
    Section,
    Unit,
)
from codeexpert.classroom.store import ClassroomStore
from codeexpert.domain import Constraints, QuestionState, Statement, TestCase
from codeexpert.errors import (
    InvalidTransitionError,
    JoinCodeExhaustedError,
    NotFoundError,
)
from codeexpert.lifecycle import check_approvable

logger = logging.getLogger(__name__)

# No 0/O or 1/I: a code is read aloud in class and copied from a projector.
_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
_CODE_LENGTH = 6
_CODE_ATTEMPTS = 5


def now_iso() -> str:
    return datetime.now(UTC).isoformat()


def new_id() -> str:
    return uuid.uuid4().hex


def new_join_code() -> str:
    return "".join(secrets.choice(_CODE_ALPHABET) for _ in range(_CODE_LENGTH))


def normalise_join_code(code: str) -> str:
    return code.strip().upper()


# ── Classes ───────────────────────────────────────────────────────────────────


def create_classroom(store: ClassroomStore, teacher: Account, name: str) -> Classroom:
    """A new class with a fresh join code. Retries the rare code collision."""
    for _ in range(_CODE_ATTEMPTS):
        classroom = Classroom(
            id=new_id(),
            name=name,
            teacher_id=teacher.id,
            teacher_name=teacher.name,
            join_code=new_join_code(),
            created_at=now_iso(),
        )
        if store.create_classroom(classroom):
            logger.info("Classroom %s created", classroom.id)
            return classroom
    raise JoinCodeExhaustedError("Could not find a free join code for the class. Try again.")


def not_found(kind: str, identifier: str) -> NotFoundError:
    return NotFoundError(f"{kind} '{identifier}' not found.")


def classroom_of_teacher(store: ClassroomStore, classroom_id: str, teacher: Account) -> Classroom:
    """The class, if this teacher runs it. Another teacher's class is a 404."""
    classroom = store.get_classroom(classroom_id)
    if classroom is None or classroom.teacher_id != teacher.id:
        raise not_found("Class", classroom_id)
    return classroom


def classroom_of_student(store: ClassroomStore, classroom_id: str, student: Account) -> Classroom:
    """The class, if this student is in it. A class they are not in is a 404."""
    classroom = store.get_classroom(classroom_id)
    if classroom is None or not store.is_enrolled(classroom_id, student.id):
        raise not_found("Class", classroom_id)
    return classroom


def join_classroom(store: ClassroomStore, student: Account, join_code: str) -> Classroom:
    """Enrol the student in the class with this code. Joining twice is not an error."""
    classroom = store.classroom_by_code(normalise_join_code(join_code))
    if classroom is None:
        raise NotFoundError("No class has this code. Check it with your teacher.")
    store.enroll(
        Enrollment(
            classroom_id=classroom.id,
            student_id=student.id,
            student_name=student.name,
            enrolled_at=now_iso(),
        )
    )
    return classroom


# ── Sections and lists ────────────────────────────────────────────────────────


def create_section(
    store: ClassroomStore, classroom: Classroom, title: str, description: str = ""
) -> Section:
    """A new section at the end of the class."""
    existing = store.sections(classroom.id)
    section = Section(
        id=new_id(),
        classroom_id=classroom.id,
        title=title,
        description=description,
        position=max((item.position for item in existing), default=-1) + 1,
        created_at=now_iso(),
    )
    store.create_section(section)
    logger.info("Section %s created in classroom %s", section.id, classroom.id)
    return section


def section_of_teacher(store: ClassroomStore, section_id: str, teacher: Account) -> Section:
    section = store.get_section(section_id)
    if section is None:
        raise not_found("Section", section_id)
    classroom_of_teacher(store, section.classroom_id, teacher)
    return section


def section_position(store: ClassroomStore, section_id: str) -> int:
    """After the last item of the section, whether it is a list or a material."""
    positions = [item.position for item in store.section_units(section_id)]
    positions += [item.position for item in store.materials(section_id)]
    return max(positions, default=-1) + 1


def create_unit(store: ClassroomStore, section: Section, title: str, description: str = "") -> Unit:
    """A new list of questions at the end of the section."""
    unit = Unit(
        id=new_id(),
        classroom_id=section.classroom_id,
        section_id=section.id,
        title=title,
        description=description,
        position=section_position(store, section.id),
        created_at=now_iso(),
    )
    store.create_unit(unit)
    logger.info("Unit %s created in section %s", unit.id, section.id)
    return unit


def unit_of_teacher(store: ClassroomStore, unit_id: str, teacher: Account) -> Unit:
    unit = store.get_unit(unit_id)
    if unit is None:
        raise not_found("List", unit_id)
    classroom_of_teacher(store, unit.classroom_id, teacher)
    return unit


def unit_of_student(store: ClassroomStore, unit_id: str, student: Account) -> Unit:
    unit = store.get_unit(unit_id)
    if unit is None or not store.is_enrolled(unit.classroom_id, student.id):
        raise not_found("List", unit_id)
    return unit


def next_position(store: ClassroomStore, unit_id: str) -> int:
    """After the last question of the list."""
    return max((item.position for item in store.unit_activities(unit_id)), default=-1) + 1


# ── Activities ────────────────────────────────────────────────────────────────


def publish_activity(
    store: ClassroomStore,
    unit: Unit,
    *,
    question_id: str,
    state: QuestionState,
    statement: Statement,
    constraints: Constraints | None,
    testcases: Sequence[TestCase],
    scope_penalty: float,
) -> Activity:
    """Publish an approved question in a class, frozen as it is now (RN-ARQ-01).

    Only `APROVADA`: nothing a teacher has not reviewed reaches a student, the
    same rule the export keeps (docs/adr/0024). The same question may be
    published again — in another class, or in the same one after an edit — and
    each publication is its own snapshot.
    """
    if state is not QuestionState.APROVADA:
        raise InvalidTransitionError(
            f"Question '{question_id}' is {state}; only APROVADA questions can be published."
        )
    check_approvable(question_id, testcases)
    activity = Activity(
        id=new_id(),
        classroom_id=unit.classroom_id,
        unit_id=unit.id,
        position=next_position(store, unit.id),
        title=statement.name or "Questão sem título",
        published_at=now_iso(),
        snapshot=ActivitySnapshot(
            question_id=question_id,
            statement=statement,
            constraints=constraints or Constraints(),
            testcases=list(testcases),
            scope_penalty=scope_penalty,
        ),
    )
    store.create_activity(activity)
    logger.info("Question %s published as activity %s", question_id, activity.id)
    return activity


def activity_of_teacher(store: ClassroomStore, activity_id: str, teacher: Account) -> Activity:
    activity = store.get_activity(activity_id)
    if activity is None:
        raise not_found("Activity", activity_id)
    classroom_of_teacher(store, activity.classroom_id, teacher)
    return activity


def activity_of_student(store: ClassroomStore, activity_id: str, student: Account) -> Activity:
    activity = store.get_activity(activity_id)
    if activity is None or not store.is_enrolled(activity.classroom_id, student.id):
        raise not_found("Activity", activity_id)
    return activity
