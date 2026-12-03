# Arquitetura

<p class="lead">Como o sistema funciona hoje, segundo o código de <code>main</code>. Um único processo FastAPI encadeia cinco etapas; cada etapa lê e escreve arquivos no diretório da execução. Não há banco, fila, front-end nem autenticação.</p>

!!! info "Esta página descreve o presente"
    A arquitetura prevista para 30/11 está em [Roadmap](../product/roadmap.md#arquitetura-esperada-em-3011). A da plataforma completa, em [Arquitetura-alvo (SAD)](../product/target-architecture.md).

## Componentes

```mermaid
flowchart TD
    Cliente["Cliente HTTP<br/><small>curl, Swagger UI</small>"]

    subgraph API["api/ — a única camada que conhece HTTP"]
        Rotas["routes/<br/><small>health.py, questions.py</small>"]
        Erros["errors.py<br/><small>exceção → status</small>"]
        Deps["deps.py<br/><small>injeta LLM, runner, settings</small>"]
    end

    subgraph GEN["generation/ — o pipeline"]
        S1["statement"] --> S2["codegen"] --> SC["scope"] --> S3["inputs"] --> S4["testcases"] --> S5["export"]
    end

    LLM["llm/<br/><small>chat completions</small>"]
    EXE["execution/<br/><small>gcc, com limites</small>"]
    ANA["analysis/<br/><small>tree-sitter-c</small>"]
    WS[("store/<br/><small>estado da execução: disco ou Postgres</small>")]

    Cliente --> Rotas
    Rotas --> GEN
    Erros -.-> Cliente
    Deps -.-> GEN

    S1 --> LLM
    S2 --> LLM
    S3 --> LLM
    SC --> ANA
    S4 --> EXE
    GEN <--> WS

    LLM -->|HTTPS| Fornecedor["Provedor compatível<br/>com OpenAI"]
    EXE -->|subprocess| GCC["gcc + binário"]
```

| Componente | Responsabilidade | Não faz |
| --- | --- | --- |
| `api/` | Valida o pedido, abre ou cria a execução, traduz exceções em status HTTP | Lógica de geração |
| `generation/` | As etapas e seu encadeamento (`pipeline.py`); todos os prompts (`prompts.py`) | HTTP, `subprocess` |
| `llm/` | Único ponto de contato com o provedor de modelos | Interpretar as respostas |
| `execution/` | Compilar e executar C com limites de tempo e de saída | Saber o que está compilando |
| `analysis/` | Ler a árvore sintática da solução e dizer que estruturas ela usa, e se respeitam as restrições ([ADR-0022](../adr/0022-scope-check-with-tree-sitter-c.md)) | Compilar, executar, ler ou gravar artefatos |
| `export/` | Renderizar o XML do CodeRunner a partir de três templates | Gerar conteúdo |
| `workspace.py` | Os artefatos de uma execução, lidos e gravados por um `ArtifactStore` | Saber onde eles ficam, ou o que cada arquivo significa |
| `store/` | Guardar os artefatos de uma execução: no disco (`LocalFilesystemStore`) ou no Postgres (`PostgresStore`) | Saber o que cada artefato significa |
| `domain.py`, `settings.py`, `errors.py` | Tipos, configuração e exceções | Qualquer efeito externo |

As etapas estão detalhadas em [Pipeline de geração](pipeline.md).

## Direção das dependências

```mermaid
flowchart LR
    API["api/"] --> GEN["generation/"]
    GEN --> LLM["llm/"]
    GEN --> EXE["execution/"]
    GEN --> EXP["export/"]
    GEN --> ANA["analysis/"]
    GEN --> WS["workspace.py"]
    LLM --> CORE["domain.py<br/>settings.py<br/>errors.py"]
    EXE --> CORE
    EXP --> CORE
    ANA --> CORE
    WS --> CORE
```

| Invariante | Por quê |
| --- | --- |
| Nada abaixo de `api/` importa FastAPI | Cada etapa continua chamável de um script, de um teste ou de um futuro worker |
| Nada fora de `llm/` chama um modelo | A suíte roda sem rede e sem chave; trocar de provedor não toca nas etapas |
| Nada fora de `execution/` chama `subprocess` | É onde um sandbox real entra — [ADR-0004](../adr/0004-execution-behind-a-runner-protocol.md) |

Nenhuma das três é verificada por ferramenta; quem garante é a revisão. `LLMClient` e `CodeRunner` são `Protocol`, injetados por `api/deps.py` — os testes trocam por `FakeLLM` e `FakeRunner`.

## Fluxo de dados

Nenhuma etapa passa dados para a seguinte em memória. Cada uma escreve um arquivo; a seguinte lê.

```mermaid
flowchart LR
    A["gen_statement"] -->|statement.json| B["gen_code"]
    B -->|solution.c| C["gen_inputs"]
    A -->|statement.json| C
    C -->|inputs.json| D["gen_testcases"]
    B -->|solution.c| D
    D -->|testcases.json| E["export"]
    A -->|statement.json| E
    B -->|solution.c| E
```

Consequências: o pipeline é **retomável** (edita-se um arquivo e roda-se só a etapa seguinte), **inspecionável** (cada resultado é um arquivo) e **ordenado** (chamar uma etapa sem o arquivo de entrada dá `409`). `POST /create_question` chama as mesmas funções em sequência, sem requisições HTTP internas.

## O diretório da execução {#o-diretorio-da-execucao}

!!! info "Onde os artefatos ficam"
    Os artefatos passam por um `ArtifactStore` ([ADR-0012](../adr/0012-artifact-store-in-postgres.md)).
    Com `CODEEXPERT_STORE_BACKEND=local` (o padrão) cada execução é o diretório abaixo, em `var/runs/`.
    Com `postgres` os mesmos arquivos viram linhas da tabela `run_artifacts`, com o mesmo nome. O
    `PostgresStore` existe no código e ainda **não está ligado em produção**: falta o serviço Postgres no
    Compose da VPS ([ADR-0011](../adr/0011-host-on-a-hostinger-vps.md)).

    Uma execução só vira questão quando a etapa 5 termina. Até lá é um rascunho: pode ser retomada pelo
    `run_id`, mas `GET /questions/{run_id}` responde `404`.

```text
var/runs/20260918T221305Z-1a2b3c4d/
├── meta.json        restrições pedidas, modelo e versão de prompt por etapa, reviewed
├── statement.json   {"name": ..., "statement": ...}
├── solution.c       a solução gerada
├── scope.json       o veredito da verificação de escopo
├── inputs.json      {"inputs": [...]}
└── testcases.json   {"testcases": [{"input": ..., "output": ...}]}
```

| Etapa | Lê | Escreve |
| --- | --- | --- |
| 1 `gen_statement` | — | `statement.json`, `meta.json` |
| 2 `gen_code` | `statement.json` | `solution.c` |
| 2b `check_scope` | `solution.c`, `meta.json` | `scope.json`, `meta.json` |
| 3 `gen_inputs` | `statement.json`, `solution.c` | `inputs.json` |
| 4 `gen_testcases` | `solution.c`, `inputs.json` | `testcases.json` |
| 5 `export_moodle_xml_question` | `statement.json`, `solution.c`, `testcases.json`, `meta.json` | nada — conclui a execução, e o XML vai na resposta só se a questão estiver `APROVADA` |

- **`run_id`** é `<timestamp UTC>-<8 hex>`, então `ls var/runs/` lista em ordem cronológica. O cliente envia o `run_id` e ele vira caminho no disco; `RunWorkspace.open()` valida o formato antes, e qualquer outra coisa (inclusive `../../etc`) é `404`.
- **Concorrência:** duas execuções escrevem em diretórios diferentes e não se misturam ([ADR-0003](../adr/0003-one-workspace-per-run.md)). A exportação também não compartilha nada: devolve o XML em vez de acrescentá-lo a um arquivo.
- **Rastreabilidade:** `meta.json` registra as restrições, e para cada etapa com prompt, o modelo e a versão (`PROMPT_VERSIONS`). Não registra tokens nem custo.
- **Rascunho em disco:** a etapa 4 grava o `.c` e o binário num diretório temporário do sistema e o apaga ao terminar, mesmo se falhar. É o único uso de disco do pipeline.
- **Limpeza:** nada é apagado automaticamente. `make clean` remove `var/` inteiro.

```json title="meta.json"
{
  "run_id": "20260918T221305Z-1a2b3c4d",
  "created_at": "2026-09-18T22:13:05.412Z",
  "constraints": { "required": [], "allowed": ["if", "else", "for", "while", "do-while"], "forbidden": ["vetor", "matriz", "..."], "difficulty": "facil", "axis": null },
  "input_quantity": 5,
  "steps": [
    { "step": "statement", "prompt_version": "2026-09-18.1", "model": "gpt-4o-mini", "finished_at": "..." },
    { "step": "testcases", "prompt_version": null, "model": null, "finished_at": "..." }
  ],
  "reviewed": false
}
```

## Erros

Os serviços levantam exceções de `errors.py`. Um único handler em `api/errors.py` procura a exceção na tabela `STATUS_BY_ERROR` e responde `{"detail": "..."}`. Nenhuma rota tem `try/except`.

```mermaid
flowchart LR
    S["etapa em generation/<br/><small>levanta MissingArtefactError</small>"] --> H["handler<br/><small>api/errors.py</small>"]
    H --> T["STATUS_BY_ERROR"]
    T --> R["409<br/>{ detail: ... }"]
    T -.->|não mapeada| L["500<br/><small>log com traceback</small>"]
```

A tabela completa de status está em [API § Erros](../reference/api.md#erros).

## Integrações externas

| Integração | Usada por | Se falhar |
| --- | --- | --- |
| Provedor de modelos (`/chat/completions` compatível com OpenAI) | Etapas 1, 2, 3 e `GET /config?verify=true` | Até `CODEEXPERT_LLM_MAX_RETRIES` tentativas em erros transitórios; depois `502` |
| `gcc` local | Etapa 4 | `422` com o `stderr` do compilador, ou avisando que o `gcc` não está no `PATH` |
| Sistema de arquivos local (`var/`) | Todas as etapas | Exceção não mapeada, `500` |

## O que não existe

| Aspecto | Hoje | Previsto até 30/11 |
| --- | --- | --- |
| Autenticação e autorização | Nenhuma. Todos os endpoints são públicos | Acesso por convite, cota por usuário — [G8](../product/roadmap.md#acesso-e-custo) |
| Banco de dados | Artefatos no Postgres ou em arquivos locais; [modelo estruturado](data-model.md) de questões, casos e execuções no Postgres | Versionamento e consultas da biblioteca — [G1](../product/roadmap.md#estado-da-geracao) |
| Front-end | SPA servida pela imagem da API, na mesma origem ([Rodar com Docker](../guides/docker.md)); Swagger UI em `/docs` | Interface do professor completa — [G4](../product/roadmap.md#interface-do-professor) |
| Processamento assíncrono | Só em `/api/v1`: a geração roda numa `BackgroundTask` com estado no banco e é retomável ([Geração em segundo plano](pipeline.md#geracao-em-segundo-plano)). As rotas RPC continuam síncronas: o pedido fica aberto até o fim | Fila externa fica para depois de 30/11 |
| Isolamento da execução | Limite de tempo e de saída; sem limite de memória, processos, rede ou sistema de arquivos | Continua assim; risco aceito e documentado — [G8-3](../product/roadmap.md#execucao-de-codigo) |
| Deploy | Nenhum em produção ainda. Roda com `make run` ou na [imagem Docker](../guides/docker.md); o [workflow de deploy](../guides/deploy.md) publica na VPS da Hostinger por SSH, mas ainda não rodou contra uma VPS | VPS da Hostinger com deploy contínuo — [G0-9](../product/roadmap.md#infraestrutura-e-deploy) |

!!! danger "Não exponha o serviço"
    Sem autenticação, qualquer máquina que alcance a porta gasta a chave de API e faz o servidor compilar e executar código. Rode em `127.0.0.1`.

## Entrega hoje

| O quê | Como |
| --- | --- |
| Aplicação | `make run` → `uvicorn codeexpert.api.app:app --reload --port 8000`. `python -m codeexpert` e `python main.py` também funcionam, sem reload e escutando em `0.0.0.0` (todas as interfaces) |
| CI | `.github/workflows/ci.yml` roda `./scripts/check.sh` em push para `main` e em todo PR, e valida título e corpo do PR |
| Documentação | `.github/workflows/docs.yml` constrói este site e publica no GitHub Pages a partir de `main` — ver [Documentação](../reference/docs.md#publicacao) |

As decisões por trás desta forma estão nas [ADRs](../adr/index.md).
