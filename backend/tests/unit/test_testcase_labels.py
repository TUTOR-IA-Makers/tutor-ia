"""Category and visibility of a test case (G1-4): the defaults, and cases stored before them."""

import pytest

from codeexpert.domain import CaseCategory, CaseVisibility, default_visibility, load_testcases
from codeexpert.domain import TestCase as Case  # a bare `TestCase` is collected by pytest
from codeexpert.errors import InvalidTransitionError
from codeexpert.lifecycle import check_approvable

PUBLIC, PRIVATE = CaseVisibility.PUBLICO, CaseVisibility.PRIVADO


@pytest.mark.parametrize(
    ("count", "expected"),
    [
        (1, [PRIVATE]),
        (2, [PUBLIC, PRIVATE]),
        (3, [PUBLIC, PUBLIC, PRIVATE]),
        (4, [PUBLIC, PUBLIC, PUBLIC, PRIVATE]),
        (6, [PUBLIC, PUBLIC, PUBLIC, PRIVATE, PRIVATE, PRIVATE]),
    ],
)
def test_the_first_three_are_public_but_never_the_last(
    count: int, expected: list[CaseVisibility]
) -> None:
    assert [default_visibility(index, count) for index in range(count)] == expected


def test_stored_cases_without_labels_get_the_positional_default() -> None:
    legacy = [{"input": str(n), "output": str(n)} for n in range(4)]

    cases = load_testcases(legacy)

    assert [case.visibility for case in cases] == [PUBLIC, PUBLIC, PUBLIC, PRIVATE]
    assert {case.category for case in cases} == {None}


def test_a_saved_visibility_is_kept_and_a_null_one_is_defaulted() -> None:
    stored = [
        {"input": "a", "output": "a", "visibility": "privado", "category": "borda"},
        {"input": "b", "output": "b", "visibility": None},
    ]

    first, second = load_testcases(stored)

    assert (first.visibility, first.category) == (PRIVATE, CaseCategory.BORDA)
    # Index 1 of 2 is the last case: private by default.
    assert second.visibility is PRIVATE


def test_an_unknown_label_is_refused() -> None:
    with pytest.raises(ValueError, match="visibility"):
        load_testcases([{"input": "a", "output": "a", "visibility": "secreto"}])


def test_approval_needs_one_public_and_one_private_case() -> None:
    check_approvable("run", [Case(input="", output="", visibility=v) for v in (PUBLIC, PRIVATE)])

    with pytest.raises(InvalidTransitionError, match="has no publico case"):
        check_approvable("run", [Case(input="", output="", visibility=PRIVATE)])
    with pytest.raises(InvalidTransitionError, match="has no publico or privado case"):
        check_approvable("run", [])
