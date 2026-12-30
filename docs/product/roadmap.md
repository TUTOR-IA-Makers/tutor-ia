# Evolução até 30/11

<p class="lead">O que muda na arquitetura e no produto até 30/11, área por área, no formato Hoje → Mudança planejada → Estado esperado. Resume o Plano de entrega; os critérios de aceite de cada história estão lá.</p>

!!! warning "Plano, não descrição do sistema"
    Nada marcado como <span class="ce-badge ce-status--planned">Planejado</span> existe no código. <span class="ce-badge ce-status--wip">Em desenvolvimento</span> significa que há issue aberta na sprint atual, não que já funciona. O que existe hoje está em [Arquitetura](../architecture/index.md). A coluna "Em 30/09" é o ponto de partida do plano; o estado de cada história está no parágrafo abaixo de cada tabela, conferido com o código em 30/12.

## Onde estamos

**30/12.** A data de 30/11 passou. O fluxo do professor funciona de ponta a ponta pela interface: entrar, gerar, acompanhar, revisar e editar, aprovar e baixar o XML ([Guia do professor](../guides/teacher-guide.md)). Depois do plano a equipe construiu também o lado do aluno: turmas, listas, envios e nota ([Turmas e correção](../architecture/classroom.md)), que este plano não previa.

Do recorte, o que ainda falta ou está pela metade:

