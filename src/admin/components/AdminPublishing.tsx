import { useEffect, useState } from 'react';
import { createStaffClient } from '../../lib/supabase';
import { defaults, normalize, videoLink, type Publication, type Sermon } from '../../services/publication';
import { CHURCH_INFO } from '../../services/churchInfo';

type Request = {id:string;kind:string;topic:string;sender:string;message:string;contact:string;created_at:string;handled:boolean};
const input='w-full rounded-lg border border-slate-300 px-3 py-2 bg-white text-base text-slate-900';
const primary='px-4 py-3 text-sm font-semibold rounded-lg bg-[#193247] text-white disabled:opacity-50';
const card='p-4 sm:p-6 bg-white rounded-2xl border border-slate-200 space-y-4';
type Count = {day:string; gathering:string; headcount:number};
function Attendance({client}:{client:ReturnType<typeof createStaffClient>}){
  const [rows,setRows]=useState<Count[]>([]);
  const [feedback,setFeedback]=useState('');
  const [saving,setSaving]=useState(false);
  async function refresh(){
    const {data,error}=await client.from('bjc_attendance').select('*').order('day',{ascending:false}).limit(50);
    if(error)setFeedback('Could not load attendance.');
    setRows(data||[]);
  }
  useEffect(()=>{void refresh();},[client]);
  async function record(form:HTMLFormElement){
    const fields=new FormData(form);
    const entry={day:String(fields.get('day')),gathering:String(fields.get('gathering')).trim(),headcount:Number(fields.get('headcount'))};
    if(!entry.gathering||saving)return;
    const match=rows.find(r=>r.day===entry.day && r.gathering===entry.gathering);
    if(match&&!window.confirm('Replace the recorded count of '+match.headcount+' with '+entry.headcount+'?'))return;
    setSaving(true);
    try {
      const table=client.from('bjc_attendance');
      const query=match?table.update({headcount:entry.headcount}).eq('day',entry.day).eq('gathering',entry.gathering).eq('headcount',match.headcount):table.insert(entry);
      const {error}=await query.select('day').single();
      if(!error)form.reset();
      setFeedback(error?'Save not confirmed. Check the latest records before trying again.':'Attendance saved.');
      await refresh();
    }finally{setSaving(false);}
  }
  return <section className={card}>
    <h2 className="font-bold text-lg">Service attendance</h2>
    <p>Enter the number of people who attended. Save a new count for the same service and date to correct it.</p>
    <form className="space-y-3" onSubmit={e=>{e.preventDefault();void record(e.currentTarget);}}>
      <label className="block">Service<input className={input} required name="gathering" maxLength={100} list="gatherings"/></label>
      <datalist id="gatherings">{CHURCH_INFO.schedules.map(s=><option key={s.name} value={s.name}/>)}</datalist>
      <label className="block">Date<input className={input} required type="date" name="day" max={new Date().toLocaleDateString('sv-SE',{timeZone:'Asia/Manila'})}/></label>
      <label className="block">People present<input className={input} required type="number" min="0" max="1000000" name="headcount"/></label>
      <button className={primary} disabled={saving}>Save count</button>
    </form>
    <p role="status">{feedback}</p>
    {rows.map(r=><p className="flex gap-3 justify-between border-t pt-2 break-words" key={r.day+r.gathering}><span className="min-w-0">{r.day} · {r.gathering}</span><strong>{r.headcount}</strong></p>)}
  </section>;
}

