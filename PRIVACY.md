# Política de privacidade

Versão referente à extensão 1.2.0. Projeto independente de exportação local de posts e artigos do X.

## Finalidade e dados tratados

A extensão prepara arquivos locais a pedido do usuário. Para isso, observa respostas de conteúdo recebidas pela página do X e processa texto, autores e nomes de perfil, identificadores de posts, datas, links, métricas, artigos, mídias, texto alternativo e relações entre posts. Esses dados podem conter informações pessoais presentes nas publicações.

A observação se limita a uma lista fixa de operações de conteúdo de posts individuais, como as usadas pela página de um post e por artigos. Elas podem chegar pela rede ou já embutidas no HTML da página do post. Respostas da timeline, de buscas e de perfis não são lidas.

O armazenamento local do Chrome mantém:

- cache de até 2.000 posts observados;
- histórico dos últimos 50 salvamentos, incluindo o caminho real do arquivo informado pelo Chrome (que contém a pasta de downloads do usuário);
- até 200 registros de diagnóstico técnico;
- o registro de nomes de arquivo e as preferências.

O limite de quantidade do cache não representa um prazo de expiração. As mídias baixadas para montar um arquivo ficam guardadas só enquanto o salvamento está em andamento: são apagadas quando ele termina ou falha.

A extensão não pode ser ativada em janelas anônimas, para que o conteúdo visto nelas não vá para o armazenamento do perfil normal.

## Rede e compartilhamento

Não há servidor próprio, telemetria, publicidade, venda de dados, sincronização da extensão ou envio de conteúdo ao desenvolvedor. Não lemos cookies, senhas nem cabeçalhos de autenticação. A extensão não faz chamadas próprias à API do X para procurar conteúdo adicional. Quando você salva uma thread longa, ela aciona o botão "Mostrar respostas" da página, como você faria, e o próprio X carrega os posts que faltam. Isso só acontece ao salvar e pode ser desligado na opção **Salvar a thread inteira**.

O X recebe as requisições normais feitas pela página. Para obter as mídias, o navegador acessa os hosts `pbs.twimg.com` e `video.twimg.com`, com credenciais omitidas nas requisições feitas pela extensão. Hosts sob `video.pscp.tv` só podem ser utilizados após permissão opcional concedida pelo usuário. Esses serviços podem receber os dados técnicos normais de conexão, como IP e recurso solicitado; suas próprias políticas continuam aplicáveis.

Nenhum dado é transmitido ao desenvolvedor automaticamente. Se o usuário optar por compartilhar um diagnóstico ou um arquivo exportado, o compartilhamento é uma ação própria, fora da coleta automática da extensão.

## Arquivos exportados

HTML incorpora as mídias obtidas e bloqueia conexões externas ao abrir o documento. Clicar voluntariamente em um link externo abre o destino. Markdown referencia arquivos locais relativos. Os arquivos podem conter informações pessoais do conteúdo escolhido e ficam sob controle do usuário na pasta de downloads.

## Exclusão e controle

No popup, **Avançado › Apagar dados locais** remove o cache de posts, as mídias, o histórico de salvamentos e os diagnósticos. O registro de nomes de arquivo é mantido para que novos salvamentos não substituam arquivos antigos que tenham o mesmo nome.

O usuário também pode revogar a permissão opcional, desativar o acesso ao X ou remover a extensão em `chrome://extensions`. Remover a extensão elimina seu armazenamento no perfil Chrome. Isso não apaga arquivos que já foram baixados; eles devem ser excluídos pelo usuário no sistema de arquivos.

## Alterações e contato

Mudanças no tratamento de dados devem atualizar esta política e o histórico de versões. Para contato, use as [Issues do repositório](https://github.com/lucascorreaml/x-html/issues). Não publique dados pessoais ou credenciais em Issues. Problemas de segurança devem seguir [SECURITY.md](SECURITY.md).
