import { all } from './core/db.js';
import { STATUS_LABELS } from './core/messages.js';
import { exportScope } from './core/model.js';

const $=id=>document.getElementById(id);
const say=text=>{$('status').textContent=text;};
const PSCP_ORIGINS=['https://*.video.pscp.tv/*'];
const ACTIVE=['queued','capturing','saving','downloading'];

const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
const postId=(tab?.url||'').match(/^https:\/\/x\.com\/[^/?#]+\/status\/(\d+)/)?.[1]||'';
const onPost=Boolean(postId);
const saveButton=$('save');
saveButton.disabled=!onPost;
if(!onPost)$('context').textContent='Abra um post ou artigo no X para salvar. No post, também aparece o botão Salvar.';

const {format}=await chrome.storage.local.get({format:'html'});
$('format').value=format;
$('format').addEventListener('change',()=>chrome.storage.local.set({format:$('format').value}));

const threadBox=$('thread');
threadBox.checked=(await chrome.storage.local.get({thread:true})).thread!==false;
async function showThread(){
  const scope=postId&&threadBox.checked?exportScope(await all('posts'),postId):null,n=scope?.posts.length||0;
  $('thread-info').textContent=n>1?`Thread com ${n} posts carregados.${scope.moreAfter?' O restante é carregado ao salvar.':''}`:'';
}
threadBox.addEventListener('change',async()=>{await chrome.storage.local.set({thread:threadBox.checked});await showThread();});
await showThread();

saveButton.addEventListener('click',async()=>{
  saveButton.disabled=true;saveButton.setAttribute('aria-busy','true');say('Solicitando o salvamento…');
  try{const res=await chrome.tabs.sendMessage(tab.id,{type:'SAVE_CURRENT',source:'popup'});say(res?.ok?res.message.replace(' Acompanhe pelo ícone do X-HTML.',' Acompanhe abaixo.'):res?.error||'Não foi possível salvar. Abra o post no X.');}
  catch{say('Recarregue a aba do X e aguarde o post carregar.');}
  finally{saveButton.disabled=!onPost;saveButton.removeAttribute('aria-busy');refresh();showThread();}
});

$('diagnostics').addEventListener('click',async()=>{
  const r=await chrome.runtime.sendMessage({type:'EXPORT_DIAGNOSTICS'}).catch(()=>null);
  if(!r?.ok){say('Não foi possível ler os diagnósticos.');return;}
  if(!r.items.length){say('Não há diagnósticos registrados.');return;}
  const blob=new Blob([JSON.stringify({generatedAt:new Date().toISOString(),items:r.items},null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=document.createElement('a');
  a.href=url;a.download='x-html-diagnostics.json';a.click();setTimeout(()=>URL.revokeObjectURL(url),30000);
  say(`Diagnóstico exportado (${r.items.length} ${r.items.length===1?'registro':'registros'}), sem cookies ou tokens. Revise antes de compartilhar.`);
});

$('pscp').hidden=await chrome.permissions.contains({origins:PSCP_ORIGINS});
$('pscp').addEventListener('click',async()=>{const ok=await chrome.permissions.request({origins:PSCP_ORIGINS});$('pscp').hidden=ok;say(ok?'Permissão concedida para gravações de Spaces.':'Permissão não concedida.');});

// Two-step confirmation (dialogs are unreliable inside extension popups).
let armed=null;
$('clear').addEventListener('click',async()=>{
  const button=$('clear');
  if(!armed){
    button.textContent='Clique de novo para confirmar';
    say('Isso apaga o cache de posts, as mídias temporárias, o histórico e os diagnósticos. Os arquivos já baixados não são afetados, e a lista de nomes de arquivo é mantida para não sobrescrevê-los.');
    armed=setTimeout(()=>{armed=null;button.textContent='Apagar dados locais';},6000);return;
  }
  clearTimeout(armed);armed=null;button.textContent='Apagar dados locais';
  const r=await chrome.runtime.sendMessage({type:'CLEAR_DATA'}).catch(()=>null);
  say(r?.ok?'Dados locais apagados.':r?.error||'Não foi possível apagar os dados.');
  lastSignature='';refresh();
});

function jobItem(job){
  const li=document.createElement('li');
  const name=document.createElement('span');name.className='name';name.textContent=job.base||'post';
  const state=document.createElement('span');state.className=`state ${job.status}`;state.textContent=STATUS_LABELS[job.status]||job.status;
  li.append(name,state);
  if(job.threadCount>1){const info=document.createElement('span');info.className='error';info.textContent=`Thread com ${job.threadCount} posts${job.threadIncomplete?' (incompleta: há mais posts no X)':''}`;li.append(info);}
  if(job.error){const error=document.createElement('span');error.className='error';error.textContent=job.error;li.append(error);}
  if(ACTIVE.includes(job.status)&&job.status!=='queued'){const p=document.createElement('progress');p.max=100;p.value=job.progress||0;p.setAttribute('aria-label',`Progresso de ${job.base||'post'}`);li.append(p);}
  if(job.status==='failed'&&job.postId){
    const retry=document.createElement('button');retry.type='button';retry.className='secondary small';retry.textContent='Tentar de novo';
    retry.addEventListener('click',async()=>{retry.disabled=true;const r=await chrome.runtime.sendMessage({type:'SAVE',postId:job.postId,source:'retry',format:job.format,thread:job.thread}).catch(()=>null);say(r?.ok?'Nova tentativa iniciada.':r?.error||'Não foi possível tentar de novo.');refresh();});
    li.append(retry);
  }
  return li;
}
// Re-render only when something changed, so focus and clicks on "Tentar de novo" are not lost.
let lastSignature='';
async function refresh(){
  const jobs=(await all('jobs')).sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))).slice(0,6);
  const signature=JSON.stringify(jobs.map(j=>[j.id,j.status,j.progress,j.error,j.base]));
  if(signature===lastSignature)return;lastSignature=signature;
  if(!jobs.length){const li=document.createElement('li');li.className='empty';li.textContent='Nenhum salvamento ainda.';$('jobs').replaceChildren(li);return;}
  $('jobs').replaceChildren(...jobs.map(jobItem));
}
await refresh();setInterval(refresh,1000);
