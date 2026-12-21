# ADR-0027 — Student accounts, classes, and a deterministic grade run in a sandbox

- **Status** Proposed
- **Date** 2026-12-07
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

The first part of the platform is in place: teachers generate questions,
review them and export the approved ones to Moodle (ADR-0024, ADR-0026). The
target platform's next pillar is the student side (Pilar 2): a student submits
C, gets a grade from the test cases (C1) and the scope check (C2), and later
written feedback (C3). The team chose to build that side inside Milani rather
than lean on Moodle/LTI for identity and classes.

What constrained the first slice:

- **RN-NOTA-01.** No model output enters a grade, in any proportion. The two
  layers that make the grade must be deterministic.
- **RN-ARQ-01.** A grade depends on a snapshot of what the student was given,
  never on the live question, which a teacher may edit or delete.
- **RN-ARQ-03.** A server failure is a state, never a low grade.
- **Student code is untrusted.** ADR-0004 accepted running generated code
  without a sandbox *because no student code ran here*. That condition ends
  with this change. The target architecture names Judge0 on a separate machine
  (SAD ADR-002, D-1).
- **Student code is personal data** (LGPD): it needs a retention period and a
  clear statement of who sees it.
- **Accounts exist** for teachers only (ADR-0021), with invites not yet
  designed (`TODO(convites)`).
- **No new dependency** without review (AGENTS.md §7). `httpx` is already one.

## Decision

- **One role per account**, `professor` or `aluno`, stored on the account
  (`teachers.role`, defaulting to `professor` so every existing account keeps
  working). Every route asks for a role: a student reaching a question route
  gets 403, a teacher submitting gets 403. `GET /api/v1/session` returns the
  role, and the client picks its screens from it.
- **Classes with a join code.** A teacher creates a class and gets a six-letter
  code without ambiguous characters. A student signs up with that code in the
  invite field (`role: "aluno"`), which enrols them; a code of no class is
  refused like any other bad field. Joining more classes is
  `POST /api/v1/enrollments`.
- **Activities are frozen copies.** Publishing an `APROVADA` question in a class
  stores its statement, constraints, test cases with visibility, the evaluation
  mode and the scope penalty as a snapshot. Grading reads only the snapshot.
  The reference solution is not copied.
- **The grade is C1 and C2 only, in mode `ESCOPO`.**
  `grade = 10 × passed/total × (1 − penalty)`, where the penalty is the one the
  teacher chose at publication (default 0.5) and applies only when a required
  structure is missing or a forbidden one is used, judged by the same
  tree-sitter check as ADR-0022. Outputs are compared ignoring trailing
  whitespace and trailing blank lines. Code that does not compile is graded 0
  with the compiler's message. `GRADER_VERSION` is stored with every grade.
  The best graded submission is the student's grade for the activity.
- **Submissions are graded in a background task**, like generation (ADR-0017):
  `ENFILEIRADA → AVALIANDO → AVALIADA | FALHA_INFRA`. A claim is a
  compare-and-set, so two graders never grade one submission. At startup,
  `AVALIANDO` goes back to the queue and the queue is graded in a thread;
  grading costs no model call, so it simply runs again. Any failure that is not
  the student's code ends in `FALHA_INFRA`, with no grade.
- **Student code runs only in the sandbox.** A `Judge0Runner` implements
  `CodeRunner` over Judge0's HTTP API, on a machine that is not the API's.
  `CODEEXPERT_EXECUTION_BACKEND=judge0` selects it for everything. With the
  local backend, submissions are refused with 503 unless
  `CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE=true`, meant for a laptop.
- **Limits and retention.** 30 submissions per student and activity in any hour
  (429), 64 KiB of source (413), and submissions deleted after 365 days by a
  sweep at startup and then once a day. All three are settings.
- **What each role sees.** A student sees public cases in full and only the
  verdict of private ones; their own submissions only. A teacher sees every
  case and every submission in their classes. Outsiders get 404.
- **Storage** follows ADR-0012: a `ClassroomStore` protocol with a JSON file
  for development and tests and Postgres tables (`classrooms`, `enrollments`,
  `activities`, `submissions`) in production.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Moodle/LTI 1.3 for identity and classes | The team chose a platform of its own, to own the data the analytics pillar needs. Recorded as the main road not taken |
| Grade against the live question | Editing a question would silently change grades already given (RN-ARQ-01) |
| Run student code with the local runner and container limits | The process shares a host with the API and the database; one escape takes all three. Acceptable only on a laptop, behind an explicit setting |
| A separate worker process and queue | More infrastructure than one VPS needs at this size; the functions live below `api/` so a worker can call them later |
| Last submission as the grade | Penalises a student who tries again after a right answer. A choice for the teachers to confirm |
| A model's opinion as part of C2 | RN-NOTA-01, and a comment, a string or a variable named `forCount` fools it |
| Several roles per account (monitor, coordinator) | No screen needs it yet; a single field is easy to widen into a list |

## Consequences

**Good**

- The same grade for the same code, always, and a version saying which rules
  produced it.
- No student code runs in the API container in production.
- A teacher can edit or delete a question without touching grades already given.
- Invites for students are solved by the join code; teachers' remain open.

**Bad, or costly**

- Judge0 has no compile-only call, so the runner compiles once per test case.
  Batching submissions is a later optimisation.
- The sandbox is a second machine to operate, with its own updates and
  monitoring (see the deploy guide).
- The penalty default (0.5) and "best submission counts" are placeholders until
  the teachers agree on a rubric.
- Grading in the API's process means a burst of submissions competes with
  generation for the same workers.
- There is no way yet to delete an account from the interface; the privacy
  page says so.

## Revisit when

- Submissions in a peak exceed what one API process grades within 30 s at p95.
- The teachers settle the penalty table or the "which submission counts" rule.
- `FORMATIVO` or `ESTRITO` modes, or C3 feedback, are built.
- A role other than teacher and student is needed.
