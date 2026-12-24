import { registerDownloadNames,startNamedDownload,forgetDownloadName,matchesDownloadPath } from './core/downloads.js';
import { parseResponse,exportScope } from './core/model.js';
import { fileBase } from './core/names.js';
import { redact } from './core/security.js';
import { shouldFinishJob,shouldResumeJob,downloadErrorMessage } from './core/jobs.js';
import { get,all,put,remove,storeCaptured,setJob,updateJob,purgeAssets,housekeeping,clearLocalData } from './core/db.js';
import { captureProblem,captureRate,trustedPosts,isPostId,isDownloadFilename,createRateLimiter,saveMessage,FORMATS,SAVE_SOURCES } from './core/messages.js';

registerDownloadNames(chrome);

const OFFSCREEN_URL=chrome.runtime.getURL('offscreen.html');
const POPUP_URL=chrome.runtime.getURL('popup.html');
const BLOB_PREFIX='blob:'+chrome.runtime.getURL('');
const RESUME_ALARM='resume-jobs';
const PSCP_ORIGINS=['https://*.video.pscp.tv/*'];
const NOT_RESPONDING='O processamento local da extensão não respondeu. Recarregue a extensão em chrome://extensions e tente de novo.';

// ---- Who may send what -------------------------------------------------------------------------
const own=sender=>sender?.id===chrome.runtime.id;
const fromOffscreen=sender=>own(sender)&&sender.url===OFFSCREEN_URL;
const fromPopup=sender=>own(sender)&&typeof sender.url==='string'&&sender.url.startsWith(POPUP_URL);
const fromX=sender=>own(sender)&&Boolean(sender.tab)&&typeof sender.url==='string'&&sender.url.startsWith('https://x.com/');
// Per-tab ceilings: generous for people, tight enough to stop a page script from flooding storage or downloads.
const captureLimit=createRateLimiter(40,10_000);
const pageSaveLimit=createRateLimiter(4,10_000);
const threadStatusLimit=createRateLimiter(80,10_000);
const TOO_FAST='Muitos pedidos seguidos. Aguarde alguns segundos e tente de novo.';

// ---- Pending jobs: one serialized list, and the resume alarm only exists while it is not empty ---
let pendingLock=Promise.resolve();
const readPending=async()=>(await chrome.storage.local.get('pendingJobs')).pendingJobs||[];
function changePending(change){
  const run=pendingLock.then(async()=>{
    const next=[...new Set(change(await readPending()))];
    await chrome.storage.local.set({pendingJobs:next});
    if(next.length){if(!(await chrome.alarms.get(RESUME_ALARM)))await chrome.alarms.create(RESUME_ALARM,{periodInMinutes:1});}
    else await chrome.alarms.clear(RESUME_ALARM);
    return next;
  });
  pendingLock=run.catch(()=>{});
  return run;
}
const addPending=id=>changePending(ids=>[...ids,id]);
const removePending=id=>changePending(ids=>ids.filter(x=>x!==id));

// ---- Offscreen document: created on demand, closed when no job needs it ------------------------
let openingOffscreen=null,closingOffscreen=null;
async function ensureOffscreen(){
  if(closingOffscreen)await closingOffscreen;
  if(!openingOffscreen)openingOffscreen=(async()=>{if(!(await chrome.offscreen.hasDocument()))await chrome.offscreen.createDocument({url:'offscreen.html',reasons:['BLOBS','WORKERS'],justification:'Baixar e montar localmente arquivos HTML, Markdown e mídias enquanto o popup está fechado.'});})().finally(()=>{openingOffscreen=null;});
  return openingOffscreen;
}
// Decided under the same lock that adds jobs, so a job cannot be queued between the check and the close.
function maybeCloseOffscreen(){
  const run=pendingLock.then(async()=>{
    if(openingOffscreen||closingOffscreen||(await readPending()).length)return;
    if(!(await chrome.offscreen.hasDocument()))return;
    closingOffscreen=chrome.offscreen.closeDocument().catch(()=>{}).finally(()=>{closingOffscreen=null;});
    await closingOffscreen;
  });
  pendingLock=run.catch(()=>{});
  return run;
}
async function notifyOffscreen(message){
  if(!(await chrome.offscreen.hasDocument()))return;
  await chrome.runtime.sendMessage({...message,target:'offscreen'}).catch(()=>{});
}
async function dispatch(jobId){
  for(let attempt=0;attempt<2;attempt++){
    if(attempt)await new Promise(resolve=>setTimeout(resolve,400)); // a fresh document may still be loading
    await ensureOffscreen();
    const ack=await chrome.runtime.sendMessage({type:'PROCESS_SAVE',jobId,target:'offscreen'}).catch(()=>undefined);
    if(ack?.ok)return true;
  }
  await finishJob(jobId,{status:'failed',error:NOT_RESPONDING});
  return false;
}

