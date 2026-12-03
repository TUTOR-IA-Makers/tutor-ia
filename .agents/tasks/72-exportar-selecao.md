# 72 — [S4][G1-6] Exportar uma seleção aprovada

- **Branch** `feat/72-exportar-selecao`
- **Issue** #72
- **Started** 2026-12-02
- **Driver** Martin Melo

## Goal

O professor escolhe várias questões aprovadas e baixa um único XML. A rota
`POST /api/v1/exports/moodle` já faz isso; o que falta é a recusa dizer **quais**
questões não estão aprovadas, todas de uma vez, em vez de só a primeira.

## Out of scope

O front-end (já trata a recusa recarregando a biblioteca). Mudar o XML ou os
templates. A importação manual num Moodle real, que é verificação humana.

## Constraints

- Status `409`, não `422` como a issue diz: toda recusa por estado na API é 409
  (`InvalidTransitionError`), e o front depende disso para recarregar a lista.
  Decidido com o time em 2026-12-02.
- `run_id` da resposta continua sendo a primeira questão recusada.

## Plan

- [x] Rota junta todas as não aprovadas antes de recusar
- [x] Testes: várias recusadas são citadas; a aprovada não é
- [x] `docs/reference/api.md` atualizado

## Decisions taken along the way

- Branch parte de `develop`, não de `main`: `main` está 41 commits atrás e não
  tem a rota de export de recursos.

## Verification

`make check` passou. O teste novo falha sem a mudança na rota.

Pendente (humano): importar num Moodle real um XML com 2+ questões e registrar o resultado na issue #72.
