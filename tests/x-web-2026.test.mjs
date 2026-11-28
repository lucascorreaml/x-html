// The 2026 X web app (TanStack Start + Relay): new post shape, data streamed inside the page and new API host.
// All data is fictional; only the structure mirrors what the site serves.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { parseResponse, normalizeTweet, chooseVariant } from '../extension/core/model.js';
import { renderHTML } from '../extension/core/render.js';
import { loadMain, streamedResult } from './fixtures/main-sandbox.mjs';

const user = (id, handle, name) => ({ __typename:'User', id:'VXNlcjo'+id, rest_id:id, core:{ name, screen_name:handle, created_at_ms:1700000000000 }, avatar:{ image_url:`https://pbs.twimg.com/profile_images/${id}/a_normal.jpg` }, verification:{ is_blue_verified:true } });
const post = (id, { text = 'Texto de exemplo', author = user('u1','autor_exemplo','Autor de exemplo'), extra = {} } = {}) => ({
  __typename:'Tweet', id:'VHdlZXQ6'+id, rest_id:id,
  core:{ user_results:{ result:author } },
  details:{ full_text:text, created_at_ms:1767355200000, display_text_range:[0,text.length], hashtag_entities:[], cashtag_entities:[] },
  counts:{ reply_count:3, retweet_count:2, favorite_count:10, quote_count:1, bookmark_count:0 },
  views:{ count:'321' },
  legacy:{ possibly_sensitive:false, lang:'pt', conversation_id_str:id, entities:{ urls:[{ expanded_url:'https://exemplo.test/' }], media:[{ expanded_url:'https://x.com/stub' }] } },
  edit_control:{ __typename:'EditControlInitial', edit_tweet_ids:[id] },
  url_entities:[], media_entities2:[], mention_entities:[],
  ...extra
});
const wrap = result => ({ id:'VHdlZXRSZXN1bHRz'+result.rest_id, rest_id:result.rest_id, result });

const focal = post('501', {
  text:'Veja https://t.co/abc e a foto',
  extra:{
    url_entities:[{ __typename:'UrlEntity', url:'https://t.co/abc', expanded_url:'https://exemplo.test/pagina', display_url:'exemplo.test/pagina', indices:[5,20] }],
    media_entities2:[
      { __typename:'ApiMedia', type:'photo', id_str:'9001', media_url_https:'https://pbs.twimg.com/media/foto.jpg', original_info:{ width:1200, height:800 } },
      { __typename:'ApiMedia', type:'video', id_str:'9002', media_url_https:'https://pbs.twimg.com/media/capa.jpg', original_info:{ width:1920, height:1080 },
        video_info:{ duration_millis:12000, variants:[
          { content_type:'application/x-mpegURL', url:'https://video.twimg.com/amplify_video/9002/pl/lista.m3u8' },
          { content_type:'video/mp4', bitrate:832000, url:'https://video.twimg.com/amplify_video/9002/vid/avc1/640x360/baixa.mp4' },
          { content_type:'video/mp4', bitrate:10368000, url:'https://video.twimg.com/amplify_video/9002/vid/avc1/1920x1080/alta.mp4' }
        ] } }
    ],
    quoted_tweet_results:wrap(post('400', { text:'Post citado', author:user('u2','outra_conta','Outra conta') }))
  }
});
const reply = post('502', { text:'Continuação', extra:{ legacy:{ possibly_sensitive:false, conversation_id_str:'501' }, reply_to_results:{ __typename:'TweetResults', id:'x', rest_id:'501' } } });
const tweetDetail = { data:{
  threaded_conversation_with_injections_v2:{ instructions:[{ entries:[
    { entry_id:'tweet-501', sort_index:'1', content:{ __typename:'TimelineTimelineItem', content:{ __typename:'TimelineTweet', tweet_results:wrap(focal) } } },
    { entry_id:'conversationthread-502', sort_index:'0', content:{ __typename:'TimelineTimelineModule', items:[{ entry_id:'conversationthread-502-tweet-502', item:{ content:{ tweet_results:wrap(reply) } } }] } }
  ] }] },
  tweet_result_by_rest_id:wrap(focal)
} };

