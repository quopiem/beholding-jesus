import { useEffect, useState } from 'react';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUpRight, CalendarPlus, Clock3, MapPin, Play } from 'lucide-react';
import { ChurchMomentsLightboxModal } from '../../components/ChurchMomentsLightboxModal';
import { CHURCH_MOMENT_PHOTOS as photos } from '../../features/landing/churchMomentsData';
import { PrayerButton } from '../components/ChurchMessage';
import { PublicUpcomingEventsSection } from '../components/PublicUpcomingEventsSection';
import { PUBLIC_CHURCH_DATA as church } from '../data/publicChurchData';
import { pageLink } from '../routes';
import type { PublicPageId } from '../types';

const scenes = [photos[0], photos[2], photos[1]];
const pathways = [
  {id:'life-groups', photo:1, title:'Life groups', intro:'Meet in smaller groups for Bible study and prayer.'},
  {id:'ministries', photo:4, title:'Youth & ministries', intro:'Find a place to grow and serve alongside others.'},
  {id:'prayer', photo:2, title:'Prayer', intro:'Pray with us or ask the church for prayer.'}
] as const;

function Sunday() {
  const [now,setNow] = useState(Date.now);
  useEffect(()=>{
    const timer = window.setInterval(()=>setNow(Date.now()),30000);
    return ()=>window.clearInterval(timer);
  },[]);
  // Sunday 9 AM in the Philippines is 01:00 UTC year-round.
  const start = new Date(now);
  start.setUTCHours(1,0,0,0);
  start.setUTCDate(start.getUTCDate() + (7-start.getUTCDay())%7);
  if (start.getTime() <= now) start.setUTCDate(start.getUTCDate()+7);
  const minutes = Math.ceil((start.getTime()-now)/60000);
  const stamp = (date:Date) => date.toISOString().slice(0,19).replace(/[-:]/g,'')+'Z';
  const calendar = new URLSearchParams({
    action:'TEMPLATE', text:church.schedules[0].name+' at '+church.name, location:church.address,
    dates:stamp(start)+'/'+stamp(new Date(start.getTime()+135*60000)), ctz:'Asia/Manila'
  });
  return <section className="site-sunday site-wrap" id="gatherings">
    <div>
      <p className="site-label">Weekly gatherings</p>
      <h2>Join us this Sunday</h2>
      <p>Our next service starts in {Math.floor(minutes/1440)}d {Math.floor(minutes/60)%24}h {minutes%60}m.</p>
      <a className="site-link" target="_blank" rel="noreferrer" href={'https://calendar.google.com/calendar/render?'+calendar}>
        <CalendarPlus size={17}/> Add to Google Calendar
      </a>
    </div>
    <div className="site-schedule">
      {church.schedules.map(s=><a href={pageLink('events')} key={s.name}>
        <span>{s.dayAbbr}</span><strong>{s.name}</strong><time>{s.time.split(' – ')[0]}</time><ArrowUpRight size={16}/>
      </a>)}
    </div>
  </section>;
}

interface Props {
  onNavigate:(page:PublicPageId)=>void;
  onOpenRegister:()=>void;
  onOpenLogin:()=>void;
}

export function PublicHomePage({onNavigate,onOpenRegister}:Props) {
  const [slide,setSlide] = useState(0);
  const [photo,setPhoto] = useState(-1);
  const pastor = church.seniorPastor;

  return <div className="site-home">
    <section className="site-hero">
      <img key={slide} className="site-scene" src={scenes[slide].imageUrl} alt={scenes[slide].title} fetchPriority="high"/>
      <div className="site-wrap">
        <div className="site-welcome">
          <p className="site-label">Welcome to Beholding Jesus Church</p>
          <h1>Fix your eyes<br/><em>on Jesus Christ.</em></h1>
          <p>A church family in Bacoor, Cavite, growing together in faith, worship, and love.</p>
          <div className="site-actions">
            <a href={pageLink('first-time')} className="site-primary">Plan your visit <ArrowRight size={18}/></a>
            <a href={church.socialLinks.facebook} target="_blank" rel="noreferrer" className="site-watch">
              <span><Play size={14} fill="currentColor"/></span> Watch online
            </a>
          </div>
        </div>
        <div className="site-quick">
          <button onClick={()=>document.getElementById('gatherings')?.scrollIntoView()}>
            <Clock3/><span><small>Sunday worship</small>{church.schedules[0].time} <ArrowDown size={14}/></span>
          </button>
          <a href={church.googleMapsUrl} target="_blank" rel="noreferrer">
            <MapPin/><span><small>Get directions</small>Molino 3, Bacoor <ArrowUpRight size={15}/></span>
          </a>
          <div className="site-arrows">
            <span aria-live="polite">0{slide+1} <i/> 0{scenes.length}</span>
            <button aria-label="Previous church photo" onClick={()=>setSlide((slide+scenes.length-1)%scenes.length)}><ArrowLeft size={19}/></button>
            <button aria-label="Next church photo" onClick={()=>setSlide((slide+1)%scenes.length)}><ArrowRight size={19}/></button>
          </div>
        </div>
      </div>
    </section>
    <Sunday/>
    <PrayerButton/>
    <section className="site-intro">
      <div className="site-wrap">
        <img loading="lazy" src="/images/who-we-are/church-family-gathering.jpg" alt="Our church family gathered in Cavite"/>
        <div>
          <p className="site-label">A word from our pastor</p>
          <h2>Welcome home</h2>
          <blockquote>“{pastor.quote}”</blockquote>
          <div className="site-pastor">
            <img src={pastor.avatar} alt="" loading="lazy"/>
            <p><strong>{pastor.name}</strong><br/>{pastor.title}</p>
          </div>
          <div className="site-actions">
            <a className="site-link" href={pageLink('about')}>Our story <ArrowRight size={16}/></a>
            <a className="site-link" href={pageLink('beliefs')}>What we believe <ArrowRight size={16}/></a>
          </div>
        </div>
      </div>
    </section>
    <section className="site-wrap site-discover">
      <p className="site-label">Church life</p>
      <h2>Find your community</h2>
      <div>
        {pathways.map(p=><a key={p.id} href={pageLink(p.id)}>
          <img loading="lazy" src={photos[p.photo].imageUrl} alt=""/>
          <h3>{p.title}<ArrowUpRight size={21}/></h3><p>{p.intro}</p>
        </a>)}
      </div>
    </section>
    <PublicUpcomingEventsSection variant="home" onNavigate={onNavigate} onOpenRegister={onOpenRegister}/>
    <section className="site-wrap site-moments">
      <p className="site-label">In pictures</p>
      <h2>Church moments</h2>
      <div>
        {photos.map((p,i)=><button onClick={()=>setPhoto(i)} key={p.id} aria-label={'View '+p.title}>
          <img loading="lazy" src={p.imageUrl} alt={p.title}/>
        </button>)}
      </div>
      <ChurchMomentsLightboxModal isOpen={photo>=0} photos={photos} currentIndex={Math.max(photo,0)}
        onNavigateIndex={setPhoto} onClose={()=>setPhoto(-1)}/>
    </section>
    <section className="site-visit">
      <div className="site-wrap">
        <div><p className="site-label">Bacoor, Cavite</p><h2>Come worship with us</h2>
          <p>{church.address}</p></div>
        <div className="site-actions">
          <a className="site-primary" href={church.googleMapsUrl} target="_blank" rel="noreferrer">Get directions <ArrowUpRight size={17}/></a>
          <a className="site-link" href={pageLink('contact')}>Contact us <ArrowRight size={17}/></a>
        </div>
      </div>
    </section>
  </div>;
}
