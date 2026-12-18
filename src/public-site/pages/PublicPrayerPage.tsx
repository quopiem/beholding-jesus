import { usePublication, weekly } from '../../services/publication';
import React from 'react';
import { Heart, Clock, MapPin, CheckCircle2, Sparkles, ShieldCheck, Quote, ArrowRight, UserPlus } from 'lucide-react';
import { ChurchMessage } from '../components/ChurchMessage';
import { PublicPageId } from '../types';
import { PublicPageHero } from '../components/PublicPageHero';
import { PUBLIC_CHURCH_DATA } from '../data/publicChurchData';

interface PublicPrayerPageProps {
  onNavigate: (page: PublicPageId) => void;
  onOpenRegister: () => void;
  onOpenLogin: () => void;
}

export const PublicPrayerPage: React.FC<PublicPrayerPageProps> = ({
  onNavigate,
  onOpenRegister,
  onOpenLogin
}) => {
  const prayer = weekly(usePublication().times)[3];
  const { prayerMinistry } = PUBLIC_CHURCH_DATA;

  return (
    <div className="space-y-16 sm:space-y-24 pb-16">
      
      {/* Hero */}
      <PublicPageHero
        badge={prayerMinistry.heroTag}
        title="Prayer & Intercession"
        subtitle="Standing in the gap for families, the afflicted, our church, and our nation."
        onNavigateHome={() => onNavigate('home')}
        scriptureText="The effective, fervent prayer of a righteous man avails much."
        scriptureRef="James 5:16"
      />

      {/* Intro Box */}
      <section className="bjc-site-container">
        <div className="p-8 sm:p-12 rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-xl space-y-6 text-center sm:text-left">
          <div className="inline-flex items-center gap-1.5 text-xs font-bold text-rose-500 uppercase tracking-wider">
            <Heart className="w-4 h-4 text-rose-500 shrink-0" />
            <span>The Power of Kneeling</span>
          </div>

          <h2 className="font-serif font-black text-2xl sm:text-4xl text-slate-900 dark:text-white leading-tight">
            {prayerMinistry.title}
          </h2>

          <p className="text-sm sm:text-base text-stone-600 dark:text-stone-300 font-sans leading-relaxed">
            {prayerMinistry.intro} We believe in a living God who hears the cries of His children. Whether you are facing physical illness, emotional despair, family hardship, or seeking God&apos;s direction, you do not have to carry the burden alone.
          </p>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-4 border-t border-stone-100 dark:border-slate-800">
            {prayerMinistry.scriptures.map((sc, i) => (
              <div key={i} className="p-4 rounded-2xl bg-stone-50 dark:bg-slate-850 border border-stone-200/70 dark:border-slate-800 space-y-1.5 text-left">
                <span className="text-[11px] font-bold text-gold uppercase tracking-wider">
                  {sc.ref}
                </span>
                <p className="font-serif italic text-xs text-stone-700 dark:text-stone-300 leading-relaxed">
                  &ldquo;{sc.text}&rdquo;
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* 3 Key Prayer Gatherings */}
      <section className="bjc-site-container space-y-8">
        <div className="text-center space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-gold">
            Join the Altar
          </span>
          <h2 className="font-serif font-black text-2xl sm:text-3xl text-slate-900 dark:text-white">
            Our Prayer Gatherings
          </h2>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {prayerMinistry.gatherings.map((g, gIdx) => (
            <div
              key={gIdx}
              className="p-6 rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-md space-y-4 flex flex-col justify-between hover:border-gold/40 transition"
            >
              <div className="space-y-3">
                <div className="w-10 h-10 rounded-2xl bg-rose-500/15 text-rose-500 flex items-center justify-center font-bold">
                  <Heart className="w-5 h-5" />
                </div>
                <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white">
                  {g.title}
                </h3>
                <div className="space-y-1 text-xs text-stone-500 dark:text-stone-400 font-medium">
                  <div className="flex items-center gap-1.5 text-gold font-bold">
                    <Clock className="w-3.5 h-3.5 shrink-0" />
                    <span>{gIdx===0 ? prayer.day+'s · '+prayer.time : g.time}</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 shrink-0" />
                    <span>{g.location}</span>
                  </div>
                </div>
                <p className="text-xs text-stone-600 dark:text-stone-300 leading-relaxed font-sans pt-1">
                  {g.desc}
                </p>
              </div>

              <div className="pt-3 border-t border-stone-100 dark:border-slate-800 text-[11px] font-bold text-rose-500">
                All Are Welcome to Pray
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="site-wrap">
        <ChurchMessage prayer/>
      </section>
    </div>
  );
};
