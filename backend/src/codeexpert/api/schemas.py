"""Wire contracts.

Separate from `codeexpert.domain` on purpose: the entities are free to change
shape without silently changing the API, and every response carries the `run_id`
so a client can drive the pipeline one step at a time.
"""

from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    Field,
    StringConstraints,
    field_validator,
    model_validator,
)

from codeexpert.accounts import Role
from codeexpert.api.drafts import QuestionDraft, StructureRules
from codeexpert.domain import (
    CaseCategory,
    CaseVisibility,
    Constraints,
    Difficulty,
    JobState,
    LabeledInput,
    QuestionState,
    RunMetadata,
    ScopeVerdict,
    Statement,
    StoredInput,
    TestCase,
)

_STATE_DESCRIPTION = "Lifecycle state. Only APROVADA may reach a student. See docs/adr/0015."


class StatementRequest(Constraints):
    """Constraints, plus an optional run to append to."""

    run_id: str | None = Field(
        default=None,
        description="Reuse an existing run. Omit to start a new one.",
    )


class RunRequest(BaseModel):
    run_id: str


class InputRequest(RunRequest):
    qty: int = Field(default=10, ge=1, le=100)


class CreateQuestionRequest(BaseModel):
    statement_request: StatementRequest = StatementRequest()
    input_request: InputRequest | None = None
    qty: int = Field(default=10, ge=1, le=100)


class HealthResponse(BaseModel):
    status: str = "ok"
    version: str
    commit: str | None = Field(
        default=None,
        description="Commit this instance was deployed from. Null when not deployed by CI.",
    )


class ConfigResponse(BaseModel):
    model: str
    api_base_url: str
    api_key_configured: bool
    workspace_root: str
    provider_reachable: bool | None = None
    status: str


class StatementResponse(BaseModel):
    run_id: str
    name: str
    statement: str


class CodeResponse(BaseModel):
    run_id: str
    code: str


class ScopeResponse(ScopeVerdict):
    """The scope verdict on the run's solution. See docs/adr/0022."""

    run_id: str


class InputResponse(BaseModel):
    run_id: str
    inputs: list[LabeledInput]


class TestCaseResponse(BaseModel):
    run_id: str
    testcases: list[TestCase]


class ExportResponse(BaseModel):
    run_id: str
    xml: str = Field(description="Moodle CodeRunner XML with this question alone, ready to import.")
    question_count: int


class CreateQuestionResponse(BaseModel):
    run_id: str
    state: QuestionState = Field(description=_STATE_DESCRIPTION)
    statement: Statement
    code: str
    scope: ScopeVerdict
    inputs: list[LabeledInput]
    testcases: list[TestCase]


class QuestionDetail(BaseModel):
    """Everything the review screen needs, in one response."""

    run_id: str
    state: QuestionState = Field(description=_STATE_DESCRIPTION)
    statement: Statement
    code: str
    scope: ScopeVerdict | None = Field(
        default=None, description="Null for a run that never went through the scope check."
    )
    inputs: list[StoredInput]
    testcases: list[TestCase]
    metadata: RunMetadata


class QuestionStateResponse(BaseModel):
    """The state after a review action.

    Not the whole question: a question that failed verification can be rejected
    but has no complete set of artefacts to show.
    """

    run_id: str
    state: QuestionState = Field(description=_STATE_DESCRIPTION)


ApproverName = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=120)
]


class ApproveRequest(BaseModel):
    """Who is approving. From the body until there is a session (G8-1)."""

    approved_by: ApproverName = Field(
        description="Name of the teacher responsible for the question. Required, not blank."
    )


_APPROVED_BY = "Who approved. Null until approved; a repeated approval keeps the first."
_APPROVED_AT = "When it was approved, ISO 8601 in UTC. Null until approved."
_REVIEWED = "True once a teacher approved the question."


class ApprovalResponse(QuestionStateResponse):
    """The state after an approval, and the approval record it left."""

    reviewed: bool = Field(description=_REVIEWED)
    approved_by: str | None = Field(description=_APPROVED_BY)
    approved_at: str | None = Field(description=_APPROVED_AT)


# ── Resource API under /api/v1 ───────────────────────────────────────────────
# Field names follow frontend/src/services/http/dto.ts, which validates every
# response with zod: a renamed field here is a ResponseShapeError on the screen.


class CreatedResponse(BaseModel):
    id: str


BATCH_MAX = 10


class BatchRequest(BaseModel):
    """The body of `POST /api/v1/questions/batch`: one draft, `count` questions from it."""

    draft: QuestionDraft
    count: int = Field(
        ge=1,
        le=BATCH_MAX,
        description="How many questions to generate from the draft, each one on its own.",
    )


class BatchPlanRequest(BaseModel):
    """The body of `POST /api/v1/questions/batch/plan`: only what the plan depends on."""

    structures: StructureRules
    count: int = Field(ge=1, le=BATCH_MAX)


