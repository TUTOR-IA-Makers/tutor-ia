# Turmas e correção

<p class="lead">O lado do aluno: turmas organizadas em seções, com materiais e listas de questões, atividades publicadas a partir de questões aprovadas, envios de código e a nota.</p>

As decisões e as alternativas estão no [ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md) (turmas e nota) e no [ADR-0028](../adr/0028-lists-and-uploaded-materials.md) (seções, listas e materiais), ambos ainda como proposta.

!!! info "O que existe e o que não existe"
    <span class="ce-badge ce-status--done">Implementado</span> contas de aluno, turmas com código, seções com materiais (link, texto ou arquivo enviado) e listas de questões, resolução de uma questão por vez com navegação pela lista, envio, nota pelos casos de teste (C1) e pela verificação de escopo (C2), o runner do Judge0 e a limpeza dos envios antigos.

    <span class="ce-badge ce-status--planned">Planejado</span> feedback escrito (C3), os modos `FORMATIVO` e `ESTRITO`, prazo de entrega, reordenar ou editar itens, apagar uma seção ou uma lista, apagar a conta pela interface e um sandbox Judge0 instalado de fato ([guia](../guides/sandbox.md)).

## Turma, seção, lista

```text
Turma (código de entrada)
└── Semana 1 — Vetores          ← seção: ordem definida pelo professor
    ├── Slides (arquivo PDF)    ← material: link, texto ou arquivo
    ├── Leitura (link)
    └── Lista 1                 ← lista: só questões
        ├── Questão 1           ← atividade: snapshot de uma questão APROVADA
        └── Questão 2
```

Dentro de uma seção, materiais e listas dividem a mesma sequência de posições, então aparecem intercalados na ordem em que o professor os adicionou. Uma lista tem só questões, na ordem em que foram publicadas. Cada item novo entra no fim. Atividades publicadas antes das listas existirem ficam numa seção "Outras atividades".

Depois de entrar, o aluno cai em `/inicio`: o painel **Continue de onde parou** abre direto a próxima questão (a mesma que o **Continuar** da lista abriria), seguido dos cartões das turmas com "Questões respondidas — 2 de 5" e das conquistas. Na turma, as listas aparecem por semana, com os materiais em **Materiais da semana**, e ao lado o percurso. A escolha da questão é calculada a cada carga a partir das listas, sem guardar nada ([ADR-0029](../adr/0029-student-home-resume-and-practice.md)).

Nas questões com matriz, **Explore o exemplo** pede que o aluno antecipe a saída do primeiro exemplo público. É prática: não conta como envio nem mexe na nota; um acerto fica guardado (tabela `practices`) e dá a conquista **Leitura de matrizes**. A conquista **Primeiro envio** vem dos envios que já existem.

O aluno abre a lista, vê o progresso ("2 de 5 respondidas") e resolve uma questão por vez: enunciado, tabela de exemplos, editor e o botão **Verificar**; ao lado, os números das questões da lista coloridos pela melhor nota de cada uma.

## Arquivos de material

| | |
| --- | --- |
| Como chegam | O corpo da requisição é o arquivo; nome e título vão na URL. Sem multipart |
| Tipos | pdf, pptx, ppt, odp, docx, png, jpg, jpeg, txt, c, h. O servidor decide o tipo pela extensão e confere os primeiros bytes |
| Tamanho | `CODEEXPERT_MATERIAL_MAX_BYTES`, 20 MiB por padrão |
| Onde ficam | Postgres, tabela `material_files`; no store local, a pasta `materials/` ao lado de `classroom.json` |
| Quem baixa | O professor da turma e os alunos dela. Os outros recebem `404` |

## O fluxo

```mermaid
sequenceDiagram
    participant P as Professor
    participant A as Aluno
    participant API
    participant J as Sandbox (Judge0)
    P->>API: POST /classes {name}
    API-->>P: join_code (ex.: K7QM2P)
    P->>API: POST /classes/{id}/sections {title}
    P->>API: POST /sections/{id}/materials/files (slides)
    P->>API: POST /sections/{id}/units {title}
    P->>API: POST /units/{id}/activities {question_id}
    Note over API: copia enunciado, casos e regras (snapshot)
    A->>API: POST /accounts {role: aluno, invite_code: K7QM2P}
    A->>API: POST /activities/{id}/submissions {source}
    API-->>A: 202 ENFILEIRADA
    API->>J: compila e roda cada caso
    API->>API: tree-sitter: estruturas usadas
    A->>API: GET /submissions/{id}
    API-->>A: AVALIADA, nota 7,5
```

## A nota

A nota sai só de duas camadas determinísticas. Nenhum modelo de linguagem participa dela (RN-NOTA-01), e o mesmo código contra a mesma atividade tem sempre a mesma nota.

