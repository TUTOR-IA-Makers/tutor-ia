# ADR-0029 — The student's home resumes the next question, and achievements come from practice kept in the store

- **Status** Proposed
- **Date** 2026-12-09
- **Deciders** the team (draft written by an agent; a person accepts)

## Context

After ADR-0028 a student reached a question in four steps: classes, class,
list, question. A student coming back to study wants the next question; one
coming for the first time wants to find their class with the code the teacher
gave. The team's redesign asked for a home with a "Continue de onde parou"
panel, class cards with progress, a short trail per class and two quiet
achievements: "Primeiro envio", and "Leitura de matrizes", earned by
predicting a public example's output before writing code.

What constrained the slice:

- **The grade does not change.** ADR-0027's rules, the best grade and the
  count of answered questions stay as they are; practice must not touch them.
- **No private case leaves the server**, nor the reference solution.
- **No browser storage for personal data**: the front end's lint bans
  `localStorage` (drafts of code live in memory for the same reason).
- **No ranking, points, coins or streaks.** The team wants feedback on
  practice, personal and discreet.

## Decision

- **The student lands on `/inicio`.** It shows the resume panel, the class
  cards and the achievements; "Minhas turmas" stays at `/turmas`.
- **Where to resume is computed, not stored.** The front end reads the
  classes it already loads and takes, in the order the screens show them, the
  first list in progress (at the question its "Continuar" opens), then the
  first list not started, then — with everything sent — the question with the
  lowest best grade. The same data gives the same answer on every reload. A
  submission with grade zero counts as answered.
- **"Primeiro envio" is derived** from the submissions the API already counts.
- **Practice is kept in the store.** `POST /activities/{id}/practice` compares
  the student's prediction with the activity's first public example, which
  the activity page already shows; a right answer is recorded once per
  student and activity (`practices` table, or a list in the JSON store). The
  activity and its summaries say `practiced` to the student and `null` to the
  teacher, and summaries carry the `required` structures so the home knows
  which activities offer the matrix practice.
- **Only matrix questions offer practice for now**: those whose rules require
  a matrix (`matriz`). The achievement is named for it.

## Alternatives considered

| Alternative | Why not |
| --- | --- |
| Remember practice in `localStorage` | Personal data in the browser, banned by the front end's lint; lost on another device |
| Check the answer only in the browser | The example is public, so it would be as safe; but the achievement would then live only in the browser |
| Store "last opened" to resume by recency | A new write on every page view for a small gain; the order of the lists is a reliable fallback. Worth revisiting with real use |
| Practice on a private case | It would leak what the grade is computed from |
| XP, ranking or streaks | Not asked for, and they reward volume over understanding |

## Consequences

**Good**

- One click from signing in to the next question.
- Achievements survive a reload and another device, and say what the student
  did or the next small step.
- The grade path is untouched: practice has its own table and route.

**Bad, or costly**

- Resuming follows the order of the lists, not the last list opened.
- The home reads every class's detail; fine for a student's few classes.
- Only one kind of practice exists; another needs its own compatibility rule
  and wording.

## Revisit when

- Students ask to resume where they last were rather than in list order.
- Practice is wanted for other structures (strings, vectors).
- The number of classes per student makes reading every detail slow.