class BatchCreatedResponse(BaseModel):
    ids: list[str] = Field(description="One per question, in the order they will be generated.")


class BatchPlanResponse(BaseModel):
    """What `POST /api/v1/questions/batch` would generate, without generating anything."""

    questions: list[StructureRules] = Field(
        description="The structures of each question, in the order of the batch's `ids`."
    )


class JobView(BaseModel):
    """The background generation behind a question. See docs/adr/0017.

    An addition the client may ignore: zod drops unknown keys, and `status` keeps
    the five lifecycle values the screen already understands.
    """

    state: JobState = Field(
        description=(
            "EM_ANDAMENTO, INTERROMPIDO (the server restarted mid-job; resume it), "
            "FALHOU or CONCLUIDO. Not a question state."
        )
    )
    step: str | None = Field(
        default=None,
        description=(
            "statement, code, scope, inputs, testcases or export: the step running, or the one "
            "running when the job stopped."
        ),
    )
    resumable: bool = Field(
        description="True only when INTERROMPIDO: POST /api/v1/questions/{id}/resume continues it."
    )
    updated_at: str = Field(description="ISO 8601, UTC: the last change to this record.")


class GenerationResponse(BaseModel):
    question_id: str
    run_id: str
    status: QuestionState = Field(description=_STATE_DESCRIPTION)
    completed_steps: int = Field(
        description="Steps finished, out of five. The scope check is not counted."
    )
    failure_reason: str | None = Field(
        default=None, description="Why the generation stopped, for the teacher. No stack trace."
    )
    job: JobView


class ExampleView(BaseModel):
    input: str
    output: str


class StatementView(BaseModel):
    text: str
    input: str = Field(default="", description="The input block, split out of the stored text.")
    output: str = Field(default="", description="The output block, split out of the stored text.")
    example: ExampleView | None = Field(
        default=None, description="Null until the cases are run (POST .../test-runs)."
    )


class StatementUpdate(BaseModel):
    """`PATCH /api/v1/questions/{id}/statement`: the parts the review screen edits."""

    model_config = ConfigDict(extra="ignore")

    text: str = Field(min_length=1, description="The statement body, without the title.")
    input: str = ""
    output: str = ""

    @field_validator("text")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("The statement text must not be blank.")
        return value


class SolutionUpdate(BaseModel):
    """`PATCH /api/v1/questions/{id}/solution`: the C source that replaces the stored one."""

    model_config = ConfigDict(extra="ignore")

    code: str = Field(max_length=50_000)

    @field_validator("code")
    @classmethod
    def _not_blank(cls, value: str) -> str:
        if not value.strip():
            raise ValueError("The solution must not be blank.")
        return value


_CATEGORY = "tipico, limite, borda or invalido. Null when nothing has classified the case yet."
_VISIBILITY = (
    "publico: shown to the student as an example in Moodle. privado: hidden; the student "
    "sees only whether it passed. A question needs one of each to be approved."
)


class TestCaseCreate(BaseModel):
    """`POST /api/v1/questions/{id}/test-cases`: a new case's input, and optionally its labels."""

    # No `expected_output` field, and extras are dropped: an output is never taken from a client.
    model_config = ConfigDict(extra="ignore")

    input: str = Field(max_length=10_000)
    category: CaseCategory | None = Field(default=None, description=_CATEGORY)
    visibility: CaseVisibility = Field(default=CaseVisibility.PRIVADO, description=_VISIBILITY)


class TestCaseUpdate(BaseModel):
    """`PATCH /api/v1/questions/{id}/test-cases/{case_id}`: input, category, visibility.

    Send any of the three; a field left out is not changed. `category: null`
    clears the category.
    """

    # No `expected_output` field, and extras are dropped: an output is never taken from a client.
    model_config = ConfigDict(extra="ignore")

    input: str | None = Field(default=None, max_length=10_000)
    category: CaseCategory | None = Field(default=None, description=_CATEGORY)
    visibility: CaseVisibility | None = Field(default=None, description=_VISIBILITY)

    @model_validator(mode="after")
    def _something_to_change(self) -> "TestCaseUpdate":
        if not self.model_fields_set & {"input", "category", "visibility"}:
            raise ValueError("Send at least one of input, category or visibility.")
        if "input" in self.model_fields_set and self.input is None:
            raise ValueError("input cannot be null; leave it out to keep it.")
        if "visibility" in self.model_fields_set and self.visibility is None:
            raise ValueError("visibility cannot be null; it is publico or privado.")
        return self

    def labels(self) -> dict[str, CaseCategory | CaseVisibility | None]:
        """The category and visibility this update sets, only the ones it sends."""
        return {
            name: getattr(self, name)
            for name in ("category", "visibility")
            if name in self.model_fields_set
        }


