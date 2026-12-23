"""Classes, lists, materials, activities and submissions (docs/adr/0027, docs/adr/0028).

Plain pydantic models with no I/O. The rules that change them live in
`codeexpert.classroom.service`; the grade itself in `codeexpert.classroom.grading`.
"""

from enum import StrEnum

from pydantic import BaseModel, Field

from codeexpert.domain import Constraints, ScopeVerdict, Statement, TestCase


class EvaluationMode(StrEnum):
    """How the structural check (C2) weighs on the grade. See docs/product/target-architecture.md.

    Only `ESCOPO` exists in this first slice: the test cases (C1) make the grade
    and a scope violation is the only thing that lowers it. `FORMATIVO` and
    `ESTRITO` are planned and named here only so the snapshot can say which mode
    it was graded under once they exist.
    """

    ESCOPO = "ESCOPO"


class Classroom(BaseModel):
    """A class a teacher runs. Students join it with `join_code`."""

    id: str
    name: str
    teacher_id: str
    teacher_name: str
    join_code: str
    created_at: str


class Practice(BaseModel):
    """A student read a public example right: they predicted its output.

    Optional practice beside an activity (docs/adr/0029). It never touches the
    grade, the submissions or the count of answered questions; it only earns a
    reading achievement, once per student and activity.
    """

    activity_id: str
    classroom_id: str
    student_id: str
    solved_at: str


class Enrollment(BaseModel):
    """A student in a class. The name is copied at enrolment so a roster needs no join."""

    classroom_id: str
    student_id: str
    student_name: str
    enrolled_at: str


class Section(BaseModel):
    """A part of a class, such as a week or a topic: its slides, materials and lists, in order.

    "Seção" to teachers and students. Lists and materials share one `position`
    sequence per section, so they interleave the way the teacher added them.
    """

    id: str
    classroom_id: str
    title: str
    description: str = ""
    position: int
    created_at: str


class Unit(BaseModel):
    """A list of questions in a section, answered one at a time. "Lista" on screen.

    Holds only questions (activities, ordered by their own `position`);
    materials belong to the section around it.
    """

    id: str
    classroom_id: str
    section_id: str
    title: str
    description: str = ""
    position: int
    created_at: str


class MaterialKind(StrEnum):
    LINK = "link"
    TEXTO = "texto"
    ARQUIVO = "arquivo"


class MaterialFile(BaseModel):
    """What the server knows about an uploaded file. The bytes are kept by the store."""

    name: str
    content_type: str
    size: int


class Material(BaseModel):
    """Something to read or watch in a section: slides, a link, a note. Never graded."""

    id: str
    classroom_id: str
    section_id: str
    title: str
    kind: MaterialKind
    url: str | None = None
    body: str = ""
    file: MaterialFile | None = None
    position: int
    created_at: str


class ActivitySnapshot(BaseModel):
    """What a submission is graded against, frozen when the activity is published.

    RN-ARQ-01: the grade depends on this copy only. Editing or deleting the
    question afterwards changes nothing a student already received, and
    re-grading a submission gives the same grade. The reference solution is not
    copied: grading needs the expected outputs, which are already in the cases,
    and a copy the student side never needs is a copy that can leak.
    """

    question_id: str
    statement: Statement
    constraints: Constraints
    testcases: list[TestCase]
    mode: EvaluationMode = EvaluationMode.ESCOPO
    # The share of the grade a scope violation takes away, 0 to 1. Chosen by the
    # teacher when publishing. The penalty table is still to be agreed with the
    # teachers (target architecture, next steps §3); 0.5 is a placeholder.
    scope_penalty: float = Field(default=0.5, ge=0, le=1)


class Activity(BaseModel):
    """An approved question published in a list of a class."""

    id: str
    classroom_id: str
    # None only for activities published before lists existed; the class page
    # shows those apart.
    unit_id: str | None = None
    position: int = 0
    title: str
    published_at: str
    snapshot: ActivitySnapshot


class SubmissionState(StrEnum):
    """Where a submission stands. Never a grade by itself (RN-ARQ-03).

    `FALHA_INFRA` means the server could not grade it — the sandbox was down, the
    compiler missing. That is a state the student can retry from, never a zero.
    A program that does not compile *is* graded: that is the student's code.
    """

    ENFILEIRADA = "ENFILEIRADA"
    AVALIANDO = "AVALIANDO"
    AVALIADA = "AVALIADA"
    FALHA_INFRA = "FALHA_INFRA"


PENDING_STATES = frozenset({SubmissionState.ENFILEIRADA, SubmissionState.AVALIANDO})


class CaseOutcome(BaseModel):
    """One test case run against the student's program."""

    passed: bool
    timed_out: bool = False
    # Finished in time but exited non-zero (a segfault, an abort, `return 1`).
    # Fails the case whatever it printed, as Moodle's CodeRunner does.
    crashed: bool = False
    # What the program printed. Kept for every case so the teacher can see it;
    # the student sees it only for public cases (see the API's student view).
    actual_output: str = ""


class GradeResult(BaseModel):
    """C1 and C2 for one submission, and the grade they make. Never a model's output."""

    # Which grading rules produced this, so a grade can be traced to the code
    # that gave it if the rules change.
    grader_version: str
    compiled: bool
    # The compiler's message when it did not compile. Shown to the student: it
    # is about their own code.
    compiler_output: str = ""
    cases: list[CaseOutcome] = Field(default_factory=list)
    scope: ScopeVerdict | None = None
    # C1: passed cases over all cases, 0 to 1.
    functional_score: float
    # The share taken away for the scope, 0 to 1: the snapshot's penalty or 0.
    scope_penalty_applied: float
    # 0 to 10, two decimals.
    grade: float


class Submission(BaseModel):
    id: str
    activity_id: str
    classroom_id: str
    student_id: str
    student_name: str
    source: str
    submitted_at: str
    state: SubmissionState = SubmissionState.ENFILEIRADA
    updated_at: str
    result: GradeResult | None = None
    # Student-facing, Portuguese, never an exception text. Only when FALHA_INFRA.
    failure_reason: str | None = None
