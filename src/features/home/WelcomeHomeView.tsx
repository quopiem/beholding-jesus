import { usePublication } from '../../services/publication';
import React, { useEffect, useMemo, useState } from 'react';
import {
  BookOpen,
  Calendar,
  Check,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Compass,
  Copy,
  Flame,
  Heart,
  MapPin,
  MessageSquare,
  Play, ArrowRight, HeartHandshake, Ellipsis, X,
  Send,
  Shield,
  Sparkles,
} from 'lucide-react';
import { formatEventDateParts, isEventPast, sortChurchEvents } from '../../utils/eventFormat';
import { ChurchEvent, UserProfile } from '../../types';
import { ReadingToday } from './ReadingToday';
import { HeaderDialog } from '../../components/HeaderDialog';
import { CHURCH_INFO } from '../../services/churchInfo';
import { ChurchDataStore } from '../../services/churchDataStore';
import { ChurchFeedStore } from '../../services/churchFeedStore';
import { PresenceService } from '../../services/presenceService';
import { MemberModerationService } from '../../services/memberModerationService';

interface WelcomeHomeViewProps {
  currentUser: UserProfile;
  onNavigate: (tab: string) => void;
  onOpenChapter: (bookId: string, chapter: number) => void;
}

interface HeartCheckIn {
  id: string;
  label: string;
  emoji: string;
  verseRef: string;
  promise: string;
  promptPlaceholder: string;
  postCategory: 'Testimony' | 'Prayer Request' | 'Scripture Reflection' | 'General';
  postType: 'community' | 'prayer_request';
}

const HEART_CHECKINS: HeartCheckIn[] = [
  {
    id: 'grateful',
    label: 'Grateful',
    emoji: '🙌',
    verseRef: 'Psalm 107:1',
    promise: 'Give thanks to the Lord, for He is good; His steadfast love endures forever!',
    promptPlaceholder: 'Share one blessing you are thanking God for today...',
    postCategory: 'Testimony',
    postType: 'community',
  },
  {
    id: 'peace',
    label: 'Seeking Peace',
    emoji: '🕊️',
    verseRef: 'Philippians 4:6–7',
    promise: 'Do not be anxious about anything, and the peace of God will guard your hearts and minds in Christ Jesus.',
    promptPlaceholder: 'Write a short encouragement or prayer for peace...',
    postCategory: 'Scripture Reflection',
    postType: 'community',
  },
  {
    id: 'prayer',
    label: 'Need Prayer',
    emoji: '🙏',
    verseRef: '1 Peter 5:7',
    promise: 'Cast all your anxieties on Him, because He cares deeply for you.',
    promptPlaceholder: 'How can the Beholding Jesus Church family pray with you today?',
    postCategory: 'Prayer Request',
    postType: 'prayer_request',
  },
  {
    id: 'word',
    label: 'Hungry for Word',
    emoji: '📖',
    verseRef: 'Psalm 119:105',
    promise: 'Your word is a lamp to my feet and a light to my path.',
    promptPlaceholder: 'Share a verse or truth speaking to your heart right now...',
    postCategory: 'Scripture Reflection',
    postType: 'community',
  },
  {
    id: 'worship',
    label: 'Ready to Worship',
    emoji: '✨',
    verseRef: '2 Corinthians 3:18',
    promise: 'With unveiled face, beholding the glory of the Lord, we are being transformed into His image.',
    promptPlaceholder: 'Encourage the church family before our next gathering...',
    postCategory: 'General',
    postType: 'community',
  },
];

const DAILY_VERSES = [
  { reference: 'Psalm 119:105', text: 'Your word is a lamp to my feet and a light to my path.', bookId: 'PSA', chapter: 119 },
  {
    reference: '2 Corinthians 3:18',
    text: 'And we all, with unveiled face, beholding the glory of the Lord, are being transformed into the same image from one degree of glory to another.',
    bookId: '2CO', chapter: 3,
  },
  {
    reference: 'Lamentations 3:22–23',
    text: 'The steadfast love of the Lord never ceases; His mercies never come to an end; they are new every morning; great is Your faithfulness.',
    bookId: 'LAM', chapter: 3,
  },
  {
    reference: 'John 15:5',
    text: 'I am the vine; you are the branches. Whoever abides in Me and I in him, he it is that bears much fruit.',
    bookId: 'JHN', chapter: 15,
  },
  {
    reference: 'Hebrews 10:24–25',
    text: 'Let us consider how to stir up one another to love and good works, not neglecting to meet together, but encouraging one another.',
    bookId: 'HEB', chapter: 10,
  },
];

