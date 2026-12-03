"""The teacher's edits to a generated question, and what each one re-verifies.

Rule 4 holds here too: an expected output is never typed, and never kept from
before an edit. Whatever an edit changes, the outputs are obtained again by
compiling and running the solution that is stored when the edit ends.

Every function judges first and writes last: a solution that does not compile,
breaks the requested scope or loops forever, or an input that does not finish,
raises and leaves the stored question exactly as it was. Whether the question is
still editable (only `GERADA`) is the caller's decision, not this module's.
"""

import logging

from codeexpert.analysis import verify_scope
from codeexpert.domain import TestCase
from codeexpert.errors import MissingArtefactError, ScopeViolationError
from codeexpert.execution import CodeRunner
from codeexpert.generation.testcases import _execute, rerun_testcases
from codeexpert.workspace import INPUTS, SCOPE, SOLUTION, TESTCASES, RunWorkspace

logger = logging.getLogger(__name__)


def _inputs(workspace: RunWorkspace) -> list[str]:
    return list(workspace.read_json(INPUTS)["inputs"])


def _save_cases(workspace: RunWorkspace, cases: list[TestCase], runner: CodeRunner) -> None:
    """Persist inputs and outputs together, then run the stored solution over them.

    `inputs.json` is rewritten as well: a later run of step 4 reads it, and a stale
    list would bring back a case the teacher removed or changed.
    """
    workspace.write_json(INPUTS, {"inputs": [case.input for case in cases]})
    workspace.write_json(TESTCASES, {"testcases": [case.model_dump() for case in cases]})
    rerun_testcases(workspace, runner)


def edit_solution(workspace: RunWorkspace, code: str, runner: CodeRunner) -> list[TestCase]:
    """Replace `solution.c` and redo what depends on it: scope, compilation, outputs.

    The inputs are kept; the expected outputs are not, they are the new
    solution's. A violation of the requested scope is refused, not saved: the
    teacher edited this solution on purpose, so there is nothing to regenerate.
    """
    constraints = workspace.read_metadata().constraints
    if constraints is None:
        raise MissingArtefactError(
            f"Run {workspace.run_id} records no constraints. "
            "Generate a statement first (POST /gen_statement)."
        )
    verdict = verify_scope(code, constraints)
    if not verdict.satisfied:
        raise ScopeViolationError(
            [check.structure.value for check in verdict.checks if not check.satisfied], attempts=1
        )

    cases = _execute(workspace, runner, code, _inputs(workspace))

    workspace.write_text(SOLUTION, code)
    workspace.write_json(SCOPE, verdict.model_dump(mode="json"))
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — solution edited, %d outputs recomputed", workspace.run_id, len(cases))
    return cases


def edit_testcase(
    workspace: RunWorkspace, index: int, stdin: str, runner: CodeRunner
) -> list[TestCase]:
    """Change one case's input; its expected output is what the solution prints on it."""
    inputs = _inputs(workspace)
    inputs[index] = stdin
    cases = _execute(workspace, runner, workspace.read_text(SOLUTION), inputs)
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — test case %d edited", workspace.run_id, index + 1)
    return cases


def remove_testcase(workspace: RunWorkspace, index: int, runner: CodeRunner) -> list[TestCase]:
    """Drop one case. The others keep their outputs; the stored run is redone over them."""
    cases = [TestCase.model_validate(item) for item in workspace.read_json(TESTCASES)["testcases"]]
    del cases[index]
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — test case %d removed", workspace.run_id, index + 1)
    return cases
