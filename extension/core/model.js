import { entityEntries,atomicContent } from './article.js';
const obj = v => v && typeof v === 'object' ? v : {};
const arr = v => Array.isArray(v) ? v : [];
// X serves two post shapes. Before 2026-11 (old web app): text, dates, counts and media under `legacy`.
// The 2026 web app (TanStack Start + Relay) moves them to `details`, `counts`, `media_entities2`,
// `url_entities`, `quoted_tweet_results` and `reply_to_results`. Every reader below accepts both.
const textOf = x => x?.note_tweet?.note_tweet_results?.result?.text || x?.details?.full_text || x?.legacy?.full_text || '';
const isPostShape = x => Boolean(x?.rest_id && (x.legacy || x.details));

function unwrap(x) {
  while (x && typeof x === 'object') {
    if (x.__typename === 'TweetWithVisibilityResults' && x.tweet) { x = x.tweet; continue; }
    // Result wrappers: {result} in the old shape, {id, rest_id, result} in the new one.
    if (x.result && !x.core && !x.legacy && !x.details) { x = x.result; continue; }
    break;
  }
  return x;
}

const NESTED_KEYS = ['user_results','quoted_status_result','quoted_tweet_results','nested_quoted_tweet_results','reply_to_results','reply_to_user_results','card_platform','media_entities','media_entities2'];
function collectTweetObjects(root, out = []) {
  if (!root || typeof root !== 'object') return out;
  if (Array.isArray(root)) { for (const v of root) collectTweetObjects(v, out); return out; }
  if (isPostShape(root) && root.core && root.__typename !== 'User') out.push(root);
  for (const [k,v] of Object.entries(root)) {
    if (NESTED_KEYS.includes(k)) continue;
    collectTweetObjects(v, out);
  }
  return out;
}

function authorOf(x) {
  const u = obj(unwrap(x?.core?.user_results?.result));
  const c = obj(u.core), legacy = obj(u.legacy), verification = obj(u.verification);
  const type = u.verified_type || verification.verified_type || legacy.verified_type;
  const badge = type === 'Government' ? 'government' : type === 'Business' ? 'business' : (u.is_blue_verified || verification.is_blue_verified ? 'blue' : '');
  return { id: String(u.rest_id || u.id || x.legacy?.user_id_str || ''), name: c.name || legacy.name || '', handle: c.screen_name || legacy.screen_name || '', avatar: u.avatar?.image_url || legacy.profile_image_url_https || '', badge };
}

// media_entities2 is authoritative when present: in the new shape legacy.entities.media only keeps stubs.
const rawMediaOf = x => Array.isArray(x?.media_entities2) ? x.media_entities2 : arr(x?.legacy?.extended_entities?.media || x?.legacy?.entities?.media);

function variantsFrom(v) {
  return arr(v).filter(x => x?.url).map(x => ({ url:x.url, bitrate:Number(x.bitrate ?? x.bit_rate ?? 0), contentType:x.content_type || '' })).sort((a,b) => b.bitrate-a.bitrate);
}

function mediaFrom(x) {
  const raw = rawMediaOf(x).filter(m => m && (m.media_url_https || m.video_info));
  return raw.map(m => ({ id:String(m.id_str || m.id || ''), type:m.type || 'unknown', url:(()=>{try{const u=new URL(m.media_url_https||'');if(u.hostname==='pbs.twimg.com'&&m.type==='photo')u.searchParams.set('name','orig');return u.href;}catch{return m.media_url_https||'';}})(), alt:m.ext_alt_text || '', width:m.original_info?.width || m.sizes?.large?.w || 0, height:m.original_info?.height || m.sizes?.large?.h || 0,
    variants:variantsFrom(m.video_info?.variants), durationMs:m.video_info?.duration_millis || 0, source:Array.isArray(x.media_entities2) ? 'media_entities2' : 'legacy.extended_entities.media' }));
}

