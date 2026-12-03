# 73 + 74 — Só o aprovado sai no XML · Casos de teste com categoria e visibilidade

- **Branch** `feat/73-aprovado-e-visibilidade`
- **Issues** #73 (G3-4) and #74 (G1-4), together in one PR at the team's request
- **Started** 2026-12-03
- **Driver** Hugo Rosa

## Goal

The exporter itself refuses any question that is not `APROVADA`, so no caller can
take an unreviewed question to a class, and the XML stops carrying a "not
reviewed" branch it can no longer reach (#73). Each test case carries a category
(típico, limite, borda, inválido — or none yet) and a visibility (público,
privado); the XML shows public cases as examples and hides private ones, and a
question needs at least one of each to be approved (#74).

## Out of scope

- Categorising inputs in step 3 (G2-5, #—): until it lands, generated cases have
  no category; the teacher sets it.
- Weights per category ("dar pesos diferentes depois").
- The review screen controls for category and visibility (front end).
- `prompts.py` and `export/templates/` — neither needs to change.

## Constraints

- Rule 4: changing a case's labels never touches its output.
- Questions stored before this change have no labels; they must keep exporting
  the way they did (first three cases as examples) and stay approvable.
- `api → generation → {export, …} → {domain, …}` — the approval rule lives in
  `lifecycle`, not in a route.

## Plan

- [x] `CaseCategory`, `CaseVisibility` and the fields on `TestCase`; one function
      that gives stored cases without labels their positional default
- [x] Step 4 labels new cases by position; edits keep the labels
- [x] Approval refuses without ≥ 1 public and ≥ 1 private case
- [x] Exporter refuses non-`APROVADA`, listing every one; step 5 of the pipeline
      completes the run without rendering XML
- [x] XML: public → `useasexample="1"` + `SHOW`; private → `"0"` + `HIDE`
- [x] API: labels in `TestCaseView`; `PATCH .../test-cases/{id}` accepts them
- [x] Postgres snapshot columns
- [x] Tests
- [x] Docs + ADR-0024 (proposed)

## Decisions taken along the way

- **Step 5 no longer renders XML.** A question finishing generation is `GERADA`,
  never `APROVADA`, so rendering it there would be refused. The pipeline and the
  job now just complete the run. `/create_question` loses its `export` field.
  `/export_moodle_xml_question` still completes a draft (that is step 5) and then
  refuses with 409 unless the run is approved. Recorded as ADR-0024, proposed.
- **Default visibility is positional, the old rule kept:** the first three cases
  are public, but never the last one, so a question with two or more cases is
  approvable as generated. Applied to new cases in step 4 and to stored cases
  that predate the fields.
- **Category is optional (`null`)**, not defaulted to `tipico`: nothing has
  classified the case yet, and claiming it did would be the kind of statement
  rule 5 forbids in data too.
- The refusal stays `InvalidTransitionError` (409), as in #84: a subclass
  `NotApprovedError` carries the list.
- The export route names states as the library shows them (`read_progress`),
  through a `state_of` argument to `read_questions`: `export/` cannot import
  `generation.job`.
- Known gap, left as is: running step 4 again through the RPC route
  (`/gen_testcases`) on a `GERADA` question rewrites `testcases.json` with the
  positional default, dropping labels a teacher set. The resource API never
  does this; the RPC routes have no owner check either. Worth an issue.

## Verification

- `make check` — all checks passed (backend, front end, docs in strict mode).
- Full backend suite also run against a throwaway Postgres 17 container
  (`CODEEXPERT_TEST_DATABASE_URL`): all passed, none skipped — the new
  `test_cases.category`/`visibility` columns apply over an existing schema and
  round-trip, and NULL rows read with the positional default.
- Not verified: importing the new XML (`display` `SHOW`/`HIDE`) into a real
  Moodle. G1-6 asks for one manual import; this changes what it would check.
