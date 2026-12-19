"""Step 3 — candidate stdin payloads labeled by category for the reference solution."""

import json
import logging

from pydantic import ValidationError

from codeexpert.domain import CaseCategory, LabeledInput, Statement
from codeexpert.errors import LLMError
from codeexpert.generation._trace import record_step
from codeexpert.generation.prompts import INPUTS_SYSTEM, PROMPT_VERSIONS, build_inputs_prompt
from codeexpert.llm import LLMClient
from codeexpert.workspace import INPUTS, SOLUTION, STATEMENT, RunWorkspace

logger = logging.getLogger(__name__)

MAX_INPUT_ATTEMPTS = 3
_ALLOWED_CATEGORIES = ", ".join(c.value for c in CaseCategory)


def _strip_code_fence(raw: str) -> str:
    text = raw.strip()
    if text.startswith("```"):
        lines = text.splitlines()
        if len(lines) >= 2 and lines[-1].strip() == "```":
            text = "\n".join(lines[1:-1]).strip()
    return text


def parse_inputs(raw: str) -> list[LabeledInput]:
    """Parse and strictly validate a JSON array of `{entrada, categoria}` objects.

    Any item missing `entrada`/`categoria`, or carrying a `categoria` outside
    `CaseCategory`, is rejected with `ValueError` so the caller can retry.
    """
    cleaned = _strip_code_fence(raw)
    try:
        parsed = json.loads(cleaned)
    except json.JSONDecodeError as exc:
        raise ValueError(f"Expected a JSON array of {{entrada, categoria}} objects: {exc}") from exc

    if not isinstance(parsed, list):
        raise ValueError("Expected a JSON array of {entrada, categoria} objects.")

    validated: list[LabeledInput] = []
    for index, item in enumerate(parsed):
        if not isinstance(item, dict):
            raise ValueError(
                f"Item {index} must be an object {{entrada, categoria}}, got {type(item).__name__}."
            )
        try:
            validated.append(LabeledInput.model_validate(item))
        except ValidationError as exc:
            raise ValueError(
                f"Item {index} has invalid fields or category outside [{_ALLOWED_CATEGORIES}]: {exc}"
            ) from exc

    return validated


def generate_inputs(
    workspace: RunWorkspace,
    quantity: int,
    llm: LLMClient,
    *,
    max_attempts: int = MAX_INPUT_ATTEMPTS,
) -> list[LabeledInput]:
    statement = Statement.model_validate(workspace.read_json(STATEMENT))
    solution_code = workspace.read_text(SOLUTION)
    base_prompt = build_inputs_prompt(statement.statement, solution_code, quantity)

    last_error = "no attempt made"
    prompt = base_prompt
    for attempt in range(1, max_attempts + 1):
        raw = llm.complete(system=INPUTS_SYSTEM, user=prompt)
        try:
            inputs = parse_inputs(raw)[:quantity]
            break
        except ValueError as exc:
            last_error = str(exc)
            logger.warning(
                "Run %s — inputs attempt %d/%d rejected: %s",
                workspace.run_id,
                attempt,
                max_attempts,
                last_error,
            )
            prompt = (
                f"{base_prompt}\n\n"
                f"Your previous answer was rejected ({last_error}). "
                f'Return ONLY a valid JSON array of objects {{"entrada": "...", "categoria": "..."}} '
                f'where "categoria" is strictly one of: {_ALLOWED_CATEGORIES}.'
            )
    else:
        raise LLMError(
            f"Failed to generate valid labeled inputs after {max_attempts} attempt(s): {last_error}"
        )

    workspace.write_json(INPUTS, {"inputs": [item.model_dump(mode="json") for item in inputs]})

    metadata = workspace.read_metadata()
    metadata.input_quantity = quantity
    workspace.write_metadata(metadata)
    record_step(workspace, "inputs", PROMPT_VERSIONS["inputs"])

    logger.info("Run %s — labeled inputs saved (%d items)", workspace.run_id, len(inputs))
    return inputs