// The 2026 web app spells the Draft.js content state in snake_case (entity_map, entity_ranges,
// inline_style_ranges, media_items, media_id, tweet_id); the renderer reads camelCase. Only keys change.
const camel = key => key.replace(/_([a-z0-9])/g, (_, c) => c.toUpperCase());
const camelKeys = v => Array.isArray(v) ? v.map(camelKeys) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([k, x]) => [camel(k), camelKeys(x)])) : v;

function articleFrom(x) {
  const a = x.article?.article_results?.result;
  if (!a) return null;
  const state = camelKeys(obj(a.content_state));
  // media_entities (old) or media_entities_results (2026, items wrapped in {result}).
  const entities = arr(a.media_entities || a.media_entities_results).map(item => {
    const e = obj(item?.result || item), info = obj(e.media_info);
    const mediaId = String(e.media_id || e.mediaId || '');
    return { id:mediaId, mediaId, type:info.__typename === 'ApiVideo' ? 'video' : 'photo', ...info, variants:variantsFrom(info.variants), kind:info.__typename || 'media' };
  });
  const cover = a.cover_media?.media_info || obj(a.cover_media_results?.result || a.cover_media_results).media_info;
  return { id:String(a.rest_id || a.id || ''), title:a.title || '', preview:a.preview_text || '', summary:a.summary_text || '', state:a.lifecycle_state || '', blocks:arr(state.blocks), entityMap:entityEntries(state.entityMap), mediaEntities:entities, cover:cover ? { ...cover, url:cover.original_img_url || cover.preview_image?.original_img_url || '', width:cover.original_img_width || cover.original_info?.width || 0, height:cover.original_img_height || cover.original_info?.height || 0 } : null };
}

// The same post can arrive several times on one page (in the 2026 app, an article comes once with its body
// from ArticleByTweetId and again without it from TweetDetail). A later copy never erases a fuller article body,
// and an article-only partial only contributes its article to a full post.
const blockCount = p => p?.article?.blocks?.length || 0;
export function mergeCaptured(previous, next) {
  if (next?.articleOnly) {
    if (!previous || previous.articleOnly) return blockCount(previous) > blockCount(next) ? previous : next;
    if (blockCount(previous) >= blockCount(next)) return previous;
    return { ...previous, article: { ...next.article, title: next.article.title || previous.article?.title || '' } };
  }
  if (!blockCount(previous)) return next;
  if ((next?.article?.blocks?.length || 0) >= previous.article.blocks.length) return next;
  return { ...next, article: { ...previous.article, ...(next.article ? { title: next.article.title || previous.article.title } : {}) } };
}

