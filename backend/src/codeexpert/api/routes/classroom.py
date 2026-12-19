"""Classes, activities and submissions: the student side of the API (docs/adr/0027).

A teacher creates a class and organises it in sections; each section holds
materials (links, texts, uploaded slides) and lists of approved questions
(docs/adr/0028). A student joins with the class's code, submits C and polls for the grade. Grading runs in
a background task, like generation, and its state lives in the store.

Every route answers both roles where both make sense, and hides from each what
is not theirs: another teacher's class, or a class the student is not in, is a
404 as if it did not exist. The routes are `def`: every store call blocks.
"""

import logging
from typing import Annotated
from urllib.parse import quote

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Request, Response, status
from fastapi.concurrency import run_in_threadpool

from codeexpert.accounts import Account, Role
from codeexpert.api.classroom_schemas import (
    ActivityCreate,
    ActivitySummaryView,
    ActivityView,
    CaseResultView,
    ClassroomCreate,
    ClassroomDetail,
    ClassroomView,
    EnrollmentRequest,
    ExampleCaseView,
    MaterialCreate,
    MaterialView,
    PracticeCreate,
    PracticeResult,
    ScopeCheckView,
    SectionCreate,
    SectionItemView,
    SectionView,
    StructureRuleView,
    StudentResultView,
    StudentRow,
    SubmissionCreate,
    SubmissionSummaryView,
    SubmissionView,
    UnitCreate,
    UnitView,
)
from codeexpert.api.deps import (
    ClassroomStoreDep,
    CurrentAccount,
    CurrentStudent,
    CurrentTeacher,
    SettingsDep,
    StoreDep,
    SubmissionRunnerDep,
    open_run,
    require_web_client,
)
from codeexpert.api.ownership import visible_to
from codeexpert.api.statement_view import split_statement
from codeexpert.classroom import (
    Activity,
    Classroom,
    ClassroomStore,
    Material,
    MaterialKind,
    Section,
    Submission,
    Unit,
)
from codeexpert.classroom import service as classes
from codeexpert.domain import CaseVisibility, Constraints, Statement, StructureCheck, load_testcases
from codeexpert.errors import (
    InvalidTransitionError,
    NotFoundError,
    PayloadTooLargeError,
    RunNotFoundError,
)
from codeexpert.generation.job import read_progress
from codeexpert.workspace import DRAFT, STATEMENT, TESTCASES

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/v1", tags=["classroom"], dependencies=[Depends(require_web_client)])


def _is_teacher(account: Account) -> bool:
    return account.role is Role.PROFESSOR


def _classroom_for(store: ClassroomStore, classroom_id: str, account: Account) -> Classroom:
    if _is_teacher(account):
        return classes.classroom_of_teacher(store, classroom_id, account)
    return classes.classroom_of_student(store, classroom_id, account)


def _unit_for(store: ClassroomStore, unit_id: str, account: Account) -> Unit:
    if _is_teacher(account):
        return classes.unit_of_teacher(store, unit_id, account)
    return classes.unit_of_student(store, unit_id, account)


def _activity_for(store: ClassroomStore, activity_id: str, account: Account) -> Activity:
    if _is_teacher(account):
        return classes.activity_of_teacher(store, activity_id, account)
    return classes.activity_of_student(store, activity_id, account)


# ── Views ─────────────────────────────────────────────────────────────────────


def _classroom_view(store: ClassroomStore, classroom: Classroom, account: Account) -> ClassroomView:
    teacher = _is_teacher(account)
    return ClassroomView(
        id=classroom.id,
        name=classroom.name,
        teacher_name=classroom.teacher_name,
        join_code=classroom.join_code if teacher else None,
        student_count=len(store.enrollments(classroom.id)) if teacher else None,
        activity_count=len(store.activities(classroom.id)),
        unit_count=len(store.units(classroom.id)),
    )


def _required(activity: Activity) -> list[str]:
    return [structure.value for structure in activity.snapshot.constraints.required]


