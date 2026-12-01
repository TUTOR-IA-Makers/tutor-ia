"""The scope verdict: detected structures against the requested ones (G2-2)."""

from codeexpert.analysis import verify_scope
from codeexpert.domain import Constraints, CStructure, ScopeVerdict

S = CStructure

LOOP = (
    "int main(void) {\n    int s = 0;\n    for (int i = 0; i < 3; i++) s += i;\n    return s;\n}\n"
)
# The decoys of the adversarial set, in a solution that has no loop at all.
NO_LOOP = (
    "#include <stdio.h>\n"
    "int main(void) {\n"
    "    int format = 0, before = 1; /* for each */\n"
    '    printf("for %d while %d\\n", format, before);\n'
    "    return 0;\n"
    "}\n"
)


def _check(verdict: ScopeVerdict, structure: CStructure):
    return next(check for check in verdict.checks if check.structure is structure)


def test_a_forbidden_loop_that_appears_is_a_violation_with_its_line() -> None:
    verdict = verify_scope(LOOP, Constraints(forbidden=[S.FOR]))

    check = _check(verdict, S.FOR)
    assert (check.rule, check.satisfied, check.lines) == ("forbidden", False, [3])
    assert verdict.satisfied is False


def test_the_decoys_do_not_violate_a_loop_prohibition() -> None:
    """The issue's acceptance criterion, end to end through the verdict."""
    verdict = verify_scope(NO_LOOP, Constraints(forbidden=[S.FOR]))

    assert verdict.satisfied is True
    assert verdict.detected == {}


def test_a_required_structure_must_appear() -> None:
    absent = verify_scope(NO_LOOP, Constraints(required=[S.FOR]))
    present = verify_scope(LOOP, Constraints(required=[S.FOR]))

    assert (_check(absent, S.FOR).satisfied, _check(absent, S.FOR).lines) == (False, [])
    assert (_check(present, S.FOR).satisfied, _check(present, S.FOR).lines) == (True, [3])


def test_allowed_structures_get_no_check() -> None:
    verdict = verify_scope(LOOP, Constraints(allowed=[S.FOR]))

    assert S.FOR not in {check.structure for check in verdict.checks if check.rule == "required"}
    assert all(check.structure is not S.FOR for check in verdict.checks)
    assert verdict.detected == {S.FOR: [3]}


def test_the_group_defaults_are_checked_too() -> None:
    # Constraints() forbids repetition, functions and arrays by default (ADR-0020):
    # the prompt told the model so, and the verdict holds it to that.
    verdict = verify_scope(LOOP, Constraints())

    assert {check.structure for check in verdict.checks if not check.satisfied} == {S.FOR}


def test_an_unmentioned_structure_is_detected_but_not_judged() -> None:
    source = "int main(void) { goto fim; fim: return 0; }\n"

    verdict = verify_scope(source, Constraints())

    assert verdict.detected == {S.GOTO: [1]}
    assert verdict.satisfied is True


def test_the_verdict_survives_a_round_trip_through_json() -> None:
    verdict = verify_scope(LOOP, Constraints(required=[S.IF]))

    dumped = verdict.model_dump(mode="json")
    assert dumped["satisfied"] is False
    assert ScopeVerdict.model_validate(dumped) == verdict
