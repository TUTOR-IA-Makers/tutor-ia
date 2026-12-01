"""The scope verdict: the structures a solution uses against the ones the request named.

Pure: a source and the constraints in, a `ScopeVerdict` out. Reading and
writing the run's files is `codeexpert.generation.scope`'s job.
"""

from codeexpert.analysis.c_structures import detect_structures
from codeexpert.domain import Constraints, ScopeVerdict, StructureCheck


def verify_scope(source: str, constraints: Constraints) -> ScopeVerdict:
    """Check every `required` structure appears and every `forbidden` one does not.

    `allowed` gets no check: whether it appears or not, nothing is violated.
    Structures the request does not mention are listed in `detected` only.
    """
    scan = detect_structures(source)
    checks = [
        StructureCheck(
            structure=structure,
            rule="required",
            satisfied=structure in scan.found,
            lines=scan.found.get(structure, []),
        )
        for structure in constraints.required
    ] + [
        StructureCheck(
            structure=structure,
            rule="forbidden",
            satisfied=structure not in scan.found,
            lines=scan.found.get(structure, []),
        )
        for structure in constraints.forbidden
    ]
    return ScopeVerdict(
        analyzer=scan.analyzer,
        detected=scan.found,
        checks=checks,
        syntax_errors=scan.syntax_errors,
    )
