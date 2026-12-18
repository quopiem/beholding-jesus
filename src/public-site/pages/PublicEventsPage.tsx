import { usePublication, weekly } from '../../services/publication';
import React from 'react';
import { 
  Calendar, Clock, MapPin, Sparkles, ArrowRight, 
  CheckCircle2, Users, ExternalLink 
} from 'lucide-react';
import { PublicPageId } from '../types';
import { PublicPageHero } from '../components/PublicPageHero';
import { PublicUpcomingEventsSection } from '../components/PublicUpcomingEventsSection';
import { PUBLIC_CHURCH_DATA } from '../data/publicChurchData';

interface PublicEventsPageProps {
  onNavigate: (page: PublicPageId) => void;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
}

export const PublicEventsPage: React.FC<PublicEventsPageProps> = ({
  onNavigate,
  onOpenLogin,
  onOpenRegister
}) => {
  const schedules=weekly(usePublication().times);

  return (
    <div className="space-y-16 sm:space-y-24 pb-16">
      
      {/* Hero */}
      <PublicPageHero
        badge="Church Life & Gatherings"
        title="Events & Service Schedules"
        subtitle="Gathering together in unity to celebrate the Lord Jesus Christ and build up the saints."
        onNavigateHome={() => onNavigate('home')}
        scriptureText="Not neglecting to meet together, as is the habit of some, but encouraging one another, and all the more as you see the Day drawing near."
        scriptureRef="Hebrews 10:25"
      />

      {/* Weekly Schedule Grid */}
      <section className="bjc-site-container space-y-8">
        <div className="text-center space-y-2">
          <span className="text-xs font-bold uppercase tracking-widest text-gold">
            Weekly Rhythms
          </span>
          <h2 className="font-serif font-black text-2xl sm:text-3xl text-slate-900 dark:text-white">
            Regular Church Gatherings
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-lg mx-auto">
            You are warmly invited to join any of our weekly gatherings in person or connect online.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {schedules.map((item, idx) => (
            <div
              key={idx}
              className={`p-6 sm:p-8 rounded-3xl border transition-all flex flex-col justify-between space-y-4 ${
                item.highlight
                  ? 'bg-gradient-to-br from-gold/15 via-gold/5 to-transparent border-gold/40 shadow-lg'
                  : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-800 shadow-md'
              }`}
            >
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-black uppercase tracking-wider px-2.5 py-1 rounded-full bg-gold/20 text-gold-dark dark:text-gold border border-gold/30">
                    {item.badge}
                  </span>
                  <span className="text-xs font-bold text-stone-500 dark:text-stone-400">
                    {item.day}
                  </span>
                </div>
                <h3 className="font-serif font-black text-xl text-slate-900 dark:text-white">
                  {item.name}
                </h3>
                <div className="flex items-center gap-1.5 text-xs font-bold text-gold">
                  <Clock className="w-4 h-4 shrink-0" />
                  <span>{item.time}</span>
                </div>
                <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-sans">
                  {item.description}
                </p>
              </div>

              <div className="pt-4 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between text-xs">
                <span className="text-stone-500 dark:text-stone-400">Main Sanctuary (Bacoor)</span>
                <button
                  onClick={() => onNavigate('first-time')}
                  className="font-bold text-gold hover:underline flex items-center gap-1 cursor-pointer"
                >
                  <span>Visitor Details</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      </section>

      {/* Admin-Controlled Upcoming Events */}
      <PublicUpcomingEventsSection
        variant="events"
        onNavigate={onNavigate}
        onOpenRegister={onOpenRegister}
      />

      {/* Sanctuary Directions Callout */}
      <section className="bjc-site-container">
        <div className="p-8 sm:p-10 rounded-3xl bg-stone-900 text-white text-center sm:text-left flex flex-col sm:flex-row items-center justify-between gap-6 border border-gold/30 shadow-xl">
          <div className="space-y-2 max-w-xl">
            <h3 className="font-serif font-bold text-xl sm:text-2xl">
              Planning to Attend an Event in Person?
            </h3>
            <p className="text-xs sm:text-sm text-stone-300 leading-relaxed">
              Our sanctuary is equipped with air conditioning, comfortable seating, and parking inside Camella Springville Molino 3, Bacoor City.
            </p>
          </div>
          <button
            onClick={() => onNavigate('contact')}
            className="px-6 py-3 rounded-2xl bg-gold hover:bg-amber-400 text-slate-950 font-bold text-xs transition cursor-pointer shadow-md shrink-0 hover:scale-[1.02]"
          >
            <span>View Maps & Commute Guide</span>
          </button>
        </div>
      </section>

    </div>
  );
};