test('post no formato novo: texto, data, contadores, autor, links e citação', () => {
  const p = normalizeTweet(focal);
  assert.equal(p.text, 'Veja https://t.co/abc e a foto');
  assert.equal(p.createdAt, '2026-01-02T12:00:00.000Z');
  assert.deepEqual(p.metrics, { replies:3, retweets:2, likes:10, views:321 });
  assert.deepEqual({ name:p.author.name, handle:p.author.handle, badge:p.author.badge }, { name:'Autor de exemplo', handle:'autor_exemplo', badge:'blue' });
  assert.match(p.author.avatar, /^https:\/\/pbs\.twimg\.com\/profile_images\//);
  assert.deepEqual(p.entities, [{ url:'https://t.co/abc', expandedUrl:'https://exemplo.test/pagina', displayUrl:'exemplo.test/pagina' }]);
  assert.equal(p.quote.id, '400'); assert.equal(p.quote.text, 'Post citado'); assert.equal(p.quote.author.handle, 'outra_conta');
});

test('mídia vem de media_entities2, com a foto em tamanho original e o melhor MP4', () => {
  const p = normalizeTweet(focal);
  assert.deepEqual(p.media.map(m => [m.id, m.type]), [['9001','photo'], ['9002','video']]);
  assert.match(p.media[0].url, /name=orig/);
  assert.match(chooseVariant(p.media[1]).url, /1920x1080/);
  assert.equal(p.media[1].durationMs, 12000);
});

test('stub de mídia do legacy não vira mídia falsa quando media_entities2 está vazio', () => {
  assert.deepEqual(normalizeTweet(post('600')).media, []);
});

test('resposta na thread usa reply_to_results e a conversa do legacy', () => {
  const p = normalizeTweet(reply);
  assert.equal(p.replyToId, '501'); assert.equal(p.conversationId, '501');
});

test('TweetDetail novo: entradas com entry_id e invólucros {id, rest_id, result}, sem duplicar nem promover a citação', () => {
  const { posts } = parseResponse(tweetDetail, { operation:'TweetDetail' });
  assert.deepEqual(posts.map(p => p.id).sort(), ['501','502']);
});

test('HTML exportado a partir do formato novo troca o link curto e mostra a citação', () => {
  const p = normalizeTweet(focal);
  const html = renderHTML({ post:p, posts:[p], capturedAt:'2026-11-28T12:00:00Z' });
  assert.match(html, /<a href="https:\/\/exemplo\.test\/pagina">exemplo\.test\/pagina<\/a>/);
  assert.match(html, /Post citado/);
});

test('dados embutidos na página são capturados e só seguem quando o repasse fica pronto', async () => {
  const main = await loadMain({ href:'https://x.com/autor_exemplo/status/501' });
  const home = { data:{ home:{ home_timeline_urt:{ instructions:[] } } } };
  const tricky = JSON.parse(JSON.stringify(tweetDetail));
  tricky.data.threaded_conversation_with_injections_v2.note = 'aspas "x", barra \\ e <tag>   fim';
  main.addScript(streamedResult(home) + streamedResult(tricky));
  assert.equal(main.captures().length, 0, 'nada sai antes do repasse');
  main.ready();
  const captured = main.captures();
  assert.equal(captured.length, 1, 'timeline embutida é ignorada');
  assert.equal(captured[0].payload.operation, 'TweetDetail');
  assert.equal(captured[0].payload.url, '/autor_exemplo/status/501');
  assert.deepEqual(JSON.parse(JSON.stringify(captured[0].payload.data)), tricky); // the sandbox has its own Object prototype
  assert.deepEqual(parseResponse(captured[0].payload.data).posts.map(p => p.id).sort(), ['501','502']);
});

test('fetch no host novo api.x.com é reconhecido; outros hosts e operações não', async () => {
  const main = await loadMain({ fetch:async()=>new Response(JSON.stringify(tweetDetail)) });
  main.ready();
  for (const url of ['https://api.x.com/graphql/abc/TweetDetail?variables=%7B%7D','https://api.x.com/graphql/abc/HomeTimeline','https://evil.example/graphql/abc/TweetDetail','https://x.com/i/api/graphql/abc/TweetResultByRestId'])
    await main.page.fetch(url);
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(main.captures().map(c => c.payload.operation), ['TweetDetail','TweetResultByRestId']);
  assert.equal(main.captures()[0].payload.url, '/graphql/abc/TweetDetail');
});

test('botão procura posts como <article> com barra de ações, com ou sem data-testid', async () => {
  const code = await readFile(new URL('../extension/content.js', import.meta.url), 'utf8');
  assert.match(code, /document\.querySelectorAll\('article'\)/);
  assert.match(code, /article\.querySelector\('\[role="group"\]'\)/);
  assert.match(code, /type:'RELAY_READY'/);
});

// ---- Articles (2026): body from ArticleByTweetId in snake_case; TweetDetail repeats the post without it ----
const articleBody = {
  __typename:'Article', id:'QXJ0aWNsZUVudGl0eTo5', title:'Artigo no formato novo', preview_text:'Prévia',
  cover_media_results:{ id:'c', result:{ __typename:'ApiMedia', media_id:'700', media_info:{ __typename:'ApiImage', original_img_url:'https://pbs.twimg.com/media/capa-artigo.jpg', original_img_width:1600, original_img_height:900 } } },
  media_entities:[{ media_id:'777', media_info:{ __typename:'ApiImage', original_img_url:'https://pbs.twimg.com/media/figura.jpg' } }],
  metadata:{ first_published_at_secs:1767355200 },
  content_state:{
    blocks:[
      { key:'a1', type:'header-two', text:'Seção um', data:{}, entity_ranges:[], inline_style_ranges:[] },
      { key:'a2', type:'unstyled', text:'Texto com negrito e link', data:{ urls:[] }, entity_ranges:[{ key:0, offset:20, length:4 }], inline_style_ranges:[{ offset:10, length:7, style:'Bold' }] },
      { key:'a3', type:'atomic', text:' ', data:{}, entity_ranges:[{ key:1, offset:0, length:1 }], inline_style_ranges:[] },
      { key:'a4', type:'atomic', text:' ', data:{}, entity_ranges:[{ key:2, offset:0, length:1 }], inline_style_ranges:[] },
      { key:'a5', type:'atomic', text:' ', data:{}, entity_ranges:[{ key:3, offset:0, length:1 }], inline_style_ranges:[] }
    ],
    entity_map:[
      { key:'0', value:{ type:'LINK', data:{ url:'https://exemplo.test/fonte' } } },
      { key:'1', value:{ type:'MARKDOWN', data:{ markdown:'```js\nconst x = 1;\n```' } } },
      { key:'2', value:{ type:'MEDIA', data:{ media_items:[{ media_id:'777', media_category:'DraftTweetImage' }] } } },
      { key:'3', value:{ type:'DIVIDER', data:{} } }
    ]
  }
};
const articlePost = withBody => post('800', { text:'https://t.co/artigo', extra:{ article:{ article_results:{ id:'r', result: withBody ? articleBody : { __typename:'ArticleResult', title:articleBody.title, preview_text:'Prévia', cover_media_results:articleBody.cover_media_results, media_entities_results:[] } } } } });

test('artigo no formato novo: blocos, estilos, link, código, imagem, divisória e capa', async () => {
  const { articleBlocks } = await import('../extension/core/model.js');
  const p = normalizeTweet(articlePost(true));
  assert.equal(p.article.title, 'Artigo no formato novo');
  assert.equal(p.article.cover.url, 'https://pbs.twimg.com/media/capa-artigo.jpg');
  assert.deepEqual(articleBlocks(p.article).map(b => b.type), ['header-two','unstyled','code','media','divider']);
  assert.equal(articleBlocks(p.article)[3].media.mediaId, '777');
  const html = renderHTML({ post:p, posts:[p], capturedAt:'2026-11-28T12:00:00Z' });
  assert.match(html, /<h2>Seção um<\/h2>/);
  assert.match(html, /<strong>negrito<\/strong>/);
  assert.match(html, /<a href="https:\/\/exemplo\.test\/fonte">link<\/a>/);
  assert.match(html, /<pre><code class="language-js">const x = 1;<\/code><\/pre>/);
  assert.match(html, /<hr>/);
});

test('cópia do post sem o corpo do artigo não apaga o corpo já capturado', async () => {
  const { mergeCaptured } = await import('../extension/core/model.js');
  const full = normalizeTweet(articlePost(true)), bare = normalizeTweet(articlePost(false));
  assert.equal(bare.article.blocks.length, 0);
  const merged = mergeCaptured(full, { ...bare, observedAt:'depois' });
  assert.equal(merged.article.blocks.length, 5);
  assert.equal(merged.observedAt, 'depois');
  assert.equal(mergeCaptured(bare, full).article.blocks.length, 5, 'corpo que chega depois substitui o vazio');
  assert.equal(mergeCaptured(undefined, bare), bare);
});

// Real ArticleByTweetId shape: rest_id on the wrapper, and the inner result carries only article and core.
const articleByTweetId = { data:{ tweet_result_by_rest_id:{ id:'w', rest_id:'800', result:{ __typename:'Tweet', id:'t', core:{ user_results:{ result:user('u1','autor_exemplo','Autor de exemplo') } }, article:{ article_results:{ id:'r', result:articleBody } } } } } };
const bareDetail = { data:{ threaded_conversation_with_injections_v2:{ instructions:[{ entries:[{ entry_id:'tweet-800', content:{ content:{ tweet_results:wrap(articlePost(false)) } } }] }] }, tweet_result_by_rest_id:wrap(articlePost(false)) } };

test('resposta ArticleByTweetId vira complemento do post e se junta ao TweetDetail em qualquer ordem', async () => {
  const { mergeCaptured } = await import('../extension/core/model.js');
  const [partial] = parseResponse(articleByTweetId).posts;
  assert.equal(partial.id, '800'); assert.equal(partial.articleOnly, true); assert.equal(partial.article.blocks.length, 5);
  assert.equal(partial.author.handle, 'autor_exemplo');
  const [full] = parseResponse(bareDetail).posts;
  assert.equal(full.article.blocks.length, 0);
  for (const merged of [mergeCaptured(partial, full), mergeCaptured(full, partial)]) {
    assert.equal(merged.article.blocks.length, 5);
    assert.equal(merged.text, 'https://t.co/artigo');
    assert.equal(merged.createdAt, '2026-01-02T12:00:00.000Z');
    assert.equal(merged.articleOnly, undefined);
  }
});

test('consulta ArticleByTweetId pela rede também é capturada', async () => {
  const main = await loadMain({ fetch:async()=>new Response(JSON.stringify(articleByTweetId)) });
  main.ready();
  await main.page.fetch('https://api.x.com/graphql/abc/ArticleByTweetId?variables=%7B%7D');
  await new Promise(r => setTimeout(r, 0));
  assert.deepEqual(main.captures().map(c => c.payload.operation), ['ArticleByTweetId']);
  const [p] = parseResponse(JSON.parse(JSON.stringify(main.captures()[0].payload.data))).posts;
  assert.equal(p.article.blocks.length, 5);
});

// ---- Videos: poster frame, real proportions and a caption without block numbers or "0 s" ----
test('vídeo de artigo sai com imagem de prévia, proporção real e legenda sem "0 s"', () => {
  const body = JSON.parse(JSON.stringify(articleBody));
  body.media_entities = [{ id:'m', media_id:'990', media_info:{ __typename:'ApiVideo', preview_image:{ original_img_url:'https://pbs.twimg.com/amplify_video_thumb/990/img/quadro.jpg', original_img_width:1440, original_img_height:900 }, variants:[{ content_type:'video/mp4', bit_rate:2176000, url:'https://video.twimg.com/amplify_video/990/vid/avc1/1440x900/v.mp4' }] } }];
  body.content_state.entity_map[2] = { key:'2', value:{ type:'MEDIA', data:{ media_items:[{ media_id:'990', media_category:'AmplifyVideo' }] } } };
  const p = normalizeTweet(post('801', { extra:{ article:{ article_results:{ id:'r', result:body } } } }));
  const assets = new Map([['990', { data:'AAAA', mime:'video/mp4' }], ['poster:990', { data:'/9j/', mime:'image/jpeg' }]]);
  const html = renderHTML({ post:p, posts:[p], assets });
  assert.match(html, /<video id="article-990"[^>]* width="1440" height="900" poster="data:image\/jpeg;base64,\/9j\/"><\/video><figcaption>Vídeo<\/figcaption>/);
  assert.doesNotMatch(html, /· 0 s/);
});

test('vídeo de post e de citação também ganham prévia e proporção quando há asset de prévia', () => {
  const p = normalizeTweet(focal);
  const assets = new Map([['9002', { data:'AAAA', mime:'video/mp4' }], ['poster:9002', { data:'/9j/', mime:'image/jpeg' }]]);
  const html = renderHTML({ post:p, posts:[p], assets });
  assert.match(html, /<video id="v-0-9002" data-media-id="9002" controls preload="none" playsinline width="1920" height="1080" poster="data:image\/jpeg;base64,\/9j\/"><\/video><figcaption>Vídeo · 12 s<\/figcaption>/);
  const noPoster = renderHTML({ post:p, posts:[p], assets:new Map([['9002', { data:'AAAA', mime:'video/mp4' }]]) });
  assert.match(noPoster, /playsinline width="1920" height="1080"><\/video>/, 'sem prévia, continua só com a proporção');
});

test('vídeo do HTML é montado antes do clique e a página não dispara play por conta própria', () => {
  const p = normalizeTweet(focal);
  const html = renderHTML({ post:p, posts:[p], assets:new Map([['9002', { data:'AAAA', mime:'video/mp4' }]]) });
  const loader = html.match(/<script nonce="[^"]+">([\s\S]*?)<\/script>/)[1];
  assert.match(loader, /new IntersectionObserver\(/, 'monta o vídeo quando ele se aproxima da tela');
  assert.match(loader, /else load\(\);/, 'sem IntersectionObserver, monta na hora');
  assert.doesNotMatch(loader, /\.play\(/, 'o play fica com os controles do navegador');
});
