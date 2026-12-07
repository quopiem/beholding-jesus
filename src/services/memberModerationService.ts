import { supabase } from '../lib/supabase';
import { MemberRestriction, RestrictionScope, UserProfile } from '../types';
import { StorageManager } from './storageManager';

const KEY_RESTRICTIONS = 'bjc_member_restrictions_v1';
const KEY_DELETED_MEMBERS = 'bjc_deleted_members_v1';

const SUPER_ADMIN_ID = 'usr-owner-001';
const SUPER_ADMIN_USERNAME = 'johnmiko';

export class MemberModerationService {
  private static _lastFetchAt = 0;
  private static _lastDeletedFetchAt = 0;

  // -------------------------------------------------------------
  // 1. LOCAL RESTRICTION STORE (AUTO-EXPIRING)
  // -------------------------------------------------------------
  static getRestrictionsMap(): Record<string, MemberRestriction> {
    try {
      const raw = localStorage.getItem(KEY_RESTRICTIONS);
      if (!raw) return {};
      const parsed: Record<string, MemberRestriction> = JSON.parse(raw);
      const now = Date.now();
      const active: Record<string, MemberRestriction> = {};
      let pruned = false;

      for (const [k, item] of Object.entries(parsed)) {
        if (!item || !item.restrictedUntil) {
          pruned = true;
          continue;
        }
        const untilMs = new Date(item.restrictedUntil).getTime();
        if (isNaN(untilMs) || untilMs <= now) {
          pruned = true;
          continue;
        }
        active[k] = item;
      }

      if (pruned) {
        StorageManager.safeSetItem(KEY_RESTRICTIONS, JSON.stringify(active));
      }
      return active;
    } catch {
      return {};
    }
  }

