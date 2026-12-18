import { useEffect, useState } from 'react';
import { X } from 'lucide-react';
import { HeaderDialog } from '../../components/HeaderDialog';
import { ChurchDataStore } from '../../services/churchDataStore';
import { formatEventDateParts, isEventPast, sortChurchEvents } from '../../utils/eventFormat';
import { BIBLE_BOOKS } from '../bible/bibleBooks';
import { BibleService } from '../bible/bibleService';
import type { BibleVerse } from '../../types';

export type ShareKind = 'Verse' | 'Event' | 'Poll';
const numbers = ['1️⃣','2️⃣','3️⃣','4️⃣'];

export function ChatShare({kind,close,insert}:{
  kind: ShareKind;
  close: () => void;
  insert: (text: string) => void;
}) {
  const [book, setBook] = useState('JHN');
  const [chapter, setChapter] = useState(3);
  const [verses, setVerses] = useState<BibleVerse[]>([]);
  const [loading,setLoading] = useState(true);
  const [events, setEvents] = useState(() => ChurchDataStore.getEvents());
  const [question,setQuestion] = useState('');
  const [options,setOptions] = useState(['','']);
  const current = BIBLE_BOOKS.find(b => b.id === book)!;
  const upcoming = sortChurchEvents(events.filter(e => !isEventPast(e.date)));
  useEffect(() => {
    let active = true;
    setLoading(true);
    if (kind === 'Verse') {
      BibleService.fetchChapterVerses(book,chapter,'NKJV')
        .then(rows => { if (active) setVerses(rows); })
        .catch(() => { if (active) setVerses([]); })
        .finally(() => { if (active) setLoading(false); });
    } else if (kind === 'Event') {
      ChurchDataStore.fetchEventsFromCloud().then(rows => { if (active) setEvents(rows); })
        .finally(() => { if (active) setLoading(false); });
    }
    return () => { active = false; };
  },[kind,book,chapter]);

  return (
    <HeaderDialog centered label={kind} onClose={close}>
      <div className="community-shell chat-share p-4 rounded-2xl flex flex-col gap-3 min-h-0">
        <div className="flex justify-between items-center">
          <h2 className="community-brand">{kind === 'Poll' ? 'Create a poll' : 'Share a ' + (kind === 'Verse' ? 'Bible verse' : 'church event')}</h2>
          <button onClick={close} aria-label="Close sharing"><X size={20}/></button>
        </div>
        {kind === 'Verse' && <div className="flex gap-2">
          <select aria-label="Book" className="flex-1 min-w-0" value={book} onChange={e=>{setBook(e.target.value);setChapter(1);}}>
            {BIBLE_BOOKS.map(b=><option key={b.id} value={b.id}>{b.name}</option>)}
          </select>
          <select aria-label="Chapter" value={chapter} onChange={e=>setChapter(Number(e.target.value))}>
            {Array.from({length:current.chaptersCount},(_,i)=><option key={i+1}>{i+1}</option>)}
          </select>
        </div>}
        <div className="min-h-0 overflow-y-auto overscroll-contain text-sm space-y-2">
          {kind === 'Poll' ? <>
            <p>Members vote by reacting with the number of each choice they support. Votes are visible to the group.</p>
            <input aria-label="Question" placeholder="Ask a question" maxLength={150} value={question} onChange={e=>setQuestion(e.target.value)}/>
            {options.map((o,i)=><input key={i} aria-label={'Option '+(i+1)} placeholder={'Option '+(i+1)}
              value={o} maxLength={64} onChange={e=>setOptions(prev=>prev.map((a,n)=>i===n?e.target.value:a))}/>)}
            {options.length<4 && <button className="community-tool" onClick={()=>setOptions([...options,''])}>Add option</button>}
            <button className="community-tool w-full" disabled={!question.trim() || options.some(o=>!o.trim())}
              onClick={()=>insert(['📊 '+question.trim(), ...options.map((o,i)=>numbers[i]+' '+o.trim())].join('\n'))}>Add poll to message</button>
          </> : loading ? <p>Loading…</p> : kind === 'Verse' ?
            verses.length ? verses.map(v=><button className="share-row" key={v.verse}
              onClick={()=>insert(v.text+'\n— '+current.name+' '+chapter+':'+v.verse)}>
              <strong>{v.verse}</strong> {v.text}
            </button>) : <p>This chapter is unavailable. Try another chapter.</p> :
            upcoming.length ? upcoming.map(e=>{
              const when = [formatEventDateParts(e.date).fullLabel,e.startTime,e.location].filter(Boolean).join(' · ');
              return <button className="share-row" key={e.id} onClick={()=>insert(e.title+'\n'+when)}>
                <strong>{e.title}</strong><br/>{when}
              </button>;
            }) : <p>No upcoming events.</p>}
        </div>
      </div>
    </HeaderDialog>
  );
}

export function pollOptions(content:string) {
  if (!content.startsWith('📊 ')) return [];
  return numbers.filter(n => content.includes('\n'+n+' '));
}
