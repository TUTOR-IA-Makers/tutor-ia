"""The resource API the web client calls: create, follow, read and list questions.

The browser asks for a question and polls; the server chains the five steps in
a background job whose state lives in the store, so a restart leaves it
`INTERROMPIDO` and resumable instead of lost. See docs/adr/0013, docs/adr/0017
and docs/architecture/frontend-integracao.md.

A question is a run that was started here, so its id is the run id. Runs
started through the RPC routes have no `draft.json` and are not questions to
this API.

The routes are `def`, not `async def`: every store call blocks, and FastAPI runs
plain functions in its thread pool instead of on the event loop.
"""

import logging
from datetime import UTC, datetime
from typing import Annotated

from fastapi import APIRouter, BackgroundTasks, Depends, Query, Response, status

from codeexpert.api.deps import (
    CurrentTeacher,
    LLMDep,
    RunnerDep,
    SettingsDep,
    StoreDep,
    TestRunQuotaDep,
    create_run,
    open_run,
    require_web_client,
)
from codeexpert.api.drafts import QuestionDraft, plan_batch, plan_structures, to_constraints
from codeexpert.api.library import LISTED_ARTIFACTS, PENDING_TITLE, LibraryQuery, list_questions
from codeexpert.api.ownership import (
    DELETED_KEY,
    OWNER_KEY,
    generation_retry_after,
    listing_visible_to,
    visible_to,
)
from codeexpert.api.schemas import (
    BatchCreatedResponse,
    BatchPlanRequest,
    BatchPlanResponse,
    BatchRequest,
    ConstraintCheckView,
    CreatedResponse,
    DeletionRequest,
    GenerationResponse,
    JobView,
    MoodleExportRequest,
    QuestionPage,
    QuestionResource,
    SolutionUpdate,
    StatementUpdate,
    StatementView,
    TestCaseCreate,
    TestCaseUpdate,
    TestCaseView,
)
from codeexpert.api.statement_view import StatementParts, join_statement, split_statement
from codeexpert.domain import (
    MAX_TEST_CASES,
    JobRecord,
    JobState,
    QuestionState,
    ScopeVerdict,
    Statement,
    StructureCheck,
    load_testcases,
)
from codeexpert.errors import (
    BatchTooLargeError,
    InvalidTransitionError,
    RunNotFoundError,
    TooManyRequestsError,
)
from codeexpert.export.moodle import export_questions, read_questions
from codeexpert.generation.edit import (
    add_testcase,
    edit_solution,
    edit_testcase,
    relabel_testcase,
    remove_testcase,
)
from codeexpert.generation.job import (
    GenerationProgress,
    claim_resume,
    read_progress,
    run_generation,
    start_job,
)
from codeexpert.generation.testcases import CaseResult, rerun_testcases
from codeexpert.store import ArtifactStore
from codeexpert.workspace import (
    DRAFT,
    SCOPE,
    SOLUTION,
    STATEMENT,
    TESTCASES,
    TESTRUN,
    RunWorkspace,
)

logger = logging.getLogger(__name__)
# Every route needs a session, and every write the web client's header.
router = APIRouter(
    prefix="/api/v1",
    tags=["questions"],
    dependencies=[Depends(require_web_client)],
)


def _open_question(
    question_id: str, store: ArtifactStore, teacher_id: str
) -> tuple[RunWorkspace, QuestionDraft]:
    """The question, if it exists and this teacher may see it.

    Another teacher's question is a 404, the same as one that does not exist:
    a 403 would confirm that the id is real.
    """
    workspace = open_run(question_id, store)
    not_found = RunNotFoundError(
        f"Question '{question_id}' not found. Create one with POST /api/v1/questions."
    )
    if not workspace.exists(DRAFT):
        raise not_found
    raw = workspace.read_json(DRAFT)
    if not visible_to(raw, teacher_id):
        raise not_found
    return workspace, QuestionDraft.model_validate(raw)


def _open_editable(
    question_id: str, store: ArtifactStore, teacher_id: str
) -> tuple[RunWorkspace, QuestionDraft]:
    """The question, if it is still `GERADA`: the only state a teacher may edit.

    An approved question is final, and one still generating or that failed
    verification has no complete solution to edit yet.
    """
    workspace, draft = _open_question(question_id, store, teacher_id)
    current = read_progress(workspace).state
    if current is not QuestionState.GERADA:
        raise _conflict(
            f"Question '{question_id}' is {current.value}; only GERADA can be edited.",
            question_id,
        )
    return workspace, draft


