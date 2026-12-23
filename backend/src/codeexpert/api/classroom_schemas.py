"""Wire contracts for classes, sections, lists, materials, activities and submissions (ADR-0027, 0028).

Field names follow `frontend/src/services/http/dto.ts`, which validates every
response with zod. One shape per resource for both roles: what a role may not
see is `null`, never a different object, so the client has one parser.
"""

from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from codeexpert.classroom import EvaluationMode, MaterialKind, SubmissionState
from codeexpert.domain import CaseVisibility

ClassName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=100)]


class ClassroomCreate(BaseModel):
    name: ClassName


class EnrollmentRequest(BaseModel):
    join_code: Annotated[str, StringConstraints(strip_whitespace=True, min_length=4, max_length=32)]


Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=2, max_length=120)]
Description = Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)]


class SectionCreate(BaseModel):
    title: Title
    description: Description = ""


class UnitCreate(BaseModel):
    title: Title
    description: Description = ""


MaterialTitle = Annotated[
    str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)
]


class MaterialCreate(BaseModel):
    """A link or a text. Files are uploaded by their own route, as the request body."""

    title: MaterialTitle
    kind: Literal[MaterialKind.LINK, MaterialKind.TEXTO]
    url: Annotated[str, StringConstraints(strip_whitespace=True, max_length=2000)] | None = None
    body: Annotated[str, StringConstraints(max_length=20_000)] = ""


class ActivityCreate(BaseModel):
    question_id: str
    scope_penalty: float = Field(
        default=0.5,
        ge=0,
        le=1,
        description="Share of the grade a scope violation takes away, 0 to 1.",
    )


class SubmissionCreate(BaseModel):
    # The size limit is a setting, checked by the route; this only stops the
    # absurd before it is parsed.
    source: Annotated[str, StringConstraints(min_length=1, max_length=1_000_000)]


class PracticeCreate(BaseModel):
    answer: Annotated[str, StringConstraints(max_length=10_000)]


class PracticeResult(BaseModel):
    correct: bool
    first_time: bool = Field(description="True only the first time the student solves it.")


class ActivitySummaryView(BaseModel):
    id: str
    unit_id: str | None = Field(description="Null for an activity published before lists.")
    title: str
    published_at: str
    required: list[str] = Field(description="The structures the solution must use.")
    practiced: bool | None = Field(
        description="Whether the student solved the example's practice. Null for the teacher."
    )
    submission_count: int = Field(
        description="The student's own submissions; for the teacher, everyone's."
    )
    best_grade: float | None = Field(
        description="The student's best grade, 0 to 10. Null for the teacher, or before a grade."
    )


class StudentRow(BaseModel):
    name: str
    enrolled_at: str


class ClassroomView(BaseModel):
    id: str
    name: str
    teacher_name: str
    join_code: str | None = Field(description="Only for the teacher who runs the class.")
    student_count: int | None = Field(description="Only for the teacher.")
    activity_count: int
    unit_count: int = Field(description="Question lists, across every section.")


class MaterialView(BaseModel):
    id: str
    section_id: str
    title: str
    kind: MaterialKind
    url: str | None = Field(description="For a link.")
    body: str = Field(description="A text material's content, or a link's note.")
    file_name: str | None
    content_type: str | None
    size: int | None = Field(description="Bytes, for a file.")
    created_at: str


class UnitView(BaseModel):
    """A list of questions, in order. Only questions: materials live in the section."""

    id: str
    classroom_id: str
    classroom_name: str
    section_id: str
    section_title: str
    title: str
    description: str
    questions: list[ActivitySummaryView]


class SectionItemView(BaseModel):
    """One entry of a section, in order: a list or a material. Exactly one is set."""

    kind: Literal["lista", "material"]
    unit: UnitView | None
    material: MaterialView | None


class SectionView(BaseModel):
    id: str
    title: str
    description: str
    items: list[SectionItemView]


class ClassroomDetail(ClassroomView):
    sections: list[SectionView] = Field(description="The class's sections, in order.")
    activities: list[ActivitySummaryView] = Field(
        description="Every activity, newest first, including those in no list."
    )
    students: list[StudentRow] | None = Field(description="The roster. Only for the teacher.")


class ExampleCaseView(BaseModel):
    input: str
    output: str


class StructureRuleView(BaseModel):
    """What the student must and must not use, so the rule is known before the grade."""

    required: list[str]
    forbidden: list[str]


class StudentResultView(BaseModel):
    """One student's standing in an activity, for the teacher."""

    student_name: str
    submission_count: int
    best_grade: float | None
    last_state: SubmissionState | None
    last_submission_id: str | None


class ActivityView(BaseModel):
    id: str
    classroom_id: str
    classroom_name: str
    unit_id: str | None
    unit_title: str | None
    title: str
    published_at: str
    statement: str
    input_description: str
    output_description: str
    examples: list[ExampleCaseView] = Field(description="The public cases only.")
    case_count: int
    structures: StructureRuleView
    mode: EvaluationMode
    scope_penalty: float
    practiced: bool | None = Field(
        description="Whether the student solved the example's practice. Null for the teacher."
    )
    submissions: list["SubmissionSummaryView"] = Field(
        description="The student's own, newest first. Empty for the teacher."
    )
    results: list[StudentResultView] | None = Field(
        description="Every enrolled student's standing. Only for the teacher."
    )


class SubmissionSummaryView(BaseModel):
    id: str
    submitted_at: str
    state: SubmissionState
    grade: float | None


class CaseResultView(BaseModel):
    number: int
    visibility: CaseVisibility
    passed: bool
    timed_out: bool
    crashed: bool
    # Null for a private case seen by the student: they learn whether it passed,
    # not what it was, or the private cases could be printed back.
    input: str | None
    expected_output: str | None
    actual_output: str | None


class ScopeCheckView(BaseModel):
    structure_id: str
    rule: Literal["required", "forbidden"]
    satisfied: bool
    detail: str


class SubmissionView(BaseModel):
    id: str
    activity_id: str
    student_name: str
    submitted_at: str
    state: SubmissionState
    source: str
    failure_reason: str | None
    compiled: bool | None
    compiler_output: str | None
    grade: float | None = Field(description="0 to 10. Null until AVALIADA.")
    functional_score: float | None = Field(description="Passed cases over all cases, 0 to 1.")
    scope_penalty_applied: float | None
    passed_count: int | None
    case_count: int | None
    cases: list[CaseResultView]
    scope: list[ScopeCheckView]
    grader_version: str | None


ActivityView.model_rebuild()
