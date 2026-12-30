# Ensaio geral de 30/12

<p class="lead">Os doze critérios de entrega do Plano § 10, conferidos a partir de um clone limpo do <code>develop</code> (commit <code>bf50788</code>). Cada falha termina numa issue a abrir, com o texto pronto no fim da página.</p>

!!! info "O que este ensaio cobre"
    Os critérios estão no [Plano de entrega](plano-30-11.md), seção 10. Sete critérios foram conferidos no código e no repositório. Cinco dependem de fatos que só a equipe tem: a VPS no ar, um professor de fora usando sozinho, as questões aprovadas em produção e o custo registrado no provedor. Esses estão marcados como **Equipe**, com o que conferir.

## Resultado

| # | Critério | Resultado | Evidência |
| --- | --- | --- | --- |
| 1 | URL pública no ar | **Equipe** | O [guia de deploy](../guides/deploy.md) diz que nada rodou numa VPS, e `deploy/Caddyfile` fala da produção como se existisse. Conferir qual dos dois está certo e, se houver URL, as 72 horas de `GET /health` |
| 2 | O fluxo funciona sem nós | **Equipe** | O fluxo existe ponta a ponta (gerar, revisar, aprovar, baixar XML). Falta um professor convidado fazê-lo sozinho e importar no Moodle dele |
| 3 | Acervo catalogado | **Passa no repositório** | 160 questões em `data/catalog/questions`, 8 por eixo × nível nos quatro eixos, validadas por `make catalog`. A equipe confere se `make import-acervo` rodou no banco de produção |
| 4 | Questões geradas pelo fluxo | **Equipe** | Contar no banco de produção as questões `APROVADA` com pedido de geração (`draft.json`); as importadas do acervo não contam |
| 5 | Toda aprovada compila | **Passa por construção** | As duas rotas de aprovação passam por `Workspace.approve`, que exige o estado `GERADA`; ele só existe depois de compilar a solução e executá-la em cada entrada (`lifecycle.py`, `workspace.py`). Editar a solução recompila e recalcula as saídas. A equipe confere nos dados de produção com `POST .../test-runs` |
| 6 | Nenhuma aprovada viola o escopo | **Passa por construção** | `GERADA` também exige a verificação de escopo sem violação, com regeração até `CODEEXPERT_SCOPE_MAX_REGENERATIONS` e `FALHOU_VERIFICACAO` depois. Editar a solução verifica de novo |
| 7 | Nenhum falso positivo de escopo | **Passa** | `tests/unit/test_c_structures.py`: 50 testes, com oito casos adversariais (`for` em comentário de linha, de bloco e de várias linhas, em string, em char, em identificador, no formato do `printf`, em string com escape) e zero falsos positivos |
| 8 | O custo é conhecido | **Falha** | O `usage` do modelo só é gravado na etapa do código; as colunas `input_tokens`, `output_tokens` e `cost` existem no esquema e nunca são escritas. Não há custo por questão gerada nem por aprovada. Issue B |
| 9 | O acesso é controlado | **Falha** | As rotas RPC (`/create_question`, `/gen_*`, `/questions/{run_id}/approve`, `/export_moodle_xml_question`) respondem sem sessão; a aprovação aceita o nome do aprovador no corpo. O convite de professor só é conferido no formato. A cota diária vem desligada (`CODEEXPERT_DAILY_GENERATION_LIMIT=0`) e não há teto de custo. Issues A, C e D |
| 10 | O portão está verde | **Passa, com ressalva** | Clone limpo: `make setup`, `make front-install` e `make check` verdes. Front com 678 testes e 91% de cobertura de statements; extensão com 27 testes; doc em modo estrito. A ressalva: **o CI não roda o front**, porque não instala `node_modules` e o `check.sh` pula o front sem eles. Issue E |
| 11 | Nenhum segredo no repositório | **Passa, falta um arquivo** | O `check.sh` passa. Varredura dos 320 commits por padrões de chave (`sk-`, `AKIA`, `ghp_`, `github_pat_`, `xox`, chave privada): todos os achados são exemplos (`sk-XXXX…`) ou pedaço de nome de arquivo de fonte. O `.env.example` do commit `5414347` não pôde ser lido aqui; conferir com `git show 5414347:.env.example` |
| 12 | A documentação não mente | **Passa depois do PR da #80** | No `develop`, a página inicial ainda diz "sem interface, sem banco e sem autenticação", e o roadmap marca como planejadas histórias prontas. O PR da #80 corrige as duas e registra os furos de acesso |

O critério 2 continua sendo o que decide a entrega, e os critérios 8 e 9 são o que falta no código para ele valer com um professor de fora.

## Como repetir

```bash
git clone --branch develop https://github.com/TUTOR-IA-Makers/tutor-ia.git ensaio && cd ensaio
make setup && make front-install && make check
backend/.venv/bin/pytest -q backend/tests/unit/test_c_structures.py
```

## Issues a abrir {#issues-a-abrir}

Cada bloco é o corpo de uma issue, no formato do formulário do repositório.

### A. Rotas RPC respondem sem sessão, inclusive a de aprovação

