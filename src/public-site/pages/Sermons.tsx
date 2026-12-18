import { useState } from 'react';
import { Play, ArrowUpRight } from 'lucide-react';
import { usePublication } from '../../services/publication';
import { CHURCH_INFO } from '../../services/churchInfo';
import { pageLink } from '../routes';
import { PublicPageHero } from '../components/PublicPageHero';

export function Sermons(){
  const {sermons}=usePublication();
  const [query,setQuery]=useState('');
  const [speaker,setSpeaker]=useState('');
  const [topic,setTopic]=useState('');
  const values=(key:'speaker'|'topic')=>[...new Set(sermons.map(s=>s[key]).filter(Boolean))];
  const matches=sermons.filter(s=>(!speaker||speaker===s.speaker)&&(!topic||topic===s.topic)&&
    [s.title,s.speaker,s.topic,s.date].join(' ').toLowerCase().includes(query.trim().toLowerCase()));
  return <div className="pb-16 space-y-10">
    <PublicPageHero title="Sermons & services" badge="Watch again" subtitle="Catch up on a Sunday service or return to a message from our church family." onNavigateHome={()=>location.hash=pageLink('home')}/>
    <section className="site-wrap space-y-6">
      <div className="flex flex-wrap gap-3">
        <input className="border min-w-0 w-full grow sm:w-auto p-3 rounded-xl bg-transparent" type="search" placeholder="Search titles and speakers" value={query} onChange={e=>setQuery(e.target.value)}/>
        <select className="border max-w-full p-3 rounded-xl bg-transparent" aria-label="Speaker" value={speaker} onChange={e=>setSpeaker(e.target.value)}>
          <option value="">All speakers</option>{values('speaker').map(s=><option key={s}>{s}</option>)}
        </select>
        <select className="border max-w-full p-3 rounded-xl bg-transparent" aria-label="Topic" value={topic} onChange={e=>setTopic(e.target.value)}>
          <option value="">All topics</option>{values('topic').map(s=><option key={s}>{s}</option>)}
        </select>
      </div>
      {matches.map((s,i)=><article className="grid sm:grid-cols-[minmax(220px,35%)_1fr] gap-6 items-center py-6 border-y border-slate-400/25" key={i}>
        <a href={s.url} rel="noreferrer" target="_blank" className="relative" aria-label={'Play '+s.title}>
          <img loading="lazy" src="/images/bjc-sanctuary-worship-bg.jpg" alt="" className="rounded-xl aspect-video w-full object-cover"/>
          <Play fill="currentColor" size={54} className="absolute inset-0 m-auto p-4 rounded-full text-white bg-slate-900/80"/>
        </a>
        <div className="space-y-2">
          <p className="site-label">{[s.topic,s.date&&new Date(s.date+'T12:00:00').toLocaleDateString('en-US',{dateStyle:'long'})].filter(Boolean).join(' · ')}</p>
          <h2 className="font-serif text-3xl">{s.title}</h2>
          <p>{s.speaker}</p>
          <a className="site-link" href={s.url} rel="noreferrer" target="_blank">Watch replay <ArrowUpRight size={18}/></a>
        </div>
      </article>)}
      {!matches.length&&<p>No recordings matched these filters.</p>}
      <a className="site-link" href={CHURCH_INFO.socialLinks.youtube} target="_blank" rel="noreferrer">More on YouTube <ArrowUpRight size={18}/></a>
    </section>
  </div>;
}