- **Acesso** (G8-1): o convite de professor só é conferido no formato, e as rotas RPC antigas respondem sem sessão. Ver [Acesso e custo](#acesso-e-custo).
- **Custo** (G2-4, G8-2, G0-6): tokens só na etapa do código, cota diária desligada por padrão, sem teto global.
- **Acervo no prompt** (G6-5 a G6-7): as 160 questões estão catalogadas, mas nenhum prompt as usa.
- **Deploy** (G0-9): os arquivos existem; o [guia de deploy](../guides/deploy.md) diz que ainda não rodaram numa VPS.
- **Ensaio geral** (G9-3).

As sprints como foram planejadas:

| Sprint | Datas | Meta |
| --- | --- | --- |
| **S0** Chão firme | 28/09 → 04/10 | Deploy contínuo para URL pública; stack do front, design system e taxonomia decididos |
| **S1** Persistir e mostrar | 05/10 → 18/10 | A questão gerada fica no banco; formulário no ar; ≥ 16 questões de referência |
| **S2** O fluxo completo | 19/10 → 01/11 | Gerar, revisar, aprovar, listar, ponta a ponta. Ponto de decisão em 01/11 |
| **S3** Confiança | 02/11 → 15/11 | Nenhuma questão aprovada viola as restrições pedidas; teto de custo |
| **S4** Fechar | 16/11 → 29/11 | Edição com revalidação, exportação de seleção, acesso por convite. Congelamento em 23/11 |

Distribuição por dupla, estimativas e ordem de corte em [Plano de entrega](plano-30-11.md#6-as-cinco-sprints).

## Mudanças planejadas

### Infraestrutura e deploy {#infraestrutura-e-deploy}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Roda com `make run` ou na imagem Docker com `gcc` (**G0-1**, [guia](../guides/docker.md)). Sem deploy: o workflow, o Compose e os scripts do **G0-9** existem, mas ainda não rodaram numa VPS | **G0-9** VPS da Hostinger com Docker Compose (API, Postgres, proxy com TLS); imagem no GitHub Container Registry e deploy por SSH a cada merge em `main` ([ADR-0011](../adr/0011-host-on-a-hostinger-vps.md)) | Uma imagem, a mesma local e em produção. URL pública no `README.md`, respondendo `GET /health` com a versão de `main` |
| Chave no `.env` local | **G0-3** chave só na VPS, como arquivo montado em `/run/secrets` (S1) | Nenhuma chave no repositório, no GitHub, nos logs ou em `docker inspect` |
| Logs em `stdout`, sem `run_id` | **G0-5** logs estruturados com `run_id`, etapa e duração (P1, sem sprint) | Uma geração inteira rastreável nos logs da VPS |

G0-1 e G0-3 <span class="ce-badge ce-status--done">Implementados</span>: a imagem única, e a chave lida de `/run/secrets`. G0-2 foi fechada sem URL de produção, e o que faltou passou para o G0-9, <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: o workflow, o Compose e os scripts existem, e o [guia de deploy](../guides/deploy.md) diz que ainda não rodaram numa VPS. G0-5 (logs estruturados) <span class="ce-badge ce-status--planned">Planejado</span>. Ambiente de staging (G0-7) fica fora do recorte.

### Estado da geração e banco de questões {#estado-da-geracao}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Estado em `var/runs/<run_id>/`. Numa VPS só, com `var/` num volume, isso funciona em produção; mas arquivos não dão consulta (G1-5) nem transação (G0-8, G3) | **G0-4** protocolo `ArtifactStore`: `LocalFilesystemStore` em dev/testes, `PostgresStore` em produção, com ADR (S1) | Estado no Postgres a cada etapa. Disco só como rascunho de uma etapa (`/tmp/<run_id>` para o `.c` e o binário) |
| Nenhum banco | **G1-1** Postgres no Compose da VPS, com backup diário fora dela e migrações Alembic aplicadas no deploy · **G1-2** tabelas de questão, caso de teste e execução (S1) | O que hoje está em `meta.json` (modelo, versão de prompt) vira coluna; tokens e custo ficam vazios até o G2-4 |
| Pedido HTTP síncrono, aberto por dezenas de segundos | **G0-8** `POST /questions` responde `202` com id; as etapas rodam numa `BackgroundTask`; `GET /questions/{id}` mostra progresso (S2) | Job interrompido fica `INTERROMPIDO`, com as etapas pagas preservadas. Não é fila distribuída |
| XML acumulado em um arquivo, lido e reescrito a cada exportação | **G1-8** exportador puro: recebe questões, devolve XML (S2) <span class="ce-badge ce-status--done">Implementado</span> como [`export_questions`](../architecture/pipeline.md#5-exportacao-moodle-xml) · **G1-6** `POST /export` com ids selecionados (S4) | Exportação sem arquivo compartilhado; só questões aprovadas |
| Sem listagem | **G1-5** `GET /questions` com filtros por eixo, nível, estado e texto, paginado (S2) <span class="ce-badge ce-status--done">Implementado</span> como [`GET /api/v1/questions`](../reference/api.md#get-api-v1-questions) | Biblioteca do professor |
| Os 3 primeiros casos são exemplo, por ordem | **G1-4** categoria (típico, limite, borda, inválido) e visibilidade (público, privado) (S4, P1) <span class="ce-badge ce-status--done">Implementado</span> como os [rótulos dos casos](../reference/api.md#rotulos-dos-casos); a categoria vem da etapa 3 (G2-5) | Casos privados ocultos no XML; ≥ 1 público e 1 privado para aprovar |

G0-4, G1-2, G1-4, G1-5, G1-6 e G1-8 <span class="ce-badge ce-status--done">Implementados</span>: o estado fica no Postgres em produção (`ArtifactStore`, [ADR-0012](../adr/0012-artifact-store-in-postgres.md)), e a exportação de uma seleção é [`POST /api/v1/exports/moodle`](../reference/api.md#post-api-v1-export). G1-1 pela metade: Postgres no Compose, com o esquema de `schema.sql` aplicado na partida, mas sem Alembic e sem backup fora da VPS. As colunas de tokens e custo existem e ficam vazias. O G0-8 está <span class="ce-badge ce-status--done">Implementado</span> (#38, #42): `POST /api/v1/questions` → `202`, estado do job no banco, `INTERROMPIDO` após um reinício e retomada sem repetir chamadas ao modelo. Ver [API](../reference/api.md#api-v1) e [ADR-0017](../adr/0017-resumable-generation-job.md).

### Verificação de escopo {#verificacao-de-escopo}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Cinco booleanos (`can_has_if`…). O prompt pede ao modelo que respeite; **nada verifica** | **G2-1** listas nomeadas `permitidas`, `proibidas`, `obrigatorias`, com vocabulário compartilhado com a taxonomia (S3) <span class="ce-badge ce-status--done">Implementado</span> como `required`/`allowed`/`forbidden` ([ADR-0020](../adr/0020-named-structure-constraints.md)) | Restrições expressivas e verificáveis por AST; os booleanos continuam aceitos ou a quebra é documentada |
| — | **G2-2** etapa nova entre `gen_code` e `gen_inputs`: `tree-sitter-c` detecta as estruturas usadas em `solution.c` (S3) <span class="ce-badge ce-status--done">Implementado</span> como a [etapa 2b](../architecture/pipeline.md#2b-verificacao-de-escopo) ([ADR-0022](../adr/0022-scope-check-with-tree-sitter-c.md)) | Veredito (detectado × pedido) persistido e exposto. Zero falsos positivos com `for` em comentário, string ou identificador |
| — | **G2-3** violação dispara nova geração, até N vezes (padrão 2) (S3) | Esgotadas as tentativas: estado `FALHOU_VERIFICACAO`, nunca `GERADA` |
| Entradas são strings; a categoria pedida no prompt é descartada | **G2-5** `gen_inputs` devolve `{entrada, categoria}` (S2, P1) | Categoria alimenta o G1-4 |
| Sem tokens nem custo | **G2-4** `usage` por etapa, custo em reais, `GET /metrics` (P1, sem sprint) | Custo médio por questão gerada e por aprovada |

G2-1, G2-2, G2-3 e G2-5 <span class="ce-badge ce-status--done">Implementados</span>: uma solução que viola as restrições é gerada de novo até `CODEEXPERT_SCOPE_MAX_REGENERATIONS` vezes (padrão 2, [ADR-0023](../adr/0023-regenerate-on-scope-violation.md)), e as entradas chegam com a categoria. G2-4 pela metade: o `usage` do modelo é gravado só na etapa do código; não há custo em reais nem `GET /metrics`.

### Revisão e aprovação humana {#revisao-e-aprovacao}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| `meta.json` tem `reviewed: false`; nada o altera; o XML sai com `Nao revisado` | **G3-1** estados `GERANDO`, `GERADA`, `FALHOU_VERIFICACAO`, `APROVADA`, `REJEITADA`; transição inválida é `409` (S2) · **G3-2** `POST /questions/{id}/approve` grava quem e quando (S2) | Todo XML exportado tem um humano responsável |
| Editar exige mexer nos arquivos em `var/runs/` | **G3-3** editar enunciado, solução ou casos; editar a solução reexecuta compilação, verificação e saídas esperadas (S4) | Saída esperada nunca é digitada nem herdada — sempre recalculada |
| Qualquer execução pode ser exportada | **G3-4** o exportador recusa o que não está `APROVADA` (S4) <span class="ce-badge ce-status--done">Implementado</span> em [`export_questions`](../architecture/pipeline.md#5-exportacao-moodle-xml) ([ADR-0024](../adr/0024-only-approved-questions-become-xml.md)) | Impossível levar para a turma algo que ninguém revisou |

G3-1 a G3-4 <span class="ce-badge ce-status--done">Implementados</span> ([Ciclo de vida da questão](../architecture/question-lifecycle.md)). Na interface, a edição e a aprovação ficam na tela de revisão ([Guia do professor](../guides/teacher-guide.md#4-revisar)). Aprovador ≠ solicitante e trilha de auditoria ficam fora (exigem papéis).

### Interface do professor {#interface-do-professor}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Só o Swagger UI em `/docs` | **G4-1** stack decidida em ADR; build do front no `Dockerfile`, servido pelo FastAPI como estático (S0) | Front e API num deploy só, sem CORS nem segundo domínio |
| Sem identidade visual de produto | **G5-1** nome, logo, paleta e tipografia; tokens num arquivo consumido pelo front (S0) · **G5-2** landing pública (S1) | — |
| Pedido montado em JSON no `curl` | **G4-2** formulário · **G4-3** progresso da geração · **G4-4** estados de erro (S1) · **G4-5** tela de revisão · **G4-6** biblioteca · **G4-9** entrada por convite (S2) · **G4-7** edição inline · **G4-8** download com instruções (S3) · **G4-10** polimento e mobile (S4) | Um professor gera, revisa, aprova e baixa o XML sem terminal |

G4-1 a G4-9, G5-1 e G5-2 <span class="ce-badge ce-status--done">Implementados</span> em `frontend/` (React e Vite, servido pelo FastAPI); a escolha da stack não virou ADR. G4-10 <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: as telas são testadas a 320 px sem rolagem horizontal e com axe; falta a revisão dos textos por alguém que não os escreveu.

### Acervo de referência {#acervo-de-referencia}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Geração a partir do nada: o prompt não inclui nenhuma questão de exemplo | **G6-1** taxonomia fechada: eixos E1–E4, níveis, vocabulário de estruturas (S0) · **G6-2/G6-4** catalogar ≥ 8 questões por eixo × nível, com situação de direitos (S0–S2) · **G6-3** `make import-acervo` (S1) | ≥ 32 questões de referência no banco, como `APROVADA` |
| — | **G6-5** o prompt de enunciado recebe exemplos reais da mesma combinação (S2) · **G6-6** geração ancorada só com ≥ 8 referências; a interface mostra quantas faltam (S3, P1) · **G6-7** avaliação cega com um professor (S3, P1) | Geração ancorada no estilo da instituição, com um número para a hipótese H7 |

G6-1 a G6-4 <span class="ce-badge ce-status--done">Implementados</span>: a [taxonomia](taxonomy.md), 160 questões catalogadas em `data/catalog/` (8 por eixo × nível) e `make import-acervo`. As importadas não aparecem na biblioteca, porque não têm o pedido de geração (`draft.json`). G6-5 a G6-7 <span class="ce-badge ce-status--planned">Planejados</span>: nenhum prompt usa o acervo, então a geração continua sem exemplos. G6-5 é a mudança de prompt mais importante do projeto e exige o lote de regressão do G7.

### Harness de avaliação da IA {#harness-de-avaliacao-da-ia}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| "O prompt melhorou" é impressão. `PROMPT_VERSIONS` identifica o prompt, mas não há medida | **G7-1** golden set de 20 pedidos e `make lote`, retomável (S1) · **G7-2** relatório por lote: taxa de compilação, conformidade de escopo, custo, tempo, regeração (S1) · **G7-3** rubrica humana (S3, P1) | Mudança de prompt aceita ou recusada por número; relatório obrigatório no PR que muda prompt |

G7-1 e G7-2 <span class="ce-badge ce-status--done">Implementados</span>: `make lote` roda os 20 pedidos e retoma do ponto em que parou, e `make lote-compare` compara dois relatórios. Nenhum PR de prompt anexou um relatório ainda. G7-3 <span class="ce-badge ce-status--planned">Planejado</span>. Não confundir com o harness de desenvolvimento (`AGENTS.md`, `.agents/`), que já existe. Ver [Harness](../reference/harness.md).

### Acesso e custo {#acesso-e-custo}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| Todos os endpoints públicos, sem autenticação | **G8-1** acesso por código de convite, um banco de questões por convite; sem sessão é `401` (S4) | Geração só com sessão; `/health` e a landing continuam abertos |
| Sem limite de uso | **G8-2** cota diária e mensal por convite, `429` ao atingir (S3) · **G0-6** alerta de orçamento em 50% e 80% e limite diário global (S3) | A chave de API não fica exposta à internet |
| — | **G8-4** página de LGPD mínima (S4, P1) | O professor sabe o que é guardado |

Pela metade, e é a área mais urgente:

- **G8-1** <span class="ce-badge ce-status--wip">Em desenvolvimento</span>. Existem contas de professor e de aluno, sessão por cookie e `401` nas rotas `/api/v1`. Mas o convite de professor só é conferido no formato: qualquer código no padrão cria uma conta. E as rotas RPC antigas (`/create_question`, `/gen_*`, `/questions/{run_id}/approve`, `/export_moodle_xml_question`) respondem sem sessão; a de aprovação aceita o nome do aprovador no corpo.
- **G8-2** <span class="ce-badge ce-status--wip">Em desenvolvimento</span>. Há cota diária por professor, desligada por padrão (`CODEEXPERT_DAILY_GENERATION_LIMIT=0`); não há cota mensal nem consumo visível na interface.
- **G0-6** <span class="ce-badge ce-status--planned">Planejado</span>.
- **G8-4** <span class="ce-badge ce-status--done">Implementado</span>: a página de privacidade, em `/privacidade`.

G8-1, G8-2 e G0-6 estão na lista do que não se corta.

### Execução de código {#execucao-de-codigo}

| Em 30/09 | Mudança planejada | Estado esperado |
| --- | --- | --- |
| `LocalGccRunner` no processo da API: limite de tempo e de saída, `SIGKILL` no grupo de processos. Sem limite de memória, processos, rede ou disco | **G8-3** revisão de segurança antes de expor: limites conferidos no container, `mem_limit` e `pids_limit` no container da API, concorrência 4–8, CPU ≥ 2, sistema de arquivos read-only fora de `/tmp` (S4) | **Igual a hoje**, rodando na VPS, com o risco aceito e documentado. Os limites do container protegem a máquina, não a API |

Mudou depois do plano. O `Judge0Runner` existe, e o código de aluno só roda com ele ([ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md)); sem sandbox, os envios respondem `503`. O código gerado continua no runner configurado, que hoje é o `gcc` local. G8-3 pela metade: `mem_limit` e `pids_limit` no container da API; sem sistema de arquivos read-only, limite de CPU ou de concorrência. O sandbox ainda não foi instalado ([guia](../guides/sandbox.md)).

### Documentação {#documentacao}

**G9-1** documentação alinhada com a realidade (S4) · **G9-2** guia do professor, de uma página, testado com alguém de fora (S3) · **G9-3** ensaio geral em 25/11 a partir de um clone limpo (S4). G9-1 e G9-2 <span class="ce-badge ce-status--wip">Em desenvolvimento</span>: o [Guia do professor](../guides/teacher-guide.md) está escrito e falta o teste com alguém de fora; as seções acima foram conferidas com o código em 30/12 (#80). G9-3 <span class="ce-badge ce-status--planned">Planejado</span>.

## Arquitetura esperada em 30/11 {#arquitetura-esperada-em-3011}

Montada a partir das histórias acima. Nomes de endpoints e tabelas são os do plano e podem mudar na implementação.

```mermaid
flowchart TD
    P["Professor<br/><small>navegador</small>"] -->|HTTPS| PX

    subgraph VPS["VPS Hostinger — Docker Compose (G0-9)"]
        PX["Proxy<br/><small>Caddy, TLS</small>"] --> API
        subgraph CR["Container da API — imagem do G0-1"]
            FE["Front-end estático<br/><small>stack em ADR (G4-1)</small>"]
            API["FastAPI<br/><small>convite, cota (G8)</small>"]
            JOB["Job de geração<br/><small>BackgroundTask (G0-8)</small>"]
            SC["Verificação de escopo<br/><small>tree-sitter-c (G2-2)</small>"]
            RUN["LocalGccRunner<br/><small>/tmp, sem sandbox</small>"]
            API --> JOB --> SC
            JOB --> RUN
        end
        DB[("Postgres<br/><small>questões, casos, execuções,<br/>estado do job (G0-4, G1)</small>")]
        SM["/run/secrets<br/><small>chave do LLM, senha do banco (G0-3)</small>"]
    end

    FE -.-> API
    JOB --> DB
    API --> DB
    SM -.-> CR
    JOB -->|HTTPS| LLM["Provedor de modelos"]
    GH["GitHub Actions<br/><small>make check → build → GHCR → SSH (G0-9)</small>"] -.-> VPS
```

| Aspecto | Hoje | 30/11 |
| --- | --- | --- |
| Interface | Swagger UI | Front-end do professor, servido pela mesma imagem |
| Entrada | Pedido síncrono, aberto até o fim | `202` + acompanhamento do job |
| Estado | Arquivos em `var/runs/` | Postgres, a cada etapa |
| Verificação | Compila e executa | Compila, executa **e** verifica escopo |
| Saída | XML acumulado num arquivo | XML gerado sob demanda a partir de questões aprovadas |
| Acesso | Aberto, local | Convite, cota, teto de custo, URL pública |
| Execução do C | Local, sem sandbox | A mesma, dentro do container da API na VPS, com limite de memória e de processos no container, risco documentado |
| Hospedagem | Nenhuma | Uma VPS da Hostinger, operada pela equipe ([ADR-0011](../adr/0011-host-on-a-hostinger-vps.md)) |

O que continua igual: a direção das dependências, `LLMClient` e `CodeRunner` como protocolos, a regra de que a saída esperada vem da execução, e o gate único.

## Lacunas conhecidas {#lacunas-conhecidas}

As lacunas do protótipo em relação ao EPIC-017, e onde o plano as trata. "Silenciosa" = o sistema responde `200` com um resultado de aparência correta.

| # | Lacuna | Em 30/12 | Silenciosa | Tratada por |
| --- | --- | --- | --- | --- |
| 1 | As restrições pedidas não eram verificadas | Fechada: verificação por AST, regeração e `FALHOU_VERIFICACAO` | Não | G2-1, G2-2, G2-3 |
| 2 | Não havia aprovação humana | Fechada: só questão aprovada vira XML | Não | G3 |
| 3 | Geração sem acervo de referência | Aberta: 160 questões catalogadas, nenhuma no prompt | Não | G6-5 |
| 4 | Execução com limites, sem isolamento | Aberta para o código gerado; o código de aluno só roda no Judge0 | Não | G8-3; Judge0 ([ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md)) |
| 5 | Modelo e prompt registrados; tokens e custo não | Aberta: tokens só na etapa do código, sem custo em reais | Não | G2-4 (P1) |
| 6 | Sem cache, cota ou degradação | Aberta: cota diária por professor, desligada por padrão; sem teto global nem cache | Não | G8-2, G0-6 |
| 7 | Casos de teste sem categoria nem visibilidade | Fechada: a etapa 3 classifica, e a visibilidade decide o XML | Não | G1-4, G2-5 |
| 8 | Sem usuários nem autenticação | Aberta: há contas e sessão, mas o convite só é conferido no formato e as rotas RPC respondem sem sessão | Sim | G8-1 |

## Divergências conhecidas {#divergencias-conhecidas}

Nenhuma aberta. Encontradas na revisão de 30/09 e já corrigidas:

| Divergência | Correção |
| --- | --- |
| Scripts em `scripts/` sem permissão de execução: `make setup`, `check` e `task` falhavam, e o CI também | Scripts versionados como executáveis |
| `check.sh` rodava `mkdocs build --strict --quiet`; o `--quiet` escondia os avisos | Gate sem `--quiet`; agora falha em link quebrado ou página fora do `nav` |
| GitHub Pages desabilitado; o job `deploy` falhava | Pages habilitado com origem GitHub Actions |
| Erros de `/create_question` não diziam qual execução retomar | A resposta de erro traz `run_id` |
| `input_request` exige `run_id`, e a documentação dizia o contrário | Documentação corrigida; o `run_id` continua obrigatório |
| `CODEOWNERS` com login errado (`@MartinQQmelo`) e formulário de issue apontando para `HugoRosa29/coderunner_v2` | Login corrigido para `@MartinQMelo`; links apontam para `TUTOR-IA-Makers/tutor-ia` |
| `docs.yml` publicava também a partir de uma branch `docs` inexistente | Gatilho só em `main` |
| O plano dizia "S4 a 65%", mas a tabela mostra 72% | Plano corrigido para 72% |

A documentação anterior também afirmava coisas que o código já não faz (execução "sem timeout", Pydantic "com API v1", "sem registro de modelo ou versão de prompt", "a equipe avança para a Onda 1"). Esta versão foi reescrita a partir do código de `main`.

## Manter esta página

Quando uma issue fechar, troque o badge da história e, se ela mudou o que existe, atualize a página de [Arquitetura](../architecture/index.md) no mesmo PR. Se o plano mudar, mude primeiro o [Plano de entrega](plano-30-11.md) (é o contrato de escopo) e depois este resumo.