// ---- Job lifecycle -----------------------------------------------------------------------------
async function cleanupDownloads(job){
  for(const downloadId of job?.downloadIds||[]){
    const record=await get('downloads',String(downloadId));if(!record)continue;
    await forgetDownloadName(chrome,record.url).catch(()=>{});
    await remove('downloads',String(downloadId));
    await notifyOffscreen({type:'DOWNLOAD_DONE',downloadId});
  }
}
async function finishJob(jobId,patch){
  if((await get('jobs',jobId))?.status==='complete')return; // complete is final; late failure events are ignored
  await updateJob(jobId,patch);
  const pending=await removePending(jobId);
  const job=await get('jobs',jobId);
  if(job){
    await cleanupDownloads(job);
    const key=String(job.assetStableId||job.stableId||'');
    const siblings=(await Promise.all(pending.map(id=>get('jobs',id)))).filter(j=>j&&String(j.assetStableId||j.stableId)===key);
    if(key&&!siblings.length)await purgeAssets(key).catch(()=>{});
  }
  await maybeCloseOffscreen();
}
async function reconcileJob(jobId){
  const job=await get('jobs',jobId);if(!job?.enqueueComplete||!job.downloadIds?.length)return;
  const states=(await Promise.all(job.downloadIds.map(id=>chrome.downloads.search({id})))).flat();
  if(!shouldFinishJob(job,states))return;
  const mismatched=states.find(d=>job.expectedFilenames?.[d.id]&&!matchesDownloadPath(d.filename,job.expectedFilenames[d.id]));
  if(mismatched)return finishJob(jobId,{status:'failed',error:'O Chrome alterou o nome ou o destino do arquivo: '+mismatched.filename});
  await finishJob(jobId,{status:'complete',progress:100,completedAt:new Date().toISOString()});
}

const wantsThread=async()=>(await chrome.storage.local.get({thread:true})).thread!==false;
// Lets the content script know whether the thread around a post is loaded, and after which post it continues.
async function threadStatus(postId){
  if(!isPostId(postId))return {ok:false,error:'Identificador de post inválido.'};
  const enabled=await wantsThread(),scope=exportScope(await all('posts'),postId,enabled);
  return {ok:true,enabled,captured:scope.posts.length>0,known:scope.known,count:scope.posts.length,moreAfter:scope.moreAfter};
}
async function saveById(postId,source='popup',format,threadChoice){
  if(!isPostId(postId))return {ok:false,error:'Identificador de post inválido.'};
  const post=await get('posts',postId);
  if(!post)return {ok:false,code:'NOT_CAPTURED',error:'O X ainda não entregou os dados deste post. Abra o post no X, aguarde carregar e tente de novo.'};
  const stored=(await chrome.storage.local.get({format:'html'})).format;
  const selected=FORMATS.includes(format)?format:FORMATS.includes(stored)?stored:'html';
  const thread=typeof threadChoice==='boolean'?threadChoice:await wantsThread();
  const scope=exportScope(await all('posts'),post.id,thread);
  const told={count:scope.posts.length,incomplete:scope.incomplete,message:saveMessage({count:scope.posts.length,incomplete:scope.incomplete})};
  // The same post and format already in progress: report that job instead of starting a second one.
  for(const id of await readPending()){const other=await get('jobs',id);if(other?.postId===post.id&&other.format===selected&&other.thread===thread&&!['complete','failed'].includes(other.status))return {ok:true,jobId:other.id,duplicate:true,...told};}
  const allowPscp=await chrome.permissions.contains({origins:PSCP_ORIGINS});
  const job={id:crypto.randomUUID(),postId:post.id,stableId:post.stableId,base:fileBase(scope.posts[0]||post),format:selected,thread,source:SAVE_SOURCES.includes(source)?source:'popup',allowPscp,status:'queued',createdAt:new Date().toISOString(),progress:0};
  await setJob(job);await addPending(job.id);
  return (await dispatch(job.id))?{ok:true,jobId:job.id,...told}:{ok:false,error:NOT_RESPONDING};
}

