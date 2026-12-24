// Regression tests for the 1.1.0 audit fixes. All data is fictional.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';
import { renderHTML, renderHTMLStream, renderMarkdown } from '../extension/core/render.js';
import { mediaUrl } from '../extension/core/security.js';
import { shouldResumeJob, downloadErrorMessage } from '../extension/core/jobs.js';
import { CAPTURE_OPERATIONS, captureProblem, captureRate, trustedPosts, isDownloadFilename, isPostId, STATUS_LABELS, createRateLimiter, MAX_POST_CHARS } from '../extension/core/messages.js';
import { redact } from '../extension/core/security.js';
import { loadMain } from './fixtures/main-sandbox.mjs';

const source = path => readFile(new URL(`../extension/${path}`, import.meta.url), 'utf8');
const base = { id:'1', text:'oi', author:{ id:'u', handle:'a', name:'A' }, media:[], entities:[] };
const streamToText = async options => { let out=''; for await (const part of renderHTMLStream(options)) out += part; return out; };

test('id de post citado não injeta marcação no HTML exportado', () => {
  const post = { ...base, quote:{ id:'"><meta http-equiv=refresh content="0;url=https://attacker.example/">', text:'q', author:{name:'Q'}, media:[{id:'qv',type:'video'}] } };
  const html = renderHTML({ post, posts:[post], assets:new Map([['qv',{data:'AAAA',mime:'video/mp4'}]]) });
  assert.doesNotMatch(html, /<meta http-equiv=refresh/i);
  assert.doesNotMatch(html, /attacker\.example/);
});

test('id de mídia de artigo com aspas não quebra o carregador de vídeos', () => {
  const article = { title:'T', blocks:[{type:'atomic',entityRanges:[{key:0}]}], entityMap:[{key:0,value:{data:{mediaItems:[{mediaId:'v"1'}]}}}], mediaEntities:[{id:'v"1',mediaId:'v"1',type:'video'}] };
  const html = renderHTML({ post:{ ...base, article }, assets:new Map([['v"1',{data:'AAAA',mime:'video/mp4'}]]) });
  assert.match(html, /<video id="article-v1"/);
  assert.doesNotMatch(html, /id="article-v"/);
});

test('texto do post com marcador de stream não quebra nem mistura mídia', async () => {
  const plain = { ...base, text:'texto XSTREAM0END e XCHUNK0END fim' };
  assert.match(await streamToText({ post:plain, posts:[plain], assets:new Map() }), /XSTREAM0END e XCHUNK0END fim/);
  const withPhoto = { ...base, text:'antes XSTREAM0END depois', media:[{id:'m',type:'photo'}] };
  const html = await streamToText({ post:withPhoto, posts:[withPhoto], assets:new Map([['m',{blob:new Blob([new Uint8Array([1,2,3])]),mime:'image/png'}]]) });
  assert.match(html, /antes XSTREAM0END depois/);
  assert.match(html, /src="data:image\/png;base64,AQID"/);
});

