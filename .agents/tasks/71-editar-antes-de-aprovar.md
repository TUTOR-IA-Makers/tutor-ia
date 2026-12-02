# 71 — [S4][G3-3] Editar antes de aprovar, revalidando

- **Branch** `feat/71-editar-antes-de-aprovar`
- **Issue** #71
- **Started** 2026-12-01
- **Driver** Hugo Rosa

## Goal

O professor edita a solução e os casos de teste de uma questão GERADA e as saídas esperadas são sempre refeitas executando a solução (regra 4). O enunciado já salvava direto.

## Out of scope

Front-end (a tela de revisão ainda não chama as rotas). Adicionar casos novos. Editar APROVADA.

## Plan

- [x] generation/edit.py e rotas PATCH solution, PATCH/DELETE test-cases
- [x] Testes (test_question_editing.py)
- [x] docs/reference/api.md e frontend-integracao.md

## Decisions taken along the way

- Solução que viola o escopo é recusada (422), não regerada: a solução é do professor.
- A branch parte de feat/66, não de main: main não tem o trabalho de #65/#66 de que esta tarefa depende.

## Verification

`make check` passou.