def _case_index(workspace: RunWorkspace, question_id: str, case_id: str) -> int:
    """Position of `caso-N` in the stored cases, or a 404 saying which ids exist."""
    count = len(workspace.read_json(TESTCASES)["testcases"])
    number = case_id.removeprefix("caso-")
    if case_id.startswith("caso-") and number.isdecimal() and 1 <= int(number) <= count:
        return int(number) - 1
    raise RunNotFoundError(
        f"Test case '{case_id}' not found in question '{question_id}'. Use caso-1 to caso-{count}."
    )


def _conflict(message: str, question_id: str) -> InvalidTransitionError:
    error = InvalidTransitionError(message)
    error.run_id = question_id
    return error


def _job(job: JobRecord) -> JobView:
    return JobView(
        state=job.state,
        step=job.step,
        resumable=job.state is JobState.INTERROMPIDO,
        updated_at=job.updated_at,
    )


def _generation(question_id: str, progress: GenerationProgress) -> GenerationResponse:
    return GenerationResponse(
        question_id=question_id,
        run_id=question_id,
        status=progress.state,
        completed_steps=progress.completed_steps,
        failure_reason=progress.failure_reason,
        job=_job(progress.job),
    )


def _check_daily_limit(store: ArtifactStore, teacher_id: str, limit: int, requested: int) -> None:
    """Raise unless the teacher may start `requested` generations now.

    Each generation is paid to the model provider, so a teacher may start `limit`
    of them in any 24 hours. A batch is all or nothing: a 429 when it does not fit
    yet, a 422 when it never will. A limit of 0 is no limit.
    """
    if limit == 0:
        return
    if requested > limit:
        raise BatchTooLargeError(
            f"A batch of {requested} questions is more than the daily limit of {limit} "
            f"generations. Ask for {limit} or fewer."
        )
    retry_after = generation_retry_after(
        store.list_runs((DRAFT,)), teacher_id, limit, datetime.now(UTC), requested
    )
    if retry_after is not None:
        raise TooManyRequestsError(
            f"Daily limit of {limit} generations reached"
            + (f"; there is no room for {requested} more." if requested > 1 else "."),
            retry_after,
        )


def _start_generation(
    draft: QuestionDraft,
    background: BackgroundTasks,
    store: ArtifactStore,
    llm: LLMDep,
    runner: RunnerDep,
    teacher_id: str,
) -> str:
    """Create one question from the draft and queue its generation. Returns its id."""
    constraints = to_constraints(draft)
    workspace = create_run(store)
    # The job record first, then the draft: a question is visible from the draft
    # on, and it must never be visible without a job saying where it stands.
    start_job(workspace)
    # Written before the job starts, so a poll that arrives first already finds
    # a question in GERANDO instead of a 404.
    # The owner is set here and never read from the body: QuestionDraft has no
    # such field, so a client cannot create a question in someone else's name.
    workspace.write_json(DRAFT, {**draft.model_dump(mode="json"), OWNER_KEY: teacher_id})
    background.add_task(run_generation, workspace, constraints, draft.test_case_count, llm, runner)
    logger.info("Run %s — generation queued", workspace.run_id)
    return workspace.run_id


@router.post(
    "/questions",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=CreatedResponse,
)
def create_question_resource(
    draft: QuestionDraft,
    background: BackgroundTasks,
    store: StoreDep,
    llm: LLMDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    settings: SettingsDep,
) -> CreatedResponse:
    """Start a generation and answer at once; poll `/generation` to follow it.

    A teacher may start `daily_generation_limit` generations in any 24 hours;
    the next is a 429 saying when to try again.
    """
    _check_daily_limit(store, teacher.id, settings.daily_generation_limit, 1)
    return CreatedResponse(id=_start_generation(draft, background, store, llm, runner, teacher.id))