def _activity_summary(
    store: ClassroomStore, activity: Activity, account: Account
) -> ActivitySummaryView:
    if _is_teacher(account):
        return ActivitySummaryView(
            id=activity.id,
            unit_id=activity.unit_id,
            title=activity.title,
            published_at=activity.published_at,
            required=_required(activity),
            practiced=None,
            submission_count=len(store.submissions(activity.id)),
            best_grade=None,
        )
    mine = store.submissions(activity.id, account.id)
    return ActivitySummaryView(
        id=activity.id,
        unit_id=activity.unit_id,
        title=activity.title,
        published_at=activity.published_at,
        required=_required(activity),
        practiced=activity.id in store.practiced(account.id),
        submission_count=len(mine),
        best_grade=classes.best_grade(mine),
    )


def _material_view(material: Material) -> MaterialView:
    return MaterialView(
        id=material.id,
        section_id=material.section_id,
        title=material.title,
        kind=material.kind,
        url=material.url,
        body=material.body,
        file_name=material.file.name if material.file else None,
        content_type=material.file.content_type if material.file else None,
        size=material.file.size if material.file else None,
        created_at=material.created_at,
    )


def _unit_view(
    store: ClassroomStore,
    unit: Unit,
    account: Account,
    classroom_name: str | None = None,
    section: Section | None = None,
) -> UnitView:
    if classroom_name is None:
        classroom = store.get_classroom(unit.classroom_id)
        classroom_name = classroom.name if classroom else ""
    if section is None:
        section = store.get_section(unit.section_id)
    return UnitView(
        id=unit.id,
        classroom_id=unit.classroom_id,
        classroom_name=classroom_name,
        section_id=unit.section_id,
        section_title=section.title if section else "",
        title=unit.title,
        description=unit.description,
        questions=[
            _activity_summary(store, activity, account)
            for activity in store.unit_activities(unit.id)
        ],
    )


def _section_view(
    store: ClassroomStore, section: Section, account: Account, classroom_name: str
) -> SectionView:
    # Lists and materials share one sequence of positions, so they interleave
    # the way the teacher added them.
    entries: list[tuple[int, SectionItemView]] = [
        (
            unit.position,
            SectionItemView(
                kind="lista",
                unit=_unit_view(store, unit, account, classroom_name, section),
                material=None,
            ),
        )
        for unit in store.section_units(section.id)
    ]
    entries += [
        (
            material.position,
            SectionItemView(kind="material", unit=None, material=_material_view(material)),
        )
        for material in store.materials(section.id)
    ]
    return SectionView(
        id=section.id,
        title=section.title,
        description=section.description,
        items=[item for _, item in sorted(entries, key=lambda entry: entry[0])],
    )


def _classroom_detail(
    store: ClassroomStore, classroom: Classroom, account: Account
) -> ClassroomDetail:
    base = _classroom_view(store, classroom, account)
    return ClassroomDetail(
        **base.model_dump(),
        sections=[
            _section_view(store, section, account, classroom.name)
            for section in store.sections(classroom.id)
        ],
        activities=[
            _activity_summary(store, activity, account)
            for activity in store.activities(classroom.id)
        ],
        students=(
            [
                StudentRow(name=enrollment.student_name, enrolled_at=enrollment.enrolled_at)
                for enrollment in store.enrollments(classroom.id)
            ]
            if _is_teacher(account)
            else None
        ),
    )


def _submission_summary(submission: Submission) -> SubmissionSummaryView:
    return SubmissionSummaryView(
        id=submission.id,
        submitted_at=submission.submitted_at,
        state=submission.state,
        grade=submission.result.grade if submission.result else None,
    )


def _results(store: ClassroomStore, activity: Activity) -> list[StudentResultView]:
    rows = []
    for enrollment in store.enrollments(activity.classroom_id):
        theirs = store.submissions(activity.id, enrollment.student_id)
        rows.append(
            StudentResultView(
                student_name=enrollment.student_name,
                submission_count=len(theirs),
                best_grade=classes.best_grade(theirs),
                last_state=theirs[0].state if theirs else None,
                last_submission_id=theirs[0].id if theirs else None,
            )
        )
    return rows


