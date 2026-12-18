import React, { useState, useEffect } from 'react';
import {
  Users, Megaphone, Calendar, Plus, ArrowRight, Edit3, FileText, Pin, PinOff,
  UserCheck, KeyRound, ShieldCheck, RefreshCw, ChevronRight, CheckCircle2
} from 'lucide-react';
import type { ChurchEvent } from '../../types';
import { formatEventDateParts, isEventPast, sortChurchEvents } from '../../utils/eventFormat';
import { AnnouncementStatus, AdminAnnouncement, AdminAuditLog, AdminDashboardStats } from '../types';
import { AdminAnnouncementService } from '../services/adminAnnouncementService';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AuthService } from '../../services/authService';
import { AdminService } from '../../services/adminService';
import { MemberModerationService } from '../../services/memberModerationService';

interface AdminDashboardHomeProps {
  name: string;
  onNavigateToAnnouncements: (filter?: AnnouncementStatus) => void;
  onNavigateToEvents?: () => void;
  onNavigateToMembers: () => void;
  onNavigateToAudit: () => void;
  onNavigateToRequests?: () => void;
  onNavigateToRecovery?: () => void;
  onNavigateToAdminManagement?: () => void;
  onOpenCreateModal: () => void;
  onEditAnnouncement: (announcement: AdminAnnouncement) => void;
}