test('links curtos são trocados numa só passada, sem aninhar atributos', () => {
  const post = { ...base, text:'veja https://t.co/a e https://t.co/ab',
    entities:[ {url:'https://t.co/a', expandedUrl:'https://ok.example/https://t.co/ab', displayUrl:'ok.example'},
               {url:'https://t.co/ab', expandedUrl:'https://b.example/x', displayUrl:'$` b.example'} ] };
  const html = renderHTML({ post, posts:[post] });
  assert.equal((html.match(/<a href=/g)||[]).length - 1, 2); // minus the "Original:" link
  assert.doesNotMatch(html, /href="[^"]*<a /);
  assert.match(html, />\$` b\.example<\/a>/);
});

test('Markdown não transforma texto do post em link, imagem ou HTML', () => {
  const post = { ...base, text:'[Clique](javascript:alert(1)) ![p](//attacker.example/p.png) <b>x</b> *ênfase*' };
  const md = renderMarkdown({ post, posts:[post], folder:'a_post' });
  assert.match(md, /\\\[Clique\\\]\(javascript:alert\(1\)\)/);
  assert.match(md, /!\\\[p\\\]\(\/\/attacker\.example\/p\.png\)/);
  assert.doesNotMatch(md, /(?<!\\)\[Clique(?<!\\)\]\(/);
  assert.doesNotMatch(md, /<b>/);
  assert.match(md, /\\\*ênfase\\\*/);
});

test('Markdown ainda cria links legítimos a partir das entidades', () => {
  const post = { ...base, text:'site https://t.co/z', entities:[{url:'https://t.co/z',expandedUrl:'https://exemplo.test/a(b)',displayUrl:'exemplo.test/a(b)'}] };
  const md = renderMarkdown({ post, posts:[post], folder:'a_post' });
  assert.match(md, /\[exemplo\.test\/a\(b\)\]\(https:\/\/exemplo\.test\/a%28b%29\)/);
});

test('URL de mídia com porta explícita é recusada', () => {
  assert.throws(() => mediaUrl('https://pbs.twimg.com:8443/media/a.jpg'), /porta/);
  assert.equal(mediaUrl('https://pbs.twimg.com/media/a.jpg').hostname, 'pbs.twimg.com');
});

test('nomes de download aceitos são só os que a extensão gera', () => {
  for (const ok of ['X/autor_titulo.html','X/autor_titulo.md','X/autor_titulo-2.mp4','X/autor_titulo_03.jpg','X/autor_titulo_midias/01.png'])
    assert.equal(isDownloadFilename(ok), true, ok);
  for (const bad of ['../x.html','X/../a.html','X/A.html','Downloads/a.html','X/a.exe','X/a/b/c.html','X/a_midias/../../x.jpg','X/.html', null])
    assert.equal(isDownloadFilename(bad), false, String(bad));
});

test('captura recusa operação fora da lista, dados ausentes e caminho enorme', () => {
  assert.equal(captureProblem({operation:'TweetDetail',data:{},url:'/i/api/graphql/x/TweetDetail'}), '');
  assert.equal(captureProblem({operation:'HomeTimeline',data:{},url:'/x'}), 'operation');
  assert.equal(captureProblem({operation:'TweetDetail',data:null,url:'/x'}), 'data');
  assert.equal(captureProblem({operation:'TweetDetail',data:{},url:'/'.repeat(301)}), 'url');
  assert.equal(captureProblem(null), 'payload');
  assert.deepEqual(captureRate('TweetDetail',{'x-rate-limit-remaining':'19','x-rate-limit-reset':'<script>'}), {operation:'TweetDetail','x-rate-limit-remaining':'19'});
  assert.equal(captureRate('TweetDetail',{}), null);
});

test('posts capturados só entram com identificadores numéricos do X', () => {
  const good = { id:'10', stableId:'10', revisionIds:['10'], conversationId:'10', replyToId:'9', quote:{id:'8'} };
  const out = trustedPosts([good, {...good,id:'10"><x'}, {...good,stableId:'../a'}, {...good,id:'11',stableId:'11',revisionIds:['11'],replyToId:'x',conversationId:'y',quote:{id:'"><meta>'}}]);
  assert.deepEqual(out.map(p=>p.id), ['10','11']);
  assert.equal(out[1].replyToId, '');
  assert.equal(out[1].conversationId, '', 'conversa desconhecida; threadOf usa o próprio id');
  assert.equal(out[1].quote.id, '');
  assert.equal(isPostId('123'), true); assert.equal(isPostId('12a'), false); assert.equal(isPostId(12), false);
});

test('interceptador lista as mesmas operações do worker e ignora respostas da timeline', async () => {
  const code = await source('main.js');
  const listed = JSON.parse(code.match(/const operations=(\[[^\]]+\])/)[1].replace(/'/g,'"'));
  assert.deepEqual(listed, [...CAPTURE_OPERATIONS]);
  let clones = 0;
  class CountingResponse extends Response { clone(){ clones++; return super.clone(); } }
  const main = await loadMain({ fetch:async()=>new CountingResponse('{"data":{}}',{status:200}) });
  main.ready();
  await main.page.fetch('https://x.com/i/api/graphql/hash/HomeTimeline?variables=%7B%7D');
  await new Promise(r=>setTimeout(r,0));
  assert.equal(clones, 0); assert.equal(main.captures().length, 0);
  await main.page.fetch('https://x.com/i/api/graphql/hash/TweetDetail');
  await new Promise(r=>setTimeout(r,0));
  assert.equal(clones, 1); assert.equal(main.captures().length, 1);
});

test('erros de download viram mensagens claras e não prometem reprocessamento inexistente', () => {
  assert.equal(downloadErrorMessage('USER_CANCELED'), 'Download cancelado.');
  assert.match(downloadErrorMessage('NETWORK_FAILED'), /rede/);
  assert.match(downloadErrorMessage('SERVER_FORBIDDEN'), /SERVER_FORBIDDEN/);
  assert.doesNotMatch(downloadErrorMessage(undefined), /manual/);
  assert.equal(STATUS_LABELS.complete, 'Concluído');
});

test('trabalho parado no meio dos downloads é retomado; concluído na fila não', () => {
  const now = 2_000_000, stale = new Date(now-130_000).toISOString(), fresh = new Date(now-10_000).toISOString();
  assert.equal(shouldResumeJob({status:'downloading',heartbeatAt:stale}, now), true);
  assert.equal(shouldResumeJob({status:'downloading',heartbeatAt:fresh}, now), false);
  assert.equal(shouldResumeJob({status:'downloading',heartbeatAt:stale,enqueueComplete:true}, now), false);
});

test('worker não usa import() dinâmico e o offscreen não depende do FFmpeg para carregar', async () => {
  assert.doesNotMatch(await source('background.js'), /\bimport\s*\(/);
  const offscreen = await source('offscreen.js');
  assert.doesNotMatch(offscreen, /^import[^\n]*vendor\//m);
  assert.match(offscreen, /import\('\.\/vendor\/ffmpeg\/package\/dist\/esm\/index\.js'\)/);
});

test('mensagens privilegiadas exigem remetente certo e o botão exige clique real', async () => {
  const bg = await source('background.js');
  assert.match(bg, /case 'DOWNLOAD_REQUEST':return fromOffscreen\(sender\)/);
  assert.match(bg, /case 'JOB_UPDATE':return fromOffscreen\(sender\)/);
  assert.match(bg, /case 'EXPORT_DIAGNOSTICS':return fromPopup\(sender\)/);
  assert.match(bg, /case 'CLEAR_DATA':return fromPopup\(sender\)/);
  assert.match(await source('content.js'), /if\(!event\.isTrusted\)return;/);
  assert.match(await source('offscreen.js'), /sender\.tab\)return false/);
});

test('manifesto bloqueia janela anônima e versão bate com o package.json', async () => {
  const m = JSON.parse(await source('manifest.json'));
  const pkg = JSON.parse(await readFile(new URL('../package.json', import.meta.url), 'utf8'));
  assert.equal(m.incognito, 'not_allowed');
  assert.equal(m.version, pkg.version);
});

test('limite por aba bloqueia rajadas e libera depois da janela', () => {
  let clock = 0; const allow = createRateLimiter(3, 1000, () => clock);
  assert.deepEqual([allow(1), allow(1), allow(1), allow(1)], [true, true, true, false]);
  assert.equal(allow(2), true, 'outra aba tem a própria cota');
  clock = 1001; assert.equal(allow(1), true);
});

test('post gigante é recusado antes de ir para o armazenamento', () => {
  const p = { id:'5', stableId:'5', revisionIds:['5'], text:'x'.repeat(MAX_POST_CHARS) };
  assert.equal(trustedPosts([p]).length, 0);
  assert.equal(trustedPosts([{ ...p, text:'curto' }]).length, 1);
});

test('diagnóstico oculta cookies de sessão do X escritos em texto livre', () => {
  const out = JSON.stringify(redact({ note:'cookie: ct0=abc123; auth_token=zzz9; lang=pt', ct0:'abc' }));
  assert.doesNotMatch(out, /abc123|zzz9|"abc"/);
  assert.match(out, /lang=pt/);
});

test('botão confere visibilidade e tamanho antes de salvar', async () => {
  const code = await source('content.js');
  assert.match(code, /if\(!looksGenuine\(btn,event\)\)\{notify\(NOT_VISIBLE\);return;\}/);
  assert.match(code, /document\.elementFromPoint\(x,y\)/);
  assert.match(code, /return opacity>=0\.9;/);
  assert.doesNotMatch(code, /trackVisibility/, 'IntersectionObserver v2 marks every button on the 2026 X layout as hidden');
});