export function normalizeTweet(input) {
  const x = unwrap(input);
  const l = obj(x?.legacy), counts = obj(x?.counts), details = obj(x?.details);
  if (!isPostShape(x)) return null;
  const ids = arr(x.edit_control?.edit_control_initial?.edit_tweet_ids || x.edit_control?.edit_tweet_ids).map(String);
  const id = String(x.rest_id);
  const stableId = ids[0] || id;
  const urlSource = Array.isArray(x.url_entities) ? x.url_entities : arr(l.entities?.urls);
  const entities = urlSource.map(e => ({ url:e.url || '', expandedUrl:e.expanded_url || e.expandedUrl || '', displayUrl:e.display_url || '' }));
  const videoLike = rawMediaOf(x).find(m => m?.type === 'animated_gif');
  const createdAt = l.created_at || (Number.isFinite(details.created_at_ms) ? new Date(details.created_at_ms).toISOString() : '');
  const count = key => Number(counts[key] ?? l[key] ?? 0);
  const poll = (() => {
    const values = arr(x.card?.legacy?.binding_values);
    const get = k => { const v=values.find(v => v.key === k)?.value; return v?.string_value ?? (v?.boolean_value === undefined ? undefined : String(v.boolean_value)); };
    const choices = [];
    for (let i=1;i<=4;i++) { const label=get(`choice${i}_label`), votes=get(`choice${i}_count`); if (label != null) choices.push({label,votes:Number(votes||0)}); }
    return choices.length ? { choices, endAt:get('end_datetime_utc') || '', final:get('counts_are_final') === 'true' } : null;
  })();
  const quoteRaw=unwrap(x.quoted_status_result?.result || x.quoted_tweet_results?.result);
  const quote=isPostShape(quoteRaw)?{id:String(quoteRaw.rest_id),text:textOf(quoteRaw),author:authorOf(quoteRaw),media:mediaFrom(quoteRaw)}:null;
  const cardValues=arr(x.card?.legacy?.binding_values);
  const cardValue=key=>cardValues.find(v=>v.key===key)?.value?.string_value||'';
  const card=cardValues.length?{url:cardValue('card_url')||cardValue('vanity_url'),title:cardValue('title'),description:cardValue('description'),domain:cardValue('domain')||cardValue('vanity_url'),image:cardValue('thumbnail_image_large')||cardValue('thumbnail_image_original')}:null;
  const pivot = x.birdwatch_pivot;
  const noteText = pivot?.subtitle?.text || '';
  return { id, stableId, revisionIds:ids.length ? ids : [id], edited:ids.length > 1 && id !== stableId, text:textOf(x), createdAt, conversationId:String(l.conversation_id_str || id), replyToId:String(l.in_reply_to_status_id_str || x.reply_to_results?.rest_id || ''), author:authorOf(x), entities, media:mediaFrom(x).map(m => videoLike && m.type === 'video' ? {...m,type:'animated_gif'} : m), quote, card, article:articleFrom(x), poll, communityNote:pivot ? { text:noteText, entities:arr(pivot.subtitle?.entities).map(e => ({ expandedUrl:e.ref?.expandedUrl || e.ref?.expanded_url || e.ref?.url || '', text:e.ref?.title || e.ref?.url || '' })), title:pivot.title?.text || '' } : null, metrics:{ replies:count('reply_count'), retweets:count('retweet_count'), likes:count('favorite_count'), views:Number(x.views?.count||0) }, sensitive:Boolean(l.possibly_sensitive), provenance:{ typename:x.__typename || '', legacyText:Boolean(l.full_text), detailsText:Boolean(details.full_text), noteText:Boolean(x.note_tweet?.note_tweet_results?.result?.text) } };
}

// ArticleByTweetId (2026) answers {rest_id, result:{article, core}}: the article body without text, dates or
// counts. It becomes a partial post (articleOnly) that mergeCaptured later joins with the full post.
function collectArticleOnly(root, out = []) {
  if (!root || typeof root !== 'object') return out;
  if (Array.isArray(root)) { for (const v of root) collectArticleOnly(v, out); return out; }
  if (typeof root.rest_id === 'string' && root.result?.article && !isPostShape(root.result) && !isPostShape(root)) out.push({ id:root.rest_id, raw:root.result });
  for (const [k,v] of Object.entries(root)) if (!NESTED_KEYS.includes(k)) collectArticleOnly(v, out);
  return out;
}
function articleOnlyPost(id, raw) {
  return { id, stableId:id, revisionIds:[id], edited:false, text:'', createdAt:'', conversationId:id, replyToId:'', author:authorOf(raw), entities:[], media:[], quote:null, card:null, article:articleFrom(raw), poll:null, communityNote:null, metrics:{ replies:0, retweets:0, likes:0, views:0 }, sensitive:false, articleOnly:true, provenance:{ typename:raw.__typename || '', legacyText:false, detailsText:false, noteText:false } };
}