export const AdminDashboardHome: React.FC<AdminDashboardHomeProps> = ({
  name,
  onNavigateToAnnouncements,
  onNavigateToEvents,
  onNavigateToMembers,
  onNavigateToAudit,
  onNavigateToRequests,
  onNavigateToRecovery,
  onNavigateToAdminManagement,
  onOpenCreateModal,
  onEditAnnouncement
}) => {
  const [stats, setStats] = useState<AdminDashboardStats>({
    totalMembers: 0,
    totalAnnouncements: 0,
    publishedCount: 0,
    draftCount: 0,
    scheduledCount: 0,
    upcomingEventsCount: 0
  });
  const [pendingMinistryCount, setPendingMinistryCount] = useState(0);
  const [pendingRecoveryCount, setPendingRecoveryCount] = useState(0);
  const [pendingAdminCount, setPendingAdminCount] = useState(0);
  const [restrictedCount, setRestrictedCount] = useState(0);
  const [recentAnnouncements, setRecentAnnouncements] = useState<AdminAnnouncement[]>([]);
  const [recentLogs, setRecentLogs] = useState<AdminAuditLog[]>([]);
  const [participation,setParticipation] = useState({registrations:0,people:0});
  const [events, setEvents] = useState<ChurchEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [saving, setSaving] = useState<string | null>(null);
  const [directoryUnavailable, setDirectoryUnavailable] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const busy = React.useRef(false);
  const loadData = async (isInitial = false) => {
    if (busy.current) return;
    busy.current = true;
    setLoadError(false);
    if (isInitial && recentAnnouncements.length === 0) {
      setLoading(true);
    } else {
      setIsSyncing(true);
    }
    try {
      const [allAnnouncements, logsData, joins, users, recs, adminReqs, calendar] = await Promise.all([
        AdminAnnouncementService.getAllAnnouncements(),
        AdminAnnouncementService.getAuditLogs(),
        ChurchDataStore.fetchJoinRequestsFromCloud(true),
        ChurchDataStore.fetchUsersFromCloud(true, true).catch(() => null),
        AuthService.fetchRecoveryRequestsFromCloud(true),
        onNavigateToAdminManagement ? AdminService.fetchAdminRequestsFromCloud() : [],
        ChurchDataStore.fetchEventsFromCloud(true)
      ]);
      const upcoming = sortChurchEvents(calendar.filter(e => !isEventPast(e.date)));
      setEvents(upcoming.slice(0, 3));
      const registrations = upcoming.flatMap(event => [...new Set(event.registeredUserIds || [])]);
      setParticipation({registrations:registrations.length, people:new Set(registrations).size});
      const statsData = AdminAnnouncementService.getDashboardStats(allAnnouncements, upcoming.length);
      setDirectoryUnavailable(!users);
      setStats({
        ...statsData,
        totalMembers: users?.length ?? 0
      });
      setRecentAnnouncements(allAnnouncements.slice(0, 5));
      setRecentLogs(logsData.slice(0, 6));

      const pendingReg = ChurchDataStore.getPendingMinistryRegistrations().length;
      const pendingJoin = joins ? joins.filter((j) => j.status === 'pending').length : 0;
      setPendingMinistryCount(pendingReg + pendingJoin);

      const pendingRec = recs ? recs.filter((r) => r.status === 'pending').length : 0;
      setPendingRecoveryCount(pendingRec);

      const pendingAdmin = adminReqs ? adminReqs.filter((r) => r.status === 'pending').length : 0;
      setPendingAdminCount(pendingAdmin);

      setRestrictedCount(MemberModerationService.getAllActiveRestrictions().length);
    } catch (err) {
      setLoadError(true);
      console.error('Error loading dashboard overview:', err);
    } finally {
      busy.current = false;
      setLoading(false);
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    void loadData(true);
    const timer = window.setInterval(() => { if (!document.hidden) void loadData(); }, 120000);
    const handleSync = () => {
      setRestrictedCount(MemberModerationService.getAllActiveRestrictions().length);
    };
    window.addEventListener('bjc_member_restrictions_change', handleSync);
    window.addEventListener('bjc_users_change', handleSync);
    return () => {
      clearInterval(timer);
      window.removeEventListener('bjc_member_restrictions_change', handleSync);
      window.removeEventListener('bjc_users_change', handleSync);
    };
  }, []);

  const updateAnnouncement = async (item: AdminAnnouncement, action: 'pin' | 'status') => {
    if (saving) return;
    setSaving(item.id);
    try {
      if (action === 'pin') await AdminAnnouncementService.togglePin(item.id, item.priority !== 'pinned');
      else await AdminAnnouncementService.saveAnnouncement({
        id: item.id, status: item.status === 'published' ? 'draft' : 'published'
      });
      await loadData();
    } catch {
      setLoadError(true);
    } finally {
      setSaving(null);
    }
  };

  const reviews = [
    ...(onNavigateToAdminManagement ? [{
      label: 'Admin applications', count: pendingAdminCount, icon: ShieldCheck, open: onNavigateToAdminManagement
    }] : []),
    { label: 'Ministry approvals', count: pendingMinistryCount, icon: UserCheck, open: onNavigateToRequests },
    { label: 'Account recovery', count: pendingRecoveryCount, icon: KeyRound, open: onNavigateToRecovery }
  ].sort((a, b) => b.count - a.count);
  const total = reviews.reduce((sum, row) => sum + row.count, 0);
  const metrics = [
    { label: 'Church members', value: directoryUnavailable ? '—' : stats.totalMembers, icon: Users, open: onNavigateToMembers, tone: 'bg-[#eaf1fb] text-[#365984]' },
    { label: 'Upcoming events', value: stats.upcomingEventsCount, icon: Calendar, open: onNavigateToEvents, tone: 'bg-[#e3f3ef] text-[#237264]' },
    { label: 'Published announcements', value: stats.publishedCount, icon: Megaphone, open: () => onNavigateToAnnouncements('published'), tone: 'bg-[#f0eafa] text-[#705199]' },
    { label: 'Drafts', value: stats.draftCount, icon: FileText, open: () => onNavigateToAnnouncements('draft'), tone: 'bg-[#fcf0dc] text-[#996126]' }
  ];
  return (
    <div className="space-y-5">
      <section className="admin-welcome text-white rounded-[20px] px-5 py-6 sm:p-8">
        <div className="text-[#f2d59d] font-bold text-[11px] uppercase tracking-[.15em]">
          {new Date().toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' })}
        </div>
        <h1 className="font-display tracking-tight text-[30px] sm:text-[38px] leading-tight mt-2 mb-5 break-words">
          Welcome back, {name.trim().split(/\s+/)[0]}
        </h1>
        <div className="flex flex-wrap gap-2">
          <button onClick={onOpenCreateModal} className="admin-gold"><Plus size={17} />New Announcement</button>
          <button onClick={onNavigateToMembers} className="admin-outline"><Users size={16} />Manage Members</button>
        </div>
      </section>

      {(directoryUnavailable || loadError) && (
        <p role="alert" className="border border-amber-200 bg-amber-50 text-amber-900 text-sm p-3 rounded-xl">
          {directoryUnavailable ? 'Member count unavailable.' : 'Could not confirm this update.'} Refresh to try again.
        </p>
      )}

      <section className="grid grid-cols-2 xl:grid-cols-4 gap-3" aria-label="Church statistics">
        {metrics.map(({ label, value, icon: Icon, open, tone }) => (
          <button key={label} onClick={open} className="admin-panel group text-left p-4 flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3 hover:border-slate-400 transition-colors">
            <span className={'w-10 h-10 rounded-xl grid place-items-center shrink-0 ' + tone}><Icon size={20} /></span>
            <span><span className="block text-2xl font-bold tabular-nums">{loading ? '—' : value}</span>
              <span className="text-xs text-slate-600 font-medium">{label}</span></span>
          </button>
        ))}
      </section>

      <div className="grid xl:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] gap-5">
        <section className="admin-panel min-w-0">
          <div className="admin-panel-title">
            <h2>Needs review</h2>
            <button type="button" disabled={loading || isSyncing} onClick={() => loadData()} className="admin-link">
              <RefreshCw size={14} className={isSyncing ? 'animate-spin' : ''} />{isSyncing ? 'Refreshing…' : 'Refresh'}
            </button>
          </div>
          {reviews.map(({ label, count, open, icon: Icon }) => (
            <button key={label} onClick={open} className="admin-list-row hover:bg-slate-50">
              <Icon size={19} className="text-slate-500" />
              <span className="flex-1 text-left text-sm font-semibold">{label}</span>
              {loading ? '—' : count > 0
                ? <span className="rounded-full bg-[#fff1d6] text-[#855518] text-xs font-bold px-2.5 py-1">{count} pending</span>
                : <span className="text-xs text-slate-500">None</span>}
              <ChevronRight size={16} className="text-slate-400" />
            </button>
          ))}
          {!loading && !total && !loadError && !directoryUnavailable && <p className="flex gap-2 items-center text-xs text-teal-800 px-5 py-3"><CheckCircle2 size={15} />No pending requests</p>}
        </section>

        <section className="admin-panel min-w-0">
          <div className="admin-panel-title"><h2>Upcoming events</h2>
            <button onClick={onNavigateToEvents} className="admin-link">All events <ArrowRight size={15} /></button>
          </div>
          {!!events.length && <p className="px-5 pb-3 text-xs text-slate-600">
            {participation.registrations} registrations from {participation.people} members across all upcoming events
          </p>}
          {events.length === 0 && <div className="admin-empty"><Calendar size={24} />
            {loading ? 'Loading calendar…' : 'No upcoming events'}
            {!loading && <button onClick={onNavigateToEvents} className="admin-link">Manage events</button>}
          </div>}
          {events.map(event => {
            const date = formatEventDateParts(event.date);
            return (
              <button key={event.id} onClick={onNavigateToEvents} className="admin-list-row hover:bg-slate-50">
                <span className="w-11 shrink-0 text-center bg-[#f8f3e9] py-1 rounded-lg">
                  {date.isIsoDate ? <><span className="block text-[10px] font-bold text-[#916424]">{date.monthShort}</span>
                    <span className="block font-bold leading-5">{date.dayLabel}</span></> : <Calendar className="mx-auto my-1" size={18} />}
                </span>
                <span className="min-w-0 text-left">
                  <span className="block truncate text-sm font-semibold">{event.title}</span>
                  <span className="block text-xs text-slate-500 truncate mt-1">{[new Set(event.registeredUserIds || []).size+' registered', !date.isIsoDate && date.fullLabel, event.startTime, event.location].filter(Boolean).join(' · ')}</span>
                </span>
              </button>
            );
          })}
        </section>

        <section className="admin-panel min-w-0">
          <div className="admin-panel-title"><h2>Announcements</h2>
            <button className="admin-link" onClick={() => onNavigateToAnnouncements()}>View all <ArrowRight size={15} /></button>
          </div>
          {!recentAnnouncements.length && <div className="admin-empty"><Megaphone size={24} />
            {loading ? 'Loading announcements…' : 'No announcements yet'}
            {!loading && <button className="admin-link" onClick={onOpenCreateModal}>Create announcement</button>}
          </div>}
          {recentAnnouncements.map(item => (
            <div key={item.id} className="admin-list-row flex-wrap">
              <button className="text-left flex-1 min-w-[120px] overflow-hidden" onClick={() => onEditAnnouncement(item)}>
                <span className="block truncate text-sm font-semibold">{item.title}</span>
                <span className="block truncate text-xs capitalize text-slate-500 mt-1">{item.status} · {item.category}</span>
              </button>
              <div className="flex gap-1 items-center">
                <button className="admin-icon" disabled={!!saving} onClick={() => updateAnnouncement(item, 'pin')}
                  aria-pressed={item.priority === 'pinned'} title={item.priority === 'pinned' ? 'Unpin' : 'Pin'}>
                  {item.priority === 'pinned' ? <PinOff size={16} /> : <Pin size={16} />}
                </button>
                <button className="admin-secondary" disabled={!!saving} onClick={() => updateAnnouncement(item, 'status')}>
                  {saving === item.id ? 'Saving…' : item.status === 'published' ? 'Unpublish' : 'Publish'}
                </button>
                <button className="admin-icon" title="Edit announcement" onClick={() => onEditAnnouncement(item)}><Edit3 size={16} /></button>
              </div>
            </div>
          ))}
        </section>

        <section className="admin-panel min-w-0">
          <div className="admin-panel-title"><h2>Recent activity</h2>
            <button onClick={onNavigateToAudit} className="admin-link">View log <ArrowRight size={15} /></button>
          </div>
          {!!restrictedCount && <button onClick={onNavigateToMembers} className="admin-list-row text-sm text-amber-800">
            {restrictedCount} restricted {restrictedCount === 1 ? 'member' : 'members'} <ChevronRight size={15} />
          </button>}
          {!recentLogs.length && <div className="admin-empty"><FileText size={24} />{loading ? 'Loading activity…' : 'No recent activity'}</div>}
          {recentLogs.map(log => (
            <div className="admin-list-row" key={log.id}>
              <span className="w-2 h-2 rounded-full bg-[#bd914a] shrink-0" />
              <div className="min-w-0 text-sm break-words">
                <p className="line-clamp-2">{log.details}</p>
                <p className="mt-1 text-xs text-slate-500">{log.performed_by_name} · {new Date(log.created_at).toLocaleString([], { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' })}</p>
              </div>
            </div>
          ))}
        </section>
      </div>
    </div>
  );
};
