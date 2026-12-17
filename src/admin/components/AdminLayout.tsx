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
  Shield,
  Calendar,
  UserCheck,
  KeyRound,
  ChevronRight
} from 'lucide-react';
import { AdminUser } from '../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AuthService } from '../../services/authService';
import { AdminService } from '../../services/adminService';
import { MemberModerationService } from '../../services/memberModerationService';

export type AdminViewType =
  | 'dashboard'
  | 'admin_management'
  | 'events'
  | 'announcements'
  | 'members'
  | 'requests'
  | 'recovery'
  | 'audit'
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
  description: string;
  icon: React.ReactNode;
  badge?: number;
  badgeTone?: 'amber' | 'rose' | 'purple';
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
  const [restrictedMembersCount, setRestrictedMembersCount] = useState(0);

  const isSuperAdmin = currentAdmin.role === 'super_admin';

  const updateCounts = async () => {
    try {
      const [joins, recs, adminReqs] = await Promise.all([
        ChurchDataStore.fetchJoinRequestsFromCloud(),
        AuthService.fetchRecoveryRequestsFromCloud(),
        isSuperAdmin ? AdminService.fetchAdminRequestsFromCloud() : [],
        MemberModerationService.fetchRestrictionsFromCloud()
      ]);
      const pendingReg = ChurchDataStore.getPendingMinistryRegistrations().length;
      const pendingJoin = joins ? joins.filter((j) => j.status === 'pending').length : 0;
      setPendingMinistryCount(pendingReg + pendingJoin);

      const pendingRec = recs ? recs.filter((r) => r.status === 'pending').length : 0;
      setPendingRecoveryCount(pendingRec);

      const pendingAdmin = adminReqs ? adminReqs.filter((r) => r.status === 'pending').length : 0;
      setPendingAdminCount(pendingAdmin);

      setRestrictedMembersCount(MemberModerationService.getAllActiveRestrictions().length);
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
    setRestrictedMembersCount(MemberModerationService.getAllActiveRestrictions().length);
  };

  useEffect(() => {
    updateCounts();
    const interval = setInterval(updateCounts, 120000);

    const handleSync = refreshLocalCounts;
    window.addEventListener('bjc_join_requests_change', handleSync);
    window.addEventListener('bjc_recovery_change', handleSync);
    window.addEventListener('bjc_admin_requests_change', handleSync);
    window.addEventListener('bjc_users_change', handleSync);
    window.addEventListener('bjc_member_restrictions_change', handleSync);
    window.addEventListener('storage', handleSync);

    return () => {
      clearInterval(interval);
      window.removeEventListener('bjc_join_requests_change', handleSync);
      window.removeEventListener('bjc_recovery_change', handleSync);
      window.removeEventListener('bjc_admin_requests_change', handleSync);
      window.removeEventListener('bjc_users_change', handleSync);
      window.removeEventListener('bjc_member_restrictions_change', handleSync);
      window.removeEventListener('storage', handleSync);
    };
  }, []);

  const navSections: { title: string; items: NavItem[] }[] = [
    {
      title: 'Command Center',
      items: [
        {
          id: 'dashboard',
          label: 'Overview',
          description: 'Metrics, pending approvals & quick actions',
          icon: <LayoutDashboard className="w-4 h-4" />
        }
      ]
    },
    {
      title: 'People & Governance',
      items: [
        {
          id: 'members',
          label: 'Church Members',
          description: 'Manage accounts, restrictions & deletions',
          icon: <Users className="w-4 h-4" />,
          badge: restrictedMembersCount > 0 ? restrictedMembersCount : undefined,
          badgeTone: 'amber'
        },
        {
          id: 'requests',
          label: 'Ministry Approvals',
          description: 'Verify new ministry registrations & teams',
          icon: <UserCheck className="w-4 h-4" />,
          badge: pendingMinistryCount > 0 ? pendingMinistryCount : undefined,
          badgeTone: 'amber'
        },
        {
          id: 'recovery',
          label: 'Account Recovery',
          description: 'Reset passwords & clear account lockouts',
          icon: <KeyRound className="w-4 h-4" />,
          badge: pendingRecoveryCount > 0 ? pendingRecoveryCount : undefined,
          badgeTone: 'rose'
        },
        ...(isSuperAdmin
          ? [
              {
                id: 'admin_management' as AdminViewType,
                label: 'Admin Management',
                description: 'Promote, suspend or remove administrators',
                icon: <ShieldCheck className="w-4 h-4" />,
                badge: pendingAdminCount > 0 ? pendingAdminCount : undefined,
                badgeTone: 'purple' as const
              }
            ]
          : [])
      ]
    },
    {
      title: 'Content & Ministry',
      items: [
        {
          id: 'events',
          label: 'Upcoming Events',
          description: 'Schedule & publish church gatherings',
          icon: <Calendar className="w-4 h-4" />
        },
        {
          id: 'announcements',
          label: 'Announcements CMS',
          description: 'Broadcast updates to website & member feed',
          icon: <Megaphone className="w-4 h-4" />
        }
      ]
    },
    {
      title: 'Security & Cloud',
      items: [
        {
          id: 'audit',
          label: 'Audit Trail',
          description: 'Immutable log of administrative activity',
          icon: <FileText className="w-4 h-4" />
        },
        {
          id: 'setup',
          label: 'Cloud & Setup',
          description: 'Supabase database & deployment status',
          icon: <Database className="w-4 h-4" />
        }
      ]
    }
  ];

  const allItems = navSections.flatMap((s) => s.items);
  const activeMeta = allItems.find((i) => i.id === currentView) || allItems[0];

  const handleNavClick = (view: AdminViewType) => {
    onSelectView(view);
    setMobileMenuOpen(false);
  };

  const renderBadge = (item: NavItem) => {
    if (!item.badge || item.badge <= 0) return null;
    const toneClass =
      item.badgeTone === 'rose'
        ? 'bg-rose-500 text-white'
        : item.badgeTone === 'purple'
        ? 'bg-purple-500 text-white'
        : 'bg-[#DDA74F] text-slate-950';
    return (
      <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold leading-none ${toneClass}`}>
        {item.badge}
      </span>
    );
  };

  const SidebarContent = (
    <div className="flex flex-col h-full bg-[#0F172A] text-slate-200 select-none">
      {/* Brand Header */}
      <div
        onClick={() => handleNavClick('dashboard')}
        className="px-5 py-5 border-b border-white/10 flex items-center gap-3 cursor-pointer hover:bg-white/[0.02] transition-colors"
      >
        <div className="w-10 h-10 rounded-2xl bg-gradient-to-br from-[#DDA74F]/30 to-[#DDA74F]/10 border border-[#DDA74F]/40 flex items-center justify-center shrink-0 shadow-sm overflow-hidden">
          <img
            src="/icons/icon-192.png"
            alt="BJC Logo"
            className="w-8 h-8 rounded-xl object-cover"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = 'none';
            }}
          />
        </div>
        <div className="min-w-0">
          <div className="font-serif font-bold text-sm text-white truncate tracking-wide">
            Beholding Jesus
          </div>
          <div className="flex items-center gap-1.5 mt-0.5">
            {isSuperAdmin ? (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-[#DDA74F]">
                <ShieldCheck className="w-3 h-3" />
                Super Admin
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 text-[10px] font-bold uppercase tracking-wider text-amber-300">
                <Shield className="w-3 h-3" />
                Church Admin
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Navigation Sections */}
      <nav className="flex-1 overflow-y-auto px-3 py-4 space-y-5">
        {navSections.map((section) => (
          <div key={section.title} className="space-y-1">
            <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400/80">
              {section.title}
            </div>
            {section.items.map((item) => {
              const active = currentView === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => handleNavClick(item.id)}
                  className={`w-full flex items-center justify-between gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all cursor-pointer group ${
                    active
                      ? 'bg-gradient-to-r from-[#DDA74F] to-[#C5A46D] text-slate-950 shadow-md'
                      : 'text-slate-300 hover:text-white hover:bg-white/[0.07]'
                  }`}
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={active ? 'text-slate-950' : 'text-[#DDA74F]/85 group-hover:text-[#DDA74F]'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </div>
                  {renderBadge(item)}
                </button>
              );
            })}
          </div>
        ))}
      </nav>

      {/* Bottom Profile Card */}
      <div className="p-3.5 border-t border-white/10 bg-black/20 space-y-2.5">
        <div className="flex items-center gap-2.5 px-1.5">
          <div className="w-9 h-9 rounded-full bg-slate-800 text-[#DDA74F] flex items-center justify-center font-bold text-xs border border-[#DDA74F]/40 overflow-hidden shrink-0">
            {currentAdmin.avatar ? (
              <img src={currentAdmin.avatar} alt={currentAdmin.name} className="w-full h-full object-cover" />
            ) : (
              currentAdmin.name.charAt(0)
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="text-xs font-bold text-white truncate">{currentAdmin.name}</div>
            <div className="text-[11px] text-slate-400 truncate">@{currentAdmin.username}</div>
          </div>
        </div>

        <button
          onClick={onLogout}
          className="w-full flex items-center justify-center gap-2 px-3 py-2 rounded-xl bg-white/[0.06] hover:bg-rose-500/20 text-slate-300 hover:text-rose-200 border border-white/10 hover:border-rose-400/30 text-xs font-semibold transition-all cursor-pointer"
        >
          <LogOut className="w-3.5 h-3.5" />
          <span>Sign Out</span>
        </button>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#F6F4F0] text-slate-900 flex font-sans selection:bg-[#DDA74F]/25 selection:text-slate-900">
      {/* Desktop Fixed Sidebar */}
      <aside className="hidden lg:block w-68 shrink-0 sticky top-0 h-screen shadow-xl z-30">
        {SidebarContent}
      </aside>

      {/* Mobile Slide-Over Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-950/60 backdrop-blur-xs"
            onClick={() => setMobileMenuOpen(false)}
          />
          <div className="relative w-72 max-w-[85vw] h-full shadow-2xl z-10">
            <button
              onClick={() => setMobileMenuOpen(false)}
              className="absolute top-4 right-3 p-1.5 rounded-lg text-slate-300 hover:text-white hover:bg-white/10 z-20"
              aria-label="Close navigation menu"
            >
              <X className="w-5 h-5" />
            </button>
            {SidebarContent}
          </div>
        </div>
      )}

      {/* Right Main Column */}
      <div className="flex-1 min-w-0 flex flex-col min-h-screen">
        {/* Sticky Top Bar */}
        <header className="sticky top-0 z-20 bg-white/90 backdrop-blur-md border-b border-stone-200/80 shadow-2xs">
          <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
            {/* Left: Mobile menu toggle + Active page breadcrumb */}
            <div className="flex items-center gap-3 min-w-0">
              <button
                onClick={() => setMobileMenuOpen(true)}
                className="lg:hidden p-2 rounded-xl text-slate-600 hover:bg-stone-100 border border-stone-200"
                aria-label="Open menu"
              >
                <Menu className="w-5 h-5" />
              </button>

              <div className="min-w-0">
                <div className="flex items-center gap-1.5 text-[11px] font-semibold text-stone-400">
                  <span className="hidden sm:inline">BJC Admin</span>
                  <ChevronRight className="w-3 h-3 hidden sm:inline" />
                  <span className="text-[#9E7634] font-bold uppercase tracking-wider">
                    {activeMeta.label}
                  </span>
                </div>
                <div className="text-xs text-stone-500 truncate hidden sm:block">
                  {activeMeta.description}
                </div>
              </div>
            </div>

            {/* Right: Cloud status + Member App link + Mobile Sign out */}
            <div className="flex items-center gap-2 sm:gap-3 shrink-0">
              <div className="hidden md:flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-semibold">
                <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                <span>Supabase Connected</span>
              </div>

              <button
                onClick={onGoToMemberApp}
                className="inline-flex items-center gap-1.5 text-xs font-semibold text-slate-700 hover:text-slate-950 px-3 py-2 rounded-xl bg-stone-50 hover:bg-stone-100 border border-stone-200 transition-all cursor-pointer"
                title="Open the Member Application"
              >
                <span className="hidden sm:inline">Member App</span>
                <span className="sm:hidden">App</span>
                <ExternalLink className="w-3.5 h-3.5 text-[#9E7634]" />
              </button>

              <button
                onClick={onLogout}
                className="lg:hidden p-2 text-stone-500 hover:text-rose-700 hover:bg-rose-50 rounded-xl border border-stone-200 transition-colors"
                title="Sign out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Main Workspace */}
        <main className="flex-1 w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8">
          {children}
        </main>

        {/* Clean Footer */}
        <footer className="border-t border-stone-200/80 bg-white/80 py-4 text-xs text-stone-500">
          <div className="w-full max-w-[1600px] mx-auto px-4 sm:px-6 lg:px-8 flex flex-col sm:flex-row items-center justify-between gap-2">
            <div>
              &copy; {new Date().getFullYear()} Beholding Jesus Church &mdash; Administrative Console
            </div>
            <div className="text-[11px] text-stone-400">
              Supabase Sync:{' '}
              <code className="bg-stone-100 px-1.5 py-0.5 rounded border border-stone-200 text-slate-700">
                szsjuyncsmiliatuvnsf
              </code>
            </div>
          </div>
        </footer>
      </div>
    </div>
  );
};
