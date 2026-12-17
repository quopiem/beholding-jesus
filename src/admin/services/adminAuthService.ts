import { supabase } from '../../lib/supabase';
import { AdminUser } from '../types';
import { StorageManager } from '../../services/storageManager';
import { AdminService } from '../../services/adminService';
import { ChurchDataStore } from '../../services/churchDataStore';
import { AuthService } from '../../services/authService';

const STORAGE_ADMIN_SESSION = 'bjc_super_admin_session_v1';

export class AdminAuthService {
  static async login(identifier: string, password: string): Promise<{ success: boolean; user?: AdminUser; error?: string }> {
    if (!supabase) return { success: false, error: 'Connect to the church server to sign in.' };
    const { user, error } = await AuthService.verifyCredentials(identifier, password);
    if (!user || error) return { success: false, error: error || 'Invalid username or password.' };

    if (!AdminService.isAdmin(user)) {
      const application = await AdminService.refreshMemberApplication(user.id);
      const message = application?.status === 'pending'
        ? 'Your application is pending Super Admin approval. Sign in again after approval.'
        : application?.status === 'rejected'
          ? 'Your application was declined. Contact church leadership or apply again with your member account.'
          : 'This account has no admin access. Select Apply for Admin to request access.';
      return { success: false, error: message };
    }

    const admin: AdminUser = {
      id: user.id,
      name: user.name,
      username: user.username || identifier,
      email: user.email,
      role: AdminService.isSuperAdmin(user) ? 'super_admin' : 'church_admin',
      role_title: user.roleTitle,
      avatar: user.avatar
    };
    this.saveAdminSession(admin);
    return { success: true, user: admin };
  }

  static async verifyAccess(admin: AdminUser): Promise<boolean> {
    if (!supabase) return false;
    const { data, error } = await supabase.from('church_members_auth')
      .select('id, username, email, role, lockout_until').eq('id', admin.id).maybeSingle();
    if (error || !data || data.username !== admin.username ||
        (data.lockout_until && Date.parse(data.lockout_until) > Date.now())) return false;
    return admin.role === 'super_admin'
      ? AdminService.isSuperAdmin({ ...admin, ...data })
      : ['church_admin', 'admin'].includes(data.role);
  }

  /**
   * Retrieves active Admin session
   */
  static getCurrentAdmin(): AdminUser | null {
    try {
      const raw = localStorage.getItem(STORAGE_ADMIN_SESSION);
      if (raw) {
        const user: AdminUser = JSON.parse(raw);
        if (user && (user.role === 'super_admin' || user.role === 'church_admin')) {
          // Check if suspended in data store
          const users = ChurchDataStore.getUsers();
          const current = users.find(u => u.id === user.id);
          if (current?.isSuspended) {
            this.logout();
            return null;
          }
          return user;
        }
      }
    } catch {
      // ignore
    }
    return null;
  }

  /**
   * Saves Admin session
   */
  static saveAdminSession(user: AdminUser): void {
    StorageManager.safeSetItem(STORAGE_ADMIN_SESSION, JSON.stringify(user));

    // Also bridge session to bjc_auth_session_v1 so ChurchDataStore and AuthService know the Admin is logged in
    try {
      const userSession = {
        token: `bjc_admin_sess_${Date.now()}`,
        userId: user.id,
        username: user.username,
        role: user.role,
        user: {
          id: user.id,
          name: user.name,
          username: user.username,
          email: user.email,
          role: user.role,
          roleTitle: user.role_title,
          avatar: user.avatar || '/icons/church-logo.png',
          bio: user.role === 'super_admin' ? 'App Owner & Administrator' : 'Church Administrator',
          ministryIds: user.role === 'super_admin' ? ['ministry-worship', 'ministry-multimedia', 'ministry-usher'] : [],
          joinedDate: '2024-01-15'
        },
        expiresAt: new Date(Date.now() + 7 * 24 * 60 * 60 * 1000).toISOString(),
        createdAt: new Date().toISOString()
      };
      StorageManager.safeSetItem('bjc_auth_session_v1', JSON.stringify(userSession));
      StorageManager.safeSetItem('bjc_current_user_id_v4', user.id);
    } catch {}

    window.dispatchEvent(new Event('bjc_admin_auth_change'));
    window.dispatchEvent(new Event('bjc_auth_change'));
  }

  /**
   * Log out Admin
   */
  static logout(): void {
    localStorage.removeItem(STORAGE_ADMIN_SESSION);
    window.dispatchEvent(new Event('bjc_admin_auth_change'));
  }

  /**
   * Verifies if an Admin is currently authenticated
   */
  static isAuthenticated(): boolean {
    const admin = this.getCurrentAdmin();
    return Boolean(admin && (admin.role === 'super_admin' || admin.role === 'church_admin') && !admin.is_suspended);
  }
}
