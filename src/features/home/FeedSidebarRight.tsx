import React, { useEffect, useMemo, useState } from 'react';
import {
  Calendar,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
  User as UserIcon,
  Users,
  X,
} from 'lucide-react';
import { ChurchEvent, UserProfile } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { PresenceService } from '../../services/presenceService';

interface FeedSidebarRightProps {
  currentUser?: UserProfile | null;
  onNavigate: (tab: string) => void;
  isAdmin?: boolean;
  pendingModerationCount?: number;
  onOpenModeration?: () => void;
}

const MONTH_NAMES = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];

const formatEventBadge = (dateStr?: string): { month: string; day: string } => {
  if (!dateStr) return { month: 'TBD', day: '--' };
  const parsed = new Date(dateStr);
  if (!Number.isNaN(parsed.getTime())) {
    return {
      month: MONTH_NAMES[parsed.getMonth()] || 'EVT',
      day: String(parsed.getDate()).padStart(2, '0'),
    };
  }
  const isoMatch = dateStr.match(/(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    const m = Math.max(0, Math.min(11, parseInt(isoMatch[2], 10) - 1));
    return { month: MONTH_NAMES[m] || 'EVT', day: isoMatch[3].padStart(2, '0') };
  }
  return { month: 'EVT', day: '•' };
};

export const FeedSidebarRight: React.FC<FeedSidebarRightProps> = ({
  currentUser,
  onNavigate,
  isAdmin = false,
  pendingModerationCount = 0,
  onOpenModeration,
}) => {
  const [events, setEvents] = useState<ChurchEvent[]>(() => ChurchDataStore.getEvents());
  const [users, setUsers] = useState<UserProfile[]>(() => ChurchDataStore.getUsers());
  const [presenceTick, setPresenceTick] = useState(0);
  const [isSearchingContacts, setIsSearchingContacts] = useState(false);
  const [contactSearch, setContactSearch] = useState('');
  const [openingDmUserId, setOpeningDmUserId] = useState<string | null>(null);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  useEffect(() => {
    let mounted = true;

    const loadCloudData = async () => {
      try {
        const [cloudEvents, cloudUsers] = await Promise.all([
          ChurchDataStore.fetchEventsFromCloud(),
          ChurchDataStore.fetchUsersFromCloud(),
        ]);
        if (!mounted) return;
        if (Array.isArray(cloudEvents)) setEvents(cloudEvents);
        if (Array.isArray(cloudUsers)) setUsers(cloudUsers);
      } catch {
        // Fallback already populated from cache
      }
    };

    loadCloudData();

    const onUsersChange = () => {
      if (mounted) setUsers(ChurchDataStore.getUsers());
    };
    const onPresenceChange = () => {
      if (mounted) setPresenceTick((t) => t + 1);
    };

    window.addEventListener('bjc_users_change', onUsersChange);
    window.addEventListener('bjc_presence_change', onPresenceChange);
    return () => {
      mounted = false;
      window.removeEventListener('bjc_users_change', onUsersChange);
      window.removeEventListener('bjc_presence_change', onPresenceChange);
    };
  }, []);

  const upcomingEvents = useMemo(() => {
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const list = [...events];
    list.sort((a, b) => {
      const ta = new Date(a.date).getTime();
      const tb = new Date(b.date).getTime();
      if (Number.isNaN(ta) && Number.isNaN(tb)) return 0;
      if (Number.isNaN(ta)) return 1;
      if (Number.isNaN(tb)) return -1;
      return ta - tb;
    });
    const future = list.filter((ev) => {
      const d = new Date(ev.date);
      return Number.isNaN(d.getTime()) || d.getTime() >= today.getTime();
    });
    return (future.length > 0 ? future : list).slice(0, 3);
  }, [events]);

  const contacts = useMemo(() => {
    const query = contactSearch.trim().toLowerCase();
    const list = users.filter((u) => {
      if (!u.id || u.id === 'guest-visitor') return false;
      if (currentUser?.id && u.id === currentUser.id) return false;
      if (query) {
        return (
          u.name.toLowerCase().includes(query) ||
          (u.ministryLabel && u.ministryLabel.toLowerCase().includes(query)) ||
          (u.roleTitle && u.roleTitle.toLowerCase().includes(query))
        );
      }
      return true;
    });

    return list
      .sort((a, b) => {
        const aOn = PresenceService.isUserOnline(a.id) ? 1 : 0;
        const bOn = PresenceService.isUserOnline(b.id) ? 1 : 0;
        if (aOn !== bOn) return bOn - aOn;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 14);
  }, [users, currentUser?.id, contactSearch, presenceTick]);

  const handleOpenContactChat = async (target: UserProfile) => {
    if (!currentUser?.id || currentUser.id === 'guest-visitor') {
      onNavigate('fellowship');
      return;
    }
    setOpeningDmUserId(target.id);
    try {
      const pair = [currentUser.id, target.id].sort().join('_');
      const dmRoomId = `dm_${pair}`;
      localStorage.setItem('bjc_last_active_room_id', dmRoomId);
      window.dispatchEvent(new CustomEvent('bjc_open_chat_room', { detail: { roomId: dmRoomId } }));

      const existingRooms = await ChurchDataStore.fetchChatRoomsFromCloud(true);
      const exists = existingRooms.some((r) => r.id === dmRoomId);
      if (!exists) {
        await ChurchDataStore.createChatRoomInCloud({
          id: dmRoomId,
          title: target.name,
          type: 'direct',
          avatar: target.avatar || '/icons/church-logo.png',
          createdBy: currentUser.id,
        });
      }
      onNavigate('fellowship');
    } catch {
      onNavigate('fellowship');
    } finally {
      setOpeningDmUserId(null);
    }
  };

  return (
    <aside className="space-y-4 sticky top-4">
      {/* Admin Moderation Shortcut if applicable */}
      {isAdmin && onOpenModeration && (
        <div className="bg-white dark:bg-[#13161E] rounded-3xl border border-stone-200/80 dark:border-white/[0.08] shadow-[0_2px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] p-4 transition-colors">
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-9 h-9 rounded-2xl bg-amber-500/15 border border-amber-500/25 flex items-center justify-center shrink-0">
                <ShieldAlert className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F]" />
              </div>
              <div className="min-w-0">
                <p className="text-[12.5px] font-bold text-slate-900 dark:text-slate-100 truncate">Moderation Queue</p>
                <p className="text-[11px] text-slate-500 dark:text-slate-400">
                  {pendingModerationCount > 0
                    ? `${pendingModerationCount} item${pendingModerationCount > 1 ? 's' : ''} awaiting review`
                    : 'Feed is up to date'}
                </p>
              </div>
            </div>
            <button
              type="button"
              onClick={onOpenModeration}
              className="px-3.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 dark:bg-white dark:hover:bg-stone-200 text-white dark:text-slate-950 text-[11.5px] font-semibold transition-colors shrink-0 cursor-pointer"
            >
              Review
            </button>
          </div>
        </div>
      )}

      {/* Upcoming Events Card */}
      <div className="bg-white dark:bg-[#13161E] rounded-3xl border border-stone-200/80 dark:border-white/[0.08] shadow-[0_2px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] p-4 transition-colors">
        <div className="flex items-center justify-between mb-3.5">
          <h3 className="text-[14.5px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Calendar className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F]" />
            Upcoming Events
          </h3>
          <button
            type="button"
            onClick={() => onNavigate('events')}
            className="text-[12px] font-semibold text-[#2563EB] dark:text-[#3B82F6] hover:text-[#1D4ED8] dark:hover:text-[#60A5FA] transition-colors cursor-pointer"
          >
            See all
          </button>
        </div>

        {upcomingEvents.length === 0 ? (
          <div className="rounded-xl bg-stone-50 dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.06] px-3.5 py-5 text-center">
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">No upcoming events scheduled.</p>
          </div>
        ) : (
          <div className="space-y-2.5">
            {upcomingEvents.map((ev) => {
              const badge = formatEventBadge(ev.date);
              return (
                <button
                  key={ev.id}
                  type="button"
                  onClick={() => onNavigate('events')}
                  className="w-full text-left flex items-center gap-3 p-2 rounded-xl bg-stone-50 hover:bg-stone-100 dark:bg-white/[0.03] dark:hover:bg-white/[0.06] border border-stone-200/80 dark:border-white/[0.05] hover:border-stone-300 dark:hover:border-white/[0.12] transition-all group cursor-pointer"
                >
                  <div className="w-11 h-12 rounded-xl bg-white dark:bg-[#1E222D] border border-stone-200 dark:border-white/[0.08] flex flex-col items-center justify-center shrink-0 shadow-2xs">
                    <span className="text-[9.5px] font-bold tracking-wider uppercase text-rose-500 dark:text-rose-400 leading-none">
                      {badge.month}
                    </span>
                    <span className="text-[16px] font-extrabold text-slate-900 dark:text-slate-100 leading-tight mt-0.5">
                      {badge.day}
                    </span>
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100 group-hover:text-[#2563EB] dark:group-hover:text-[#60A5FA] transition-colors truncate">
                      {ev.title}
                    </p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 truncate mt-0.5">
                      {ev.startTime ? `${ev.startTime}${ev.endTime ? ` – ${ev.endTime}` : ''}` : ev.date}
                    </p>
                    {ev.location && (
                      <p className="text-[10.5px] text-slate-500 flex items-center gap-1 truncate mt-0.5">
                        <MapPin className="w-2.5 h-2.5 text-[#B8860B] dark:text-[#DDA74F] shrink-0" />
                        <span className="truncate">{ev.location}</span>
                      </p>
                    )}
                  </div>

                  {(ev.coverImage || ev.image) && (
                    <img
                      src={ev.coverImage || ev.image}
                      alt={ev.title}
                      className="w-11 h-11 rounded-lg object-cover border border-stone-200 dark:border-white/[0.08] shrink-0"
                    />
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Contacts / Church Family Card */}
      <div className="bg-white dark:bg-[#13161E] rounded-3xl border border-stone-200/80 dark:border-white/[0.08] shadow-[0_2px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] p-4 transition-colors">
        <div className="flex items-center justify-between gap-2 mb-3">
          <h3 className="text-[14px] font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Users className="w-4 h-4 text-[#DDA74F]" />
            Church Family
          </h3>
          <button
            type="button"
            onClick={() => {
              setIsSearchingContacts((prev) => !prev);
              if (isSearchingContacts) setContactSearch('');
            }}
            aria-label="Search church contacts"
            className="w-7 h-7 rounded-full hover:bg-stone-100 dark:hover:bg-white/[0.08] flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
          >
            {isSearchingContacts ? <X className="w-3.5 h-3.5" /> : <Search className="w-3.5 h-3.5" />}
          </button>
        </div>

        {isSearchingContacts && (
          <div className="mb-3">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 dark:text-slate-500 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={contactSearch}
                onChange={(e) => setContactSearch(e.target.value)}
                placeholder="Find a church member..."
                className="w-full bg-stone-50 dark:bg-[#0F1117] border border-stone-200 dark:border-white/[0.08] rounded-xl pl-8 pr-3 py-1.5 text-[12px] text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:border-[#3B82F6]/60"
              />
            </div>
          </div>
        )}

        {contacts.length === 0 ? (
          <div className="rounded-xl bg-stone-50 dark:bg-white/[0.03] border border-stone-200/80 dark:border-white/[0.06] px-3.5 py-5 text-center">
            <p className="text-[12.5px] text-slate-500 dark:text-slate-400">
              {contactSearch ? 'No members match your search.' : 'No church members available yet.'}
            </p>
          </div>
        ) : (
          <div className="space-y-1 max-h-[340px] overflow-y-auto pr-0.5">
            {contacts.map((member) => {
              const isOnline = PresenceService.isUserOnline(member.id);
              const isOpening = openingDmUserId === member.id;
              return (
                <button
                  key={member.id}
                  type="button"
                  disabled={isOpening}
                  onClick={() => handleOpenContactChat(member)}
                  className="w-full flex items-center gap-2.5 px-2 py-2 rounded-xl hover:bg-stone-100 dark:hover:bg-white/[0.06] transition-colors text-left group disabled:opacity-60 cursor-pointer"
                >
                  <div className="relative shrink-0">
                    <div className={`w-9 h-9 rounded-full p-[1.5px] ${
                      isOnline
                        ? 'bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#6366F1]'
                        : 'bg-stone-200 dark:bg-white/10'
                    }`}>
                      <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-[#13161E]">
                        {member.avatar && !failedAvatars[member.id] ? (
                          <img
                            src={member.avatar}
                            alt={member.name}
                            onError={() =>
                              setFailedAvatars((prev) =>
                                prev[member.id] ? prev : { ...prev, [member.id]: true }
                              )
                            }
                            className="w-full h-full rounded-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full rounded-full bg-gradient-to-br from-[#1E293B] to-[#312E81] text-[#F4C978] flex items-center justify-center text-[11px] font-bold">
                            {member.name
                              .trim()
                              .split(/\s+/)
                              .slice(0, 2)
                              .map((p) => p[0])
                              .join('')
                              .toUpperCase() || <UserIcon className="w-3.5 h-3.5" />}
                          </div>
                        )}
                      </div>
                    </div>
                    {isOnline && (
                      <span
                        title="Online"
                        className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-[#13161E]"
                      />
                    )}
                  </div>

                  <div className="min-w-0 flex-1">
                    <p className="text-[13px] font-medium text-slate-800 dark:text-slate-200 group-hover:text-slate-950 dark:group-hover:text-white truncate">
                      {member.name}
                    </p>
                    {(member.ministryLabel || member.roleTitle) && (
                      <p className="text-[10.5px] text-slate-500 truncate">
                        {member.ministryLabel || member.roleTitle}
                      </p>
                    )}
                  </div>

                  {isOpening && (
                    <span className="text-[10px] text-[#2563EB] dark:text-[#60A5FA] font-medium shrink-0">Opening...</span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Pastoral Care / Scripture Companion */}
      <button
        type="button"
        onClick={() => onNavigate('bjc-ai')}
        className="w-full text-left rounded-2xl bg-gradient-to-br from-[#FAF6EE] to-[#F3EAD8] dark:from-[#1B1E28] dark:to-[#13151C] border border-[#C5A46D]/40 dark:border-[#DDA74F]/25 hover:border-[#C5A46D] dark:hover:border-[#DDA74F]/45 p-3.5 transition-all group shadow-sm dark:shadow-lg dark:shadow-black/25 cursor-pointer"
      >
        <div className="flex items-center gap-2 text-[#99793D] dark:text-[#DDA74F] text-[11px] font-bold uppercase tracking-wider mb-1">
          <Sparkles className="w-3.5 h-3.5" />
          BJC Spiritual Companion
        </div>
        <p className="text-[12.5px] text-slate-700 dark:text-slate-300 leading-snug">
          Ask Scripture questions, prepare devotionals, or request prayer anytime.
        </p>
      </button>
    </aside>
  );
};