  static getAllActiveRestrictions(): MemberRestriction[] {
    return Object.values(this.getRestrictionsMap()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
  }

  static getActiveRestriction(
    userId?: string | null,
    requiredScope: 'post' | 'message' | 'all' = 'all',
    username?: string | null
  ): MemberRestriction | null {
    if (!userId && !username) return null;
    if (userId === SUPER_ADMIN_ID || username?.toLowerCase() === SUPER_ADMIN_USERNAME) {
      return null;
    }

    const map = this.getRestrictionsMap();
    let match: MemberRestriction | undefined = userId ? map[userId] : undefined;

    if (!match && username) {
      const cleanU = username.trim().toLowerCase();
      match = Object.values(map).find(
        (r) => r.username && r.username.trim().toLowerCase() === cleanU
      );
    }

    if (!match) return null;
    const untilMs = new Date(match.restrictedUntil).getTime();
    if (isNaN(untilMs) || untilMs <= Date.now()) {
      return null;
    }

    if (requiredScope === 'all' || match.scope === 'all' || match.scope === requiredScope) {
      return match;
    }

    return null;
  }

  static formatRemainingTime(restrictedUntil: string): string {
    const diffMs = new Date(restrictedUntil).getTime() - Date.now();
    if (isNaN(diffMs) || diffMs <= 0) return 'Expired';

    const totalMinutes = Math.ceil(diffMs / 60000);
    if (totalMinutes < 60) {
      return `${totalMinutes} minute${totalMinutes === 1 ? '' : 's'}`;
    }

    const totalHours = Math.floor(diffMs / 3600000);
    const remMinutes = Math.floor((diffMs % 3600000) / 60000);

    if (totalHours < 24) {
      return remMinutes > 0
        ? `${totalHours}h ${remMinutes}m`
        : `${totalHours} hour${totalHours === 1 ? '' : 's'}`;
    }

    const days = Math.floor(totalHours / 24);
    const remHours = totalHours % 24;
    return remHours > 0
      ? `${days}d ${remHours}h`
      : `${days} day${days === 1 ? '' : 's'}`;
  }

  static formatRestrictionMessage(
    restriction: MemberRestriction,
    attemptedAction: 'post' | 'message' | 'comment' | 'prayer' = 'post'
  ): string {
    const remaining = this.formatRemainingTime(restriction.restrictedUntil);
    const untilLabel = new Date(restriction.restrictedUntil).toLocaleString([], {
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit'
    });

    const actionText =
      attemptedAction === 'message'
        ? 'sending messages'
        : attemptedAction === 'comment'
        ? 'commenting'
        : attemptedAction === 'prayer'
        ? 'submitting prayer requests'
        : 'creating posts or comments';

    const reasonText = restriction.reason?.trim()
      ? ` Reason: ${restriction.reason.trim()}`
      : '';

    return `You are temporarily restricted from ${actionText} for ${remaining} (until ${untilLabel}).${reasonText}`;
  }

  // -------------------------------------------------------------
  // 2. ADMIN ACTIONS: RESTRICT & LIFT RESTRICTION
  // -------------------------------------------------------------
  static async restrictMember(params: {
    targetUser: { id: string; name: string; username?: string; role?: string };
    durationValue: number;
    unit: 'hours' | 'days';
    scope: RestrictionScope;
    reason?: string;
    actor: { id: string; name: string; role?: string };
  }): Promise<{ success: boolean; restriction?: MemberRestriction; error?: string }> {
    const { targetUser, durationValue, unit, scope, reason, actor } = params;

    if (!targetUser?.id) {
      return { success: false, error: 'Target member not found.' };
    }
    if (
      targetUser.id === SUPER_ADMIN_ID ||
      targetUser.username?.toLowerCase() === SUPER_ADMIN_USERNAME ||
      targetUser.role === 'super_admin'
    ) {
      return { success: false, error: 'The Designated Super Admin cannot be restricted.' };
    }
    if (targetUser.id === actor.id) {
      return { success: false, error: 'You cannot restrict your own account.' };
    }
    if (!Number.isFinite(durationValue) || durationValue < 1) {
      return { success: false, error: 'Please specify a valid restriction duration (at least 1).' };
    }

    const maxHours = 365 * 24;
    const hoursTotal = unit === 'days' ? durationValue * 24 : durationValue;
    if (hoursTotal > maxHours) {
      return { success: false, error: 'Maximum restriction duration is 365 days.' };
    }

    const now = new Date();
    const until = new Date(now.getTime() + hoursTotal * 3600000);
    const cleanReason = reason?.trim() || 'Temporarily restricted by Church Administration.';

    const restriction: MemberRestriction = {
      userId: targetUser.id,
      username: targetUser.username,
      userName: targetUser.name,
      restrictedUntil: until.toISOString(),
      scope,
      reason: cleanReason,
      restrictedBy: actor.id,
      restrictedByName: actor.name || 'Church Administrator',
      createdAt: now.toISOString()
    };

    const map = this.getRestrictionsMap();
    map[targetUser.id] = restriction;
    StorageManager.safeSetItem(KEY_RESTRICTIONS, JSON.stringify(map));

    // Sync to Supabase Cloud using sys_member_restriction record in church_prayer_requests
    if (supabase) {
      try {
        await supabase.from('church_prayer_requests').upsert({
          id: `res_${targetUser.id}`,
          user_id: targetUser.id,
          author_name: targetUser.name,
          is_anonymous: false,
          category: 'sys_member_restriction',
          title: `${targetUser.username || targetUser.id}:::${scope}`,
          description: cleanReason,
          visibility: 'admin_only',
          target_ministry_id: restriction.restrictedUntil,
          is_answered: false,
          testimony_text: JSON.stringify(restriction),
          created_at: restriction.createdAt
        });
      } catch (err) {
        console.warn('restrictMember cloud sync error:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_member_restrictions_change', { detail: restriction }));
      window.dispatchEvent(new Event('storage'));
    }

    return { success: true, restriction };
  }

  static async liftRestriction(
    targetUserId: string,
    targetUsername?: string
  ): Promise<{ success: boolean; error?: string }> {
    const map = this.getRestrictionsMap();
    delete map[targetUserId];
    if (targetUsername) {
      const cleanU = targetUsername.trim().toLowerCase();
      for (const [k, r] of Object.entries(map)) {
        if (r.username?.trim().toLowerCase() === cleanU) {
          delete map[k];
        }
      }
    }
    StorageManager.safeSetItem(KEY_RESTRICTIONS, JSON.stringify(map));

    if (supabase) {
      try {
        await supabase
          .from('church_prayer_requests')
          .delete()
          .eq('id', `res_${targetUserId}`);
      } catch (err) {
        console.warn('liftRestriction cloud sync error:', err);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_member_restrictions_change', { detail: { userId: targetUserId, lifted: true } }));
      window.dispatchEvent(new Event('storage'));
    }

    return { success: true };
  }

  static async fetchRestrictionsFromCloud(force: boolean = false): Promise<Record<string, MemberRestriction>> {
    if (!supabase) return this.getRestrictionsMap();
    const now = Date.now();
    if (!force && now - this._lastFetchAt < 15000) {
      return this.getRestrictionsMap();
    }

    try {
      const { data, error } = await supabase
        .from('church_prayer_requests')
        .select('id, user_id, author_name, title, description, target_ministry_id, is_answered, testimony_text, created_at')
        .eq('category', 'sys_member_restriction')
        .limit(200);

      if (data && !error) {
        const nextMap: Record<string, MemberRestriction> = {};
        for (const row of data) {
          if (row.is_answered) continue;
          let parsed: MemberRestriction | null = null;
          try {
            if (row.testimony_text) {
              parsed = JSON.parse(row.testimony_text);
            }
          } catch {}

          const restrictedUntil = parsed?.restrictedUntil || row.target_ministry_id || '';
          const untilMs = new Date(restrictedUntil).getTime();
          if (!restrictedUntil || isNaN(untilMs) || untilMs <= Date.now()) {
            continue;
          }

          const titleParts = (row.title || '').split(':::');
          const item: MemberRestriction = parsed || {
            userId: row.user_id,
            username: titleParts[0] || undefined,
            userName: row.author_name || 'Church Member',
            restrictedUntil,
            scope: (titleParts[1] as RestrictionScope) || 'all',
            reason: row.description || 'Temporarily restricted by Church Administration.',
            restrictedBy: 'usr-owner-001',
            restrictedByName: 'Church Administrator',
            createdAt: row.created_at
          };
          nextMap[item.userId] = item;
        }

        StorageManager.safeSetItem(KEY_RESTRICTIONS, JSON.stringify(nextMap));
        this._lastFetchAt = Date.now();

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('bjc_member_restrictions_change'));
        }
        return nextMap;
      }
    } catch (err) {
      console.warn('fetchRestrictionsFromCloud error:', err);
    }

    return this.getRestrictionsMap();
  }

