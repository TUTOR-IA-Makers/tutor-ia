# Guia do professor

<p class="lead">Da primeira entrada até a questão importada no Moodle, pela interface web, sem terminal.</p>

<span class="ce-badge ce-status--done">Implementado</span> Tudo nesta página funciona na interface web. As capturas são do modo de demonstração, com dados fictícios.

!!! warning "Toda questão gerada precisa de revisão humana"
    O enunciado e a solução são escritos por um modelo de linguagem, e um modelo erra: pode pedir algo ambíguo, resolver outro problema ou usar uma estrutura que a turma ainda não viu. As saídas esperadas são confiáveis, porque vêm de compilar e executar a solução, mas só valem se a solução estiver certa. Por isso o Milani só exporta questão aprovada, e quem aprova é você.

## 1. Entrar

![Tela de entrada, com e-mail e senha](../assets/guia-professor/1-entrar.png)

Abra o endereço que a equipe te passou. Na primeira vez, escolha **Criar conta** e use o código de convite que você recebeu; sem convite, veja [Pedir acesso](request-access.md). Depois disso, entre com e-mail e senha.

## 2. Gerar

![Formulário de geração com conteúdo, dificuldade, casos de teste e estruturas](../assets/guia-professor/2-gerar.png)

Na biblioteca, clique em **Gerar questão** e escolha:

- **Conteúdo de programação**: o tema da questão, como condicionais ou vetores.
- **Dificuldade**: arraste ou digite o rating. A faixa (fácil, médio...) aparece ao lado.
- **Casos de teste**: quantos o aluno vai enfrentar.
- **Estruturas em C**: o que a solução precisa usar e o que ela não pode usar. A solução gerada é conferida contra essa lista.

Clique em **Gerar questão**.

## 3. Acompanhar

![Progresso da geração em cinco etapas](../assets/guia-professor/3-progresso.png)

A tela mostra as cinco etapas: enunciado, solução, casos de teste, compilação e preparação da exportação. Você pode voltar à biblioteca e continuar trabalhando; a questão aparece lá com o ícone de geração até terminar. Se a geração parar no meio, a tela oferece **Retomar geração**.

## 4. Revisar

![Tela de revisão com enunciado, exemplos e painel de aprovação](../assets/guia-professor/4-revisar.png)

Leia o enunciado e os exemplos como se fosse um aluno. Na aba **Casos de teste**, confira as entradas e o resultado de cada uma.

![Casos de teste com entrada, saída esperada, saída obtida e resultado](../assets/guia-professor/5-casos.png)

Dá para corrigir sem sair da tela, enquanto a questão aguarda revisão:

- **Editar enunciado**: texto, descrição da entrada e da saída.
- **Editar solução**: ao salvar, a solução é compilada e executada de novo, e as saídas esperadas passam a ser o que ela imprimir. Se não compilar, sair do escopo pedido ou não terminar, nada é salvo e a tela mostra o motivo.
- **Editar a entrada de um caso** ou **remover um caso**: a saída esperada é sempre recalculada; ninguém a digita.

Se sair da tela com uma alteração não salva, o Milani pergunta antes.

## 5. Aprovar ou rejeitar

No painel à direita:

- **Aprovar e salvar** deixa a questão pronta para exportar ao Moodle ou em PDF. Uma questão aprovada não é mais editada.
- **Solicitar regeneração** cria uma questão nova com o mesmo pedido; a atual fica como está.
- **Rejeitar** marca a questão como descartada. Ela continua na biblioteca, mas não é exportada.

## 6. Exportar

![Diálogo de exportação com duas questões aprovadas](../assets/guia-professor/6-exportar.png)

Na biblioteca, clique em **Selecionar**, marque as questões aprovadas e escolha **Exportar XML**. O arquivo `questoes_milani.xml` traz todas elas.

## 7. Importar no Moodle

No Moodle, abra o banco de questões da disciplina, escolha **Importar**, o formato **Moodle XML** e envie o arquivo. O passo a passo, com o que conferir depois, está em [Importar no Moodle](import-into-moodle.md).
