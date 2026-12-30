# ADR-0030 — A teacher's re-runs use the configured runner, with an hourly limit per teacher

- **Status** Proposed
- **Date** 2026-12-23
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

The review screen lets a teacher run a question's code on demand: "Executar
casos" re-runs the solution (#69); editing the solution, editing a case's input,
adding a case and removing one all compile and run it again (#75, #99, #103).
Every one of these executes C that a model wrote, at a teacher's request, as
often as the teacher clicks.

Two facts shaped the decision:

- ADR-0004 put execution behind `CodeRunner` with resource limits (time, output
  size, its own process group) and stated plainly that local execution is not
  isolation. ADR-0027 added a second implementation, `Judge0Runner`, and made
  the sandbox mandatory for student code.
- The Judge0 sandbox is not deployed yet (`docs/guides/sandbox.md`). Requiring
  it for re-runs today would switch off the review screen's buttons in
  production.

Before this ADR nothing bounded how often a teacher could trigger an execution.
Generation has a daily quota because it costs money; re-runs cost nothing in
money but occupy the machine that serves the API.

## Decision

1. **Re-runs use the runner the server is configured with**, the same one
   generation uses (`CODEEXPERT_EXECUTION_BACKEND`). With `judge0`, they run in
   the sandbox. With `local`, they run under ADR-0004's limits, which are
   resource limits and not isolation. Unlike student code (ADR-0027), there is
   no refusal without a sandbox: the code is model output from a teacher's own
   prompt, already executed during generation on the same runner.
2. **Each teacher may make `CODEEXPERT_TEST_RUN_HOURLY_LIMIT` requests (default
   30) in any hour** that compile and run code: re-run, add a case, edit a
   case's input, edit the solution, remove a case. Above it the API answers 429
   with `Retry-After`. Changing only a case's labels runs nothing and is free.
   The count is kept in memory, like the sign-in limits, because one process
   serves the API (ADR-0011).
3. **Each case's run time is shown, never judged.** Locally it is the wall-clock
   time around the process; in Judge0 it is the CPU time Judge0 reports. It is
   an aid to spot a slow solution, not a criterion: the verdict is still the
   output alone.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Require Judge0 for re-runs, as for student code | The sandbox is not deployed; the review screen would lose re-run and every edit in production until it is. The code at stake was already run during generation on the same machine, so refusing the re-run removes little risk |
| No limit, rely on the generation quota | The generation quota counts generations, not executions; one generated question can be re-run without bound |
| Limit kept in the database | One process serves the API (ADR-0011). A restart forgetting the count gives a teacher at most one more hour of runs |
| Count every executed case instead of every request | A question has at most 20 cases; counting requests keeps the rule explainable ("30 runs per hour") and still bounds the work at 30 × 20 executions |

## Consequences

**Good**

- Turning on Judge0 moves generation, re-runs and student code into the sandbox
  with one setting, without touching a caller.
- A teacher clicking in a loop, or a script with a stolen session, is stopped
  after 30 requests in an hour.

**Bad, or costly**

- Until Judge0 is deployed, model-written C keeps running on the API's machine.
  ADR-0004's limits reduce the damage of a runaway program; they do not stop a
  malicious one.
- A refused edit still counts once the solution is being checked (scope,
  compilation, run), so a teacher fixing a solution by trial and error can
  reach the limit.
- The limit covers the review screen's routes only. The RPC routes
  `/gen_testcases` and `/create_question` also compile and run code, without a
  session and without this limit; until they are closed or charged, the limit
  does not bound execution on the server as a whole.
- Local times include process start-up and vary with the machine's load; two
  runs of the same case can differ by several milliseconds.

## Revisit when

- Judge0 is in production: decide whether re-runs should then refuse without
  it, as student code does.
- The API runs on more than one process: the limit must move to the database.
- Teachers report reaching the limit during ordinary review.
- The RPC routes that execute code get a session: charge them too.