const RHYTHM_ITEMS = [
  { id: 'scripture', label: 'Read a chapter in Scripture today', targetTab: 'bible', actionLabel: 'Open Bible' },
  { id: 'pray', label: 'Pray for a brother or sister in the Feed', targetTab: 'feed', actionLabel: 'Open Feed' },
  { id: 'encourage', label: 'Say hello to someone in Fellowship Chat', targetTab: 'fellowship', actionLabel: 'Open Chat' },
  { id: 'worship', label: 'Prepare your heart for Sunday Worship', targetTab: 'events', actionLabel: 'Schedules' },
];

export const WelcomeHomeView: React.FC<WelcomeHomeViewProps> = ({ currentUser, onNavigate, onOpenChapter }) => {
  const site=usePublication();
  const [now,setNow]=useState(Date.now);
  useEffect(()=>{
    if(!site.stream)return;
    const timer=setInterval(()=>setNow(Date.now()),30000);
    return ()=>clearInterval(timer);
  },[site.stream]);
  const live=site.stream && Date.parse(site.liveUntil)>now;
  const featured=site.sermons[0];
  const firstName = currentUser.name.trim().split(/\s+/)[0] || 'Believer';

  const [onlineCount, setOnlineCount] = useState<number>(() => PresenceService.getOnlineCount(true));
  const [events, setEvents] = useState<ChurchEvent[]>(() => ChurchDataStore.getEvents());
  const [feed, setFeed] = useState(() => ChurchFeedStore.getFeedPosts(currentUser));
  const preview = feed.find(post => !post.isHidden && (!post.audience || post.audience === 'community') &&
    (!post.prayerAudience || post.prayerAudience === 'community'));
  const [checkingIn, setCheckingIn] = useState(false);
  const [verseTools, setVerseTools] = useState(false);

  // Heart Check-In Interactive State
  const [selectedCheckInId, setSelectedCheckInId] = useState<string>('grateful');
  const [quickShareText, setQuickShareText] = useState('');
  const [isPostingQuick, setIsPostingQuick] = useState(false);
  const [quickShareFeedback, setQuickShareFeedback] = useState<string | null>(null);

  // Daily Verse Carousel Interactive State
  const [verseIdx, setVerseIdx] = useState(() => {
    const today = new Date();
    return Math.floor(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) / 86400000) % DAILY_VERSES.length;
  });
  const [amenedVerses, setAmenedVerses] = useState<Record<number, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`bjc_home_amened_${currentUser.id}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [copiedVerse, setCopiedVerse] = useState(false);

  // Spiritual Rhythm Checklist
  const [completedRhythms, setCompletedRhythms] = useState<Record<string, boolean>>(() => {
    try {
      const raw = localStorage.getItem(`bjc_home_rhythm_${currentUser.id}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });

  // Mission / Vision Toggle
  const [identityTab, setIdentityTab] = useState<'mission' | 'vision'>('mission');

  const postRestriction = MemberModerationService.getActiveRestriction(
    currentUser.id,
    'post',
    currentUser.username
  );

  useEffect(() => {
    let mounted = true;
    const onPresence = () => {
      if (mounted) setOnlineCount(PresenceService.getOnlineCount(true));
    };
    const onFeedChange = () => {
      if (mounted) setFeed(ChurchFeedStore.getFeedPosts(currentUser));
    };
    const onEventsChange = () => {
      if (mounted) setEvents(ChurchDataStore.getEvents());
    };

    ChurchDataStore.fetchEventsFromCloud()
      .then((ev) => {
        if (mounted && Array.isArray(ev)) setEvents(ev);
      })
      .catch(() => {});

    window.addEventListener('bjc_presence_change', onPresence);
    window.addEventListener('bjc_feed_change', onFeedChange);
    window.addEventListener('bjc_events_change', onEventsChange);
    return () => {
      mounted = false;
      window.removeEventListener('bjc_presence_change', onPresence);
      window.removeEventListener('bjc_feed_change', onFeedChange);
      window.removeEventListener('bjc_events_change', onEventsChange);
    };
  }, [currentUser]);

  const greeting = useMemo(() => {
    const hr = new Date().getHours();
    if (hr < 12) return 'Good morning';
    if (hr < 18) return 'Good afternoon';
    return 'Good evening';
  }, []);

  const selectedCheckIn = HEART_CHECKINS.find((c) => c.id === selectedCheckInId) || HEART_CHECKINS[0];
  const currentVerse = DAILY_VERSES[verseIdx];
  const toolsRow = React.useRef<HTMLDivElement>(null);
  React.useLayoutEffect(() => {
    // Longer verses can push the controls under the phone's bottom navigation.
    if (verseTools) toolsRow.current?.scrollIntoView({block:'nearest', behavior:'instant'});
  }, [verseTools, verseIdx]);
  const nextEvent = sortChurchEvents(events.filter(event => !isEventPast(event.date)))[0];
  const eventDate = formatEventDateParts(nextEvent?.date);
  const daysUntil = eventDate.timestamp === null ? 0 : Math.round((new Date(eventDate.timestamp).setHours(0,0,0,0) - new Date().setHours(0,0,0,0))/86400000);
  const eventLabel = eventDate.timestamp === null ? eventDate.fullLabel :
    new Date(eventDate.timestamp).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });
  const completedCount = RHYTHM_ITEMS.filter((r) => completedRhythms[r.id]).length;

  const toggleRhythm = (id: string) => {
    setCompletedRhythms((prev) => {
      const next = { ...prev, [id]: !prev[id] };
      try {
        localStorage.setItem(`bjc_home_rhythm_${currentUser.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const toggleAmenVerse = (idx: number) => {
    setAmenedVerses((prev) => {
      const next = { ...prev, [idx]: !prev[idx] };
      try {
        localStorage.setItem(`bjc_home_amened_${currentUser.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  const handleCopyVerse = async () => {
    const text = currentVerse.text + ' — ' + currentVerse.reference;
    try {
      await navigator.clipboard.writeText(text);
      setCopiedVerse(true);
      setTimeout(() => setCopiedVerse(false), 1800);
    } catch {
      window.prompt('Copy this verse', text);
    }
  };

  const handleQuickShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickShareText.trim();
    if (!trimmed || postRestriction || isPostingQuick) return;

    setQuickShareFeedback(null);
    setIsPostingQuick(true);
    try {
      await ChurchFeedStore.createPost({
        author: currentUser,
        content: trimmed,
        postType: selectedCheckIn.postType,
        category: selectedCheckIn.postCategory,
        feeling: { emoji: selectedCheckIn.emoji, label: selectedCheckIn.label },
        audience: 'community',
      });
      setQuickShareText('');
      setQuickShareFeedback(`Shared to Community Feed as ${selectedCheckIn.postCategory}!`);
      setFeed(ChurchFeedStore.getFeedPosts(currentUser));
      setTimeout(() => setQuickShareFeedback(null), 4000);
    } catch {
      setQuickShareFeedback('Unable to share your check-in. Please try again.');
    } finally {
      setIsPostingQuick(false);
    }
  };

  return (
    <div className="community-page home-page">
      <div className="home-grid">
        <section className="home-today">
          <p className="community-kicker">{new Date().toLocaleDateString('en-US', {weekday: 'long', month: 'long', day: 'numeric'})}</p>
          <h1 className="community-title">{greeting}, {firstName}</h1>
          <div className="home-verse">
            <div className="flex items-center justify-between">
              <span className="community-kicker flex items-center gap-2"><BookOpen size={16} /> Verse of the day</span>
              <button aria-label="Verse options" aria-expanded={verseTools} onClick={() => setVerseTools(!verseTools)}>
                <Ellipsis size={21} />
              </button>
            </div>
            <blockquote>{currentVerse.text}</blockquote>
            <button className="flex items-center gap-2 text-sm font-semibold" onClick={() => onOpenChapter(currentVerse.bookId, currentVerse.chapter)}>
              {currentVerse.reference} <ArrowRight size={15} />
            </button>
          </div>
          {verseTools && (
            <div className="verse-tools" ref={toolsRow}>
              <button aria-label="Previous verse" onClick={() => setVerseIdx((verseIdx + DAILY_VERSES.length - 1) % DAILY_VERSES.length)}><ChevronLeft size={18}/></button>
              <button onClick={() => toggleAmenVerse(verseIdx)} aria-pressed={!!amenedVerses[verseIdx]}><Heart size={16} fill={amenedVerses[verseIdx] ? 'currentColor' : 'none'} /> Amen</button>
              <button onClick={handleCopyVerse}><Copy size={16} /> {copiedVerse ? 'Copied' : 'Copy'}</button>
              <button onClick={() => onNavigate('bjc-ai')}><Sparkles size={16} /> BJC AI</button>
              <button aria-label="Next verse" onClick={() => setVerseIdx((verseIdx + 1) % DAILY_VERSES.length)}><ChevronRight size={18}/></button>
            </div>
          )}
          <div className="home-checkin">
            <button className="community-row" aria-expanded={checkingIn} onClick={() => setCheckingIn(!checkingIn)}>
              <span className="home-symbol"><HeartHandshake size={22} /></span>
              <span className="flex-1"><strong>How are you today?</strong><small>Take a moment to check in</small></span>
              <ChevronRight size={17} className={checkingIn ? 'rotate-90' : ''} />
            </button>
            {checkingIn && (
              <HeaderDialog label="Daily check-in" centered onClose={() => setCheckingIn(false)}>
              <div className="community-shell rounded-2xl space-y-4 p-5 overflow-y-auto overscroll-contain">
                <div className="home-heading">
                  <h2>How are you today?</h2>
                  <button aria-label="Close check-in" onClick={() => setCheckingIn(false)}><X size={20} /></button>
                </div>
                <div className="flex flex-wrap gap-2">
                  {HEART_CHECKINS.map(item => (
                    <button key={item.id} className="community-tool" aria-pressed={item.id === selectedCheckIn.id}
                      onClick={() => setSelectedCheckInId(item.id)}>{item.emoji} {item.label}</button>
                  ))}
                </div>
                <p className="text-sm leading-relaxed">{selectedCheckIn.promise} <strong>{selectedCheckIn.verseRef}</strong></p>
                {postRestriction ? <p>Posting is currently restricted on your account.</p> : (
                  <form onSubmit={handleQuickShare} className="space-y-2">
                    <textarea value={quickShareText} onChange={event => setQuickShareText(event.target.value)}
                      placeholder={selectedCheckIn.promptPlaceholder} aria-label="Share a check-in" maxLength={2000}
                      className="w-full bg-transparent border border-stone-400/60 rounded-xl p-3" />
                    <button className="community-tool" disabled={!quickShareText.trim() || isPostingQuick}>
                      <Send size={16} /> {isPostingQuick ? 'Sharing…' : 'Share to community feed'}
                    </button>
                  </form>
                )}
                {quickShareFeedback && <p role="status" className="text-sm">{quickShareFeedback}</p>}
              </div>
              </HeaderDialog>
            )}
          </div>
          <ReadingToday open={onOpenChapter}/>
        </section>
        <section className="home-updates">
          <div className="home-heading">
            <h2>Coming up</h2>
            <button onClick={() => onNavigate('events')}>All events <ArrowRight size={15}/></button>
          </div>
          <button className="community-row home-event" onClick={() => onNavigate('events')}>
            {nextEvent ? <>
              <img alt="" src={nextEvent.coverImage || '/images/bjc-sanctuary-worship-bg.jpg'}
                onError={event => { if (!event.currentTarget.src.endsWith('/bjc-sanctuary-worship-bg.jpg')) event.currentTarget.src = '/images/bjc-sanctuary-worship-bg.jpg'; }} />
              <span className="flex-1 min-w-0">
                <span className="community-kicker">{eventLabel}{nextEvent.startTime && ' · ' + nextEvent.startTime}</span>
                <strong>{nextEvent.title}</strong><small>{daysUntil>0 && (daysUntil===1?"Tomorrow · ":"In "+daysUntil+" days · ")}{nextEvent.location}</small>
              </span>
            </> : <span className="flex-1"><strong>No upcoming events yet</strong><small>View the church calendar</small></span>}
            <ChevronRight size={17}/>
          </button>
          {(live || featured) && <a className="community-row py-3" target="_blank" rel="noreferrer"
            href={live ? site.stream : featured.url}>
            <span className="home-symbol"><Play size={17}/></span>
            <span className="flex-1 min-w-0"><small>{live?'Live now':'Watch replay'}</small>
              <strong className="line-clamp-2 break-words">{live?'Beholding Jesus Church':featured.title}</strong>
            </span>
            <ChevronRight size={17}/>
          </a>}
          <div className="home-heading">
            <h2>From the community</h2>
            <button aria-label="View community feed" onClick={() => onNavigate('feed')}><ArrowRight size={18}/></button>
          </div>
          <button onClick={() => {
            onNavigate('feed');
            if (preview) window.dispatchEvent(new CustomEvent('bjc_focus_post', {detail: {postId: preview.id}}));
          }} className="w-full text-left">
            <span className="community-row">
              <span className="home-symbol sage">{preview?.authorName?.charAt(0) || <MessageSquare size={20}/>}</span>
              <span><strong>{preview?.authorName || 'Community feed'}</strong>
                <small>{preview ? preview.category || 'Community update' : 'Share a prayer or encouragement'}</small>
              </span>
            </span>
            {preview && <span className="line-clamp-2 mt-2 text-sm leading-relaxed">{preview.announcementTitle || preview.content}</span>}
          </button>
        </section>
      </div>
      <div className="home-extra">
        <div>
          {/* Interactive Weekly Spiritual Rhythm Checklist */}
          <section className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#13161E] border border-stone-200/80 dark:border-white/[0.08] shadow-xs p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-2xl bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center">
                  <Flame className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">This Week&apos;s Faith Steps</h2>
                  <p className="text-[11px] text-slate-500 dark:text-stone-400">
                    {completedCount} of {RHYTHM_ITEMS.length} completed
                  </p>
                </div>
              </div>
              <span className="text-xs font-bold px-2.5 py-1 rounded-full bg-emerald-500/10 text-emerald-700 dark:text-emerald-300">
                {Math.round((completedCount / RHYTHM_ITEMS.length) * 100)}%
              </span>
            </div>

            <div className="w-full h-2 rounded-full bg-stone-100 dark:bg-white/[0.07] overflow-hidden">
              <div
                className="h-full bg-[#48816f] dark:bg-[#83bdaa] rounded-full transition-all duration-300"
                style={{ width: `${(completedCount / RHYTHM_ITEMS.length) * 100}%` }}
              />
            </div>

            <div className="space-y-2">
              {RHYTHM_ITEMS.map((item) => {
                const done = Boolean(completedRhythms[item.id]);
                return (
                  <div
                    key={item.id}
                    className={`flex items-center justify-between gap-2 p-2.5 rounded-2xl border transition ${
                      done
                        ? 'bg-emerald-500/[0.07] border-emerald-500/25'
                        : 'bg-stone-50 dark:bg-[#1B1F2A] border-stone-200/70 dark:border-white/[0.06]'
                    }`}
                  >
                    <button
                      type="button"
                      onClick={() => toggleRhythm(item.id)}
                      className="flex items-center gap-2.5 min-w-0 text-left cursor-pointer flex-1"
                    >
                      <span
                        className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition ${
                          done
                            ? 'bg-emerald-500 border-emerald-500 text-white'
                            : 'border-slate-300 dark:border-white/25'
                        }`}
                      >
                        {done && <Check className="w-3 h-3 stroke-[3]" />}
                      </span>
                      <span
                        className={`text-xs font-medium ${
                          done ? 'line-through text-slate-400 dark:text-stone-500' : 'text-slate-800 dark:text-stone-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate(item.targetTab)}
                      className="text-xs font-semibold text-[#875b20] dark:text-[#edc789] hover:underline shrink-0 cursor-pointer"
                    >
                      {item.actionLabel}
                    </button>
                  </div>
                );
              })}
            </div>
          </section>
        </div>

        {/* ============================================================== */}
        {/* 3. CHURCH LIFE EXPLORE GRID + MISSION & VISION                 */}
        {/* ============================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Quick Modules */}
          <section className="home-links lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[
              {
                id: 'feed',
                title: 'Community Feed',
                desc: `${feed.filter(p => !p.isHidden).length} posts in your feed`,
                icon: Sparkles,
                accent: 'text-amber-500 bg-amber-500/10',
              },
              {
                id: 'fellowship',
                title: 'Fellowship Chat',
                desc: `${onlineCount} active right now • Groups & Direct messages`,
                icon: MessageSquare,
                accent: 'text-blue-500 bg-blue-500/10',
              },
              {
                id: 'events',
                title: 'Gatherings & Events',
                desc: nextEvent ? `Next: ${nextEvent.title}` : 'View church calendar',
                icon: Calendar,
                accent: 'text-rose-500 bg-rose-500/10',
              },
              {
                id: 'ministries',
                title: 'Serve in Ministries',
                desc: 'Worship Team, Multi Media & Usher Hospitality',
                icon: Shield,
                accent: 'text-emerald-500 bg-emerald-500/10',
              },
            ].map((card) => {
              const Icon = card.icon;
              return (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onNavigate(card.id)}
                  className="text-left p-4 rounded-3xl bg-white dark:bg-[#13161E] border border-stone-200/80 dark:border-white/[0.08] hover:border-[#DDA74F]/60 shadow-xs transition group cursor-pointer flex items-start gap-3.5"
                >
                  <div className={`w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 ${card.accent}`}>
                    <Icon className="w-5 h-5" />
                  </div>
                  <div className="min-w-0 flex-1">
                    <div className="text-sm font-bold text-slate-900 dark:text-white group-hover:text-[#B8860B] dark:group-hover:text-[#DDA74F] transition">
                      {card.title}
                    </div>
                    <p className="text-xs text-slate-500 dark:text-stone-400 mt-0.5 line-clamp-2">
                      {card.desc}
                    </p>
                  </div>
                </button>
              );
            })}
          </section>

          {/* Interactive Mission & Vision Card */}
          <section className="lg:col-span-5 rounded-3xl bg-white dark:bg-[#13161E] border border-stone-200/80 dark:border-white/[0.08] shadow-xs p-5 space-y-3.5">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-1.5 p-1 rounded-full bg-stone-100 dark:bg-[#1B1F2A]">
                <button
                  type="button"
                  onClick={() => setIdentityTab('mission')}
                  className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                    identityTab === 'mission'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-stone-300'
                  }`}
                >
                  Mission
                </button>
                <button
                  type="button"
                  onClick={() => setIdentityTab('vision')}
                  className={`px-3.5 py-1 rounded-full text-xs font-bold transition cursor-pointer ${
                    identityTab === 'vision'
                      ? 'bg-slate-900 dark:bg-white text-white dark:text-slate-950'
                      : 'text-slate-600 dark:text-stone-300'
                  }`}
                >
                  Vision
                </button>
              </div>
              <span className="text-[10px] font-semibold uppercase tracking-widest text-[#B8860B] dark:text-[#DDA74F]">
                Our Calling
              </span>
            </div>

            <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 dark:text-stone-300">
              {identityTab === 'mission'
                ? 'We exist to glorify God by making passionate disciples of Jesus Christ who worship God, live in authentic community, and engage the world with the transformative power of the Gospel, empowered by the Holy Spirit to discover, develop, and deploy their spiritual gifts for the edification of the body and the advancement of God\u2019s Kingdom.'
                : 'Beholding Jesus Church aspires to be a Spirit-led community, bearing fruit that reflects the love, grace, and transformative power of Jesus Christ. We envision a church where every member actively exercises their God-given spiritual gifts to build up the body of Christ, reach the lost, and make an impact for the Gospel in our city and beyond.'}
            </p>

            <div className="pt-2 border-t border-stone-200/70 dark:border-white/[0.06] flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-stone-400">
              <MapPin className="w-3.5 h-3.5 text-[#DDA74F] shrink-0" />
              <span className="truncate">{CHURCH_INFO.address}</span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
