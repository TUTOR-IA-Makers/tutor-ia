# ADR-0024 — Only an approved question becomes XML; step 5 completes the run and renders nothing

- **Status** Proposed
- **Date** 2026-12-03
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

[ADR-0019](0019-pure-exporter-no-shared-file.md) made the exporter a pure
function and left "refusing questions that are not approved" to its callers.
Then there was one caller that cared, `POST /api/v1/exports/moodle` (G1-6, #72),
and it checked the state itself. Two other paths rendered XML with no check:

- **Step 5 of the pipeline** (`export_run`), called by `/create_question`, by
  the background job, and by `POST /export_moodle_xml_question`. It rendered
  the XML *and* marked the run complete. That is the moment a question becomes
  `GERADA` ([ADR-0012](0012-artifact-store-in-postgres.md),
  [ADR-0015](0015-question-lifecycle-on-runs.md)), so the question was never
  approved when it rendered.
- The XML carried a `Revisado` / `Nao revisado` tag, so an unreviewed question
  could be imported into Moodle as long as it said so.

G3-4 (#73) asks that it be *impossible* to take an unreviewed question to a
class: "the exporter refuses any state other than `APROVADA`". A check that
every caller has to remember fails the first time someone adds a caller. At the
same time G1-4 (#74) gives test cases a visibility and requires a public and a
private one before approval, which makes approval the gate the XML relies on.

## Decision

1. **`export_questions` refuses.** Each `ExportQuestion` carries its
   `QuestionState`. If any is not `APROVADA`, `export_questions` raises
   `NotApprovedError` (a subclass of `InvalidTransitionError`, so `409`) naming
   every refused question with its state, and renders nothing.
   `read_questions` makes the same judgement *before* reading any artefact, so a
   question still generating is reported as not approved, not as a missing file.
2. **Step 5 no longer renders.** In the pipeline (`create_question`) and the job,
   step 5 is `workspace.complete()`. The job keeps the step name `export` so
   stored job records and the progress screen do not change.
3. **`POST /export_moodle_xml_question` stays step 5 and becomes the RPC export.**
   It reads the run (a missing artefact is `409` and the run stays a draft),
   completes it, and then exports, refusing unless it is `APROVADA`. On a fresh
   run the first call therefore completes it *and* answers `409`; after
   approval the same call returns the XML.
4. **`/create_question` drops its `export` field.** It could only ever hold the
   XML of a question nobody had approved.
5. **The tag is always `Revisado`.** It is now true of every question exported;
   the `Nao revisado` branch is removed rather than kept unreachable.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Keep the check in each route, as #72 did | The pipeline path was already a route without it. "Every caller must remember" is the failure G3-4 exists to remove |
| Keep rendering in step 5 and skip the refusal there | An exception for the one path that renders unapproved questions is the hole itself |
| A new `/finish_run` RPC route for step 5, and `/export_moodle_xml_question` only exports | Cleaner in isolation, but it breaks every script that drives the RPC steps (the guides, `curl` recipes) for a distinction the resource API already makes. The write-then-409 is documented instead |
| `/create_question` keeps `export: null` | A field that is always null is noise in the contract; removing it is the honest change |
| `422` for the refusal, as the plan's G1-6 text suggests | Every refusal by state is `409` in this API, and #72 already shipped `409`; the front end reloads the library on it |

## Consequences

**Good**

- No path to XML skips the approval: the pure function itself refuses, and a
  future caller inherits that.
- The XML no longer claims anything about review that is not true.
- The job and `/create_question` do less work: no XML is built for a question
  that cannot be exported yet.

**Bad, or costly**

- **Breaking change to the RPC contract.** `/create_question` loses `export`;
  `/export_moodle_xml_question` answers `409` for any run not approved, where it
  used to answer `200`. Scripts that saved the XML right after generating must
  now approve first.
- `/export_moodle_xml_question` writes (completes the run) and then answers
  `409`. A client that treats every `4xx` as "nothing happened" is wrong about
  this route.
- `export_questions` is no longer callable on an unapproved question even for a
  preview. A "preview the XML" feature would need its own function, not a flag
  on this one.

## Revisit when

A teacher needs to see or download the XML of a question before approving it
(a preview), or the RPC routes are retired in favour of `/api/v1` only, at which
point step 5 as a route can go.
