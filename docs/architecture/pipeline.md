# Pipeline de geração

<p class="lead">Cinco etapas e uma verificação: três chamam o modelo, uma lê a árvore sintática da solução, uma compila e executa, uma monta o XML. Esta página descreve o que cada etapa pede, como interpreta a resposta e onde pode falhar em silêncio.</p>

<span class="ce-badge ce-status--done">Implementado</span> Tudo nesta página. Mudanças previstas — entradas categorizadas — estão no [Roadmap](../product/roadmap.md#verificacao-de-escopo).

```mermaid
flowchart TD
    R["POST /gen_statement<br/><small>cria a execução</small>"] --> S1

    S1["1 · statement<br/><small>LLM</small>"] -->|statement.json| S2["2 · code<br/><small>LLM</small>"]
    S2 -->|solution.c| SC["2b · scope<br/><small>tree-sitter-c</small>"]
    SC -->|scope.json| S3["3 · inputs<br/><small>LLM</small>"]
    S3 -->|inputs.json| S4["4 · testcases<br/><small>gcc + execução</small>"]
    S4 -->|testcases.json| S5["5 · export<br/><small>templates</small>"]
    S5 --> X["XML na resposta<br/><small>nenhum arquivo</small>"]

    style S4 stroke-width:3px
```

| # | Endpoint | Módulo | Depende de | Produz |
| --- | --- | --- | --- | --- |
| 1 | `POST /gen_statement` | `generation/statement.py` | Modelo | `statement.json` |
| 2 | `POST /gen_code` | `generation/codegen.py` | Modelo | `solution.c` |
| 2b | `POST /check_scope` | `generation/scope.py` | `tree-sitter-c` | `scope.json` |
| 3 | `POST /gen_inputs` | `generation/inputs.py` | Modelo | `inputs.json` |
| 4 | `POST /gen_testcases` | `generation/testcases.py` | `gcc` | `solution`, `testcases.json` |
| 5 | `POST /export_moodle_xml_question` | `export/moodle.py` | aprovação, para o XML | conclui a execução; o XML só de questão `APROVADA` |

`POST /create_question` roda todas em ordem (`generation/pipeline.py`). Nele e no job, a etapa 5 só conclui a execução e não monta XML: a questão termina `GERADA`, e só uma `APROVADA` vira XML ([ADR-0024](../adr/0024-only-approved-questions-become-xml.md)). `POST /api/v1/questions` também, mas fora do pedido, como um job — ver [Geração em segundo plano](#geracao-em-segundo-plano).

## 1 · Enunciado

Cria a execução (a resposta traz o `run_id`) e gera o enunciado. As restrições são três listas de estruturas (`required`, `allowed`, `forbidden`, ver [API](../reference/api.md#post-gen_statement)), e o prompt as diz como estão: `describe_structures()` (`prompts.py`) escreve uma linha por lista não vazia, cada estrutura com o que ela significa em C (`STRUCTURE_MEANING`):

| Lista | Linha no prompt |
| --- | --- |
| `required` | `DEVE usar cada uma destas estruturas: for (laço for); …` |
| `forbidden` | `NÃO PODE usar nenhuma destas estruturas: vetor (vetores …); …` |
| `allowed` | `PODE usar, se ajudar: funcao (funções além da main); …` |
| `difficulty` | `A questão deve ser de nivel …` (conjunto fechado; valor fora dele é `422`) |

**Estrutura não marcada é livre**: nenhuma linha fala dela e a etapa 2b não a julga. As mesmas linhas vão para o prompt da solução (etapa 2), então enunciado, solução e verificação seguem as mesmas regras. Até a versão `2026-09-18.1` o prompt falava em cinco booleanos: uma estrutura só permitida virava `DEVE`, e laços, funções e vetores não citados ficavam proibidos por padrão, sem o professor ver ([ADR-0025](../adr/0025-structure-rules-stated-as-lists.md)).

O prompt pede blocos `[Título]`, `[Descrição]`, `[Entradas]`, `[Saídas]`, sem exemplos, sem markdown e sem acentos (o texto acaba em arquivos lidos por código C). `parse_statement` abre um bloco a cada linha `[…]`; o título é a primeira linha não vazia.

!!! warning "Falha silenciosa"
    Se o modelo ignorar os blocos, o texto inteiro vira corpo e a primeira linha vira título. Resposta `200`, questão com aparência estranha. Por isso `parse_statement` tem testes.

## 2 · Solução

Recebe o enunciado **e as restrições de `meta.json`** e pede C puro, que lê de `stdin` sem imprimir mensagens. `strip_code_fences` remove uma cerca ` ```c ` se o modelo a incluir apesar da instrução — era a causa mais comum de falha de compilação.

O prompt traz as mesmas linhas de estruturas do enunciado (`describe_structures`), que são as listas que a etapa 2b vai conferir. Até a versão `2026-09-18.1` ele não recebia restrição nenhuma e mandava "use function for input"; com funções proibidas pelo padrão de então, quase toda solução violava o escopo, e a regeração repetia o erro. Para o pedido "só `for` obrigatório, nível médio", enunciado e solução gerados de ponta a ponta: 0 de 3 dentro do escopo com os prompts antigos, 3 de 3 com `2026-12-03.1`.

A etapa seguinte, 2b, confere se a solução respeitou as estruturas pedidas.

## 2b · Verificação de escopo {#2b-verificacao-de-escopo}

**Não fala com o modelo nem compila.** `generation/scope.py` lê `solution.c` e as restrições de `meta.json`, e `codeexpert/analysis/` monta a árvore sintática com `tree-sitter-c`. Cada estrutura do vocabulário (`CStructure`) é reconhecida pelo **tipo do nó**, nunca pelo texto: comentário, string e identificador são nós próprios, então o `for` de `/* for */`, de `"for"` ou de `format` nunca é um `for_statement`. A decisão e as alternativas (regex, `pycparser`, clang) estão no [ADR-0022](../adr/0022-scope-check-with-tree-sitter-c.md).

| Estrutura | Reconhecida por |
| --- | --- |
| `if`, `else`, `ternario`, `switch`, `for`, `while`, `do-while`, `break`, `continue`, `goto` | O nó da instrução (`do … while` não conta também como `while`) |
| `struct`, `typedef`, `enum` | O nó da declaração |
| `ponteiro` | Um ponteiro **declarado**. O `&x` de um `scanf` não conta |
| `vetor`, `matriz`, `string` | Uma declaração de array: uma dimensão é `vetor`, duas ou mais é `matriz`; de `char` é `string` (e `char nomes[5][50]` é `vetor` de `string`) |
| `funcao` | Uma função definida que não seja `main` |
| `passagem por referencia` | Um parâmetro ponteiro numa função que não seja `main` |
| `recursao` | Uma chamada que fecha um ciclo entre as funções definidas no arquivo, mútua inclusive |
| `alocacao dinamica` | Chamada a `malloc`, `calloc`, `realloc` ou `free` |
| `arquivos` | Chamada a `fopen`, `freopen` ou `tmpfile`, ou o tipo `FILE` |
| `math.h`, `string.h`, `stdlib.h` | O `#include` do cabeçalho |

O veredito (`ScopeVerdict`) vai para `scope.json`:

```json
{
  "analyzer": "tree-sitter-c 0.24.2",
  "detected": { "for": [4] },
  "checks": [
    { "structure": "if", "rule": "required", "satisfied": false, "lines": [] },
    { "structure": "for", "rule": "forbidden", "satisfied": false, "lines": [4] }
  ],
  "syntax_errors": false,
  "satisfied": false
}
```

Só `required` (tem de aparecer) e `forbidden` (não pode aparecer) viram `checks`; uma estrutura `allowed` não tem o que violar. Entram também os grupos que o pedido não citou e que `Constraints` guardou proibidos ([ADR-0020](../adr/0020-named-structure-constraints.md)): o prompt pediu ao modelo que não os usasse. Estruturas fora das listas aparecem só em `detected`. As linhas começam em 1.

!!! warning "Registrado, ainda não aplicado"
    Uma violação gera o código de novo, até `CODEEXPERT_SCOPE_MAX_REGENERATIONS` vezes (padrão 2), com o mesmo prompt. Cada solução julgada fica em `meta.json → scope_attempts`, com o custo em chamadas e tokens da chamada que a produziu (só a etapa `code` mede custo). Esgotadas as tentativas a questão vai para `FALHOU_VERIFICACAO` com o motivo e o job termina `FALHOU`; nunca chega a `GERADA`. O veredito da última tentativa é mostrado na revisão (`constraints` em [`GET /api/v1/questions/{id}`](../reference/api.md#get-api-v1-question)). Ver [ADR-0023](../adr/0023-regenerate-on-scope-violation.md).

!!! warning "Limitações"
    - O corpo de uma macro é texto opaco para o parser: um `for` escondido num `#define` não é visto. É falso negativo, nunca falso positivo.
    - Código com erro de sintaxe ainda é analisado — o `tree-sitter` recupera e segue — e `syntax_errors` fica `true`. Quem recusa o código é a compilação, na etapa 4.
    - Um parâmetro array (`int v[]`) não conta como passagem por referência; incluir `<stdlib.h>` conta como usá-la.
    - Questões geradas antes desta etapa não têm `scope.json`, e `constraints` vem `[]`.

## 3 · Entradas

Recebe o enunciado **e** a solução (para acertar o formato dos `scanf`) e pede `qty` entradas como array JSON de strings. `parse_inputs` tenta, em ordem:

1. JSON válido que seja uma lista;
2. uma linha entre colchetes que não é JSON válido;
3. uma entrada por linha, ignorando cercas de markdown.

A lista é cortada em `qty`, mas o modelo pode devolver menos. Lista vazia é válida: o programa não lê nada. O prompt pede "casos-limite e casos normais", mas a categoria não é guardada.

## 4 · Casos de teste {#4-casos-de-teste}

**A única etapa que não fala com o modelo.** Compila e executa.

```mermaid
flowchart LR
    C["solution.c"] --> G["gcc -std=c11 -Wall -Wextra -O1"]
    G -->|falha| E["422 com o stderr do compilador"]
    G -->|sucesso| B["binário"]
    I["inputs.json"] --> R["executar, uma vez por entrada"]
    B --> R
    R --> T["testcases.json<br/><small>stdout real = saída esperada</small>"]
```

| Limite | Padrão | Variável |
| --- | --- | --- |
| Tempo de compilação | 20 s | `CODEEXPERT_COMPILE_TIMEOUT_SECONDS` |
| Tempo de cada execução | 5 s | `CODEEXPERT_RUN_TIMEOUT_SECONDS` |
| Saída capturada por execução | 64 KiB (excedente é truncado) | `CODEEXPERT_RUN_MAX_OUTPUT_BYTES` |

Cada execução roda no próprio grupo de processos; ao estourar o tempo, o grupo inteiro recebe `SIGKILL` e a etapa responde `422` dizendo qual entrada não terminou.

!!! danger "Limitado não é isolado"
    Não há limite de memória, de número de processos, de rede nem de sistema de arquivos. O binário roda com as permissões de quem iniciou o servidor. `CodeRunner` é um protocolo justamente para que um sandbox entre no lugar de `LocalGccRunner` sem mudar o pipeline ([ADR-0004](../adr/0004-execution-behind-a-runner-protocol.md)).

## 5 · Exportação Moodle XML {#5-exportacao-moodle-xml}

**Só o aprovado vira XML** (G3-4). `export_questions` recusa com `NotApprovedError` (`409`) qualquer questão que não esteja `APROVADA`, citando todas as recusadas com o estado de cada uma, e não monta nada. A recusa fica no exportador, não nas rotas, para que nenhum caminho até o XML possa esquecê-la ([ADR-0024](../adr/0024-only-approved-questions-become-xml.md)).

Três templates em `backend/src/codeexpert/export/templates/`, lidos via `importlib.resources`:

| Template | Papel |
| --- | --- |
| `questionnaire.xml` | O envelope `<quiz>` |
| `question.xml` | Uma questão `type="coderunner"` |
| `case.xml` | Um `<testcase>` |

| Marcador | Substituído por |
| --- | --- |
| `Macro_QuestionNumber` | Posição da questão na lista exportada, a partir de 1 |
| `Macro_QuestionName` | Título, escapado |
| `Macro_QuestionTextinHTML` | Enunciado escapado, `\n` → `<br>`, dentro de CDATA |
| `Macro_Answer` | Código C dentro de CDATA; um `]]>` literal é neutralizado |
| `Macro_CoderunnerType` | `c_program` |
| `Macro_Hidden` | `0` |
| `Macro_TestCases` | Os `<testcase>` concatenados |
| `Macro_Tags` | `Gerado por IA`, a dificuldade e `Revisado` — verdadeiro, porque só questão aprovada chega aqui |
| `Macro_StdIn`, `Macro_OutputExpected` | Entrada e saída, com `strip()` e escape XML |
| `Macro_UseAsExample` | `"1"` nos casos `publico`, `"0"` nos `privado` ([rótulos dos casos](../reference/api.md#rotulos-dos-casos)) |
| `Macro_Display` | `SHOW` nos casos `publico`, `HIDE` nos `privado`: o aluno vê só se passou |

**Função pura, sem arquivo compartilhado.** O XML é montado em memória e devolvido; nada é lido nem gravado fora da execução. A interface, em `codeexpert.export`, é pensada para ser reutilizada pela exportação de uma seleção (G1-6):

```python
@dataclass(frozen=True)
class ExportQuestion:          # o que o XML de uma questão precisa, e só isso
    statement: Statement
    code: str
    testcases: tuple[TestCase, ...]  # com categoria e visibilidade
    metadata: RunMetadata      # a dificuldade, para as tags
    state: QuestionState       # só APROVADA é exportada

def read_question(workspace: RunWorkspace) -> ExportQuestion: ...
def read_questions(workspaces, state_of=...) -> list[ExportQuestion]: ...
def export_questions(questions: Sequence[ExportQuestion]) -> str: ...
def export_run(workspace: RunWorkspace) -> ExportResult: ...  # a etapa 5 pela rota RPC
```

| Função | Faz | Não faz |
| --- | --- | --- |
| `export_questions` | Recusa (`NotApprovedError`) se alguma questão não está `APROVADA`. Senão, devolve um `<quiz>` com as questões na ordem recebida, numeradas 1, 2, 3… pela posição na lista. A mesma lista dá sempre o mesmo XML. Lista vazia é `ValueError` | Ler ou gravar arquivo, consultar o store |
| `read_question` | Lê `statement.json`, `solution.c`, `testcases.json`, `meta.json` e o estado da execução. Artefato ausente é `MissingArtefactError` (`409`) | Recusar: quem recusa é `export_questions` |
| `read_questions` | Julga os estados **antes** de ler qualquer artefato e recusa citando todas as não aprovadas; só então lê cada uma. `state_of` diz como ler o estado (a API passa o mesmo que a biblioteca mostra) | — |
| `export_run` | A etapa 5 de `/export_moodle_xml_question`: lê a execução (artefato ausente = `409`, e ela continua rascunho), marca como concluída e só então exporta, recusando se não estiver aprovada | Gravar o XML. Chamar de novo devolve o mesmo XML |

Uma seleção é `export_questions(read_questions(selecionadas))`: a numeração sai da ordem da lista, não de um arquivo pré-existente.

```mermaid
flowchart LR
    A["Execução 1"] -->|etapa 5| F1["&lt;quiz&gt;<br/>questão 1<br/>&lt;/quiz&gt;"]
    B["Execução 2"] -->|etapa 5| F2["&lt;quiz&gt;<br/>questão 1<br/>&lt;/quiz&gt;"]
```

Duas exportações ao mesmo tempo não interferem: não há estado compartilhado. Até o G1-8 (#43), a etapa 5 lia `var/questions/Moodle_Questionnaire.xml` inteiro, contava as questões para se numerar e reescrevia o arquivo — com mais de um worker, uma questão sumia sem erro.

Limitações atuais: só C (`c_program` fixo), sem categoria de banco de questões, `generalfeedback` vazio. A visibilidade padrão de um caso é por posição até o professor mudá-la; a categoria do caso ainda não muda nada no XML (pesos ficam para depois).

## Geração em segundo plano {#geracao-em-segundo-plano}

`POST /api/v1/questions` responde `202` antes de qualquer etapa e enfileira `run_generation` (`generation/job.py`) numa `BackgroundTask` do FastAPI, no mesmo processo da API. O estado do job fica no store, ao lado do estado da questão e independente dele: colunas `runs.job_*` no Postgres, arquivo `.job` no backend local. A decisão e as alternativas estão no [ADR-0017](../adr/0017-resumable-generation-job.md).

```mermaid
stateDiagram-v2
    [*] --> EM_ANDAMENTO: POST /api/v1/questions
    EM_ANDAMENTO --> CONCLUIDO: etapa 5 conclui
    EM_ANDAMENTO --> FALHOU: uma etapa levanta erro
    EM_ANDAMENTO --> INTERROMPIDO: o servidor reinicia no meio
    INTERROMPIDO --> EM_ANDAMENTO: POST /resume
    CONCLUIDO --> [*]
    FALHOU --> [*]
```

**Persistência.** O registro é gravado antes do `draft.json`, então uma questão nunca aparece sem job. Antes de cada etapa o job grava `EM_ANDAMENTO` com o nome dela (`statement`, `code`, `scope`, `inputs`, `testcases`, `export`); ao fim, `CONCLUIDO`. É isso que `/generation` lê para a tela de progresso. `completed_steps` conta cinco etapas, sem a `scope`: ela leva milissegundos e a tela de progresso não tem lugar para ela.

**Falhas.** Qualquer exceção numa etapa vira `FALHOU`, com a etapa, um motivo em português para o professor e o nome da classe da exceção. O texto da exceção (saída do compilador, corpo do provedor) fica só no log do servidor, com o `run_id`. Um job `FALHOU` não se retoma: gera-se a questão de novo.

**Interrupção.** Um processo que morre não passa por `except` nenhum: o registro fica `EM_ANDAMENTO`. Na inicialização seguinte, o *lifespan* do app chama `interrupt_running_jobs()`, que passa todo job `EM_ANDAMENTO` para `INTERROMPIDO` mantendo a etapa: naquele instante nenhum job pode estar rodando neste processo. Se o store não responder, o erro vai para o log e o servidor sobe assim mesmo.

**Retomada.** `POST /api/v1/questions/{id}/resume` troca `INTERROMPIDO` por `EM_ANDAMENTO` num *compare-and-set* (dois cliques iniciam um job só) e roda o mesmo `run_generation`. Ele pula as etapas que `meta.json → steps` registra, do início até a primeira lacuna, e roda dali em diante. Nenhuma chamada ao modelo já registrada se repete; os testes conferem isso contando as chamadas ao `FakeLLM`. A retomada é sempre pedida por uma pessoa, nunca automática na inicialização.

!!! warning "Limitações"
    - A varredura na inicialização supõe **um processo só** da API, que é o que roda em produção. Um segundo processo subindo marcaria como interrompidos os jobs vivos do primeiro.
    - Uma etapa que gravou o artefato e morreu antes de se registrar em `meta.json` roda de novo na retomada: no máximo uma chamada repetida.
    - A exportação acrescenta ao arquivo XML compartilhado antes de concluir a execução; uma queda entre as duas coisas exporta a questão duas vezes. O G1-8 remove o arquivo.
    - Um job interrompido antes da chegada da etapa `scope` e retomado depois, já passado de `code`, roda `inputs` de novo: uma chamada ao modelo, uma vez.
    - Execuções anteriores a esta mudança não têm registro de job. Uma inacabada aparece como `INTERROMPIDO` e pode ser retomada; uma que tinha `failure.json` aparece como `FALHOU`.

## Cliente do modelo

`llm/client.py` é o único lugar que fala com um provedor:

```python
class LLMClient(Protocol):
    def complete(self, *, system: str, user: str, temperature: float = 0.7) -> str: ...
```

`OpenAIChatClient` faz `POST {CODEEXPERT_LLM_BASE_URL}/chat/completions` com `model`, uma mensagem `system`, uma `user` e `temperature`. A resposta é reduzida a `choices[0].message.content.strip()`; outro formato vira `LLMError` (`502`).

```mermaid
sequenceDiagram
    autonumber
    participant E as etapa
    participant C as OpenAIChatClient
    participant P as provedor

    E->>C: complete(system, user)
    C->>P: POST /chat/completions
    alt 200
        P-->>C: choices[0].message.content
        C-->>E: texto
    else 408, 409, 429, 5xx ou erro de rede
        P-->>C: erro
        Note over C: espera 1 s, 2 s, 4 s… entre tentativas,<br/>até CODEEXPERT_LLM_MAX_RETRIES (padrão 3)
        C-->>E: LLMError → 502
    else 401, 403, 404, 422…
        P-->>C: erro
        C-->>E: LLMError imediato → 502
    end
```

Com os padrões (3 tentativas, 60 s de timeout), uma etapa pode levar cerca de três minutos no pior caso. Uma questão completa faz **três** chamadas ao modelo. Não há cache, contagem de tokens nem teto de gasto.

**Trocar de provedor:** qualquer serviço com `/chat/completions` no formato OpenAI funciona só com `.env`. Um modelo local é a forma barata de exercitar o formato das respostas ao mexer em prompts:

```bash title=".env — Ollama local"
CODEEXPERT_LLM_BASE_URL=http://127.0.0.1:11434/v1
CODEEXPERT_LLM_MODEL=qwen2.5-coder
CODEEXPERT_LLM_API_KEY=nao-usada-mas-obrigatoria
```

Para um provedor com outra API, escreve-se uma classe que satisfaça `LLMClient` e ela é escolhida em `get_llm_client()`.

## Prompts

Todos em `generation/prompts.py`. O enunciado é pedido em português; código e entradas, em inglês.

| Prompt pede | Parser que depende disso |
| --- | --- |
| Layout em `[blocos]` | `statement.py::parse_statement` |
| Array JSON de strings | `inputs.py::parse_inputs` |
| C puro, sem markdown | `codegen.py::strip_code_fences` |

Mudar a forma do que o prompt pede exige mudar o parser correspondente — os dois falham em silêncio. Todo prompt alterado exige incrementar a entrada em `PROMPT_VERSIONS` no mesmo commit (a versão vai para o `meta.json`) e revisão humana. Regras completas em [`.agents/rules/prompts.md`](https://github.com/TUTOR-IA-Makers/tutor-ia/blob/main/.agents/rules/prompts.md).
