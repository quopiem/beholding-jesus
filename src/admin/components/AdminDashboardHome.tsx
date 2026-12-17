import React, { useState, useEffect } from 'react';
import {
  Users,
  Megaphone,
  CheckCircle2,
  Clock,
  Calendar,
  Plus,
  ArrowRight,
  Edit3,
  Sparkles,
  AlertTriangle,
  FileText,
  Pin,
  PinOff,
  UserCheck,
  KeyRound,
  ShieldCheck,
  ShieldOff,
  RefreshCw
} from 'lucide-react';
import { AdminAnnouncement, AdminAuditLog, AdminDashboardStats } from '../types';
import { AdminAnnouncementService } from '../services/adminAnnouncementService';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AuthService } from '../../services/authService';
import { AdminService } from '../../services/adminService';
import { MemberModerationService } from '../../services/memberModerationService';

interface AdminDashboardHomeProps {
  onNavigateToAnnouncements: () => void;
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
  const [loading, setLoading] = useState(false);
  const [directoryUnavailable, setDirectoryUnavailable] = useState(false);
  const [isSyncing, setIsSyncing] = useState(false);

  const loadData = async (isInitial = false) => {
    if (isInitial && recentAnnouncements.length === 0) {
      setLoading(true);
    } else {
      setIsSyncing(true);
    }
    try {
      const [allAnnouncements, logsData, joins, users, recs, adminReqs] = await Promise.all([
        AdminAnnouncementService.getAllAnnouncements(),
        AdminAnnouncementService.getAuditLogs(),
        ChurchDataStore.fetchJoinRequestsFromCloud(),
        ChurchDataStore.fetchUsersFromCloud(true, true).catch(() => null),
        AuthService.fetchRecoveryRequestsFromCloud(),
        onNavigateToAdminManagement ? AdminService.fetchAdminRequestsFromCloud() : [],
        MemberModerationService.fetchRestrictionsFromCloud(true)
      ]);
      const statsData = await AdminAnnouncementService.getDashboardStats(allAnnouncements);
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
      console.error('Error loading dashboard overview:', err);
    } finally {
      setLoading(false);
      setIsSyncing(false);
    }
  };

  useEffect(() => {
    loadData(true);
    const handleSync = () => {
      setRestrictedCount(MemberModerationService.getAllActiveRestrictions().length);
    };
    window.addEventListener('bjc_member_restrictions_change', handleSync);
    window.addEventListener('bjc_users_change', handleSync);
    return () => {
      window.removeEventListener('bjc_member_restrictions_change', handleSync);
      window.removeEventListener('bjc_users_change', handleSync);
    };
  }, []);

  const handleToggleStatus = async (item: AdminAnnouncement) => {
    const nextStatus = item.status === 'published' ? 'draft' : 'published';
    await AdminAnnouncementService.saveAnnouncement({
      id: item.id,
      status: nextStatus
    });
    await loadData();
  };

  const handleTogglePin = async (item: AdminAnnouncement) => {
    const isCurrentlyPinned = item.priority === 'pinned';
    await AdminAnnouncementService.togglePin(item.id, !isCurrentlyPinned);
    await loadData();
  };

