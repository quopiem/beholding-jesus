import { Check, Download, Trash2, X } from 'lucide-react';
import type { BibleTranslationCode } from '../../types';
import { BIBLE_TRANSLATIONS } from './bibleBooks';
import { editions,librarySize,packs,removeBible,saveBibles,stopSaving,useLibrary } from './offline';

export function Library({selected,choose,close}:{
  selected:BibleTranslationCode;choose:(code:BibleTranslationCode)=>void;close:()=>void
}) {
  const {progress,ready,shell,error,checked,online}=useLibrary();
  const done=ready.length===editions.length;
  return <div className="fixed inset-0 z-[90] flex items-center justify-center bg-black/65 p-3" onClick={e=>{if(e.currentTarget===e.target)close();}}>
    <div role="dialog" aria-label="Bible translations" aria-modal="true"
      className="w-full max-w-md max-h-[92dvh] overflow-y-auto overscroll-contain rounded-2xl bg-[#fffefa] text-[#193247] dark:bg-[#101922] dark:text-stone-100 shadow-xl">
      <div className="sticky top-0 z-10 bg-inherit px-4 py-3 flex items-center justify-between">
        <h2 className="text-xl font-serif">Bible translations</h2>
        <button aria-label="Close translations" onClick={close} className="p-2"><X size={20}/></button>
      </div>
      <div className="rounded-xl bg-[#193247] text-white mx-3 p-4 text-sm">
        <div className="flex justify-between font-semibold"><span>Offline Bible</span><span>{ready.length} / {editions.length}</span></div>
        <progress className="w-full h-1.5 my-2 accent-amber-300" max={editions.length} value={ready.length}/>
        <p className="text-xs leading-relaxed text-stone-200" role="status">
          {progress ? 'Saving '+progress+'… Keep the app open.' :
            !checked ? 'Checking device storage…' :
            !shell ? 'Offline startup is not ready. Reopen the app online to finish setup.' :
            done ? 'All '+editions.length+' editions are ready offline. Each includes 66 books and 1,189 chapters.' :
            'Save all 66 books in each edition. The full library uses about '+librarySize+' MB on this device.'}
        </p>
        {error && <p role="alert" className="text-sm mt-2 text-amber-200">{error}</p>}
        {!done && <button disabled={!progress && (!online || !checked)} onClick={()=>{
          if(progress) stopSaving();
          else void saveBibles([selected,...editions.map(t=>t.code).filter(c=>c!==selected)]);
        }} className="w-full flex justify-center items-center gap-2 mt-3 p-2.5 font-bold bg-[#edc789] text-[#101922] rounded-lg disabled:opacity-60">
          {progress?'Pause':!online?'Connect to download':ready.length || error?'Resume downloads':'Download all'}
        </button>}
      </div>
      <div className="px-4 pb-3">
        {BIBLE_TRANSLATIONS.map(t=>{
          const saved=ready.includes(t.code);
          const pack=packs[t.code];
          return <div className="flex items-center border-b border-slate-400/20 py-1 gap-2" key={t.code}>
            <button data-edition={t.code} aria-pressed={selected===t.code} onClick={()=>choose(t.code)}
              className="flex-1 text-left py-2 leading-snug">
              <span className="flex items-center gap-2 font-bold text-sm">{t.code}{selected===t.code&&<Check size={16}/>}</span>
              <span className="block text-xs opacity-80">{t.name}</span>
              <span className="text-xs font-medium text-[#875b20] dark:text-[#edc789]">
                {saved ? (shell?'Ready offline · 66 books':'Saved · 66 books') :
                  progress===t.code?'Saving…': pack ? (pack.size/1e6).toFixed(1)+' MB' : 'Full edition unavailable'}
              </span>
            </button>
            {pack && <button aria-label={(saved?'Remove ':'Download ')+t.code} disabled={!!progress || (!online && !saved)}
              className="p-3 rounded-lg bg-stone-500/10 disabled:opacity-40"
              onClick={()=>{
                if(!saved) void saveBibles([t.code]);
                else if(window.confirm('Remove the offline copy of '+t.code+' from this device? Your notes will stay.')) void removeBible(t.code);
              }}>{saved?<Trash2 size={17}/>:<Download size={17}/>}</button>}
          </div>;
        })}
      </div>
    </div>
  </div>;
}
