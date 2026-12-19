# Importar no Moodle

<p class="lead">O arquivo gerado é um XML de perguntas no formato nativo do Moodle, com questões do tipo CodeRunner <code>c_program</code>. Esta página cobre a importação, o que cada questão contém e o que conferir antes de usar com alunos.</p>

<span class="ce-badge ce-status--done">Implementado</span> Download pela interface, de uma ou de várias questões aprovadas num XML só, e exportação de uma questão por vez pela etapa 5 da API, sem gravar arquivo no servidor. Só questões aprovadas são exportadas (G3-4), e os casos de teste privados saem ocultos (G1-4).

!!! tip "Atalho"
    Com a [extensão do Aprender 3](aprender-extension.md), a página de importação do curso já abre com o arquivo anexado.

## Pré-requisito

O plugin **CodeRunner** precisa estar instalado no Moodle de destino. Sem ele, a importação falha com "tipo de questão desconhecido".

## Obter o XML

Pela interface: na biblioteca, **Selecionar**, marque as questões aprovadas e **Exportar XML** ([Guia do professor](teacher-guide.md#6-exportar)). O arquivo `questoes_milani.xml` traz todas elas; é o mesmo que [`POST /api/v1/exports/moodle`](../reference/api.md#post-api-v1-export) devolve.

Pela API, a etapa 5 devolve o XML da questão no campo `xml`, **se ela estiver `APROVADA`**; senão responde `409` e não há XML ([API](../reference/api.md#post-export_moodle_xml_question)). Para uma questão aprovada, pode ser chamada de novo a qualquer momento — inclusive para uma gerada por `POST /api/v1/questions` — e devolve o mesmo XML:

```bash
API=http://127.0.0.1:8000
curl -s -X POST $API/export_moodle_xml_question -H "Content-Type: application/json" \
  -d '{"run_id": "<run_id>"}' | jq -r .xml > questao.xml
```

O XML da etapa 5 contém uma questão só, numerada 1. Para várias num arquivo, use a exportação da biblioteca.

## Importar

1. No curso: **Banco de questões → Importar**.
2. Formato: **Formato Moodle XML**.
3. Envie `questao.xml`.
4. **Importar**. O Moodle lista os títulos das questões importadas.

Para validar o XML antes de enviar:

```bash
python3 -c "import xml.etree.ElementTree as ET; ET.parse('questao.xml'); print('XML válido')"
grep -c '<question type="coderunner"' questao.xml    # quantas questões
```

## O que cada questão contém

| Campo | Valor | Origem |
| --- | --- | --- |
| `name` | Título do exercício | Primeira linha do enunciado gerado |
| `questiontext` | Enunciado, com `\n` convertido em `<br>` | `statement.json` |
| `coderunnertype` | `c_program` | Fixo no exportador |
| `answer` | Solução de referência | `solution.c` |
| `testcases` | Um por entrada | `testcases.json` |
| `tags` | `Gerado por IA`, a dificuldade pedida, `Revisado` | `meta.json`; `Revisado` é verdade porque só questão aprovada é exportada |
| `defaultgrade` `1`, `penalty` `0`, `allornothing` `0`, `answerboxlines` `18`, `validateonsave` `1` | Fixos | `export/templates/question.xml` |

**Casos de teste:** os casos `publico` são exemplo (`useasexample="1"`, `display` `SHOW`) e aparecem para o aluno; os `privado` ficam ocultos (`useasexample="0"`, `display` `HIDE`), e o aluno vê só se passou. Por padrão os três primeiros são públicos, mas nunca o último; o professor muda a visibilidade de cada caso antes de aprovar ([Rótulos dos casos](../reference/api.md#rotulos-dos-casos)). Toda questão exportada tem ao menos um de cada.

## Antes de usar com alunos

- [ ] O enunciado não é ambíguo e o formato de entrada corresponde ao que a solução lê.
- [ ] A solução respeita as restrições pedidas (ex.: sem `for` numa questão sem repetição).
- [ ] A solução é determinística — sem `rand()`, `srand(time(NULL))`, `clock()` ou endereço de ponteiro impresso.
- [ ] Nenhuma saída esperada está vazia.
- [ ] Os casos públicos são bons exemplos, e os privados cobrem o que o aluno não deveria só copiar.
- [ ] Ao salvar a questão no Moodle, a validação (`validateonsave`) passa.

| Problema no Moodle | Causa |
| --- | --- |
| "Tipo de questão desconhecido" | Plugin CodeRunner ausente |
| XML malformado | Não deveria acontecer (entradas e saídas são escapadas). Guarde o arquivo e abra uma issue |
| Questão sem casos de teste | `testcases.json` estava vazio na exportação |
| Nenhuma submissão passa, nem a resposta de referência | Solução não determinística, ou saídas esperadas vazias |

Detalhe do template e das substituições em [Pipeline § Exportação](../architecture/pipeline.md#5-exportacao-moodle-xml).
