# ADR-0028 — A class is organised in sections of materials and question lists, with uploads kept in the store

- **Status** Proposed
- **Date** 2026-12-08
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

ADR-0027 gave a class a flat list of activities, one per published question.
Teachers do not run a course that way. A course is a sequence of topics; each
topic has its slides or reading, then the exercises on it, and the student
answers those exercises one at a time, the way Moodle shows a quiz. The team
asked for that shape: a class holds sections; a section holds materials such
as slides and lists of questions; a list holds only questions.

What constrained the slice:

- **Materials come as links, texts or files.** Slides already live in Google
  Slides or on Drive for some teachers; others have a PDF or a `.pptx`.
- **No new dependency** without review (AGENTS.md §7). FastAPI reads multipart
  forms only through `python-multipart`, which is not installed.
- **One VPS, Postgres as the store in production** (ADR-0012). There is no
  object storage, and the API container's disk is not backed up.
- **Uploaded files are served from the API's own origin**, beside the session
  cookie. A file that a browser renders as a page could run script there.
- **Grades do not change.** ADR-0027's snapshot and grade rules stay as they are.

## Decision

- **A section belongs to a class and has a position.** It is a week or a
  topic (`POST /classes/{id}/sections`). Materials and lists are created in a
  section, and share one position sequence there, so they interleave in the
  order the teacher added them.
- **A list (`Unit`) belongs to a section and holds only questions.** Questions
  are published into a list (`POST /units/{id}/activities`), with their own
  order inside it. A list never holds a material: what the student reads
  belongs to the section around the list, not to the exercises.
  An activity published before lists existed keeps a null `unit_id` and is
  shown apart as "Outras atividades".
- **A material is a link, a text or a file.** Links must be `http` or `https`.
  Materials are never graded.
- **Files are uploaded as the raw request body**, with the name and title in
  the query string. No multipart parser is needed, and the route counts bytes
  while reading, so an upload over `CODEEXPERT_MATERIAL_MAX_BYTES` (20 MiB by
  default) is cut off with a 413 instead of being buffered whole.
- **The server decides the type.** An allow-list maps the extension (pdf, pptx,
  ppt, odp, docx, png, jpg, jpeg, txt, c, h) to the content type the file is
  served with, and the first bytes must match it (`%PDF-`, the ZIP or OLE
  header, the PNG or JPEG signature; text must be UTF-8). The browser's
  `Content-Type` is ignored. Nothing that renders as a page (HTML, SVG) is
  accepted.
- **Files are served with `nosniff`**, inline for PDF, images and text and as
  attachments otherwise. Everything but PDF also gets
  `Content-Security-Policy: sandbox`; browsers' PDF viewers do not run in a
  sandboxed document, and the PDF signature check is what stands in for it.
- **The bytes live in the store**: a `material_files` table (`bytea`) in
  Postgres, apart from the `materials` row so listing never reads them, and a
  `materials/` directory beside `classroom.json` for the local store. Deleting
  a material deletes its file.
- **Only the class's teacher and its students** download a file; anyone else
  gets a 404.
- **The student answers a list one question at a time**: a page per question
  with the list's questions as numbered boxes coloured by the best grade, and
  previous/next. The grade rules are ADR-0027's.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Multipart upload with `python-multipart` | A new dependency for one route; the raw body does the same job. Worth revisiting if a form ever needs several files at once |
| Files on the API container's disk in production | Not backed up, and lost when the container is replaced. The local store does this only on a laptop |
| Object storage (S3, MinIO) | Another service to run and secure on one VPS, for files of a few MiB per class. The store protocol keeps the door open |
| Links only, no upload | The team asked for both; many teachers have a PDF, not a link |
| Trust the browser's `Content-Type` | Any client can send any type; a page uploaded as `application/pdf` would be served as one |
| A separate origin for user files | The right answer at scale; more DNS, TLS and cookie configuration than this slice needs while the allow-list holds |
| Lists as a tag on activities | The order of the questions is the point; a tag has none |
| Materials inside a list, between its questions | Tried first. The list page then mixed reading and answering, and a material could not sit beside two lists of the same week |
| One level: a class holds materials and lists directly | No grouping by week or topic, which is how teachers lay out a course |

## Consequences

**Good**

- A class reads like a course: sections in order, each with its material and
  its lists, and a student always sees how far they are in each list.
- No new dependency and no new service.
- Backups of Postgres already cover the materials.

**Bad, or costly**

- The database grows with every upload; 20 MiB per file is the only cap. A
  per-class quota is not built.
- Serving a file reads it whole into memory. Fine at 20 MiB; not for video,
  which should stay a link.
- Items cannot be reordered, edited or moved between sections yet, and a
  section or a list cannot be deleted from the interface. Only a material can
  be deleted.
- The allow-list is a judgement call; a teacher with a `.key` or `.zip` must
  convert it or use a link.

## Revisit when

- The database's size is dominated by `material_files`.
- Teachers ask for video uploads, or for files larger than the limit.
- Reordering, editing or hiding items is needed.
- User files move to their own origin or to object storage.
