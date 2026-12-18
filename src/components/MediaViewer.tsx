import {useEffect,useRef,useState} from 'react';
import {ChevronLeft,ChevronRight,Download,X} from 'lucide-react';
import {createPortal} from 'react-dom';

export function MediaViewer({files,initial,close,video=false}:{
  files:string[];initial:number;close:()=>void;video?:boolean
}) {
  const [index,setIndex]=useState(initial);
  const dialog=useRef<HTMLDialogElement>(null);
  const touch=useRef<{x:number;y:number}|null>(null);
  function step(d:number){setIndex(i=>(i+d+files.length)%files.length);}
  useEffect(()=>{
    const node=dialog.current!;
    node.showModal();
    return ()=>node.close();
  },[]);
  return createPortal(<dialog ref={dialog} aria-label="Full screen media" data-no-swipe=""
    className="m-0 w-screen h-dvh max-w-none max-h-none bg-black text-white"
    onKeyDown={e=>{if(e.key==='ArrowRight')step(1);if(e.key==='ArrowLeft')step(-1);}}
    onCancel={close}
    onTouchStart={e=>{
      const t=e.touches[0];
      touch.current=e.touches.length===1?{x:t.clientX,y:t.clientY}:null;
    }}
    onTouchEnd={e=>{
      const start=touch.current;
      touch.current=null;
      if (!start||e.touches.length||video)return;
      const dx=e.changedTouches[0].clientX-start.x;
      if(Math.abs(dx)>Math.max(46,Math.abs(e.changedTouches[0].clientY-start.y)*1.5))step(dx<0?1:-1);
    }}>
    <div className="flex flex-col h-full pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="flex items-center px-4 gap-3 min-h-14">
        <span className="flex-1 text-sm" aria-live="polite">{video?'Video':(index+1)+' of '+files.length}</span>
        <a href={files[index]} download target="_blank" rel="noreferrer" aria-label="Download" className="p-3"><Download size={20}/></a>
        <button aria-label="Close media" className="p-3" onClick={close}><X/></button>
      </div>
      {video ? <video className="flex-1 min-h-0 w-full object-contain" controls playsInline src={files[index]}/> :
        <img src={files[index]} alt={'Photo '+(index+1)} className="flex-1 w-full min-h-0 object-contain"/>}
      {files.length>1&&<div className="flex justify-center gap-6 py-2">
        <button className="p-3" aria-label="Previous photo" onClick={()=>step(-1)}><ChevronLeft/></button>
        <button className="p-3" aria-label="Next photo" onClick={()=>step(1)}><ChevronRight/></button>
      </div>}
    </div>
  </dialog>,document.body);
}
