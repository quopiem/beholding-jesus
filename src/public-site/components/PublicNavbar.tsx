import React, { useState, useEffect, useRef } from 'react';
import { ArrowUpRight, ChevronDown, Menu, Moon, Search, Sun, X } from 'lucide-react';
import { PublicPageId } from '../types';
import { pages, pageLink } from '../routes';

interface PublicNavbarProps {
  currentPage: PublicPageId;
  onNavigate: (page: PublicPageId) => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  isDarkMode: boolean;
  onToggleTheme: () => void;
  isLoggedIn?: boolean;
  onGoToApp?: () => void;
}

interface SearchItem {
  title: string;
  category: string;
  page: PublicPageId;
  keywords: string;
}

const SEARCH_CATALOG: SearchItem[] = [
  {title:'Sermon library',category:'Watch',page:'sermons',keywords:'sermons watch online speaker preaching livestream videos'},
  { title: 'Home & Welcome', category: 'General', page: 'home', keywords: 'home welcome church services hours cavite' },
  { title: 'About Us & Senior Pastors', category: 'About', page: 'about', keywords: 'pastor story history founders lead' },
  { title: 'Vision and Mission', category: 'About', page: 'vision-mission', keywords: 'vision mission calling values purpose' },
  { title: 'Statement of Faith & Beliefs', category: 'About', page: 'beliefs', keywords: 'beliefs doctrine bible salvation holy spirit jesus' },
  { title: 'Sunday Worship Service', category: 'Schedules', page: 'events', keywords: 'sunday worship 9am gathering service morning' },
  { title: 'Jesus Gen Youth', category: 'Schedules', page: 'ministries', keywords: 'youth nextgen 1pm students teenagers discipleship' },
  { title: 'Life Groups & Fellowship', category: 'Ministries', page: 'life-groups', keywords: 'life groups cell group small group fellowship families' },
  { title: 'Prayer & Intercession Altar', category: 'Ministries', page: 'prayer', keywords: 'prayer intercession Friday warfare healing request' },
  { title: 'Ministries (Worship, Media, Ushers)', category: 'Ministries', page: 'ministries', keywords: 'ministries music audio video volunteering serve' },
  { title: 'Church Events Calendar', category: 'Events', page: 'events', keywords: 'calendar events schedules upcoming camp anniversary' },
  { title: 'First Time Visiting Guide', category: 'Visitors', page: 'first-time', keywords: 'first time visitor new guest parking what to wear' },
  { title: 'Sanctuary Location & Contact', category: 'Contact', page: 'contact', keywords: 'location address camella springville molino bacoor contact phone map' },
];

const groups: {label:string; ids:PublicPageId[]}[] = [
  {label:'About', ids:['about','vision-mission','beliefs']},
  {label:'Ministries', ids:['ministries','life-groups','prayer']},
];

