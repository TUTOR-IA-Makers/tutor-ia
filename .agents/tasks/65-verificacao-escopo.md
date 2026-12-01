# 65 — [S3][G2-2] Verificação de escopo com tree-sitter-c

- **Branch** `feat/65-verificacao-escopo`
- **Issue** #65
- **Started** 2026-12-01
- **Driver** Hugo Rosa (with Claude Code)

## Goal

After the solution is generated, a new step reads `solution.c` with
`tree-sitter-c`, lists the structures of the controlled vocabulary it uses (with
lines), and compares them with the `required` and `forbidden` lists of the run's
`Constraints`. The verdict is stored as `scope.json` and shown by the API:
`constraints` of `GET /api/v1/questions/{id}`, `scope` of the RPC
`GET /questions/{run_id}`, and a new RPC step `POST /check_scope`.

## Out of scope

- Acting on a violation: regenerating, or moving the question to
  `FALHOU_VERIFICACAO`. That is G2-3. Here the verdict is recorded and shown only.
- Changing the prompt so it names every listed structure (`prompts.py`).
- Front-end changes: `ConstraintsList` already reads `constraints`.
- The Postgres `questions` snapshot: `scope.json` is an artefact like the others.

## Constraints

- tree-sitter-c, not regex, not pycparser (the issue says so).
- Zero false positives: `for` in a comment, a string or an identifier is not a loop.
- New dependencies (`tree-sitter`, `tree-sitter-c`) need a human to approve
  (AGENTS.md §7). The issue asks for them by name.
- `completed_steps` stays "out of five": the progress screen has five slots.

## Plan

- [x] `codeexpert/analysis/`: `detect_structures` (tree) and `verify_scope` (verdict)
- [x] `ScopeVerdict` / `StructureCheck` in `domain.py`
- [x] `generation/scope.py` step between `code` and `inputs`, in the job and in `create_question`
- [x] API: `POST /check_scope`, `scope` in `QuestionDetail`, `constraints` in `QuestionResource`
- [x] Adversarial test set, written as the first test file
- [x] ADR-0022 (Proposed), docs updated

## Decisions taken along the way

- `allowed` structures get no check: they cannot be violated, and the review
  screen already says "Uso livre" when there is none.
- `completed_steps` does not count the scope step. It takes milliseconds and the
  screen shows five steps; `job.step` may read `scope` while it runs.
- A job interrupted before this deploy, past `code` but with no `scope`
  recorded, reruns `inputs` on resume: one model call, once. Not worth a special
  case in `_pending_steps`.
- A verdict does not record a hash of the solution it judged. Only the RPC routes
  can regenerate `solution.c` without rerunning the scope step.

## Verification

`make check` on 2026-12-01: artefacts, secrets, format, lint, tests (backend,
including 60+ new cases) and the strict docs build pass. The front-end gate
fails on `npm audit` only: advisories in `react-router` 8.0–8.5 and `fast-uri`,
published upstream. This branch does not touch `frontend/`; fixing them is a
separate issue.
