"""The functions that read model output.

These fail silently when a prompt changes shape, which is why they are the first
thing this repository tests. See `.agents/rules/prompts.md`.
"""

import pytest

from codeexpert.domain import CaseCategory, LabeledInput
from codeexpert.generation.codegen import strip_code_fences
from codeexpert.generation.inputs import parse_inputs
from codeexpert.generation.statement import parse_statement


class TestParseStatement:
    def test_extracts_title_from_first_block(self, statement_response: str) -> None:
        statement = parse_statement(statement_response)
        assert statement.name == "Soma de dois numeros"
        assert "Leia dois numeros" in statement.statement

    def test_blocks_are_separated_by_blank_lines(self, statement_response: str) -> None:
        assert "\n\n" in parse_statement(statement_response).statement

    def test_answer_without_blocks_still_yields_a_title(self) -> None:
        statement = parse_statement("Escreva um programa que soma dois numeros.")
        assert statement.name == "Escreva um programa que soma dois numeros."

    def test_empty_answer_falls_back_to_a_placeholder_title(self) -> None:
        assert parse_statement("").name == "Exercício"


class TestStripCodeFences:
    def test_removes_fence_with_language_hint(self) -> None:
        assert strip_code_fences("```c\nint main(){}\n```") == "int main(){}"

    def test_removes_bare_fence(self) -> None:
        assert strip_code_fences("```\nint main(){}\n```") == "int main(){}"

    def test_leaves_unfenced_code_untouched(self) -> None:
        assert strip_code_fences("int main(){}\n") == "int main(){}"

    def test_does_not_eat_an_inner_fence_like_string(self) -> None:
        source = 'printf("```");'
        assert strip_code_fences(source) == source


class TestParseInputs:
    def test_json_array_of_labeled_objects_is_the_happy_path(self) -> None:
        raw = '[{"entrada": "1\\n2\\n", "categoria": "tipico"}, {"entrada": "0\\n0\\n", "categoria": "limite"}]'
        assert parse_inputs(raw) == [
            LabeledInput(entrada="1\n2\n", categoria=CaseCategory.TIPICO),
            LabeledInput(entrada="0\n0\n", categoria=CaseCategory.LIMITE),
        ]

    def test_fenced_json_array_is_accepted(self) -> None:
        raw = '```json\n[{"entrada": "5\\n", "categoria": "borda"}]\n```'
        assert parse_inputs(raw) == [
            LabeledInput(entrada="5\n", categoria=CaseCategory.BORDA),
        ]

    @pytest.mark.parametrize("bad_category", ["normal", "extremo", "", "TIPICO", "desconhecida"])
    def test_rejects_category_outside_closed_vocabulary(self, bad_category: str) -> None:
        raw = f'[{{"entrada": "1\\n", "categoria": "{bad_category}"}}]'
        with pytest.raises(ValueError, match="categoria"):
            parse_inputs(raw)

    def test_rejects_plain_strings_without_category(self) -> None:
        with pytest.raises(ValueError, match="object"):
            parse_inputs('["1\\n2\\n", "3\\n4\\n"]')

    def test_rejects_malformed_json(self) -> None:
        with pytest.raises(ValueError, match="JSON array"):
            parse_inputs("1\n2\n3")

    @pytest.mark.parametrize("answer", ["[]", "[ ]"])
    def test_empty_array_means_the_program_reads_nothing(self, answer: str) -> None:
        assert parse_inputs(answer) == []