export const PublicNavbar: React.FC<PublicNavbarProps> = ({
  currentPage, onOpenLogin, onOpenRegister, isDarkMode, onToggleTheme, isLoggedIn, onGoToApp
}) => {
  const [dropdown,setDropdown] = useState('');
  const [panel,setPanel] = useState<'menu'|'search'|null>(null);
  const [query,setQuery] = useState('');
  const [hidden,setHidden] = useState(false);
  const [scrolled,setScrolled] = useState(window.scrollY > 30);
  const header = useRef<HTMLElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let last = Math.max(0,window.scrollY);
    const scroll = () => {
      const y = Math.max(0,window.scrollY);
      setScrolled(y > 30);
      if (Math.abs(y-last) < 5 && y > 80) return;
      setHidden(y > 80 && y > last);
      last = y;
    };
    const outside = (e:PointerEvent) => {
      if (!header.current?.contains(e.target as Node)) setDropdown('');
    };
    document.addEventListener('pointerdown',outside);
    window.addEventListener('scroll',scroll,{passive:true});
    return () => {
      document.removeEventListener('pointerdown',outside);
      window.removeEventListener('scroll',scroll);
    };
  },[]);

  useEffect(() => {
    if (!panel) return;
    const modal = dialog.current!;
    modal.showModal();
    modal.querySelector('input')?.focus();
    const old = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { modal.close(); document.body.style.overflow = old; };
  },[panel]);

  function close() {
    setPanel(null);
    setQuery('');
    setDropdown('');
    setHidden(false);
  }
  useEffect(close,[currentPage]);

  const link = (id:PublicPageId, label = pages[id]) =>
    <a key={id} href={pageLink(id)} aria-current={currentPage===id?'page':undefined}
      onClick={()=>{ close(); if (id===currentPage) window.scrollTo(0,0); }}>{label}</a>;
  const app = <button className="site-app" onClick={()=>{close(); (isLoggedIn ? onGoToApp : onOpenLogin)?.();}}>
    Community App <ArrowUpRight size={16}/></button>;
  const results = SEARCH_CATALOG.filter(item =>
    [item.title,item.category,item.keywords,pages[item.page]].join(' ').toLowerCase().includes(query.trim().toLowerCase()));

  return <>
    <header ref={header} className="site-bar" data-solid={scrolled} data-hide={hidden && !dropdown && !panel}
      onKeyDown={e=>{if(e.key==='Escape') setDropdown('');}}
      onBlur={e=>{if(!e.currentTarget.contains(e.relatedTarget)) setDropdown('');}}>
      <div className="site-wrap">
        <a className="site-logo" href={pageLink('home')} onClick={()=>{close();window.scrollTo(0,0);}}>
          <img width="44" height="44" src="/icons/church-seal-gold.png" alt=""/>
          <span>Beholding Jesus<small>Church</small></span>
        </a>
        <nav aria-label="Public website navigation">
          {link('home')}
          {groups.map(({label,ids})=><div key={label}>
            <button aria-expanded={dropdown===label} data-active={ids.includes(currentPage)}
              onClick={()=>setDropdown(dropdown===label?'':label)}>{label}<ChevronDown size={14}/></button>
            {dropdown===label && <div className="site-drop">{ids.map(id=>link(id))}</div>}
          </div>)}
          {link('events')}{link('sermons')}{link('first-time','Visit Us')}{link('contact','Contact')}
        </nav>
        <div className="site-tools">
          <button aria-label="Search website" onClick={()=>{setDropdown('');setPanel('search');}}><Search size={19}/></button>
          <button aria-label="Toggle theme" aria-pressed={isDarkMode} onClick={onToggleTheme}>
            {isDarkMode?<Sun size={20}/>:<Moon size={19}/>}
          </button>
          {app}
          <button aria-label="Toggle navigation menu" aria-expanded={panel==='menu'} onClick={()=>setPanel('menu')}><Menu/></button>
        </div>
      </div>
    </header>
    <dialog className="site-panel" data-panel={panel} ref={dialog} aria-label={panel==='menu'?'Navigation':'Search'}
      onCancel={close} onClick={e=>{if(e.target===e.currentTarget)close();}}>
      <div>
        <div className="site-between">
          <strong>{panel==='menu'?'Explore our church':'Search the website'}</strong>
          <button aria-label="Close panel" onClick={close}><X/></button>
        </div>
        {panel==='menu' ? <>
          <nav aria-label="All pages">
            {link('home')}{link('first-time')}{link('events')}{link('sermons')}
            {groups.map(g=><div key={g.label}><small>{g.label}</small>{g.ids.map(id=>link(id))}</div>)}
            {link('contact')}
          </nav>
          <a href="#offline-bible" onClick={close}>Read the Bible</a>
          {app}
          {!isLoggedIn && <button className="site-link" onClick={()=>{close();onOpenRegister();}}>Create an account</button>}
        </> : <>
          <input type="search" value={query} onChange={e=>setQuery(e.target.value)} aria-label="Search pages" placeholder="Search worship, prayer, directions…"/>
          {results.map(item=><React.Fragment key={item.title}>{link(item.page,item.title)}</React.Fragment>)}
          {!results.length && <p>No matches. Try “Sunday” or “directions”.</p>}
        </>}
      </div>
    </dialog>
  </>;
};
