// Contracts for messages that cross a trust boundary (page -> content script -> worker -> offscreen).
// Everything here is pure so it can be tested without Chrome.

export const CAPTURE_OPERATIONS = Object.freeze(['TweetDetail','TweetResultByRestId','TweetResultsByRestIds','TweetResultsById','TweetResultById','ArticleResultByRestId','ArticleByTweetId','AudioSpaceById','BroadcastQuery']);
const captureOperations = new Set(CAPTURE_OPERATIONS);

export const FORMATS = Object.freeze(['html','markdown','media']);
export const SAVE_SOURCES = Object.freeze(['popup','button','contextmenu','shortcut','retry']);

export const STATUS_LABELS = Object.freeze({
  queued:'Na fila', capturing:'Preparando', saving:'Montando arquivo', downloading:'Baixando',
  complete:'Concluído', failed:'Falhou', interrupted:'Interrompido'
});

// Told to the person right after a save starts.
export function saveMessage({ count = 1, incomplete = '' } = {}) {
  const follow = 'Acompanhe pelo ícone do X-HTML.';
  if (count > 1) {
    if (incomplete === 'end') return `Salvando ${count} posts da thread. Ela continua no X: role até o fim dela, clique em "Mostrar respostas" e salve de novo para completar.`;
    if (incomplete === 'start') return `Salvando ${count} posts da thread, sem o começo dela. Abra o primeiro post e salve de novo para completar.`;
    return `Salvando a thread: ${count} posts. ${follow}`;
  }
  if (incomplete) return 'Salvando só este post: o X não entregou o resto da conversa. Se for uma thread, recarregue a página (F5) e salve de novo.';
  return `Salvamento iniciado. ${follow}`;
}

// Sliding-window limiter keyed per tab: `allow(key)` is false once `limit` calls happened within `windowMs`.
export function createRateLimiter(limit, windowMs, now = () => Date.now()) {
  const seen = new Map();
  return key => {
    const t = now(), recent = (seen.get(key) || []).filter(x => t - x < windowMs);
    if (recent.length >= limit) { seen.set(key, recent); return false; }
    recent.push(t); seen.set(key, recent);
    if (seen.size > 500) for (const k of seen.keys()) { if (k !== key) { seen.delete(k); break; } }
    return true;
  };
}

export const isPostId =value => typeof value === 'string' && /^\d{1,25}$/.test(value);

// Every name the extension produces: X/<base>.<ext>, X/<base>_NN.<ext> and X/<base>_midias/NN.<ext>.
export function isDownloadFilename(name) {
  return typeof name === 'string' && name.length <= 200
    && /^X\/[a-z0-9_-]{1,120}(?:_midias\/\d{2,4}\.(?:mp4|png|jpg)|\.(?:html|md|mp4|png|jpg))$/.test(name);
}

// Returns '' when a CAPTURE payload may be parsed, otherwise the reason it was refused.
export function captureProblem(payload) {
  if (!payload || typeof payload !== 'object') return 'payload';
  if (!captureOperations.has(payload.operation)) return 'operation';
  if (!payload.data || typeof payload.data !== 'object') return 'data';
  if (typeof payload.url !== 'string' || payload.url.length > 300) return 'url';
  return '';
}

export function captureRate(operation, rate) {
  const out = {};
  for (const name of ['x-rate-limit-remaining','x-rate-limit-reset']) {
    const value = rate?.[name];
    if (typeof value === 'string' && /^\d{1,12}$/.test(value)) out[name] = value;
  }
  return Object.keys(out).length ? { operation, ...out } : null;
}

// A normalized post (long articles included) stays far below this; anything larger is refused.
export const MAX_POST_CHARS = 1_000_000;
const postSize = p => { try { return JSON.stringify(p).length; } catch { return Infinity; } };

// Identifiers end up in file names, HTML ids and IndexedDB keys: keep only X's numeric ids.
export function trustedPosts(posts) {
  return (Array.isArray(posts) ? posts : [])
    .filter(p => isPostId(p?.id) && isPostId(p?.stableId) && (p.revisionIds || []).every(isPostId) && postSize(p) <= MAX_POST_CHARS)
    .map(p => ({
      ...p,
      conversationId: isPostId(p.conversationId) ? p.conversationId : '',
      replyToId: isPostId(p.replyToId) ? p.replyToId : '',
      replyToUserId: isPostId(p.replyToUserId) ? p.replyToUserId : '',
      inConversation: p.inConversation === true,
      threadMore: p.threadMore === true,
      quote: p.quote ? { ...p.quote, id: isPostId(p.quote.id) ? p.quote.id : '' } : null
    }));
}
