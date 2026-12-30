# Milani

Aplicação web que gera exercícios de programação em C (enunciado, solução de
referência, entradas e casos de teste), deixa o professor revisar e aprovar, e
exporta como XML para o Moodle CodeRunner.

As saídas esperadas não vêm de um modelo de linguagem: a solução é compilada com
`gcc` e executada com cada entrada, e o `stdout` real vira a saída esperada.

> **Estado em 30/12.** O professor usa pela interface web: entra com conta,
> gera, revisa e edita, aprova e baixa o XML para o Moodle
> ([guia do professor](docs/guides/teacher-guide.md)). O professor também
> publica questões em turmas, onde alunos enviam código e recebem nota
> ([turmas e correção](docs/architecture/classroom.md)). O que falta está no
> [roadmap](docs/product/roadmap.md#onde-estamos).

**Documentação:** <https://tutor-ia-makers.github.io/tutor-ia/> (ou `make docs`
para ler localmente).

| Primeira vez aqui? | Leia |
| --- | --- |
| Como instalar, rodar e entender o projeto | [Primeiro dia](docs/onboarding/index.md) |
| Como fazer uma tarefa, da issue ao PR | [Da issue ao PR](docs/guides/first-task.md) e [AGENTS.md](AGENTS.md) |
| Como o sistema funciona | [Arquitetura](docs/architecture/index.md) |
| O que já existe e o que falta | [Roadmap](docs/product/roadmap.md) |

## Início rápido

Precisa de Python 3.12+, `gcc` no `PATH` e uma chave de API de um provedor
compatível com OpenAI. No Windows, use WSL.

```bash
git clone https://github.com/TUTOR-IA-Makers/tutor-ia.git && cd tutor-ia
make setup              # backend/.venv, dependências, backend/.env
$EDITOR backend/.env    # preencha CODEEXPERT_LLM_API_KEY
make check              # o gate: formatação, lint, testes, docs
make run                # http://127.0.0.1:8000 → Swagger UI
```

Gerar uma questão completa:

```bash
curl -X POST http://127.0.0.1:8000/create_question \
  -H "Content-Type: application/json" \
  -d '{"statement_request": {"difficulty": "facil", "can_has_repetition": true}, "qty": 5}'
```

O XML para importar no Moodle vem na resposta, em `export.xml`; os arquivos de cada
execução, incluindo o `meta.json` com o modelo e a versão de prompt usados, em
`var/runs/<run_id>/`.

> **Revise antes de usar com alunos.** A solução gerada é conferida contra as
> restrições pedidas e gerada de novo quando as viola, mas só a aprovação de um
> professor libera a questão para o XML.
>
> **Não exponha a API sem proxy com senha.** As rotas RPC acima (`/create_question`,
> `/gen_*`, `/questions/{run_id}/approve`) respondem sem sessão, e o convite de
> professor só é conferido no formato
> ([acesso e custo](docs/product/roadmap.md#acesso-e-custo)).

## Comandos

| Comando | O que faz |
| --- | --- |
| `make setup` | Ambiente virtual, dependências e `.env` |
| `make run` | API com recarga automática |
| `make check` | **O gate.** O mesmo que o CI roda |
| `make check-fast` | O gate sem o build da documentação |
| `make fix` | Formatação e correções automáticas de lint |
| `make test` | Testes com cobertura |
| `make docs` | Documentação em <http://127.0.0.1:8001> |
| `make task T=feat I=42 S=slug` | Cria a branch e o arquivo de tarefa da issue 42 |

## Estrutura

```text
backend/             a API (Python/FastAPI): src/codeexpert/, tests/, pyproject.toml, Dockerfile
frontend/            a interface (React + Vite)
docs/                site MkDocs em português; docs/adr/ em inglês
.agents/             o harness: regras, workflows, arquivos de tarefa
scripts/             check.sh é o gate; o CI roda o mesmo arquivo
```

## Licença

MIT — ver [LICENSE](LICENSE).
