# Gerar uma questão

<p class="lead">Duas formas de usar a API hoje: uma chamada que faz tudo, ou as cinco etapas uma a uma, editando os arquivos intermediários entre elas. As duas executam o mesmo código.</p>

<span class="ce-badge ce-status--done">Implementado</span> Tudo nesta página funciona em `main`, via API local. A interface web para o professor está <span class="ce-badge ce-status--planned">Planejada</span> ([Roadmap](../product/roadmap.md#interface-do-professor)).

## Antes de começar

```bash
make run                                          # em um terminal
curl "http://127.0.0.1:8000/config?verify=true"   # em outro
```

`api_key_configured` e `provider_reachable` devem ser `true`. Falhar aqui custa um segundo; falhar no meio do pipeline custa trinta.

## Uma chamada: `POST /create_question`

```bash
curl -X POST http://127.0.0.1:8000/create_question \
  -H "Content-Type: application/json" \
  -d '{
        "statement_request": {
          "difficulty": "facil",
          "required": ["for"],
          "allowed": ["if", "else"],
          "forbidden": ["funcao", "vetor", "matriz"]
        },
        "qty": 5
      }'
```

Todos os campos têm padrão; `{"statement_request": {}, "qty": 3}` já funciona. Use `qty` pequeno para testar e 10 a 20 para uma questão de verdade. Significado de cada campo em [API](../reference/api.md#post-gen_statement).

```mermaid
sequenceDiagram
    participant C as curl
    participant A as API
    participant W as store (var/runs/&lt;run_id&gt;)
    participant M as Modelo
    participant G as gcc

    C->>A: POST /create_question
    A->>W: cria o diretório da execução
    A->>M: enunciado
    A->>W: statement.json
    A->>M: solução em C
    A->>W: solution.c
    A->>M: entradas de teste
    A->>W: inputs.json
    A->>G: compila e executa cada entrada
    G-->>A: stdout real
    A->>W: testcases.json
    A->>A: renderiza o XML
    A-->>C: 200 com run_id e tudo o que foi gerado
```

A resposta traz o `run_id`, o enunciado, o código, as entradas, os casos de teste e o caminho do XML. Guarde o `run_id`: é com ele que você encontra os arquivos e retoma o trabalho.

## Etapa por etapa

Use quando quiser revisar ou corrigir um resultado antes de seguir: ajustar o enunciado antes de gerar a solução, trocar a solução pela sua, acrescentar casos-limite.

```bash
API=http://127.0.0.1:8000
H="Content-Type: application/json"

# 1. Enunciado — cria a execução e devolve o run_id
RUN=$(curl -sX POST $API/gen_statement -H "$H" \
  -d '{"difficulty": "facil", "allowed": ["for", "while"]}' | jq -r .run_id)
$EDITOR var/runs/$RUN/statement.json        # opcional: ajustar título ou texto

# 2. Solução em C
curl -X POST $API/gen_code -H "$H" -d "{\"run_id\": \"$RUN\"}"
$EDITOR var/runs/$RUN/solution.c            # opcional: usar a sua solução

# 3. Entradas de teste
curl -X POST $API/gen_inputs -H "$H" -d "{\"run_id\": \"$RUN\", \"qty\": 8}"
$EDITOR var/runs/$RUN/inputs.json           # opcional: acrescentar zero, negativo, vazio, máximo

# 4. Casos de teste — compila e executa; não chama o modelo
curl -X POST $API/gen_testcases -H "$H" -d "{\"run_id\": \"$RUN\"}"

# 5. Concluir: a questão vira GERADA. O XML ainda é recusado (409): falta aprovar
curl -X POST $API/export_moodle_xml_question -H "$H" -d "{\"run_id\": \"$RUN\"}"

# Revisar, aprovar e exportar: o XML vem no campo `xml` da resposta
curl -X POST $API/questions/$RUN/approve -H "$H" -d '{"approved_by": "Profa. Ana Lima"}'
curl -s -X POST $API/export_moodle_xml_question -H "$H" -d "{\"run_id\": \"$RUN\"}" | jq -r .xml > questao.xml
```

- Chamar uma etapa antes da anterior devolve `409`, dizendo qual arquivo falta e qual endpoint o produz.
- Só questão `APROVADA` vira XML, e aprovar exige ao menos um caso de teste `publico` e um `privado`. Com duas ou mais entradas isso já vem pronto; veja [Rótulos dos casos](../reference/api.md#rotulos-dos-casos).
- Se você escrever a própria solução em `solution.c`, as saídas esperadas passam a refletir o seu código — dá para usar o serviço só como gerador de casos de teste.
- Entradas precisam seguir exatamente o formato que os `scanf` da solução leem. Números separados por espaço quando o programa espera um por linha geram saídas vazias, sem erro.

!!! note "Exportar não grava arquivo"
    Para uma questão aprovada, a etapa 5 devolve o XML de uma questão só, numerada 1, e não escreve nada no servidor. Chamá-la de novo para o mesmo `run_id` devolve o mesmo XML; duas exportações simultâneas não interferem uma na outra.

## Retomar depois de uma falha {#retomar-depois-de-uma-falha}

Uma falha não apaga o que já foi gerado. O erro de `/create_question` traz o `run_id` da execução:

```json
{ "detail": "Compilation failed:\nsolution.c:5:5: error: ...", "run_id": "20260918T221305Z-1a2b3c4d" }
```

```bash
RUN=20260918T221305Z-1a2b3c4d
ls var/runs/$RUN/                          # até onde chegou (ou ls var/runs/ | tail -3)

$EDITOR var/runs/$RUN/solution.c           # corrigir o que falhou
curl -X POST http://127.0.0.1:8000/gen_testcases \
  -H "Content-Type: application/json" -d "{\"run_id\": \"$RUN\"}"
```

As etapas 1 a 3 são as que custam chamadas ao modelo; retomar da 4 não as repete.

!!! info "O serviço verifica que o arquivo existe, não que faz sentido"
    Se você editar `solution.c` e rodar a etapa 4 de novo, os casos de teste passam a refletir o código novo, mas o enunciado continua descrevendo o problema antigo. Refaça as etapas seguintes à que você editou.

## Conferir o resultado

Um `200` não garante uma boa questão. Antes de importar:

```bash
cat var/runs/$RUN/meta.json | jq .constraints              # o que foi pedido
jq '.checks[] | select(.satisfied | not)' var/runs/$RUN/scope.json   # o que a solução violou, com as linhas
grep -nE "rand\(|srand\(|time\(NULL\)" var/runs/$RUN/solution.c   # é determinística?
jq '[.testcases[] | select(.output | test("^\\s*$"))] | length' var/runs/$RUN/testcases.json   # saídas vazias
```

- [ ] A solução respeita as restrições pedidas: `scope.json → satisfied` é `true` (ver [verificação de escopo](../architecture/pipeline.md#2b-verificacao-de-escopo)). Uma violação gera a solução de novo (até `CODEEXPERT_SCOPE_MAX_REGENERATIONS`, padrão 2); esgotadas as tentativas a questão fica `FALHOU_VERIFICACAO`, nunca `GERADA`.
- [ ] A solução é determinística. Com `rand()` ou `time(NULL)`, nenhuma submissão passa, nem a própria resposta.
- [ ] Nenhuma saída esperada está vazia.
- [ ] O enunciado descreve a entrada no formato que a solução lê.

**Próximo passo:** [Importar no Moodle](import-into-moodle.md).
