"""How a batch shares out the required structures: `codeexpert.generation.batch`."""

import pytest

from codeexpert.domain import CStructure as S
from codeexpert.generation.batch import FAMILIES, plan_required

LOOPS_AND_ARRAYS = [S.FOR, S.WHILE, S.DO_WHILE, S.ARRAY_1D, S.ARRAY_2D]


def _family(structure: S) -> int:
    return next(index for index, family in enumerate(FAMILIES) if structure in family)


def test_one_question_keeps_every_required_structure() -> None:
    assert plan_required(LOOPS_AND_ARRAYS, 1) == [
        [S.FOR, S.WHILE, S.DO_WHILE, S.ARRAY_1D, S.ARRAY_2D]
    ]


def test_loops_and_arrays_are_paired_across_families() -> None:
    # The request in issue #88's screenshot: five structures, five questions.
    assert plan_required(LOOPS_AND_ARRAYS, 5) == [
        [S.FOR, S.ARRAY_1D],
        [S.WHILE, S.ARRAY_2D],
        [S.DO_WHILE, S.ARRAY_1D],
        [S.FOR, S.ARRAY_2D],
        [S.WHILE, S.ARRAY_1D],
    ]


@pytest.mark.parametrize("count", range(1, 11))
def test_every_required_structure_is_in_some_question(count: int) -> None:
    required = [S.FOR, S.WHILE, S.ARRAY_1D, S.STRING, S.IF, S.FUNCTION, S.MATH_LIB]
    planned = plan_required(required, count)

    assert len(planned) == count
    assert set().union(*map(set, planned)) == set(required)


@pytest.mark.parametrize("count", range(4, 11))
def test_with_room_no_question_mixes_two_of_a_family(count: int) -> None:
    for question in plan_required(LOOPS_AND_ARRAYS, count):
        families = [_family(structure) for structure in question]
        assert len(families) == len(set(families))


def test_extra_questions_are_new_pairs_before_any_repeats() -> None:
    planned = plan_required(LOOPS_AND_ARRAYS, 6)
    assert len({tuple(question) for question in planned}) == 6


def test_fewer_questions_than_the_cover_merges_instead_of_dropping() -> None:
    assert plan_required(LOOPS_AND_ARRAYS, 2) == [
        [S.FOR, S.DO_WHILE, S.ARRAY_1D],
        [S.WHILE, S.ARRAY_2D],
    ]


def test_a_single_family_gives_one_structure_per_question() -> None:
    assert plan_required([S.FOR, S.WHILE], 3) == [[S.FOR], [S.WHILE], [S.FOR]]


def test_a_rider_goes_with_its_anchor_and_never_alone() -> None:
    planned = plan_required([S.IF, S.ELSE, S.FOR, S.ARRAY_1D], 3)

    for question in planned:
        assert (S.ELSE in question) == (S.IF in question)
    assert any(S.ELSE in question for question in planned)


def test_a_rider_without_its_anchor_stands_on_its_own() -> None:
    assert plan_required([S.ELSE, S.WHILE], 2) == [[S.ELSE, S.WHILE], [S.ELSE, S.WHILE]]


def test_a_chain_of_riders_follows_the_first_anchor() -> None:
    planned = plan_required([S.POINTER, S.DYNAMIC_ALLOC, S.STDLIB, S.FOR], 2)

    for question in planned:
        if S.POINTER in question:
            assert {S.DYNAMIC_ALLOC, S.STDLIB} <= set(question)


def test_nothing_required_plans_empty_questions() -> None:
    assert plan_required([], 3) == [[], [], []]


def test_the_plan_is_deterministic() -> None:
    assert plan_required(LOOPS_AND_ARRAYS, 7) == plan_required(list(reversed(LOOPS_AND_ARRAYS)), 7)


def test_count_below_one_is_a_caller_error() -> None:
    with pytest.raises(ValueError, match="count"):
        plan_required([S.FOR], 0)
