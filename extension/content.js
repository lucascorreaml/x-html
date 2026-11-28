(() => {
  const channel='x-arquivo-v1';
  const RELOAD='A extensão foi atualizada ou recarregada. Recarregue esta aba do X.';

  // Page -> extension relay. The worker validates operation, ids and size again before storing anything.
  window.addEventListener('message',event=>{
    if(event.source!==window||event.origin!==location.origin||event.data?.channel!==channel||event.data.type!=='CAPTURE')return;
    const p=event.data.payload;
    if(!p||typeof p.operation!=='string'||!p.data||typeof p.data!=='object')return;
    let size;try{size=JSON.stringify(p).length;}catch{return;}
    if(size>5_100_000)return;
    chrome.runtime.sendMessage({type:'CAPTURE',payload:p}).catch(()=>{});
  });
  // main.js holds captures made before this script loaded (data streamed with the page) until this signal.
  window.postMessage({channel,type:'RELAY_READY'},location.origin);

  // Short on-page notice; created up front so screen readers announce later changes.
  const toast=document.createElement('div');
  toast.className='x-arquivo-toast';toast.setAttribute('role','status');toast.setAttribute('aria-live','polite');
  document.documentElement.append(toast);
  let toastTimer;
  const notify=text=>{toast.textContent=String(text||'');clearTimeout(toastTimer);toastTimer=setTimeout(()=>{toast.textContent='';},6000);};

  // Capture happens on the post page (TweetDetail), so the button only appears there.
  const isPostPage=()=>/\/status\/\d+/.test(location.pathname);
  const idFromArticle=el=>{const a=el.querySelector('a[href*="/status/"]');const m=a?.href.match(/\/status\/(\d+)/);return m?.[1]||'';};
  // Anti-clickjacking: the page owns this DOM and could restyle the button (see-through, huge, moved under a click).
  // A click counts only if it lands on the button, the button keeps a normal size and nothing makes it see-through.
  // (IntersectionObserver v2 cannot be used: X's list items carry transforms and clipping, so it reports every
  // button as not visible.)
  const NOT_VISIBLE='Não foi possível confirmar que o botão estava visível. Role a página e tente de novo, ou use o popup ou Alt+Shift+S.';
  const alphaOf=color=>{const parts=String(color).match(/rgba?\(([^)]+)\)/)?.[1].split(/[\s,/]+/).filter(Boolean)||[];return parts.length>3?parseFloat(parts[3]):1;};
  const looksGenuine=(btn,event)=>{
    const r=btn.getBoundingClientRect();
    if(r.width<10||r.height<10||r.width>240||r.height>80)return false;
    // Mouse clicks are checked where they happened; keyboard activation (detail 0) at the button's centre.
    const x=event.detail?event.clientX:r.left+r.width/2,y=event.detail?event.clientY:r.top+r.height/2;
    const hit=document.elementFromPoint(x,y);
    if(!hit||(hit!==btn&&!btn.contains(hit)))return false;
    const own=getComputedStyle(btn);
    if(own.visibility!=='visible'||parseFloat(own.fontSize)<10||alphaOf(own.color)<0.6)return false;
    let opacity=1;
    for(let el=btn;el;el=el.parentElement){
      const cs=getComputedStyle(el);
      opacity*=parseFloat(cs.opacity);
      if(/opacity\(/.test(cs.filter)||cs.mixBlendMode!=='normal')return false;
    }
    return opacity>=0.9;
  };
  const save=async(postId,source)=>{try{return await chrome.runtime.sendMessage({type:'SAVE',postId,source});}catch{return {ok:false,error:RELOAD};}};
  const addButtons=()=>{
    if(!isPostPage()){for(const old of document.querySelectorAll('.x-arquivo-save'))old.remove();return;}
    // Posts are <article> elements with an action bar: data-testid="tweet" in the old web app, plain in the 2026 one.
    for(const article of document.querySelectorAll('article')){
      if(article.querySelector('.x-arquivo-save'))continue;
      if(!idFromArticle(article)||!article.querySelector('[role="group"]'))continue;
      const btn=document.createElement('button');btn.className='x-arquivo-save';btn.type='button';btn.textContent='Salvar';
      btn.setAttribute('aria-label','Salvar post com X-HTML');btn.title='Salvar post com X-HTML';
      btn.addEventListener('click',async event=>{
        event.preventDefault();event.stopPropagation();
        if(!event.isTrusted)return; // scripts on the page cannot press this button
        const id=idFromArticle(article);if(!id||btn.disabled)return;
        if(!looksGenuine(btn,event)){notify(NOT_VISIBLE);return;}
        btn.disabled=true;btn.textContent='Salvando…';
        const result=await save(id,'button');
        btn.textContent=result?.ok?'Iniciado ✓':'Não salvou';
        notify(result?.ok?'Salvamento iniciado. Acompanhe pelo ícone do X-HTML.':result?.error||'Não foi possível salvar.');
        setTimeout(()=>{btn.disabled=false;btn.textContent='Salvar';},2500);
      });
      (article.querySelector('[role="group"]')||article).append(btn);
    }
  };
  let scheduled=false;const observer=new MutationObserver(()=>{if(scheduled)return;scheduled=true;requestAnimationFrame(()=>{scheduled=false;addButtons();});});observer.observe(document.documentElement,{childList:true,subtree:true});addButtons();

  chrome.runtime.onMessage.addListener((message,sender,respond)=>{
    if(sender.id!==chrome.runtime.id)return false;
    if(message?.type==='NOTIFY'&&typeof message.text==='string'){notify(message.text);return false;}
    if(message?.type!=='SAVE_CURRENT')return false;
    const m=location.pathname.match(/\/status\/(\d+)/);
    const source=message.source==='shortcut'?'shortcut':'popup';
    if(!m){const result={ok:false,error:'Abra um post do X para salvar.'};if(message.notify)notify(result.error);respond(result);return false;}
    save(m[1],source).then(result=>{if(message.notify)notify(result?.ok?'Salvamento iniciado.':result?.error);respond(result);});
    return true;
  });
})();