@router.post(
    "/questions/batch",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=BatchCreatedResponse,
)
def create_question_batch(
    request: BatchRequest,
    background: BackgroundTasks,
    store: StoreDep,
    llm: LLMDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    settings: SettingsDep,
) -> BatchCreatedResponse:
    """Start `count` generations from one draft and answer at once with their ids.

    The required structures are shared out among the questions, combined
    across families, as `/batch/plan` previews; allowed and forbidden hold for
    all of them. Each question is an ordinary one, with its own job and its own
    draft: it is followed, resumed, reviewed and exported alone. The generations
    run one after another, in the order of `ids`, so the last ones wait in
    GERANDO with no step done yet.

    The daily limit counts every question of the batch, and the batch is all or
    nothing: when there is no room for all of it, nothing is created.
    """
    _check_daily_limit(store, teacher.id, settings.daily_generation_limit, request.count)
    return BatchCreatedResponse(
        ids=[
            _start_generation(draft, background, store, llm, runner, teacher.id)
            for draft in plan_batch(request.draft, request.count)
        ]
    )


@router.post("/questions/batch/plan", response_model=BatchPlanResponse)
def plan_question_batch(request: BatchPlanRequest, _: CurrentTeacher) -> BatchPlanResponse:
    """The structures each question of the batch would get. Creates nothing and calls no model.

    The form shows it while the teacher fills it in, so it takes only the
    structures, not a whole valid draft. It is the same function `/batch` uses,
    so the preview is what will be generated.
    """
    return BatchPlanResponse(questions=plan_structures(request.structures, request.count))


@router.get("/questions", response_model=QuestionPage)
def list_question_resources(
    query: Annotated[LibraryQuery, Query()], store: StoreDep, teacher: CurrentTeacher
) -> QuestionPage:
    """The library: questions in any state, newest first, filtered and paginated.

    No match, no questions at all and a page past the end are all `200` with an
    empty `items`; `total` says which of the three it is.
    """
    listings = [
        listing
        for listing in store.list_runs(LISTED_ARTIFACTS)
        if listing_visible_to(listing, teacher.id)
    ]
    return list_questions(listings, query)


@router.get("/questions/{question_id}/generation", response_model=GenerationResponse)
def get_generation(
    question_id: str, store: StoreDep, teacher: CurrentTeacher
) -> GenerationResponse:
    workspace, _ = _open_question(question_id, store, teacher.id)
    return _generation(question_id, read_progress(workspace))


@router.post(
    "/questions/{question_id}/resume",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=GenerationResponse,
)
def resume_generation(
    question_id: str,
    background: BackgroundTasks,
    store: StoreDep,
    llm: LLMDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
) -> GenerationResponse:
    """Continue an `INTERROMPIDO` generation from the first step not yet recorded.

    Steps already finished are not run again, so no model call is paid twice.
    Anything other than `INTERROMPIDO` is a 409. Poll `/generation` to follow it.
    """
    workspace, draft = _open_question(question_id, store, teacher.id)
    claim_resume(workspace)
    background.add_task(
        run_generation, workspace, to_constraints(draft), draft.test_case_count, llm, runner
    )
    return _generation(question_id, read_progress(workspace))


def _statement_view(statement: Statement | None) -> StatementView:
    if statement is None:
        return StatementView(text="")
    parts = split_statement(statement.name, statement.statement)
    return StatementView(text=parts.text, input=parts.input, output=parts.output)


def _where(check: StructureCheck) -> str:
    # Teacher-facing, so Portuguese; the line numbers are those of the solution
    # shown on the same screen.
    if not check.lines:
        return "Não aparece na solução."
    if len(check.lines) == 1:
        return f"Usada na linha {check.lines[0]}."
    *rest, last = check.lines
    return f"Usada nas linhas {', '.join(map(str, rest))} e {last}."


def _constraint_checks(workspace: RunWorkspace) -> list[ConstraintCheckView]:
    """The scope verdict as the review screen reads it; empty before the check has run."""
    if not workspace.exists(SCOPE):
        return []
    verdict = ScopeVerdict.model_validate(workspace.read_json(SCOPE))
    return [
        ConstraintCheckView(
            structure_id=check.structure.value,
            rule=check.rule,
            satisfied=check.satisfied,
            detail=_where(check),
        )
        for check in verdict.checks
    ]