// ---- Message handlers --------------------------------------------------------------------------
async function handleCapture(payload){
  const problem=captureProblem(payload);
  if(problem)return {ok:false,error:'Captura recusada ('+problem+')'};
  const observedAt=new Date().toISOString();
  let posts;
  try{posts=trustedPosts(parseResponse(payload.data,{operation:payload.operation}).posts);}
  catch(e){await storeCaptured([],{diagnostic:{operation:payload.operation,error:e?.name||'CaptureError'}});return {ok:false};}
  const count=await storeCaptured(posts,{operation:payload.operation,observedAt,rate:captureRate(payload.operation,payload.rate),diagnostic:posts.length?null:{operation:payload.operation,reason:'Nenhum post reconhecido',path:payload.url.slice(0,200)}});
  return {ok:true,count};
}
async function handleDownloadRequest({jobId,url,filename,mime}){
  const job=typeof jobId==='string'?await get('jobs',jobId):null;
  if(!job)return {ok:false,error:'Trabalho de salvamento desconhecido.'};
  if(typeof url!=='string'||!url.startsWith(BLOB_PREFIX))return {ok:false,error:'Origem de download não permitida.'};
  if(!isDownloadFilename(filename))return {ok:false,error:'Nome de arquivo não permitido.'};
  try{
    const downloadId=await startNamedDownload(chrome,{url,filename});
    const current=await get('jobs',jobId);
    const patch={downloadId,downloadIds:[...new Set([...(current?.downloadIds||[]),downloadId])],filename,mime:String(mime||''),expectedFilenames:{...current?.expectedFilenames,[downloadId]:filename}};
    if(!['failed','interrupted'].includes(current?.status))patch.status='downloading';
    await Promise.all([put('downloads',{id:String(downloadId),downloadId,url,filename,jobId,createdAt:new Date().toISOString()}),updateJob(jobId,patch)]);
    return {ok:true,downloadId};
  }catch(e){await updateJob(jobId,{status:'failed',error:e.message});return {ok:false,error:e.message};}
}
const JOB_FIELDS=['status','error','progress','enqueueComplete','base','assetStableId','completedMedia','totalMedia','failures','heartbeatAt','threadCount','threadIncomplete'];
async function handleJobUpdate({jobId,patch}){
  if(typeof jobId!=='string'||!patch||typeof patch!=='object')return {ok:false};
  const clean=Object.fromEntries(Object.entries(patch).filter(([key])=>JOB_FIELDS.includes(key)));
  if(clean.status==='failed'){await finishJob(jobId,clean);return {ok:true};}
  await updateJob(jobId,clean);
  if(clean.enqueueComplete)await reconcileJob(jobId);
  return {ok:true};
}
async function handleClear(){
  if((await readPending()).length)return {ok:false,error:'Aguarde os salvamentos em andamento terminarem.'};
  await clearLocalData();
  await chrome.storage.session.clear();
  await maybeCloseOffscreen();
  return {ok:true};
}

chrome.runtime.onMessage.addListener((message,sender,respond)=>{
  if(!message||typeof message!=='object'||message.target==='offscreen')return false;
  const deny=()=>{respond({ok:false,error:'Origem não autorizada.'});return false;};
  const reply=promise=>{promise.then(respond,e=>respond({ok:false,error:e?.message||'Erro inesperado.'}));return true;};
  switch(message.type){
    case 'CAPTURE':
      if(!fromX(sender))return deny();
      if(!captureLimit(sender.tab.id)){respond({ok:false,error:TOO_FAST});return false;}
      return reply(handleCapture(message.payload));
    case 'SAVE':
      if(fromX(sender)){if(!pageSaveLimit(sender.tab.id)){respond({ok:false,error:TOO_FAST});return false;}}
      else if(!fromPopup(sender))return deny();
      return reply(saveById(String(message.postId),message.source,message.format,fromPopup(sender)?message.thread:undefined));
    case 'THREAD_STATUS':
      if(!fromX(sender))return deny();
      if(!threadStatusLimit(sender.tab.id)){respond({ok:false,error:TOO_FAST});return false;}
      return reply(threadStatus(String(message.postId)));
    case 'EXPORT_DIAGNOSTICS':return fromPopup(sender)?reply(all('diagnostics').then(items=>({ok:true,items:redact(items)}))):deny();
    case 'CLEAR_DATA':return fromPopup(sender)?reply(handleClear()):deny();
    case 'DOWNLOAD_REQUEST':return fromOffscreen(sender)?reply(handleDownloadRequest(message)):deny();
    case 'JOB_UPDATE':return fromOffscreen(sender)?reply(handleJobUpdate(message)):deny();
    default:return false;
  }
});