```markdown
### The problem

As rotas do router RPC (`backend/src/codeexpert/api/routes/questions.py`) não exigem sessão:
`/create_question`, `/gen_statement`, `/gen_code`, `/check_scope`, `/gen_inputs`, `/gen_testcases`,
`/export_moodle_xml_question`, `GET /questions/{run_id}`, `/questions/{run_id}/approve` e `/reject`.
Qualquer pessoa com a URL gera questões na conta da chave de API, compila e roda código no servidor
sem o limite por hora, e aprova questões. Na aprovação, o nome do aprovador vem do corpo do pedido.

### What is true when this is done

- [ ] Toda rota RPC exige sessão de professor (`401` sem ela), ou o router sai da aplicação.
- [ ] A aprovação registra o professor da sessão, nunca um nome vindo do corpo.
- [ ] As rotas que executam código cobram o limite por hora de execuções.
- [ ] Teste de integração: cada rota RPC sem sessão responde `401`.

### Related epic or gap

G8-1 · critério 9 do Plano § 10 · lacuna 8
```

### B. O custo por questão não é registrado

```markdown
### The problem

O `usage` do modelo é medido em `llm/client.py`, mas só a etapa do código o grava. As colunas
`input_tokens`, `output_tokens` e `cost` existem em `store/schema.sql` e nunca são escritas.
O critério 8 do Plano § 10 pede o custo médio por questão gerada e por aprovada.

### What is true when this is done

- [ ] As etapas de enunciado, código e entradas gravam o `usage`, somado por execução.
- [ ] O custo em reais sai de uma tabela de preço por modelo, configurável.
- [ ] Há um número de custo médio por questão gerada e por questão aprovada.

### Related epic or gap

G2-4 · critério 8 do Plano § 10 · lacuna 5
```

### C. O convite de professor só é conferido no formato

```markdown
### The problem

`accounts/policy.py` confere só o padrão `^[A-Z0-9-]{6,32}$` do código de convite
(`TODO(convites)`). Qualquer código no formato cria uma conta de PROFESSOR, e o proxy está sem senha
(`deploy/Caddyfile`). O acesso, na prática, é aberto.

### What is true when this is done

- [ ] Tabela de convites: o código existe, não foi usado e, se nominal, pertence ao e-mail.
- [ ] Um convite usado não cria outra conta.
- [ ] Teste: código inexistente, já usado ou de outro e-mail recusa o cadastro.

### Related epic or gap

G8-1 · critério 9 do Plano § 10 · lacuna 8
```

### D. Cota desligada por padrão e sem teto de custo

```markdown
### The problem

A cota diária por professor existe, mas o padrão é `0`, que desliga
(`CODEEXPERT_DAILY_GENERATION_LIMIT`). `/regenerate` e as rotas RPC não passam por ela. Não há cota
mensal nem limite global de gasto (G0-6).

### What is true when this is done

- [ ] A cota vem ligada por padrão, com um valor decidido pela equipe.
- [ ] `/regenerate` conta na cota.
- [ ] Um limite diário global de gerações protege a chave, além do alerta de orçamento no provedor.

### Related epic or gap

G8-2, G0-6 · critério 9 do Plano § 10 · lacuna 6
```

### E. O CI não roda as checagens do front-end

```markdown
### The problem

`.github/workflows/ci.yml` instala só o Python e roda `./scripts/check.sh`. Sem `frontend/node_modules`,
o `check.sh` avisa que o front não está instalado e segue sem ele. Testes, lint, tipos, contraste,
axe, CSP e o build do front nunca rodam no CI: um PR pode quebrar a interface com o CI verde.

### What is true when this is done

- [ ] O job instala Node e roda `npm ci` em `frontend/` antes do gate.
- [ ] No CI, o `check.sh` falha em vez de pular quando o front não está instalado.
- [ ] Um PR com um teste do front quebrado fica vermelho.

### Related epic or gap

G0-2 · critério 10 do Plano § 10 · exige revisão humana (`.github/workflows/`, AGENTS.md § 7)
```

### F. Deploy: confirmar a VPS e repassar a configuração do Judge0

```markdown
### The problem

`docs/guides/deploy.md` diz que o Compose e os scripts nunca rodaram numa VPS; o comentário em
`deploy/Caddyfile` fala de variáveis "set in production.env". Além disso, `deploy/compose.yaml` não
repassa `CODEEXPERT_EXECUTION_BACKEND` nem `CODEEXPERT_JUDGE0_*` ao container da API, então ligar o
Judge0 em produção exige editar o Compose.

### What is true when this is done

- [ ] O guia de deploy diz se há URL de produção e qual.
- [ ] O Compose repassa a configuração de execução, e o guia do sandbox diz onde ela fica.

### Related epic or gap

G0-9 · critério 1 do Plano § 10
```

### G. `make task` cria a branch a partir de `main`

```markdown
### The problem

`scripts/new-task.sh` cria a branch a partir de `main`, mas os PRs da equipe vão para `develop`.
Uma branch criada assim nasce sem o que já está no `develop` e conflita no PR.

### What is true when this is done

- [ ] `make task` parte do branch de integração (`develop`), ou o recebe como parâmetro.
- [ ] `docs/guides/first-task.md` e o AGENTS.md dizem de onde a branch sai.

### Related epic or gap

Harness · exige revisão humana se mexer no AGENTS.md
```
