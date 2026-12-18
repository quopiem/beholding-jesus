import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CHURCH_INFO } from './churchInfo';

export type Sermon={title:string;topic:string;speaker:string;url:string;date:string};
export type Publication={
  welcome:string; banner:string; stream:string; liveUntil:string; times:string[];
  receive:boolean; sermons:Sermon[]
};
export const defaults:Publication={
  welcome:'A church family in Bacoor, Cavite, growing together in faith, worship, and love.',
  banner:'',stream:'',liveUntil:'',times:['09:00','13:00','19:30','19:00'],receive:false,sermons:[{title:'Christmas Service and Party',topic:'Christmas',speaker:'Pastor John Eric Manjares',date:'2026-12-13',url:'https://www.facebook.com/share/v/1D24hDLZrR/'}]
};

export function videoLink(url:string) {
  try {
    const u=new URL(url);
    if(u.protocol==='https:' && ['www.facebook.com','fb.watch','facebook.com','www.youtube.com','youtu.be','youtube.com','m.youtube.com'].includes(u.hostname))
      return u.href;
  } catch {}
  return '';
}
export function normalize(raw:Partial<Publication>):Publication {
  const data={...defaults,...raw};
  return {
    ...data,
    times:defaults.times.map((time,i)=>/^([01]\d|2[0-3]):[0-5]\d$/.test(data.times?.[i])?data.times[i]:time),
    sermons:Array.isArray(data.sermons)?data.sermons.filter(s=>s&&videoLink(s.url)&&
      [s.title,s.topic,s.speaker,s.date].every(v=>typeof v==='string')):[],
    welcome:typeof data.welcome==='string'?data.welcome:defaults.welcome,
    stream:videoLink(data.stream),banner:typeof data.banner==='string'&&/^https:\/\//.test(data.banner)?data.banner:'',
    receive:data.receive===true,
  };
}

let pending:Promise<Publication>|undefined;
let expires=0;
export function usePublication() {
  const [content,setContent]=useState(defaults);
  useEffect(()=>{
    let mounted=true;
    async function refresh(){
      if (!supabase||!navigator.onLine||document.hidden) return;
      if(!pending||Date.now()>expires){
        expires=Date.now()+60000;
        pending=(async()=>{
          const {data}=await supabase.from('bjc_website').select('content').eq('id',1).maybeSingle();
          return normalize(data?.content||{});
        })().catch(()=>defaults);
      }
      const value=await pending;
      if(mounted)setContent(value);
    }
    void refresh();
    const id=window.setInterval(refresh,120000);
    window.addEventListener('focus',refresh);
    window.addEventListener('online',refresh);
    return ()=>{mounted=false;clearInterval(id);window.removeEventListener('focus',refresh);window.removeEventListener('online',refresh);};
  },[]);
  return content;
}
export function weekly(times:string[]){
  return CHURCH_INFO.schedules.map((event,i)=>{
    const [hour,minute]=times[i].split(':').map(Number);
    return {...event,time:(hour%12||12)+':'+String(minute).padStart(2,'0')+(hour<12?' AM':' PM')};
  });
}