// ---- Browser events ----------------------------------------------------------------------------
chrome.runtime.onInstalled.addListener(async()=>{
  await chrome.contextMenus.removeAll();
  chrome.contextMenus.create({id:'x-arquivo-save',title:'Salvar post no X-HTML',contexts:['link'],targetUrlPatterns:['https://x.com/*/status/*'],documentUrlPatterns:['https://x.com/*']});
  await housekeeping(await readPending()).catch(()=>{});
});
chrome.runtime.onStartup.addListener(()=>{readPending().then(housekeeping).catch(()=>{});});
// Each time the worker starts, make the resume alarm match the pending list (alarms may not survive restarts).
changePending(ids=>ids).catch(()=>{});

chrome.contextMenus.onClicked.addListener(async(info,tab)=>{
  if(info.menuItemId!=='x-arquivo-save')return;
  const id=info.linkUrl?.match(/^https:\/\/x\.com\/[^/?#]+\/status\/(\d+)/)?.[1];
  const tell=text=>{if(tab?.id!==undefined)chrome.tabs.sendMessage(tab.id,{type:'NOTIFY',text}).catch(()=>{});};
  if(!id){tell('Link de post não reconhecido.');return;}
  // The page saves (it can finish loading a long thread first); without a content script the worker does it.
  const answered=tab?.id!==undefined&&await chrome.tabs.sendMessage(tab.id,{type:'SAVE_CURRENT',postId:id,source:'contextmenu',notify:true}).then(()=>true,()=>false);
  if(!answered){const result=await saveById(id,'contextmenu');tell(result.ok?result.message:result.error);}
});
chrome.commands.onCommand.addListener(async command=>{
  if(command!=='save-current-post')return;
  const [tab]=await chrome.tabs.query({active:true,lastFocusedWindow:true});
  if(tab?.id!==undefined)chrome.tabs.sendMessage(tab.id,{type:'SAVE_CURRENT',source:'shortcut',notify:true}).catch(()=>{});
});
chrome.alarms.onAlarm.addListener(async alarm=>{
  if(alarm.name!==RESUME_ALARM)return;
  for(const id of await readPending()){
    const job=await get('jobs',id);
    if(!job||job.status==='complete'||job.status==='failed'){await removePending(id);continue;}
    if(job.status==='downloading'&&job.enqueueComplete){await reconcileJob(id);continue;}
    if(!shouldResumeJob(job))continue;
    if(job.downloadIds?.length){const downloads=(await Promise.all(job.downloadIds.map(downloadId=>chrome.downloads.search({id:downloadId})))).flat();if(downloads.some(d=>d.state==='in_progress'))continue;}
    await dispatch(id);
  }
  await maybeCloseOffscreen();
});

chrome.downloads.onChanged.addListener(async delta=>{
  if(!delta.state&&!delta.filename&&!delta.error)return;
  const record=await get('downloads',String(delta.id));
  if(!record?.jobId)return; // not a download started by this extension
  const jobId=record.jobId;
  if(delta.filename?.current){
    if(delta.filename.current.length>240){await finishJob(jobId,{status:'failed',error:'O caminho real excedeu 240 caracteres.'});return;}
    await updateJob(jobId,{actualFilename:delta.filename.current});
  }
  if(delta.error?.current||delta.state?.current==='interrupted'){await finishJob(jobId,{status:'failed',error:downloadErrorMessage(delta.error?.current)});return;}
  if(delta.state?.current==='complete'){
    await notifyOffscreen({type:'DOWNLOAD_DONE',downloadId:delta.id});
    await forgetDownloadName(chrome,record.url);
    await remove('downloads',String(delta.id));
    await reconcileJob(jobId);
  }
});
