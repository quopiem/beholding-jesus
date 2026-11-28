import React, { useState, useEffect, useMemo } from 'react';
import {
  Calendar,
  Clock,
  MapPin,
  ArrowRight,
  ChevronRight,
  Sparkles,
  Users,
  X,
  UserCheck
} from 'lucide-react';
import { ChurchEvent } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { formatEventDateParts, sortChurchEvents, isEventPast } from '../../utils/eventFormat';
import { PublicPageId } from '../types';

interface PublicUpcomingEventsSectionProps {
  variant?: 'home' | 'events';
  onNavigate: (page: PublicPageId) => void;
  onOpenRegister: () => void;
}

export const PublicUpcomingEventsSection: React.FC<PublicUpcomingEventsSectionProps> = ({
  variant = 'home',
  onNavigate,
  onOpenRegister
}) => {
  const [events, setEvents] = useState<ChurchEvent[]>(() => sortChurchEvents(ChurchDataStore.getEvents()));
  const [selectedEvent, setSelectedEvent] = useState<ChurchEvent | null>(null);

  useEffect(() => {
    let mounted = true;
    ChurchDataStore.fetchEventsFromCloud(true).then((cloudEvents) => {
      if (mounted) setEvents(sortChurchEvents(cloudEvents));
    });

    const unsub = ChurchDataStore.subscribeToEvents((fresh) => {
      if (mounted) setEvents(sortChurchEvents(fresh));
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  // Prefer non-past events first, falling back cleanly if only past/recurring events exist
  const visibleEvents = useMemo(() => {
    const active = events.filter(ev => !isEventPast(ev.date));
    const list = active.length > 0 ? active : events;
    return variant === 'home' ? list.slice(0, 6) : list;
  }, [events, variant]);

  const gridClass =
    visibleEvents.length === 1
      ? 'grid grid-cols-1 max-w-xl mx-auto gap-5'
      : visibleEvents.length === 2
      ? 'grid grid-cols-1 md:grid-cols-2 max-w-4xl mx-auto gap-6'
      : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6';

  return (
    <section
      id={variant === 'home' ? 'upcoming-events-section' : 'special-upcoming-events'}
      className={variant === 'home' ? 'max-w-6xl mx-auto px-4 sm:px-6' : 'max-w-5xl mx-auto px-4 sm:px-6 space-y-8'}
    >
      <div
        className={
          variant === 'home'
            ? 'p-5 sm:p-10 rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-xl space-y-7 sm:space-y-8'
            : 'space-y-8'
        }
      >
        {/* Section Header */}
        <div
          className={
            variant === 'home'
              ? 'flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 pb-5 sm:pb-6 border-b border-stone-100 dark:border-slate-800'
              : 'text-center space-y-2'
          }
        >
          <div className={variant === 'home' ? 'space-y-1' : 'space-y-2'}>
            <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-[#DDA74F]">
              <Sparkles className="w-3.5 h-3.5" />
              <span>{variant === 'home' ? 'Mark Your Calendar' : 'Admin-Updated Calendar'}</span>
            </div>
            <h2 className="font-serif font-black text-xl sm:text-3xl text-slate-900 dark:text-white">
              {variant === 'home' ? 'Upcoming Church Events' : 'Upcoming Events & Gatherings'}
            </h2>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-xl">
              {variant === 'home'
                ? 'Special services, youth encounters, fellowship feasts, and ministry gatherings coming up at Beholding Jesus Church.'
                : 'Stay up to date with special services, outreaches, and fellowship milestones announced by our pastoral team.'}
            </p>
          </div>

          {variant === 'home' && (
            <button
              onClick={() => onNavigate('events')}
              className="text-xs font-bold text-[#DDA74F] hover:underline flex items-center gap-1 cursor-pointer shrink-0"
            >
              <span>Explore Events Page</span>
              <ChevronRight className="w-4 h-4" />
            </button>
          )}
        </div>

        {/* Empty State vs Cards */}
        {visibleEvents.length === 0 ? (
          <div className="p-8 sm:p-10 rounded-2xl bg-stone-50 dark:bg-slate-800/50 border border-stone-200/80 dark:border-slate-700/70 text-center space-y-3">
            <div className="w-12 h-12 rounded-2xl bg-[#DDA74F]/15 border border-[#DDA74F]/30 text-[#DDA74F] flex items-center justify-center mx-auto">
              <Calendar className="w-6 h-6" />
            </div>
            <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white">
              New Upcoming Events Coming Soon
            </h3>
            <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-md mx-auto leading-relaxed">
              Our weekly Sunday Worship Service (9:00 AM) and Jesus Gen Youth Service (1:00 PM) continue every week. Check back here for upcoming special gatherings!
            </p>
            <div className="pt-1 flex flex-wrap items-center justify-center gap-2.5">
              <button
                onClick={() => onNavigate('first-time')}
                className="px-4 py-2 rounded-xl bg-[#DDA74F] hover:bg-amber-400 text-slate-950 font-bold text-xs transition cursor-pointer"
              >
                Plan Your Visit
              </button>
              <button
                onClick={() => onNavigate('contact')}
                className="px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-stone-200 font-semibold text-xs transition cursor-pointer"
              >
                Contact Church Office
              </button>
            </div>
          </div>
        ) : (
          <div className={gridClass}>
            {visibleEvents.map((ev) => {
              const dp = formatEventDateParts(ev.date);
              const cover = ev.coverImage || ev.image;
              return (
                <article
                  key={ev.id}
                  onClick={() => setSelectedEvent(ev)}
                  className="group rounded-2xl sm:rounded-3xl bg-stone-50/70 dark:bg-slate-800/60 border border-stone-200/90 dark:border-slate-700/80 hover:border-[#DDA74F]/60 shadow-sm hover:shadow-xl transition-all overflow-hidden flex flex-col justify-between cursor-pointer"
                >
                  <div>
                    {/* Poster Cover */}
                    <div className="relative aspect-[16/10] bg-gradient-to-br from-[#1B1510] via-[#261D14] to-[#12100E] overflow-hidden">
                      {cover ? (
                        <img
                          src={cover}
                          alt={ev.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center text-[#DDA74F]/45 gap-1">
                          <Sparkles className="w-7 h-7" />
                          <span className="font-serif text-[11px] uppercase tracking-widest font-bold text-[#DDA74F]/70">
                            Beholding Jesus Church
                          </span>
                        </div>
                      )}
                      <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent pointer-events-none" />

                      {/* Category Pill + Calendar Badge */}
                      <div className="absolute top-3 left-3 right-3 flex items-start justify-between gap-2">
                        <span className="px-2.5 py-1 rounded-full bg-black/70 backdrop-blur-md border border-white/15 text-[#F4C978] text-[10px] font-bold uppercase tracking-wider truncate max-w-[68%]">
                          {ev.category || 'Special Event'}
                        </span>

                        <div className="px-2.5 py-1 rounded-xl bg-white/95 text-slate-950 text-center shadow-md shrink-0 leading-tight min-w-[46px]">
                          <div className="text-[9px] font-black uppercase tracking-wider text-[#9E7634]">
                            {dp.monthShort}
                          </div>
                          <div className="text-sm font-serif font-black">{dp.dayLabel}</div>
                        </div>
                      </div>
                    </div>

                    {/* Event Copy */}
                    <div className="p-5 space-y-3">
                      <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug group-hover:text-[#9E7634] dark:group-hover:text-[#F4C978] transition-colors">
                        {ev.title}
                      </h3>

                      <div className="space-y-1.5 text-xs text-stone-600 dark:text-stone-300">
                        <div className="flex items-center gap-2 font-semibold text-[#9E7634] dark:text-[#DDA74F]">
                          <Calendar className="w-3.5 h-3.5 shrink-0" />
                          <span className="truncate">{dp.fullLabel}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <Clock className="w-3.5 h-3.5 text-[#DDA74F] shrink-0" />
                          <span className="truncate">
                            {ev.startTime || '9:00 AM'}
                            {ev.endTime ? ` – ${ev.endTime}` : ''}
                          </span>
                        </div>
                        <div className="flex items-start gap-2">
                          <MapPin className="w-3.5 h-3.5 text-[#DDA74F] shrink-0 mt-0.5" />
                          <span className="line-clamp-1">{ev.location}</span>
                        </div>
                      </div>

                      <p className="text-xs sm:text-[13px] text-stone-600 dark:text-stone-300 leading-relaxed font-sans line-clamp-3">
                        {ev.description}
                      </p>
                    </div>
                  </div>

                  {/* Card Action Bar */}
                  <div className="px-5 py-3.5 border-t border-stone-200/70 dark:border-slate-700/70 flex items-center justify-between gap-2 text-xs">
                    <span className="text-[11px] font-medium text-stone-500 dark:text-stone-400 truncate">
                      {ev.organizerName || 'Beholding Jesus Church'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-[#9E7634] dark:text-[#DDA74F] group-hover:translate-x-0.5 transition-transform shrink-0">
                      <span>View Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>

      {/* EVENT DETAILS MODAL */}
      {selectedEvent && (() => {
        const dp = formatEventDateParts(selectedEvent.date);
        const cover = selectedEvent.coverImage || selectedEvent.image;
        return (
          <div
            className="fixed inset-0 z-[60] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
            onClick={(e) => {
              if (e.target === e.currentTarget) setSelectedEvent(null);
            }}
          >
            <div className="w-full sm:max-w-xl max-h-[90dvh] bg-white dark:bg-slate-900 rounded-t-3xl sm:rounded-3xl border border-stone-200 dark:border-slate-800 shadow-2xl flex flex-col overflow-hidden">
              {/* Top Visual Banner */}
              <div className="relative aspect-[16/9] max-h-56 w-full bg-gradient-to-br from-[#1B1510] via-[#261D14] to-[#12100E] shrink-0">
                {cover ? (
                  <img src={cover} alt={selectedEvent.title} className="w-full h-full object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-[#DDA74F]/40">
                    <Calendar className="w-12 h-12" />
                  </div>
                )}
                <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-black/30 pointer-events-none" />

                <button
                  onClick={() => setSelectedEvent(null)}
                  className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/65 hover:bg-black text-white flex items-center justify-center backdrop-blur-md border border-white/15 cursor-pointer transition"
                  aria-label="Close event details"
                >
                  <X className="w-4 h-4" />
                </button>

                <div className="absolute bottom-3.5 left-4 right-4 flex items-end justify-between gap-3">
                  <div className="space-y-1 min-w-0">
                    <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#DDA74F] text-slate-950 text-[10px] font-black uppercase tracking-wider">
                      {selectedEvent.category || 'Upcoming Event'}
                    </span>
                    <h3 className="font-serif font-black text-lg sm:text-2xl text-white leading-tight">
                      {selectedEvent.title}
                    </h3>
                  </div>
                </div>
              </div>

              {/* Scrollable Details */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-4 rounded-2xl bg-stone-50 dark:bg-slate-800/60 border border-stone-200/80 dark:border-slate-700/70 text-xs">
                  <div className="flex items-start gap-2.5">
                    <Calendar className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Date</div>
                      <div className="font-bold text-slate-900 dark:text-white">{dp.fullLabel}</div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <Clock className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Time</div>
                      <div className="font-bold text-slate-900 dark:text-white">
                        {selectedEvent.startTime || '9:00 AM'}
                        {selectedEvent.endTime ? ` – ${selectedEvent.endTime}` : ''}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5 sm:col-span-2">
                    <MapPin className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Location</div>
                      <div className="font-semibold text-slate-800 dark:text-stone-200 leading-relaxed">
                        {selectedEvent.location}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-start gap-2.5">
                    <UserCheck className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                    <div>
                      <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Organizer</div>
                      <div className="font-semibold text-slate-800 dark:text-stone-200">
                        {selectedEvent.organizerName || 'Beholding Jesus Church'}
                      </div>
                    </div>
                  </div>
                  {selectedEvent.capacity ? (
                    <div className="flex items-start gap-2.5">
                      <Users className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                      <div>
                        <div className="text-[10px] font-bold uppercase tracking-wider text-stone-400">Capacity</div>
                        <div className="font-semibold text-slate-800 dark:text-stone-200">
                          Up to {selectedEvent.capacity} guests
                        </div>
                      </div>
                    </div>
                  ) : null}
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDA74F]">
                    About This Event
                  </div>
                  <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200 leading-relaxed whitespace-pre-line font-sans">
                    {selectedEvent.description}
                  </p>
                </div>
              </div>

              {/* Sticky Footer Buttons */}
              <div className="shrink-0 p-4 sm:px-6 bg-stone-50 dark:bg-slate-800/50 border-t border-stone-200/80 dark:border-slate-800 flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2.5">
                <button
                  onClick={() => {
                    setSelectedEvent(null);
                    onNavigate('contact');
                  }}
                  className="px-4 py-2.5 rounded-xl border border-stone-300 dark:border-slate-700 text-slate-700 dark:text-stone-200 font-semibold text-xs hover:bg-white dark:hover:bg-slate-800 transition cursor-pointer text-center"
                >
                  Directions & Questions
                </button>
                {selectedEvent.requiresRegistration !== false && (
                  <button
                    onClick={() => {
                      setSelectedEvent(null);
                      onOpenRegister();
                    }}
                    className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#DDA74F] via-[#F4C978] to-[#DDA74F] text-slate-950 font-black text-xs shadow-md hover:brightness-105 transition flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    <span>Join Us & RSVP</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
            </div>
          </div>
        );
      })()}
    </section>
  );
};