  return (
    <div className="space-y-7 animate-fadeIn">
      {/* Executive Welcome Hero Banner */}
      <div className="relative overflow-hidden rounded-3xl bg-gradient-to-br from-[#0F172A] via-[#1E293B] to-[#172033] text-white p-6 sm:p-8 shadow-lg border border-[#DDA74F]/25">
        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-6">
          <div className="space-y-2.5 max-w-2xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#DDA74F]/15 text-[#F4C978] text-[11px] font-bold uppercase tracking-wider border border-[#DDA74F]/30">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Beholding Jesus Church • Executive Console</span>
            </div>
            <h1 className="font-serif text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Church Operations & Governance
            </h1>
            <p className="text-slate-300 text-xs sm:text-sm leading-relaxed">
              Manage church members, temporary posting/messaging restrictions, upcoming events, announcements, and pastoral approvals with real-time Supabase synchronization.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              onClick={() => loadData(false)}
              disabled={isSyncing}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition-all cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 text-[#DDA74F] ${isSyncing ? 'animate-spin' : ''}`} />
              <span>{isSyncing ? 'Syncing...' : 'Refresh'}</span>
            </button>

            <button
              onClick={onNavigateToMembers}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition-all cursor-pointer"
            >
              <Users className="w-3.5 h-3.5 text-[#DDA74F]" />
              <span>Manage Members</span>
            </button>

            {onNavigateToEvents && (
              <button
                onClick={onNavigateToEvents}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-white/10 hover:bg-white/15 border border-white/15 text-white font-semibold text-xs transition-all cursor-pointer"
              >
                <Calendar className="w-3.5 h-3.5 text-[#DDA74F]" />
                <span>Manage Events</span>
              </button>
            )}

            <button
              onClick={onOpenCreateModal}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#DDA74F] to-[#C5A46D] hover:from-[#F4C978] hover:to-[#DDA74F] text-slate-950 font-bold text-xs uppercase tracking-wider shadow-md hover:shadow-lg transition-all cursor-pointer"
            >
              <Plus className="w-4 h-4 stroke-[2.5]" />
              <span>New Announcement</span>
            </button>
          </div>
        </div>

        {/* Ambient glows */}
        <div className="absolute -right-16 -top-16 w-72 h-72 rounded-full bg-[#DDA74F]/15 blur-3xl pointer-events-none" />
        <div className="absolute -left-12 -bottom-20 w-56 h-56 rounded-full bg-sky-500/10 blur-3xl pointer-events-none" />
      </div>

      {/* Action Required Banner for Pending Requests */}
      {(pendingMinistryCount > 0 || pendingRecoveryCount > 0 || pendingAdminCount > 0) && (
        <div className="p-5 sm:p-6 rounded-2xl bg-amber-50/90 border border-amber-200 text-amber-950 shadow-xs flex flex-col md:flex-row md:items-center justify-between gap-4 animate-fadeIn">
          <div className="flex items-start sm:items-center gap-3.5">
            <div className="p-2.5 rounded-xl bg-amber-200/80 text-amber-900 shrink-0">
              <AlertTriangle className="w-5 h-5" />
            </div>
            <div>
              <div className="font-serif font-bold text-base text-amber-950">
                Pending Administrative Approvals
              </div>
              <p className="text-xs text-amber-900/90 mt-0.5 leading-relaxed">
                {pendingAdminCount > 0 && (
                  <span className="font-semibold text-purple-900 mr-2">
                    {pendingAdminCount} Admin request(s)
                  </span>
                )}
                {pendingMinistryCount > 0 && (
                  <span className="mr-2">• {pendingMinistryCount} ministry verification(s)</span>
                )}
                {pendingRecoveryCount > 0 && (
                  <span>• {pendingRecoveryCount} account recovery request(s)</span>
                )}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2 shrink-0">
            {pendingAdminCount > 0 && onNavigateToAdminManagement && (
              <button
                onClick={onNavigateToAdminManagement}
                className="px-3.5 py-2 rounded-xl bg-purple-700 hover:bg-purple-800 text-white font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>Admin Requests ({pendingAdminCount})</span>
              </button>
            )}
            {pendingMinistryCount > 0 && onNavigateToRequests && (
              <button
                onClick={onNavigateToRequests}
                className="px-3.5 py-2 rounded-xl bg-[#0F172A] hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5 text-[#DDA74F]" />
                <span>Ministry ({pendingMinistryCount})</span>
              </button>
            )}
            {pendingRecoveryCount > 0 && onNavigateToRecovery && (
              <button
                onClick={onNavigateToRecovery}
                className="px-3.5 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white font-bold text-xs flex items-center gap-1.5 transition shadow-xs cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                <span>Recovery ({pendingRecoveryCount})</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Clean 4-Column Executive KPI Grid */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Total Members */}
        <div
          onClick={onNavigateToMembers}
          className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:shadow-md hover:border-[#DDA74F]/60 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Church Members</span>
            <div className="p-2 rounded-xl bg-slate-100 text-slate-700 group-hover:bg-[#0F172A] group-hover:text-[#DDA74F] transition-colors">
              <Users className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
            {loading || directoryUnavailable ? '—' : stats.totalMembers}
          </div>
          <div className="text-[11px] text-stone-500 mt-1.5 flex items-center gap-1 group-hover:text-[#9E7634] font-medium">
            <span>{directoryUnavailable ? 'Open Members to retry sync' : 'Manage member accounts'}</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Active Restrictions */}
        <div
          onClick={onNavigateToMembers}
          className={`p-5 rounded-2xl border transition-all cursor-pointer group ${
            restrictedCount > 0
              ? 'bg-rose-50/70 border-rose-200 shadow-xs hover:shadow-md'
              : 'bg-white border-stone-200/80 shadow-xs hover:shadow-md hover:border-amber-300'
          }`}
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Restricted</span>
            <div
              className={`p-2 rounded-xl transition-colors ${
                restrictedCount > 0
                  ? 'bg-rose-100 text-rose-700'
                  : 'bg-amber-50 text-amber-700 group-hover:bg-amber-600 group-hover:text-white'
              }`}
            >
              <ShieldOff className="w-4 h-4" />
            </div>
          </div>
          <div className={`text-2xl sm:text-3xl font-bold font-serif ${restrictedCount > 0 ? 'text-rose-800' : 'text-slate-900'}`}>
            {loading ? '—' : restrictedCount}
          </div>
          <div className="text-[11px] text-stone-500 mt-1.5 flex items-center gap-1 font-medium">
            <span>{restrictedCount > 0 ? 'Active posting/chat limits' : 'All members active'}</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Upcoming Events */}
        <div
          onClick={onNavigateToEvents}
          className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:shadow-md hover:border-sky-300 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Upcoming Events</span>
            <div className="p-2 rounded-xl bg-sky-50 text-sky-700 group-hover:bg-sky-600 group-hover:text-white transition-colors">
              <Calendar className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
            {loading ? '—' : stats.upcomingEventsCount}
          </div>
          <div className="text-[11px] text-stone-500 mt-1.5 flex items-center gap-1 group-hover:text-sky-700 font-medium">
            <span>Manage website events</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Published Announcements */}
        <div
          onClick={onNavigateToAnnouncements}
          className="bg-white p-5 rounded-2xl border border-stone-200/80 shadow-xs hover:shadow-md hover:border-emerald-300 transition-all cursor-pointer group"
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Announcements</span>
            <div className="p-2 rounded-xl bg-emerald-50 text-emerald-700 group-hover:bg-emerald-600 group-hover:text-white transition-colors">
              <Megaphone className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
            {loading ? '—' : stats.publishedCount}
            <span className="text-xs font-sans font-semibold text-stone-400 ml-1.5">
              / {stats.totalAnnouncements} total
            </span>
          </div>
          <div className="text-[11px] text-emerald-700 mt-1.5 font-medium flex items-center gap-1">
            <span>{stats.draftCount} draft(s) • Live sync</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Ministry Approvals */}
        <div
          onClick={onNavigateToRequests}
          className={`p-5 rounded-2xl border transition-all cursor-pointer group ${
            pendingMinistryCount > 0
              ? 'bg-amber-50/70 border-amber-200 shadow-xs'
              : 'bg-white border-stone-200/80 shadow-xs hover:shadow-md hover:border-[#DDA74F]/60'
          }`}
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Ministry Approvals</span>
            <div
              className={`p-2 rounded-xl transition-colors ${
                pendingMinistryCount > 0
                  ? 'bg-amber-200 text-amber-900'
                  : 'bg-stone-100 text-stone-700 group-hover:bg-[#0F172A] group-hover:text-[#DDA74F]'
              }`}
            >
              <UserCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
            {loading ? '—' : pendingMinistryCount}
          </div>
          <div className="text-[11px] text-stone-500 mt-1.5 flex items-center gap-1 font-medium">
            <span>{pendingMinistryCount > 0 ? 'Pending verification' : 'All verified'}</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Account Recovery */}
        <div
          onClick={onNavigateToRecovery}
          className={`p-5 rounded-2xl border transition-all cursor-pointer group ${
            pendingRecoveryCount > 0
              ? 'bg-rose-50/70 border-rose-200 shadow-xs'
              : 'bg-white border-stone-200/80 shadow-xs hover:shadow-md hover:border-[#DDA74F]/60'
          }`}
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Account Recovery</span>
            <div
              className={`p-2 rounded-xl transition-colors ${
                pendingRecoveryCount > 0
                  ? 'bg-rose-200 text-rose-900'
                  : 'bg-stone-100 text-stone-700 group-hover:bg-[#0F172A] group-hover:text-[#DDA74F]'
              }`}
            >
              <KeyRound className="w-4 h-4" />
            </div>
          </div>
          <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
            {loading ? '—' : pendingRecoveryCount}
          </div>
          <div className="text-[11px] text-stone-500 mt-1.5 flex items-center gap-1 font-medium">
            <span>{pendingRecoveryCount > 0 ? 'Password resets needed' : 'All resolved'}</span>
            <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </div>

        {/* Admin Requests */}
        {onNavigateToAdminManagement && <div
          onClick={onNavigateToAdminManagement}
          className={`p-5 rounded-2xl border transition-all cursor-pointer group col-span-2 lg:col-span-2 ${
            pendingAdminCount > 0
              ? 'bg-purple-50/70 border-purple-200 shadow-xs'
              : 'bg-white border-stone-200/80 shadow-xs hover:shadow-md hover:border-purple-300'
          }`}
        >
          <div className="flex items-center justify-between text-stone-500 mb-3">
            <span className="text-[11px] font-bold uppercase tracking-wider">Admin Governance & Requests</span>
            <div
              className={`p-2 rounded-xl transition-colors ${
                pendingAdminCount > 0
                  ? 'bg-purple-200 text-purple-900'
                  : 'bg-purple-50 text-purple-700 group-hover:bg-purple-700 group-hover:text-white'
              }`}
            >
              <ShieldCheck className="w-4 h-4" />
            </div>
          </div>
          <div className="flex items-baseline gap-3">
            <div className="text-2xl sm:text-3xl font-bold font-serif text-slate-900">
              {loading ? '—' : pendingAdminCount}
            </div>
            <div className="text-xs text-stone-500 font-medium">
              {pendingAdminCount > 0
                ? 'Administrator access application(s) awaiting Super Admin decision'
                : 'No pending administrator access requests — system roles healthy'}
            </div>
          </div>
        </div>}
      </div>

      {/* Main Content Grid: Recent Announcements + Audit Feed */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6">
        {/* Left 2 Cols: Live Announcements Management */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-bold text-slate-900">Recent Announcements</h2>
              <p className="text-xs text-stone-500">Quick publish, pin, or edit website & app broadcasts</p>
            </div>
            <button
              onClick={onNavigateToAnnouncements}
              className="text-xs font-bold text-[#9E7634] hover:text-[#7A5922] flex items-center gap-1 cursor-pointer"
            >
              <span>View All ({stats.totalAnnouncements})</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs divide-y divide-stone-100 overflow-hidden">
            {loading ? (
              <div className="p-8 text-center text-xs text-stone-500">
                <div className="w-6 h-6 border-2 border-[#C5A46D] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                Loading announcements...
              </div>
            ) : recentAnnouncements.length === 0 ? (
              <div className="p-10 text-center space-y-3">
                <Megaphone className="w-10 h-10 text-stone-300 mx-auto" />
                <div className="text-sm font-semibold text-slate-900">No announcements yet</div>
                <p className="text-xs text-stone-500 max-w-sm mx-auto">
                  Publish your first church announcement with an optional cover image.
                </p>
                <button
                  onClick={onOpenCreateModal}
                  className="px-4 py-2 bg-[#0F172A] text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer"
                >
                  Create Announcement
                </button>
              </div>
            ) : (
              recentAnnouncements.map((item) => {
                const isPublished = item.status === 'published';
                const hasCover = !!(item.image_url || item.cover_image);

                return (
                  <div
                    key={item.id}
                    className="p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4 hover:bg-stone-50/80 transition-colors"
                  >
                    <div className="flex items-start gap-4 flex-1 min-w-0">
                      <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-xl bg-stone-100 border border-stone-200 shrink-0 overflow-hidden flex items-center justify-center">
                        {hasCover ? (
                          <img
                            src={item.image_url || item.cover_image}
                            alt={item.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <Megaphone className="w-6 h-6 text-stone-400" />
                        )}
                      </div>

                      <div className="space-y-1 min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                              isPublished
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border border-amber-200'
                            }`}
                          >
                            {isPublished ? (
                              <CheckCircle2 className="w-2.5 h-2.5" />
                            ) : (
                              <Clock className="w-2.5 h-2.5" />
                            )}
                            {item.status}
                          </span>

                          <span className="text-[10px] font-semibold text-slate-700 bg-stone-100 px-2 py-0.5 rounded-full">
                            {item.category}
                          </span>

                          {item.priority === 'pinned' && (
                            <span className="text-[10px] font-bold text-purple-700 bg-purple-50 px-2 py-0.5 rounded-full border border-purple-200">
                              Pinned
                            </span>
                          )}
                        </div>

                        <h3 className="font-semibold text-sm text-slate-900 truncate">
                          {item.title}
                        </h3>

                        <p className="text-xs text-stone-500 line-clamp-1">
                          {item.description || item.content}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                      <button
                        onClick={() => handleTogglePin(item)}
                        className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                          item.priority === 'pinned'
                            ? 'bg-purple-100 text-purple-700 border-purple-300 hover:bg-purple-200'
                            : 'text-stone-500 hover:text-slate-900 hover:bg-stone-100 border-stone-200'
                        }`}
                        title={item.priority === 'pinned' ? 'Unpin from Top' : 'Pin to Top'}
                      >
                        {item.priority === 'pinned' ? (
                          <PinOff className="w-4 h-4 text-purple-700" />
                        ) : (
                          <Pin className="w-4 h-4" />
                        )}
                      </button>

                      <button
                        onClick={() => handleToggleStatus(item)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all border cursor-pointer ${
                          isPublished
                            ? 'bg-white hover:bg-amber-50 text-stone-600 hover:text-amber-700 border-stone-200'
                            : 'bg-emerald-600 hover:bg-emerald-700 text-white border-emerald-600 shadow-xs'
                        }`}
                      >
                        {isPublished ? 'Set to Draft' : 'Publish Now'}
                      </button>

                      <button
                        onClick={() => onEditAnnouncement(item)}
                        className="p-1.5 rounded-lg text-stone-500 hover:text-slate-900 hover:bg-stone-100 border border-stone-200 cursor-pointer"
                        title="Edit Announcement"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Col: Audit Feed */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-serif text-lg font-bold text-slate-900">Recent Audit Logs</h2>
              <p className="text-xs text-stone-500">Latest moderation & CMS actions</p>
            </div>
            <button
              onClick={onNavigateToAudit}
              className="text-xs font-bold text-[#9E7634] hover:text-[#7A5922] flex items-center gap-1 cursor-pointer"
            >
              <span>View Trail</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="bg-white rounded-2xl border border-stone-200/80 shadow-xs p-4 sm:p-5 space-y-3.5">
            {recentLogs.length === 0 ? (
              <div className="text-center py-6 text-xs text-stone-500">
                No recent activity logged.
              </div>
            ) : (
              recentLogs.map((log) => {
                const timeAgo = new Date(log.created_at).toLocaleTimeString([], {
                  hour: '2-digit',
                  minute: '2-digit'
                });
                const dateStr = new Date(log.created_at).toLocaleDateString([], {
                  month: 'short',
                  day: 'numeric'
                });

                return (
                  <div
                    key={log.id}
                    className="flex items-start gap-3 text-xs pb-3 border-b border-stone-100 last:border-0 last:pb-0"
                  >
                    <div className="w-7 h-7 rounded-lg bg-stone-100 border border-stone-200 text-slate-700 flex items-center justify-center shrink-0 mt-0.5">
                      <FileText className="w-3.5 h-3.5 text-[#9E7634]" />
                    </div>
                    <div className="flex-1 min-w-0">
                      <div className="font-semibold text-slate-900 line-clamp-2">{log.details}</div>
                      <div className="text-[11px] text-stone-400 flex items-center justify-between mt-0.5">
                        <span>by {log.performed_by_name}</span>
                        <span>
                          {dateStr} &bull; {timeAgo}
                        </span>
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>

          {/* Governance Tip Card */}
          <div className="p-4 rounded-2xl bg-gradient-to-br from-[#0F172A] to-[#1E293B] text-white border border-[#DDA74F]/25 space-y-2 shadow-sm">
            <div className="flex items-center gap-2 font-serif font-bold text-xs text-[#F4C978]">
              <ShieldCheck className="w-4 h-4" />
              <span>Real-Time Cloud Enforcement</span>
            </div>
            <p className="text-[11px] text-slate-300 leading-relaxed">
              Member restrictions and account deletions synchronize immediately across the Church Feed, Prayer Chain, and Messenger rooms via Supabase.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
