"""The grade of a submission: C1 from the test cases, C2 from the scope, no model (RN-NOTA-01)."""

from pathlib import Path

import pytest

from codeexpert.classroom import ActivitySnapshot
from codeexpert.classroom.grading import GRADER_VERSION, grade_submission, outputs_match
from codeexpert.domain import CaseVisibility, Constraints, CStructure, Statement
from codeexpert.domain import TestCase as Case
from codeexpert.errors import CompilationError, ExecutionError
from codeexpert.execution import RunOutcome


class EchoPathRunner:
    """Fails to compile with a message naming the file, as gcc does."""

    def compile(self, source: Path, binary: Path) -> None:
        raise CompilationError(f"{source}:1:5: error: expected ';'")

    def run(self, binary: Path, stdin: str) -> RunOutcome:  # pragma: no cover - never reached
        raise AssertionError


class ScriptedRunner:
    """Prints what `outputs` maps each input to; compiles unless told otherwise."""

    def __init__(
        self,
        outputs: dict[str, str],
        *,
        compile_error: str | None = None,
        timeout_on: str | None = None,
        crash_on: str | None = None,
        broken: bool = False,
    ) -> None:
        self.outputs = outputs
        self.compile_error = compile_error
        self.timeout_on = timeout_on
        self.crash_on = crash_on
        self.broken = broken

    def compile(self, source: Path, binary: Path) -> None:
        if self.broken:
            raise ExecutionError("gcc not found")
        if self.compile_error is not None:
            raise CompilationError(self.compile_error)
        binary.write_text("binary", encoding="utf-8")

    def run(self, binary: Path, stdin: str) -> RunOutcome:
        if stdin == self.timeout_on:
            return RunOutcome("", "", -1, timed_out=True, truncated=False)
        if stdin == self.crash_on:
            # Prints the right answer, then dies: a segfault after the last printf.
            return RunOutcome(
                self.outputs.get(stdin, ""), "", -11, timed_out=False, truncated=False
            )
        return RunOutcome(self.outputs.get(stdin, ""), "", 0, timed_out=False, truncated=False)


def _snapshot(*, penalty: float = 0.5, forbidden=(CStructure.FOR,)) -> ActivitySnapshot:
    return ActivitySnapshot(
        question_id="q",
        statement=Statement(name="Soma", statement="Some."),
        constraints=Constraints(required=[CStructure.IF], forbidden=list(forbidden)),
        testcases=[
            Case(input="1 2\n", output="3\n", visibility=CaseVisibility.PUBLICO),
            Case(input="2 2\n", output="4\n", visibility=CaseVisibility.PRIVADO),
            Case(input="5 5\n", output="10\n", visibility=CaseVisibility.PRIVADO),
            Case(input="0 0\n", output="0\n", visibility=CaseVisibility.PRIVADO),
        ],
        scope_penalty=penalty,
    )


RIGHT = {"1 2\n": "3\n", "2 2\n": "4\n", "5 5\n": "10\n", "0 0\n": "0\n"}
WITH_IF = 'int main(void) { int a, b; scanf("%d %d", &a, &b); if (1) printf("%d\\n", a + b); }'
WITH_FOR = (
    'int main(void) { int a, b, i; scanf("%d %d", &a, &b); '
    'if (1) for (i = 0; i < 1; i++) printf("%d\\n", a + b); }'
)


class TestOutputComparison:
    @pytest.mark.parametrize(
        ("actual", "expected"),
        [("3\n", "3\n"), ("3", "3\n"), ("3  \n\n", "3\n"), ("a b\r\nc\r\n", "a b\nc\n")],
    )
    def test_trailing_whitespace_and_blank_lines_do_not_count(self, actual, expected) -> None:
        assert outputs_match(actual, expected)

    @pytest.mark.parametrize(
        ("actual", "expected"), [("4\n", "3\n"), (" 3\n", "3\n"), ("a  b\n", "a b\n"), ("", "3\n")]
    )
    def test_anything_else_is_a_different_output(self, actual, expected) -> None:
        assert not outputs_match(actual, expected)


class TestGrade:
    def test_every_case_right_and_scope_respected_is_ten(self) -> None:
        result = grade_submission(WITH_IF, _snapshot(), ScriptedRunner(RIGHT))

        assert result.compiled
        assert result.grade == 10.0
        assert result.functional_score == 1.0
        assert result.scope_penalty_applied == 0.0
        assert result.scope is not None and result.scope.satisfied
        assert result.grader_version == GRADER_VERSION

    def test_the_grade_is_the_share_of_cases_passed(self) -> None:
        outputs = {**RIGHT, "5 5\n": "11\n"}

        result = grade_submission(WITH_IF, _snapshot(), ScriptedRunner(outputs))

        assert [case.passed for case in result.cases] == [True, True, False, True]
        assert result.grade == 7.5

    def test_a_scope_violation_takes_the_penalty_from_the_grade(self) -> None:
        result = grade_submission(WITH_FOR, _snapshot(penalty=0.4), ScriptedRunner(RIGHT))

        assert not result.scope.satisfied
        assert result.scope_penalty_applied == 0.4
        assert result.grade == 6.0

    def test_no_penalty_when_the_teacher_chose_none(self) -> None:
        result = grade_submission(WITH_FOR, _snapshot(penalty=0), ScriptedRunner(RIGHT))

        assert result.grade == 10.0

    def test_code_that_does_not_compile_is_zero_with_the_compiler_message(self) -> None:
        runner = ScriptedRunner(RIGHT, compile_error="main.c:1: error: expected ';'")

        result = grade_submission(WITH_IF, _snapshot(), runner)

        assert not result.compiled
        assert result.grade == 0.0
        assert "expected ';'" in result.compiler_output
        assert result.cases == []
        # The scope is still reported: the student learns from it either way.
        assert result.scope is not None

    def test_the_compiler_message_does_not_show_the_servers_paths(self) -> None:
        result = grade_submission(WITH_IF, _snapshot(), EchoPathRunner())

        assert result.compiler_output == "envio.c:1:5: error: expected ';'"

    def test_a_case_that_does_not_finish_fails(self) -> None:
        result = grade_submission(WITH_IF, _snapshot(), ScriptedRunner(RIGHT, timeout_on="0 0\n"))

        assert result.cases[3].timed_out and not result.cases[3].passed
        assert result.grade == 7.5

    def test_a_program_that_crashes_fails_even_with_the_right_output(self) -> None:
        # Moodle's CodeRunner fails a run error too, so a grade here and an
        # export there agree.
        result = grade_submission(WITH_IF, _snapshot(), ScriptedRunner(RIGHT, crash_on="0 0\n"))

        assert result.cases[3].crashed and not result.cases[3].passed
        assert not result.cases[0].crashed
        assert result.grade == 7.5

    def test_a_broken_runner_is_not_a_grade(self) -> None:
        # RN-ARQ-03: the server failing must never become a low grade.
        with pytest.raises(ExecutionError):
            grade_submission(WITH_IF, _snapshot(), ScriptedRunner(RIGHT, broken=True))

    def test_the_same_code_always_gets_the_same_grade(self) -> None:
        outputs = {**RIGHT, "2 2\n": "5\n"}
        grades = {
            grade_submission(WITH_FOR, _snapshot(), ScriptedRunner(outputs)).grade for _ in range(5)
        }

        assert grades == {3.75}