def _activity_view(store: ClassroomStore, activity: Activity, account: Account) -> ActivityView:
    snapshot = activity.snapshot
    parts = split_statement(snapshot.statement.name, snapshot.statement.statement)
    classroom = store.get_classroom(activity.classroom_id)
    unit = store.get_unit(activity.unit_id) if activity.unit_id else None
    teacher = _is_teacher(account)
    return ActivityView(
        id=activity.id,
        classroom_id=activity.classroom_id,
        classroom_name=classroom.name if classroom else "",
        unit_id=unit.id if unit else None,
        unit_title=unit.title if unit else None,
        title=activity.title,
        published_at=activity.published_at,
        statement=parts.text,
        input_description=parts.input,
        output_description=parts.output,
        examples=[
            ExampleCaseView(input=case.input, output=case.output)
            for case in snapshot.testcases
            if case.visibility is CaseVisibility.PUBLICO
        ],
        case_count=len(snapshot.testcases),
        structures=StructureRuleView(
            required=[structure.value for structure in snapshot.constraints.required],
            forbidden=[structure.value for structure in snapshot.constraints.forbidden],
        ),
        mode=snapshot.mode,
        scope_penalty=snapshot.scope_penalty,
        practiced=None if teacher else activity.id in store.practiced(account.id),
        submissions=(
            []
            if teacher
            else [_submission_summary(item) for item in store.submissions(activity.id, account.id)]
        ),
        results=_results(store, activity) if teacher else None,
    )


def _where(check: StructureCheck) -> str:
    # Student- and teacher-facing, so Portuguese. Lines are the submitted code's.
    if not check.lines:
        return "Não aparece no código."
    if len(check.lines) == 1:
        return f"Usada na linha {check.lines[0]}."
    *rest, last = check.lines
    return f"Usada nas linhas {', '.join(map(str, rest))} e {last}."


def _submission_view(
    store: ClassroomStore, submission: Submission, account: Account
) -> SubmissionView:
    activity = store.get_activity(submission.activity_id)
    cases = activity.snapshot.testcases if activity else []
    result = submission.result
    # The teacher sees every case; the student, only the public ones in full.
    sees_all = submission.student_id != account.id
    case_views = []
    if result is not None:
        for number, (case, outcome) in enumerate(zip(cases, result.cases, strict=False), start=1):
            shown = sees_all or case.visibility is CaseVisibility.PUBLICO
            case_views.append(
                CaseResultView(
                    number=number,
                    visibility=case.visibility,
                    passed=outcome.passed,
                    timed_out=outcome.timed_out,
                    input=case.input if shown else None,
                    expected_output=case.output if shown else None,
                    actual_output=outcome.actual_output if shown else None,
                )
            )
    scope = (
        [
            ScopeCheckView(
                structure_id=check.structure.value,
                rule=check.rule,
                satisfied=check.satisfied,
                detail=_where(check),
            )
            for check in result.scope.checks
        ]
        if result is not None and result.scope is not None
        else []
    )
    return SubmissionView(
        id=submission.id,
        activity_id=submission.activity_id,
        student_name=submission.student_name,
        submitted_at=submission.submitted_at,
        state=submission.state,
        source=submission.source,
        failure_reason=submission.failure_reason,
        compiled=result.compiled if result else None,
        compiler_output=result.compiler_output if result else None,
        grade=result.grade if result else None,
        functional_score=result.functional_score if result else None,
        scope_penalty_applied=result.scope_penalty_applied if result else None,
        passed_count=sum(outcome.passed for outcome in result.cases) if result else None,
        case_count=len(cases) if result else None,
        cases=case_views,
        scope=scope,
        grader_version=result.grader_version if result else None,
    )


# ── Classes ───────────────────────────────────────────────────────────────────