def _case_results(workspace: RunWorkspace, count: int) -> list[CaseResult | None]:
    """The last re-run's result for each case, or None where nothing was run.

    A stored run whose length no longer matches the cases is ignored rather than
    shown against the wrong rows.
    """
    if not workspace.exists(TESTRUN):
        return [None] * count
    stored = [CaseResult.model_validate(item) for item in workspace.read_json(TESTRUN)["results"]]
    return list(stored) if len(stored) == count else [None] * count


def _resource(question_id: str, workspace: RunWorkspace, draft: QuestionDraft) -> QuestionResource:
    progress = read_progress(workspace)
    metadata = workspace.read_metadata()

    statement = (
        Statement.model_validate(workspace.read_json(STATEMENT))
        if workspace.exists(STATEMENT)
        else None
    )
    cases = (
        load_testcases(workspace.read_json(TESTCASES)["testcases"])
        if workspace.exists(TESTCASES)
        else []
    )
    results = _case_results(workspace, len(cases))
    return QuestionResource(
        id=question_id,
        code=question_id,
        title=statement.name if statement else PENDING_TITLE,
        description=draft.context or "",
        content_id=draft.content_id,
        difficulty_min=draft.difficulty_min,
        difficulty_max=draft.difficulty_max,
        status=progress.state,
        test_case_count=len(cases) if cases else draft.test_case_count,
        created_at=metadata.created_at,
        statement=_statement_view(statement),
        solution=workspace.read_text(SOLUTION) if workspace.exists(SOLUTION) else None,
        test_cases=[
            TestCaseView(
                id=f"caso-{index}",
                input=case.input,
                expected_output=case.output,
                actual_output=result.actual_output if result else None,
                passed=result.passed if result else None,
                time_ms=result.time_ms if result else None,
                category=case.category,
                visibility=case.visibility,
            )
            for index, (case, result) in enumerate(zip(cases, results, strict=True), start=1)
        ],
        structures=draft.structures,
        constraints=_constraint_checks(workspace),
        failure_reason=progress.failure_reason,
        reviewed=metadata.reviewed,
        approved_by=metadata.approved_by,
        approved_at=metadata.approved_at,
        job=_job(progress.job),
    )


@router.get("/questions/{question_id}", response_model=QuestionResource)
def get_question_resource(
    question_id: str, store: StoreDep, teacher: CurrentTeacher
) -> QuestionResource:
    """The question in whatever state it is in.

    The client loads the question before choosing between the progress and the
    review screen, so a question still in GERANDO answers with what exists so far
    rather than a 404.
    """
    workspace, draft = _open_question(question_id, store, teacher.id)
    return _resource(question_id, workspace, draft)


@router.post("/questions/{question_id}/test-runs", response_model=QuestionResource)
def run_test_cases(
    question_id: str,
    store: StoreDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    quota: TestRunQuotaDep,
) -> QuestionResource:
    """The review screen's "Executar casos": run the solution again and compare.

    Explicit, never on GET: it compiles and runs generated C, which a page load
    must not trigger. The question's state is untouched. A question that has no
    solution or no test cases yet is a 409.
    """
    workspace, draft = _open_question(question_id, store, teacher.id)
    if not (workspace.exists(SOLUTION) and workspace.exists(TESTCASES)):
        raise _conflict(
            f"Question '{question_id}' has no solution and test cases to run yet.", question_id
        )
    quota.charge()
    rerun_testcases(workspace, runner)
    return _resource(question_id, workspace, draft)


@router.post("/questions/{question_id}/approve", response_model=QuestionResource)
def approve_question_resource(
    question_id: str, store: StoreDep, teacher: CurrentTeacher
) -> QuestionResource:
    """The review screen's Aprovar button. Same rules as `POST /questions/{id}/approve`.

    The approver is the signed-in teacher, never a name from the body, so no
    one can approve in someone else's name. Answers with the whole question, as
    the client replaces its copy with it.
    """
    workspace, draft = _open_question(question_id, store, teacher.id)
    workspace.approve(teacher.name)
    return _resource(question_id, workspace, draft)


@router.post("/questions/{question_id}/reject", response_model=QuestionResource)
def reject_question_resource(
    question_id: str, store: StoreDep, teacher: CurrentTeacher
) -> QuestionResource:
    """GERADA or FALHOU_VERIFICACAO → REJEITADA. Anything else is a 409."""
    workspace, draft = _open_question(question_id, store, teacher.id)
    workspace.transition(QuestionState.REJEITADA)
    return _resource(question_id, workspace, draft)


