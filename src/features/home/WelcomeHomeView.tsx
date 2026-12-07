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
  Radio,
  Send,
  Shield,
  Sparkles,
  Sun,
} from 'lucide-react';
import { ChurchEvent, UserProfile } from '../../types';
import { CHURCH_INFO } from '../../services/churchInfo';
import { ChurchDataStore } from '../../services/churchDataStore';
import { ChurchFeedStore } from '../../services/churchFeedStore';
import { PresenceService } from '../../services/presenceService';
import { MemberModerationService } from '../../services/memberModerationService';

interface WelcomeHomeViewProps {
  currentUser: UserProfile;
  onNavigate: (tab: string) => void;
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
  {
    reference: '2 Corinthians 3:18',
    text: 'And we all, with unveiled face, beholding the glory of the Lord, are being transformed into the same image from one degree of glory to another.',
    theme: 'Church Theme Verse',
  },
  {
    reference: 'Lamentations 3:22–23',
    text: 'The steadfast love of the Lord never ceases; His mercies never come to an end; they are new every morning; great is Your faithfulness.',
    theme: 'Morning Mercy',
  },
  {
    reference: 'John 15:5',
    text: 'I am the vine; you are the branches. Whoever abides in Me and I in him, he it is that bears much fruit.',
    theme: 'Abiding in Christ',
  },
  {
    reference: 'Hebrews 10:24–25',
    text: 'Let us consider how to stir up one another to love and good works, not neglecting to meet together, but encouraging one another.',
    theme: 'Authentic Fellowship',
  },
];

const RHYTHM_ITEMS = [
  { id: 'scripture', label: 'Read a chapter in Scripture today', targetTab: 'bible', actionLabel: 'Open Bible' },
  { id: 'pray', label: 'Pray for a brother or sister in the Feed', targetTab: 'feed', actionLabel: 'Open Feed' },
  { id: 'encourage', label: 'Say hello to someone in Fellowship Chat', targetTab: 'fellowship', actionLabel: 'Open Chat' },
  { id: 'worship', label: 'Prepare your heart for Sunday Worship', targetTab: 'events', actionLabel: 'Schedules' },
];