@router.get("/classes", response_model=list[ClassroomView])
def list_classrooms(store: ClassroomStoreDep, account: CurrentAccount) -> list[ClassroomView]:
    """The teacher's classes, or the classes the student is in. Newest first."""
    found = (
        store.classrooms_of_teacher(account.id)
        if _is_teacher(account)
        else store.classrooms_of_student(account.id)
    )
    return [_classroom_view(store, classroom, account) for classroom in found]


@router.post("/classes", status_code=status.HTTP_201_CREATED, response_model=ClassroomDetail)
def create_classroom(
    body: ClassroomCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> ClassroomDetail:
    """A new class, with the join code students sign up with."""
    classroom = classes.create_classroom(store, teacher, body.name)
    return _classroom_detail(store, classroom, teacher)


@router.get("/classes/{classroom_id}", response_model=ClassroomDetail)
def get_classroom(
    classroom_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> ClassroomDetail:
    return _classroom_detail(store, _classroom_for(store, classroom_id, account), account)


@router.post("/enrollments", response_model=ClassroomView)
def join_classroom(
    body: EnrollmentRequest, store: ClassroomStoreDep, student: CurrentStudent
) -> ClassroomView:
    """Join another class with its code. Joining a class twice is not an error."""
    classroom = classes.join_classroom(store, student, body.join_code)
    return _classroom_view(store, classroom, student)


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
    return _section_view(store, section, teacher, classroom.name)


@router.post(
    "/sections/{section_id}/units", status_code=status.HTTP_201_CREATED, response_model=UnitView
)
def create_unit(
    section_id: str, body: UnitCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> UnitView:
    """A new list of questions at the end of the section."""
    section = classes.section_of_teacher(store, section_id, teacher)
    unit = classes.create_unit(store, section, body.title, body.description)
    return _unit_view(store, unit, teacher, section=section)


@router.get("/units/{unit_id}", response_model=UnitView)
def get_unit(unit_id: str, store: ClassroomStoreDep, account: CurrentAccount) -> UnitView:
    """The list and its questions in order. The student gets their own progress on each."""
    return _unit_view(store, _unit_for(store, unit_id, account), account)


@router.post(
    "/sections/{section_id}/materials",
    status_code=status.HTTP_201_CREATED,
    response_model=MaterialView,
)
def create_material(
    section_id: str, body: MaterialCreate, store: ClassroomStoreDep, teacher: CurrentTeacher
) -> MaterialView:
    """A link or a text at the end of the section."""
    section = classes.section_of_teacher(store, section_id, teacher)
    if body.kind is MaterialKind.LINK:
        material = classes.add_link(store, section, body.title, body.url or "", body.body)
    else:
        material = classes.add_text(store, section, body.title, body.body)
    return _material_view(material)


@router.post(
    "/sections/{section_id}/materials/files",
    status_code=status.HTTP_201_CREATED,
    response_model=MaterialView,
)
async def upload_material(
    section_id: str,
    request: Request,
    store: ClassroomStoreDep,
    teacher: CurrentTeacher,
    settings: SettingsDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    title: Annotated[str, Query(max_length=200)] = "",
) -> MaterialView:
    """Upload a file to the section: the request body is the file itself.

    The raw body and not a multipart form: no new dependency, and the size is
    checked while reading, so an oversized upload is cut off at the limit
    instead of being held in memory first. The type is judged from the name
    and the first bytes, never from the browser's Content-Type.
    """
    section = await run_in_threadpool(classes.section_of_teacher, store, section_id, teacher)
    limit = settings.material_max_bytes
    data = bytearray()
    async for chunk in request.stream():
        data.extend(chunk)
        if len(data) > limit:
            raise PayloadTooLargeError(f"The file is larger than {limit // (1024 * 1024)} MB.")
    material = await run_in_threadpool(
        classes.add_file, store, section, title.strip(), filename, bytes(data)
    )
    return _material_view(material)


# Shown in the browser; the rest are downloaded. Nothing that renders as a page
# is accepted at all (see `classes.FILE_TYPES`).
_INLINE_TYPES = ("application/pdf", "image/", "text/plain")


@router.get("/materials/{material_id}/file")
def material_file(material_id: str, store: ClassroomStoreDep, account: CurrentAccount) -> Response:
    """The uploaded file, for the teacher of the class and its students."""
    material = classes.material_for(store, material_id, account)
    data = store.material_file(material.id) if material.file else None
    if material.file is None or data is None:
        raise NotFoundError(f"Material '{material_id}' has no file.")
    inline = material.file.content_type.startswith(_INLINE_TYPES)
    fallback = material.file.name.encode("ascii", "replace").decode().replace('"', "")
    disposition = (
        f'{"inline" if inline else "attachment"}; filename="{fallback}"; '
        f"filename*=UTF-8''{quote(material.file.name)}"
    )
    headers = {
        "Content-Disposition": disposition,
        "X-Content-Type-Options": "nosniff",
        # Private: a class's slides are not for shared caches.
        "Cache-Control": "private, max-age=300",
    }
    if material.file.content_type != "application/pdf":
        # Browsers' PDF viewers do not run in a sandboxed document; nothing else needs scripts.
        headers["Content-Security-Policy"] = "sandbox; default-src 'none'; img-src 'self'"
    return Response(content=data, media_type=material.file.content_type, headers=headers)


@router.delete("/materials/{material_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_material(material_id: str, store: ClassroomStoreDep, teacher: CurrentTeacher) -> None:
    classes.delete_material(store, material_id, teacher)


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
    return _activity_view(classrooms, activity, teacher)


@router.get("/activities/{activity_id}", response_model=ActivityView)
def get_activity(
    activity_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> ActivityView:
    """The activity as published. The student gets their submissions; the teacher, the class's."""
    return _activity_view(store, _activity_for(store, activity_id, account), account)


@router.post("/activities/{activity_id}/practice", response_model=PracticeResult)
def practice_activity(
    activity_id: str, body: PracticeCreate, store: ClassroomStoreDep, student: CurrentStudent
) -> PracticeResult:
    """Check the student's prediction of the public example's output (docs/adr/0029).

    Practice only: the grade, the submissions and the answered count stay as
    they are. A right answer is remembered, once, for the reading achievement.
    """
    activity = classes.activity_of_student(store, activity_id, student)
    correct, first_time = classes.practice_example(store, activity, student, body.answer)
    return PracticeResult(correct=correct, first_time=first_time)


# ── Submissions ───────────────────────────────────────────────────────────────


@router.post(
    "/activities/{activity_id}/submissions",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=SubmissionView,
)
def create_submission(
    activity_id: str,
    body: SubmissionCreate,
    background: BackgroundTasks,
    store: ClassroomStoreDep,
    runner: SubmissionRunnerDep,
    student: CurrentStudent,
    settings: SettingsDep,
) -> SubmissionView:
    """Queue the student's code and answer at once; poll the submission for the grade.

    Without a sandbox configured this is a 503 before anything is stored: the
    runner dependency refuses first (docs/adr/0027).
    """
    activity = classes.activity_of_student(store, activity_id, student)
    if len(body.source.encode("utf-8")) > settings.submission_max_bytes:
        raise PayloadTooLargeError(
            f"The code is larger than {settings.submission_max_bytes} bytes."
        )
    submission = classes.submit(
        store, activity, student, body.source, hourly_limit=settings.submission_hourly_limit
    )
    background.add_task(classes.evaluate, store, submission.id, runner)
    return _submission_view(store, submission, student)


@router.get("/submissions/{submission_id}", response_model=SubmissionView)
def get_submission(
    submission_id: str, store: ClassroomStoreDep, account: CurrentAccount
) -> SubmissionView:
    """A submission and its grade: the student's own, or one from the teacher's class."""
    submission = classes.submission_for(store, submission_id, account)
    return _submission_view(store, submission, account)
