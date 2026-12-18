import { useEffect, useState } from 'react';
import { BookOpen, ChevronRight, CalendarPlus } from 'lucide-react';
import { BIBLE_BOOKS } from '../bible/bibleBooks';
import { readPlace, readerKey } from '../bible/offline';

const plans = [
  {title:'Seven days of encouragement', chapters:[
    ['PSA',23,'Where do you need rest today? Take one quiet minute to pray about it.'],
    ['MAT',6,'What concern could you bring to God today?'],
    ['PHP',4,'Name one gift you are grateful for. Tell someone why it matters.'],
    ['ROM',8,'What would it look like to live with hope this week?'],
    ['JHN',15,'Who could use a small act of friendship today?'],
    ['ISA',40,'Consider a time when someone helped you find strength.'],
    ['HEB',10,'Reach out to someone you can encourage this week.']
  ]},
  {title:'The life of Jesus in Mark',chapters:Array.from({length:16},(_,i)=>['MRK',i+1,'What does this chapter show you about Jesus? Choose one way to respond today.'])}
];

function calendarUrl() {
  const d=new Date();
  d.setHours(8,0,0,0);
  if (+d<Date.now()) d.setDate(d.getDate()+1);
  const stamp=(date:Date)=>date.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
  return 'https://calendar.google.com/calendar/render?'+new URLSearchParams({
    action:'TEMPLATE',text:'Bible reading',dates:stamp(d)+'/'+stamp(new Date(+d+900000)),
    recur:'RRULE:FREQ=DAILY', details:location.origin+'/?tab=bible'
  });
}

export function ReadingToday({open}:{open:(id:string,chapter:number)=>void}) {
  const [place,setPlace]=useState(readPlace);
  const key=readerKey()+'-plan';
  const [plan,setPlan]=useState(()=>Number(localStorage.getItem(key))===1?1:0);
  const [day,setDay]=useState(()=>Number(localStorage.getItem(key+plan))||0);
  const active=plans[plan];
  const chapter=active.chapters[day];
  const book=BIBLE_BOOKS.find(b=>b.id===chapter?.[0]);
  useEffect(()=>{
    const refresh=()=>setPlace(readPlace());
    window.addEventListener('bjc-reading-place',refresh);
    return ()=>window.removeEventListener('bjc-reading-place',refresh);
  },[]);
  function changeDay(next:number){
    setDay(next);
    localStorage.setItem(key+plan,String(next));
  }
  return <section className="home-reading">
    {place&&<button className="community-row py-3" onClick={()=>open(place.book.id,place.chapter)}>
      <BookOpen size={20}/><span className="flex-1"><small>Continue reading</small>
      <strong>{place.book.name} {place.chapter} · {place.code}</strong></span><ChevronRight size={17}/>
    </button>}
    <details>
      <summary className="flex items-center gap-2 py-4 cursor-pointer text-sm font-bold">
        Daily devotional <span className="ml-auto text-xs font-medium">{day} / {active.chapters.length} complete</span><ChevronRight size={16}/>
      </summary>
      <div className="space-y-3 pb-4 text-sm">
        <select className="w-full community-tool bg-transparent" aria-label="Reading plan" value={plan} onChange={e=>{
          const next=Number(e.target.value);
          setPlan(next);localStorage.setItem(key,String(next));setDay(Number(localStorage.getItem(key+next))||0);
        }}>{plans.map((p,i)=><option className="text-slate-900" key={i} value={i}>{p.title}</option>)}</select>
        <progress className="block w-full h-1.5 accent-teal-700" value={day} max={active.chapters.length}/>
        {book && chapter ? <>
          <p>{chapter[2]}</p>
          <div className="flex gap-2 flex-wrap">
            <button className="community-tool" onClick={()=>open(book.id,Number(chapter[1]))}>Read {book.name} {chapter[1]}</button>
            <button className="community-tool" onClick={()=>changeDay(day+1)}>Mark complete</button>
          </div>
        </>:<p>Plan complete. Choose another plan or <button className="underline" onClick={()=>changeDay(0)}>start again</button>.</p>}
        {day>0&&<button className="block underline" onClick={()=>changeDay(day-1)}>Undo last day</button>}
        <a className="flex gap-2 items-center underline" href={calendarUrl()} target="_blank" rel="noreferrer">
          <CalendarPlus size={16}/> Add a daily Google Calendar reminder
        </a>
      </div>
    </details>
  </section>;
}
