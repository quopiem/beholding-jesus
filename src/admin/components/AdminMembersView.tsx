import React, { useState, useEffect, useMemo } from 'react';
import {
  Users,
  Search,
  ShieldCheck,
  Mail,
  UserCheck,
  Trash2,
  Clock,
  ShieldOff,
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  X,
  MessageSquareOff,
  FileX2,
  Ban,
  Unlock,
  Shield
} from 'lucide-react';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AdminService, DESIGNATED_SUPER_ADMIN_ID, DESIGNATED_SUPER_ADMIN_USERNAME } from '../../services/adminService';
import { AdminAuthService } from '../services/adminAuthService';
import { AdminAnnouncementService } from '../services/adminAnnouncementService';
import { MemberModerationService } from '../../services/memberModerationService';
import { MemberRestriction, RestrictionScope, UserProfile } from '../../types';

interface MemberRow {
  id: string;
  name: string;
  username: string;
  email: string;
  role: string;
  role_title?: string;
  avatar?: string;
  created_at?: string;
  restriction?: MemberRestriction | null;
}

interface AdminMembersViewProps {
  currentActor?: UserProfile | null;
}

const DURATION_PRESETS: { label: string; value: number; unit: 'hours' | 'days' }[] = [
  { label: '1 Hour', value: 1, unit: 'hours' },
  { label: '6 Hours', value: 6, unit: 'hours' },
  { label: '12 Hours', value: 12, unit: 'hours' },
  { label: '1 Day', value: 1, unit: 'days' },
  { label: '3 Days', value: 3, unit: 'days' },
  { label: '7 Days', value: 7, unit: 'days' },
  { label: '14 Days', value: 14, unit: 'days' },
  { label: '30 Days', value: 30, unit: 'days' }
];

const REASON_SUGGESTIONS = [
  'Spamming or repetitive messages',
  'Inappropriate or unwholesome language',
  'Cool-down period for fellowship harmony',
  'Off-topic or disruptive posting'
];

