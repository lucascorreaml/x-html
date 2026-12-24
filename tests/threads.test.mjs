// Threads: capture, assembly, option and output. All data is fictional; only the structure mirrors X (December 2026).
import test from 'node:test';
import assert from 'node:assert/strict';
import { parseResponse, threadOf, exportScope, mergeCaptured } from '../extension/core/model.js';
import { trustedPosts, saveMessage, isDownloadFilename } from '../extension/core/messages.js';
import { renderHTML, renderMarkdown } from '../extension/core/render.js';
import { loadMain, streamedResult } from './fixtures/main-sandbox.mjs';

const user = (id, handle) => ({ __typename:'User', rest_id:id, core:{ name:handle, screen_name:handle }, avatar:{ image_url:'' } });
const autor = user('1', 'autor'), outra = user('2', 'outra');
const tweet = (id, author, replyTo, { text = `parte ${id}`, replyUser = author, conversation = '9001', extra = {} } = {}) => ({
  __typename:'Tweet', rest_id:id, core:{ user_results:{ result:author } }, details:{ full_text:text, created_at_ms:1767355200000 + Number(id) }, counts:{},
  legacy:{ conversation_id_str:conversation }, edit_control:{ edit_tweet_ids:[id] }, url_entities:[], media_entities2:[],
  ...(replyTo ? { reply_to_results:{ rest_id:replyTo }, reply_to_user_results:{ rest_id:replyUser.rest_id } } : {}), ...extra
});
const wrap = t => ({ id:'x', rest_id:t.rest_id, result:t });
const item = t => ({ entry_id:`conversationthread-tweet-${t.rest_id}`, item:{ content:{ __typename:'TimelineTweet', tweet_results:wrap(t) } } });
const showMore = { entry_id:'conversationthread-cursor-showmore-1', item:{ content:{ __typename:'TimelineTimelineCursor', cursor_type:'ShowMore', value:'abc' } } };
const top = t => ({ entry_id:`tweet-${t.rest_id}`, content:{ content:{ tweet_results:wrap(t) } } });
const module = (...items) => ({ entry_id:'conversationthread-1', content:{ __typename:'TimelineTimelineModule', items } });
const detail = (...entries) => ({ data:{ threaded_conversation_with_injections_v2:{ instructions:[{ __typename:'TimelineAddEntries', entries }] } } });
const chain = (from, count, first = '') => Array.from({ length:count }, (_, i) => tweet(String(from + i), autor, i ? String(from + i - 1) : first));
const capture = (...responses) => { const db = new Map(); for (const r of responses) for (const p of trustedPosts(parseResponse(r).posts)) db.set(p.id, mergeCaptured(db.get(p.id), p)); return [...db.values()].sort((a, b) => a.id < b.id ? -1 : 1); };
const ids = scope => scope.posts.map(p => p.id);

test('dados embutidos são capturados seja qual for o invólucro usado pelo X', async () => {
  for (const kind of ['"Result.Ok"', '0', '"Ok"']) {
    const main = await loadMain({ href:'https://x.com/autor/status/9001' });
    main.ready();
    main.addScript(streamedResult(detail(top(tweet('9001', autor))), undefined, kind));
    assert.equal(main.captures().length, 1, kind);
    assert.equal(main.captures()[0].payload.operation, 'TweetDetail');
  }
});

test('conversa que chega em pedaços pela rede é lida só quando está completa, uma única vez', async () => {
  const main = await loadMain({ href:'https://x.com/autor/status/9001' });
  main.ready();
  const [first, ...rest] = chain(9001, 14);
  main.addScriptInChunks(streamedResult(detail(top(first), module(...rest.map(item))), undefined, '0'));
  assert.equal(main.captures().length, 1);
  assert.equal(parseResponse(JSON.parse(JSON.stringify(main.captures()[0].payload.data))).posts.length, 14);
});

test('thread sai inteira e na ordem, salvando pelo primeiro post, pelo meio ou pelo último', () => {
  const [first, ...rest] = chain(9001, 14);
  const posts = capture(detail(top(first), module(...rest.map(item))));
  const all = Array.from({ length:14 }, (_, i) => String(9001 + i));
  for (const focal of ['9001', '9006', '9014']) {
    const scope = exportScope(posts, focal);
    assert.deepEqual(ids(scope), all, focal);
    assert.equal(scope.incomplete, '');
  }
});

