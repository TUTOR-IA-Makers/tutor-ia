"""The solution prompt states the exact structure rules the scope check applies."""

import pytest

from codeexpert.domain import Constraints, CStructure
from codeexpert.generation.prompts import (
    PROMPT_VERSIONS,
    STRUCTURE_MEANING,
    build_code_prompt,
    build_statement_prompt,
    describe_structures,
)


def test_every_structure_has_a_meaning() -> None:
    assert set(STRUCTURE_MEANING) == set(CStructure)


def test_the_prompt_carries_the_three_lists_as_the_check_reads_them() -> None:
    constraints = Constraints(
        required=[CStructure.FOR], allowed=[CStructure.IF], forbidden=[CStructure.ARRAY_1D]
    )

    prompt = build_code_prompt("Conte pares e impares.", constraints)

    assert "- DEVE usar cada uma destas estruturas: for (laço for)" in prompt
    assert "- NÃO PODE usar nenhuma destas estruturas: vetor (vetores" in prompt
    assert "- PODE usar, se ajudar: if (comando if)" in prompt


def test_statement_and_solution_get_the_same_structure_rules() -> None:
    constraints = Constraints(required=[CStructure.WHILE], forbidden=[CStructure.FUNCTION])
    statement = build_statement_prompt(constraints)
    code = build_code_prompt("...", constraints)
    for line in describe_structures(constraints):
        assert f"- {line}" in statement
        assert f"- {line}" in code


def test_the_prompt_no_longer_asks_for_an_input_function() -> None:
    """The old rule 1 made every solution break a prohibition on functions."""
    prompt = build_code_prompt("Some dois numeros.", Constraints())
    assert "Use function for input" not in prompt
    assert "nenhuma estrutura é exigida nem proibida" in prompt


def test_an_allowed_structure_is_not_turned_into_a_requirement() -> None:
    """The flag-based statement prompt said DEVE for an allowed group."""
    lines = describe_structures(Constraints(allowed=[CStructure.FUNCTION]))
    assert lines == ["PODE usar, se ajudar: funcao (funções além da main)"]


@pytest.mark.parametrize("step", ["statement", "code"])
def test_the_prompt_versions_were_bumped(step: str) -> None:
    assert PROMPT_VERSIONS[step] >= "2026-12-03.1"
