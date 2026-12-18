import { useEffect, useSyncExternalStore } from 'react';
import { BIBLE_BOOKS, BIBLE_TRANSLATIONS } from './bibleBooks';
import type { BibleTranslationCode } from '../../types';

type Book = Record<string,Record<string,string>>;
type Edition = Record<string,Book>;
declare const __BIBLE_PACKS__: Record<string,{url:string;size:number;hash:string}>;
export const packs = __BIBLE_PACKS__;
export const editions = BIBLE_TRANSLATIONS.filter(t=>packs[t.code]);
export const librarySize = Math.ceil(Object.values(packs).reduce((s,p)=>s+p.size,0)/1000000);
const CACHE = 'bjc-bibles-v1';
type State = {ready:string[];progress?:string;shell:boolean;error?:string;checked:boolean;online:boolean};
let state:State={ready:[],shell:false,checked:false,online:navigator.onLine};
const listeners = new Set<()=>void>();
function update(change:Partial<State>) {
  state={...state,...change};
  listeners.forEach(fn=>fn());
}
function subscribe(fn:()=>void) {
  listeners.add(fn);
  return ()=>{listeners.delete(fn);};
}
const snapshot=()=>state;
let last:{code:string;data:Edition}|undefined;

async function appSaved() {
  const worker=navigator.serviceWorker?.controller;
  if (!worker) return false;
  return new Promise<boolean>(resolve=>{
    const channel = new MessageChannel();
    const done=(ok:boolean)=>{clearTimeout(timeout);channel.port1.close();resolve(ok);};
    const timeout=setTimeout(()=>done(false),3000);
    channel.port1.onmessage=e=>done(e.data===true);
    worker.postMessage('bjc:check-shell',[channel.port2]);
  });
}

async function inspect() {
  try {
    const cache=await caches.open(CACHE);
    const paths=new Set((await cache.keys()).map(k=>new URL(k.url).pathname));
    const ready=editions.filter(t=>paths.has(packs[t.code].url)).map(t=>t.code);
    update({ready,checked:true});
    update({shell:await appSaved()});
  } catch {
    update({checked:true,error:'Device storage is unavailable. Enable site storage and try again.'});
  }
}

async function verify(buffer:ArrayBuffer, code:string):Promise<Edition> {
  const hash=await crypto.subtle.digest('SHA-256',buffer);
  const hex=Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('');
  if (hex!==packs[code].hash) throw Error('Invalid Bible file');
  const data=JSON.parse(new TextDecoder().decode(buffer));
  if (!BIBLE_BOOKS.every(b=>data[b.id]?.[b.chaptersCount])) throw Error('Missing chapters');
  return data;
}

export async function offlineEdition(code:string):Promise<Edition|undefined> {
  if (!packs[code] || !('caches' in window)) return;
  if (last?.code===code) return last.data;
  const path=packs[code].url;
  try {
    const cache=await caches.open(CACHE);
    const saved=await cache.match(path);
    if (!saved) return;
    try {
      const data=await verify(await saved.arrayBuffer(),code);
      last={code,data};
      return data;
    } catch {
      await cache.delete(path);
      update({ready:state.ready.filter(t=>t!==code),error:'Please download '+code+' again.'});
    }
  } catch { /* Online reading still works without persistent storage. */ }
}

let pending:AbortController|undefined;
export function stopSaving() {pending?.abort();}
export async function saveBibles(codes:string[]=editions.map(t=>t.code)) {
  if (pending) return;
  const work=new AbortController();
  pending=work;
  update({error:undefined,progress:'Checking storage'});
  const failed:string[]=[];
  try {
    const cache=await caches.open(CACHE);
    for (const code of codes) {
      if (work.signal.aborted) break;
      const pack=packs[code];
      if (!pack) continue;
      update({progress:code});
      try {
        if (await cache.match(pack.url)) continue;
        const response=await fetch(pack.url,{signal:work.signal,cache:'no-store'});
        if (!response.ok) throw Error();
        const bytes=await response.arrayBuffer();
        await verify(bytes,code);
        if (work.signal.aborted) break;
        await cache.put(pack.url,new Response(bytes,{headers:{'Content-Type':'application/json'}}));
        update({ready:[...new Set([...state.ready,code])]});
        // Retire an older revision only after its replacement is safely stored.
        const prefix='/bible/packs/'+code+'-';
        for (const req of await cache.keys()) {
          const path=new URL(req.url).pathname;
          if (path.startsWith(prefix) && path!==pack.url) await cache.delete(req);
        }
      } catch (e) {
        if (work.signal.aborted) break;
        if (e instanceof DOMException && e.name==='QuotaExceededError') throw e;
        failed.push(code);
        if (!navigator.onLine) break;
      }
    }
    if (failed.length) update({error:'Could not save '+failed.join(', ')+'. Reconnect and retry.'});
  } catch {
    update({error:'Please check free space and allow storage for this site.'});
  } finally {
    pending=undefined;
    update({progress:undefined});
    await inspect();
  }
}

export async function removeBible(code:string) {
  if (pending || !packs[code]) return;
  try {
    await (await caches.open(CACHE)).delete(packs[code].url);
    if(last?.code===code) last=undefined;
    await inspect();
  } catch {update({error:'Could not remove the file. Try again.'});}
}

let initialized=false;
export function useLibrary() {
  const library=useSyncExternalStore(subscribe,snapshot);
  useEffect(()=>{
    if(initialized) return;
    initialized=true;
    void inspect();
    navigator.serviceWorker?.addEventListener('controllerchange',()=>void inspect());
    window.addEventListener('offline',()=>update({online:false}));
    window.addEventListener('online',()=>{update({online:true});void inspect();});
  },[]);
  return library;
}

export function readerKey() {
  try {
    const session=JSON.parse(localStorage.getItem('bjc_auth_session_v1')||'null');
    return 'bjc-reader-'+(session && new Date(session.expiresAt).getTime()>Date.now()?session.userId:'guest');
  } catch {return 'bjc-reader-guest';}
}

export function readPlace() {
  try {
    const place=JSON.parse(localStorage.getItem(readerKey())||'null');
    const book=BIBLE_BOOKS.find(b=>b.id===place?.id);
    if (book && Number.isInteger(place.chapter) && place.chapter>=1 && place.chapter<=book.chaptersCount && packs[place.code])
      return {book,chapter:Number(place.chapter),code:place.code as BibleTranslationCode};
  } catch {}
}
