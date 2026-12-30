---
hide:
  - navigation
  - toc
---

<div class="ce-hero" markdown>

<span class="ce-hero__eyebrow">EPIC-017 · estado em 30/12</span>

# Milani

<p class="ce-hero__sub">
Gera exercícios de programação em C (enunciado, solução de referência e casos de teste), deixa o professor revisar e aprovar, e exporta como XML para o Moodle CodeRunner. As saídas esperadas vêm da execução real da solução, nunca de um modelo.
</p>

[Primeiro dia](onboarding/index.md){ .md-button .md-button--primary }
[Arquitetura](architecture/index.md){ .md-button }
[Roadmap até 30/11](product/roadmap.md){ .md-button }

</div>

## O que é

O Milani é uma aplicação web: uma API FastAPI, com Postgres em produção, e uma interface React servida por ela. O professor entra com conta, descreve as restrições pedagógicas do exercício (estruturas obrigatórias e proibidas, eixo, dificuldade) e o serviço:

1. pede a um modelo de linguagem o enunciado, a solução em C e as entradas de teste;
2. confere com `tree-sitter-c` se a solução respeita as estruturas pedidas, e gera de novo quando não respeita;
3. compila a solução e a executa com cada entrada: o `stdout` real vira a saída esperada;
4. mostra tudo para revisão; só uma questão aprovada vira o XML que o Moodle CodeRunner importa.

O professor também publica questões aprovadas em turmas, onde alunos enviam código e recebem nota pelos casos de teste ([Turmas e correção](architecture/classroom.md)). O recorte de 30/11 está no [Plano de entrega](product/plano-30-11.md), e o que dele falta, no [Roadmap](product/roadmap.md#onde-estamos).

!!! quote "A regra que explica o código"
    **O que pode ser verificado por execução nunca é previsto por um modelo.** Detalhe em [Primeiro dia](onboarding/index.md#a-regra-que-explica-o-codigo).

## Estado atual

<span class="ce-badge ce-status--done">Implementado</span> existe no código (entra pelo `develop` antes de chegar a `main`) ·
<span class="ce-badge ce-status--wip">Em desenvolvimento</span> tem issue aberta na sprint atual ·
<span class="ce-badge ce-status--planned">Planejado</span> está no plano, ainda sem código

| Área | Estado | Onde |
| --- | --- | --- |
| Pipeline de geração e exportação Moodle XML | <span class="ce-badge ce-status--done">Implementado</span> | [Pipeline](architecture/pipeline.md) |
| Saídas esperadas por execução real, com limite de tempo e de saída | <span class="ce-badge ce-status--done">Implementado</span> | [Pipeline § 4](architecture/pipeline.md#4-casos-de-teste) |
| Verificação de escopo com `tree-sitter-c` e regeração | <span class="ce-badge ce-status--done">Implementado</span> | [Roadmap](product/roadmap.md#verificacao-de-escopo) |
| Interface do professor: gerar, revisar, editar, aprovar, biblioteca | <span class="ce-badge ce-status--done">Implementado</span> | [Guia do professor](guides/teacher-guide.md) |
| Postgres, banco de questões e geração como job retomável | <span class="ce-badge ce-status--done">Implementado</span> | [Roadmap](product/roadmap.md#estado-da-geracao) |
| Turmas, listas, envios de aluno e nota | <span class="ce-badge ce-status--done">Implementado</span> | [Turmas e correção](architecture/classroom.md) |
| Gate único (`make check`), CI e harness para agentes | <span class="ce-badge ce-status--done">Implementado</span> | [Harness](reference/harness.md) |
| Imagem Docker com a API, a interface e `gcc` | <span class="ce-badge ce-status--done">Implementado</span> | [Rodar com Docker](guides/docker.md) |
| Acervo de referência catalogado (160 questões) | <span class="ce-badge ce-status--done">Implementado</span> | [Roadmap](product/roadmap.md#acervo-de-referencia) |
| Acervo usado no prompt de geração | <span class="ce-badge ce-status--planned">Planejado</span> | [Roadmap](product/roadmap.md#acervo-de-referencia) |
| Acesso por convite | <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: o convite só é conferido no formato, e as rotas RPC respondem sem sessão | [Roadmap](product/roadmap.md#acesso-e-custo) |
| Cota e teto de custo | <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: cota diária por professor, desligada por padrão | [Roadmap](product/roadmap.md#acesso-e-custo) |
| Deploy contínuo na VPS da Hostinger | <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: arquivos prontos, sem URL de produção | [Deploy](guides/deploy.md) |
| Sandbox Judge0 | <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: runner pronto e exigido para código de aluno; sandbox não instalado | [Sandbox](guides/sandbox.md) |

!!! danger "Revise antes de usar com alunos"
    A solução gerada é verificada contra as restrições pedidas, mas uma violação é só mostrada na revisão: uma questão "sem repetição" ainda pode sair com um `for` se ninguém olhar `constraints`. Só uma questão aprovada por um professor é exportada: a aprovação é a revisão, e é ela que impede isso de chegar à turma.

## Onde encontrar cada resposta

<div class="grid cards" markdown>

-   :material-compass-outline: **Como eu rodo?**

    ---

    Pré-requisitos, clone, configuração, primeira questão gerada.

    [:octicons-arrow-right-24: Primeiro dia](onboarding/index.md)

-   :material-source-pull: **Como eu contribuo?**

    ---

    Da issue ao PR, com o harness, o gate e o agente de código.

    [:octicons-arrow-right-24: Da issue ao PR](guides/first-task.md)

-   :material-sitemap-outline: **Como funciona a arquitetura?**

    ---

    Componentes, fluxo de dados, onde fica o estado, o que não existe.

    [:octicons-arrow-right-24: Arquitetura](architecture/index.md)

-   :material-robot-outline: **Como funciona o harness?**

    ---

    `AGENTS.md`, `.agents/`, arquivo de tarefa, gate, CODEOWNERS.

    [:octicons-arrow-right-24: Harness](reference/harness.md)

-   :material-map-outline: **O que ainda vamos desenvolver?**

    ---

    Cada mudança como Hoje → Planejado → Esperado, sprint a sprint.

    [:octicons-arrow-right-24: Roadmap até 30/11](product/roadmap.md)

-   :material-api: **Qual é o contrato da API?**

    ---

    Endpoints, corpos, respostas e códigos de erro.

    [:octicons-arrow-right-24: Referência da API](reference/api.md)

</div>
