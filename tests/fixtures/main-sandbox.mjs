// Runs extension/main.js in a minimal fake page so tests can drive fetch, streamed <script> tags and the relay handshake.
import { readFile } from 'node:fs/promises';
import vm from 'node:vm';

export async function loadMain({ fetch = async () => new Response('{}'), href = 'https://x.com/home' } = {}) {
  const source = await readFile(new URL('../../extension/main.js', import.meta.url), 'utf8');
  const posted = [], listeners = [];
  let observerCallback = null;
  const page = {
    __xArquivoObserver: false,
    fetch,
    postMessage: value => { posted.push(value); for (const listener of listeners) listener({ source: page, data: value }); },
    addEventListener: (type, listener) => { if (type === 'message') listeners.push(listener); }
  };
  class FakeMutationObserver { constructor(callback) { observerCallback = callback; } observe() {} disconnect() {} }
  class FakeXHR { open() {} send() {} addEventListener() {} }
  const url = new URL(href);
  vm.runInNewContext(source, { window: page, document: {}, location: { origin: url.origin, href, pathname: url.pathname }, URL, Headers, Response, XMLHttpRequest: FakeXHR, MutationObserver: FakeMutationObserver, setTimeout, clearTimeout });
  return {
    page,
    captures: () => posted.filter(m => m.type === 'CAPTURE'),
    ready: () => page.postMessage({ channel: 'x-arquivo-v1', type: 'RELAY_READY' }),
    addScript: text => observerCallback([{ addedNodes: [{ nodeName: 'SCRIPT', src: '', textContent: text }] }])
  };
}

// Encodes a value the way X's streamed page scripts do: a JS string literal holding JSON, with "<" written as \x3C.
export function streamedResult(json, key = 'query{"focalTweetId":"1"}') {
  const literal = '"' + JSON.stringify(json).replace(/\\/g, '\\\\').replace(/"/g, '\\"').replace(/</g, '\\x3C').replace(/\u2028/g, '\\u2028') + '"';
  return `($R=>$R[50].next($R[58]={kind:1,requestId:3,key:${JSON.stringify(key)},result:$R[59]={kind:"Result.Ok",value:${literal}}}))($R["tsr"]);document.currentScript.remove()`;
}
