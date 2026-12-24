(() => {
  if (window.__xArquivoObserver) return;
  Object.defineProperty(window,'__xArquivoObserver',{value:true,configurable:false});
  const CHANNEL='x-arquivo-v1';
  // Keep in sync with CAPTURE_OPERATIONS in core/messages.js (a test compares both lists).
  const operations=['TweetDetail','TweetResultByRestId','TweetResultsByRestIds','TweetResultsById','TweetResultById','ArticleResultByRestId','ArticleByTweetId','AudioSpaceById','BroadcastQuery'];
  // Old web app: x.com/i/api/graphql/<id>/<Operation>. 2026 web app: api.x.com/graphql/<id>/<Operation>.
  const pattern=new RegExp('^/(?:i/api/)?graphql/[^/]+/('+operations.join('|')+')(?:/|$)');
  const hosts=new Set(['x.com','api.x.com']);
  // Decided from the URL alone, so timeline and other responses are never copied or parsed again.
  const operationOf=url=>{try{const u=new URL(url,location.href);return hosts.has(u.hostname)?u.pathname.match(pattern)?.[1]||'':'';}catch{return '';}};

  // The relay (content.js) loads after the page starts running, so captures wait until it says it is ready.
  let relayReady=false;const waiting=[];
  const post=(operation,data,path,rate={},status=200)=>{
    const message={channel:CHANNEL,type:'CAPTURE',payload:{operation,status,rate,url:path,data}};
    if(relayReady)window.postMessage(message,location.origin);else if(waiting.length<20)waiting.push(message);
  };
  window.addEventListener('message',event=>{
    if(event.source!==window||event.data?.channel!==CHANNEL||event.data.type!=='RELAY_READY'||relayReady)return;
    relayReady=true;for(const message of waiting.splice(0))window.postMessage(message,location.origin);
  });

  const emit=(operation,body,url,headers,status)=>{
    if(typeof body!=='string'||body.length>5_000_000)return;
    let data;try{data=JSON.parse(body);}catch{return;}
    const rate={};for(const name of ['x-rate-limit-remaining','x-rate-limit-reset']){const v=headers?.get?.(name);if(v)rate[name]=v;}
    post(operation,data,new URL(url,location.href).pathname,rate,status);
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

  // 2026 web app: on a full page load the GraphQL results come inside streamed <script> tags that delete
  // themselves after running. The script node keeps its text, so a MutationObserver reads it. No code from
  // the page is evaluated here. Each result is a JS string literal holding the JSON answer, "{\"data\":…}".
  // Only the literal itself is matched: its wrapper changes ({kind:"Result.Ok",value:…} in November 2026,
  // {kind:0,value:…} in December), and matching the wrapper broke the capture.
  const MARK='"{\\"data\\":';
  const readLiteral=(src,quote)=>{
    let out='';
    for(let i=quote+1;i<src.length;i++){
      const c=src[i];
      if(c==='"')return {value:out,end:i};
      if(c!=='\\'){out+=c;continue;}
      const n=src[++i];
      if(n==='n')out+='\n';else if(n==='r')out+='\r';else if(n==='t')out+='\t';else if(n==='b')out+='\b';else if(n==='f')out+='\f';else if(n==='v')out+='\v';else if(n==='0')out+='\0';
      else if(n==='x'){out+=String.fromCharCode(parseInt(src.substr(i+1,2),16));i+=2;}
      else if(n==='u'){if(src[i+1]==='{'){const e=src.indexOf('}',i);if(e<0)return null;out+=String.fromCodePoint(parseInt(src.slice(i+2,e),16));i=e;}else{out+=String.fromCharCode(parseInt(src.substr(i+1,4),16));i+=4;}}
      else out+=n;
    }
    return null;
  };
  // Only results about individual posts are relayed; home timeline, viewer and sidebar data are ignored.
  const embeddedOperation=data=>{
    const d=data?.data;if(!d||typeof d!=='object')return '';
    if('threaded_conversation_with_injections_v2' in d)return 'TweetDetail';
    if('tweet_result_by_rest_id' in d||'tweetResult' in d)return 'TweetResultByRestId';
    return '';
  };
  const scanScript=text=>{
    if(typeof text!=='string'||!text.includes(MARK))return;
    for(let at=text.indexOf(MARK);at!==-1;at=text.indexOf(MARK,at)){
      const literal=readLiteral(text,at);if(!literal)return;
      at=literal.end;
      if(literal.value.length>5_000_000)continue;
      let data;try{data=JSON.parse(literal.value);}catch{continue;}
      const operation=embeddedOperation(data);
      if(operation)post(operation,data,location.pathname);
    }
  };
  // A <script> enters the page before all of its text has arrived, and the conversation is large enough to come in
  // several network chunks: reading at that moment lost it. A script is read once, when it is complete: after it ran
  // and removed itself, when the parser has moved past it, or when the page finished parsing.
  const unread=new Set();
  const complete=node=>!node.isConnected||Boolean(node.nextSibling)||document.readyState!=='loading';
  const readComplete=()=>{for(const node of unread)if(complete(node)){unread.delete(node);scanScript(node.textContent);}};
  const streamed=new MutationObserver(records=>{
    for(const r of records)for(const node of r.addedNodes)if(node.nodeName==='SCRIPT'&&!node.src)unread.add(node);
    readComplete();
  });
  streamed.observe(document,{childList:true,subtree:true});
  document.addEventListener('DOMContentLoaded',readComplete,{once:true});
  // Streaming ends with the first load; later navigations reach the fetch hook above.
  window.addEventListener('load',()=>setTimeout(()=>{readComplete();streamed.disconnect();},3000),{once:true});
})();
