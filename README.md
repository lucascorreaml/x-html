# X-HTML

[![Source checks](https://github.com/lucascorreaml/x-html/actions/workflows/ci.yml/badge.svg)](https://github.com/lucascorreaml/x-html/actions/workflows/ci.yml)
[![Licença MIT](https://img.shields.io/badge/licen%C3%A7a-MIT-blue)](LICENSE)

![Ícone X-HTML](extension/icons/icon-128.png)

Extensão Chrome (Manifest V3) para salvar manualmente, no seu computador, posts e artigos que você abriu no X. Todo o processamento acontece no navegador. Os arquivos vão para a pasta de downloads do Chrome, dentro de `X/`.

O projeto é independente e não tem afiliação com X Corp. Use a extensão apenas para conteúdo que você pode acessar e arquivar. Os direitos sobre os conteúdos continuam com seus respectivos titulares.

## Formatos

| Formato | O que gera | Onde fica |
|---|---|---|
| **HTML único** | Um arquivo com texto, imagens e vídeos embutidos. Abre sem internet e não carrega nada de fora; os links externos continuam clicáveis. | `X/autor_titulo.html` |
| **Markdown e mídias** | Um `.md` com metadados YAML e uma pasta com as mídias, referenciadas por caminho relativo. | `X/autor_titulo.md` e `X/autor_titulo_midias/` |
| **Só as mídias** | Imagens, GIFs (em MP4) e vídeos disponíveis. | `X/autor_titulo.jpg`, ou `X/autor_titulo_01.mp4`, `_02`… quando há mais de uma |

Também funciona com **artigos** do X (títulos, listas, estilos, links, blocos de código, divisórias e posts incorporados já carregados pelo X). Os nomes de arquivo são legíveis. Salvar de novo o mesmo post substitui o arquivo anterior; posts diferentes com o mesmo começo de texto recebem `-2`, `-3`.

### Threads

Com **Salvar a thread inteira** marcado no popup (é o padrão), salvar qualquer post de uma thread traz todos os posts dela, em ordem, nos três formatos. Entram os posts do autor que respondem só a ele mesmo; respostas de outras pessoas ficam de fora. O arquivo se chama `autor_titulo_thread`, para não substituir o de um post salvo sozinho.

O X entrega threads longas em partes. Ao salvar, a extensão aciona o botão "Mostrar respostas" da própria página até completar a thread. Se faltar alguma parte, o aviso na página, o popup e o arquivo dizem isso. Desmarque a opção para salvar só o post escolhido. Artigos são sempre salvos sozinhos.

## Instalar a partir do código

Requisitos: [Git](https://git-scm.com/), **Node.js 24** com npm e Chrome **116 ou superior**. Os comandos funcionam igual no PowerShell e no terminal do macOS ou Linux.

```sh
git clone https://github.com/lucascorreaml/x-html.git
cd x-html
npm ci --ignore-scripts   # prepara o projeto sem executar scripts de terceiros
npm run vendor            # baixa o FFmpeg oficial com versão fixada e confere o SHA-512
npm test                  # testes offline com dados fictícios
npm run build             # monta a extensão em dist/extension
```

Depois, no Chrome:

1. Abra `chrome://extensions`.
2. Ative **Modo do desenvolvedor**.
3. Clique em **Carregar sem compactação** e selecione a pasta `dist/extension`.
4. Recarregue a aba do X.

O Chrome continua lendo a extensão dessa pasta: não a mova nem apague. Não há versão na Chrome Web Store vinculada a este repositório.

### Atualizar

```sh
git pull
npm run vendor
npm run build
```

Em `chrome://extensions`, clique em **Recarregar** na X-HTML e recarregue a aba do X.

## Usar

1. Abra o post ou artigo no X e aguarde carregar.
2. No ícone da extensão, escolha o formato e se quer a thread inteira. As escolhas ficam salvas para as próximas vezes.
3. Salve de um destes jeitos:
   - botão **Salvar**, que aparece junto aos posts da página aberta;
   - **Salvar post atual**, no popup;
   - atalho `Alt+Shift+S`, que pode ser trocado em `chrome://extensions/shortcuts`;
   - botão direito sobre um link de post › **Salvar post no X-HTML**.

O popup mostra os salvamentos recentes e o andamento de cada um. Os que falharam têm o motivo ao lado e o botão **Tentar de novo**. Em **Avançado** ficam **Exportar diagnóstico**, a permissão opcional para gravações de Spaces (experimental) e **Apagar dados locais**.

Na timeline o botão **Salvar** não aparece: o X só entrega os dados completos de um post quando ele é aberto. O salvamento é sempre manual; a extensão não mantém biblioteca nem serviço em nuvem.

## Problemas comuns

| O que aparece | O que fazer |
|---|---|
| O botão **Salvar** não aparece | Ele só aparece na página do post (endereço com `/status/`). Se você acabou de instalar ou atualizar a extensão, recarregue a aba do X. |
| "O X ainda não entregou os dados deste post" | Abra o post, espere carregar por completo e tente de novo. |
| "Não foi possível confirmar que o botão estava visível" | Role a página até o botão ficar inteiro na tela, ou use o popup ou `Alt+Shift+S`. É uma proteção contra cliques disfarçados. |
| "Salvando só este post: o X não entregou o resto da conversa" | Se for uma thread, recarregue a página (F5), espere carregar e salve de novo. |
| "Ela continua no X" ou "incompleta" ao salvar uma thread | Role até o fim da thread, clique em **Mostrar respostas** e salve de novo. |
| "A extensão foi atualizada ou recarregada" | Recarregue a aba do X. |
| Vídeo falha com mensagem sobre o FFmpeg | Rode `npm run vendor` e `npm run build` e clique em **Recarregar** na extensão. |
| "O Chrome alterou o nome ou o destino do arquivo" | A opção do Chrome que pergunta onde salvar cada arquivo (Configurações › Downloads) pode trocar o destino. Desative-a ou mantenha o nome sugerido. Caminhos com mais de 240 caracteres também são sinalizados. |
| Outro erro que você quer relatar | Use **Avançado › Exportar diagnóstico**, revise o arquivo (ele não tem cookies nem tokens) e abra uma [Issue](https://github.com/lucascorreaml/x-html/issues). |

A extensão depende do formato interno dos dados do X, que pode mudar sem aviso. Veja as [limitações conhecidas](docs/LIMITACOES.md).

## Privacidade

- Observa só as respostas de conteúdo de posts individuais que o próprio X já carregou; timeline, buscas e perfis ficam de fora.
- Guarda no navegador um cache de até 2.000 posts, os nomes dos arquivos e o histórico dos últimos salvamentos. As mídias temporárias são apagadas ao fim de cada salvamento.
- Não envia nada ao desenvolvedor, não usa analytics e não lê cookies nem cabeçalhos de autenticação. Ao buscar mídias, o navegador se conecta só aos servidores de mídia do X.
- Não roda em janelas anônimas.
- **Apagar dados locais** limpa o armazenamento da extensão sem tocar nos arquivos baixados. Remover a extensão também apaga esse armazenamento; os arquivos baixados você apaga separadamente.

Detalhes na [política de privacidade](PRIVACY.md) e na [justificativa das permissões](docs/PERMISSOES.md).

## Desenvolvimento e distribuição

```sh
npm test                 # testes offline com dados fictícios
npm run audit:public     # verificações automatizadas do conteúdo público
npm run build            # monta dist/extension
npm run release:source   # ZIP de fonte com lista explícita de inclusão
```

A CI do GitHub roda os mesmos passos a cada envio. O ZIP de fonte fica em `release/` com o hash SHA-256 ao lado. Ele inclui código, testes e documentação; não inclui dependências baixadas, capturas de sessão, artigos reais ou dados pessoais de desenvolvimento.

- [Arquitetura e build](docs/DESENVOLVIMENTO.md)
- [Como contribuir](CONTRIBUTING.md)
- [Segurança](SECURITY.md)
- [Histórico de alterações](CHANGELOG.md)
- [Dependências e licenças](THIRD_PARTY.md)
- [Repositório no GitHub](docs/GITHUB.md)

## Autoria e licença

Criado originalmente por [lucascorreaml](https://github.com/lucascorreaml). O código original do X-HTML está sob a [licença MIT](LICENSE). Cópias e redistribuições devem preservar o aviso de copyright e o texto da licença.

Componentes de terceiros mantêm suas próprias licenças. Em particular, a MIT do X-HTML não substitui a GPL do core FFmpeg obtido no build. Veja [THIRD_PARTY.md](THIRD_PARTY.md).