export const AdminMembersView: React.FC<AdminMembersViewProps> = ({ currentActor }) => {
  const [members, setMembers] = useState<MemberRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [syncFailed, setSyncFailed] = useState(false);
  const [changingRole, setChangingRole] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [filterMode, setFilterMode] = useState<'all' | 'active' | 'restricted' | 'admins' | 'ministry'>('all');
  const [toast, setToast] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  // Restrict modal state
  const [restrictTarget, setRestrictTarget] = useState<MemberRow | null>(null);
  const [durationValue, setDurationValue] = useState<number>(1);
  const [durationUnit, setDurationUnit] = useState<'hours' | 'days'>('days');
  const [restrictScope, setRestrictScope] = useState<RestrictionScope>('all');
  const [restrictReason, setRestrictReason] = useState('');
  const [submittingRestrict, setSubmittingRestrict] = useState(false);

  // Delete modal state
  const [deleteTarget, setDeleteTarget] = useState<MemberRow | null>(null);
  const [deleteConfirmInput, setDeleteConfirmInput] = useState('');
  const [submittingDelete, setSubmittingDelete] = useState(false);

  const actor = useMemo(() => {
    if (currentActor) return currentActor;
    const adminSess = AdminAuthService.getCurrentAdmin();
    if (adminSess) {
      return {
        id: adminSess.id,
        name: adminSess.name,
        username: adminSess.username,
        email: adminSess.email,
        role: adminSess.role,
        roleTitle: adminSess.role_title,
        avatar: adminSess.avatar || '/icons/church-logo.png'
      } as UserProfile;
    }
    return ChurchDataStore.getCurrentUser();
  }, [currentActor]);

  const showToast = (type: 'success' | 'error', message: string) => {
    setToast({ type, message });
    setTimeout(() => setToast(null), 4500);
  };

  const mapUserToRow = (u: {
    id: string;
    name: string;
    username?: string;
    email: string;
    role: string;
    role_title?: string;
    roleTitle?: string;
    avatar?: string;
    created_at?: string;
    joinedDate?: string;
  }): MemberRow => {
    const uname = u.username || u.name.toLowerCase().replace(/[^a-z0-9]/g, '');
    const activeRes = MemberModerationService.getActiveRestriction(u.id, 'all', uname);
    return {
      id: u.id,
      name: u.name,
      username: uname,
      email: u.email,
      role: u.role,
      role_title: u.role_title || u.roleTitle || 'Church Member',
      avatar: u.avatar,
      created_at: u.created_at || u.joinedDate,
      restriction: activeRes
    };
  };

  const syncInProgress = React.useRef(false);
  const fetchMembers = async (silent = false) => {
    if (syncInProgress.current) return;
    syncInProgress.current = true;
    if (!silent) setLoading(true);
    setSyncing(true);
    try {
      const users = await ChurchDataStore.fetchUsersFromCloud(true, true);
      setMembers(users.map(mapUserToRow).reverse());
      setSyncFailed(false);
    } catch {
      setSyncFailed(true);
    } finally {
      syncInProgress.current = false;
      setLoading(false);
      setSyncing(false);
    }
  };

  useEffect(() => {
    void fetchMembers();
    const refresh = () => {
      if (!document.hidden) void fetchMembers(true);
    };
    const updateRestrictions = () => {
      setMembers(prev => prev
        .filter(m => !MemberModerationService.isMemberDeleted(m.id, m.username))
        .map(mapUserToRow));
    };
    const unsubscribe = MemberModerationService.subscribeToRestrictions(updateRestrictions);
    const timer = window.setInterval(refresh, 60000);
    window.addEventListener('focus', refresh);
    window.addEventListener('bjc_member_restrictions_change', updateRestrictions);
    return () => {
      unsubscribe();
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      window.removeEventListener('bjc_member_restrictions_change', updateRestrictions);
    };
  }, []);

  const isDesignatedSuperAdminRow = (m: MemberRow) =>
    m.id === DESIGNATED_SUPER_ADMIN_ID ||
    m.username?.toLowerCase() === DESIGNATED_SUPER_ADMIN_USERNAME ||
    m.role === 'super_admin';

  const canModerateMember = (m: MemberRow) => {
    if (!actor) return false;
    if (isDesignatedSuperAdminRow(m)) return false;
    if (m.id === actor.id) return false;
    const targetIsAdmin = m.role === 'church_admin' || m.role === 'admin' || m.role === 'pastor';
    if (targetIsAdmin && !AdminService.isSuperAdmin(actor)) return false;
    return AdminService.canAccessAdminDashboard(actor);
  };

  const renderAdminAction = (member: MemberRow) => {
    if (syncFailed || !actor || !AdminService.isSuperAdmin(actor) || !canModerateMember(member)) return null;
    const remove = ['church_admin', 'admin'].includes(member.role);
    const label = remove ? 'Remove Admin' : 'Make Admin';
    const changeRole = async () => {
      const question = remove
        ? `Remove admin access for ${member.name} (@${member.username}) and return them to Church Member?`
        : `Make ${member.name} (@${member.username}) a Church Admin? This replaces their current role and gives them access to manage members and church content.`;
      if (!window.confirm(question)) return;
      setChangingRole(member.id);
      try {
        const result = remove
          ? await AdminService.removeAdminRole(member.id, actor)
          : await AdminService.promoteMember(member.id, actor);
        if (result.success) {
          const message = remove
            ? `Removed admin access for @${member.username}.`
            : `@${member.username} is now a Church Admin.`;
          await AdminAnnouncementService.logActivity(remove ? 'REMOVE_ADMIN_ROLE' : 'PROMOTE_ADMIN', message, member.id);
          showToast('success', message);
        } else {
          showToast('error', result.error || 'Could not change role.');
        }
        await fetchMembers(true);
      } finally {
        setChangingRole(null);
      }
    };
    return (
      <button type="button" onClick={changeRole} disabled={syncing || Boolean(changingRole)}
        className="inline-flex items-center justify-center gap-1 rounded-lg px-3 py-2 bg-purple-100 text-purple-800 dark:bg-purple-950 dark:text-purple-200 text-xs font-bold whitespace-nowrap disabled:opacity-50">
        <ShieldCheck className="w-4 h-4" />
        {changingRole === member.id ? 'Saving...' : label}
      </button>
    );
  };

  const openRestrictModal = (m: MemberRow) => {
    setRestrictTarget(m);
    if (m.restriction) {
      const diffHrs = Math.max(
        1,
        Math.ceil((new Date(m.restriction.restrictedUntil).getTime() - Date.now()) / 3600000)
      );
      if (diffHrs >= 24 && diffHrs % 24 === 0) {
        setDurationValue(diffHrs / 24);
        setDurationUnit('days');
      } else {
        setDurationValue(diffHrs);
        setDurationUnit('hours');
      }
      setRestrictScope(m.restriction.scope || 'all');
      setRestrictReason(m.restriction.reason || '');
    } else {
      setDurationValue(1);
      setDurationUnit('days');
      setRestrictScope('all');
      setRestrictReason('');
    }
  };

  const previewUntilDate = useMemo(() => {
    const val = Math.max(1, Number(durationValue) || 1);
    const ms = durationUnit === 'days' ? val * 86400000 : val * 3600000;
    return new Date(Date.now() + ms).toLocaleString([], {
      weekday: 'short',
      month: 'short',
      day: 'numeric',
      year: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });
  }, [durationValue, durationUnit]);

  const handleConfirmRestrict = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!restrictTarget || !actor) return;
    setSubmittingRestrict(true);

    try {
      const res = await MemberModerationService.restrictMember({
        targetUser: {
          id: restrictTarget.id,
          name: restrictTarget.name,
          username: restrictTarget.username,
          role: restrictTarget.role
        },
        durationValue: Math.max(1, Number(durationValue) || 1),
        unit: durationUnit,
        scope: restrictScope,
        reason: restrictReason,
        actor: {
          id: actor.id,
          name: actor.name,
          role: actor.role
        }
      });

      if (!res.success || !res.restriction) {
        showToast('error', res.error || 'Failed to apply restriction.');
        return;
      }

      const scopeLabel =
        restrictScope === 'all'
          ? 'messaging & posting'
          : restrictScope === 'post'
          ? 'posting & commenting'
          : 'messaging';

      const durationText = `${durationValue} ${durationUnit === 'days' ? (durationValue === 1 ? 'day' : 'days') : (durationValue === 1 ? 'hour' : 'hours')}`;

      await Promise.all([
        AdminService.recordAuditLog({
          action: 'RESTRICT_MEMBER',
          performedBy: actor.id,
          performedByName: actor.name,
          performedByRole: actor.role,
          targetUserId: restrictTarget.id,
          targetUserName: restrictTarget.name,
          targetUserEmail: restrictTarget.email,
          details: `Restricted @${restrictTarget.username} from ${scopeLabel} for ${durationText}. Reason: ${res.restriction.reason}`
        }),
        AdminAnnouncementService.logActivity(
          'RESTRICT_MEMBER',
          `Restricted ${restrictTarget.name} (@${restrictTarget.username}) from ${scopeLabel} for ${durationText}`,
          restrictTarget.id
        )
      ]);

      showToast(
        'success',
        `${restrictTarget.name} restricted from ${scopeLabel} for ${durationText}.`
      );
      setRestrictTarget(null);
      await fetchMembers(true);
    } finally {
      setSubmittingRestrict(false);
    }
  };

  const handleLiftRestriction = async (member: MemberRow) => {
    if (!actor) return;
    const res = await MemberModerationService.liftRestriction(member.id, member.username);
    if (res.success) {
      await Promise.all([
        AdminService.recordAuditLog({
          action: 'LIFT_MEMBER_RESTRICTION',
          performedBy: actor.id,
          performedByName: actor.name,
          performedByRole: actor.role,
          targetUserId: member.id,
          targetUserName: member.name,
          targetUserEmail: member.email,
          details: `Lifted posting/messaging restriction for ${member.name} (@${member.username}).`
        }),
        AdminAnnouncementService.logActivity(
          'LIFT_MEMBER_RESTRICTION',
          `Lifted restriction for ${member.name} (@${member.username})`,
          member.id
        )
      ]);
      showToast('success', `Restriction lifted for ${member.name}. Full privileges restored.`);
      if (restrictTarget?.id === member.id) {
        setRestrictTarget(null);
      }
      await fetchMembers(true);
    } else {
      showToast('error', res.error || 'Could not lift restriction.');
    }
  };

  const handleConfirmDelete = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deleteTarget || !actor) return;

    const cleanInput = deleteConfirmInput.trim().replace(/^@/, '').toLowerCase();
    const expected = deleteTarget.username.toLowerCase();

    if (cleanInput !== expected && cleanInput !== 'delete') {
      showToast('error', `Please type "${deleteTarget.username}" to confirm deletion.`);
      return;
    }

    setSubmittingDelete(true);
    try {
      const ok = await ChurchDataStore.deleteUser(deleteTarget.id, actor.name);
      if (!ok) {
        showToast('error', 'Unable to delete this protected account.');
        return;
      }

      await Promise.all([
        AdminService.recordAuditLog({
          action: 'DELETE_MEMBER_ACCOUNT',
          performedBy: actor.id,
          performedByName: actor.name,
          performedByRole: actor.role,
          targetUserId: deleteTarget.id,
          targetUserName: deleteTarget.name,
          targetUserEmail: deleteTarget.email,
          details: `Permanently deleted member account for ${deleteTarget.name} (@${deleteTarget.username}).`
        }),
        AdminAnnouncementService.logActivity(
          'DELETE_MEMBER_ACCOUNT',
          `Permanently deleted account for ${deleteTarget.name} (@${deleteTarget.username})`,
          deleteTarget.id
        )
      ]);

      showToast('success', `Account for "${deleteTarget.name}" has been permanently deleted.`);
      setDeleteTarget(null);
      setDeleteConfirmInput('');
      await fetchMembers(true);
    } finally {
      setSubmittingDelete(false);
    }
  };

  const restrictedCount = members.filter((m) => Boolean(m.restriction)).length;
  const adminCount = members.filter((m) =>
    ['super_admin', 'church_admin', 'admin', 'pastor'].includes(m.role)
  ).length;
  const ministryCount = members.filter((m) =>
    ['ministry_leader', 'ministry_member'].includes(m.role)
  ).length;

  const filtered = members.filter((m) => {
    const q = searchQuery.trim().replace(/^@/, '').toLowerCase();
    const matchesSearch =
      !q ||
      m.name.toLowerCase().includes(q) ||
      m.username.toLowerCase().includes(q) ||
      m.email.toLowerCase().includes(q) ||
      m.role.replaceAll('_', ' ').includes(q) ||
      (m.role_title && m.role_title.toLowerCase().includes(q));

    if (!matchesSearch) return false;
    if (filterMode === 'restricted') return Boolean(m.restriction);
    if (filterMode === 'active') return !m.restriction;
    if (filterMode === 'admins') {
      return ['super_admin', 'church_admin', 'admin', 'pastor'].includes(m.role);
    }
    if (filterMode === 'ministry') {
      return ['ministry_leader', 'ministry_member'].includes(m.role);
    }
    return true;
  });

  const renderRoleBadge = (member: MemberRow) => {
    if (member.role === 'super_admin') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-[#0F172A] text-[#F4C978] border border-[#DDA74F]/40">
          <ShieldCheck className="w-3 h-3" />
          Super Admin
        </span>
      );
    }
    if (member.role === 'church_admin' || member.role === 'admin') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-purple-100 dark:bg-purple-950/60 text-purple-800 dark:text-purple-300 border border-purple-200 dark:border-purple-800">
          <Shield className="w-3 h-3" />
          Church Admin
        </span>
      );
    }
    if (member.role === 'pastor') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800">
          Pastor
        </span>
      );
    }
    if (member.role === 'ministry_leader' || member.role === 'ministry_member') {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-sky-50 dark:bg-sky-950/50 text-sky-800 dark:text-sky-300 border border-sky-200 dark:border-sky-800">
          <UserCheck className="w-3 h-3" />
          {member.role === 'ministry_leader' ? 'Ministry Leader' : 'Ministry Team'}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-stone-300 border border-stone-200 dark:border-slate-700">
        Member
      </span>
    );
  };

  const renderModerationBadge = (member: MemberRow) => {
    if (!member.restriction) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
          <CheckCircle2 className="w-3 h-3" />
          Active
        </span>
      );
    }

    const remaining = MemberModerationService.formatRemainingTime(member.restriction.restrictedUntil);
    const scopeText =
      member.restriction.scope === 'all'
        ? 'No Msg & Post'
        : member.restriction.scope === 'post'
        ? 'No Posting'
        : 'No Messaging';

    return (
      <div className="space-y-1">
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider bg-rose-50 dark:bg-rose-950/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 whitespace-nowrap">
          <Clock className="w-3 h-3 shrink-0" />
          Restricted • {remaining}
        </span>
        <div className="text-[10px] text-rose-600 dark:text-rose-400 font-semibold whitespace-nowrap">
          {scopeText}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Toast Notification */}
      {toast && (
        <div
          className={`fixed bottom-5 right-5 z-[1200] max-w-md p-4 rounded-2xl shadow-2xl border flex items-center gap-3 text-xs font-semibold animate-in fade-in slide-in-from-bottom-4 ${
            toast.type === 'success'
              ? 'bg-emerald-950 text-emerald-100 border-emerald-700'
              : 'bg-rose-950 text-rose-100 border-rose-700'
          }`}
        >
          {toast.type === 'success' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-400 shrink-0" />
          ) : (
            <AlertTriangle className="w-5 h-5 text-rose-400 shrink-0" />
          )}
          <span className="flex-1">{toast.message}</span>
          <button onClick={() => setToast(null)} className="text-white/60 hover:text-white cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2.5">
            <h1 className="font-serif text-2xl font-bold text-slate-900 dark:text-white">
              Church Members & Moderation
            </h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-bold bg-[#0F172A] text-[#F4C978] border border-[#DDA74F]/30">
              {members.length} Registered
            </span>
          </div>
          <p className="text-xs text-stone-500 dark:text-slate-400 mt-1">
            View member accounts, apply timed posting/messaging restrictions (hours or days), or permanently remove accounts.
          </p>
        </div>

        <button
          onClick={() => fetchMembers(true)}
          disabled={syncing}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white dark:bg-slate-800 border border-stone-200 dark:border-slate-700 hover:bg-stone-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-800 dark:text-white shadow-2xs self-start md:self-auto cursor-pointer disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 text-[#9E7634] ${syncing ? 'animate-spin' : ''}`} />
          <span>{syncing ? 'Syncing Cloud...' : 'Sync Members'}</span>
        </button>
      </div>

      {syncFailed && (
        <p role="alert" className="text-sm text-amber-700 dark:text-amber-300">
          Could not refresh members. {members.length > 0 && 'Showing the last synced list. '}Select Sync Members to retry.
        </p>
      )}
      {/* KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setFilterMode('all')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            filterMode === 'all'
              ? 'bg-[#0F172A] text-white border-[#DDA74F]/50 shadow-md'
              : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-800 hover:border-[#DDA74F]/50'
          }`}
        >
          <div className={`text-[10px] font-bold uppercase tracking-wider ${filterMode === 'all' ? 'text-[#F4C978]' : 'text-stone-500 dark:text-slate-400'}`}>
            Total Directory
          </div>
          <div className="text-2xl font-serif font-bold mt-1">{members.length}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterMode('admins')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            filterMode === 'admins'
              ? 'bg-purple-950 text-white border-purple-500 shadow-md'
              : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-800 hover:border-purple-400'
          }`}
        >
          <div className={`text-[10px] font-bold uppercase tracking-wider ${filterMode === 'admins' ? 'text-purple-200' : 'text-stone-500 dark:text-slate-400'}`}>
            Admins & Pastors
          </div>
          <div className="text-2xl font-serif font-bold mt-1">{adminCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterMode('ministry')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            filterMode === 'ministry'
              ? 'bg-sky-950 text-white border-sky-500 shadow-md'
              : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-800 hover:border-sky-400'
          }`}
        >
          <div className={`text-[10px] font-bold uppercase tracking-wider ${filterMode === 'ministry' ? 'text-sky-200' : 'text-stone-500 dark:text-slate-400'}`}>
            Ministry Team
          </div>
          <div className="text-2xl font-serif font-bold mt-1">{ministryCount}</div>
        </button>

        <button
          type="button"
          onClick={() => setFilterMode('restricted')}
          className={`text-left p-4 rounded-2xl border transition-all cursor-pointer ${
            filterMode === 'restricted'
              ? 'bg-rose-950 text-white border-rose-500 shadow-md'
              : restrictedCount > 0
              ? 'bg-rose-50/70 dark:bg-rose-950/30 border-rose-200 dark:border-rose-900 hover:border-rose-400'
              : 'bg-white dark:bg-slate-900 border-stone-200 dark:border-slate-800 hover:border-rose-300'
          }`}
        >
          <div className={`text-[10px] font-bold uppercase tracking-wider ${filterMode === 'restricted' ? 'text-rose-200' : 'text-rose-600 dark:text-rose-400'}`}>
            Currently Restricted
          </div>
          <div className="text-2xl font-serif font-bold mt-1">{restrictedCount}</div>
        </button>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white dark:bg-slate-900 p-4 rounded-2xl border border-stone-200/80 dark:border-slate-800 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex items-center gap-1.5 overflow-x-auto pb-1 lg:pb-0">
          {[
            { id: 'all', label: `All (${members.length})` },
            { id: 'active', label: `Active (${members.length - restrictedCount})` },
            { id: 'restricted', label: `Restricted (${restrictedCount})` },
            { id: 'admins', label: 'Admins & Pastors' },
            { id: 'ministry', label: 'Ministry Team' }
          ].map((tab) => {
            const active = filterMode === tab.id;
            return (
              <button
                key={tab.id}
                onClick={() => setFilterMode(tab.id as any)}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F172A] text-white dark:bg-[#DDA74F] dark:text-slate-950 shadow-xs'
                    : 'text-stone-600 dark:text-slate-300 hover:bg-stone-100 dark:hover:bg-slate-800'
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <div className="relative w-full lg:w-80">
          <div className="absolute inset-y-0 left-0 pl-3 flex items-center pointer-events-none text-stone-400">
            <Search className="w-3.5 h-3.5" />
          </div>
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Search by name, @username, email, or role..."
            className="w-full pl-9 pr-3 py-2 bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 rounded-xl text-xs text-slate-900 dark:text-white placeholder:text-stone-400 focus:outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
          />
        </div>
      </div>

      {/* Directory Content */}
      <div className="bg-white dark:bg-slate-900 rounded-2xl border border-stone-200/80 dark:border-slate-800 shadow-xs overflow-hidden">
        {loading ? (
          <div className="p-12 text-center text-xs text-stone-500 dark:text-slate-400">
            <div className="w-6 h-6 border-2 border-[#DDA74F] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
            Loading member directory...
          </div>
        ) : !members.length ? (
          <p className="p-8 text-center text-sm">{syncFailed ? 'Directory unavailable' : 'No registered members yet.'}</p>
        ) : filtered.length === 0 ? (
          <div className="p-12 text-center space-y-2">
            <Users className="w-9 h-9 text-stone-300 dark:text-slate-600 mx-auto" />
            <div className="text-sm font-semibold text-slate-800 dark:text-white">No members match your filter</div>
            <p className="text-xs text-stone-500 dark:text-slate-400">
              Try clearing your search query or switching tabs.
            </p>
          </div>
        ) : (
          <>
            {/* Desktop Table */}
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-stone-50 dark:bg-slate-800/70 border-b border-stone-200 dark:border-slate-800 text-stone-500 dark:text-slate-400 uppercase tracking-wider font-bold text-[10px]">
                  <tr>
                    <th className="py-3.5 px-4">Member</th>
                    <th className="py-3.5 px-4">Username & Email</th>
                    <th className="py-3.5 px-4">Role & Title</th>
                    <th className="py-3.5 px-4">Status</th>
                    <th className="py-3.5 px-4">Joined</th>
                    <th className="py-3.5 px-4 text-right">Moderation & Account Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100 dark:divide-slate-800">
                  {filtered.map((member) => {
                    const allowed = !syncFailed && canModerateMember(member);
                    const isSelf = actor?.id === member.id;
                    const isSuper = isDesignatedSuperAdminRow(member);

                    return (
                      <tr key={member.id} className="hover:bg-stone-50/70 dark:hover:bg-slate-800/40 transition-colors">
                        <td className="py-3.5 px-4">
                          <div className="flex items-center gap-3">
                            <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-slate-800 border border-[#DDA74F]/30 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-[#F4C978] overflow-hidden shrink-0">
                              {member.avatar ? (
                                <img src={member.avatar} alt={member.name} className="w-full h-full object-cover" />
                              ) : (
                                member.name.charAt(0)
                              )}
                            </div>
                            <div className="min-w-0">
                              <div className="font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                                <span className="truncate">{member.name}</span>
                                {isSelf && (
                                  <span className="text-[10px] px-1.5 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-stone-500 font-semibold">
                                    You
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-stone-400 font-mono truncate max-w-[170px]">
                                {member.id}
                              </div>
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="font-semibold text-slate-900 dark:text-white">@{member.username}</div>
                          <div className="text-[11px] text-stone-500 dark:text-slate-400 flex items-center gap-1 mt-0.5">
                            <Mail className="w-3 h-3 text-[#C5A46D] shrink-0" />
                            <span className="truncate max-w-[190px]">{member.email}</span>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          <div className="space-y-1">
                            {renderRoleBadge(member)}
                            <div className="text-[11px] text-stone-500 dark:text-slate-400">
                              {member.role_title || 'Church Member'}
                            </div>
                          </div>
                        </td>

                        <td className="py-3.5 px-4">
                          {renderModerationBadge(member)}
                        </td>

                        <td className="py-3.5 px-4 text-[11px] text-stone-500 dark:text-slate-400 whitespace-nowrap">
                          {member.created_at
                            ? new Date(member.created_at).toLocaleDateString([], {
                                month: 'short',
                                day: 'numeric',
                                year: 'numeric'
                              })
                            : 'Unknown'}
                        </td>

                        <td className="py-3.5 px-4 text-right">
                          {allowed ? (
                            <div className="inline-flex flex-wrap items-center justify-end gap-1.5">
                              {renderAdminAction(member)}
                              {member.restriction && (
                                <button
                                  type="button"
                                  onClick={() => handleLiftRestriction(member)}
                                  className="px-2.5 py-1.5 rounded-lg bg-emerald-50 hover:bg-emerald-100 dark:bg-emerald-950/50 dark:hover:bg-emerald-900/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-semibold text-[11px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                                  title="Lift restriction immediately"
                                >
                                  <Unlock className="w-3.5 h-3.5 shrink-0" />
                                  <span>Lift</span>
                                </button>
                              )}

                              <button
                                type="button"
                                onClick={() => openRestrictModal(member)}
                                className="px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 dark:bg-amber-950/50 dark:hover:bg-amber-900/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-semibold text-[11px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                                title={member.restriction ? 'Edit restriction duration/scope' : 'Restrict member from posting or messaging'}
                              >
                                <Clock className="w-3.5 h-3.5 shrink-0" />
                                <span>{member.restriction ? 'Edit Limit' : 'Restrict'}</span>
                              </button>

                              <button
                                type="button"
                                onClick={() => {
                                  setDeleteTarget(member);
                                  setDeleteConfirmInput('');
                                }}
                                className="px-2.5 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/50 dark:hover:bg-rose-900/60 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-semibold text-[11px] inline-flex items-center gap-1 transition cursor-pointer whitespace-nowrap"
                                title={`Delete ${member.name}'s account`}
                              >
                                <Trash2 className="w-3.5 h-3.5 shrink-0" />
                                <span>Delete</span>
                              </button>
                            </div>
                          ) : (
                            <span className="text-[11px] text-stone-400 italic">
                              {syncFailed ? 'Sync required' : isSuper ? 'Protected Super Admin' : isSelf ? 'Current Session' : 'Protected'}
                            </span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile & Tablet Cards */}
            <div className="md:hidden divide-y divide-stone-100 dark:divide-slate-800">
              {filtered.map((member) => {
                const allowed = !syncFailed && canModerateMember(member);
                const isSelf = actor?.id === member.id;
                const isSuper = isDesignatedSuperAdminRow(member);

                return (
                  <div key={member.id} className="p-4 space-y-3">
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0 max-w-full">
                        <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-slate-800 border border-[#DDA74F]/30 flex items-center justify-center font-bold text-xs text-slate-700 dark:text-[#F4C978] overflow-hidden shrink-0">
                          {member.avatar ? (
                            <img src={member.avatar} alt={member.name} className="w-full h-full object-cover" />
                          ) : (
                            member.name.charAt(0)
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                            {member.name}
                          </div>
                          <div className="text-xs text-stone-500 dark:text-slate-400 break-all">
                            @{member.username} • {member.email}
                          </div>
                        </div>
                      </div>
                      {renderRoleBadge(member)}
                    </div>

                    <div className="flex items-center justify-between gap-2 pt-1">
                      {renderModerationBadge(member)}
                      <span className="text-[11px] text-stone-400">
                        Joined{' '}
                        {member.created_at
                          ? new Date(member.created_at).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' })
                          : 'Unknown'}
                      </span>
                    </div>

                    {allowed ? (
                      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-stone-100 dark:border-slate-800">
                        {renderAdminAction(member)}
                        {member.restriction && (
                          <button
                            type="button"
                            onClick={() => handleLiftRestriction(member)}
                            className="flex-1 px-3 py-2 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                          >
                            <Unlock className="w-3.5 h-3.5" />
                            <span>Lift</span>
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => openRestrictModal(member)}
                          className="flex-1 px-3 py-2 rounded-xl bg-amber-50 dark:bg-amber-950/50 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Clock className="w-3.5 h-3.5" />
                          <span>{member.restriction ? 'Edit Limit' : 'Restrict'}</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setDeleteTarget(member);
                            setDeleteConfirmInput('');
                          }}
                          className="flex-1 px-3 py-2 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 border border-rose-200 dark:border-rose-800 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                          <span>Delete</span>
                        </button>
                      </div>
                    ) : (
                      <div className="text-[11px] text-stone-400 italic pt-1">
                        {syncFailed ? 'Sync required' : isSuper ? 'Protected Super Admin' : isSelf ? 'Current Session' : 'Protected Account'}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </>
        )}
      </div>

      {/* ============================================================== */}
      {/* MODAL 1: RESTRICT MEMBER (TIMED HOURS OR DAYS)                 */}
      {/* ============================================================== */}
      {restrictTarget && (
        <div
          className="fixed inset-0 z-[1100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setRestrictTarget(null)}
        >
          <div
            className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-stone-200 dark:border-slate-800 overflow-hidden max-h-[92dvh] flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div className="px-6 py-4 bg-[#0F172A] text-white flex items-center justify-between border-b border-white/10 shrink-0">
              <div className="flex items-center gap-3">
                <div className="w-9 h-9 rounded-xl bg-[#DDA74F]/20 text-[#F4C978] flex items-center justify-center border border-[#DDA74F]/30">
                  <ShieldOff className="w-4 h-4" />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base">Restrict Member Privileges</h3>
                  <p className="text-[11px] text-slate-300">
                    Temporarily suspend messaging or posting for hours or days
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setRestrictTarget(null)}
                className="p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmRestrict} className="p-6 space-y-5 overflow-y-auto">
              {/* Target Preview */}
              <div className="p-3.5 rounded-2xl bg-stone-50 dark:bg-slate-800/70 border border-stone-200 dark:border-slate-700 flex items-center justify-between gap-3">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="w-10 h-10 rounded-full bg-stone-200 dark:bg-slate-700 flex items-center justify-center font-bold text-xs overflow-hidden shrink-0">
                    {restrictTarget.avatar ? (
                      <img src={restrictTarget.avatar} alt={restrictTarget.name} className="w-full h-full object-cover" />
                    ) : (
                      restrictTarget.name.charAt(0)
                    )}
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm text-slate-900 dark:text-white truncate">
                      {restrictTarget.name}
                    </div>
                    <div className="text-xs text-stone-500 dark:text-slate-400 truncate">
                      @{restrictTarget.username} • {restrictTarget.role_title || 'Church Member'}
                    </div>
                  </div>
                </div>
                {restrictTarget.restriction && (
                  <button
                    type="button"
                    onClick={() => handleLiftRestriction(restrictTarget)}
                    className="px-3 py-1.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                  >
                    <Unlock className="w-3.5 h-3.5" />
                    <span>Lift Now</span>
                  </button>
                )}
              </div>

              {/* Quick Duration Presets */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  Quick Duration
                </label>
                <div className="grid grid-cols-4 gap-2">
                  {DURATION_PRESETS.map((preset) => {
                    const selected =
                      Number(durationValue) === preset.value && durationUnit === preset.unit;
                    return (
                      <button
                        key={preset.label}
                        type="button"
                        onClick={() => {
                          setDurationValue(preset.value);
                          setDurationUnit(preset.unit);
                        }}
                        className={`py-2 px-2 rounded-xl text-xs font-bold border transition-all cursor-pointer ${
                          selected
                            ? 'bg-[#0F172A] text-[#F4C978] border-[#DDA74F] shadow-sm'
                            : 'bg-stone-50 dark:bg-slate-800 text-slate-700 dark:text-slate-200 border-stone-200 dark:border-slate-700 hover:border-[#DDA74F]/60'
                        }`}
                      >
                        {preset.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Custom Duration */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  Custom Duration (Hours or Days)
                </label>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    min={1}
                    max={durationUnit === 'days' ? 365 : 8760}
                    value={durationValue}
                    onChange={(e) => setDurationValue(Math.max(1, parseInt(e.target.value || '1', 10)))}
                    required
                    className="w-28 px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-sm font-bold text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                  />
                  <div className="flex rounded-xl bg-stone-100 dark:bg-slate-800 p-1 border border-stone-200 dark:border-slate-700">
                    <button
                      type="button"
                      onClick={() => setDurationUnit('hours')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        durationUnit === 'hours'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      Hours
                    </button>
                    <button
                      type="button"
                      onClick={() => setDurationUnit('days')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-bold transition cursor-pointer ${
                        durationUnit === 'days'
                          ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-2xs'
                          : 'text-stone-500 dark:text-slate-400'
                      }`}
                    >
                      Days
                    </button>
                  </div>
                </div>
                <div className="text-[11px] text-amber-700 dark:text-amber-300 font-semibold flex items-center gap-1.5">
                  <Clock className="w-3.5 h-3.5" />
                  <span>Restriction expires automatically on {previewUntilDate}</span>
                </div>
              </div>

              {/* Scope Selector */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  What Should Be Restricted?
                </label>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  {[
                    {
                      id: 'all' as RestrictionScope,
                      label: 'Both Msg & Post',
                      desc: 'No chat, posts, or comments',
                      icon: <Ban className="w-4 h-4" />
                    },
                    {
                      id: 'post' as RestrictionScope,
                      label: 'Posting Only',
                      desc: 'No feed posts or comments',
                      icon: <FileX2 className="w-4 h-4" />
                    },
                    {
                      id: 'message' as RestrictionScope,
                      label: 'Messaging Only',
                      desc: 'No group or direct chats',
                      icon: <MessageSquareOff className="w-4 h-4" />
                    }
                  ].map((opt) => {
                    const active = restrictScope === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setRestrictScope(opt.id)}
                        className={`p-3 rounded-2xl border text-left transition-all cursor-pointer space-y-1 ${
                          active
                            ? 'bg-rose-50 dark:bg-rose-950/40 border-rose-400 text-rose-900 dark:text-rose-200 shadow-xs'
                            : 'bg-stone-50 dark:bg-slate-800 border-stone-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-stone-300'
                        }`}
                      >
                        <div className="flex items-center gap-1.5 font-bold text-xs">
                          {opt.icon}
                          <span>{opt.label}</span>
                        </div>
                        <div className="text-[10px] opacity-80">{opt.desc}</div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Reason */}
              <div className="space-y-2">
                <label className="block text-xs font-bold uppercase tracking-wider text-stone-500 dark:text-slate-400">
                  Reason / Pastoral Note (Shown to Member)
                </label>
                <textarea
                  rows={2}
                  value={restrictReason}
                  onChange={(e) => setRestrictReason(e.target.value)}
                  placeholder="Optional note explaining why the restriction was applied..."
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-[#DDA74F]/40"
                />
                <div className="flex flex-wrap gap-1.5">
                  {REASON_SUGGESTIONS.map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setRestrictReason(s)}
                      className="px-2.5 py-1 rounded-full bg-stone-100 dark:bg-slate-800 hover:bg-stone-200 dark:hover:bg-slate-700 text-[10px] font-semibold text-stone-600 dark:text-slate-300 cursor-pointer transition"
                    >
                      + {s}
                    </button>
                  ))}
                </div>
              </div>

              {/* Footer Actions */}
              <div className="flex items-center justify-end gap-2 pt-3 border-t border-stone-100 dark:border-slate-800">
                <button
                  type="button"
                  onClick={() => setRestrictTarget(null)}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={submittingRestrict}
                  className="px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold shadow-sm transition cursor-pointer disabled:opacity-50"
                >
                  {submittingRestrict ? 'Applying...' : 'Apply Restriction'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* MODAL 2: PERMANENT ACCOUNT DELETION CONFIRMATION               */}
      {/* ============================================================== */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[1100] bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setDeleteTarget(null)}
        >
          <div
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-2xl border border-rose-200 dark:border-rose-900 overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-6 py-4 bg-rose-700 text-white flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <Trash2 className="w-5 h-5" />
                <h3 className="font-serif font-bold text-base">Delete Member Account</h3>
              </div>
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                className="p-1 rounded-lg text-white/80 hover:text-white cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={handleConfirmDelete} className="p-6 space-y-4">
              <div className="p-3.5 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 space-y-1">
                <div className="font-bold text-sm text-rose-950 dark:text-rose-100">
                  {deleteTarget.name} (@{deleteTarget.username})
                </div>
                <div className="text-xs text-rose-700 dark:text-rose-300">{deleteTarget.email}</div>
              </div>

              <p className="text-xs text-stone-600 dark:text-slate-300 leading-relaxed">
                This will permanently remove this member&apos;s login account and revoke their access to the church app immediately. Shared church history will stay safely preserved.
              </p>

              <div className="space-y-1.5">
                <label className="block text-xs font-bold text-slate-800 dark:text-slate-200">
                  Type <code className="px-1.5 py-0.5 rounded bg-stone-100 dark:bg-slate-800 text-rose-700 dark:text-rose-300">{deleteTarget.username}</code> to confirm:
                </label>
                <input
                  type="text"
                  value={deleteConfirmInput}
                  onChange={(e) => setDeleteConfirmInput(e.target.value)}
                  placeholder={deleteTarget.username}
                  autoFocus
                  className="w-full px-3.5 py-2.5 rounded-xl bg-stone-50 dark:bg-slate-800 border border-stone-200 dark:border-slate-700 text-xs font-mono text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-rose-500/40"
                />
              </div>

              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setDeleteTarget(null)}
                  className="px-4 py-2 rounded-xl bg-stone-100 dark:bg-slate-800 text-stone-700 dark:text-slate-300 text-xs font-bold cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={
                    submittingDelete ||
                    (deleteConfirmInput.trim().replace(/^@/, '').toLowerCase() !==
                      deleteTarget.username.toLowerCase() &&
                      deleteConfirmInput.trim().toLowerCase() !== 'delete')
                  }
                  className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 disabled:opacity-40 text-white text-xs font-bold shadow-sm transition cursor-pointer"
                >
                  {submittingDelete ? 'Deleting...' : 'Permanently Delete'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
};