test('ramos da thread entram, e respostas de outras pessoas ou a outras pessoas ficam de fora', () => {
  const posts = capture(detail(
    top(tweet('9001', autor)),
    module(item(tweet('9002', autor, '9001')), item(tweet('9003', autor, '9002'))),
    module(item(tweet('9010', autor, '9001'))), module(item(tweet('9011', autor, '9001'))),
    module(item(tweet('9020', outra, '9001', { replyUser:autor })), item(tweet('9021', autor, '9020', { replyUser:outra })))
  ));
  assert.deepEqual(ids(exportScope(posts, '9001')), ['9001','9002','9003','9010','9011']);
  assert.ok(ids(exportScope(posts, '9011')).includes('9011'), 'o post pedido está sempre no arquivo');
  assert.deepEqual(ids(exportScope(posts, '9021')), ['9021'], 'resposta a outra pessoa não puxa a thread');
});

test('ids de tamanhos diferentes mantêm a ordem do tempo', () => {
  const posts = capture(detail(top(tweet('998', autor, '', { conversation:'998' })), module(item(tweet('1002', autor, '998', { conversation:'998' }))), module(item(tweet('999', autor, '998', { conversation:'998' })))));
  assert.deepEqual(ids(exportScope(posts, '998')), ['998','999','1002']);
});

test('thread longa: o "mostrar mais" é reconhecido e a continuação completa a thread', () => {
  const [first, ...rest] = chain(9001, 31);
  const partial = detail(top(first), module(...rest.map(item), showMore));
  const before = exportScope(capture(partial), '9001');
  assert.equal(before.posts.length, 31); assert.equal(before.incomplete, 'end'); assert.equal(before.moreAfter, '9031');
  const more = { data:{ threaded_conversation_with_injections_v2:{ instructions:[{ __typename:'TimelineAddToModule', module_entry_id:'conversationthread-1', module_items:chain(9032, 5, '9031').map(item) }] } } };
  const after = exportScope(capture(partial, more), '9001');
  assert.equal(after.posts.length, 36); assert.equal(after.incomplete, ''); assert.equal(after.moreAfter, '');
});

test('"mostrar mais" numa conversa com outras pessoas não marca a thread como incompleta', () => {
  const posts = capture(detail(top(tweet('9001', autor)), module(item(tweet('9002', autor, '9001'))), module(item(tweet('9020', outra, '9001', { replyUser:autor })), item(tweet('9021', autor, '9020', { replyUser:outra })), showMore)));
  assert.equal(exportScope(posts, '9001').incomplete, '');
});

test('primeiro post capturado sozinho é sinalizado, e a conversa capturada não se perde depois', () => {
  const alone = { data:{ tweet_result_by_rest_id:wrap(tweet('9001', autor)) } }, full = detail(top(tweet('9001', autor)), module(item(tweet('9002', autor, '9001'))));
  assert.equal(exportScope(capture(alone), '9001').incomplete, 'unknown');
  assert.equal(threadOf(capture(alone, full), '9001').known, true);
  const later = threadOf(capture(full, alone), '9001');
  assert.equal(later.known, true); assert.equal(later.posts.length, 2);
  assert.equal(exportScope(capture({ data:{ tweet_result_by_rest_id:wrap(tweet('9005', autor, '9004')) } }), '9005').incomplete, 'start');
});

test('cópia reduzida do post, sem conversa, não desfaz a thread em nenhuma ordem de chegada', () => {
  const [a, b, c] = chain(9001, 3);
  const reduced = { __typename:'Tweet', rest_id:'9002', core:b.core, details:b.details, counts:{}, legacy:{ possibly_sensitive:false }, reply_to_results:{ rest_id:'9001' } };
  const page = detail(top(a), top(b), module(item(c))), sameAnswer = { data:{ ...page.data, tweet_result_by_rest_id:wrap(reduced) } }, reducedFirst = { data:{ tweet_result_by_rest_id:wrap(reduced), ...page.data } }, alone = { data:{ tweet_result_by_rest_id:wrap(reduced) } };
  for (const [name, answers] of Object.entries({ mesma:[sameAnswer], antesNaMesma:[reducedFirst], depois:[page, alone], antes:[alone, page] }))
    assert.deepEqual(ids(exportScope(capture(...answers), '9002')), ['9001','9002','9003'], name);
});

