"""Entities shared by the generation steps.

Plain pydantic models with no I/O and no HTTP. `codeexpert.api.schemas` wraps
these for the wire; services return them directly.
"""

from collections.abc import Iterable
from enum import StrEnum
from typing import Any, Literal, Self

from pydantic import BaseModel, Field, TypeAdapter, computed_field, model_validator


class Difficulty(StrEnum):
    """Accepted difficulty levels.

    A closed set, so an unknown value is a 422 from the API instead of a prompt
    that silently omits the difficulty line.
    """

    MUITO_FACIL = "muito facil"
    FACIL = "facil"
    MEDIO = "medio"
    DIFICIL = "dificil"
    MUITO_DIFICIL = "muito dificil"


class ContentAxis(StrEnum):
    """Priority axes for content taxonomy (E1-E4).
    A closed set to ensure standard taxonomy across cataloging.
    """

    FUNDAMENTOS = "fundamentos"
    CONTROLE_FLUXO = "controle de fluxo"
    ESTRUTURAS_PONTEIROS = "estruturas de dados e ponteiros"
    MODULARIZACAO = "modularizacao"


class CStructure(StrEnum):
    """Closed vocabulary of C structures for cataloging."""

    IF = "if"
    ELSE = "else"
    TERNARY = "ternario"
    SWITCH = "switch"
    FOR = "for"
    WHILE = "while"
    DO_WHILE = "do-while"
    BREAK = "break"
    CONTINUE = "continue"
    GOTO = "goto"
    ARRAY_1D = "vetor"
    ARRAY_2D = "matriz"
    STRING = "string"
    STRUCT = "struct"
    TYPEDEF = "typedef"
    ENUM = "enum"
    POINTER = "ponteiro"
    DYNAMIC_ALLOC = "alocacao dinamica"
    FUNCTION = "funcao"
    PASS_BY_REFERENCE = "passagem por referencia"  # noqa: S105
    RECURSION = "recursao"
    FILE_IO = "arquivos"
    MATH_LIB = "math.h"
    STRING_LIB = "string.h"
    STDLIB = "stdlib.h"


class QuestionState(StrEnum):
    """Where a question is in its life, from generation to a teacher's decision.

    The values are the names the plan and the review screen use, so the wire,
    the database and the documentation all say the same word. Which state may
    follow which lives in `codeexpert.lifecycle`, and nowhere else.
    """

    GERANDO = "GERANDO"
    GERADA = "GERADA"
    FALHOU_VERIFICACAO = "FALHOU_VERIFICACAO"
    APROVADA = "APROVADA"
    REJEITADA = "REJEITADA"


class JobState(StrEnum):
    """Where the background generation of a question stands — the process, not the question.

    Kept apart from `QuestionState` on purpose (docs/adr/0015, docs/adr/0017):
    `INTERROMPIDO` says the server stopped while generating, which is a fact about
    the job and says nothing a teacher has decided about the question.
    """

    EM_ANDAMENTO = "EM_ANDAMENTO"
    INTERROMPIDO = "INTERROMPIDO"
    FALHOU = "FALHOU"
    CONCLUIDO = "CONCLUIDO"


class JobRecord(BaseModel):
    """The persisted state of one background generation. See docs/adr/0017."""

    state: JobState
    # The step running (EM_ANDAMENTO) or the one that was running when the job
    # stopped. One of `codeexpert.generation.job.STEPS`; None before the first.
    step: str | None = None
    # Teacher-facing, Portuguese, never the exception text. Only when FALHOU.
    failure_reason: str | None = None
    # The exception class name, for whoever reads the server log next to it.
    error: str | None = None
    updated_at: str


# The five booleans `Constraints` used to be, and the structures each stood for.
# They survive only as input: old requests and old runs still carry them, and
# they are translated on the way in. Nothing reads them as flags any more: the
# prompts state the three lists. See docs/adr/0020 and docs/adr/0025.
FLAG_GROUPS: dict[str, frozenset[CStructure]] = {
    "can_has_if": frozenset({CStructure.IF}),
    "can_has_else": frozenset({CStructure.ELSE}),
    "can_has_repetition": frozenset({CStructure.FOR, CStructure.WHILE, CStructure.DO_WHILE}),
    "can_has_function": frozenset(
        {CStructure.FUNCTION, CStructure.RECURSION, CStructure.PASS_BY_REFERENCE}
    ),
    # The old prompt line for this flag read "vetores ou matrizes".
    "can_has_matrix": frozenset({CStructure.ARRAY_1D, CStructure.ARRAY_2D}),
}

_BOOL = TypeAdapter(bool)


