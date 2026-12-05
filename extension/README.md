# Extensão Milani para o Aprender 3

Extensão do Chrome (Manifest V3) que leva o XML exportado pela biblioteca até a página de importação do banco de questões de um curso no Aprender 3 (Moodle 4.5). Ela anexa o arquivo, seleciona o formato e envia o formulário, mas só se todas as conferências anteriores passaram; senão para e oferece o XML. Por que é assim, e o que pode quebrar: [ADR-0026](../docs/adr/0026-browser-extension-attaches-xml-to-aprender.md). Como usar: [guia](../docs/guides/aprender-extension.md).

JavaScript puro, sem dependências e sem bundler. Os testes rodam com `node --test`.

```text
src/protocol.js     mensagens entre a página e a extensão (cópia em frontend/src/features/library/aprenderExtension.ts)
src/moodle.js       TUDO o que depende do Moodle 4.5: URLs, seletores do formulário, envio do arquivo
src/background.js   service worker: abre a aba de importação e entrega o XML só para ela
src/site.js         content script no Milani: repassa o pedido da página
src/aprender.js     content script na página de importação: confere, anexa, importa
src/icons/          logo do Milani em PNG, gerada de frontend/public/favicon.svg
scripts/            gera dist/ com o manifest.json (o domínio do site entra aqui)
test/               node --test
```

```bash
make extension SITE=https://<domínio>   # dist/ para produção
make extension-dev                       # dist/ para o Vite (5173) e o make run (8000)
make extension-test                      # também roda no make check
```

Carregar: `chrome://extensions` → Modo do desenvolvedor → Carregar sem compactação → `extension/dist`.

## Quando o Aprender 3 mudar de versão

Mude só o `src/moodle.js` e os testes dele. A extensão confere a versão em `/UPGRADING.md` e se recusa a agir fora do `SUPPORTED_RELEASE`. Se não consegue ler a versão, anexa o arquivo mas não clica em Importar: o professor decide. No Moodle 5.x a importação deixa de ser por curso (`courseid`) e passa a ser pelo banco de questões, que vira uma atividade do curso (`cmid`).

## Teste manual (obrigatório antes de considerar pronto)

Os testes automáticos cobrem o protocolo, o manifesto e a leitura da página, mas não a página real. Num curso de teste do Aprender 3:

1. `make extension-dev`, carregar a extensão, `make run` e `make front-dev`.
2. Aprovar uma questão, exportar e usar **Enviar para o Aprender 3** com o id do curso.
3. Conferir: a faixa "importando" aparece e o Moodle abre a página de resultado sozinho.
4. Confirmar que a questão CodeRunner aparece no banco e passa na validação.
5. Repetir com um curso em que você não é professor: a faixa deve ficar vermelha, e nada pode ser importado.
