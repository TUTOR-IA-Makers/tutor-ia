"""The generation pipeline over HTTP.

Every step after the first takes a `run_id`, which is what allows two people —
or two agents — to generate questions at the same time without overwriting each
other's intermediate files. See docs/adr/0003.

There is no `try/except` here by design: services raise domain exceptions and
`codeexpert.api.errors` maps them. An endpoint that needs its own handler is a
sign the exception belongs in that table instead.
"""

import logging

from fastapi import APIRouter

from codeexpert.api.deps import LLMDep, RunnerDep, StoreDep, create_run, open_run
from codeexpert.api.schemas import (
    ApprovalResponse,
    ApproveRequest,
    CodeResponse,
    CreateQuestionRequest,
    CreateQuestionResponse,
    ExportResponse,
    InputRequest,
    InputResponse,
    QuestionDetail,
    QuestionStateResponse,
    RunRequest,
    ScopeResponse,
    StatementRequest,
    StatementResponse,
    TestCaseResponse,
)
from codeexpert.domain import (
    Constraints,
    QuestionState,
    ScopeVerdict,
    Statement,
    load_stored_inputs,
    load_testcases,
)
from codeexpert.errors import RunNotFoundError
from codeexpert.export import export_run
from codeexpert.generation import (
    check_scope,
    create_question,
    generate_code,
    generate_inputs,
    generate_statement,
    generate_testcases,
)
from codeexpert.workspace import INPUTS, SCOPE, SOLUTION, STATEMENT, TESTCASES

logger = logging.getLogger(__name__)
router = APIRouter(tags=["generation"])


@router.post("/gen_statement", response_model=StatementResponse)
async def gen_statement(
    request: StatementRequest, store: StoreDep, llm: LLMDep
) -> StatementResponse:
    """Step 1. Starts a new run unless `run_id` names an existing one."""
    workspace = open_run(request.run_id, store) if request.run_id else create_run(store)
    constraints = Constraints.model_validate(request.model_dump(exclude={"run_id"}))
    statement = generate_statement(workspace, constraints, llm)
    return StatementResponse(
        run_id=workspace.run_id, name=statement.name, statement=statement.statement
    )


@router.post("/gen_code", response_model=CodeResponse)
async def gen_code(request: RunRequest, store: StoreDep, llm: LLMDep) -> CodeResponse:
    """Step 2."""
    workspace = open_run(request.run_id, store)
    return CodeResponse(run_id=workspace.run_id, code=generate_code(workspace, llm))


@router.post("/check_scope", response_model=ScopeResponse)
async def check_scope_endpoint(request: RunRequest, store: StoreDep) -> ScopeResponse:
    """Step 2b. Which structures `solution.c` uses, against the requested ones. No model call.

    A violation is reported, not refused: the answer is `200` with `satisfied: false`.
    """
    workspace = open_run(request.run_id, store)
    verdict = check_scope(workspace)
    return ScopeResponse(run_id=workspace.run_id, **verdict.model_dump(exclude={"satisfied"}))


@router.post("/gen_inputs", response_model=InputResponse)
async def gen_inputs(request: InputRequest, store: StoreDep, llm: LLMDep) -> InputResponse:
    """Step 3."""
    workspace = open_run(request.run_id, store)
    inputs = generate_inputs(workspace, request.qty, llm)
    return InputResponse(run_id=workspace.run_id, inputs=inputs)


@router.post("/gen_testcases", response_model=TestCaseResponse)
async def gen_testcases(
    request: RunRequest, store: StoreDep, runner: RunnerDep
) -> TestCaseResponse:
    """Step 4. The only step that produces ground truth instead of model output."""
    workspace = open_run(request.run_id, store)
    return TestCaseResponse(
        run_id=workspace.run_id, testcases=generate_testcases(workspace, runner)
    )


@router.post("/export_moodle_xml_question", response_model=ExportResponse)
async def export_moodle_xml_question(request: RunRequest, store: StoreDep) -> ExportResponse:
    """Step 5: completes the run, then returns its question as Moodle XML if it is APROVADA.

    A run just generated is completed (it becomes GERADA and can be reviewed) and
    the XML is refused with 409 until it is approved. Writes no file.
    """
    workspace = open_run(request.run_id, store)
    result = export_run(workspace)
    return ExportResponse(
        run_id=workspace.run_id,
        xml=result.xml,
        question_count=result.question_count,
    )


@router.post("/create_question", response_model=CreateQuestionResponse)
async def create_question_endpoint(
    request: CreateQuestionRequest,
    store: StoreDep,
    llm: LLMDep,
    runner: RunnerDep,
) -> CreateQuestionResponse:
    """Every step in one call. No XML: the question is GERADA until someone approves it."""
    workspace = (
        open_run(request.statement_request.run_id, store)
        if request.statement_request.run_id
        else create_run(store)
    )
    constraints = Constraints.model_validate(
        request.statement_request.model_dump(exclude={"run_id"})
    )
    quantity = request.input_request.qty if request.input_request else request.qty

    result = create_question(workspace, constraints, quantity, llm, runner)
    return CreateQuestionResponse(
        run_id=result.run_id,
        state=workspace.state,
        statement=result.statement,
        code=result.code,
        scope=result.scope,
        inputs=result.inputs,
        testcases=result.testcases,
    )


@router.get("/questions/{run_id}", response_model=QuestionDetail)
async def get_question(run_id: str, store: StoreDep) -> QuestionDetail:
    """Everything the review screen needs, in one call.

    A run that has not finished step 5 is a draft and answers 404, so a generation
    that failed halfway never shows up as a question. See docs/adr/0012.
    """
    workspace = open_run(run_id, store)
    if not workspace.is_complete():
        raise RunNotFoundError(f"Question '{run_id}' is not complete. Finish the run to see it.")
    return QuestionDetail(
        run_id=run_id,
        state=workspace.state,
        statement=Statement.model_validate(workspace.read_json(STATEMENT)),
        code=workspace.read_text(SOLUTION),
        scope=(
            ScopeVerdict.model_validate(workspace.read_json(SCOPE))
            if workspace.exists(SCOPE)
            else None
        ),
        inputs=load_stored_inputs(workspace.read_json(INPUTS)["inputs"]),
        testcases=load_testcases(workspace.read_json(TESTCASES)["testcases"]),
        metadata=workspace.read_metadata(),
    )


# Review actions. Which state may follow which is decided in codeexpert.lifecycle;
# an action the current state forbids is a 409 from InvalidTransitionError. G3-5
# adds the rejection reason.


@router.post("/questions/{run_id}/approve", response_model=ApprovalResponse)
async def approve_question(
    run_id: str, request: ApproveRequest, store: StoreDep
) -> ApprovalResponse:
    """GERADA → APROVADA, recording who and when.

    Approving an APROVADA question again answers 200 with the first record.
    Any other state, FALHOU_VERIFICACAO above all, is a 409.
    """
    workspace = open_run(run_id, store)
    metadata = workspace.approve(request.approved_by)
    return ApprovalResponse(
        run_id=run_id,
        state=QuestionState.APROVADA,
        reviewed=metadata.reviewed,
        approved_by=metadata.approved_by,
        approved_at=metadata.approved_at,
    )


@router.post("/questions/{run_id}/reject", response_model=QuestionStateResponse)
async def reject_question(run_id: str, store: StoreDep) -> QuestionStateResponse:
    """GERADA or FALHOU_VERIFICACAO → REJEITADA. Anything else is a 409."""
    workspace = open_run(run_id, store)
    state = workspace.transition(QuestionState.REJEITADA)
    return QuestionStateResponse(run_id=run_id, state=state)
