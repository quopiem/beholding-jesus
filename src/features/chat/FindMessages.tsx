import { useState } from 'react';
import { X } from 'lucide-react';
import { HeaderDialog } from '../../components/HeaderDialog';
import { MediaViewer } from '../../components/MediaViewer';

interface Item {id:string;senderName:string;content:string;timestamp:string}
export function FindMessages({items,pin,parse,close,jump}:{
  items:Item[];pin?:string;parse:(raw:string)=>{photoUrl:string|null;videoUrl:string|null;caption:string;voice?:string};
  close:()=>void;jump:(id:string)=>void
}) {
  const [query,setQuery]=useState('');
  const [gallery,setGallery]=useState(false);
  const [viewer,setViewer]=useState<{files:string[];index:number;video:boolean}>();
  const rows=items.map(item=>({...item,...parse(item.content)})).reverse()
    .filter(r=>(r.senderName+' '+r.caption).toLowerCase().includes(query.trim().toLowerCase()));
  const photos=rows.flatMap(r=>r.photoUrl?[r.photoUrl]:[]);
  const visible=rows.filter(r=>!gallery||r.photoUrl||r.videoUrl||r.voice);
  return <HeaderDialog centered label="Find messages" onClose={close}>
    <div className="community-shell p-4 rounded-2xl overflow-y-auto space-y-3">
      <div className="flex justify-between items-center"><h2 className="community-brand">Find messages</h2>
        <button aria-label="Close search" onClick={close}><X/></button></div>
      <input className="p-3 rounded-xl w-full bg-transparent border" type="search" autoFocus
        aria-label="Search this chat" value={query} placeholder="Message or sender" onChange={e=>setQuery(e.target.value)}/>
      <div className="flex gap-2">
        <button className="community-tool" aria-pressed={!gallery} onClick={()=>setGallery(false)}>Messages</button>
        <button className="community-tool" aria-pressed={gallery} onClick={()=>setGallery(true)}>Shared media</button>
      </div>
      <p className="text-xs">{visible.length} matches in {items.length} loaded messages</p>
      <div className={gallery?'grid grid-cols-2 gap-3':'divide-y divide-slate-400/30'}>
        {visible.map(m=><div key={m.id} className="min-w-0 py-2">
          {gallery&&m.photoUrl&&<button onClick={()=>setViewer({files:photos,index:photos.indexOf(m.photoUrl!),video:false})}>
            <img className="w-full aspect-square object-cover rounded-lg" src={m.photoUrl} loading="lazy" alt="Shared photo"/></button>}
          {gallery&&m.videoUrl&&<button className="community-tool" onClick={()=>setViewer({files:[m.videoUrl!],index:0,video:true})}>Play video</button>}
          {gallery&&m.voice&&<audio controls preload="none" src={m.voice} className="w-full"/>}
          <button onClick={()=>jump(m.id)} className="block w-full text-left text-sm break-words">
            <strong className="text-xs">{pin===m.id?'Pinned · ':''}{m.senderName}</strong> <small>{m.timestamp}</small>
            <span className="line-clamp-2">{m.caption||'Show in chat'}</span>
          </button>
        </div>)}
      </div>
      {viewer&&<MediaViewer files={viewer.files} initial={viewer.index} video={viewer.video} close={()=>setViewer(undefined)}/>}
    </div>
  </HeaderDialog>;
}
