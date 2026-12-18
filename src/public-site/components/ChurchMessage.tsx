import { useRef, useState } from 'react';
import { usePublication } from '../../services/publication';
import { supabase } from '../../lib/supabase';
import { ArrowUpRight, Copy, Heart, X } from 'lucide-react';
import { PUBLIC_CHURCH_DATA } from '../data/publicChurchData';

export function ChurchMessage({prayer = false}: {prayer?:boolean}) {
  const [status,setStatus] = useState('');
  const form = useRef<HTMLFormElement>(null);

  const {receive}=usePublication();
  const [busy,setBusy]=useState(false);
  const send=async()=>{
    const node=form.current;
    if(!receive||!node||!node.reportValidity()||!supabase||busy)return;
    const fields=new FormData(node);
    const message=String(fields.get('note')).trim();
    if(!message) {setStatus('Write a message first.');return;}
    setBusy(true);
    try {
      const {error}=await supabase.from('bjc_care').insert({
        kind:prayer?'Prayer':'Contact', topic:fields.get('topic'),sender:fields.get('name'),contact:fields.get('contact'),message
      });
      if(error)throw error;
      node.reset();
      setStatus('Message received by the pastoral inbox.');
    } catch {setStatus('Delivery was not confirmed. Your draft is still here.');}
    finally {setBusy(false);}
  };

  const copy = async () => {
    const fields = new FormData(form.current!);
    const note = String(fields.get('note')).trim();
    if (!note) {
      setStatus('Write a message first.');
      return;
    }
    const message = [prayer ? 'Prayer request' : 'Church inquiry',fields.get('topic'),note,
      fields.get('name'),fields.get('contact')].filter(Boolean).join('\n');
    try {
      await navigator.clipboard.writeText(message);
      setStatus('Copied. Paste your draft into a private message on the church Facebook page and press Send there.');
    } catch {
      setStatus('Copy unavailable. Select your text and copy it manually.');
    }
  };

  return <form ref={form} className="site-message" onChange={()=>setStatus('')} onSubmit={e=>{e.preventDefault();void copy();}}>
    <h2>{prayer?'How can we pray for you?':'Contact the church'}</h2>
    <p>{receive?'Send your message directly to the pastoral inbox.':'Prepare a draft here, then send it privately through the church’s Facebook page.'} Only include details you want to share.</p>
    <label>Topic
      <select name="topic">
        {(prayer ? ['General','Healing','Family','Finances','Guidance','Thanksgiving'] :
          ['General inquiry','First visit','Life groups','Water baptism','Pastoral care']).map(value=><option key={value}>{value}</option>)}
      </select>
    </label>
    <label>{prayer?'Prayer request':'Your message'}
      <textarea disabled={busy} name="note" rows={4} required maxLength={4000}/>
    </label>
    <div className="site-fields">
      <label>Name (optional)<input name="name" maxLength={150} autoComplete="name"/></label>
      <label>Email or phone (optional)<input name="contact" maxLength={200}/></label>
    </div>
    <div className="site-actions">
      {receive&&<button className="site-primary" type="button" onClick={send} disabled={busy}>{busy?'Sending…':'Send to pastoral team'}</button>}
      <button className={receive?'site-link':'site-primary'} disabled={busy}><Copy size={16}/>Copy draft</button>
      <a className="site-link" href={PUBLIC_CHURCH_DATA.socialLinks.facebook} target="_blank" rel="noreferrer">Open Facebook <ArrowUpRight size={17}/></a>
    </div>
    <p role="status">{status}</p>
  </form>;
}

export function PrayerButton() {
  const dialog = useRef<HTMLDialogElement>(null);
  return <>
    <button className="site-pray" onClick={()=>dialog.current?.showModal()} aria-haspopup="dialog"><Heart size={17}/> Need prayer?</button>
    <dialog className="site-panel site-prayer-panel" aria-label="Prayer request" ref={dialog}
      onClick={event=>{if(event.target===event.currentTarget)dialog.current.close();}}>
      <div>
        <div className="site-between"><strong>Prayer</strong>
          <button aria-label="Close prayer" onClick={()=>dialog.current?.close()}><X/></button>
        </div>
        <ChurchMessage prayer/>
      </div>
    </dialog>
  </>;
}