| Camada | Como | Onde |
| --- | --- | --- |
| **C1** casos de teste | Compila e roda o programa em cada caso da atividade. A saída é comparada ignorando espaços no fim das linhas e linhas vazias no fim. Um caso que estoura o tempo ou termina com erro de execução (código de saída diferente de zero, como um segfault) falha, mesmo com a saída certa, como no CodeRunner do Moodle | `classroom/grading.py` |
| **C2** escopo | A mesma verificação por árvore sintática das questões ([ADR-0022](../adr/0022-scope-check-with-tree-sitter-c.md)): estrutura obrigatória ausente ou proibida presente | `analysis/scope.py` |

```text
nota = 10 × (casos certos / casos) × (1 − penalidade)
```

A penalidade é a que o professor escolheu ao publicar (0 a 1, padrão 0,5) e só vale quando o C2 aponta violação. Código que não compila recebe 0 e a mensagem do compilador. A nota da atividade é a **melhor** nota entre os envios do aluno.

!!! warning "Valores provisórios"
    A penalidade padrão de 0,5 e a regra da melhor nota são escolhas iniciais, não uma rubrica combinada com os professores. Mudar qualquer uma delas muda `GRADER_VERSION`.

## Snapshot da atividade

Ao publicar, a API copia o enunciado, as restrições, os casos de teste (com a visibilidade), o modo e a penalidade (RN-ARQ-01). A correção lê só essa cópia: editar ou apagar a questão depois não muda nenhuma nota. A solução de referência **não** é copiada.

## Estados do envio

| Estado | Significa |
| --- | --- |
| `ENFILEIRADA` | Recebido; ainda não começou a correção |
| `AVALIANDO` | Compilando e executando |
| `AVALIADA` | Tem nota, inclusive 0 quando não compila |
| `FALHA_INFRA` | O servidor ou o sandbox falharam. **Sem nota** (RN-ARQ-03); o aluno envia de novo |

A correção roda numa `BackgroundTask`, como a geração. Um envio que estava `AVALIANDO` quando o servidor parou volta para a fila quando ele sobe, e a fila é corrigida numa thread. Corrigir não custa chamada ao modelo, então simplesmente roda de novo.

## O que cada um vê

| | Aluno | Professor da turma | Qualquer outro |
| --- | --- | --- | --- |
| Código da turma, lista de alunos | não | sim | `404` |
| Casos públicos (entrada, esperado, obtido) | sim | sim | `404` |
| Casos privados | só se passou | tudo | `404` |
| Envios | os seus | todos da turma | `404` |
| Rotas de questão (biblioteca, gerar) | `403` | sim | — |

## Onde o código roda

Código de aluno só roda no sandbox. Com `CODEEXPERT_EXECUTION_BACKEND=local` a API recusa envios com `503`, a menos que `CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE=true`, que existe para desenvolvimento. O `Judge0Runner` implementa o mesmo `CodeRunner` do [ADR-0004](../adr/0004-execution-behind-a-runner-protocol.md), então a geração também pode usá-lo.

## Privacidade

O código do aluno é dado pessoal. Os envios são apagados depois de `CODEEXPERT_SUBMISSION_RETENTION_DAYS` dias (padrão 365) por uma limpeza que roda quando o servidor sobe e depois uma vez por dia, enquanto ele estiver no ar. A página pública `/privacidade` diz ao aluno o que é guardado e quem vê.

## Módulos

```text
classroom/
  models.py     Classroom, Enrollment, Section, Unit, Material, Activity (+ snapshot), Submission, GradeResult
  grading.py    C1 + C2 → nota. Sem I/O além do runner
  service.py    regras: criar turma, seção e lista, entrar, publicar atividade; ids e posse compartilhados
  materials.py  links, textos e arquivos; tipos aceitos, conferidos pelos primeiros bytes
  submissions.py  enviar (limite por hora atômico), corrigir, recuperar, limpar (retenção)
  practice.py   Explore o exemplo: a previsão da saída do exemplo público
  store.py      ClassroomStore + implementação em JSON (dev e testes)
  postgres.py   implementação em Postgres; schema.sql
execution/
  judge0.py     CodeRunner sobre a API HTTP do Judge0
  factory.py    qual runner usar, e a recusa sem sandbox
api/routes/classroom.py     turmas, seções, listas e atividades
api/routes/materials.py     materiais e download de arquivos
api/routes/submissions.py   envios e prática
api/classroom_views.py      quem vê o quê e a montagem das respostas; api/classroom_schemas.py os contratos
```

A direção das dependências se mantém: `api → classroom → {execution, analysis, domain}`. Nada em `classroom/` importa FastAPI.
