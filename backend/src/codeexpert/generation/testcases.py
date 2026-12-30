"""Step 4 — expected outputs, obtained by running the program.

The one step that produces ground truth rather than model output. This is the
prototype's version of the rule that governs the whole platform: what can be
verified by execution is never predicted by a model.
"""

import logging
import tempfile
from collections.abc import Sequence
from pathlib import Path
from typing import Any

from pydantic import BaseModel

from codeexpert.domain import (
    QuestionState,
    StoredInput,
    TestCase,
    default_visibility,
    load_stored_inputs,
    load_testcases,
)
from codeexpert.errors import CompilationError, ExecutionError
from codeexpert.execution import CodeRunner
from codeexpert.generation._trace import record_step
from codeexpert.workspace import BINARY, INPUTS, SOLUTION, TESTCASES, TESTRUN, RunWorkspace

logger = logging.getLogger(__name__)


class _VerificationTimeout(ExecutionError):
    """The solution did not finish on an input: the question's fault, not the server's."""


class CaseResult(BaseModel):
    """What the stored solution printed on one test case, and whether it matches."""

    actual_output: str
    passed: bool
    # Rounded milliseconds, None when the runner could not tell or the run was
    # stored before this field existed. Informative only: it decides nothing.
    time_ms: int | None = None


def _execute(
    workspace: RunWorkspace,
    runner: CodeRunner,
    code: str,
    inputs: Sequence[StoredInput | str | dict[str, Any]],
) -> list[TestCase]:
    """Compile `code` and run it on each input; the output is whatever it printed.

    Writes nothing to the run, so a caller that fails here leaves the stored
    question as it was.
    """
    testcases: list[TestCase] = []
    normalized_inputs = load_stored_inputs(inputs)
    with tempfile.TemporaryDirectory(
        prefix=f"{workspace.run_id}-", ignore_cleanup_errors=True
    ) as scratch:
        source = Path(scratch) / SOLUTION
        binary = Path(scratch) / BINARY
        source.write_text(code, encoding="utf-8")

        runner.compile(source, binary)

        for index, item in enumerate(normalized_inputs):
            outcome = runner.run(binary, item.entrada)
            if outcome.timed_out:
                raise _VerificationTimeout(
                    f"Input {index + 1} of {len(normalized_inputs)} did not terminate within the time "
                    "limit. The generated solution probably loops forever on it; regenerate "
                    "the solution or drop the input."
                )
            testcases.append(
                TestCase(
                    input=item.entrada,
                    output=outcome.stdout,
                    category=item.categoria,
                )
            )
    return testcases


def _run_solution(workspace: RunWorkspace, runner: CodeRunner) -> list[TestCase]:
    # The solution first: a run with no code yet is told to generate code, not inputs.
    code = workspace.read_text(SOLUTION)
    inputs = load_stored_inputs(workspace.read_json(INPUTS)["inputs"])
    return _execute(workspace, runner, code, inputs)


def generate_testcases(workspace: RunWorkspace, runner: CodeRunner) -> list[TestCase]:
    """Compile and run the solution; this is the step that verifies the question.

    A solution that does not compile, or that does not finish on an input, puts
    the question in `FALHOU_VERIFICACAO`, which is what keeps it from ever being
    approved. Running this step again is the retry, so it starts by putting such
    a question back in `GERANDO`. A missing compiler (an `ExecutionError` raised
    by the runner, not by this step) is the server's fault and changes nothing.
    See docs/adr/0015.
    """
    if workspace.state is QuestionState.FALHOU_VERIFICACAO:
        workspace.transition(QuestionState.GERANDO)

    try:
        testcases = _run_solution(workspace, runner)
    except (CompilationError, _VerificationTimeout):
        # A question already generated or reviewed keeps its state: this
        # failure wrote nothing, so the stored question is still the one judged.
        if workspace.state is QuestionState.GERANDO:
            workspace.transition(QuestionState.FALHOU_VERIFICACAO)
        raise

    # Nothing has chosen a visibility for these cases yet: the positional default.
    testcases = [
        case.model_copy(update={"visibility": default_visibility(index, len(testcases))})
        for index, case in enumerate(testcases)
    ]
    workspace.write_json(
        TESTCASES, {"testcases": [case.model_dump(mode="json") for case in testcases]}
    )
    record_step(workspace, "testcases")

    # A second, independent execution right away: the teacher sees obtained
    # output and a result without asking, and a program whose output changes
    # between two runs (uninitialised memory, the clock) fails here instead of
    # reaching the Moodle import. The expected output is still the first run's.
    rerun_testcases(workspace, runner)

    logger.info("Run %s — test cases saved", workspace.run_id)
    return testcases


def rerun_testcases(workspace: RunWorkspace, runner: CodeRunner) -> list[CaseResult]:
    """Run the stored solution again on the stored inputs and compare with the stored outputs.

    This is not step 4 and changes no state: it never rewrites `testcases.json`,
    so the expected outputs stay the ones the first execution produced (rule 4).
    What it adds is a check that the solution on disk still reproduces them, which
    is the only honest meaning of "passed" while the expected output itself comes
    from that same solution. A case that does not finish in time fails; it is not
    an error, since the question is what is being judged. A solution that no
    longer compiles raises `CompilationError`.
    """
    code = workspace.read_text(SOLUTION)
    cases = load_testcases(workspace.read_json(TESTCASES)["testcases"])

    results: list[CaseResult] = []
    with tempfile.TemporaryDirectory(
        prefix=f"{workspace.run_id}-", ignore_cleanup_errors=True
    ) as scratch:
        source = Path(scratch) / SOLUTION
        binary = Path(scratch) / BINARY
        source.write_text(code, encoding="utf-8")

        runner.compile(source, binary)

        for case in cases:
            outcome = runner.run(binary, case.input)
            matches = (
                not outcome.timed_out and not outcome.truncated and outcome.stdout == case.output
            )
            results.append(
                CaseResult(
                    actual_output=outcome.stdout,
                    passed=matches,
                    time_ms=round(outcome.elapsed_ms) if outcome.elapsed_ms is not None else None,
                )
            )

    workspace.write_json(TESTRUN, {"results": [result.model_dump() for result in results]})
    logger.info(
        "Run %s — test cases re-run, %d of %d passed",
        workspace.run_id,
        sum(result.passed for result in results),
        len(results),
    )
    return results