def _in_vocabulary_order(structures: set[CStructure]) -> list[CStructure]:
    # One canonical order, so equal constraints compare and serialise equal.
    return [item for item in CStructure if item in structures]


def check_exclusive(
    required: Iterable[CStructure], allowed: Iterable[CStructure], forbidden: Iterable[CStructure]
) -> None:
    """Reject a structure that is forbidden and also required or allowed."""
    clash = set(forbidden) & (set(required) | set(allowed))
    if clash:
        names = ", ".join(_in_vocabulary_order(clash))
        raise ValueError(f"A structure cannot be forbidden and also required or allowed: {names}.")


class Constraints(BaseModel):
    """The pedagogical restrictions an exercise must respect, by structure name.

    Named in the vocabulary of docs/product/taxonomy.md (`CStructure`), so the
    scope check compares them with the structures found in the solution's AST.
    `required` must appear, `forbidden` must not, `allowed` may. A structure in
    none of the three is free: no prompt mentions it and no check judges it.

    Until docs/adr/0025 a group the request left out was stored with the old
    flag default (loops, functions and arrays forbidden), because the statement
    prompt could only say "DEVE" or "NÃO deve". Runs from then keep those lists.
    """

    required: list[CStructure] = Field(default_factory=list)
    allowed: list[CStructure] = Field(default_factory=list)
    forbidden: list[CStructure] = Field(default_factory=list)
    difficulty: Difficulty = Difficulty.MUITO_FACIL
    axis: ContentAxis | None = None

    @model_validator(mode="before")
    @classmethod
    def _translate_flags(cls, data: Any) -> Any:
        """Accept the five booleans from old clients and old `meta.json` files.

        `true` becomes allowed rather than required: for loops and arrays the old
        flag meant "any of the group", which a required list cannot express.
        """
        if not isinstance(data, dict) or not FLAG_GROUPS.keys() & data.keys():
            return data
        data = dict(data)
        allowed = list(data.get("allowed") or [])
        forbidden = list(data.get("forbidden") or [])
        for flag, group in FLAG_GROUPS.items():
            if flag in data:
                target = allowed if _BOOL.validate_python(data.pop(flag)) else forbidden
                target.extend(_in_vocabulary_order(set(group)))
        data["allowed"], data["forbidden"] = allowed, forbidden
        return data

    @model_validator(mode="after")
    def _normalise(self) -> Self:
        check_exclusive(self.required, self.allowed, self.forbidden)
        required = set(self.required)
        self.required = _in_vocabulary_order(required)
        # Required already permits; listing it twice would only invite drift.
        self.allowed = _in_vocabulary_order(set(self.allowed) - required)
        self.forbidden = _in_vocabulary_order(set(self.forbidden))
        return self


class Statement(BaseModel):
    name: str = ""
    statement: str = ""


class CaseCategory(StrEnum):
    """What kind of input a test case exercises. G2-5 will have step 3 fill it in."""

    TIPICO = "tipico"
    LIMITE = "limite"
    BORDA = "borda"
    INVALIDO = "invalido"


class LabeledInput(BaseModel):
    """One candidate stdin payload paired with its closed-vocabulary category (G2-5)."""

    entrada: str
    categoria: CaseCategory


class CaseVisibility(StrEnum):
    """Whether the student sees a test case in Moodle (an example) or only its verdict."""

    PUBLICO = "publico"
    PRIVADO = "privado"


# Before cases had a visibility, the exporter showed the first three as examples.
PUBLIC_CASE_LIMIT = 3


def default_visibility(index: int, count: int) -> CaseVisibility:
    """The visibility a case gets when nobody chose one: the old positional rule.

    The first `PUBLIC_CASE_LIMIT` cases are public, but never the last one, so a
    question with two or more cases has one of each and can be approved as
    generated. A question with one case cannot; the teacher decides which it is.
    """
    public = index < PUBLIC_CASE_LIMIT and index < count - 1
    return CaseVisibility.PUBLICO if public else CaseVisibility.PRIVADO


# The most test cases a question may have: what the generation form asks for,
# and the ceiling for cases a teacher adds afterwards.
MAX_TEST_CASES = 20


class TestCase(BaseModel):
    input: str
    output: str
    # None until something classifies the case: step 3 does not yet (G2-5), and
    # a default of "tipico" would claim a classification nobody made.
    category: CaseCategory | None = None
    # Read stored lists through `load_testcases`, which gives cases saved before
    # this field existed their positional default instead of this one.
    visibility: CaseVisibility = CaseVisibility.PRIVADO


