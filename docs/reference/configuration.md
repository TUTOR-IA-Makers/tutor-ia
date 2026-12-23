# Comandos e configuração

<p class="lead">Todos os comandos do <code>Makefile</code> e todas as variáveis de ambiente que a aplicação lê.</p>

## Comandos

O `Makefile` só chama os scripts em `scripts/`, então pessoas, agentes e CI rodam exatamente a mesma coisa. `make` sem argumento lista os alvos.

| Comando | O que faz | Script |
| --- | --- | --- |
| `make setup` | Cria `.venv`, instala o pacote editável com extras `dev` e `docs`, copia `.env.example` para `.env` se não existir, avisa se falta `gcc`. Pode rodar de novo | `scripts/dev-setup.sh` |
| `make run` | API com recarga automática em <http://127.0.0.1:8000> | — |
| `make check` | **O gate.** Mesmo script do CI — ver [Harness](harness.md#o-gate) | `scripts/check.sh` |
| `make check-fast` | O gate sem o build da documentação | `scripts/check.sh --fast` |
| `make fix` | `ruff check --fix` e `ruff format` em `src`, `tests` e `main.py` | `scripts/fix.sh` |
| `make test` | `pytest` com cobertura | — |
| `make docs` | Este site em <http://127.0.0.1:8001>, com recarga | — |
| `make task T=feat I=42 S=slug` | Cria a branch `feat/42-slug` a partir de `main` atualizada e o arquivo `.agents/tasks/42-slug.md` | `scripts/new-task.sh` |
| `make front-install` | `npm ci` em `frontend/`, a partir do `package-lock.json` | — |
| `make front-dev` | Vite em <http://127.0.0.1:5173>, com proxy de `/api`, `/health`, `/docs` e `/openapi.json` para a API do `make run` | — |
| `make front-build` | Build de produção em `frontend/dist` | — |
| `make front-check` | Gate do front-end, também chamado pelo `make check` | `scripts/front-check.sh` |
| `make front-e2e` | Playwright com axe-core contra o build de produção, em 1280px e 320px | — |
| `make extension SITE=https://…` | Gera a extensão do Aprender 3 em `extension/dist/`, ligada ao domínio dado | `extension/scripts/build.mjs` |
| `make extension-dev` | A mesma extensão, ligada só ao Vite e ao `make run` locais | `extension/scripts/build.mjs` |
| `make extension-test` | Testes da extensão com `node --test`, também chamados pelo `make check` | `extension/test/` |
| `make clean` | Apaga `backend/var/`, `.dist/`, caches de ferramentas, `__pycache__` e as saídas de build e teste do front-end | — |

Outras formas de iniciar a API, sem recarga: `backend/.venv/bin/codeexpert`, `python -m codeexpert` ou `python main.py` (dentro de `backend/`) — as três escutam em `0.0.0.0:8000`. Em container: [Rodar com Docker](../guides/docker.md).

## Variáveis de ambiente {#variaveis-de-ambiente}

Lidas por `Settings` em `backend/src/codeexpert/settings.py`, com prefixo `CODEEXPERT_`. Em desenvolvimento vêm de `backend/.env` (criado por `make setup`; caminhos relativos como `var/` também valem a partir de `backend/`); variáveis do ambiente real têm precedência sobre ele, que é como CI e containers configuram o serviço. A imagem Docker não contém `.env`: as variáveis chegam pelo `docker run` ([Rodar com Docker](../guides/docker.md#subir-o-container)).

| Variável | Padrão | O que controla |
| --- | --- | --- |
| `CODEEXPERT_LLM_API_KEY` | *(vazia)* | Chave do provedor. Sem ela o servidor sobe, mas as etapas 1–3 respondem `503` |
| `CODEEXPERT_LLM_MODEL` | `gpt-4o-mini` | Campo `model` de cada chamada |
| `CODEEXPERT_LLM_BASE_URL` | `https://api.openai.com/v1` | Provedor. Qualquer API `/chat/completions` compatível com OpenAI |
| `CODEEXPERT_LLM_TIMEOUT_SECONDS` | `60` | Timeout por chamada ao modelo |
| `CODEEXPERT_LLM_MAX_RETRIES` | `3` | Tentativas em erros transitórios (1 a 10) |
| `CODEEXPERT_SCOPE_MAX_REGENERATIONS` | `2` | Quantas vezes a solução que viola as restrições é gerada de novo antes de a questão falhar (0 a 5; `0` desliga). [ADR-0023](../adr/0023-regenerate-on-scope-violation.md) |
| `CODEEXPERT_COMMIT_SHA` | *(vazia)* | Commit devolvido em `GET /health` como `commit`. O [workflow de deploy](../guides/deploy.md) define o commit publicado; fora dele fica `null` |
| `CODEEXPERT_FRONTEND_DIR` | *(vazia)* | Pasta com o build do front-end (`frontend/dist`). Definida, a API serve `/`, as rotas da SPA e `/assets`; caminhos sob `/api/` nunca caem na SPA. Sem `index.html` a API não sobe. A imagem Docker define `/app/frontend`; vazia, `/` redireciona para `/docs` |
| `CODEEXPERT_STORE_BACKEND` | `local` | Onde os artefatos de uma execução ficam: `local` (disco) ou `postgres` ([ADR-0012](../adr/0012-artifact-store-in-postgres.md)) |
| `CODEEXPERT_DATABASE_URL` | *(vazia)* | Conexão do Postgres, obrigatória com `postgres`. Tem senha: trate como segredo, também aceita `/run/secrets/codeexpert_database_url` |
| `CODEEXPERT_SESSION_COOKIE_SECURE` | `true` | Marca o cookie de sessão como `Secure`. Desligue só para testar por http num host que não seja `localhost` ou `127.0.0.1` ([ADR-0021](../adr/0021-accounts-sessions-and-question-ownership.md)) |
| `CODEEXPERT_SESSION_TTL_HOURS` | `168` | Validade da sessão em horas (7 dias) |
| `CODEEXPERT_TEST_RUN_HOURLY_LIMIT` | `30` | Pedidos por hora, por professor, que compilam e rodam o código de uma questão (executar casos, incluir caso, editar entrada ou solução, remover caso). Acima disso, `429` com `Retry-After` ([ADR-0030](../adr/0030-teacher-reruns-use-the-configured-runner-with-an-hourly-limit.md)) |
| `CODEEXPERT_DAILY_GENERATION_LIMIT` | `0` | Gerações que cada professor pode iniciar em 24 horas. Acima disso a API responde `429` com `Retry-After`. `0` desliga o limite, e é o padrão por enquanto (#88) |
| `CODEEXPERT_WORKSPACE_ROOT` | `var/runs` | Diretórios das execuções, quando o backend é `local` |
| `CODEEXPERT_COMPILE_TIMEOUT_SECONDS` | `20` | Timeout da compilação |
| `CODEEXPERT_RUN_TIMEOUT_SECONDS` | `5` | Timeout de **cada** execução do binário |
| `CODEEXPERT_RUN_MAX_OUTPUT_BYTES` | `65536` | Saída capturada por execução; o excedente é truncado |
| `CODEEXPERT_EXECUTION_BACKEND` | `local` | Onde o código C roda: `local` (o `gcc` do container) ou `judge0` (o sandbox em outra máquina). Vale para a geração e para os envios de aluno ([ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md)) |
| `CODEEXPERT_JUDGE0_URL` | *(vazia)* | Endereço do Judge0, obrigatório com `judge0`, por exemplo `http://10.0.0.5:2358` ([Sandbox Judge0](../guides/sandbox.md)) |
| `CODEEXPERT_JUDGE0_AUTH_TOKEN` | *(vazia)* | O `AUTHN_TOKEN` do Judge0, enviado como `X-Auth-Token`. Segredo: também aceita `/run/secrets/codeexpert_judge0_auth_token` |
| `CODEEXPERT_JUDGE0_LANGUAGE_ID` | `50` | Linguagem no Judge0. `50` é C (GCC 9.2.0) no Judge0 CE 1.13 |
| `CODEEXPERT_JUDGE0_MEMORY_LIMIT_KB` | `128000` | Memória por execução no sandbox |
| `CODEEXPERT_JUDGE0_TIMEOUT_SECONDS` | `30` | Quanto a API espera a resposta do Judge0 por chamada |
| `CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE` | `false` | Com `local`, envios de aluno dão `503` a menos que isto seja `true`. **Só para desenvolvimento**: com alunos reais, use o sandbox |
| `CODEEXPERT_SUBMISSION_MAX_BYTES` | `65536` | Tamanho máximo do código enviado; acima disso, `413` |
| `CODEEXPERT_SUBMISSION_HOURLY_LIMIT` | `30` | Envios por aluno e atividade em qualquer hora; acima disso, `429` com `Retry-After` |
| `CODEEXPERT_SUBMISSION_RETENTION_DAYS` | `365` | Depois de quantos dias os envios são apagados. A limpeza roda quando o servidor sobe e depois a cada 24 horas (LGPD) |
| `CODEEXPERT_MATERIAL_MAX_BYTES` | `20971520` | Tamanho máximo de um arquivo de material (slides, PDF), 20 MiB; acima disso, `413`. Ver [ADR-0028](../adr/0028-lists-and-uploaded-materials.md) |

Caminhos relativos são resolvidos a partir do diretório onde o servidor foi iniciado.

### Front-end

Lidas pelo Vite no build e no `make front-dev`, a partir de `frontend/.env.local` (ignorado pelo Git; modelo em `frontend/.env.example`). Só variáveis com prefixo `VITE_PUBLIC_` chegam ao navegador, então nenhuma delas pode ser segredo.

| Variável | Padrão | O que controla |
| --- | --- | --- |
| `VITE_PUBLIC_API_MODE` | `mock` no `make front-dev`, `http` no build | `mock` usa dados simulados em memória; `http` chama a API real. O build só usa `mock` quando pedido explicitamente, como faz o `make front-e2e` |
| `VITE_PUBLIC_API_BASE_URL` | `/api/v1` | Prefixo das rotas da API no modo `http`. É o prefixo que o backend usa |

!!! warning "Nome errado é ignorado sem aviso"
    Variáveis desconhecidas são aceitas em silêncio: `CODEEXPERT_LLM_MODELO=...` não faz nada. Confira o que está em uso com `curl http://127.0.0.1:8000/config`.

**Trocar de provedor** (Ollama, vLLM, LM Studio): mude `CODEEXPERT_LLM_BASE_URL` e `CODEEXPERT_LLM_MODEL`; a chave continua obrigatória mesmo que o provedor a ignore. Exemplo em [Pipeline § Cliente do modelo](../architecture/pipeline.md#cliente-do-modelo).

**Aplicar mudanças no `.env`** sem reiniciar: chame `GET /config` duas vezes — a segunda resposta já mostra os valores novos. Com `make run`, editar qualquer `.py` também reinicia o processo.

## Segredos

- `.env` está no `.gitignore`; `.env.example` só tem valores falsos (`sk-XXXX…`).
- A chave é um `SecretStr`: não aparece em `repr`. Se o provedor devolver a chave no corpo de um erro, o cliente a troca por `[redacted]` antes de registrar o erro no log e de devolvê-lo em `detail`. Os testes em `tests/integration/test_secret_leaks.py` falham se a chave, ou qualquer trecho de 10 caracteres dela, aparecer no log ou na resposta de um erro de geração ou de `GET /config?verify=true`.
- `make check` recusa arquivos versionados com formato de chave (`sk-…` longo, `AIza…`, chave privada PEM) e qualquer coisa versionada em `var/`, `cache/`, `Questions/`, `.env` ou `config/LLM_Config.txt`.
- **Se uma chave vazar:** revogue e gere outra primeiro; depois reescreva o histórico.

### Segredos em arquivo {#segredos-em-arquivo}

Qualquer variável da tabela acima também pode vir de um arquivo em `/run/secrets`, que é onde o Docker Compose monta seus `secrets`. O nome do arquivo é o nome da variável em minúsculas, e o conteúdo é o valor; espaços e quebra de linha no fim são descartados:

```text
/run/secrets/codeexpert_llm_api_key     →  CODEEXPERT_LLM_API_KEY
```

A ordem de precedência é: variável de ambiente, depois `.env`, depois o arquivo, depois o padrão. O arquivo só é lido quando nenhuma das duas primeiras fontes define a variável. Se `/run/secrets` não existe, como num notebook ou no CI, essa fonte é ignorada e nada muda em relação ao `.env`.

É assim que a chave chega ao container sem virar variável de ambiente, e por isso não aparece em `docker inspect` nem em `/proc/1/environ`. Na VPS, `deploy/compose.yaml` monta assim a chave e a URL do banco ([Deploy](../guides/deploy.md#na-vps)), <span class="ce-badge ce-status--wip">Em desenvolvimento</span>.

## Portas e caminhos

| O quê | Onde |
| --- | --- |
| API | `127.0.0.1:8000` (`make run`) |
| API em container | `127.0.0.1:8000` (`docker run -p 8000:8000`) |
| Documentação local | `127.0.0.1:8001` (`make docs`) |
| Build da documentação | `.dist/site/` |
| Artefatos de execução | `var/runs/<run_id>/` |

`var/` e `.dist/` são ignorados pelo Git. Se `git status` ficar sujo depois de rodar a aplicação, é bug.