class MoodleExportRequest(BaseModel):
    question_ids: list[str] = Field(min_length=1, max_length=200)


class DeletionRequest(BaseModel):
    question_ids: list[str] = Field(min_length=1, max_length=200)


class TestCaseView(BaseModel):
    id: str
    input: str
    expected_output: str
    actual_output: str | None = Field(
        default=None, description="Null until the cases are run (POST .../test-runs)."
    )
    passed: bool | None = Field(
        default=None, description="Null until the cases are run (POST .../test-runs)."
    )
    time_ms: int | None = Field(
        default=None,
        description=(
            "How long the last run of this case took, in milliseconds. Informative, never "
            "part of the verdict. Null until the cases are run, or when the runner cannot tell."
        ),
    )
    category: CaseCategory | None = Field(default=None, description=_CATEGORY)
    visibility: CaseVisibility = Field(description=_VISIBILITY)


class ConstraintCheckView(BaseModel):
    structure_id: str
    # `allowed` stays in the contract the client already parses, but the scope
    # check never produces it: an allowed structure cannot be violated.
    rule: Literal["required", "allowed", "forbidden"]
    satisfied: bool
    detail: str | None = Field(default=None, description="Where it was found, for the teacher.")


class CompilationView(BaseModel):
    command: str
    succeeded: bool
    message: str


class QuestionSummary(BaseModel):
    """A question as the library card shows it. `QuestionResource` adds the rest."""

    id: str
    code: str
    title: str
    description: str
    content_id: str
    difficulty_min: int
    difficulty_max: int
    status: QuestionState = Field(description=_STATE_DESCRIPTION)
    test_case_count: int
    created_at: str = Field(description="When the run started, ISO 8601, from `meta.json`.")


class FacetCounts(BaseModel):
    """Per option, how many questions it would show; see `QuestionPage.facets`."""

    content: dict[str, int]
    difficulty: dict[str, int]
    status: dict[str, int]


class QuestionPage(BaseModel):
    """One page of `GET /api/v1/questions`, newest question first."""

    items: list[QuestionSummary]
    total: int = Field(description="Questions matching the filters, on every page together.")
    page: int = Field(description="This page, counted from 1. Past the end, `items` is empty.")
    page_size: int
    facets: FacetCounts = Field(
        description="What each filter option would show, keeping the choices of the other "
        "groups and ignoring the group's own, so ticking one status does not zero the rest."
    )
    library_total: int = Field(description="Every question of the teacher, whatever the filters.")


class QuestionResource(QuestionSummary):
    """One question in any state; fields a step has not produced yet are empty."""

    statement: StatementView
    solution: str | None
    test_cases: list[TestCaseView]
    structures: StructureRules
    constraints: list[ConstraintCheckView] = Field(
        default_factory=list,
        description=(
            "The scope check: one entry per required or forbidden structure. Empty until "
            "the check has run, and for questions generated before it existed."
        ),
    )
    compilation: CompilationView | None = Field(
        default=None, description="Null until the cases are run (POST .../test-runs)."
    )
    failure_reason: str | None = None
    reviewed: bool = Field(default=False, description=_REVIEWED)
    approved_by: str | None = Field(default=None, description=_APPROVED_BY)
    approved_at: str | None = Field(default=None, description=_APPROVED_AT)
    job: JobView


__all__ = [
    "ApprovalResponse",
    "ApproveRequest",
    "CodeResponse",
    "ConfigResponse",
    "Constraints",
    "CreateQuestionRequest",
    "CreateQuestionResponse",
    "CreatedResponse",
    "Difficulty",
    "ExportResponse",
    "GenerationResponse",
    "HealthResponse",
    "InputRequest",
    "InputResponse",
    "JobView",
    "QuestionDetail",
    "QuestionPage",
    "QuestionResource",
    "QuestionState",
    "QuestionStateResponse",
    "QuestionSummary",
    "RunRequest",
    "ScopeResponse",
    "StatementRequest",
    "StatementResponse",
    "TestCaseResponse",
]


# ── Session and accounts ──────────────────────────────────────────────────────
# Only upper bounds here. The rules themselves live in `codeexpert.accounts.policy`,
# which answers with one generic refusal; a 422 per field would say which rule
# an e-mail or invite broke.


class Credentials(BaseModel):
    email: str = Field(max_length=320)
    password: str = Field(max_length=128)


class Registration(BaseModel):
    name: str = Field(max_length=200)
    email: str = Field(max_length=320)
    password: str = Field(max_length=128)
    invite_code: str = Field(
        max_length=64,
        description="A teacher's invite, or, for a student, the join code of their class.",
    )
    role: Role = Field(default=Role.PROFESSOR, description="professor or aluno. See ADR-0027.")


class TeacherView(BaseModel):
    """The signed-in account. Named for when only teachers had one."""

    name: str
    department: str
    role: Role = Field(description="professor or aluno: which screens the client shows.")