def load_testcases(items: Iterable[Any]) -> list[TestCase]:
    """Stored test cases as models, with the positional default where none was saved.

    Cases written before G1-4 have no visibility; without this they would all
    read as private, and a question approved last week could no longer be
    approved or show its examples.
    """
    raw = [dict(item) for item in items]
    return [
        TestCase.model_validate(
            item
            if item.get("visibility") is not None
            else {**item, "visibility": default_visibility(index, len(raw))}
        )
        for index, item in enumerate(raw)
    ]


class StructureCheck(BaseModel):
    """One requested rule against what the solution uses.

    Only `required` and `forbidden` are checked: an `allowed` structure may or
    may not appear, so there is nothing to violate.
    """

    structure: CStructure
    rule: Literal["required", "forbidden"]
    satisfied: bool
    # Where the structure appears in `solution.c`, 1-based. Empty when it does not.
    lines: list[int] = Field(default_factory=list)


class ScopeVerdict(BaseModel):
    """What the scope check found in the solution and how that compares with the request.

    Persisted as `scope.json`. See docs/adr/0022.
    """

    # The parser and grammar version, so a verdict can be traced to what produced it.
    analyzer: str
    # Every vocabulary structure found, requested or not, with its lines.
    detected: dict[CStructure, list[int]] = Field(default_factory=dict)
    checks: list[StructureCheck] = Field(default_factory=list)
    # tree-sitter recovers from a syntax error and still builds a tree, so a
    # verdict exists; this says part of the code was read around a broken region.
    syntax_errors: bool = False

    @computed_field  # type: ignore[prop-decorator]
    @property
    def satisfied(self) -> bool:
        return all(check.satisfied for check in self.checks)


class LLMUsage(BaseModel):
    """What model calls consumed: the cost, in the unit providers bill by."""

    calls: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0

    def __sub__(self, other: "LLMUsage") -> "LLMUsage":
        return LLMUsage(
            calls=self.calls - other.calls,
            prompt_tokens=self.prompt_tokens - other.prompt_tokens,
            completion_tokens=self.completion_tokens - other.completion_tokens,
        )


class StepRecord(BaseModel):
    """One executed pipeline step, for traceability."""

    step: str
    prompt_version: str | None = None
    model: str | None = None
    finished_at: str
    # Only the steps that pay for a model call and measure it (today: `code`).
    # None means "not measured", not "free".
    usage: LLMUsage | None = None


class ScopeAttempt(BaseModel):
    """One solution the scope check judged, and what producing it cost. See docs/adr/0023."""

    attempt: int
    satisfied: bool
    # Structures that broke a rule, in vocabulary order; empty when satisfied.
    violated: list[CStructure] = Field(default_factory=list)
    usage: LLMUsage | None = None


class RunMetadata(BaseModel):
    """Everything needed to explain how a question was produced.

    Persisted as `meta.json` inside the run workspace. EPIC-017 requires
    traceability of model, prompt version and parameters before a generated
    question may be shown to a teacher; this is where that record lives.
    """

    run_id: str
    created_at: str
    constraints: Constraints | None = None
    input_quantity: int | None = None
    steps: list[StepRecord] = Field(default_factory=list)
    # One per solution the scope check judged; more than one means it was regenerated.
    scope_attempts: list[ScopeAttempt] = Field(default_factory=list)
    reviewed: bool = False
    # Set once, by the approval that moved the question to APROVADA. A repeated
    # approval leaves them as they are. See docs/adr/0016.
    approved_by: str | None = None
    approved_at: str | None = None


class StoredQuestion(BaseModel):
    """The last completed generation, read from the structured question bank."""

    run_id: str
    statement: Statement
    reference_solution: str
    constraints: Constraints | None = None
    difficulty: Difficulty | None = None
    axis: ContentAxis | None = None
    state: QuestionState
    testcases: list[TestCase] = Field(default_factory=list)
    metadata: RunMetadata


class StoredInput(BaseModel):
    """Stored input item, tolerating legacy string-only `inputs.json` files."""

    entrada: str
    categoria: CaseCategory | None = None


def load_stored_inputs(items: Iterable[Any]) -> list[StoredInput]:
    """Read `inputs.json` items whether saved as `{entrada, categoria}`, `{input, ...}`, or legacy `str`."""
    result: list[StoredInput] = []
    for item in items:
        if isinstance(item, StoredInput):
            result.append(item)
        elif isinstance(item, str):
            result.append(StoredInput(entrada=item, categoria=None))
        elif isinstance(item, dict) and "entrada" not in item and "input" in item:
            result.append(
                StoredInput(
                    entrada=item["input"],
                    categoria=item.get("category") or item.get("categoria"),
                )
            )
        else:
            result.append(StoredInput.model_validate(item))
    return result