export const WelcomeHomeView: React.FC<WelcomeHomeViewProps> = ({ currentUser, onNavigate }) => {
  const firstName = currentUser.name.trim().split(/\s+/)[0] || 'Believer';

  const [onlineCount, setOnlineCount] = useState<number>(() => PresenceService.getOnlineCount(true));
  const [events, setEvents] = useState<ChurchEvent[]>(() => ChurchDataStore.getEvents());
  const [feedCount, setFeedCount] = useState<number>(() => ChurchFeedStore.getFeedPosts(currentUser).length);

  // Heart Check-In Interactive State
  const [selectedCheckInId, setSelectedCheckInId] = useState<string>('grateful');
  const [quickShareText, setQuickShareText] = useState('');
  const [isPostingQuick, setIsPostingQuick] = useState(false);
  const [quickShareFeedback, setQuickShareFeedback] = useState<string | null>(null);

  // Daily Verse Carousel Interactive State
  const [verseIdx, setVerseIdx] = useState(0);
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
      if (mounted) setFeedCount(ChurchFeedStore.getFeedPosts(currentUser).length);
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
    if (hr < 12) return 'Good Morning';
    if (hr < 18) return 'Good Afternoon';
    return 'Good Evening';
  }, []);

  const selectedCheckIn = HEART_CHECKINS.find((c) => c.id === selectedCheckInId) || HEART_CHECKINS[0];
  const currentVerse = DAILY_VERSES[verseIdx];
  const nextEvent = events[0];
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

  const handleCopyVerse = () => {
    const formatted = `"${currentVerse.text}" — ${currentVerse.reference}`;
    navigator.clipboard?.writeText(formatted).catch(() => {});
    setCopiedVerse(true);
    setTimeout(() => setCopiedVerse(false), 1800);
  };

  const handleQuickShare = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = quickShareText.trim();
    if (!trimmed || postRestriction || isPostingQuick) return;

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
      setFeedCount(ChurchFeedStore.getFeedPosts(currentUser).length);
      setTimeout(() => setQuickShareFeedback(null), 4000);
    } finally {
      setIsPostingQuick(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAFAFA] dark:bg-[#0B0D12] text-slate-900 dark:text-stone-100 pb-28 sm:pb-12 transition-colors">
      <div className="bjc-app-container py-4 sm:py-6 space-y-5">
        {/* ============================================================== */}
        {/* 1. PERSONALIZED WELCOME HERO + INTERACTIVE HEART CHECK-IN      */}
        {/* ============================================================== */}
        <section className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#141E33] to-[#0A0E18] text-white border border-[#C5A46D]/30 shadow-xl p-5 sm:p-7">
          <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-[#DDA74F]/15 blur-3xl pointer-events-none" />
          <div className="absolute -left-10 bottom-0 w-64 h-64 rounded-full bg-blue-500/10 blur-3xl pointer-events-none" />

          <div className="relative z-10 space-y-5">
            {/* Greeting Row */}
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-white/10 border border-white/15 text-[11px] font-semibold text-[#F4C978]">
                  <Sun className="w-3.5 h-3.5" />
                  <span>{CHURCH_INFO.name}</span>
                  <span className="text-white/40">•</span>
                  <span className="inline-flex items-center gap-1 text-emerald-300">
                    <Radio className="w-3 h-3" />
                    {onlineCount} active now
                  </span>
                </div>
                <h1 className="font-serif font-black text-2xl sm:text-3xl tracking-tight text-white">
                  {greeting}, {firstName}!
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 max-w-2xl">
                  {CHURCH_INFO.tagline}. How are you coming before the Lord today?
                </p>
              </div>

              <button
                type="button"
                onClick={() => onNavigate('feed')}
                className="self-start sm:self-auto px-4 py-2.5 rounded-full bg-gradient-to-r from-[#DDA74F] to-[#F4C978] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 transition active:scale-95 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Go to Community Feed</span>
              </button>
            </div>

            {/* Interactive Heart Posture Selector */}
            <div className="space-y-3">
              <div className="flex items-center gap-2 overflow-x-auto no-scrollbar pb-0.5">
                {HEART_CHECKINS.map((item) => {
                  const isSelected = item.id === selectedCheckIn.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => setSelectedCheckInId(item.id)}
                      className={`px-3.5 py-2 rounded-full text-xs font-semibold flex items-center gap-1.5 shrink-0 transition cursor-pointer active:scale-95 ${
                        isSelected
                          ? 'bg-white text-slate-950 shadow-md'
                          : 'bg-white/10 hover:bg-white/15 text-slate-200 border border-white/10'
                      }`}
                    >
                      <span>{item.emoji}</span>
                      <span>{item.label}</span>
                    </button>
                  );
                })}
              </div>

              {/* Dynamic Promise + Quick Feed Post Trigger */}
              <div className="rounded-2xl bg-white/[0.07] border border-white/12 p-4 space-y-3 backdrop-blur-md">
                <div className="flex items-start justify-between gap-3">
                  <div className="space-y-1">
                    <span className="text-[10px] font-bold uppercase tracking-widest text-[#F4C978]">
                      Promise for You • {selectedCheckIn.verseRef}
                    </span>
                    <p className="text-sm sm:text-base font-medium text-white leading-relaxed">
                      &ldquo;{selectedCheckIn.promise}&rdquo;
                    </p>
                  </div>
                </div>

                {!postRestriction && (
                  <form onSubmit={handleQuickShare} className="flex flex-col sm:flex-row gap-2 pt-1">
                    <input
                      type="text"
                      value={quickShareText}
                      onChange={(e) => setQuickShareText(e.target.value)}
                      placeholder={selectedCheckIn.promptPlaceholder}
                      className="flex-1 bg-black/30 border border-white/15 rounded-full px-4 py-2 text-xs sm:text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#DDA74F]"
                    />
                    <button
                      type="submit"
                      disabled={!quickShareText.trim() || isPostingQuick}
                      className="px-4 py-2 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white text-xs font-bold flex items-center justify-center gap-1.5 transition cursor-pointer shrink-0"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{isPostingQuick ? 'Sharing...' : `Share ${selectedCheckIn.postCategory}`}</span>
                    </button>
                  </form>
                )}

                {quickShareFeedback && (
                  <div className="flex items-center justify-between gap-2 px-3 py-2 rounded-xl bg-emerald-500/20 border border-emerald-400/30 text-xs text-emerald-200">
                    <span className="flex items-center gap-1.5 font-medium">
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                      {quickShareFeedback}
                    </span>
                    <button
                      type="button"
                      onClick={() => onNavigate('feed')}
                      className="font-bold underline cursor-pointer shrink-0"
                    >
                      View in Feed &rarr;
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* ============================================================== */}
        {/* 2. INTERACTIVE SCRIPTURE + WEEKLY SPIRITUAL RHYTHM             */}
        {/* ============================================================== */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          {/* Interactive Daily Scripture Card */}
          <section className="lg:col-span-7 rounded-3xl bg-white dark:bg-[#13161E] border border-stone-200/80 dark:border-white/[0.08] shadow-xs p-5 sm:p-6 flex flex-col justify-between space-y-4">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-2xl bg-[#DDA74F]/15 text-[#B8860B] dark:text-[#DDA74F] flex items-center justify-center">
                  <BookOpen className="w-4 h-4" />
                </span>
                <div>
                  <h2 className="text-sm font-bold text-slate-900 dark:text-white">Daily Bread &amp; Reflection</h2>
                  <p className="text-[11px] text-slate-500 dark:text-stone-400">{currentVerse.theme}</p>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setVerseIdx((i) => (i - 1 + DAILY_VERSES.length) % DAILY_VERSES.length)}
                  className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-white/10 text-slate-500 dark:text-stone-300 transition cursor-pointer"
                  aria-label="Previous scripture"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <span className="text-[11px] font-mono text-slate-400 px-1">
                  {verseIdx + 1}/{DAILY_VERSES.length}
                </span>
                <button
                  type="button"
                  onClick={() => setVerseIdx((i) => (i + 1) % DAILY_VERSES.length)}
                  className="p-1.5 rounded-full hover:bg-stone-100 dark:hover:bg-white/10 text-slate-500 dark:text-stone-300 transition cursor-pointer"
                  aria-label="Next scripture"
                >
                  <ChevronRight className="w-4 h-4" />
                </button>
              </div>
            </div>

            <blockquote className="p-4 rounded-2xl bg-stone-50 dark:bg-[#1B1F2A] border border-stone-200/70 dark:border-white/[0.06] space-y-2">
              <p className="font-serif text-base sm:text-lg leading-relaxed text-slate-800 dark:text-stone-100">
                &ldquo;{currentVerse.text}&rdquo;
              </p>
              <footer className="text-xs font-bold text-[#99793D] dark:text-[#DDA74F]">
                — {currentVerse.reference}
              </footer>
            </blockquote>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => toggleAmenVerse(verseIdx)}
                  className={`px-3.5 py-1.5 rounded-full text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer active:scale-95 ${
                    amenedVerses[verseIdx]
                      ? 'bg-rose-500 text-white shadow-sm'
                      : 'bg-stone-100 dark:bg-white/[0.07] text-slate-700 dark:text-stone-200 hover:bg-stone-200 dark:hover:bg-white/[0.12]'
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${amenedVerses[verseIdx] ? 'fill-current' : ''}`} />
                  <span>{amenedVerses[verseIdx] ? 'Amen!' : 'Amen'}</span>
                </button>

                <button
                  type="button"
                  onClick={handleCopyVerse}
                  className="px-3.5 py-1.5 rounded-full bg-stone-100 dark:bg-white/[0.07] hover:bg-stone-200 dark:hover:bg-white/[0.12] text-xs font-semibold text-slate-700 dark:text-stone-200 flex items-center gap-1.5 transition cursor-pointer"
                >
                  {copiedVerse ? <Check className="w-3.5 h-3.5 text-emerald-500" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedVerse ? 'Copied' : 'Copy'}</span>
                </button>
              </div>

              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => onNavigate('bible')}
                  className="px-3.5 py-1.5 rounded-full border border-stone-200 dark:border-white/12 text-xs font-semibold text-slate-700 dark:text-stone-200 hover:border-[#DDA74F] transition cursor-pointer"
                >
                  Read Bible
                </button>
                <button
                  type="button"
                  onClick={() => onNavigate('bjc-ai')}
                  className="px-3.5 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-slate-950 text-xs font-bold flex items-center gap-1.5 hover:opacity-90 transition cursor-pointer"
                >
                  <Compass className="w-3.5 h-3.5" />
                  <span>Ask BJC AI</span>
                </button>
              </div>
            </div>
          </section>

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
                className="h-full bg-gradient-to-r from-[#DDA74F] to-emerald-500 rounded-full transition-all duration-300"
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
                        className={`text-xs font-medium truncate ${
                          done ? 'line-through text-slate-400 dark:text-stone-500' : 'text-slate-800 dark:text-stone-200'
                        }`}
                      >
                        {item.label}
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => onNavigate(item.targetTab)}
                      className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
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
          <section className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            {[
              {
                id: 'feed',
                title: 'Community Feed',
                desc: `${feedCount} shared testimonies, prayers & updates`,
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
                desc: nextEvent ? `Next: ${nextEvent.title}` : 'Sunday Worship @ 9:00 AM',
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
