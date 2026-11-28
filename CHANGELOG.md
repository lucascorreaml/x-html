# Histórico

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
