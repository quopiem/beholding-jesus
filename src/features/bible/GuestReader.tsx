import { useState,useEffect } from 'react';
import { BIBLE_BOOKS } from './bibleBooks';
import { BibleService } from './bibleService';
import { editions, useLibrary } from './offline';
import { Library } from './Library';
import type { BibleTranslationCode, BibleVerse } from '../../types';

// A device may go offline for longer than a member's sign-in lasts.
// This reader has no access to member screens, saved notes or account history.
export function GuestReader({leave}:{leave:()=>void}) {
  const library=useLibrary();
  const [id,setId]=useState('GEN');
  const book=BIBLE_BOOKS.find(b=>b.id===id)!;
  const [chapter,setChapter]=useState(1);
  const [translation,setTranslation]=useState<BibleTranslationCode>();
  const code=translation || editions.find(t=>library.ready.includes(t.code))?.code || 'NLT';
  const [verses,setVerses]=useState<BibleVerse[]>();
  const [show,setShow]=useState(false);
  useEffect(()=>{
    let active=true;
    setVerses(undefined);
    window.scrollTo(0,0);
    void BibleService.fetchChapterVerses(id,chapter,code).then(v=>{if(active)setVerses(v);});
    return ()=>{active=false;};
  },[id,chapter,code,library.online,library.ready.includes(code)]);
  const index=BIBLE_BOOKS.indexOf(book);
  function step(direction:1|-1){
    const next=chapter+direction;
    if(next>=1&&next<=book.chaptersCount){setChapter(next);return;}
    const adjacent=BIBLE_BOOKS[index+direction];
    if(adjacent){setId(adjacent.id);setChapter(direction===1?1:adjacent.chaptersCount);}
  }
  return <main className="community-shell min-h-screen">
    <div className="mx-auto max-w-2xl p-4">
      <header className="flex items-center justify-between py-3"><h1 className="community-title">Bible</h1>
        <button className="community-tool" onClick={leave}>Back to church</button>
      </header>
      <div className="flex flex-wrap gap-2 my-3">
        <select className="community-tool max-w-[48%] bg-transparent" aria-label="Bible book" value={id}
          onChange={e=>{setId(e.target.value);setChapter(1);}}>
          {BIBLE_BOOKS.map(b=><option className="text-slate-900" key={b.id} value={b.id}>{b.name}</option>)}
        </select>
        <select className="community-tool bg-transparent" aria-label="Chapter" value={chapter}
          onChange={e=>setChapter(+e.target.value)}>
          {Array.from({length:book.chaptersCount},(_,i)=><option className="text-slate-900" key={i}>{i+1}</option>)}
        </select>
        <button className="community-tool" onClick={()=>setShow(true)}>{code}</button>
      </div>
      {show&&<Library choose={c=>{setTranslation(c);setShow(false);}} selected={code} close={()=>setShow(false)}/>}
      <button className="text-sm underline mb-4" onClick={()=>setShow(true)}>Offline Bible · {library.ready.length} saved</button>
      {verses===undefined?<p>Opening chapter…</p>:!verses.length?<p>Choose a saved translation or connect to download one.</p>:
        <article className="font-serif leading-9 text-lg pb-12">
          {verses.map(v=><span key={v.verse}><sup className="font-sans text-sm">{v.verse} </sup>{v.text} </span>)}
        </article>}
      <nav className="flex items-center justify-between pb-8" aria-label="Chapter navigation">
        <button className="community-tool disabled:opacity-50" disabled={index===0&&chapter===1} onClick={()=>step(-1)}>Previous chapter</button>
        <button className="community-tool disabled:opacity-50" disabled={index===BIBLE_BOOKS.length-1&&chapter===book.chaptersCount} onClick={()=>step(1)}>Next chapter</button>
      </nav>
    </div>
  </main>;
}
