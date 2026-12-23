"""The grade of one submission: test cases (C1) and scope (C2), and nothing else.

RN-NOTA-01: no language-model output enters the grade, in any proportion. Both
layers here are deterministic — a compiler and a program's output for C1, a
syntax tree for C2 — so the same source against the same snapshot always gets
the same grade. That is what lets a teacher trust it and a student contest it.

Pure apart from the runner: a source and a snapshot in, a `GradeResult` out.
Where the submission is stored and when it is graded is the service's business.
"""

import tempfile
from pathlib import Path

from codeexpert.analysis import verify_scope
from codeexpert.classroom.models import ActivitySnapshot, CaseOutcome, GradeResult
from codeexpert.errors import CompilationError
from codeexpert.execution import CodeRunner

# Bump when anything below changes how a grade is computed, so a stored grade
# says which rules produced it.
GRADER_VERSION = "escopo-2"
GRADE_SCALE = 10
_SOURCE = "submission.c"
SHOWN_NAME = "envio.c"
_BINARY = "submission"


def normalise_output(text: str) -> str:
    """Compare outputs the way a person reads them: trailing spaces and blank lines don't count.

    A program that prints `"5 \\n"` where `"5\\n"` was expected is right. Anything
    else — a missing line, a different number, a space between words — is wrong.
    CodeRunner's default grader forgives the same things, so a question graded
    here and in Moodle agrees.
    """
    lines = [line.rstrip() for line in text.replace("\r\n", "\n").split("\n")]
    while lines and not lines[-1]:
        lines.pop()
    return "\n".join(lines)


def outputs_match(actual: str, expected: str) -> bool:
    return normalise_output(actual) == normalise_output(expected)


def grade_submission(source: str, snapshot: ActivitySnapshot, runner: CodeRunner) -> GradeResult:
    """Compile and run `source` on every case, check its scope, and grade it.

    Raises `ExecutionError` when the runner itself fails (no compiler, sandbox
    unreachable): that is the server's fault and must not become a grade. A
    `CompilationError` is the student's code and does: grade 0, with the
    compiler's message.

    The scope is checked even when the code does not compile, because the
    student learns from it either way; it changes nothing in a grade of 0.
    """
    scope = verify_scope(source, snapshot.constraints)

    cases: list[CaseOutcome] = []
    with tempfile.TemporaryDirectory(prefix="submission-", ignore_cleanup_errors=True) as scratch:
        source_path = Path(scratch) / _SOURCE
        binary = Path(scratch) / _BINARY
        source_path.write_text(source, encoding="utf-8")
        try:
            runner.compile(source_path, binary)
        except CompilationError as error:
            return GradeResult(
                grader_version=GRADER_VERSION,
                compiled=False,
                # The scratch path is the server's business; the student sees
                # their file under the name the screen gives it.
                compiler_output=error.stderr.replace(str(source_path), SHOWN_NAME),
                scope=scope,
                functional_score=0.0,
                scope_penalty_applied=0.0,
                grade=0.0,
            )

        for case in snapshot.testcases:
            outcome = runner.run(binary, case.input)
            crashed = not outcome.timed_out and outcome.exit_code != 0
            passed = (
                not outcome.timed_out
                and not crashed
                and not outcome.truncated
                and outputs_match(outcome.stdout, case.output)
            )
            cases.append(
                CaseOutcome(
                    passed=passed,
                    timed_out=outcome.timed_out,
                    crashed=crashed,
                    actual_output=outcome.stdout,
                )
            )

    functional = sum(case.passed for case in cases) / len(cases) if cases else 0.0
    penalty = 0.0 if scope.satisfied else snapshot.scope_penalty
    return GradeResult(
        grader_version=GRADER_VERSION,
        compiled=True,
        cases=cases,
        scope=scope,
        functional_score=functional,
        scope_penalty_applied=penalty,
        grade=round(GRADE_SCALE * functional * (1 - penalty), 2),
    )