@router.post(
    "/questions/{question_id}/regenerate",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=CreatedResponse,
)
def regenerate_question(
    question_id: str,
    background: BackgroundTasks,
    store: StoreDep,
    llm: LLMDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    settings: SettingsDep,
) -> CreatedResponse:
    """Generate the same request again, as a new question with a new id.

    A new run and not the old one restarted: APROVADA and REJEITADA are final,
    and a failed run is the record of why it failed. The old question stays as
    it is. A question still generating is a 409.
    """
    workspace, draft = _open_question(question_id, store, teacher.id)
    if read_progress(workspace).state is QuestionState.GERANDO:
        raise _conflict(f"Question '{question_id}' is still being generated.", question_id)
    return create_question_resource(draft, background, store, llm, runner, teacher, settings)


def _deletable(workspace: RunWorkspace) -> bool:
    """Whether the question may be deleted: anything but GERANDO."""
    return read_progress(workspace).state is not QuestionState.GERANDO


def _hide(workspace: RunWorkspace) -> None:
    raw = workspace.read_json(DRAFT)
    workspace.write_json(DRAFT, {**raw, DELETED_KEY: datetime.now(UTC).isoformat()})
    logger.info("Run %s — deleted by its teacher", workspace.run_id)


@router.delete("/questions/{question_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_question(question_id: str, store: StoreDep, teacher: CurrentTeacher) -> Response:
    """Hide the question from the library and from every route here, in any state but GERANDO.

    Not removed from the store: it still counts towards the daily limit, and its
    run stays as the record of what was generated (see `api/ownership.py`). A
    question still generating is a 409, so a job never writes into a question
    nobody can see. Deleting it again, like any unknown id, is a 404.
    """
    workspace, _ = _open_question(question_id, store, teacher.id)
    if not _deletable(workspace):
        raise _conflict(
            f"Question '{question_id}' is still being generated. Delete it when it finishes.",
            question_id,
        )
    _hide(workspace)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/questions/deletions", status_code=status.HTTP_204_NO_CONTENT)
def delete_questions(
    request: DeletionRequest, store: StoreDep, teacher: CurrentTeacher
) -> Response:
    """The library's bulk "Excluir": the same as `DELETE /questions/{id}`, for many at once.

    All or nothing, like the export: an id that is not found is a 404, and the
    409 names every question still generating, so the teacher fixes the
    selection in one pass. Nothing is deleted in either case.
    """
    ids = list(dict.fromkeys(request.question_ids))
    workspaces = [_open_question(question_id, store, teacher.id)[0] for question_id in ids]
    generating = [
        question_id
        for question_id, workspace in zip(ids, workspaces, strict=True)
        if not _deletable(workspace)
    ]
    if generating:
        names = ", ".join(f"'{question_id}'" for question_id in generating)
        raise _conflict(
            f"Still being generated, so nothing was deleted: {names}. "
            "Remove them from the selection or wait for them to finish.",
            generating[0],
        )
    for workspace in workspaces:
        _hide(workspace)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/questions/{question_id}/statement", response_model=QuestionResource)
def update_statement(
    question_id: str, update: StatementUpdate, store: StoreDep, teacher: CurrentTeacher
) -> QuestionResource:
    """The teacher's edit of a GERADA statement. The title is kept.

    The parts are joined back into the single text the export reads. An approved
    question is final, so only GERADA is editable; anything else is a 409.
    """
    workspace, draft = _open_editable(question_id, store, teacher.id)
    statement = Statement.model_validate(workspace.read_json(STATEMENT))
    parts = StatementParts(text=update.text, input=update.input, output=update.output)
    edited = Statement(name=statement.name, statement=join_statement(statement.name, parts))
    workspace.write_json(STATEMENT, edited.model_dump(mode="json"))
    return _resource(question_id, workspace, draft)


@router.patch("/questions/{question_id}/solution", response_model=QuestionResource)
def update_solution(
    question_id: str,
    update: SolutionUpdate,
    store: StoreDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    quota: TestRunQuotaDep,
) -> QuestionResource:
    """The teacher's edit of a GERADA solution, verified before it is saved.

    It is compiled, checked against the requested structures and run on the
    question's inputs; the expected outputs become what it prints. One that does
    not compile, breaks the scope or does not finish is a 422 and nothing is
    saved. Outputs are never accepted from the client.
    """
    workspace, draft = _open_editable(question_id, store, teacher.id)
    quota.charge()
    edit_solution(workspace, update.code, runner)
    return _resource(question_id, workspace, draft)


@router.post(
    "/questions/{question_id}/test-cases",
    status_code=status.HTTP_201_CREATED,
    response_model=QuestionResource,
)
def create_test_case(
    question_id: str,
    case: TestCaseCreate,
    store: StoreDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    quota: TestRunQuotaDep,
) -> QuestionResource:
    """Add a test case at the end of a GERADA question.

    The expected output comes from running the stored solution on the new
    input, never from the body (rule 4). An input that does not finish is a 422
    and saves nothing; a question that already has `MAX_TEST_CASES` is a 409.
    """
    workspace, draft = _open_editable(question_id, store, teacher.id)
    if len(workspace.read_json(TESTCASES)["testcases"]) >= MAX_TEST_CASES:
        raise _conflict(
            f"Question '{question_id}' already has {MAX_TEST_CASES} test cases, the most allowed.",
            question_id,
        )
    quota.charge()
    add_testcase(workspace, case.input, runner, category=case.category, visibility=case.visibility)
    return _resource(question_id, workspace, draft)


@router.patch("/questions/{question_id}/test-cases/{case_id}", response_model=QuestionResource)
def update_test_case(
    question_id: str,
    case_id: str,
    update: TestCaseUpdate,
    store: StoreDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    quota: TestRunQuotaDep,
) -> QuestionResource:
    """Change a GERADA question's test case: its input, category or visibility.

    A new input has its output recomputed by running the solution. Category and
    visibility are labels and run nothing. Both together: the input first, so a
    new input that does not finish (422) leaves the labels unchanged as well.
    """
    workspace, draft = _open_editable(question_id, store, teacher.id)
    index = _case_index(workspace, question_id, case_id)
    if update.input is not None:
        quota.charge()  # labels alone run nothing and cost nothing
        edit_testcase(workspace, index, update.input, runner)
    if labels := update.labels():
        relabel_testcase(workspace, index, labels)
    return _resource(question_id, workspace, draft)


@router.delete("/questions/{question_id}/test-cases/{case_id}", response_model=QuestionResource)
def delete_test_case(
    question_id: str,
    case_id: str,
    store: StoreDep,
    runner: RunnerDep,
    teacher: CurrentTeacher,
    quota: TestRunQuotaDep,
) -> QuestionResource:
    """Remove a test case from a GERADA question. The last one cannot be removed (409)."""
    workspace, draft = _open_editable(question_id, store, teacher.id)
    index = _case_index(workspace, question_id, case_id)
    if len(workspace.read_json(TESTCASES)["testcases"]) == 1:
        raise _conflict(
            f"Question '{question_id}' needs at least one test case; edit it instead.",
            question_id,
        )
    quota.charge()  # the remaining cases are run again
    remove_testcase(workspace, index, runner)
    return _resource(question_id, workspace, draft)


EXPORT_FILENAME = "questoes_milani.xml"


@router.post("/exports/moodle", response_class=Response)
def export_moodle(
    request: MoodleExportRequest, store: StoreDep, teacher: CurrentTeacher
) -> Response:
    """One Moodle CodeRunner XML file with the chosen questions, for download.

    Only APROVADA questions are exported, and the exporter is what refuses the
    rest: the 409 names every one of them, so the teacher fixes the selection in
    one pass instead of one refusal per question, and nothing is sent.
    """
    workspaces = [
        _open_question(question_id, store, teacher.id)[0]
        for question_id in dict.fromkeys(request.question_ids)
    ]
    return Response(
        # Named by the state the library shows: a stopped generation reads FALHOU_VERIFICACAO.
        content=export_questions(
            read_questions(workspaces, lambda workspace: read_progress(workspace).state)
        ),
        media_type="application/xml",
        headers={"Content-Disposition": f'attachment; filename="{EXPORT_FILENAME}"'},
    )
