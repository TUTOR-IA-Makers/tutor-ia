"""Classes, sections, lists and activities: the student side of the API (docs/adr/0027).

A teacher creates a class and organises it in sections; each section holds
materials (links, texts, uploaded slides) and lists of approved questions
(docs/adr/0028). A student joins with the class's code. Materials and
submissions have their own route modules beside this one; the response models
are built in `api.classroom_views`.

Every route answers both roles where both make sense, and hides from each what
is not theirs: another teacher's class, or a class the student is not in, is a
404 as if it did not exist. The routes are `def`: every store call blocks.
"""

import logging

from fastapi import APIRouter, Depends, status

from codeexpert.api import classroom_views as views
from codeexpert.api.classroom_schemas import (
    ActivityCreate,
    ActivityView,
    ClassroomCreate,
    ClassroomDetail,
    ClassroomView,
    EnrollmentRequest,
    SectionCreate,
    SectionView,
    UnitCreate,
    UnitView,
)
from codeexpert.api.deps import (
    ClassroomStoreDep,
    CurrentAccount,
    CurrentStudent,
    CurrentTeacher,
    StoreDep,
    open_run,
    require_web_client,
)
from codeexpert.api.ownership import visible_to
from codeexpert.classroom import service as classes
from codeexpert.domain import Constraints, Statement, load_testcases
from codeexpert.errors import (
    InvalidTransitionError,
    RunNotFoundError,
)
from codeexpert.generation.job import read_progress
from codeexpert.workspace import DRAFT, STATEMENT, TESTCASES

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["classroom"], dependencies=[Depends(require_web_client)])


# ── Classes ───────────────────────────────────────────────────────────────────


@router.get("/classes", response_model=list[ClassroomView])
def list_classrooms(store: ClassroomStoreDep, account: CurrentAccount) -> list[ClassroomView]:
    """The teacher's classes, or the classes the student is in. Newest first."""
    found = (
        store.classrooms_of_teacher(account.id)
        if views.is_teacher(account)
        else store.classrooms_of_student(account.id)
    )
    return [views.classroom_view(store, classroom, account) for classroom in found]


@router.post("/classes", status_code=status.HTTP_201_CREATED, response_model=ClassroomDetail)
def create_classroom(
    body: ClassroomCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> ClassroomDetail:
    """A new class, with the join code students sign up with."""
    classroom = classes.create_classroom(store, teacher, body.name)
    return views.classroom_detail(store, classroom, teacher)


@router.get("/classes/{classroom_id}", response_model=ClassroomDetail)
def get_classroom(
    classroom_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> ClassroomDetail:
    return views.classroom_detail(store, views.classroom_for(store, classroom_id, account), account)


@router.post("/enrollments", response_model=ClassroomView)
def join_classroom(
    body: EnrollmentRequest, store: ClassroomStoreDep, student: CurrentStudent
) -> ClassroomView:
    """Join another class with its code. Joining a class twice is not an error."""
    classroom = classes.join_classroom(store, student, body.join_code)
    return views.classroom_view(store, classroom, student)


# ── Sections, lists and materials ─────────────────────────────────────────────


@router.post(
    "/classes/{classroom_id}/sections",
    status_code=status.HTTP_201_CREATED,
    response_model=SectionView,
)
def create_section(
    classroom_id: str, body: SectionCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> SectionView:
    """A new, empty section at the end of the class."""
    classroom = classes.classroom_of_teacher(store, classroom_id, teacher)
    section = classes.create_section(store, classroom, body.title, body.description)
    return views.section_view(store, section, teacher, classroom.name)


@router.post(
    "/sections/{section_id}/units", status_code=status.HTTP_201_CREATED, response_model=UnitView
)
def create_unit(
    section_id: str, body: UnitCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> UnitView:
    """A new list of questions at the end of the section."""
    section = classes.section_of_teacher(store, section_id, teacher)
    unit = classes.create_unit(store, section, body.title, body.description)
    return views.unit_view(store, unit, teacher, section=section)


@router.get("/units/{unit_id}", response_model=UnitView)
def get_unit(unit_id: str, store: ClassroomStoreDep, account: CurrentAccount) -> UnitView:
    """The list and its questions in order. The student gets their own progress on each."""
    return views.unit_view(store, views.unit_for(store, unit_id, account), account)


# ── Activities ────────────────────────────────────────────────────────────────


@router.post(
    "/units/{unit_id}/activities",
    status_code=status.HTTP_201_CREATED,
    response_model=ActivityView,
)
def publish_activity(
    unit_id: str,
    body: ActivityCreate,
    classrooms: ClassroomStoreDep,
    store: StoreDep,
    teacher: CurrentTeacher,
) -> ActivityView:
    """Publish one of the teacher's approved questions at the end of a list, frozen as it is now.

    A question that is not `APROVADA` is a 409. One the teacher cannot see is a
    404, the same as on the question routes.
    """
    unit = classes.unit_of_teacher(classrooms, unit_id, teacher)
    not_found = RunNotFoundError(f"Question '{body.question_id}' not found.")
    try:
        workspace = open_run(body.question_id, store)
    except RunNotFoundError:
        raise not_found from None
    if not workspace.exists(DRAFT) or not visible_to(workspace.read_json(DRAFT), teacher.id):
        raise not_found
    state = read_progress(workspace).state
    if not (workspace.exists(STATEMENT) and workspace.exists(TESTCASES)):
        raise InvalidTransitionError(
            f"Question '{body.question_id}' is {state}; only APROVADA questions can be published."
        )
    activity = classes.publish_activity(
        classrooms,
        unit,
        question_id=body.question_id,
        state=state,
        statement=Statement.model_validate(workspace.read_json(STATEMENT)),
        constraints=workspace.read_metadata().constraints or Constraints(),
        testcases=load_testcases(workspace.read_json(TESTCASES)["testcases"]),
        scope_penalty=body.scope_penalty,
    )
    return views.activity_view(classrooms, activity, teacher)


@router.get("/activities/{activity_id}", response_model=ActivityView)
def get_activity(
    activity_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> ActivityView:
    """The activity as published. The student gets their submissions; the teacher, the class's."""
    return views.activity_view(store, views.activity_for(store, activity_id, account), account)
