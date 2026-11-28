# Limitações conhecidas

- A extensão depende dos formatos internos de conteúdo do X, que podem mudar sem aviso. Isso aconteceu em novembro de 2026, quando o X trocou o site; a versão 1.1.1 se adaptou.
- No site novo do X foram conferidos:
  - posts com texto, foto, link, citação e respostas;
  - artigos com subtítulos, parágrafos, blocos de código, capa, imagens e vídeos.

  Ainda não foram conferidos nele: posts incorporados dentro de artigos, enquetes, Notas da Comunidade e vídeos disponíveis só em HLS.
- No HTML, os vídeos ficam guardados dentro do próprio arquivo e são montados por um pequeno script quando chegam perto da tela. Por isso precisam de um navegador com JavaScript ligado, como Chrome, Edge ou Firefox. Pré-visualizações que não executam scripts mostram só a imagem de prévia. O X novo não informa a duração dos vídeos de artigos na legenda; o player mostra a duração depois de montado.
- Salva dados já carregados pelo site. Abra o conteúdo no X antes de tentar salvar. Um post incorporado que não tenha sido carregado pode aparecer como ausente.
- O botão **Salvar** aparece só na página de um post (endereço com `/status/`). Na timeline, abra o post primeiro; o menu de contexto sobre um link de post não aberto avisa que falta abri-lo.
- Salvar de novo o mesmo post substitui o arquivo anterior de mesmo nome. Posts diferentes com o mesmo início de texto recebem os sufixos `-2`, `-3` e assim por diante.
- Threads preservam a cadeia de respostas observada do mesmo autor. O fim da thread não é considerado comprovado sem evidência terminal; o HTML informa essa condição.
- Conteúdo indisponível, removido ou protegido não é contornado. Não há promessa de captura de tudo que existe na conta.
- MP4 usa a variante disponível de maior bitrate. HLS VOD tenta escolher a maior resolução e o áudio associado, com remux local. Playlists criptografadas, ao vivo ou incompletas são rejeitadas. Legendas HLS, Spaces e broadcasts não são funcionalidades completas anunciadas nesta versão.
- FFmpeg WebAssembly, Blobs e IndexedDB têm limites de memória e espaço. Não há garantia para arquivos de 1 GB ou maiores.
- O Chrome pode perguntar onde salvar de acordo com suas preferências. Nomes ou destinos alterados e caminhos acima de 240 caracteres são sinalizados. Antes de o Chrome retornar o destino, a extensão conhece apenas o caminho relativo.
- HTML bloqueia recursos externos e incorpora as mídias capturadas; clicar em um link externo é uma ação voluntária. O arquivo não promete uma cópia pixel a pixel da interface do X.
- A loja do Chrome não foi submetida nem aprovou este projeto. A publicação será uma etapa separada, após preparar a distribuição do runtime de terceiros, revisar os avisos, publicar a política de privacidade e preencher as informações exigidas pela loja.
