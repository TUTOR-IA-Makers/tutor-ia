# Enviar ao Aprender 3 pela extensão

<p class="lead">A extensão Milani, para o Chrome, importa as questões aprovadas da biblioteca no banco de questões de um curso do Aprender 3. Ela abre a página de importação do curso, anexa o arquivo, seleciona o formato Moodle XML e clica em <strong>Importar</strong>. Se alguma conferência falhar antes disso, ela para e não importa nada.</p>

<span class="ce-badge ce-status--wip">Em desenvolvimento</span> Código em `extension/` (#90), com o envio do arquivo já testado num curso real do Aprender 3; a importação automática ainda não. Por enquanto a extensão só é instalada no modo de desenvolvedor do Chrome. A decisão e os riscos estão na [ADR-0026](../adr/0026-browser-extension-attaches-xml-to-aprender.md).

!!! warning "Só para o Moodle 4.5"
    A extensão depende de como o Moodle 4.5 monta a página de importação. O Aprender 3
    roda o 4.5 hoje. Se ele for atualizado, a extensão avisa e para, e o caminho
    continua sendo [importar o XML à mão](import-into-moodle.md).

## Instalar

1. Gere a extensão com o domínio do Milani. Para usar com `make front-dev` ou
   `make run`, use `make extension-dev`:

    ```bash
    make extension SITE=https://tutor.example.com
    ```

2. No Chrome, abra `chrome://extensions`, ative o **Modo do desenvolvedor** e
   escolha **Carregar sem compactação**. Selecione a pasta `extension/dist`.
3. Recarregue a página do Milani. A extensão aparece como **Milani — Enviar ao Aprender 3**, com a logo do Milani.

## Usar

1. Entre no Aprender 3 no mesmo navegador.
2. Na biblioteca do Milani, selecione as questões aprovadas e escolha **Exportar**.
3. Em **Enviar para o Aprender 3**, cole o link da página do curso
   (`https://aprender3.unb.br/course/view.php?id=…`) ou só o número, e clique no
   botão.
4. Abre uma aba com a página de importação do curso e uma faixa no topo,
   "Milani: importando as questões…". Em seguida o Moodle mostra a página de
   resultado com as questões importadas, como na importação manual. As questões vão
   para a categoria padrão do curso.
5. Se a faixa ficar:
    - **verde**, o arquivo foi anexado, mas a importação não começou sozinha.
      Isso acontece quando o Moodle recusou o envio automático ou quando a
      extensão não conseguiu confirmar a versão do Aprender 3. Confira a página e
      clique em **Importar**;
    - **vermelha**, a extensão parou antes de importar. A faixa diz o motivo e
      oferece o XML para baixar.

!!! warning "Confira o número do curso"
    A importação não espera confirmação. Um número errado importa as questões em
    outro curso em que você seja professor. Para desfazer, apague as questões no
    banco de questões desse curso.

## Quando a faixa fica vermelha

| Mensagem | Causa provável |
| --- | --- |
| "Este Aprender 3 está no Moodle x.y" | O Aprender 3 foi atualizado. A extensão precisa de ajuste ([ADR-0026](../adr/0026-browser-extension-attaches-xml-to-aprender.md#revisit-when)) |
| "Esta página de importação não está como a extensão espera" | Você não tem permissão de importar questões nesse curso, a sessão expirou, ou a página mudou |
| "O Aprender 3 recusou o arquivo" | O Moodle não aceitou o envio. A mensagem dele vem em seguida |

Com a faixa vermelha, nada foi importado. O XML da faixa é o mesmo do botão **Baixar XML**.

## O que a extensão pode fazer

- Ler mensagens da página do Milani e abrir a página de importação do Aprender 3.
- Na página de importação, e só nela, enviar o arquivo para a área de rascunho do
  formulário, marcar o formato e enviar o formulário.

Ela não roda em outras páginas, não guarda o XML em disco e nunca pede a senha do
Aprender 3. O envio usa a sessão que já está aberta no navegador, e nada dela sai do
navegador.
