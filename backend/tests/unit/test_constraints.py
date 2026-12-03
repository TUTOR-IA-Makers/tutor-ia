"""Constraints as named structure lists (G2-1), and the five booleans they replaced.

Since docs/adr/0025 nothing is filled in: a structure the request does not name
is free. The booleans are still accepted as input and translated.
"""

import json

import pytest
from pydantic import ValidationError

from codeexpert.domain import FLAG_GROUPS, Constraints, CStructure, RunMetadata
from codeexpert.generation.prompts import build_statement_prompt


class TestNothingIsFilledIn:
    def test_an_empty_request_restricts_nothing(self) -> None:
        constraints = Constraints()
        assert (constraints.required, constraints.allowed, constraints.forbidden) == ([], [], [])

    def test_a_structure_left_out_is_neither_forbidden_nor_allowed(self) -> None:
        """The case that failed in review: only `for` asked, arrays and functions were forbidden."""
        constraints = Constraints(required=[CStructure.FOR])
        assert constraints.forbidden == []
        assert constraints.allowed == []

    def test_forbidding_part_of_a_group_leaves_the_rest_free(self) -> None:
        constraints = Constraints(forbidden=[CStructure.FOR])
        assert constraints.forbidden == [CStructure.FOR]

    def test_the_prompt_mentions_only_what_was_named(self) -> None:
        prompt = build_statement_prompt(Constraints(required=[CStructure.FOR]))
        assert "funcao" not in prompt
        assert "vetor" not in prompt
        assert "NÃO PODE" not in prompt


class TestLists:
    def test_same_structure_forbidden_and_required_is_rejected(self) -> None:
        with pytest.raises(ValidationError, match="forbidden and also"):
            Constraints(required=["if"], forbidden=["if"])

    def test_unknown_structure_is_rejected(self) -> None:
        with pytest.raises(ValidationError):
            Constraints(required=["lacos"])

    def test_lists_are_deduplicated_in_vocabulary_order(self) -> None:
        constraints = Constraints(required=["while", "for", "while"])
        assert constraints.required == [CStructure.FOR, CStructure.WHILE]

    def test_required_is_not_repeated_in_allowed(self) -> None:
        constraints = Constraints(required=["if"], allowed=["if", "else"])
        assert constraints.required == [CStructure.IF]
        assert constraints.allowed == [CStructure.ELSE]

    def test_flags_are_not_stored(self) -> None:
        dumped = Constraints().model_dump()
        assert not FLAG_GROUPS.keys() & dumped.keys()

    def test_round_trips_through_json(self) -> None:
        constraints = Constraints(required=["struct"], forbidden=["goto"])
        assert Constraints.model_validate_json(constraints.model_dump_json()) == constraints


class TestLegacyBooleans:
    def test_true_means_the_group_allowed_false_means_it_forbidden(self) -> None:
        constraints = Constraints.model_validate(
            {"can_has_repetition": True, "can_has_matrix": False}
        )
        assert set(constraints.allowed) == FLAG_GROUPS["can_has_repetition"]
        assert set(constraints.forbidden) == FLAG_GROUPS["can_has_matrix"]
        assert constraints.required == []

    def test_a_flag_left_out_restricts_nothing(self) -> None:
        constraints = Constraints.model_validate({"can_has_function": False})
        assert set(constraints.forbidden) == FLAG_GROUPS["can_has_function"]
        assert constraints.allowed == []

    def test_flags_and_lists_together_are_merged(self) -> None:
        constraints = Constraints.model_validate({"can_has_function": True, "forbidden": ["goto"]})
        assert FLAG_GROUPS["can_has_function"] <= set(constraints.allowed)
        assert CStructure.GOTO in constraints.forbidden

    def test_a_flag_contradicting_a_list_is_rejected(self) -> None:
        with pytest.raises(ValidationError, match="forbidden and also"):
            Constraints.model_validate({"can_has_repetition": True, "forbidden": ["for"]})

    def test_a_flag_that_is_not_a_boolean_is_rejected(self) -> None:
        with pytest.raises(ValidationError):
            Constraints.model_validate({"can_has_if": "maybe"})

    def test_an_old_meta_json_still_loads(self) -> None:
        # The shape every run written before G2-1 has on disk and in runs.constraints.
        old = {
            "run_id": "20260918T221100Z-1a2b3c4d",
            "created_at": "2026-09-18T22:11:00Z",
            "constraints": {
                "can_has_if": True,
                "can_has_else": False,
                "can_has_repetition": True,
                "can_has_function": False,
                "can_has_matrix": False,
                "difficulty": "facil",
                "axis": None,
            },
        }
        metadata = RunMetadata.model_validate_json(json.dumps(old))
        constraints = metadata.constraints
        assert constraints is not None
        assert set(constraints.allowed) == {CStructure.IF} | FLAG_GROUPS["can_has_repetition"]
        assert set(constraints.forbidden) == (
            {CStructure.ELSE} | FLAG_GROUPS["can_has_function"] | FLAG_GROUPS["can_has_matrix"]
        )

    def test_lists_stored_with_the_old_defaults_load_unchanged(self) -> None:
        """Runs from before ADR-0025 stored the defaults as lists; they stay as stored."""
        stored = {"allowed": ["if", "else"], "forbidden": ["for", "while", "do-while"]}
        constraints = Constraints.model_validate(stored)
        assert [s.value for s in constraints.forbidden] == ["for", "while", "do-while"]
