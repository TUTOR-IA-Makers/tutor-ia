# Architecture Decision Records

<p class="lead">Decisões que são caras de reverter, registadas uma a uma, em inglês. Uma ADR aceite nunca é editada: é substituída por outra que a supersede.</p>

!!! info "Porquê em inglês"
    O site é em português porque descreve o produto para quem o vai usar. As ADRs
    são em inglês porque são o registo técnico da equipa, alinhado com o código,
    os comentários e os logs. Ver `.agents/rules/docs.md`.

## Índice

| # | Decisão | Estado |
| --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-modular-monolith-src-layout.md) | Modular monolith in a `src/` layout | Accepted |
| [0003](0003-one-workspace-per-run.md) | One workspace per generation run | Accepted |
| [0004](0004-execution-behind-a-runner-protocol.md) | Code execution behind a runner protocol | Accepted |
| [0005](0005-single-instruction-file-for-agents.md) | One instruction file for every agent | Accepted |
| [0006](0006-issues-plus-task-file-per-branch.md) | GitHub issues plus one task file per branch | Accepted |
| [0007](0007-configuration-from-the-environment.md) | Configuration from the environment | Accepted |
| [0008](0008-one-gate-for-people-agents-and-ci.md) | One gate for people, agents and CI | Accepted |
| [0009](0009-container-image-with-gcc.md) | One container image with the API and gcc | Proposed |
| [0010](0010-continuous-deployment-after-the-gate.md) | Deploy `main` to Cloud Run after the gate, with keyless credentials | Superseded by 0011 |
| [0011](0011-host-on-a-hostinger-vps.md) | Host the 30/11 delivery on a Hostinger VPS instead of Cloud Run | Accepted |
| [0012](0012-artifact-store-in-postgres.md) | Run artefacts live in Postgres behind an `ArtifactStore` protocol | Proposed |
| [0013](0013-resource-api-and-cookie-session.md) | Serve the web client from a resource API under /api/v1 with a cookie session | Proposed |
| [0014](0014-structured-question-snapshot.md) | Store a structured snapshot of completed generations | Proposed |
| [0015](0015-question-lifecycle-on-runs.md) | Keep the question lifecycle in one transition table and one column on runs | Proposed |
| [0016](0016-approval-record-on-runs.md) | Record the approval on runs, written with the state, and make approving idempotent | Proposed |
| [0017](0017-resumable-generation-job.md) | Keep the generation job's state on runs, interrupt it on startup, and resume from the last recorded step | Proposed |
| [0018](0018-library-filters-in-python.md) | List the library with one store call and filter it in Python | Proposed |
| [0019](0019-pure-exporter-no-shared-file.md) | Export renders XML in memory and returns it; no shared questionnaire file | Proposed |
| [0020](0020-named-structure-constraints.md) | Constraints are three named lists of structures; the five booleans become a translation | Proposed |
| [0021](0021-accounts-sessions-and-question-ownership.md) | Teacher accounts with scrypt, opaque cookie sessions and per-teacher questions | Proposed |
| [0022](0022-scope-check-with-tree-sitter-c.md) | The solution's scope is checked on its tree-sitter-c syntax tree, in a step of its own | Proposed |
| [0023](0023-regenerate-on-scope-violation.md) | A solution that violates the scope is regenerated, then fails verification | Proposed |
| [0024](0024-only-approved-questions-become-xml.md) | Only an approved question becomes XML; step 5 completes the run and renders nothing | Proposed |
| [0025](0025-structure-rules-stated-as-lists.md) | Prompts state the three structure lists; a structure nobody named is free | Proposed |
| [0026](0026-browser-extension-attaches-xml-to-aprender.md) | A browser extension imports the exported XML into an Aprender 3 course, and stops at the first check that fails | Proposed |
| [0027](0027-student-accounts-classes-and-deterministic-grading.md) | Student accounts, classes, and a deterministic grade run in a sandbox | Proposed |
| [0028](0028-lists-and-uploaded-materials.md) | A class is organised in sections of materials and question lists, with uploads kept in the store | Proposed |
| [0029](0029-student-home-resume-and-practice.md) | The student's home resumes the next question, and achievements come from practice kept in the store | Proposed |
| [0030](0030-teacher-reruns-use-the-configured-runner-with-an-hourly-limit.md) | A teacher's re-runs use the configured runner, with an hourly limit per teacher | Proposed |

Para escrever uma nova, ver [`.agents/workflows/add-adr.md`](https://github.com/HugoRosa29/coderunner_v2/blob/main/.agents/workflows/add-adr.md) e o [modelo](0000-template.md).

!!! note "Relação com as ADRs do SAD"
    O SAD v0.1 traz as suas próprias ADRs (ADR-001 a ADR-005), que decidem a
    arquitetura da **plataforma**. As desta secção decidem a arquitetura deste
    **repositório**. Onde se cruzam — sandbox, parser, separação entre nota e IA —
    a ADR local cita a do SAD em vez de a repetir.
