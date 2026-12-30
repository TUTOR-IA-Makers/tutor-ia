# API

<p class="lead">Contrato HTTP do backend: dois endpoints de diagnóstico, as cinco etapas do pipeline, um orquestrador síncrono, a revisão de uma questão e a API de recursos sob <code>/api/v1</code> que o formulário usa. Todos públicos e em JSON.</p>

<span class="ce-badge ce-status--done">Implementado</span> Todos os endpoints desta página. Os endpoints previstos no plano (rejeição e regeneração sob `/api/v1`, exportação de seleção, sessão) estão em [Roadmap](../product/roadmap.md#estado-da-geracao).

## Visão geral

| | |
| --- | --- |
| Base URL | `http://127.0.0.1:8000` (`make run`) |
| Autenticação | Nenhuma |
| Formato | `Content-Type: application/json` nos pedidos; respostas sempre JSON |
| Explorar | `/` redireciona para `/docs` (Swagger UI). Também há `/redoc` e `/openapi.json` |

| Método | Rota | O que faz |
| --- | --- | --- |
| <span class="ce-badge ce-badge--get">GET</span> | [`/health`](#get-health) | Sonda de vida |
| <span class="ce-badge ce-badge--get">GET</span> | [`/config`](#get-config) | Configuração em uso; opcionalmente testa a chave |
| <span class="ce-badge ce-badge--post">POST</span> | [`/gen_statement`](#post-gen_statement) | Etapa 1 — **cria a execução** e devolve o `run_id` |
| <span class="ce-badge ce-badge--post">POST</span> | [`/gen_code`](#post-gen_code) | Etapa 2 — solução em C |
| <span class="ce-badge ce-badge--post">POST</span> | [`/check_scope`](#post-check_scope) | Etapa 2b — verificação de escopo da solução |
| <span class="ce-badge ce-badge--post">POST</span> | [`/gen_inputs`](#post-gen_inputs) | Etapa 3 — entradas de teste |
| <span class="ce-badge ce-badge--post">POST</span> | [`/gen_testcases`](#post-gen_testcases) | Etapa 4 — compila e executa |
| <span class="ce-badge ce-badge--post">POST</span> | [`/export_moodle_xml_question`](#post-export_moodle_xml_question) | Etapa 5 — conclui a execução; o XML só se a questão estiver `APROVADA` |
| <span class="ce-badge ce-badge--post">POST</span> | [`/create_question`](#post-create_question) | Todas as etapas numa chamada |
| <span class="ce-badge ce-badge--get">GET</span> | [`/questions/{run_id}`](#get-questions-run_id) | Tudo o que a tela de revisão precisa, de uma questão concluída |
| <span class="ce-badge ce-badge--post">POST</span> | [`/questions/{run_id}/approve`](#post-questions-run_id-approve) | `GERADA` → `APROVADA`, com quem aprovou e quando |
| <span class="ce-badge ce-badge--post">POST</span> | [`/questions/{run_id}/reject`](#post-questions-run_id-reject) | `GERADA` ou `FALHOU_VERIFICACAO` → `REJEITADA` |
| <span class="ce-badge ce-badge--get">GET</span> | [`/api/v1/structures`](#catalogo-de-estruturas-para-o-formulario) | Vocabulário de estruturas do formulário |
| <span class="ce-badge ce-badge--post">POST</span> | [`/api/v1/questions`](#post-api-v1-questions) | Cria uma questão a partir do formulário e responde `202` na hora |
| <span class="ce-badge ce-badge--get">GET</span> | [`/api/v1/questions`](#get-api-v1-questions) | A biblioteca: lista paginada, com filtros e busca |
| <span class="ce-badge ce-badge--get">GET</span> | [`/api/v1/questions/{id}/generation`](#get-api-v1-generation) | Andamento da geração |
| <span class="ce-badge ce-badge--get">GET</span> | [`/api/v1/questions/{id}`](#get-api-v1-question) | A questão, em qualquer estado |
| <span class="ce-badge ce-badge--post">POST</span> | [`/api/v1/questions/{id}/approve`](#post-api-v1-approve) | O botão Aprovar da tela de revisão; devolve a questão inteira |

Toda resposta de sucesso das etapas inclui o `run_id`. Toda resposta de erro tem a forma `{"detail": "..."}`; erros de `/create_question` trazem também `run_id` (validação é diferente, ver [Erros](#erros)).

| Endpoint | Duração típica | Dominada por |
| --- | --- | --- |
| `/health`, `/config` | milissegundos (~1 s com `?verify=true`) | — |
| Etapa 2b | milissegundos | A leitura da árvore sintática |
| Etapas 1, 2, 3 | segundos | O modelo |
| Etapa 4 | segundos | Compilação + `qty` execuções de até 5 s |
| `/create_question` | dezenas de segundos | Tudo acima |

Toda resposta que devolve uma questão traz `state`, o [estado do ciclo de vida](../architecture/question-lifecycle.md): `GERANDO`, `GERADA`, `FALHOU_VERIFICACAO`, `APROVADA` ou `REJEITADA`. Só `APROVADA` pode ir para o aluno.

---

## `GET /health` {#get-health}

```json
{ "status": "ok", "version": "0.2.0", "commit": null }
```

`version` é a versão do pacote; `commit` vem de `CODEEXPERT_COMMIT_SHA` e é `null` quando a variável não está definida. Não chama o provedor nem o compilador. Responde `200` mesmo sem chave — serve como sonda de container, não como diagnóstico.

## `GET /config` {#get-config}

```bash
curl "http://127.0.0.1:8000/config?verify=true"
```

```json
{
  "model": "gpt-4o-mini",
  "api_base_url": "https://api.openai.com/v1",
  "api_key_configured": true,
  "workspace_root": "var/runs",
  "provider_reachable": true,
  "status": "Configuration loaded and provider reachable."
}
```

| Campo | Significado |
| --- | --- |
| `api_key_configured` | Se `CODEEXPERT_LLM_API_KEY` está definida. **Nunca devolve a chave** |
| `provider_reachable` | `null` sem `?verify=true`. Com ele, faz `GET {base_url}/models` e diz se respondeu `200` |
| `status` | Resumo legível |

Sempre responde `200`: ele informa o problema de configuração, não falha por causa dele.

**Recarregar configuração:** cada chamada invalida o cache de configuração. A própria resposta ainda mostra os valores antigos; a chamada seguinte (e qualquer etapa depois) usa o `.env` novo. Chamar no meio de uma geração pode trocar o modelo entre etapas.

---

## `POST /gen_statement` {#post-gen_statement}

**Etapa 1.** Gera o enunciado. Sem `run_id`, cria uma execução nova.

| Campo | Tipo | Padrão | Efeito |
| --- | --- | --- | --- |
| `required` | lista de ids | `[]` | Estruturas que a solução **deve** usar |
| `allowed` | lista de ids | `[]` | Estruturas que a solução **pode** usar |
| `forbidden` | lista de ids | `[]` | Estruturas que a solução **não pode** usar |
| `difficulty` | enum | `"muito facil"` | `muito facil`, `facil`, `medio`, `dificil`, `muito dificil` |
| `axis` | enum ou `null` | `null` | Classificação opcional: `fundamentos`, `controle de fluxo`, `estruturas de dados e ponteiros`, `modularizacao`. É armazenada; não altera o prompt |
| `run_id` | `string?` | `null` | Reusa uma execução existente e sobrescreve o enunciado dela |

Os ids são os de [`GET /api/v1/structures`](#catalogo-de-estruturas-para-o-formulario) (`CStructure`, o vocabulário da [taxonomia](../product/taxonomy.md#vocabulario-fechado-de-estruturas-c)). Id desconhecido, ou o mesmo id em `forbidden` e em outra lista, é `422`.

`{}` é um pedido válido e não restringe nada. As listas são guardadas em `meta.json` como vieram, só sem repetição e na ordem do vocabulário (uma estrutura em `required` sai de `allowed`). **Estrutura não marcada é livre**: o prompt não fala dela e a verificação não a julga. As três listas vão inteiras para o prompt do enunciado e para o da solução ([Pipeline](../architecture/pipeline.md#1-enunciado)), são **verificadas** na solução pela [etapa 2b](#post-check_scope), e uma violação regera a solução até `CODEEXPERT_SCOPE_MAX_REGENERATIONS` vezes; esgotadas, a questão fica `FALHOU_VERIFICACAO`.

!!! note "Mudança de comportamento (ADR-0025)"
    Até 03/12/2026, cada grupo que o pedido não citava recebia um padrão: `if` e `else` permitidos; laços (`for`, `while`, `do-while`), funções (`funcao`, `recursao`, `passagem por referencia`) e vetores (`vetor`, `matriz`) **proibidos**. E um grupo citado só em `forbidden` ficava proibido inteiro. Execuções dessa época continuam com essas listas em `meta.json`. Para proibir algo agora, marque em `forbidden`.

!!! info "Os cinco booleanos antigos continuam aceitos"
    `can_has_if`, `can_has_else`, `can_has_repetition`, `can_has_function` e `can_has_matrix` ainda são aceitos aqui e em `statement_request` de `/create_question`, e execuções antigas com eles em `meta.json` continuam abrindo. Cada um é traduzido para o seu grupo inteiro: `true` → `allowed`, `false` → `forbidden`; um booleano ausente não restringe nada. Grupos: repetição (`for`, `while`, `do-while`), funções (`funcao`, `recursao`, `passagem por referencia`), vetores ou matrizes (`vetor`, `matriz`), `if` e `else`. Podem vir junto com as listas; contradição é `422`. Não aparecem no OpenAPI. Ver [ADR-0020](../adr/0020-named-structure-constraints.md).

```json title="200"
{ "run_id": "20260918T221305Z-1a2b3c4d", "name": "Soma de dois numeros", "statement": "Soma de dois numeros\n\nLeia dois..." }
```

Erros: `422` (campo inválido), `404` (`run_id` desconhecido), `502`, `503`.

## `POST /gen_code` {#post-gen_code}

**Etapa 2.** Corpo: `{"run_id": "..."}` (obrigatório). Requer a etapa 1.

```json title="200"
{ "run_id": "20260918T221305Z-1a2b3c4d", "code": "#include <stdio.h>\n..." }
```

Grava `solution.c`, sem cercas de markdown. Erros: `404`, `409` (falta o enunciado), `502`, `503`.

## `POST /check_scope` {#post-check_scope}

**Etapa 2b.** Corpo: `{"run_id": "..."}`. Requer as etapas 1 e 2. Não chama o modelo nem compila: lê `solution.c` com `tree-sitter-c` e compara as estruturas encontradas com as restrições de `meta.json`. Grava `scope.json`. Como cada estrutura é reconhecida, e os limites, em [Pipeline](../architecture/pipeline.md#2b-verificacao-de-escopo).

```json title="200"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "analyzer": "tree-sitter-c 0.24.2",
  "detected": { "if": [5], "for": [4] },
  "checks": [
    { "structure": "if", "rule": "required", "satisfied": true, "lines": [5] },
    { "structure": "for", "rule": "forbidden", "satisfied": false, "lines": [4] }
  ],
  "syntax_errors": false,
  "satisfied": false
}
```

| Campo | Significado |
| --- | --- |
| `detected` | Toda estrutura do vocabulário encontrada, pedida ou não, com as linhas (a partir de 1) |
| `checks` | Uma por estrutura `required` ou `forbidden` guardada em `meta.json`, inclusive as que os padrões de grupo acrescentaram. `allowed` não tem verificação |
| `satisfied` | `true` quando todas as `checks` são satisfeitas |
| `syntax_errors` | O parser encontrou erro de sintaxe e analisou o resto mesmo assim |

Uma violação é `200` com `satisfied: false`: a etapa registra, não recusa. Erros: `404`, `409` (falta a solução ou o enunciado).

## `POST /gen_inputs` {#post-gen_inputs}

**Etapa 3.** Corpo: `{"run_id": "...", "qty": 10}`. `qty` vai de 1 a 100, padrão 10. Requer as etapas 1 e 2 (a 2b não é exigida pelas rotas RPC).

```json title="200"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "inputs": [
    { "entrada": "3\n10\n20\n30\n", "categoria": "tipico" },
    { "entrada": "1\n5\n", "categoria": "limite" }
  ]
}
```

`qty` é um máximo: podem vir menos entradas. Lista vazia é válida (o programa não lê `stdin`). Erros: `422`, `404`, `409`, `502`, `503`.

## `POST /gen_testcases` {#post-gen_testcases}

**Etapa 4.** Corpo: `{"run_id": "..."}`. Requer as etapas 2 e 3 e `gcc` no `PATH`. Não chama o modelo. É a etapa que verifica a questão: se a solução não compila ou não termina numa entrada, a questão passa a `FALHOU_VERIFICACAO`; chamar de novo numa questão nesse estado a devolve a `GERANDO` antes de tentar.

```json title="200"
{ "run_id": "20260918T221305Z-1a2b3c4d", "testcases": [{ "input": "1\n5\n", "output": "5\n", "category": "limite", "visibility": "publico" }] }
```

`output` é o `stdout` real do binário. `category` e `visibility` são os [rótulos do caso](#rotulos-dos-casos). Saídas vazias não são erro — geralmente indicam entradas no formato errado. Erros: `404`, `409`, `422` (não compila, entrada que não termina, ou `gcc` ausente).

## `POST /export_moodle_xml_question` {#post-export_moodle_xml_question}

**Etapa 5.** Corpo: `{"run_id": "..."}`. Requer as etapas 1, 2 e 4.

Faz duas coisas, nesta ordem. **Conclui a execução**: ela deixa de ser rascunho e a questão passa de `GERANDO` a `GERADA`, podendo ser revisada. Depois **exporta, se a questão estiver `APROVADA`**; em qualquer outro estado responde `409` (G3-4, [ADR-0024](../adr/0024-only-approved-questions-become-xml.md)). Numa execução recém-gerada, a primeira chamada conclui e responde `409`; depois de [aprovar](#post-questions-run_id-approve), a mesma chamada devolve o XML.

```json title="409 (questão ainda não aprovada)"
{ "detail": "Only APROVADA questions can be exported; not approved: '20260918T221305Z-1a2b3c4d' (GERADA). Approve them or remove them from the selection.", "run_id": "20260918T221305Z-1a2b3c4d" }
```

```json title="200 (questão aprovada)"
{ "run_id": "20260918T221305Z-1a2b3c4d", "xml": "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<quiz>\n...</quiz>\n", "question_count": 1 }
```

`xml` é um questionário Moodle com esta questão só, numerada 1; `question_count` é quantas questões ele tem. Não grava arquivo no servidor e não depende de exportações anteriores: chamar de novo devolve o mesmo XML. Uma execução sem algum dos artefatos responde `409` dizendo qual etapa falta, e continua rascunho. Erros: `404`, `409`.

!!! note "Mudança de contrato (#73)"
    Esta rota devolvia o XML de qualquer execução, aprovada ou não, com a etiqueta `Nao revisado`. Agora só uma questão `APROVADA` vira XML, e a etiqueta é sempre `Revisado`.

!!! note "Mudança de contrato (#43)"
    A resposta trazia `file_path`, o caminho de `var/questions/Moodle_Questionnaire.xml`, ao qual cada exportação acrescentava a questão. O arquivo não existe mais; `xml` substitui `file_path`.

---

## `POST /create_question` {#post-create_question}

Todas as etapas em sequência, a 2b inclusive, numa execução nova (ou na indicada em `statement_request.run_id`).

```json
{
  "statement_request": { "difficulty": "facil", "can_has_repetition": true },
  "qty": 10
}
```

| Campo | Tipo | Padrão | Efeito |
| --- | --- | --- | --- |
| `statement_request` | objeto | `{}` | Os campos de [`/gen_statement`](#post-gen_statement) |
| `qty` | `int` | `10` | Número de entradas, 1 a 100 |
| `input_request` | objeto | `null` | Alternativa para `qty`: `{"run_id": "...", "qty": 5}`. Se presente, `run_id` é obrigatório e `qty` dele prevalece. A execução usada é sempre a de `statement_request.run_id` (ou uma nova) |

```json title="200"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "state": "GERADA",
  "statement": { "name": "Soma dos numeros pares", "statement": "..." },
  "code": "#include <stdio.h>\n...",
  "scope": { "analyzer": "tree-sitter-c 0.24.2", "detected": { "for": [6] }, "checks": [], "syntax_errors": false, "satisfied": true },
  "inputs": [{ "entrada": "5\n1\n2\n3\n4\n5\n", "categoria": "tipico" }],
  "testcases": [{ "input": "5\n1\n2\n3\n4\n5\n", "output": "6\n", "category": "tipico", "visibility": "privado" }]
}
```

Não há XML na resposta: a questão termina `GERADA`, e só uma `APROVADA` é exportada. Para o XML, aprove ([`POST /questions/{run_id}/approve`](#post-questions-run_id-approve)) e chame [`/export_moodle_xml_question`](#post-export_moodle_xml_question).

!!! note "Mudança de contrato (#73)"
    A resposta trazia `export`, com o XML da questão recém-gerada. O campo saiu.

Se uma etapa falha, o erro dela é devolvido com o mesmo status do endpoint individual, e o que já foi gerado fica no disco. Nesse caso a resposta de erro traz também o `run_id`, para retomar etapa por etapa — ver [Gerar uma questão](../guides/generate-a-question.md#retomar-depois-de-uma-falha). Não é idempotente: cada chamada cria uma execução nova.

---

## `GET /questions/{run_id}` {#get-questions-run_id}

Devolve numa chamada o que a tela de revisão precisa: estado, enunciado, solução, veredito de escopo, entradas, casos de teste e o `meta.json`. `scope` é o de [`/check_scope`](#post-check_scope), ou `null` para uma execução que não passou pela etapa 2b.

```json title="200"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "state": "GERADA",
  "statement": { "name": "Soma de dois numeros", "statement": "..." },
  "code": "#include <stdio.h>\n...",
  "inputs": [{ "entrada": "1\n2\n", "categoria": "tipico" }],
  "testcases": [{ "input": "1\n2\n", "output": "3\n" }],
  "metadata": { "run_id": "...", "created_at": "...", "steps": [], "reviewed": false, "approved_by": null, "approved_at": null }
}
```

Só responde para uma execução **concluída**, isto é, que terminou a etapa 5. Uma geração que falhou no meio é um rascunho e responde `404`, igual a um `run_id` desconhecido; ela continua retomável pelas etapas. Erros: `404`.

---

## `POST /questions/{run_id}/approve` {#post-questions-run_id-approve}

Aprova uma questão `GERADA` e registra o professor responsável. O corpo é obrigatório.

```json title="Corpo"
{ "approved_by": "Profa. Ana Lima" }
```

| Campo | Regra |
| --- | --- |
| `approved_by` | Obrigatório. Espaços nas pontas são removidos; vazio ou só espaços é `422`. Até 120 caracteres |

```json title="200"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "state": "APROVADA",
  "reviewed": true,
  "approved_by": "Profa. Ana Lima",
  "approved_at": "2026-11-17T14:02:11.482913+00:00"
}
```

O registro fica gravado: o `GET /questions/{run_id}` seguinte traz `state: "APROVADA"` e, em `metadata`, os mesmos `reviewed`, `approved_by` e `approved_at`. `approved_at` é ISO 8601 em UTC, definido pelo servidor.

**Idempotente.** Aprovar uma questão que já está `APROVADA` responde `200` com o registro **da primeira aprovação**, mesmo que o corpo traga outro nome. Nada é regravado. Se dois professores aprovam ao mesmo tempo, os dois recebem `200` e fica o nome de quem gravou primeiro.

Erros: `404` (`run_id` desconhecido), `422` (sem `approved_by`), `409` (`GERANDO`, `FALHOU_VERIFICACAO` ou `REJEITADA`, ou casos de teste sem ao menos um `publico` e um `privado` — ver [Rótulos dos casos](#rotulos-dos-casos)). Uma recusa não grava nada.

```json title="409"
{ "detail": "Question '20260918T221305Z-1a2b3c4d' is FALHOU_VERIFICACAO and cannot become APROVADA. A question that failed verification cannot be approved. Fix or regenerate the solution and run the test cases again (POST /gen_testcases)." }
```

!!! note "Por que o nome vem no corpo"
    Ainda não há sessão. Quando houver (G8-1), o responsável passa a ser o
    professor da sessão e este campo deixa de existir. Ver
    [ADR-0016](../adr/0016-approval-record-on-runs.md).

## `POST /questions/{run_id}/reject` {#post-questions-run_id-reject}

Rejeita uma questão `GERADA` ou `FALHOU_VERIFICACAO`. Sem corpo. Funciona também numa questão que não concluiu a etapa 5, por isso a resposta traz só o estado, não a questão.

```json title="200"
{ "run_id": "20260918T221305Z-1a2b3c4d", "state": "REJEITADA" }
```

Erros: `404`, `409` (`GERANDO`, `APROVADA` ou já `REJEITADA`). As transições permitidas estão em [Ciclo de vida da questão](../architecture/question-lifecycle.md).

## API de recursos `/api/v1` {#api-v1}

O formulário do front-end (modo `http`) chama estas rotas. O navegador pede uma questão e consulta o andamento; quem encadeia as cinco etapas é o servidor ([ADR-0013](../adr/0013-resource-api-and-cookie-session.md)). Os nomes dos campos seguem `frontend/src/services/http/dto.ts`. O id de uma questão é o `run_id` da execução.

A geração roda numa `BackgroundTask` do FastAPI, no mesmo processo da API, e o estado do job fica no banco: se o servidor reiniciar no meio, o job passa a `INTERROMPIDO` na inicialização seguinte e pode ser [retomado](#post-api-v1-resume) sem repetir as etapas já concluídas. Ver [Geração em segundo plano](../architecture/pipeline.md#geracao-em-segundo-plano).

**Toda rota de questão e de exportação exige sessão** ([abaixo](#sessao)): sem o cookie, `401`. Todo método que muda estado precisa do cabeçalho `X-Requested-With: codeexpert-web`; sem ele, `403`. Cada professor vê e altera só as próprias questões e as que não têm dono (criadas antes das contas existirem). A questão de outro professor responde `404`, como uma que não existe ([ADR-0021](../adr/0021-accounts-sessions-and-question-ownership.md)).

!!! warning "Limitações"
    Não há fila distribuída. A detecção de `INTERROMPIDO` supõe um processo só da API, que é o que roda em produção ([ADR-0017](../adr/0017-resumable-generation-job.md)). As rotas RPC da raiz (`/gen_statement`, `/questions/{run_id}/approve` e as outras) continuam **sem sessão**.

### `POST /api/v1/questions` {#post-api-v1-questions}

```json
{
  "content_id": "condicionais",
  "difficulty_min": 1200,
  "difficulty_max": 1600,
  "test_case_count": 5,
  "test_case_hints": null,
  "context": "Tarifa de estacionamento",
  "structures": { "required": ["if"], "allowed": ["else"], "forbidden": ["for"] }
}
```

```json title="202"
{ "id": "20261105T142233Z-1a2b3c4d" }
```

O corpo é validado e traduzido em restrições (`api/drafts.py`) antes de qualquer chamada ao modelo:

| Campo | Regra | Vira |
| --- | --- | --- |
| `content_id` | Um dos dez conteúdos do formulário (`frontend/src/domain/contents.ts`) | `axis`: `entrada-saida` → fundamentos; `condicionais`, `repeticao` → controle de fluxo; `vetores`, `matrizes`, `strings`, `ponteiros`, `structs` → estruturas de dados e ponteiros; `funcoes`, `recursao` → modularização |
| `difficulty_min`, `difficulty_max` | Inteiros de 500 a 3500, `min ≤ max` | `difficulty`: a faixa de `difficulty_max` (até 950 muito fácil, 1350 fácil, 1850 médio, 2350 difícil, acima disso muito difícil) |
| `test_case_count` | 1 a 20 | Número de entradas pedidas ao modelo |
| `structures` | Ids de `GET /api/v1/structures`; um id não pode estar em `forbidden` e em outra lista | As mesmas três listas de [`/gen_statement`](#post-gen_statement), sem perda. Estrutura não marcada é livre |
| `test_case_hints` (até 1000), `context` (até 300) | Opcionais | Guardados em `draft.json`. **Ainda não chegam ao prompt** |

Todas as estruturas marcadas chegam ao prompt, inclusive `switch`, `struct` e `ponteiro`. Usar a faixa de `difficulty_max` é provisório, à espera da decisão da equipe (#38).

Erros: `422` (corpo inválido; `detail` é uma lista). Nada é criado nesse caso. Uma falha **durante** a geração não volta nesta resposta: aparece em `/generation`.

### `POST /api/v1/questions/batch` {#post-api-v1-questions-batch}

Várias questões a partir do mesmo pedido (#88). `draft` é o corpo de [`POST /api/v1/questions`](#post-api-v1-questions), com as mesmas regras, e `count` vai de 1 a 10.

```json
{ "draft": { "content_id": "condicionais", "...": "..." }, "count": 3 }
```

```json title="202"
{ "ids": ["20261203T142233Z-1a2b3c4d", "20261203T142233Z-5e6f7a8b", "20261203T142233Z-9c0d1e2f"] }
```

As **estruturas obrigatórias** do rascunho não são copiadas para todas as questões. Elas são combinadas entre as questões, e juntas as questões cobrem todas (`generation/batch.py`):

- Cada estrutura pertence a uma família: laços (`for`, `while`, `do-while`), dados (`vetor`, `matriz`, `string`, `struct`, `ponteiro`…), decisão (`if`, `switch`…), módulos (`funcao`, `recursao`…) e bibliotecas (`math.h`…). Duas da mesma família são alternativas e nunca formam par. Uma questão combina duas de famílias diferentes (`for` com `matriz`) ou recebe uma só, quando o professor marcou uma família apenas.
- Algumas estruturas acompanham outra quando as duas foram marcadas: `else` vai com `if`, `break` e `continue` com um laço, `passagem por referencia` e `recursao` com `funcao`, `typedef` com `struct`, `alocacao dinamica` com `ponteiro`, `stdlib.h` com `alocacao dinamica` e `string.h` com `string`.
- As primeiras questões cobrem todas as obrigatórias. As seguintes usam pares ainda não usados, começando pelas estruturas menos usadas. Com menos questões do que a cobertura pede, os pares se juntam, para que nenhuma obrigatória fique de fora.
- Permitidas e proibidas valem para todas as questões. Com `count` 1, a questão recebe todas as obrigatórias, como em `POST /questions`.

Exemplo: `for`, `while`, `do-while`, `vetor` e `matriz` obrigatórias, com `count` 5, dão `for + vetor`, `while + matriz`, `do-while + vetor`, `for + matriz` e `while + vetor`.

Cada questão guarda em `draft.json` as estruturas que recebeu. A tela de revisão a julga só por elas, e `/regenerate` as repete.

Cada id é uma questão comum, com o seu próprio job: é acompanhada em `/generation`, retomada, revisada e exportada sozinha. As gerações rodam **uma depois da outra**, na ordem de `ids`; as últimas esperam em `GERANDO` com nenhuma etapa concluída. A quantidade não é guardada em `draft.json`, então [`/regenerate`](#post-api-v1-regenerate) de uma delas gera uma questão só.

O lote é tudo ou nada diante da [cota](#cota): se não houver espaço para todas, a resposta é `429` e nada é criado. Um `count` maior que a própria cota diária é `422`, porque nunca caberia.

Erros: `422` (corpo inválido ou lote maior que a cota), `429`. Nada é criado em nenhum dos dois.

!!! note "Limitação"
    Fora as estruturas, as questões de um lote recebem o mesmo pedido e o mesmo prompt. Duas com a mesma combinação saem diferentes só porque o modelo não é determinístico; nada impede que fiquem parecidas.

### `POST /api/v1/questions/batch/plan` {#post-api-v1-questions-batch-plan}

A divisão que [`/batch`](#post-api-v1-questions-batch) faria, sem criar nada nem chamar o modelo. O formulário mostra essa prévia enquanto o professor preenche. Por isso a rota recebe só as estruturas, e não um rascunho completo e válido.

```json
{ "structures": { "required": ["for", "while", "vetor"], "allowed": ["if"], "forbidden": [] }, "count": 3 }
```

```json title="200"
{
  "questions": [
    { "required": ["for", "vetor"], "allowed": ["if"], "forbidden": [] },
    { "required": ["while", "vetor"], "allowed": ["if"], "forbidden": [] },
    { "required": ["for", "vetor"], "allowed": ["if"], "forbidden": [] }
  ]
}
```

Erros: `422` (estrutura fora do catálogo, proibida também marcada em outra lista ou `count` fora de 1 a 10).

### `GET /api/v1/questions/{id}/generation` {#get-api-v1-generation}

```json title="200"
{
  "question_id": "20261105T142233Z-1a2b3c4d",
  "run_id": "20261105T142233Z-1a2b3c4d",
  "status": "GERANDO",
  "completed_steps": 2,
  "failure_reason": null,
  "job": {
    "state": "EM_ANDAMENTO",
    "step": "inputs",
    "resumable": false,
    "updated_at": "2026-11-18T14:22:41.118204+00:00"
  }
}
```

| `status` | Quando |
| --- | --- |
| `GERANDO` | O job não terminou nem falhou |
| `GERADA` | A geração terminou; `completed_steps` é `5` |
| `FALHOU_VERIFICACAO` | Alguma etapa falhou, ou o job foi interrompido por um reinício (`job.state` diz qual). `completed_steps` conta as que terminaram; `failure_reason` explica em português, sem stack trace nem saída do compilador (o detalhe fica no log do servidor, com o `run_id`) |
| `APROVADA`, `REJEITADA` | A questão foi revisada por [`/approve`](#post-questions-run_id-approve) ou [`/reject`](#post-questions-run_id-reject) |

O `status` é o estado do [ciclo de vida da questão](../architecture/question-lifecycle.md), o mesmo que as rotas de revisão leem e gravam. Uma exceção: se uma etapa **anterior** à verificação falha (o modelo, por exemplo) ou o job é interrompido, o ciclo de vida não tem estado para isso e a questão continua `GERANDO` no banco. Como nada mais está rodando, a API responde `FALHOU_VERIFICACAO` com o motivo, para a tela não ficar consultando para sempre. Essa questão não pode ser aprovada nem rejeitada.

`job` é o estado do job de geração, que não é um estado da questão ([ADR-0017](../adr/0017-resumable-generation-job.md)). O front pode ignorá-lo; `status` continua com os cinco valores de sempre.

| `job.state` | Quando |
| --- | --- |
| `EM_ANDAMENTO` | O job está rodando a etapa `job.step` |
| `INTERROMPIDO` | O servidor reiniciou com o job rodando. `job.step` é a etapa em que parou e `job.resumable` é `true`: [`/resume`](#post-api-v1-resume) continua dali. `failure_reason` diz isso ao professor |
| `FALHOU` | Uma etapa levantou erro. `job.step` diz qual; não se retoma, gera-se de novo |
| `CONCLUIDO` | Todas as etapas terminaram |

`job.step` é `statement`, `code`, `scope`, `inputs`, `testcases` ou `export`, ou `null` antes da primeira etapa e depois da conclusão. `job.updated_at` é a última mudança do registro, em UTC.

`completed_steps` vem de `meta.json → steps` (enunciado, solução, entradas, casos de teste), mais um quando a execução é concluída pela exportação. A verificação de escopo não conta: são cinco, como na tela de progresso. Erros: `404`.

### `GET /api/v1/questions` {#get-api-v1-questions}

A biblioteca do professor. Lista as questões criadas por [`POST /api/v1/questions`](#post-api-v1-questions), em qualquer estado, da mais recente para a mais antiga. Execuções iniciadas pelas rotas RPC (sem `draft.json`) não aparecem, a mesma regra de [`GET /api/v1/questions/{id}`](#get-api-v1-question). Não há sessão ainda (G8-1): a lista traz as questões de todos.

```bash
curl "http://127.0.0.1:8000/api/v1/questions?axis=controle%20de%20fluxo&status=APROVADA&q=tarifa&page=1&page_size=20"
```

Todos os parâmetros são opcionais e se combinam (uma questão precisa atender a todos). `content`, `difficulty` e `status` podem se repetir, e a questão precisa atender a pelo menos um dos valores: `status=GERADA&status=APROVADA` lista as duas.

| Parâmetro | Valores | Filtra por |
| --- | --- | --- |
| `q` | Texto, até 200 caracteres | Cada palavra precisa aparecer no título, no enunciado ou no contexto. Ignora maiúsculas e acentos (`funcao` acha "Função"). Vazio é o mesmo que ausente |
| `content` | Um dos dez conteúdos do formulário (`condicionais`, `vetores`…) | O `content_id` da questão |
| `axis` | `fundamentos`, `controle de fluxo`, `estruturas de dados e ponteiros`, `modularizacao` | O eixo do conteúdo, pela mesma tabela de [`POST /api/v1/questions`](#post-api-v1-questions) |
| `difficulty` | `muito-facil`, `facil`, `medio`, `dificil`, `muito-dificil` (os ids de `frontend/src/domain/difficulty.ts`) | Faixas que **se sobrepõem** ao intervalo `difficulty_min`–`difficulty_max`: uma questão de 1200 a 1600 aparece em `facil` e em `medio` |
| `status` | `GERANDO`, `GERADA`, `FALHOU_VERIFICACAO`, `APROVADA`, `REJEITADA` | O `status` que [`GET /api/v1/questions/{id}`](#get-api-v1-question) responde para a mesma questão: uma geração que falhou antes da verificação ou foi interrompida aparece como `FALHOU_VERIFICACAO`, não como `GERANDO` |
| `page` | Inteiro ≥ 1; padrão `1` | A página |
| `page_size` | 1 a 100; padrão `20` | Questões por página |

```json title="200"
{
  "items": [
    {
      "id": "20261105T142233Z-1a2b3c4d",
      "code": "20261105T142233Z-1a2b3c4d",
      "title": "Tarifa de estacionamento",
      "description": "Tarifa de estacionamento",
      "content_id": "condicionais",
      "difficulty_min": 1200,
      "difficulty_max": 1600,
      "status": "APROVADA",
      "test_case_count": 5,
      "created_at": "2026-11-05T14:22:33+00:00"
    }
  ],
  "total": 1,
  "page": 1,
  "page_size": 20,
  "facets": {
    "content": { "condicionais": 1 },
    "difficulty": { "facil": 1, "medio": 1 },
    "status": { "APROVADA": 1 }
  },
  "library_total": 1
}
```

Cada item tem os campos de `questionSummaryDto` em `frontend/src/services/http/dto.ts`, os mesmos do início de [`GET /api/v1/questions/{id}`](#get-api-v1-question), que traz o resto. `title` é "Enunciado ainda não gerado" enquanto a etapa 1 não termina; `test_case_count` é o número de casos executados, ou o pedido no formulário antes da etapa 4. A ordem usa `meta.json → created_at`, desempatada pelo id, então duas páginas nunca repetem uma questão.

`created_at` é o início da execução, em ISO 8601, o mesmo valor que a ordem usa. `facets` diz, por opção de cada filtro (conteúdo, faixa de dificuldade, estado), quantas questões ela mostraria: cada grupo ignora a própria escolha e respeita as dos outros, então marcar um estado não zera os demais. `library_total` conta todas as questões do professor, sem filtro.

`total` conta todas as questões que atendem aos filtros, somando as páginas. Banco vazio, filtro sem correspondência e página além do fim respondem `200` com `items` vazio; `total` diz qual dos três é (`0`, `0` ou maior que zero). Erros: `422` para um valor fora das tabelas acima (conteúdo, eixo, faixa ou estado desconhecido, `page` 0, `page_size` acima de 100) e para um parâmetro que não está nela: um filtro com nome errado, como `stauts`, não devolve a biblioteca inteira como se tivesse filtrado.

Os filtros rodam no servidor, em Python, sobre uma única consulta ao banco que traz os artefatos de todas as execuções (`api/library.py`). Basta para centenas de questões; quando não bastar, os filtros passam para o SQL com o mesmo contrato.

### `GET /api/v1/questions/{id}` {#get-api-v1-question}

Responde em qualquer estado, porque o front carrega a questão antes de escolher entre a tela de andamento e a de revisão. Campos que uma etapa ainda não produziu vêm vazios.

```json title="200"
{
  "id": "20261105T142233Z-1a2b3c4d",
  "code": "20261105T142233Z-1a2b3c4d",
  "title": "Tarifa de estacionamento",
  "description": "Tarifa de estacionamento",
  "content_id": "condicionais",
  "difficulty_min": 1200,
  "difficulty_max": 1600,
  "status": "GERADA",
  "test_case_count": 1,
  "statement": { "text": "...", "input": "", "output": "", "example": null },
  "solution": "#include <stdio.h>\n...",
  "test_cases": [
    { "id": "caso-1", "input": "3\n", "expected_output": "6\n", "actual_output": null, "passed": null }
  ],
  "structures": { "required": ["if"], "allowed": ["else"], "forbidden": ["for"] },
  "constraints": [
    { "structure_id": "if", "rule": "required", "satisfied": true, "detail": "Usada na linha 5." },
    { "structure_id": "for", "rule": "forbidden", "satisfied": true, "detail": "Não aparece na solução." }
  ],
  "compilation": null,
  "failure_reason": null,
  "reviewed": false,
  "approved_by": null,
  "approved_at": null,
  "job": { "state": "CONCLUIDO", "step": null, "resumable": false, "updated_at": "2026-11-05T14:23:10.004113+00:00" }
}
```

| Campo | Origem |
| --- | --- |
| `title`, `statement.text` | `statement.json`. Antes da etapa 1, `title` é "Enunciado ainda não gerado" e `text` é vazio. Quando a primeira linha do texto repete o título, ela sai de `text` |
| `description`, `content_id`, `difficulty_*`, `structures` | O pedido original, guardado em `draft.json` |
| `solution` | `solution.c`, ou `null` antes da etapa 2 |
| `test_cases[].expected_output` | A saída real da execução da solução (etapa 4), nunca do modelo |
| `test_cases[].category`, `visibility` | Os [rótulos do caso](#rotulos-dos-casos) |
| `code` | O próprio `run_id`; o backend não numera questões |
| `statement.input`, `statement.output` | Os blocos `[Descricao das entradas]` e `[Descricao das saidas]` do texto gerado, separados na leitura. Vazios quando o texto não os traz |
| `statement.example`, `compilation` | Sempre `null`: nada os produz ainda |
| `test_cases[].actual_output`, `passed` | Preenchidos já na etapa 4, por uma segunda execução da solução; [`POST .../test-runs`](#post-api-v1-test-runs) a repete. `null` só em questões geradas antes disso |
| `test_cases[].time_ms` | Quanto a última execução do caso levou, em milissegundos. Só informativo: não decide se passou. No `gcc` local é o tempo de parede do processo; no Judge0, o tempo de CPU que ele informa. `null` antes da primeira execução e em execuções gravadas antes do campo existir ([ADR-0030](../adr/0030-teacher-reruns-use-the-configured-runner-with-an-hourly-limit.md)) |
| `constraints` | O veredito da [verificação de escopo](#post-check_scope) (`scope.json`): uma entrada por estrutura `required` ou `forbidden`, inclusive as proibidas pelos padrões de grupo, com `detail` dizendo em que linhas da solução ela aparece. Nenhuma para `allowed`. `[]` antes da etapa 2b e para questões geradas antes dela existir |
| `reviewed`, `approved_by`, `approved_at` | O registro da aprovação (`meta.json`). `false`, `null`, `null` até alguém aprovar |
| `job` | O registro do job de geração, igual ao de [`/generation`](#get-api-v1-generation) |

Erros: `404` para id desconhecido, malformado ou de uma execução criada pelas rotas RPC (sem `draft.json`). As rotas RPC continuam funcionando, inclusive `GET /questions/{run_id}` para uma questão criada aqui.

### `POST /api/v1/questions/{id}/resume` {#post-api-v1-resume}

Continua um job `INTERROMPIDO` a partir da primeira etapa que `meta.json` não registra. As etapas já concluídas não rodam de novo, então nenhuma chamada ao modelo já paga se repete. Sem corpo. Responde antes de rodar qualquer etapa, com o mesmo formato de [`/generation`](#get-api-v1-generation); acompanhe por ele.

```json title="202"
{
  "question_id": "20261105T142233Z-1a2b3c4d",
  "run_id": "20261105T142233Z-1a2b3c4d",
  "status": "GERANDO",
  "completed_steps": 2,
  "failure_reason": null,
  "job": { "state": "EM_ANDAMENTO", "step": "inputs", "resumable": false, "updated_at": "2026-11-18T14:30:02.551930+00:00" }
}
```

Erros: `404` (id desconhecido ou execução sem `draft.json`), `409` (job `EM_ANDAMENTO`, `FALHOU` ou `CONCLUIDO`; dois cliques seguidos iniciam um job só, o segundo recebe `409`).

### `POST /api/v1/questions/{id}/approve` {#post-api-v1-approve}

O botão **Aprovar e salvar** da tela de revisão (G4-5). Mesmas regras de
[`POST /questions/{run_id}/approve`](#post-questions-run_id-approve): idempotente,
`409` para `FALHOU_VERIFICACAO`. Duas diferenças: não tem corpo, porque quem
aprova é o professor da sessão (um `approved_by` enviado é ignorado), e a resposta
é a [questão inteira](#get-api-v1-question), já com `status: "APROVADA"`, porque o
front substitui a sua cópia por ela.

```json title="200 (trecho)"
{
  "id": "20261105T142233Z-1a2b3c4d",
  "status": "APROVADA",
  "reviewed": true,
  "approved_by": "Profa. Ana Lima",
  "approved_at": "2026-11-17T14:02:11.482913+00:00"
}
```

Erros: `404` (id desconhecido, execução sem `draft.json` ou questão de outro professor), `409` (estado que não permite aprovar, ou casos sem ao menos um `publico` e um `privado` — ver [Rótulos dos casos](#rotulos-dos-casos)).

### `POST /api/v1/questions/{id}/test-runs` {#post-api-v1-test-runs}

A etapa 4 já faz isto ao terminar; esta rota repete a execução (botão **Executar de novo** da tela de revisão), e é o que preenche questões geradas antes dessa mudança. Compila a `solution.c` guardada, roda cada entrada de `testcases.json` e compara a saída com `expected_output`. Grava o resultado em `testrun.json` e responde com a [questão inteira](#get-api-v1-question), com `actual_output` e `passed` preenchidos.

Não muda o estado da questão nem reescreve `expected_output`: a saída esperada continua sendo a da primeira execução. Como ela veio da mesma solução, "passou" quer dizer que a solução guardada ainda reproduz o que foi gravado, e não que ela foi comparada com um gabarito independente. Um caso que estoura o tempo ou o limite de saída falha. Nunca é disparado por `GET`, porque compila e roda C gerado. Conta no [limite de execuções](#limite-de-execucoes). Erros: `404`, `409` (ainda sem solução e casos de teste), `422` (a solução não compila), `429`.

#### Limite de execuções {#limite-de-execucoes}

Cada professor pode fazer `CODEEXPERT_TEST_RUN_HOURLY_LIMIT` pedidos (padrão 30) por hora que compilam e rodam o código da questão: `POST .../test-runs`, `POST .../test-cases`, `PATCH .../solution`, `PATCH .../test-cases/{case_id}` com `input` e `DELETE .../test-cases/{case_id}`. Acima disso, `429` com `Retry-After`. Trocar só `category` ou `visibility` não executa nada e não conta. Um pedido recusado antes de executar (questão não editável, caso desconhecido, teto de casos) também não conta; uma edição recusada na verificação da solução (escopo, compilação ou execução) conta. A contagem fica em memória, no processo da API ([ADR-0030](../adr/0030-teacher-reruns-use-the-configured-runner-with-an-hourly-limit.md)).

### `POST /api/v1/questions/{id}/reject` {#post-api-v1-reject}

`GERADA` ou `FALHOU_VERIFICACAO` → `REJEITADA`, sem corpo. Responde com a [questão inteira](#get-api-v1-question). Erros: `404`, `409` (qualquer outro estado).

### `POST /api/v1/questions/{id}/regenerate` {#post-api-v1-regenerate}

Gera de novo a partir do mesmo pedido (`draft.json`), numa **execução nova**: a antiga fica como está, com o seu histórico. Sem corpo. Responde `202 {"id": "<id novo>"}`, como [`POST /api/v1/questions`](#post-api-v1-questions), e conta na mesma cota diária. Erros: `404`, `409` (a questão ainda está `GERANDO`), `429`.

### `DELETE /api/v1/questions/{id}` {#delete-api-v1-question}

Exclui a questão em qualquer estado, menos `GERANDO`. Sem corpo. Responde `204`.

A questão é **ocultada**, não apagada: `draft.json` ganha `deleted_at`, e a partir daí ela some da biblioteca e todas as rotas de `/api/v1` respondem `404` para ela, como se nunca tivesse existido. A execução continua no banco, por dois motivos: ela segue contando na [cota diária](#cota), senão excluir e gerar de novo contornaria o limite; e fica o registro do que foi gerado. Não existe rota para desfazer a exclusão.

Erros: `404` (questão inexistente, de outro professor ou já excluída), `409` (a questão ainda está `GERANDO`; o job escreveria numa questão que ninguém vê).

### `POST /api/v1/questions/deletions` {#post-api-v1-deletions}

A exclusão em massa da biblioteca: faz o mesmo que [`DELETE /api/v1/questions/{id}`](#delete-api-v1-question), para várias questões de uma vez. Responde `204`.

```json
{ "question_ids": ["20261203T142233Z-1a2b3c4d", "20261203T142233Z-5e6f7a8b"] }
```

É tudo ou nada, como a [exportação](#post-api-v1-export). Um id inexistente, de outro professor ou já excluído dá `404`. Se alguma questão ainda estiver `GERANDO`, a resposta é `409`, e a mensagem lista todas as que estão nesse estado. Nos dois casos, nenhuma questão é excluída. Uma lista vazia ou com mais de 200 ids dá `422`.

!!! note "Limitação"
    As rotas RPC da raiz, sem sessão, não conhecem a exclusão: `GET /questions/{run_id}` ainda lê uma questão excluída.

### `PATCH /api/v1/questions/{id}/statement` {#patch-api-v1-statement}

A edição do enunciado na tela de revisão. O título não muda; as três partes são juntadas de volta no texto único que a exportação lê.

```json title="Corpo"
{ "text": "Leia dois inteiros...", "input": "Dois inteiros, um por linha.", "output": "A soma." }
```

`text` é obrigatório e não pode ser só espaços; `input` e `output` podem vir vazios. Responde com a [questão inteira](#get-api-v1-question). Só `GERADA` é editável: uma questão aprovada é final. Erros: `404`, `409`, `422`.

### `PATCH /api/v1/questions/{id}/solution` {#patch-api-v1-solution}

A edição da solução. O código novo só é gravado depois de passar pelo que a etapa 2b e a etapa 4 fazem: verificação de escopo contra as estruturas pedidas, compilação e execução em cada entrada guardada. As saídas esperadas passam a ser o que a solução nova imprime; as antigas não são herdadas, e o corpo nunca as aceita.

```json title="Corpo"
{ "code": "#include <stdio.h>\nint main(void) { ... }" }
```

Responde com a [questão inteira](#get-api-v1-question), já com `actual_output` e `passed` refeitos. Só `GERADA` é editável. Erros: `404`, `409`, `422` (não compila, viola o escopo ou não termina numa entrada). Em qualquer `422` nada é gravado. Diferente da geração, uma violação de escopo aqui **não** gera de novo: a solução é do professor, então é recusada.

### `POST /api/v1/questions/{id}/test-cases` {#post-api-v1-test-cases}

Inclui um caso no fim da lista. A saída esperada vem da execução da solução guardada na entrada nova; um `expected_output` no corpo é ignorado.

```json title="Corpo"
{ "input": "5\n6\n", "category": "limite", "visibility": "publico" }
```

Só `input` é obrigatório. Sem `visibility`, o caso novo é `privado`; sem `category`, fica `null`. Depois de incluir, todos os casos são executados de novo, como em qualquer edição. Responde `201` com a [questão inteira](#get-api-v1-question). Só `GERADA`, e no máximo 20 casos. Conta no [limite de execuções](#limite-de-execucoes). Erros: `404`, `409` (estado diferente de `GERADA`, ou a questão já tem 20 casos), `422` (a solução não termina na entrada nova; nada é gravado), `429`.

### `PATCH /api/v1/questions/{id}/test-cases/{case_id}` {#patch-api-v1-test-case}

Muda um caso (`case_id` é o `id` de `test_cases`, como `caso-2`): a entrada, a categoria, a visibilidade, ou qualquer combinação. Campo ausente não muda.

```json title="Corpo"
{ "input": "9\n9\n", "category": "limite", "visibility": "privado" }
```

- **`input`**: a saída esperada é recalculada rodando a solução guardada; um `expected_output` no corpo é ignorado.
- **`category`**, **`visibility`**: os [rótulos do caso](#rotulos-dos-casos). Não executam nada, e a saída não muda. `"category": null` apaga a categoria; `visibility` não aceita `null`.

Com entrada e rótulos juntos, a entrada vem primeiro: se ela não termina, nada é gravado, nem os rótulos. Responde com a [questão inteira](#get-api-v1-question). Só `GERADA`. Com `input`, conta no [limite de execuções](#limite-de-execucoes). Erros: `404` (questão ou caso desconhecido), `409`, `422` (corpo sem nenhum dos três campos, valor fora do vocabulário, ou a solução não termina na entrada nova; nada é gravado), `429`.

### Rótulos dos casos {#rotulos-dos-casos}

Cada caso de teste tem dois rótulos (G1-4), em `test_cases[]` de [`GET /api/v1/questions/{id}`](#get-api-v1-question) e em `testcases[]` das rotas RPC:

| Campo | Valores | Efeito |
| --- | --- | --- |
| `category` | `tipico`, `limite`, `borda`, `invalido` ou `null` | Classificada automaticamente na etapa 3 (`POST /gen_inputs`, G2-5) e propagada para o caso de teste; execuções antigas sem rótulo mantêm `null` até o professor editar |
 `visibility` | `publico`, `privado` | No XML, `publico` é exemplo para o aluno (`useasexample="1"`, `display` `SHOW`) e `privado` fica oculto (`useasexample="0"`, `display` `HIDE`) |

**Padrão.** Um caso gerado recebe a visibilidade pela posição: os três primeiros são `publico`, mas nunca o último. Assim uma questão com dois ou mais casos já nasce aprovável. Casos gravados antes dos rótulos existirem são lidos com a mesma regra. Editar a entrada, editar a solução ou remover outro caso mantém os rótulos.

**Para aprovar**, a questão precisa de pelo menos um caso `publico` e um `privado`; senão a aprovação é `409`, dizendo qual falta. Uma questão com um caso só não pode ser aprovada.

### `DELETE /api/v1/questions/{id}/test-cases/{case_id}` {#delete-api-v1-test-case}

Remove um caso; os seguintes são renumerados (`caso-1`, `caso-2`, ...) e executados de novo. Responde com a [questão inteira](#get-api-v1-question). Só `GERADA`, e o último caso não pode ser removido (`409`): troque a entrada em vez disso. Conta no [limite de execuções](#limite-de-execucoes). Erros: `404`, `409`, `429`.

### `POST /api/v1/exports/moodle` {#post-api-v1-export}

Um arquivo XML do Moodle CodeRunner com as questões escolhidas, na própria resposta (`Content-Type: application/xml`, `Content-Disposition: attachment; filename="questoes_milani.xml"`). Nada é gravado em disco.

```json title="Corpo"
{ "question_ids": ["20261105T142233Z-1a2b3c4d", "20261105T150010Z-5e6f7a8b"] }
```

De 1 a 200 ids; repetidos contam uma vez. Só questões `APROVADA` saem: se alguma não for, a resposta é `409`, o `detail` cita todas as que não estão aprovadas com o estado de cada uma (o mesmo que a biblioteca mostra), o `run_id` é a primeira delas e nada é exportado. A recusa é do próprio exportador, não desta rota, então vale para qualquer caminho até o XML ([ADR-0024](../adr/0024-only-approved-questions-become-xml.md)). Os casos `privado` saem ocultos ([Rótulos dos casos](#rotulos-dos-casos)). Erros: `404`, `409`, `422`.

### Cota de geração {#cota}

!!! warning "Desligada por padrão"
    Por enquanto o padrão é `0`, que desliga a cota (#88): sem a variável definida, nenhuma geração recebe `429`. O texto abaixo vale quando ela está ligada.

Cada professor pode iniciar `CODEEXPERT_DAILY_GENERATION_LIMIT` gerações em quaisquer 24 horas, contando `POST /questions`, cada questão de `POST /questions/batch` e `/regenerate`. A seguinte responde `429` com `Retry-After` em segundos, o tempo até a mais antiga das 24 horas sair da janela. Para um lote, é o tempo até haver espaço para todas as questões dele. Retomar (`/resume`) não conta, porque não repete chamadas já pagas.

## Sessão e contas {#sessao}

Contrato descrito em [Integração front-end e backend](../architecture/frontend-integracao.md#5-contrato-de-autenticacao). Todas exigem `X-Requested-With: codeexpert-web` nos métodos `POST`.

| Rota | Resposta |
| --- | --- |
| `POST /api/v1/session` com `{email, password}` | `204` e o cookie `session` (`HttpOnly; Secure; SameSite=Lax; Path=/`). E-mail desconhecido e senha errada dão o mesmo `401` |
| `GET /api/v1/session` | `200 {"name", "department", "role"}` ou `401`. `role` é `professor` ou `aluno` |
| `POST /api/v1/session/logout` | Sempre `204`, com o cookie expirado |
| `POST /api/v1/accounts` com `{name, email, password, invite_code, role}` | `201` e sessão aberta. `role` é `professor` (padrão) ou `aluno`; para o aluno, `invite_code` é o código da turma, e ele já entra nela. Qualquer recusa (regra de senha, e-mail já cadastrado, convite malformado, turma inexistente) dá o mesmo `400` |

- **Senha**: de 10 a 128 caracteres, fora da lista de senhas comuns, diferente do e-mail. Guardada com `scrypt`; o banco guarda só o hash do token da sessão.
- **Convite**: <span class="ce-badge ce-status--planned">Planejado</span> só o formato é conferido (`^[A-Z0-9-]{6,32}$`, maiúsculas depois de normalizar). Qualquer código bem formado é aceito até os convites existirem.
- **Limites** (`429` com `Retry-After`): 10 logins errados por e-mail e 100 por IP em 15 minutos; 20 cadastros por IP por hora. Ficam na memória do processo e zeram num reinício.
- `CODEEXPERT_SESSION_TTL_HOURS` (padrão 168) é a validade da sessão; `CODEEXPERT_SESSION_COOKIE_SECURE=false` tira o `Secure` para desenvolvimento em `http://`.

- **Papel** ([ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md)): uma conta de aluno recebe `403` nas rotas de questão; uma de professor recebe `403` ao enviar código. Contas criadas antes do ADR-0027 são de professor.

## Turmas, listas, materiais, atividades e envios {#turmas}

Detalhes em [Turmas e correção](../architecture/classroom.md). Todas exigem sessão (`401` sem ela) e o cabeçalho `X-Requested-With: codeexpert-web` nos `POST` e `DELETE`. Turma, lista, material, atividade ou envio que a conta não pode ver é `404`, igual a um que não existe.

| Rota | Quem | Resposta |
| --- | --- | --- |
| `GET /api/v1/classes` | ambos | As turmas do professor, ou aquelas em que o aluno está. `join_code` e `student_count` são `null` para o aluno |
| `POST /api/v1/classes` com `{name}` | professor | `201` com a turma e o `join_code` de seis caracteres |
| `GET /api/v1/classes/{id}` | ambos | A turma com `sections` (as seções em ordem, cada uma com seus `items`: `{kind: "material", material}` ou `{kind: "lista", unit}`) e `activities` (todas, inclusive as publicadas antes das listas, com `unit_id` nulo). `students` (a lista de alunos) é `null` para o aluno; para ele, cada atividade traz `best_grade` |
| `POST /api/v1/enrollments` com `{join_code}` | aluno | `200` com a turma. Entrar duas vezes não é erro; código inexistente é `404` |
| `POST /api/v1/classes/{id}/sections` com `{title, description}` | professor | `201` com a seção nova, vazia, no fim da turma |
| `POST /api/v1/sections/{id}/units` com `{title, description}` | professor | `201` com a lista nova, no fim da seção |
| `GET /api/v1/units/{id}` | ambos | A lista, a seção dela (`section_id`, `section_title`) e suas `questions` na ordem. Para o aluno, cada questão traz `submission_count` e `best_grade` dele |
| `POST /api/v1/units/{id}/activities` com `{question_id, scope_penalty}` | professor | `201` com a atividade, no fim da lista. Só questão `APROVADA` (senão `409`) e do próprio professor (senão `404`). `scope_penalty` vai de 0 a 1, padrão `0.5` |
| `POST /api/v1/sections/{id}/materials` com `{title, kind, url, body}` | professor | `201` com o material, no fim da seção. `kind` é `link` (`url` precisa ser `http` ou `https`, senão `422`) ou `texto` (`body` obrigatório) |
| `POST /api/v1/sections/{id}/materials/files?filename=…&title=…` | professor | Envia um arquivo: **o corpo da requisição é o próprio arquivo**, sem formulário multipart. `201` com o material. Tipo recusado ou conteúdo que não bate com a extensão é `422`; acima de `CODEEXPERT_MATERIAL_MAX_BYTES`, `413` |
| `GET /api/v1/materials/{id}/file` | ambos | O arquivo, com o tipo da tabela do servidor e `X-Content-Type-Options: nosniff`. PDF, imagem e texto abrem no navegador; o resto é baixado |
| `DELETE /api/v1/materials/{id}` | professor | `204`. Apaga o material e o arquivo |
| `GET /api/v1/activities/{id}` | ambos | `unit_id` e `unit_title` da lista, enunciado, `examples` (só os casos públicos), `case_count`, `structures` e `scope_penalty`. O aluno recebe `submissions` (as dele) e `practiced`; o professor, `results` (a melhor nota de cada aluno) e `practiced` nulo. Os resumos de atividade (nas listas e na turma) trazem também `required` (as estruturas exigidas) e `practiced` |
| `POST /api/v1/activities/{id}/practice` com `{answer}` | aluno | `200` com `{correct, first_time}`. Compara a resposta com a saída do primeiro exemplo público, ignorando espaços nas pontas e linhas vazias no fim; um acerto fica registrado uma vez por aluno e atividade. **Não** é envio: não muda nota, envios nem questões respondidas ([ADR-0029](../adr/0029-student-home-resume-and-practice.md)). `422` se a atividade não tem exemplo público |
| `POST /api/v1/activities/{id}/submissions` com `{source}` | aluno | `202` com o envio `ENFILEIRADA`; consulte o envio até sair da fila. `503` sem sandbox configurado, `413` acima do tamanho, `429` acima do limite por hora |
| `GET /api/v1/submissions/{id}` | ambos | O envio, com `grade` (0 a 10), `cases`, `scope` e `compiler_output`. Para o aluno, os casos privados vêm com `input`, `expected_output` e `actual_output` nulos |

Estados do envio: `ENFILEIRADA` → `AVALIANDO` → `AVALIADA` ou `FALHA_INFRA`. `FALHA_INFRA` não tem nota: o servidor falhou, e o aluno envia de novo. Código que não compila é `AVALIADA` com nota 0 e a mensagem do compilador.

---

## Erros {#erros}

Os serviços levantam exceções de domínio; `api/errors.py` traduz cada uma pela tabela `STATUS_BY_ERROR`. Exceção fora da tabela vira `500`, com traceback no log.

| Status | Exceção | Quando |
| --- | --- | --- |
| `400` | `AccountRefusedError` | Cadastro recusado. A mensagem é sempre a mesma; o motivo fica só no log |
| `401` | `NotSignedInError` | Sem sessão, sessão expirada ou credencial errada |
| `403` | `ForbiddenRequestError` | Método que muda estado sem `X-Requested-With: codeexpert-web` |
| `404` | `RunNotFoundError` | `run_id` inexistente, com formato inválido (inclusive `../../etc`) ou de outro professor |
| `409` | `MissingArtefactError` | Etapa chamada antes da anterior. A mensagem diz qual endpoint roda antes |
| `409` | `InvalidTransitionError` | O estado atual da questão não permite a mudança pedida. A mensagem diz os dois estados |
| `409` | `JobNotResumableError` | Retomar um job que não está `INTERROMPIDO` |
| `429` | `TooManyRequestsError` | Tentativas demais ou cota de geração esgotada; o cabeçalho `Retry-After` diz em quantos segundos tentar de novo |
| `422` | `BatchTooLargeError` | Lote com mais questões que a cota diária inteira; pedir menos resolve, esperar não |
| `422` | `CompilationError` | A solução não compila; `detail` traz o `stderr` do `gcc` |
| `422` | `ExecutionError` | Entrada que não terminou no tempo limite, ou `gcc` fora do `PATH` |
| `422` | validação do Pydantic | Corpo inválido. Aqui `detail` é uma **lista** de objetos, não texto |
| `502` | `LLMError` | Provedor falhou após as tentativas, recusou (ex.: `401`) ou respondeu em formato inesperado |
| `503` | `ConfigurationError` | `CODEEXPERT_LLM_API_KEY` não definida |
| `500` | outra | Erro não previsto |

```json title="exemplos de detail"
{ "detail": "Run '20260918T120000Z-deadbeef' not found. Start a new one with POST /gen_statement." }
{ "detail": "'inputs.json' not found in run 20260918T221305Z-1a2b3c4d. Generate inputs first (POST /gen_inputs)." }
{ "detail": "Compilation failed:\nsolution.c:5:5: error: expected ';' before '}' token" }
{ "detail": "Input 2 of 5 did not terminate within the time limit. The generated solution probably loops forever on it; regenerate the solution or drop the input." }
{ "detail": "Call to the model provider failed — HTTP 429: {...}" }
{ "detail": "CODEEXPERT_LLM_API_KEY is not set. Copy .env.example to .env and fill it in, or export the variable in your shell." }
```

Para acrescentar um tipo de erro: uma classe em `errors.py` e uma linha em `STATUS_BY_ERROR`. Nunca `try/except` numa rota.

### Casos que respondem `200` mas estão errados

| Situação | Resultado |
| --- | --- |
| A solução usa uma estrutura proibida | Regerada até o limite; esgotado, `/generation` diz `FALHOU_VERIFICACAO` com o motivo (`POST /create_question` responde `422` com `run_id`). `POST /check_scope` continua só julgando: `200` com `satisfied: false` |
| O modelo devolve menos entradas que `qty` | `200`, com lista menor |
| As entradas não batem com o que o programa lê | `200`, com saídas vazias |
| O enunciado ignora o formato de blocos | `200`, com o texto todo como corpo |

Diagnóstico de cada um em [Problemas comuns](troubleshooting.md).

## Catálogo de estruturas para o formulário

`GET /api/v1/structures` retorna uma lista de objetos `id` e `label`, derivada de
`CStructure` em `src/codeexpert/domain.py`. As três listas do formulário usam esse
catálogo, sem uma lista de opções própria no componente. O envio fica bloqueado
enquanto o catálogo carrega, falha ou está vazio; a tela permite tentar novamente.
Estruturas desconhecidas e combinações conflitantes são bloqueadas antes do envio.

No modo `mock`, o serviço usa uma resposta de exemplo em
`frontend/src/services/mock/structures.json`, conferida contra a API por teste.
No modo `http`, o envio do formulário vai para
[`POST /api/v1/questions`](#post-api-v1-questions); o roteiro local está em
[Demonstrar o formulário ligado à API](../guides/form-to-database.md).