export function parseResponse(response, {operation=''} = {}) {
  const root = typeof response === 'string' ? JSON.parse(response) : response;
  const posts = [], unavailable = [], seen = new Set();
  for (const raw of collectTweetObjects(root)) {
    const p = normalizeTweet(raw);
    if (p && !seen.has(p.id)) { seen.add(p.id); posts.push(p); }
  }
  for (const { id, raw } of collectArticleOnly(root)) {
    const partial = articleOnlyPost(id, raw);
    if (!partial.article) continue;
    const at = posts.findIndex(p => p.id === id);
    if (at >= 0) posts[at] = mergeCaptured(posts[at], partial); else if (!seen.has(id)) { seen.add(id); posts.push(partial); }
  }
  const visit = (x, inheritedId = '') => {
    if (!x || typeof x !== 'object') return;
    if (Array.isArray(x)) return x.forEach(v => visit(v, inheritedId));
    const entryKey = typeof x.entryId === 'string' ? x.entryId : typeof x.entry_id === 'string' ? x.entry_id : '';
    const ownEntry = entryKey ? entryKey.match(/(?:tweet-|tombstone-)?(\d{10,})/)?.[1] : '';
    const currentId = ownEntry || inheritedId;
    if (x.__typename === 'TweetTombstone' || x.__typename === 'TweetUnavailable') unavailable.push({id:String(x.rest_id||x.tweet_id||currentId),reason:x.tombstone?.text?.text || x.reason || 'conteúdo indisponível'});
    for (const [k,v] of Object.entries(x)) {
      if ((k === 'tweet_results' || k === 'itemContent') && v && typeof v === 'object' && v.result?.__typename === 'TweetTombstone') {
        const id = String(v.result.rest_id || v.result.tweet_id || currentId);
        const reason = v.result.tombstone?.text?.text || 'conteúdo indisponível';
        if (!unavailable.some(p => p.id === id && p.reason === reason)) unavailable.push({id,reason});
      }
      visit(v, currentId);
    }
  };
  visit(root);
  return { posts, unavailable, operation };
}

export function articleBlocks(article) {
  const byId = new Map((article?.mediaEntities || []).map(m => [String(m.mediaId || m.id), m]));
  const entityByKey = new Map(entityEntries(article?.entityMap).map(e => [String(e.key), e.value]));
  return (article?.blocks || []).map(b => {
    if (b.type !== 'atomic') return { type:b.type || 'unstyled', text:b.text || '', data:b.data || {}, inlineStyleRanges:b.inlineStyleRanges || [], entityRanges:b.entityRanges || [] };
    const ref = (b.entityRanges || []).map(r => entityByKey.get(String(r.key))).find(Boolean);
    const decoded=atomicContent(ref);if(decoded)return decoded;
    const item = ref?.data?.mediaItems?.[0];
    if (item?.mediaId) return { type:'media', media:byId.get(String(item.mediaId)) || { id:String(item.mediaId), type:/video/i.test(item.mediaCategory||'')?'video':'photo' } };
    if (ref?.data?.tweetId) return {type:'embed',postId:String(ref.data.tweetId)};
    return {type:'unsupported',data:ref?.data || {}};
  });
}

export function chooseVariant(media) {
  const vs = arr(media?.variants).filter(v => v.url && !/\.m3u8(?:\?|$)/i.test(v.url));
  if (!vs.length) return null;
  return [...vs].sort((a,b) => Number(b.bitrate||0)-Number(a.bitrate||0))[0];
}

export function collectThread(posts, focalId) {
  const focal = posts.find(p => p.id === focalId);
  if (!focal) return [];
  const same = posts.filter(p => p.conversationId === focal.conversationId && p.author?.id && p.author.id === focal.author.id);
  const map = new Map(same.map(p => [p.id,p]));
  let root = focal;
  const seen = new Set();
  while (root.replyToId && map.has(root.replyToId) && !seen.has(root.id)) { seen.add(root.id); root = map.get(root.replyToId); }
  const ordered = [], used = new Set();
  while (root && !used.has(root.id)) {
    used.add(root.id); ordered.push(root);
    root = same.find(p => p.replyToId === root.id && !used.has(p.id));
  }
  return ordered;
}
