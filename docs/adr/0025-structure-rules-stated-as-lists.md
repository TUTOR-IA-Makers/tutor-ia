# ADR-0025 — Prompts state the three structure lists; a structure nobody named is free

- **Status** Proposed
- **Date** 2026-12-03
- **Deciders** the team (draft written by an agent; a person accepts)
- **Supersedes** decision 3 of [ADR-0020](0020-named-structure-constraints.md) (per-group defaults)

## Context

[ADR-0020](0020-named-structure-constraints.md) replaced the five booleans with
three named lists but left the statement prompt speaking in booleans. A boolean
can only say "DEVE usar" or "NÃO deve usar", so ADR-0020 filled every group the
request did not mention with its old default, to keep what was stored equal to
what the prompt asked: `if`/`else` allowed; loops, functions and arrays
**forbidden**. Its "Revisit when" was: *the statement prompt is rewritten to
state the lists directly*.

A review on 2026-12-03 showed what that cost:

- A teacher asked for "for" only. The run stored `vetor`, `matriz`, `funcao`,
  `recursao` and `passagem por referencia` as forbidden. The form showed none of
  this, and the review screen said "Estruturas proibidas: Nenhuma.".
- The solution prompt had no constraints at all and said "Use function for
  input". Every attempt wrote `void readNumbers(int *count, int numbers[])`, and
  regeneration ([ADR-0023](0023-regenerate-on-scope-violation.md)) repeated the
  same prompt three times. The question failed with a scope violation nobody
  could see the cause of.
- An *allowed* structure became "DEVE usar" in the statement prompt, and
  structures outside the five groups (`struct`, `goto`…) never reached it.

## Decision

1. **Both prompts state the three lists.** `describe_structures` writes one line
   per non-empty list (`DEVE usar cada uma…`, `NÃO PODE usar nenhuma…`,
   `PODE usar, se ajudar…`), each structure with what it means in C
   (`STRUCTURE_MEANING`, one entry per `CStructure`, enforced by a test). The
   statement prompt and the solution prompt get the same lines. Both prompt
   versions become `2026-12-03.1`.
2. **No defaults.** `Constraints` stores the lists as sent: deduplicated, in
   vocabulary order, `required` removed from `allowed`, nothing added. A structure
   in no list is free: no prompt mentions it, the scope check does not judge it.
   A group named only in `forbidden` is no longer widened to the whole group.
3. **The five booleans stay accepted as input** and are translated to their
   whole group (`true` → allowed, `false` → forbidden). A boolean left out
   restricts nothing. `FLAG_DEFAULTS` and the derived `can_has_*` views are
   removed: nothing reads them.
4. **Stored runs are not rewritten.** Runs from before this keep the lists with
   the defaults in them, which is what their prompts asked for.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Keep the defaults and only show them (form hint, review panel) | Built and then dropped in the same change. It explains a rule that exists only because the prompt could not say "may"; once the prompt can, the rule has no reason left |
| Keep the defaults, fix only the solution prompt | Fixes the failure seen, keeps the hidden prohibitions and the "allowed → DEVE" defect in the statement |
| Default to "allowed" instead of "free" | "Allowed" would put every unnamed structure in the prompt as `PODE usar` — 25 lines of noise, and a hint to use things the teacher did not think about |
| Pre-mark the defaults in the form | The teacher would still be choosing against a default they did not set; unmarking a forbidden chip would not lift a group default, which is the confusing part |

## Consequences

**Good**

- What the teacher marks is exactly what is asked, checked and shown. The review
  screen's three lists are the whole truth for new questions.
- The statement, the solution and the scope check use one function's output.
- Measured on the request that failed in review ("for" only, nível médio):
  statement → solution → scope check end to end, 0 of 3 within scope with the
  old prompts and 3 of 3 with the new ones.

**Bad, or costly**

- **Behaviour change for beginner exercises.** A teacher who used to get "no
  arrays, no functions" without asking now has to mark them as forbidden. A
  question for a first-week class may use an array if nobody said otherwise.
- Statement wording changes for every request; questions generated after this
  are not directly comparable with earlier ones. The prompt version in
  `meta.json` tells them apart.
- Old `/gen_statement` clients that relied on an omitted boolean meaning "false"
  now get no restriction for that group.

## Revisit when

Teachers report unwanted structures in generated solutions often enough that a
per-course default (set once, shown on the form) is worth building — as a
visible setting, not a hidden rule.
