"""Who may see what, and the response models the classroom routes build (docs/adr/0027).

Shared by the class, material and submission routes. Each function hides from a
role what is not theirs: the join code and roster from students, private cases
from the student who sent the code.
"""

from codeexpert.accounts import Account, Role
from codeexpert.api.classroom_schemas import (
    ActivitySummaryView,
    ActivityView,
    CaseResultView,
    ClassroomDetail,
    ClassroomView,
    ExampleCaseView,
    MaterialView,
    ScopeCheckView,
    SectionItemView,
    SectionView,
    StructureRuleView,
    StudentResultView,
    StudentRow,
    SubmissionSummaryView,
    SubmissionView,
    UnitView,
)
from codeexpert.api.statement_view import split_statement
from codeexpert.classroom import (
    Activity,
    Classroom,
    ClassroomStore,
    Material,
    Section,
    Submission,
    Unit,
    submissions,
)
from codeexpert.classroom import service as classes
from codeexpert.domain import CaseVisibility, StructureCheck


def is_teacher(account: Account) -> bool:
    return account.role is Role.PROFESSOR


def classroom_for(store: ClassroomStore, classroom_id: str, account: Account) -> Classroom:
    if is_teacher(account):
        return classes.classroom_of_teacher(store, classroom_id, account)
    return classes.classroom_of_student(store, classroom_id, account)


def unit_for(store: ClassroomStore, unit_id: str, account: Account) -> Unit:
    if is_teacher(account):
        return classes.unit_of_teacher(store, unit_id, account)
    return classes.unit_of_student(store, unit_id, account)


def activity_for(store: ClassroomStore, activity_id: str, account: Account) -> Activity:
    if is_teacher(account):
        return classes.activity_of_teacher(store, activity_id, account)
    return classes.activity_of_student(store, activity_id, account)


# ── Responses ─────────────────────────────────────────────────────────────────────


def classroom_view(store: ClassroomStore, classroom: Classroom, account: Account) -> ClassroomView:
    teacher = is_teacher(account)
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


def activity_summary(
    store: ClassroomStore, activity: Activity, account: Account
) -> ActivitySummaryView:
    if is_teacher(account):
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
        best_grade=submissions.best_grade(mine),
    )


def material_view(material: Material) -> MaterialView:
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


def unit_view(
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
            activity_summary(store, activity, account)
            for activity in store.unit_activities(unit.id)
        ],
    )


def section_view(
    store: ClassroomStore, section: Section, account: Account, classroom_name: str
) -> SectionView:
    # Lists and materials share one sequence of positions, so they interleave
    # the way the teacher added them.
    entries: list[tuple[int, SectionItemView]] = [
        (
            unit.position,
            SectionItemView(
                kind="lista",
                unit=unit_view(store, unit, account, classroom_name, section),
                material=None,
            ),
        )
        for unit in store.section_units(section.id)
    ]
    entries += [
        (
            material.position,
            SectionItemView(kind="material", unit=None, material=material_view(material)),
        )
        for material in store.materials(section.id)
    ]
    return SectionView(
        id=section.id,
        title=section.title,
        description=section.description,
        items=[item for _, item in sorted(entries, key=lambda entry: entry[0])],
    )


def classroom_detail(
    store: ClassroomStore, classroom: Classroom, account: Account
) -> ClassroomDetail:
    base = classroom_view(store, classroom, account)
    return ClassroomDetail(
        **base.model_dump(),
        sections=[
            section_view(store, section, account, classroom.name)
            for section in store.sections(classroom.id)
        ],
        activities=[
            activity_summary(store, activity, account)
            for activity in store.activities(classroom.id)
        ],
        students=(
            [
                StudentRow(name=enrollment.student_name, enrolled_at=enrollment.enrolled_at)
                for enrollment in store.enrollments(classroom.id)
            ]
            if is_teacher(account)
            else None
        ),
    )


def submission_summary(submission: Submission) -> SubmissionSummaryView:
    return SubmissionSummaryView(
        id=submission.id,
        submitted_at=submission.submitted_at,
        state=submission.state,
        grade=submission.result.grade if submission.result else None,
    )


def student_results(store: ClassroomStore, activity: Activity) -> list[StudentResultView]:
    rows = []
    for enrollment in store.enrollments(activity.classroom_id):
        theirs = store.submissions(activity.id, enrollment.student_id)
        rows.append(
            StudentResultView(
                student_name=enrollment.student_name,
                submission_count=len(theirs),
                best_grade=submissions.best_grade(theirs),
                last_state=theirs[0].state if theirs else None,
                last_submission_id=theirs[0].id if theirs else None,
            )
        )
    return rows


def activity_view(store: ClassroomStore, activity: Activity, account: Account) -> ActivityView:
    snapshot = activity.snapshot
    parts = split_statement(snapshot.statement.name, snapshot.statement.statement)
    classroom = store.get_classroom(activity.classroom_id)
    unit = store.get_unit(activity.unit_id) if activity.unit_id else None
    teacher = is_teacher(account)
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
            else [submission_summary(item) for item in store.submissions(activity.id, account.id)]
        ),
        results=student_results(store, activity) if teacher else None,
    )


def _where(check: StructureCheck) -> str:
    # Student- and teacher-facing, so Portuguese. Lines are the submitted code's.
    if not check.lines:
        return "Não aparece no código."
    if len(check.lines) == 1:
        return f"Usada na linha {check.lines[0]}."
    *rest, last = check.lines
    return f"Usada nas linhas {', '.join(map(str, rest))} e {last}."


def submission_view(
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
                    crashed=outcome.crashed,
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