  static subscribeToRestrictions(onChange: (map: Record<string, MemberRestriction>) => void): () => void {
    if (!supabase) return () => {};
    const channel = supabase
      .channel('public:sys_member_restrictions')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'church_prayer_requests' },
        async (payload: any) => {
          const cat = payload?.new?.category || payload?.old?.category;
          const id = payload?.new?.id || payload?.old?.id || '';
          if (cat === 'sys_member_restriction' || id.startsWith('res_')) {
            const fresh = await this.fetchRestrictionsFromCloud(true);
            onChange(fresh);
          }
        }
      )
      .subscribe();

    return () => {
      try {
        supabase?.removeChannel(channel);
      } catch {}
    };
  }

  // -------------------------------------------------------------
  // 3. DELETED MEMBER TOMBSTONES (PREVENT STALE SESSIONS / RESEED)
  // -------------------------------------------------------------
  static getDeletedMembersMap(): Record<string, { userId: string; username?: string; deletedAt: string }> {
    try {
      const raw = localStorage.getItem(KEY_DELETED_MEMBERS);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  }

  static isMemberDeleted(userId?: string | null, username?: string | null): boolean {
    if (!userId && !username) return false;
    if (userId === SUPER_ADMIN_ID || username?.toLowerCase() === SUPER_ADMIN_USERNAME) {
      return false;
    }
    const map = this.getDeletedMembersMap();
    if (userId && map[userId]) return true;
    if (username) {
      const cleanU = username.trim().toLowerCase();
      return Object.values(map).some((d) => d.username?.trim().toLowerCase() === cleanU);
    }
    return false;
  }

  static async markMemberDeleted(userId: string, username?: string, actorName?: string): Promise<void> {
    if (!userId || userId === SUPER_ADMIN_ID) return;
    const map = this.getDeletedMembersMap();
    const record = {
      userId,
      username: username?.toLowerCase(),
      deletedAt: new Date().toISOString()
    };
    map[userId] = record;
    StorageManager.safeSetItem(KEY_DELETED_MEMBERS, JSON.stringify(map));

    // Also remove any active restriction
    await this.liftRestriction(userId, username);

    if (supabase) {
      try {
        await supabase.from('church_prayer_requests').upsert({
          id: `del_${userId}`,
          user_id: userId,
          author_name: username || userId,
          is_anonymous: false,
          category: 'sys_deleted_member',
          title: username?.toLowerCase() || userId,
          description: `Account deleted by ${actorName || 'Church Administrator'}`,
          visibility: 'admin_only',
          is_answered: true,
          testimony_text: JSON.stringify(record),
          created_at: record.deletedAt
        });
      } catch (err) {
        console.warn('markMemberDeleted cloud sync error:', err);
      }
    }
  }

  static async clearDeletedTombstone(userId: string, username?: string): Promise<void> {
    const map = this.getDeletedMembersMap();
    delete map[userId];
    if (username) {
      const cleanU = username.trim().toLowerCase();
      for (const [k, d] of Object.entries(map)) {
        if (d.username?.trim().toLowerCase() === cleanU) delete map[k];
      }
    }
    StorageManager.safeSetItem(KEY_DELETED_MEMBERS, JSON.stringify(map));

    if (supabase) {
      try {
        await supabase.from('church_prayer_requests').delete().eq('id', `del_${userId}`);
      } catch {}
    }
  }

  static async fetchDeletedMembersFromCloud(force: boolean = false): Promise<void> {
    if (!supabase) return;
    const now = Date.now();
    if (!force && now - this._lastDeletedFetchAt < 30000) return;
    try {
      const { data, error } = await supabase
        .from('church_prayer_requests')
        .select('user_id, title, testimony_text, created_at')
        .eq('category', 'sys_deleted_member')
        .limit(200);

      if (data && !error) {
        const map = this.getDeletedMembersMap();
        for (const row of data) {
          let rec = null;
          try {
            if (row.testimony_text) rec = JSON.parse(row.testimony_text);
          } catch {}
          map[row.user_id] = rec || {
            userId: row.user_id,
            username: row.title?.toLowerCase(),
            deletedAt: row.created_at
          };
        }
        StorageManager.safeSetItem(KEY_DELETED_MEMBERS, JSON.stringify(map));
        this._lastDeletedFetchAt = Date.now();
      }
    } catch {}
  }

  static attachRestrictionsToUsers(users: UserProfile[]): UserProfile[] {
    const map = this.getRestrictionsMap();
    return users
      .filter((u) => !this.isMemberDeleted(u.id, u.username))
      .map((u) => ({
        ...u,
        restriction:
          map[u.id] ||
          (u.username
            ? Object.values(map).find(
                (r) => r.username?.toLowerCase() === u.username?.toLowerCase()
              ) || null
            : null)
      }));
  }
}
