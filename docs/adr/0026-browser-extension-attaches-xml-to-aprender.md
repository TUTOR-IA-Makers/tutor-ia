# ADR-0026 — A browser extension imports the exported XML into an Aprender 3 course, and stops at the first check that fails

- **Status** Proposed
- **Date** 2026-12-04
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

A teacher who approves questions in the library downloads one Moodle XML file
(`POST /api/v1/exports/moodle`) and then, on the Aprender 3 (UnB's Moodle), opens
the course's question bank, chooses Import, picks the Moodle XML format and
uploads the file. It works, but it is several steps across two sites, and this is
where teachers give up (#90).

What was true when this was decided:

- The Aprender 3 has the CodeRunner plugin (confirmed by a teacher).
- The Aprender 3 runs **Moodle 4.5** (4.5.5+). Its public `/UPGRADING.md` says so
  and is served without a login. In 4.5 each course has its own question bank,
  and the import page is `/question/bank/importquestions/import.php?courseid=<id>`.
- **Moodle 5.0 replaces course question banks with banks that are course modules.**
  The import page is then addressed differently. Whenever the UnB upgrades, any
  integration that drives this page has to change.
- Moodle's standard web services have **no function that creates or imports
  questions**. A server-to-server integration needs a plugin installed by the
  Aprender 3 administrators, plus web services enabled and a token issued. That is
  a request to the university with no date attached.
- LTI 1.3 would let the teacher open our app from inside a course, but it does not
  put questions into Moodle's question bank.
- The teacher already has a logged-in session on the Aprender 3, in the same
  browser where they use our library.

## Decision

We ship a Chrome (Manifest V3) extension, named Milani, in `extension/`, that
imports the teacher's selection into the chosen course:

1. In the export dialog, when the extension is installed, the teacher types the
   course's address or number and chooses "Enviar para o Aprender 3". The page
   gets the XML from the existing export endpoint, so only `APROVADA` questions
   are sent ([ADR-0024](0024-only-approved-questions-become-xml.md)).
2. The page posts the XML on its own window. The extension's content script on
   our site checks the message and relays it to the service worker.
3. The service worker opens the course's import page in a new tab. It keeps the
   XML in `chrome.storage.session` (memory only, out of reach of content scripts),
   keyed by that tab's id, and hands it over once.
4. The content script on the import page checks that the site runs Moodle 4.5 and
   that the form is the one it expects. It uploads the file into the form's draft
   area through the same endpoint the file picker uses, with the page's `sesskey`.
   It hands the file to Moodle's own file picker callback, so the form knows the
   field is filled, and selects the Moodle XML format.
5. **It submits the form only if every step above succeeded.** It uses
   `requestSubmit` on the Import button, so Moodle's own validation runs. Moodle
   then shows its result page with the imported questions, which is the
   teacher's receipt. If the page is still there a few seconds later, if
   Moodle's callback was not found, or if the release could not be read (no
   `/UPGRADING.md`, or nothing usable in it), the extension asks the teacher to
   click Import instead. An unknown release never submits by itself.

Everything that depends on Moodle's HTML lives in one file,
`extension/src/moodle.js`. If the release is not 4.5, or the form is not as
expected, the extension stops and offers the XML as a download instead.

The site's domain is not in the repository, so the manifest is generated at build
time (`make extension SITE=https://…`). The permissions are the minimum the flow
needs: `storage`, `scripting`, and a host permission for the import page only.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Moodle web services from our server | No standard function imports questions. It needs a plugin, web services and a token from the Aprender 3 administrators. This stays the right answer if they agree; it is not ours to decide |
| LTI 1.3 | Solves single sign-on and grades, not putting questions into the question bank |
| Our server logs into the Aprender 3 as the teacher | It would store the teacher's university password. Unacceptable (`AGENTS.md` §1, `.agents/rules/security.md`) |
| The teacher always clicks Import (this ADR's first draft) | Safer against an import into the wrong place, but it was one more step on a page the teacher has no reason to inspect. After the first manual test on the Aprender 3, the team asked for the click to be automatic. The checks before the submit, and Moodle's result page after it, keep a failure from being silent |
| Driving the file picker's dialog by simulating clicks | Many more steps that depend on Moodle's HTML than one upload request, for the same result |
| The extension calls our API itself | It would need our session cookie and the `X-Requested-With` header that `require_web_client` checks, from an extension origin. Passing the XML the page already downloaded keeps the API unchanged |

## Consequences

**Good**

- No request to the university and no change to our API.
- The teacher's Aprender 3 session never leaves their browser. Our server sees
  nothing it did not see before.
- The download stays: the extension is an optional shortcut, and every failure
  falls back to the same XML.

**Bad, or costly**

- **It depends on Moodle 4.5's HTML and internal endpoints, which are not an API.**
  An upgrade of the Aprender 3, certainly to 5.x and possibly within 4.5, can break
  it. The version and form checks turn that into a clear message, not a wrong
  import, but someone has to fix `moodle.js`.
- **The import happens without the teacher reviewing the form.** The questions go
  to the course's default category. A wrong course number imports into the wrong
  course, as long as the teacher can import there. Undoing it is deleting the
  questions in Moodle by hand.
- The upload and the file picker callback were tried on a real Aprender 3 course
  (2026-12-04). The automatic submit was not tried yet when this was written.
- Distribution is unsolved. For now it is "Load unpacked" in developer mode, which
  is not something to ask of a teacher. The Chrome Web Store means a developer
  account, a one-time fee and a review. Firefox is a second build.
- A new component to maintain, outside `backend/` and `frontend/`, tested with
  `node --test` in the gate.
- The university may see an extension that fills in its forms as suspicious. The
  Aprender 3 team should hear about it from us first.

## Revisit when

- The Aprender 3 announces an upgrade to Moodle 5.x.
- The Aprender 3 administrators agree to install a question-import web service.
  The server-side integration then replaces this.
- The extension is to be offered to teachers outside the team, which forces the
  distribution decision.
