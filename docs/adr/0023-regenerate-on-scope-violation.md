# ADR-0023 — A solution that violates the scope is regenerated, then fails verification

- **Status** Proposed
- **Date** 2026-12-01
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

[ADR-0022](0022-scope-check-with-tree-sitter-c.md) records whether the solution
respects the constraints but acts on nothing: a violating question still
reached `GERADA` and a teacher had to notice. G2-3 (#66) closes that: a
violation triggers a new attempt, at most N times (default 2); out of attempts
the question is `FALHOU_VERIFICACAO` with the reason, never `GERADA`; each
attempt is recorded with its cost.

## Decision

1. **The `scope` step regenerates.** `enforce_scope` checks, and while the
   verdict is not satisfied and attempts remain, runs `generate_code` again and
   checks again. `check_scope` stays a pure judgement (`POST /check_scope` does
   not change).
2. **The prompt does not change between attempts.** The model is sampled again,
   not told what it did wrong. Changing prompts is a human decision
   (AGENTS.md §7); feeding the violation back is a candidate follow-up.
3. **`CODEEXPERT_SCOPE_MAX_REGENERATIONS`**, default 2, 0 to 5. 0 turns it off:
   a violation fails at once.
4. **Out of attempts**: the question moves `GERANDO → FALHOU_VERIFICACAO`
   (already allowed by `lifecycle`) and `ScopeViolationError` is raised. The job
   ends `FALHOU` with a Portuguese reason naming the structures and the number
   of attempts; `create_question` (RPC) answers `422` with `run_id`.
5. **Every judged solution is a `ScopeAttempt` in `meta.json`**: number,
   verdict, violated structures, and `usage` (calls, prompt and completion
   tokens). Cost is tokens, not currency: prices belong to the provider and
   change. `OpenAIChatClient` keeps a running `usage`; `generate_code` records
   the difference in its `StepRecord`. A client that does not measure (a test
   fake) leaves `usage` null — "not measured", not "free".

## Consequences

- Worst case is `1 + N` code calls per question, on top of the daily limit
  that already caps starts, not calls.
- Only the `code` step's cost is measured. Statement, inputs and the other
  steps are not, and an attempt's cost is the code call that produced it.
- A failed job is not resumable (`FALHOU`); the teacher generates again.
- A process killed between a regeneration and its re-check resumes at `inputs`,
  because `scope` is already recorded: the unchecked solution would go on. The
  window is one file write; closing it needs a step record that outlives
  regeneration and is not done here.
