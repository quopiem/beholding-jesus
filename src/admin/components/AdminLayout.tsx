import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Megaphone,
  Users,
  FileText,
  LogOut,
  ExternalLink,
  Database,
  Menu,
  X,
  ShieldCheck,
  Calendar,
  UserCheck,
  KeyRound,
  Link2,
  Check
} from 'lucide-react';
import { ChurchBrand } from './ChurchBrand';
import { AdminUser } from '../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AuthService } from '../../services/authService';
import { AdminService } from '../../services/adminService';

export type AdminViewType =
  | 'dashboard'
  | 'admin_management'
  | 'events'
  | 'announcements'
  | 'members'
  | 'requests'
  | 'recovery'
  | 'audit'
  | 'publishing'
  | 'setup';

interface AdminLayoutProps {
  currentAdmin: AdminUser;
  currentView: AdminViewType;
  onSelectView: (view: AdminViewType) => void;
  onLogout: () => void;
  onGoToMemberApp: () => void;
  children: React.ReactNode;
}

interface NavItem {
  id: AdminViewType;
  label: string;
  icon: React.ReactNode;
  badge?: number;
}

export const AdminLayout: React.FC<AdminLayoutProps> = ({
  currentAdmin,
  currentView,
  onSelectView,
  onLogout,
  onGoToMemberApp,
  children
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [pendingMinistryCount, setPendingMinistryCount] = useState(0);
  const [pendingRecoveryCount, setPendingRecoveryCount] = useState(0);
  const [pendingAdminCount, setPendingAdminCount] = useState(0);

  const isSuperAdmin = currentAdmin.role === 'super_admin';

  const updateCounts = async () => {
    try {
      const [joins, recs, adminReqs] = await Promise.all([
        ChurchDataStore.fetchJoinRequestsFromCloud(),
        AuthService.fetchRecoveryRequestsFromCloud(),
        isSuperAdmin ? AdminService.fetchAdminRequestsFromCloud() : [],
      ]);
      const pendingReg = ChurchDataStore.getPendingMinistryRegistrations().length;
      const pendingJoin = joins ? joins.filter((j) => j.status === 'pending').length : 0;
      setPendingMinistryCount(pendingReg + pendingJoin);

      const pendingRec = recs ? recs.filter((r) => r.status === 'pending').length : 0;
      setPendingRecoveryCount(pendingRec);

      const pendingAdmin = adminReqs ? adminReqs.filter((r) => r.status === 'pending').length : 0;
      setPendingAdminCount(pendingAdmin);

    } catch {
      refreshLocalCounts();
    }
  };

  // Cloud fetches emit their own change events, including for empty lists.
  // Re-read the cache here so an empty inbox cannot trigger a fetch loop.
  const refreshLocalCounts = () => {
    const pendingReg = ChurchDataStore.getPendingMinistryRegistrations().length;
    const pendingJoin = ChurchDataStore.getJoinRequests().filter(j => j.status === 'pending').length;
    setPendingMinistryCount(pendingReg + pendingJoin);
    setPendingRecoveryCount(AuthService.getRecoveryRequests().filter(r => r.status === 'pending').length);
    setPendingAdminCount(AdminService.getAdminRequests().filter(r => r.status === 'pending').length);
  };

  useEffect(() => {
    updateCounts();
    const interval = setInterval(updateCounts, 120000);

    const handleSync = refreshLocalCounts;
    window.addEventListener('bjc_join_requests_change', handleSync);
    window.addEventListener('bjc_recovery_change', handleSync);
    window.addEventListener('bjc_admin_requests_change', handleSync);
    window.addEventListener('bjc_users_change', handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener('bjc_join_requests_change', handleSync);
      window.removeEventListener('bjc_recovery_change', handleSync);
      window.removeEventListener('bjc_admin_requests_change', handleSync);
      window.removeEventListener('bjc_users_change', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'manual'>('idle');
  const adminUrl = window.location.origin + window.location.pathname;
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(adminUrl);
      setCopyState('copied');
      window.setTimeout(() => setCopyState('idle'), 2500);
    } catch {
      setCopyState('manual');
    }
  };

  const sections: { title: string; items: NavItem[] }[] = [
    { title: '', items: [
      { id: 'dashboard', label: 'Overview', icon: <LayoutDashboard /> }
    ] },
    { title: 'People', items: [
      { id: 'members', label: 'Church Members', icon: <Users /> },
      { id: 'requests', label: 'Ministry Approvals', icon: <UserCheck />, badge: pendingMinistryCount },
      ...(isSuperAdmin ? [{ id: 'admin_management' as const, label: 'Admin Management', icon: <ShieldCheck />, badge: pendingAdminCount }] : []),
      { id: 'recovery', label: 'Account Recovery', icon: <KeyRound />, badge: pendingRecoveryCount }
    ] },
    { title: 'Church life', items: [
      { id: 'events', label: 'Events', icon: <Calendar /> },
      { id: 'publishing', label: 'Website & Care', icon: <ExternalLink /> },
      { id: 'announcements', label: 'Announcements', icon: <Megaphone /> }
    ] },
    { title: 'System', items: [
      { id: 'audit', label: 'Activity Log', icon: <FileText /> },
      { id: 'setup', label: 'Site Setup', icon: <Database /> }
    ] }
  ];
  const active = sections.flatMap(s => s.items).find(item => item.id === currentView);
  const navigate = (id: AdminViewType) => {
    onSelectView(id);
    setMobileMenuOpen(false);
  };

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: 'instant' });
    document.title = (active?.label || 'Overview') + ' · BJC Admin';
  }, [currentView, active?.label]);

  const drawer = React.useRef<HTMLDialogElement>(null);
  useEffect(() => {
    if (!mobileMenuOpen) return;
    const dialog = drawer.current!;
    const desktop = window.matchMedia('(min-width: 1024px)');
    const dismiss = () => setMobileMenuOpen(false);
    dialog.showModal();
    desktop.addEventListener('change', dismiss);
    return () => {
      dialog.close();
      desktop.removeEventListener('change', dismiss);
    };
  }, [mobileMenuOpen]);

  const sidebar = (
    <div className="flex flex-col h-full text-white bg-[#10283f]">
      <div className="px-5 pt-6 pb-5 flex items-center justify-between gap-2">
        <button onClick={() => navigate('dashboard')}><ChurchBrand /></button>
        <button className="lg:hidden p-2" aria-label="Close navigation menu" onClick={() => setMobileMenuOpen(false)}><X size={19} /></button>
      </div>
      <nav aria-label="Administration" className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-3 py-3 space-y-5">
        {sections.map(section => (
          <div key={section.title} className="space-y-1">
            {section.title && <h2 className="px-3 mb-2 text-[10px] font-bold tracking-[.17em] text-[#9aaec1] uppercase">{section.title}</h2>}
            {section.items.map(item => (
              <button key={item.id} aria-current={item.id === currentView ? 'page' : undefined}
                onClick={() => navigate(item.id)} className="admin-nav-item">
                {item.icon}<span>{item.label}</span>
                {!!item.badge && <span className="ml-auto px-2 py-0.5 bg-[#f3d49a] text-[#10283f] text-[11px] font-bold rounded-full">{item.badge}</span>}
              </button>
            ))}
          </div>
        ))}
      </nav>
      <div className="border-t border-white/10 mx-4 py-4 flex items-center gap-2.5">
        <span className="shrink-0 grid place-items-center w-10 h-10 rounded-full bg-[#274760] text-[#f3d49a] font-bold text-sm">
          {currentAdmin.name.split(/\s+/).slice(0, 2).map(part => part.charAt(0)).join('')}
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate text-[13px] font-semibold">{currentAdmin.name}</div>
          <div className="text-xs text-slate-300 mt-0.5">{isSuperAdmin ? 'Super Admin' : 'Church Admin'}</div>
        </div>
        <button aria-label="Sign out" title="Sign out" onClick={onLogout} className="p-2 text-slate-300 hover:text-white"><LogOut size={18} /></button>
      </div>
    </div>
  );

  return (
    <div className="admin-shell flex min-h-screen text-[#152c41] bg-[#f6f7f8]">
      <aside className="hidden lg:block w-[252px] shrink-0 sticky top-0 h-[100dvh]">{sidebar}</aside>
      {mobileMenuOpen && (
        <dialog ref={drawer} aria-label="Admin navigation" onCancel={() => setMobileMenuOpen(false)}
          onClick={e => { if (e.target === e.currentTarget) setMobileMenuOpen(false); }}
          className="fixed inset-0 m-0 w-full h-[100dvh] max-h-none max-w-none bg-transparent p-0 backdrop:bg-slate-950/55">
          <div className="h-full w-[292px] max-w-[94vw]">{sidebar}</div>
        </dialog>
      )}

      <div className="flex-1 min-w-0">
        <header className="sticky z-20 top-0 bg-white border-b border-slate-200">
          <div className="admin-container min-h-16 flex items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              <button onClick={() => setMobileMenuOpen(true)} aria-haspopup="dialog" aria-label="Open menu" className="lg:hidden p-2 -ml-2"><Menu size={22} /></button>
              <span className="hidden lg:block text-slate-500 text-sm">BJC Admin <span className="text-slate-300 px-2">/</span></span>
              <span className="truncate font-semibold text-sm">{active?.label}</span>
            </div>
            <div className="flex items-center gap-2 shrink-0">
              {isSuperAdmin && (
                <button onClick={copyLink} title="Copy admin link" aria-label="Copy admin link" className="admin-secondary">
                  {copyState === 'copied' ? <Check size={16} /> : <Link2 size={16} />}
                  <span className="hidden sm:inline">{copyState === 'copied' ? 'Link copied' : 'Copy admin link'}</span>
                </button>
              )}
              <button onClick={onGoToMemberApp} className="admin-action">
                <span className="hidden sm:block">Member app</span><span className="sm:hidden">App</span><ExternalLink size={15} />
              </button>
            </div>
          </div>
          {copyState === 'manual' && (
            <div className="admin-container pb-3 flex gap-2">
              <input aria-label="Admin link" className="admin-input" value={adminUrl} readOnly onFocus={e => e.target.select()} />
              <button aria-label="Close link" onClick={() => setCopyState('idle')}><X size={20} /></button>
            </div>
          )}
          {copyState === 'copied' && <span role="status" className="sm:sr-only block text-center text-xs pb-2">Admin link copied</span>}
        </header>
        <main className="admin-container py-5 sm:py-7">{children}</main>
      </div>
    </div>
  );
};
