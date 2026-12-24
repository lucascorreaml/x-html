# Arquitetura e build

## Fluxo

1. `extension/main.js`, no contexto MAIN, observa os dados de posts que a página do X recebe. Não inicia chamadas próprias à API do site. Há dois caminhos:
   - **Rede:** `fetch`/XHR para `x.com/i/api/graphql/…` (site antigo) ou `api.x.com/graphql/…` (site de 2026). A operação é decidida pela URL antes de qualquer cópia da resposta.
   - **HTML da página (site de 2026, feito com TanStack Start):** cada resultado chega como uma string JavaScript com o JSON da resposta (`"{\"data\":…}"`), em scripts que se apagam sozinhos. Só a string é procurada, porque o invólucro em volta dela já mudou. Um `MutationObserver` lê cada script quando ele está completo (o conteúdo pode chegar em pedaços pela rede) e decodifica o JSON sem executar nada. Só segue o que é conteúdo de um post (`TweetDetail` e `TweetResultByRestId`).

   O que é capturado antes de o `content.js` carregar espera numa fila até o aviso `RELAY_READY`.
2. `content.js`, no contexto isolado, encaminha os dados e fornece as ações manuais. O botão só aceita clique real e visível do usuário. Antes de salvar, pergunta ao worker (`THREAD_STATUS`) se a thread está completa. Se faltar parte, aciona o botão de continuação do X, achado pela posição (mesmo `li`, depois do último post carregado) e não pelo texto, que muda com o idioma.
3. `background.js` valida cada mensagem pelo remetente e pelo conteúdo (`core/messages.js`). Normaliza o conteúdo, persiste trabalhos, acompanha os downloads e apaga as mídias temporárias ao fim. Também fecha o documento offscreen quando não há trabalho.
4. `offscreen.js` obtém as mídias permitidas e prepara HTML/Markdown, processando um trabalho por vez. Para vídeos HLS, carrega o FFmpeg sob demanda e executa o remux local em worker.
5. `core/` reúne normalização, montagem de threads (`threadOf` e `exportScope`, em `model.js`), renderização, IndexedDB, nomes, segurança, contratos de mensagens e HLS.

O documento offscreen, o popup e o worker compartilham o mesmo IndexedDB. O worker não usa `import()` dinâmico, porque o Chrome o proíbe em service workers; um teste garante isso.

Nenhum backend é necessário. O armazenamento do navegador é específico da instalação, não acompanha o código-fonte e não é uma biblioteca pública.

## Preparação

Node 24 e npm são necessários. A preparação extrai os arquivos sem comandos externos ou scripts dos pacotes.

```sh
npm ci --ignore-scripts
npm run vendor
npm test
npm run build
```

`vendor` baixa os arquivos oficiais indicados em `extension/vendor-lock.json`, verifica SHA-512 e extrai apenas nomes de runtime explicitamente permitidos. O script não executa comandos ou scripts dos pacotes. A rede é necessária nessa preparação, não nos testes. Os arquivos baixados ficam em `extension/vendor/`, ignorada pelo Git.

O build usa os arquivos locais preparados e copia o runtime para `dist/extension`. O manifesto deve ficar diretamente nessa pasta. O comando não instala nem publica a extensão.

## Testes

As fixtures de `tests/fixtures/` são escritas do zero e são inteiramente fictícias. Exercitam artigos com 15 blocos de código, 11 divisórias e estrutura de 202 blocos, além de vídeos, embeds, textos longos, wrappers, edições, enquetes, notas e GIF. Não são dumps de respostas reais.

Testes de parser/renderização não comprovam sozinhos as APIs do Chrome, o comportamento de todas as variantes do X ou o remux com todo arquivo possível. Registre separadamente verificações no navegador e mantenha os limites publicados.

## ZIP de fonte

```sh
npm run audit:public
npm run release:source
```

O arquivo usa uma lista de inclusão definida em `scripts/public-files.mjs`, ordenação estável e timestamps fixos no ZIP. Ele não inclui o runtime de terceiros baixado, perfis de navegador, caches de sessão ou binários da extensão. O hash SHA-256 acompanha o ZIP.

O scanner detecta alguns padrões de caminho pessoal, URL real de post e credenciais. Não substitui a revisão humana. Alterações à lista de inclusão e ao scanner também devem ser revisadas.
