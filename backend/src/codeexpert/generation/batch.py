"""How a batch shares out the required structures among its questions.

A teacher who marks for, while, do/while, vetor and matriz as required and asks
for five questions does not want five questions that each use all five: one
solution cannot do that naturally, and the scope check rejects every attempt
that leaves one out. They want a set of exercises that, together, covers them.

So the required structures are combined, not copied:

- Each structure belongs to a *family*: loops, data, decisions, modules,
  libraries. Two from the same family are alternatives (a `for` question and a
  `while` question), never a pair. A question pairs two structures of different
  families (`for` with `matriz`), or takes one alone when only one family was
  marked.
- Some structures only make sense next to another one (`else` with `if`,
  `passagem por referencia` with `funcao`). When that anchor is required too,
  they ride along with it instead of taking a question of their own.
- The first questions cover every required structure, each picking the pair
  that adds the most not yet covered. The rest are pairs not used yet, the
  least used structures first, so extra questions are new combinations rather
  than repeats. With fewer questions than the cover needs, pairs are merged so
  that nothing required is dropped.

Pure and deterministic, no model call: the same request plans the same batch,
which is what lets the form preview it. Allowed and forbidden lists are not
touched here; they hold for every question of the batch.
"""

from collections.abc import Iterable

from codeexpert.domain import CStructure

_S = CStructure

# Order matters: it is the order of the combination, so loops lead and data follow.
FAMILIES: tuple[tuple[CStructure, ...], ...] = (
    (_S.FOR, _S.WHILE, _S.DO_WHILE),
    (
        _S.ARRAY_1D,
        _S.ARRAY_2D,
        _S.STRING,
        _S.STRUCT,
        _S.ENUM,
        _S.TYPEDEF,
        _S.POINTER,
        _S.DYNAMIC_ALLOC,
        _S.FILE_IO,
    ),
    (_S.IF, _S.ELSE, _S.SWITCH, _S.TERNARY, _S.GOTO, _S.BREAK, _S.CONTINUE),
    (_S.FUNCTION, _S.PASS_BY_REFERENCE, _S.RECURSION),
    (_S.MATH_LIB, _S.STRING_LIB, _S.STDLIB),
)

# A structure that rides along with any of its anchors when one is required.
# Without a required anchor it stands on its own, in its family above.
ANCHORS: dict[CStructure, tuple[CStructure, ...]] = {
    _S.ELSE: (_S.IF,),
    _S.BREAK: (_S.FOR, _S.WHILE, _S.DO_WHILE, _S.SWITCH),
    _S.CONTINUE: (_S.FOR, _S.WHILE, _S.DO_WHILE),
    _S.PASS_BY_REFERENCE: (_S.FUNCTION,),
    _S.RECURSION: (_S.FUNCTION,),
    _S.TYPEDEF: (_S.STRUCT, _S.ENUM),
    _S.DYNAMIC_ALLOC: (_S.POINTER,),
    _S.STDLIB: (_S.DYNAMIC_ALLOC,),
    _S.STRING_LIB: (_S.STRING,),
}

_ORDER = {structure: index for index, structure in enumerate(CStructure)}


def _sorted(structures: Iterable[CStructure]) -> list[CStructure]:
    return sorted(set(structures), key=_ORDER.__getitem__)


def _anchored(structure: CStructure, required: set[CStructure]) -> bool:
    """Whether one of its direct anchors is required too.

    Direct only: a chain (stdlib.h → malloc → pointer) resolves itself when the
    riders are attached, and a rider whose own anchor is missing could otherwise
    be left out of every question.
    """
    return any(anchor in required for anchor in ANCHORS.get(structure, ()))


def _attach(question: set[CStructure], riders: list[CStructure]) -> None:
    """Add each rider whose anchor is in the question, until nothing more fits."""
    changed = True
    while changed:
        changed = False
        for rider in riders:
            if rider not in question and any(a in question for a in ANCHORS[rider]):
                question.add(rider)
                changed = True


Combination = frozenset[CStructure]


def _combinations(leaders: set[CStructure]) -> list[Combination]:
    """Every pair across two families, in family order; singletons if only one family."""
    families = [[s for s in family if s in leaders] for family in FAMILIES]
    families = [members for members in families if members]
    if len(families) == 1:
        return [frozenset({structure}) for structure in families[0]]
    return [
        frozenset({first, second})
        for a, left in enumerate(families)
        for right in families[a + 1 :]
        for first in left
        for second in right
    ]


def _choose(
    candidates: list[Combination], count: int, leaders: set[CStructure]
) -> list[Combination]:
    """Cover every leader first, then prefer unused pairs of the least used structures."""
    usage = dict.fromkeys(leaders, 0)
    used: set[Combination] = set()
    chosen: list[Combination] = []

    def load(combination: Combination) -> int:
        return sum(usage[s] for s in combination)

    while len(chosen) < count:
        uncovered = {s for s in leaders if usage[s] == 0}
        if len(used) == len(candidates):
            used.clear()  # every pair has been used: start over, still balancing
        pool = [c for c in candidates if c not in used]
        # min() keeps the first of equals, so ties fall to family order.
        best = min(pool, key=lambda c: (-len(c & uncovered), load(c)))
        chosen.append(best)
        used.add(best)
        for structure in best:
            usage[structure] += 1
    return chosen


def _cover_size(candidates: list[Combination], leaders: set[CStructure]) -> int:
    """How many questions the greedy cover takes before every leader is in one."""
    covered: set[CStructure] = set()
    for size, combination in enumerate(_choose(candidates, len(candidates), leaders), start=1):
        covered |= combination
        if covered == leaders:
            return size
    return len(candidates)


def plan_required(required: Iterable[CStructure], count: int) -> list[list[CStructure]]:
    """The required structures of each of `count` questions, in vocabulary order.

    Every structure of `required` is in at least one question. `count == 1`
    keeps them all together, as a single question always has.
    """
    if count < 1:
        raise ValueError(f"count must be at least 1, got {count}.")
    wanted = set(required)
    if not wanted:
        return [[] for _ in range(count)]

    riders = [s for s in _sorted(wanted) if _anchored(s, wanted)]
    leaders = wanted - set(riders)
    candidates = _combinations(leaders)
    cover = _cover_size(candidates, leaders)

    if count >= cover:
        questions = [set(c) for c in _choose(candidates, count, leaders)]
    else:
        # Fewer questions than the cover needs: merge, so nothing required is dropped.
        questions = [set() for _ in range(count)]
        for index, combination in enumerate(_choose(candidates, cover, leaders)):
            questions[index % count] |= combination

    for question in questions:
        _attach(question, riders)
    return [_sorted(question) for question in questions]