test('opção desligada salva só o post pedido; artigo é sempre salvo sozinho', () => {
  const posts = capture(detail(top(tweet('9001', autor)), module(item(tweet('9002', autor, '9001')))));
  assert.deepEqual(ids(exportScope(posts, '9002', false)), ['9002']);
  posts[0].article = { title:'Artigo', blocks:[] };
  assert.deepEqual(ids(exportScope(posts, '9001')), ['9001']);
  assert.deepEqual(exportScope(posts, '404').posts, []);
});

test('marcas de conversa vindas da página só entram como booleanos e ids numéricos', () => {
  const [p] = trustedPosts([{ id:'1', stableId:'1', revisionIds:['1'], replyToUserId:'<b>', inConversation:'sim', threadMore:1 }]);
  assert.equal(p.replyToUserId, ''); assert.equal(p.inConversation, false); assert.equal(p.threadMore, false);
});

test('HTML e Markdown trazem todos os posts, a contagem e o aviso quando falta parte', () => {
  const [first, ...rest] = chain(9001, 3);
  const { posts } = exportScope(capture(detail(top(first), module(...rest.map(item)))), '9001');
  const html = renderHTML({ post:posts[0], posts });
  assert.equal((html.match(/<article class="post thread">/g) || []).length, 3);
  assert.match(html, /Thread de @autor · 3 posts/); assert.doesNotMatch(html, /thread-warning" role/);
  assert.match(renderHTML({ post:posts[0], posts, incomplete:'end' }), /role="status">A thread continua no X/);
  const md = renderMarkdown({ post:posts[0], posts, incomplete:'end' });
  assert.match(md, /tipo: thread\nposts: 3\n/); assert.match(md, /> A thread continua no X/); assert.equal((md.match(/^### @autor/gm) || []).length, 3);
});

test('mensagem ao salvar diz quantos posts entraram e o que fazer se faltar parte', () => {
  assert.match(saveMessage({ count:14 }), /Salvando a thread: 14 posts/);
  assert.match(saveMessage({ count:31, incomplete:'end' }), /Mostrar respostas/);
  assert.match(saveMessage({ count:1, incomplete:'unknown' }), /F5/);
  assert.match(saveMessage({ count:1 }), /Salvamento iniciado/);
  assert.equal(isDownloadFilename('X/autor_parte_thread.html'), true); assert.equal(isDownloadFilename('X/autor_parte_thread_midias/01.jpg'), true);
});

test('links de post longo, de post citado e do cartão mostram o endereço real', () => {
  const link = n => ({ url:`https://t.co/${n}`, expanded_url:`https://exemplo.test/${n}`, display_url:`exemplo.test/${n}`, indices:[0, 1] });
  const note = (text, ...urls) => ({ note_tweet:{ note_tweet_results:{ result:{ text, entity_set:{ urls, hashtags:[], user_mentions:[] } } } } });
  const quoted = tweet('9100', outra, '', { extra:note('Citado https://t.co/q', link('q')) });
  const long = tweet('9001', autor, '', { text:'cortado…', extra:{ ...note('Longo https://t.co/a e https://t.co/b', link('a'), link('b')), quoted_tweet_results:wrap(quoted),
    card:{ legacy:{ binding_values:[{ key:'card_url', value:{ string_value:'https://t.co/b' } }, { key:'title', value:{ string_value:'Cartão' } }, { key:'domain', value:{ string_value:'exemplo.test' } }] } } } });
  const [post] = capture(detail(top(long)));
  const html = renderHTML({ post, posts:[post] });
  for (const n of ['a','b','q']) assert.match(html, new RegExp(`<a href="https://exemplo\\.test/${n}">exemplo\\.test/${n}</a>`));
  assert.match(html, /<a class="card" href="https:\/\/exemplo\.test\/b">/);
  assert.doesNotMatch(html, /t\.co/);
  const md = renderMarkdown({ post, posts:[post] });
  assert.match(md, /\[exemplo\.test\/a\]\(https:\/\/exemplo\.test\/a\)/); assert.match(md, /> .*\[exemplo\.test\/q\]/); assert.doesNotMatch(md, /t\.co/);
});
