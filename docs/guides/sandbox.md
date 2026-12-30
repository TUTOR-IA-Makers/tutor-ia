# Sandbox Judge0

<p class="lead">Como pôr de pé a máquina onde o código dos alunos roda, e ligar a API a ela. Sem isso, a API recusa envios de aluno com <code>503</code>.</p>

!!! warning "Ainda não está no ar"
    Os arquivos existem em `deploy/judge0/`, mas nenhum sandbox foi instalado numa VPS até agora. O deploy de `main` continua com `CODEEXPERT_EXECUTION_BACKEND=local`, e nele os envios de aluno respondem `503`. A decisão está no [ADR-0027](../adr/0027-student-accounts-classes-and-deterministic-grading.md), ainda como proposta.

## Por que outra máquina

O código do aluno é a entrada mais hostil que o sistema recebe. O Judge0 isola cada execução com o `isolate`, que precisa de container privilegiado. Na VPS que já roda a API e o Postgres, uma fuga do sandbox alcançaria os dois. Por isso ele fica numa VPS só dele, que a API acessa pela rede privada.

## Passo a passo

1. **Crie uma VPS** pequena (2 vCPU, 4 GB bastam para uma turma) na mesma rede privada da VPS da API.
2. **Instale o Docker** e copie `deploy/judge0/` para `/opt/judge0`.
3. **Configure**: `cp judge0.conf.example judge0.conf` e troque todas as senhas e o `AUTHN_TOKEN`.
4. **Ligue só na rede privada**: `JUDGE0_BIND=<ip-privado> docker compose up -d`. Bloqueie a porta 2358 para tudo que não for a VPS da API.
5. **Teste da VPS da API**:
   ```bash
   curl -s -H "X-Auth-Token: $TOKEN" http://<ip-privado>:2358/languages | head
   ```
6. **Ligue a API**: na VPS da API, grave o token em `/etc/codeexpert/secrets/judge0_auth_token`, monte-o como segredo no `compose.yaml` e defina
   ```text
   CODEEXPERT_EXECUTION_BACKEND=judge0
   CODEEXPERT_JUDGE0_URL=http://<ip-privado>:2358
   ```
   Com isso, a geração de questões e as execuções da tela de revisão (executar casos, incluir ou editar caso, editar a solução) também passam a rodar no sandbox ([ADR-0030](../adr/0030-teacher-reruns-use-the-configured-runner-with-an-hourly-limit.md)).

## O que a API faz com ele

- Cada compilação e cada caso de teste é um `POST /submissions?wait=true`, com rede desligada, limite de CPU igual a `CODEEXPERT_RUN_TIMEOUT_SECONDS` e de memória igual a `CODEEXPERT_JUDGE0_MEMORY_LIMIT_KB`.
- O Judge0 não tem "só compilar": o programa é compilado uma vez por caso. Custa tempo de sandbox, não correção.
- Se o Judge0 não responde, o envio fica `FALHA_INFRA`, sem nota, e o aluno envia de novo. Nunca vira zero.

## Em desenvolvimento

Sem Judge0, `CODEEXPERT_ALLOW_UNSANDBOXED_STUDENT_CODE=true` (já no `.env.example`) faz os envios rodarem no `gcc` local. Isso é aceitável no seu notebook, com o seu próprio código, e nunca com alunos reais.
