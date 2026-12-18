import { useRef, useState } from 'react';
import { ArrowUpRight, Copy, Heart, X } from 'lucide-react';
import { PUBLIC_CHURCH_DATA } from '../data/publicChurchData';

export function ChurchMessage({prayer = false}: {prayer?:boolean}) {
  const [status,setStatus] = useState('');
  const form = useRef<HTMLFormElement>(null);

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
    <p>Prepare a draft here, then send it privately through the church’s Facebook page. Only include details you want to share.</p>
    <label>Topic
      <select name="topic">
        {(prayer ? ['General','Healing','Family','Finances','Guidance','Thanksgiving'] :
          ['General inquiry','First visit','Life groups','Water baptism','Pastoral care']).map(value=><option key={value}>{value}</option>)}
      </select>
    </label>
    <label>{prayer?'Prayer request':'Your message'}
      <textarea name="note" rows={4} required maxLength={4000}/>
    </label>
    <div className="site-fields">
      <label>Name (optional)<input name="name" autoComplete="name"/></label>
      <label>Email or phone (optional)<input name="contact"/></label>
    </div>
    <div className="site-actions">
      <button className="site-primary"><Copy size={16}/>Copy draft</button>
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
