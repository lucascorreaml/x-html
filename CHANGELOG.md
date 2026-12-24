# Histórico

## 1.2.0

Threads:

- Nova opção **Salvar a thread inteira** no popup, ligada por padrão. Vale para HTML, Markdown e Só mídias, a partir de qualquer post da thread.
- A thread reúne todos os posts do autor que respondem só a ele mesmo, na ordem de leitura, inclusive quando ele responde várias vezes ao próprio primeiro post. Respostas de outras pessoas ficam de fora.
- Threads longas: o X entrega 30 posts por vez. Ao salvar, a extensão aciona o botão "Mostrar respostas" da própria página até completar a thread (até cerca de 600 posts).
- O arquivo se chama `autor_titulo_thread` e não substitui o de um post salvo sozinho.
- O arquivo, o aviso na página e o popup dizem quantos posts entraram e avisam quando falta parte.

Correções na captura, que faziam sair só o primeiro post ou nenhum:

- O X mudou de novo o invólucro dos dados embutidos na página (`{kind:"Result.Ok"}` virou `{kind:0}`). A leitura não depende mais dele.
- A conversa é grande e chega em pedaços pela rede; a extensão lia o trecho antes de ele estar completo e o perdia. Agora lê só trechos completos.
- Salvar logo depois de abrir o post espera a conversa chegar, por até 5 segundos.
- O X também envia cópias reduzidas do post, sem os dados da conversa. Elas não substituem mais a cópia completa.

Links:

- Em posts longos, os links do texto saíam crus (`https://t.co/…`). Agora mostram e abrem o endereço real, assim como em posts citados e nos cartões de link.

## 1.1.3

- No HTML, o vídeo não carregava quando se clicava no botão de play da barra de controles; só tocava com um clique no meio da imagem. Os controles do navegador não avisam a página do clique, e o vídeo só era montado depois de um clique. Agora o vídeo é montado assim que chega perto da tela, antes de qualquer clique, e os controles do navegador funcionam normalmente. A página não dispara mais o play por conta própria, o que evitava conflito com o play/pausa do navegador. A duração aparece nos controles assim que o vídeo é montado.
- Arquivos salvos antes desta versão continuam com o problema: salve-os de novo.

## 1.1.2

- No HTML, o vídeo aparecia como uma faixa preta estreita marcando "0:00", com a legenda "43 · 0 s" (o número do bloco e uma duração zerada que o X novo não informa). Parecia um vídeo com erro, embora tocasse ao clicar. Agora:
  - o vídeo mostra a imagem de prévia fornecida pelo X;
  - aparece desde o início na proporção real;
  - a legenda diz "Vídeo" e só mostra a duração quando ela é conhecida.
- A imagem de prévia é baixada do mesmo servidor de imagens já autorizado (`pbs.twimg.com`) e embutida no arquivo; a falta dela não impede o salvamento.

## 1.1.1

O X trocou o site em novembro de 2026, e a extensão parou de reconhecer os posts ("O X ainda não entregou os dados deste post") e de mostrar o botão **Salvar**. Mudou o seguinte no X:

- os dados do post agora chegam embutidos no HTML da página;
- as consultas foram para `api.x.com`;
- os posts ganharam um formato novo;
- o marcador `data-testid="tweet"` sumiu.

O que a extensão faz agora:

- Lê os dados que o X embute na página do post. São trechos de script que se apagam sozinhos; nenhum código da página é executado.
- Reconhece as consultas em `api.x.com/graphql/…`, além de `x.com/i/api/graphql/…`.
- Entende o formato novo dos posts (`details`, `counts`, `media_entities2`, `url_entities`, `quoted_tweet_results`, `reply_to_results`) sem deixar de aceitar o antigo.
- Encontra os posts como `<article>` com barra de ações, com ou sem o marcador antigo.
- Segura numa fila curta o que é capturado antes de o script de repasse carregar.
- **Artigos:** o corpo vem numa consulta própria (`ArticleByTweetId`), que traz só o artigo e chega no meio das outras. A extensão reconhece essa resposta e a junta com o post completo, em qualquer ordem; uma cópia do post sem o corpo não apaga mais o corpo já capturado. Também lê o formato novo do conteúdo (`content_state` com `entity_map`, `entity_ranges` e `inline_style_ranges`) e a capa em `cover_media_results`.
- Refaz a proteção do botão contra clique disfarçado. O IntersectionObserver v2 considerava invisível todo botão do X novo; a checagem agora usa o ponto do clique, o tamanho, a opacidade e a cor do botão.

## 1.1.0

Correções:

- **Exportar diagnóstico** voltou a funcionar; antes gerava sempre um arquivo vazio.
- Pacote sem FFmpeg não trava mais todos os salvamentos: o FFmpeg só é carregado para vídeos HLS, e a falta dele gera uma mensagem clara.
- O botão no post não fica mais preso com o texto do erro.
- Downloads interrompidos mostram o motivo real.
- Texto de post contendo marcadores internos não quebra mais o HTML exportado.
- Links com parênteses não quebram mais no Markdown.
- Um segundo salvamento pedido durante outro entra na fila, em vez de esperar o próximo alarme.

Segurança:

- Identificadores saneados no HTML exportado.
- Links trocados numa única passada.
- Markdown não transforma texto do post em link, imagem ou HTML.
- Mensagens privilegiadas aceitas só do remetente esperado.
- O botão exige clique real.
- Capturas validadas no worker: lista de operações, ids numéricos e tamanhos.
- Porta explícita recusada em URLs de mídia.
- Permissão opcional dos Spaces conferida antes de qualquer requisição.

Desempenho e privacidade:

- Respostas da timeline não são mais copiadas nem interpretadas.
- Mídias temporárias apagadas ao fim de cada salvamento.
- Histórico e diagnósticos com limite.
- Novo **Apagar dados locais**.
- Janela anônima bloqueada.
- O documento de processamento é fechado quando ocioso, e o FFmpeg é sempre encerrado.
- O alarme de retomada só existe enquanto há trabalho pendente e é recriado quando o worker inicia.

Interface:

- Popup com estados em português, lista vazia sinalizada, **Tentar de novo** e seção **Avançado**.
- **Salvar post atual** fica desativado fora de um post.
- Avisos na página para o botão, o atalho e o menu de contexto.
- O botão aparece só na página do post, onde os dados existem.

## 1.0.4

## 1.0.4

- Métricas exportadas limitadas a respostas, reposts, curtidas e visualizações.
- Documentação e modelo de dados alinhados ao salvamento manual de posts, artigos e mídias.

## 1.0.3

- Preparação do código-fonte para GitHub, com documentação, CI e empacotamento por lista explícita de inclusão.
- Dados de testes integralmente fictícios; remoção de capturas e planos de funcionalidades descartadas.
- Caminho de downloads portátil, sem diretório de usuário fixo.
- Preparação das dependências com versão e SHA-512 fixados, sem executar scripts npm de terceiros.
- Exemplos dos gabaritos substituídos por conteúdo fictício, preservando seus estilos.
- Redução de permissões e remoção de amostras de conteúdo dos novos diagnósticos.

## 1.0.2

- Códigos e divisórias de artigos preservados em HTML e Markdown.
- Correções de links e de delimitadores Markdown.

## 1.0.1

- Tipo HTML e nome de download corrigidos.
- Fluxo limitado ao salvamento manual nos três formatos.

## 1.0.0

- Primeira versão de desenvolvimento local para salvar posts, artigos e mídias.
