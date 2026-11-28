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

const LEGACY_SAMPLE_IDS = new Set(['event-worship-sunday', 'event-youth-jesus-gen']);

function filterRealDatabaseEvents(list: ChurchEvent[]): ChurchEvent[] {
  return sortChurchEvents(
    list.filter(ev => ev && ev.id && !LEGACY_SAMPLE_IDS.has(ev.id))
  );
}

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
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [selectedEvent, setSelectedEvent] = useState<ChurchEvent | null>(null);

  useEffect(() => {
    let mounted = true;
    ChurchDataStore.fetchEventsFromCloud(true)
      .then((cloudEvents) => {
        if (mounted) {
          setEvents(filterRealDatabaseEvents(cloudEvents));
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (mounted) {
          setEvents([]);
          setIsLoading(false);
        }
      });

    const unsub = ChurchDataStore.subscribeToEvents((fresh) => {
      if (mounted) {
        setEvents(filterRealDatabaseEvents(fresh));
      }
    });

    return () => {
      mounted = false;
      unsub();
    };
  }, []);

  const visibleEvents = useMemo(() => {
    const active = events.filter(ev => !isEventPast(ev.date));
    const list = active.length > 0 ? active : events;
    return variant === 'home' ? list.slice(0, 8) : list;
  }, [events, variant]);

  const gridClass =
    visibleEvents.length === 2
      ? 'grid grid-cols-1 md:grid-cols-2 gap-6 items-stretch'
      : 'grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6 items-stretch';

  return (
    <section
      id={variant === 'home' ? 'upcoming-events-section' : 'special-upcoming-events'}
      className="bjc-site-container space-y-6 sm:space-y-8"
    >
      {/* Section Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-4 border-b border-stone-200 dark:border-slate-800">
        <div className="space-y-1.5">
          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.18em] text-[#DDA74F]">
            <Sparkles className="w-3.5 h-3.5" />
            <span>{variant === 'home' ? 'Mark Your Calendar' : 'Official Church Calendar'}</span>
          </div>
          <h2 className="font-serif font-black text-2xl sm:text-3xl lg:text-4xl text-slate-900 dark:text-white tracking-tight">
            {variant === 'home' ? 'Upcoming Church Events' : 'Upcoming Events & Gatherings'}
          </h2>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-2xl">
            {variant === 'home'
              ? 'Special services, youth encounters, fellowship feasts, and ministry gatherings coming up at Beholding Jesus Church.'
              : 'Stay up to date with special services, outreaches, and fellowship milestones published by our church administration.'}
          </p>
        </div>

        {variant === 'home' && (
          <button
            onClick={() => onNavigate('events')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full border border-[#DDA74F]/40 bg-[#DDA74F]/10 hover:bg-[#DDA74F] text-[#9E7634] dark:text-[#F4C978] hover:text-slate-950 text-xs font-bold transition cursor-pointer shrink-0 self-start sm:self-auto"
          >
            <span>Explore All Events</span>
            <ChevronRight className="w-4 h-4" />
          </button>
        )}
      </div>

      {/* Loading Skeleton */}
      {isLoading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-6">
          {[0, 1, 2, 3].map((i) => (
            <div
              key={i}
              className="rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 overflow-hidden animate-pulse"
            >
              <div className="aspect-[16/9] bg-stone-200 dark:bg-slate-800" />
              <div className="p-5 space-y-3">
                <div className="h-4 w-24 rounded bg-stone-200 dark:bg-slate-800" />
                <div className="h-5 w-3/4 rounded bg-stone-200 dark:bg-slate-800" />
                <div className="h-3.5 w-1/2 rounded bg-stone-200 dark:bg-slate-800" />
                <div className="h-10 w-full rounded bg-stone-200 dark:bg-slate-800" />
              </div>
            </div>
          ))}
        </div>
      ) : visibleEvents.length === 0 ? (
        /* Clean Full-Width Empty State */
        <div className="p-8 sm:p-12 rounded-3xl bg-white dark:bg-slate-900 border border-stone-200 dark:border-slate-800 shadow-sm flex flex-col lg:flex-row items-center justify-between gap-6 text-center lg:text-left">
          <div className="flex flex-col sm:flex-row items-center gap-4 sm:gap-5">
            <div className="w-14 h-14 rounded-2xl bg-[#DDA74F]/15 border border-[#DDA74F]/30 text-[#DDA74F] flex items-center justify-center shrink-0">
              <Calendar className="w-7 h-7" />
            </div>
            <div className="space-y-1.5">
              <h3 className="font-serif font-bold text-lg sm:text-xl text-slate-900 dark:text-white">
                No Upcoming Special Events Scheduled Yet
              </h3>
              <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 max-w-2xl leading-relaxed">
                Our weekly Sunday Worship Service (9:00 AM) and Jesus Gen Youth Service (1:00 PM) continue every week at our Bacoor sanctuary. New special gatherings added by our church leadership will appear right here.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5 shrink-0">
            <button
              onClick={() => onNavigate('first-time')}
              className="px-5 py-2.5 rounded-xl bg-[#DDA74F] hover:bg-amber-400 text-slate-950 font-bold text-xs transition cursor-pointer shadow-xs"
            >
              Plan Your Visit
            </button>
            <button
              onClick={() => onNavigate('contact')}
              className="px-5 py-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-slate-700 dark:text-stone-200 font-semibold text-xs hover:border-[#DDA74F]/50 transition cursor-pointer"
            >
              Contact Church Office
            </button>
          </div>
        </div>
      ) : visibleEvents.length === 1 ? (
        /* Featured Full-Width Card for Single Event */
        (() => {
          const ev = visibleEvents[0];
          const dp = formatEventDateParts(ev.date);
          const cover = ev.coverImage || ev.image;
          return (
            <article
              onClick={() => setSelectedEvent(ev)}
              className="group rounded-3xl bg-white dark:bg-slate-900 border border-stone-200/90 dark:border-slate-800 hover:border-[#DDA74F]/60 shadow-lg hover:shadow-xl transition-all overflow-hidden grid grid-cols-1 lg:grid-cols-12 cursor-pointer"
            >
              {/* Clean Image Column (no overlapping text) */}
              <div className="lg:col-span-5 aspect-[16/9] lg:aspect-auto lg:min-h-[290px] bg-gradient-to-br from-[#1B1510] via-[#261D14] to-[#12100E] overflow-hidden">
                {cover ? (
                  <img
                    src={cover}
                    alt={ev.title}
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                  />
                ) : (
                  <div className="w-full h-full min-h-[200px] flex flex-col items-center justify-center text-[#DDA74F]/50 gap-2">
                    <Sparkles className="w-8 h-8" />
                    <span className="font-serif text-xs uppercase tracking-widest font-bold">
                      Beholding Jesus Church
                    </span>
                  </div>
                )}
              </div>

              {/* Clean Hierarchy Details Column */}
              <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between gap-5">
                <div className="space-y-4">
                  {/* Category Label + Date Badge */}
                  <div className="flex items-center justify-between gap-3">
                    <span className="px-3 py-1 rounded-full bg-[#DDA74F]/15 text-[#9E7634] dark:text-[#F4C978] text-[11px] font-bold uppercase tracking-wider">
                      {ev.category || 'Special Event'}
                    </span>
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 text-slate-900 dark:text-white text-xs font-bold border border-stone-200 dark:border-slate-700">
                      <span className="text-[#9E7634] dark:text-[#DDA74F] font-black">{dp.monthShort}</span>
                      <span>{dp.dayLabel}</span>
                    </span>
                  </div>

                  {/* Event Title */}
                  <h3 className="font-serif font-black text-xl sm:text-2xl lg:text-3xl text-slate-900 dark:text-white leading-snug group-hover:text-[#9E7634] dark:group-hover:text-[#F4C978] transition-colors">
                    {ev.title}
                  </h3>

                  {/* Date, Time & Location */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs sm:text-sm text-stone-600 dark:text-stone-300">
                    <div className="flex items-center gap-2 font-semibold text-[#9E7634] dark:text-[#DDA74F]">
                      <Calendar className="w-4 h-4 shrink-0" />
                      <span>{dp.fullLabel}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock className="w-4 h-4 text-[#DDA74F] shrink-0" />
                      <span>
                        {ev.startTime || '9:00 AM'}
                        {ev.endTime ? ` – ${ev.endTime}` : ''}
                      </span>
                    </div>
                    <div className="flex items-start gap-2 sm:col-span-2">
                      <MapPin className="w-4 h-4 text-[#DDA74F] shrink-0 mt-0.5" />
                      <span>{ev.location}</span>
                    </div>
                  </div>

                  {/* Description */}
                  {ev.description && (
                    <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300 leading-relaxed font-sans line-clamp-3">
                      {ev.description}
                    </p>
                  )}
                </div>

                {/* Action Footer */}
                <div className="pt-4 border-t border-stone-100 dark:border-slate-800 flex flex-wrap items-center justify-between gap-3">
                  <span className="text-xs font-medium text-stone-500 dark:text-stone-400">
                    Hosted by {ev.organizerName || 'Beholding Jesus Church'}
                  </span>
                  <span className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#DDA74F] via-[#F4C978] to-[#DDA74F] text-slate-950 font-bold text-xs shadow-sm group-hover:brightness-105 transition">
                    <span>View Details</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </span>
                </div>
              </div>
            </article>
          );
        })()
      ) : (
        /* Responsive 2 / 3 / 4 Column Grid with Equal Card Heights */
        <div className={gridClass}>
          {visibleEvents.map((ev) => {
            const dp = formatEventDateParts(ev.date);
            const cover = ev.coverImage || ev.image;
            return (
              <article
                key={ev.id}
                onClick={() => setSelectedEvent(ev)}
                className="group h-full rounded-3xl bg-white dark:bg-slate-900 border border-stone-200/90 dark:border-slate-800 hover:border-[#DDA74F]/60 shadow-sm hover:shadow-xl transition-all overflow-hidden flex flex-col cursor-pointer"
              >
                {/* 1. Clean Top Image / Banner (No overlapping text) */}
                <div className="aspect-[16/9] w-full bg-gradient-to-br from-[#1B1510] via-[#261D14] to-[#12100E] overflow-hidden shrink-0">
                  {cover ? (
                    <img
                      src={cover}
                      alt={ev.title}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                      loading="lazy"
                    />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center text-[#DDA74F]/45 gap-1.5">
                      <Sparkles className="w-7 h-7" />
                      <span className="font-serif text-[10px] uppercase tracking-widest font-bold text-[#DDA74F]/70">
                        Beholding Jesus Church
                      </span>
                    </div>
                  )}
                </div>

                {/* Card Body */}
                <div className="p-5 sm:p-6 flex-1 flex flex-col gap-3">
                  {/* 2. Category Label + Date Badge */}
                  <div className="flex items-center justify-between gap-2">
                    <span className="px-2.5 py-1 rounded-full bg-[#DDA74F]/15 text-[#9E7634] dark:text-[#F4C978] text-[10px] font-bold uppercase tracking-wider truncate">
                      {ev.category || 'Special Event'}
                    </span>
                    <span className="px-2.5 py-1 rounded-lg bg-stone-100 dark:bg-slate-800 border border-stone-200/80 dark:border-slate-700 text-slate-900 dark:text-white text-[11px] font-bold shrink-0">
                      <span className="text-[#9E7634] dark:text-[#DDA74F] font-black mr-1">{dp.monthShort}</span>
                      <span>{dp.dayLabel}</span>
                    </span>
                  </div>

                  {/* 3. Event Title */}
                  <h3 className="font-serif font-bold text-base sm:text-lg text-slate-900 dark:text-white leading-snug line-clamp-2 group-hover:text-[#9E7634] dark:group-hover:text-[#F4C978] transition-colors">
                    {ev.title}
                  </h3>

                  {/* 4. Date & Time + 5. Location */}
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

                  {/* 6. Optional Description */}
                  {ev.description && (
                    <p className="text-xs sm:text-[13px] text-stone-500 dark:text-stone-400 leading-relaxed font-sans line-clamp-3 flex-1">
                      {ev.description}
                    </p>
                  )}

                  {/* 7. View Details Button */}
                  <div className="mt-auto pt-3.5 border-t border-stone-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-stone-400 truncate">
                      {ev.organizerName || 'Beholding Jesus Church'}
                    </span>
                    <span className="inline-flex items-center gap-1 font-bold text-xs text-[#9E7634] dark:text-[#DDA74F] group-hover:translate-x-0.5 transition-transform shrink-0">
                      <span>View Details</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </span>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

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
                <button
                  onClick={() => setSelectedEvent(null)}
                  className="absolute top-3.5 right-3.5 w-9 h-9 rounded-full bg-black/65 hover:bg-black text-white flex items-center justify-center backdrop-blur-md border border-white/15 cursor-pointer transition"
                  aria-label="Close event details"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Scrollable Details */}
              <div className="flex-1 min-h-0 overflow-y-auto p-5 sm:p-6 space-y-5">
                <div className="space-y-2">
                  <span className="inline-block px-2.5 py-0.5 rounded-full bg-[#DDA74F]/20 text-[#9E7634] dark:text-[#F4C978] text-[10px] font-black uppercase tracking-wider">
                    {selectedEvent.category || 'Upcoming Event'}
                  </span>
                  <h3 className="font-serif font-black text-xl sm:text-2xl text-slate-900 dark:text-white leading-tight">
                    {selectedEvent.title}
                  </h3>
                </div>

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

                {selectedEvent.description && (
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold uppercase tracking-wider text-[#DDA74F]">
                      About This Event
                    </div>
                    <p className="text-xs sm:text-sm text-stone-700 dark:text-stone-200 leading-relaxed whitespace-pre-line font-sans">
                      {selectedEvent.description}
                    </p>
                  </div>
                )}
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
