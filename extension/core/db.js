const DB_NAME='x-arquivo-v1';
import { reserveBase } from './names.js';
import { mergeCaptured } from './model.js';
const DB_VERSION=1;
const STORES=['posts','jobs','assets','names','settings','rates','diagnostics','downloads'];
export const LIMITS=Object.freeze({posts:2000,diagnostics:200,jobs:50});
let opening;

export function openDB(){
  if(opening)return opening;
  opening=new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,DB_VERSION);
    req.onupgradeneeded=()=>{const db=req.result;for(const name of STORES)if(!db.objectStoreNames.contains(name))db.createObjectStore(name,{keyPath:name==='names'?'stableId':'id'});};
    req.onsuccess=()=>{req.result.onversionchange=()=>req.result.close();resolve(req.result);};
    req.onerror=()=>{opening=null;reject(req.error);};
    req.onblocked=()=>reject(new Error('Banco local bloqueado por outra janela da extensão'));
  });return opening;
}
function transaction(stores,mode,work){
  return openDB().then(db=>new Promise((resolve,reject)=>{const tx=db.transaction(stores,mode);let value;try{value=work(tx);}catch(e){reject(e);return;}tx.oncomplete=()=>resolve(value);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||new Error('Transação IndexedDB abortada'));}));
}
export async function request(store,mode,operation){const value=await transaction(store,mode,tx=>operation(tx.objectStore(store)));return value?.result;}
export const get=(s,id)=>request(s,'readonly',st=>st.get(id));
export const all=s=>request(s,'readonly',st=>st.getAll());
export const put=(s,v)=>request(s,'readwrite',st=>st.put(v));
export const remove=(s,id)=>request(s,'readwrite',st=>st.delete(id));

// Assets are keyed "<stableId>:<mediaId>"; a key range selects one post's media without loading the others.
const assetRange=stableId=>IDBKeyRange.bound(`${stableId}:`,`${stableId}:￿`);
export const assetsFor=stableId=>request('assets','readonly',st=>st.getAll(assetRange(String(stableId))));
export async function purgeAssets(stableId){if(stableId)await request('assets','readwrite',st=>st.delete(assetRange(String(stableId))));}

// Deletes the oldest records of a store beyond `keep`, ordered by `field`; runs inside an open transaction.
// With `slack`, trimming waits until the store exceeds keep+slack, so a full cache is not reloaded on every write.
function trimOldest(store,keep,field,slack=0){
  const counted=store.count();
  counted.onsuccess=()=>{if(counted.result<=keep+slack)return;const rows=store.getAll();rows.onsuccess=()=>{const sorted=rows.result.sort((a,b)=>String(a[field]||'').localeCompare(String(b[field]||'')));for(const old of sorted.slice(0,sorted.length-keep))store.delete(old.id);};};
}

export async function storeCaptured(posts,meta={}){
  const observedAt=meta.observedAt||new Date().toISOString();
  await transaction(['posts','rates','diagnostics'],'readwrite',tx=>{
    const ps=tx.objectStore('posts');
    for(const p of posts){const fresh={...p,id:p.id,observedAt,operation:meta.operation||''};const old=ps.get(p.id);old.onsuccess=()=>ps.put(mergeCaptured(old.result,fresh));}
    if(meta.rate)tx.objectStore('rates').put({...meta.rate,id:meta.rate.operation||meta.operation||'unknown',observedAt});
    if(meta.diagnostic){const ds=tx.objectStore('diagnostics');ds.put({...meta.diagnostic,id:crypto.randomUUID(),at:new Date().toISOString()});trimOldest(ds,LIMITS.diagnostics,'at');}
    if(posts.length)trimOldest(ps,LIMITS.posts,'observedAt',100);
  });
  return posts.length;
}

export async function reserveName(post,candidate){
  return transaction('names','readwrite',tx=>{const st=tx.objectStore('names'),out={};const req=st.getAll();req.onsuccess=()=>{const registry=new Map(req.result.map(v=>[v.stableId,v.base]));out.result=reserveBase(registry,post.stableId,candidate);st.put({stableId:post.stableId,base:out.result,aliases:post.revisionIds||[post.id]});};return out;}).then(out=>out.result);
}

export async function setJob(job){return put('jobs',job);}
// Patching a job that no longer exists (for example after "Apagar dados locais") is a no-op.
export async function updateJob(id,patch){await transaction('jobs','readwrite',tx=>{const st=tx.objectStore('jobs'),r=st.get(id);r.onsuccess=()=>{if(r.result)st.put({...r.result,...patch,updatedAt:new Date().toISOString()});};});}

// Keeps the newest jobs, the media of active jobs only and a bounded diagnostics log.
export async function housekeeping(activeJobIds=[]){
  const active=new Set(activeJobIds);
  await transaction(['jobs','assets','diagnostics','downloads'],'readwrite',tx=>{
    const jobs=tx.objectStore('jobs'),assets=tx.objectStore('assets'),downloads=tx.objectStore('downloads');
    const rows=jobs.getAll();
    rows.onsuccess=()=>{
      const list=rows.result.sort((a,b)=>String(b.createdAt||'').localeCompare(String(a.createdAt||'')));
      const keep=new Set(list.slice(0,LIMITS.jobs).map(j=>j.id));for(const id of active)keep.add(id);
      for(const job of list)if(!keep.has(job.id))jobs.delete(job.id);
      const activeStable=new Set(list.filter(j=>active.has(j.id)).map(j=>String(j.assetStableId||j.stableId)));
      const keys=assets.getAllKeys();keys.onsuccess=()=>{for(const key of keys.result)if(!activeStable.has(String(key).split(':')[0]))assets.delete(key);};
      const dl=downloads.getAll();dl.onsuccess=()=>{for(const d of dl.result)if(!active.has(d.jobId))downloads.delete(d.id);};
    };
    trimOldest(tx.objectStore('diagnostics'),LIMITS.diagnostics,'at');
  });
}

// "Apagar dados locais": the file-name registry stays so older exports are not overwritten by new posts.
export async function clearLocalData(){
  await transaction(['posts','jobs','assets','rates','diagnostics','downloads','settings'],'readwrite',tx=>{for(const name of ['posts','jobs','assets','rates','diagnostics','downloads','settings'])tx.objectStore(name).clear();});
}
