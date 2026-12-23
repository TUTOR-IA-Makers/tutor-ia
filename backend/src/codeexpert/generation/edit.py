"""The teacher's edits to a generated question, and what each one re-verifies.

Rule 4 holds here too: an expected output is never typed, and never kept from
before an edit. Whatever an edit changes, the outputs are obtained again by
compiling and running the solution that is stored when the edit ends.

Every function judges first and writes last: a solution that does not compile,
breaks the requested scope or loops forever, or an input that does not finish,
raises and leaves the stored question exactly as it was. Whether the question is
still editable (only `GERADA`) is the caller's decision, not this module's.

A case's category and visibility are the teacher's (G1-4) and survive every edit
that recomputes its output: only `relabel_testcase` changes them.
"""

import logging
from collections.abc import Mapping

from codeexpert.analysis import verify_scope
from codeexpert.domain import (
    CaseCategory,
    CaseVisibility,
    StoredInput,
    TestCase,
    load_stored_inputs,
    load_testcases,
)
from codeexpert.errors import MissingArtefactError, ScopeViolationError
from codeexpert.execution import CodeRunner
from codeexpert.generation.testcases import _execute, rerun_testcases
from codeexpert.workspace import INPUTS, SCOPE, SOLUTION, TESTCASES, RunWorkspace

logger = logging.getLogger(__name__)


def _inputs(workspace: RunWorkspace) -> list[StoredInput]:
    return load_stored_inputs(workspace.read_json(INPUTS)["inputs"])


def _stored(workspace: RunWorkspace) -> list[TestCase]:
    return load_testcases(workspace.read_json(TESTCASES)["testcases"])


def _keep_labels(stored: list[TestCase], executed: list[TestCase]) -> list[TestCase]:
    """The new inputs and outputs, with each case's category and visibility kept."""
    return [
        old.model_copy(update={"input": new.input, "output": new.output})
        for old, new in zip(stored, executed, strict=True)
    ]


def _write_cases(workspace: RunWorkspace, cases: list[TestCase]) -> None:
    workspace.write_json(TESTCASES, {"testcases": [case.model_dump(mode="json") for case in cases]})


def _save_cases(workspace: RunWorkspace, cases: list[TestCase], runner: CodeRunner) -> None:
    """Persist inputs and outputs together, then run the stored solution over them.

    `inputs.json` is rewritten as well: a later run of step 4 reads it, and a stale
    list would bring back a case the teacher removed or changed.
    """
    workspace.write_json(
        INPUTS,
        {
            "inputs": [
                {"entrada": case.input, "categoria": case.category.value}
                if case.category is not None
                else case.input
                for case in cases
            ]
        },
    )
    _write_cases(workspace, cases)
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

    cases = _keep_labels(_stored(workspace), _execute(workspace, runner, code, _inputs(workspace)))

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
    inputs[index] = inputs[index].model_copy(update={"entrada": stdin})
    executed = _execute(workspace, runner, workspace.read_text(SOLUTION), inputs)
    cases = _keep_labels(_stored(workspace), executed)
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — test case %d edited", workspace.run_id, index + 1)
    return cases


def add_testcase(
    workspace: RunWorkspace,
    stdin: str,
    runner: CodeRunner,
    *,
    category: CaseCategory | None = None,
    visibility: CaseVisibility = CaseVisibility.PRIVADO,
) -> list[TestCase]:
    """Append a case; its expected output is what the solution prints on it.

    Only the new input is executed to obtain its output; then the stored run is
    redone over every case, as after any other edit. How many cases a question
    may have is the caller's rule (`MAX_TEST_CASES`).
    """
    [executed] = _execute(workspace, runner, workspace.read_text(SOLUTION), [stdin])
    added = TestCase(
        input=executed.input, output=executed.output, category=category, visibility=visibility
    )
    cases = [*_stored(workspace), added]
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — test case %d added", workspace.run_id, len(cases))
    return cases


def remove_testcase(workspace: RunWorkspace, index: int, runner: CodeRunner) -> list[TestCase]:
    """Drop one case. The others keep their outputs; the stored run is redone over them."""
    cases = _stored(workspace)
    del cases[index]
    _save_cases(workspace, cases, runner)
    logger.info("Run %s — test case %d removed", workspace.run_id, index + 1)
    return cases


def relabel_testcase(
    workspace: RunWorkspace,
    index: int,
    labels: Mapping[str, CaseCategory | CaseVisibility | None],
) -> list[TestCase]:
    """Set one case's `category` and/or `visibility`, the keys present in `labels`.

    Nothing is run: input and output are untouched, so the last re-run still
    describes these cases. A `category` of None clears it.
    """
    unknown = labels.keys() - {"category", "visibility"}
    if unknown:
        raise ValueError(f"Only category and visibility can be relabelled, not {sorted(unknown)}.")
    cases = _stored(workspace)
    cases[index] = TestCase.model_validate({**cases[index].model_dump(), **labels})
    _write_cases(workspace, cases)
    logger.info("Run %s — test case %d relabelled", workspace.run_id, index + 1)
    return cases