export function AdminPublishing(){
  const [client]=useState(createStaffClient);
  const [rights,setRights]=useState<{publish:boolean;pastoral:boolean;attendance:boolean}>();
  const [connected,setConnected]=useState<boolean>();
  const [site,setSite]=useState<Publication>(defaults);
  const [revision,setRevision]=useState(-1);
  const [requests,setRequests]=useState<Request[]>([]);
  const [status,setStatus]=useState('');
  const [busy,setBusy]=useState(false);
  useEffect(()=>{
    let mounted=true;
    void client.from('bjc_website').select('id').eq('id',1).maybeSingle().then(({data})=>{
      if(mounted)setConnected(data?.id===1);
    });
    return ()=>{mounted=false;void client.auth.signOut({scope:'local'});};
  },[client]);
  function change(patch:Partial<Publication>){setStatus('');setSite(prev=>({...prev,...patch}));}
  async function inbox(){
    const {data,error}=await client.from('bjc_care').select('*').order('created_at',{ascending:false}).limit(200);
    if(error){setRequests([]);setStatus('Could not verify inbox access.');return;}
    setRequests(data||[]);
  }
  async function signIn(form:HTMLFormElement){
    const fields=new FormData(form);
    setStatus('');setBusy(true);
    try{
      const {data,error}=await client.auth.signInWithPassword({email:String(fields.get('email')).trim(),password:String(fields.get('password'))});
      if(error||!data.user)throw Error();
      const {data:access}=await client.from('bjc_staff').select('publish,pastoral,attendance').eq('account',data.user.id).single();
      if(!access?.publish&&!access?.pastoral&&!access?.attendance)throw Error();
      form.reset();
      setRights(access);
      if(access.publish) {
        const {data:row}=await client.from('bjc_website').select('revision,content').eq('id',1).single();
        if(row){setSite(normalize(row.content));setRevision(row.revision);}
        else setStatus('Website content unavailable. No changes were made.');
      }
      if(access.pastoral)await inbox();
    }catch{setStatus('Access not verified. Use an approved Supabase staff account.');}
    finally{setBusy(false);}
  }
  async function publish(){
    if(busy||revision<0)return;
    if(site.sermons.some(s=>!s.title.trim()||!videoLink(s.url))||(site.stream&&!videoLink(site.stream))){
      setStatus('Enter a title and a valid Facebook or YouTube link for each video.');return;
    }
    if(site.banner&&!/^https:\/\//.test(site.banner)){setStatus('Use an HTTPS image address.');return;}
    setBusy(true);
    try{
      const {data,error}=await client.from('bjc_website').update({content:normalize(site),revision:revision+1})
        .eq('id',1).eq('revision',revision).select('revision').single();
      if(error||!data)throw Error();
      setRevision(data.revision);setStatus('Published. The website will refresh within two minutes.');
    }catch{setStatus('Publication was not confirmed. Reload to check whether someone else changed this page.');}
    finally{setBusy(false);}
  }
  return <div className="max-w-3xl mx-auto space-y-5 text-sm text-slate-700 pb-10">
    <h1 className="font-serif text-2xl text-[#193247]">Website & pastoral care</h1>
    {!connected?<p role="status" className={card}>{connected===false?
      'Staff tools are unavailable. Check the connection and make sure the website database and staff accounts are set up.':
      'Checking the church database…'}</p>:!rights?<form className={card} onSubmit={e=>{e.preventDefault();void signIn(e.currentTarget);}}>
      <h2 className="text-lg font-bold">Verify staff access</h2>
      <p>Website editors and pastoral staff sign in separately here. Leaving this panel closes the staff session.</p>
      <label className="block">Staff email<input required name="email" autoComplete="username" type="email" className={input}/></label>
      <label className="block">Staff password<input required name="password" type="password" autoComplete="current-password" className={input}/></label>
      <button className={primary} disabled={busy}>Verify access</button>
    </form>:<button className={primary} onClick={()=>{setRequests([]);setRights(undefined);setRevision(-1);setStatus('');void client.auth.signOut({scope:'local'});}}>Close staff session</button>}
    {rights?.publish&&revision>=0&&<form className={card} onSubmit={e=>{e.preventDefault();void publish();}}>
      <h2 className="text-lg font-bold">Homepage</h2>
      <label className="block">Welcome message<textarea required maxLength={190} className={input} value={site.welcome} onChange={e=>change({welcome:e.target.value})}/></label>
      <label className="block">Banner image URL (optional)<input className={input} type="url" value={site.banner} onChange={e=>change({banner:e.target.value})}/></label>
      <h2 className="text-lg font-bold">Weekly service times in Manila</h2>
      <div className="grid sm:grid-cols-2 gap-4">
        {CHURCH_INFO.schedules.map((s,i)=><label key={s.name}>{s.name}<input type="time" required className={input} value={site.times[i]}
          onChange={e=>change({times:site.times.map((v,j)=>j===i?e.target.value:v)})}/></label>)}
      </div>
      <h2 className="text-lg font-bold">Livestream</h2>
      <p>After confirming that the service is live, enter the link and end time. The live badge expires automatically.</p>
      <label className="block">Facebook or YouTube URL<input type="url" className={input} value={site.stream} onChange={e=>change({stream:e.target.value})}/></label>
      <label className="block">Live until (Manila time)<input className={input} type="datetime-local" required={!!site.stream} value={site.liveUntil.slice(0,16)}
        onChange={e=>change({liveUntil:e.target.value?e.target.value+':00+08:00':''})}/></label>
      <button type="button" className="underline" onClick={()=>change({stream:'',liveUntil:''})}>Clear livestream</button>
      <h2 className="text-lg font-bold">Sermon library</h2>
      {site.sermons.map((s,index)=><fieldset className="border p-3 rounded-xl space-y-2" key={index}>
        <legend>{index===0?'Featured recording':'Recording '+(index+1)}</legend>
        {(['title','speaker','topic','date','url'] as (keyof Sermon)[]).map(field=>
          <label className="block capitalize" key={field}>{field}
            <input className={input} type={field==='date'||field==='url'?field:'text'} maxLength={field==='url'?1000:100}
              required={field==='url'||field==='title'} value={s[field]} onChange={e=>change({sermons:site.sermons.map((item,j)=>j===index?{...item,[field]:e.target.value}:item)})}/>
          </label>)}
        <button className="underline text-red-800" type="button" onClick={()=>change({sermons:site.sermons.filter((_,j)=>j!==index)})}>Remove recording</button>
      </fieldset>)}
      <button className="underline" type="button" onClick={()=>change({sermons:[{title:'',date:'',topic:'',speaker:'',url:''},...site.sermons]})}>Add recording</button>
      <label className="block"><input type="checkbox" checked={site.receive} onChange={e=>change({receive:e.target.checked})}/> Accept direct requests in the staffed pastoral inbox</label>
      <div className="flex flex-wrap items-center gap-4">
        <button className={primary} disabled={busy}>Publish changes</button>
        <a className="underline" download="church-website.json" href={'data:application/json;charset=utf-8,'+encodeURIComponent(JSON.stringify(site,null,2))}>Export website content</a>
      </div>
    </form>}
    {status&&<p role="status" className="p-3 bg-amber-50 rounded-xl">{status}</p>}
    {rights?.attendance&&<Attendance client={client}/>}
    {rights?.pastoral&&<section className={card}>
      <h2 className="font-bold text-lg">Pastoral inbox</h2>
      <button onClick={inbox} className="underline">Refresh latest 200 requests</button>
      {!requests.length&&<p>No requests to display.</p>}
      {requests.map(r=><article className="border-t space-y-2 py-4 break-words" key={r.id}>
        <strong>{r.kind} · {r.topic} · {new Date(r.created_at).toLocaleDateString()}</strong>
        <p>{r.message}</p><p>{r.sender} {r.contact}</p>
        <button className="underline" onClick={async()=>{
          const {error}=await client.from('bjc_care').update({handled:!r.handled}).eq('id',r.id).select('id').single();
          if(error)setStatus('Could not update this request.');else await inbox();
        }}>{r.handled?'Handled · Reopen':'Mark handled'}</button>
      </article>)}
    </section>}
  </div>;
}
