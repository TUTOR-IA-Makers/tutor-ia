"""Step 2b — does the solution use what was asked for, and nothing that was forbidden?

Runs between `code` and `inputs`: it needs only `solution.c`, and costs no
model call. The verdict is recorded, not acted on: a violation does not stop the
pipeline yet (regenerating is G2-3). See docs/adr/0022.
"""

import logging

from codeexpert.analysis import verify_scope
from codeexpert.domain import ScopeVerdict
from codeexpert.errors import MissingArtefactError
from codeexpert.generation._trace import record_step
from codeexpert.workspace import SCOPE, SOLUTION, RunWorkspace

logger = logging.getLogger(__name__)


def check_scope(workspace: RunWorkspace) -> ScopeVerdict:
    """Judge `solution.c` against the constraints in `meta.json` and save `scope.json`.

    The constraints come from `meta.json`, not from the caller, so the verdict
    is always against what the statement step was actually asked for.
    """
    constraints = workspace.read_metadata().constraints
    if constraints is None:
        raise MissingArtefactError(
            f"Run {workspace.run_id} records no constraints. "
            "Generate a statement first (POST /gen_statement)."
        )
    verdict = verify_scope(workspace.read_text(SOLUTION), constraints)

    workspace.write_json(SCOPE, verdict.model_dump(mode="json"))
    record_step(workspace, "scope")

    if verdict.satisfied:
        logger.info("Run %s — scope respected", workspace.run_id)
    else:
        violated = [check.structure.value for check in verdict.checks if not check.satisfied]
        logger.warning("Run %s — scope violated: %s", workspace.run_id, ", ".join(violated))
    return verdict
