(() => {
  if (window.__xArquivoObserver) return;
  Object.defineProperty(window,'__xArquivoObserver',{value:true,configurable:false});
  // Keep in sync with CAPTURE_OPERATIONS in core/messages.js (a test compares both lists).
  const operations=['TweetDetail','TweetResultByRestId','TweetResultsByRestIds','TweetResultsById','TweetResultById','ArticleResultByRestId','AudioSpaceById','BroadcastQuery'];
  const pattern=new RegExp('/i/api/graphql/.*/('+operations.join('|')+')(?:/|$)');
  // Decided from the URL alone, so timeline and other responses are never copied or parsed again.
  const operationOf=url=>{try{return new URL(url,location.href).pathname.match(pattern)?.[1]||'';}catch{return '';}};
  const emit=(operation,body,url,headers,status)=>{
    if(typeof body!=='string'||body.length>5_000_000)return;
    let data;try{data=JSON.parse(body);}catch{return;}
    const rate={};for(const name of ['x-rate-limit-remaining','x-rate-limit-reset']){const v=headers?.get?.(name);if(v)rate[name]=v;}
    window.postMessage({channel:'x-arquivo-v1',type:'CAPTURE',payload:{operation,status,rate,url:new URL(url,location.href).pathname,data}},location.origin);
  };
  const originalFetch=window.fetch;
  window.fetch=async function(...args){
    const response=await originalFetch.apply(this,args);
    try{const url=String(args[0]?.url||args[0]||''),operation=operationOf(url);if(operation)response.clone().text().then(t=>emit(operation,t,url,response.headers,response.status)).catch(()=>{});}catch{}
    return response;
  };
  const open=XMLHttpRequest.prototype.open,send=XMLHttpRequest.prototype.send;
  XMLHttpRequest.prototype.open=function(method,url,...rest){this.__xArquivoUrl=String(url);this.__xArquivoOperation=operationOf(this.__xArquivoUrl);return open.call(this,method,url,...rest);};
  XMLHttpRequest.prototype.send=function(...args){
    const operation=this.__xArquivoOperation;
    if(operation)this.addEventListener('load',()=>{try{const raw=this.getAllResponseHeaders();const headers=raw?new Headers(raw.split(/\r?\n/).filter(Boolean).map(x=>{const i=x.indexOf(':');return [x.slice(0,i),x.slice(i+1).trim()];})):null;emit(operation,this.responseText,this.__xArquivoUrl,headers,this.status);}catch{}},{once:true});
    return send.apply(this,args);
  };
})();
