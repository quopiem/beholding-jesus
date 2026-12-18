import React, { useState, useEffect } from 'react';
import { AdminAuthService } from './services/adminAuthService';
import { AdminUser, AdminAnnouncement, AnnouncementStatus } from './types';
import { AdminLayout, AdminViewType } from './components/AdminLayout';
import { AdminLoginView } from './components/AdminLoginView';
import { AdminDashboardHome } from './components/AdminDashboardHome';
import { AdminAnnouncementManager } from './components/AdminAnnouncementManager';
import { AdminMembersView } from './components/AdminMembersView';
import { AdminAuditLogsView } from './components/AdminAuditLogsView';
import { AdminPublishing } from './components/AdminPublishing';
import { AdminSetupView } from './components/AdminSetupView';
import { AdminMinistryRequestsView } from './components/AdminMinistryRequestsView';
import { AdminAccountRecoveryView } from './components/AdminAccountRecoveryView';
import { AdminManagementView } from '../features/admin/components/AdminManagementView';
import { AdminEventsManager } from '../components/admin/AdminEventsManager';

export const AdminApp: React.FC = () => {
  const [currentAdmin, setCurrentAdmin] = useState<AdminUser | null>(null);
  const [currentView, setCurrentView] = useState<AdminViewType>('dashboard');
  const [initialEditItem, setInitialEditItem] = useState<AdminAnnouncement | null>(null);
  const [announcementFilter, setAnnouncementFilter] = useState<AnnouncementStatus | 'all'>('all');
  const [openCreateFlag, setOpenCreateFlag] = useState(false);
  const [checkingAuth, setCheckingAuth] = useState(true);

  useEffect(() => {
    let mounted = true;
    const cached = AdminAuthService.getCurrentAdmin();
    const restore = async () => {
      const valid = cached && await AdminAuthService.verifyAccess(cached);
      if (!mounted) return;
      if (valid) setCurrentAdmin(cached);
      else if (cached) AdminAuthService.logout();
      setCheckingAuth(false);
    };
    void restore();
    return () => { mounted = false; };
  }, []);

  useEffect(() => {
    if (!currentAdmin) return;
    let active = true;
    const verifyAccess = async () => {
      if (document.hidden) return;
      const valid = await AdminAuthService.verifyAccess(currentAdmin);
      if (active && !valid) {
        AdminAuthService.logout();
        setCurrentAdmin(null);
      }
    };
    const timer = window.setInterval(verifyAccess, 60000);
    window.addEventListener('focus', verifyAccess);
    return () => {
      active = false;
      window.clearInterval(timer);
      window.removeEventListener('focus', verifyAccess);
    };
  }, [currentAdmin]);

  const handleLoginSuccess = (user: AdminUser) => {
    setCurrentAdmin(user);
    setCurrentView('dashboard');
  };

  const handleLogout = () => {
    AdminAuthService.logout();
    setCurrentAdmin(null);
  };

  const handleGoToMemberApp = () => {
    // Navigate to member app root
    window.location.href = '/';
  };

  const handleEditFromDashboard = (item: AdminAnnouncement) => {
    setInitialEditItem(item);
    setCurrentView('announcements');
  };

  const handleCreateFromDashboard = () => {
    setOpenCreateFlag(true);
    setInitialEditItem(null);
    setCurrentView('announcements');
  };

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-[#F8F3F0] flex items-center justify-center">
        <div className="w-8 h-8 border-2 border-[#8C5858] border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  if (!currentAdmin) {
    return (
      <AdminLoginView 
        onLoginSuccess={handleLoginSuccess}
        onGoToMemberApp={handleGoToMemberApp}
      />
    );
  }

  return (
    <AdminLayout
      currentAdmin={currentAdmin}
      currentView={currentView}
      onSelectView={(v) => {
        setCurrentView(v);
        setInitialEditItem(null);
        setAnnouncementFilter('all');
        setOpenCreateFlag(false);
      }}
      onLogout={handleLogout}
      onGoToMemberApp={handleGoToMemberApp}
    >
      {currentView === 'dashboard' && (
        <AdminDashboardHome
          name={currentAdmin.name}
          onNavigateToAnnouncements={filter => { setAnnouncementFilter(filter ?? 'all'); setCurrentView('announcements'); }}
          onNavigateToEvents={() => setCurrentView('events')}
          onNavigateToMembers={() => setCurrentView('members')}
          onNavigateToAudit={() => setCurrentView('audit')}
          onNavigateToRequests={() => setCurrentView('requests')}
          onNavigateToRecovery={() => setCurrentView('recovery')}
          onNavigateToAdminManagement={currentAdmin.role === 'super_admin' ? () => setCurrentView('admin_management') : undefined}
          onOpenCreateModal={handleCreateFromDashboard}
          onEditAnnouncement={handleEditFromDashboard}
        />
      )}

      {currentView === 'admin_management' && currentAdmin.role === 'super_admin' && (
        <AdminManagementView currentUser={currentAdmin as any} initialTab="requests" />
      )}

      {currentView === 'requests' && (
        <AdminMinistryRequestsView 
          onNavigateToAdminManagement={currentAdmin.role === 'super_admin' ? () => setCurrentView('admin_management') : undefined}
          currentAdmin={currentAdmin}
        />
      )}

      {currentView === 'recovery' && (
        <AdminAccountRecoveryView />
      )}

      {currentView === 'events' && (
        <AdminEventsManager organizerDefault={currentAdmin.name || 'Beholding Jesus Church'} />
      )}

      {currentView === 'announcements' && (
        <AdminAnnouncementManager
          initialFilter={announcementFilter}
          initialEditItem={initialEditItem}
          onClearInitialEdit={() => setInitialEditItem(null)}
          openCreateOnMount={openCreateFlag}
        />
      )}

      {currentView === 'members' && (
        <AdminMembersView />
      )}

      {currentView === 'audit' && (
        <AdminAuditLogsView />
      )}

      {currentView === 'publishing' && <AdminPublishing/>}
      {currentView === 'setup' && (
        <AdminSetupView />
      )}
    </AdminLayout>
  );
};
