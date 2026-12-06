"""Step 2b — does the solution use what was asked for, and nothing that was forbidden?

Runs between `code` and `inputs`: it needs only `solution.c`, and costs no
model call. `check_scope` only judges; `enforce_scope` is the pipeline's step and
regenerates the solution while it violates the request. See docs/adr/0022 and 0023.
"""

import logging

from codeexpert.analysis import verify_scope
from codeexpert.domain import QuestionState, ScopeAttempt, ScopeVerdict
from codeexpert.errors import MissingArtefactError, ScopeViolationError
from codeexpert.generation._trace import record_step
from codeexpert.generation.codegen import generate_code
from codeexpert.llm import LLMClient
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


def enforce_scope(workspace: RunWorkspace, llm: LLMClient, max_regenerations: int) -> ScopeVerdict:
    """Check the solution and, while it violates the request, generate it again.

    Every solution judged is recorded in `meta.json → scope_attempts` with what
    producing it cost, so the bill for a question that needed three tries is
    readable. Out of attempts, the question becomes `FALHOU_VERIFICACAO` and
    `ScopeViolationError` is raised: a solution that breaks the request never
    reaches `GERADA`. The prompt is unchanged between attempts — the model is
    sampled again, not coached (prompts are the product; see AGENTS.md §7).
    """
    attempt = 1
    while True:
        verdict = check_scope(workspace)
        violated = [check.structure for check in verdict.checks if not check.satisfied]
        code_step = next(
            step for step in reversed(workspace.read_metadata().steps) if step.step == "code"
        )
        metadata = workspace.read_metadata()
        metadata.scope_attempts.append(
            ScopeAttempt(
                attempt=attempt,
                satisfied=verdict.satisfied,
                violated=violated,
                usage=code_step.usage,
            )
        )
        workspace.write_metadata(metadata)

        if verdict.satisfied:
            return verdict
        if attempt > max_regenerations:
            if workspace.state is QuestionState.GERANDO:
                workspace.transition(QuestionState.FALHOU_VERIFICACAO)
            raise ScopeViolationError([structure.value for structure in violated], attempt)

        logger.warning(
            "Run %s — attempt %d violated the scope, generating again", workspace.run_id, attempt
        )
        generate_code(workspace, llm)
        attempt += 1
