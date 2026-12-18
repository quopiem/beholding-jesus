import { supabase } from '../lib/supabase';
import { UserProfile } from '../types';

export interface PresenceUserPayload {
  userId: string;
  sessionId: string;
  name: string;
  role: string;
  avatar: string;
  onlineAt: string;
  device: 'mobile' | 'desktop';
  faithNote?: string;
}

const STORAGE_KEY_LAST_SEEN = 'bjc_user_last_seen_map_v2';
const STORAGE_KEY_SESSION_ID = 'bjc_client_session_id_v2';
const STORAGE_KEY_FAITH_NOTES = 'bjc_user_faith_notes_map_v2';

// Human-friendly last seen formatting (e.g. Active Now, Active 5m ago, Active 1h ago, Active yesterday)
export function formatLastSeenTimestamp(timestampMs: number | string | Date | undefined | null): string {
  if (!timestampMs) return 'Offline';
  const d = new Date(timestampMs);
  const time = d.getTime();
  if (isNaN(time)) return 'Offline';

  const now = Date.now();
  const diffMs = now - time;
  if (diffMs < 0) return 'Active just now';

  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffSec < 45) return 'Active just now';
  if (diffMin < 60) return `Active ${diffMin}m ago`;
  if (diffHours < 24) return `Active ${diffHours}h ago`;
  if (diffDays === 1) return 'Active yesterday';
  if (diffDays < 7) return `Active ${diffDays}d ago`;

  return `Active ${d.toLocaleDateString([], { month: 'short', day: 'numeric' })}`;
}

class PresenceServiceImpl {
  private channel: any = null;
  private currentUser: UserProfile | null = null;
  private currentUserId: string | null = null;
  private sessionId: string;
  private onlineUsersMap: Map<string, PresenceUserPayload[]> = new Map();
  private lastSeenMap: Map<string, number> = new Map();
  private userFaithNotesMap: Map<string, string> = new Map();
  private isInitialized = false;
  private isChannelSubscribed = false;
  private isMarkedAway = false;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private hiddenUntrackTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeatTimer: ReturnType<typeof setInterval> | null = null;
  private reconnectAttempts = 0;

  constructor() {
    this.sessionId = this.getOrCreateSessionId();
    this.loadLastSeenFromStorage();
    this.loadFaithNotesFromStorage();

    // Listen to network, visibility, focus, and page lifecycle transitions
    if (typeof window !== 'undefined') {
      window.addEventListener('online', () => this.handleNetworkReconnect());
      window.addEventListener('offline', () => this.handleNetworkDisconnect());
      window.addEventListener('focus', () => this.handleVisibilityReturn());
      window.addEventListener('pagehide', () => this.handlePageUnload());
      window.addEventListener('beforeunload', () => this.handlePageUnload());
    }
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') {
          this.handleVisibilityReturn();
        } else {
          this.handleVisibilityHidden();
        }
      });
    }
  }

  private getOrCreateSessionId(): string {
    if (typeof window === 'undefined') return 'server-session';
    try {
      let id = sessionStorage.getItem(STORAGE_KEY_SESSION_ID);
      if (!id) {
        id = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
        sessionStorage.setItem(STORAGE_KEY_SESSION_ID, id);
      }
      return id;
    } catch {
      return `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
    }
  }

  private loadLastSeenFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_LAST_SEEN);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([uid, ts]) => {
            if (typeof ts === 'number') this.lastSeenMap.set(uid, ts);
          });
        }
      }
    } catch {}
  }

  private saveLastSeenToStorage() {
    if (typeof window === 'undefined') return;
    try {
      const obj: Record<string, number> = {};
      this.lastSeenMap.forEach((ts, uid) => {
        obj[uid] = ts;
      });
      localStorage.setItem(STORAGE_KEY_LAST_SEEN, JSON.stringify(obj));
    } catch {}
  }

  private loadFaithNotesFromStorage() {
    if (typeof window === 'undefined') return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY_FAITH_NOTES);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && typeof parsed === 'object') {
          Object.entries(parsed).forEach(([uid, note]) => {
            if (typeof note === 'string' && note.trim()) {
              this.userFaithNotesMap.set(uid, note);
            }
          });
        }
      }
    } catch {}
  }

  private saveFaithNotesToStorage() {
    if (typeof window === 'undefined') return;
    try {
      const obj: Record<string, string> = {};
      this.userFaithNotesMap.forEach((note, uid) => {
        obj[uid] = note;
      });
      localStorage.setItem(STORAGE_KEY_FAITH_NOTES, JSON.stringify(obj));
    } catch {}
  }

  /**
   * Initializes real-time presence for the authenticated user.
   * Tracks this tab's unique session under the user's presence key.
   */
  public init(currentUser: UserProfile, initialFaithNote?: string) {
    if (!currentUser || !currentUser.id) return;

    const prevNote = this.userFaithNotesMap.get(currentUser.id);
    if (initialFaithNote !== undefined) {
      const trimmed = initialFaithNote.trim();
      if (trimmed) {
        this.userFaithNotesMap.set(currentUser.id, trimmed);
      } else {
        this.userFaithNotesMap.delete(currentUser.id);
      }
      if (prevNote !== this.userFaithNotesMap.get(currentUser.id)) {
        this.saveFaithNotesToStorage();
      }
    }

    this.currentUser = currentUser;

    // If already tracking same user on a healthy channel, refresh metadata without reconnecting
    if (this.currentUserId === currentUser.id && this.channel) {
      this.isMarkedAway = false;
      this.recordSelfPresence(currentUser);
      if (this.isChannelSubscribed) {
        this.trackCurrentSession(currentUser);
      }
      this.notifyPresenceChange();
      return;
    }

    this.cleanup();
    this.currentUser = currentUser;
    this.currentUserId = currentUser.id;
    this.isInitialized = true;
    this.isMarkedAway = false;

    if (typeof navigator === 'undefined' || navigator.onLine !== false) {
      this.recordSelfPresence(currentUser);
    }

    if (!supabase) {
      this.notifyPresenceChange();
      return;
    }

    this.connectChannel();
    this.startHeartbeat();
  }

  private connectChannel() {
    if (!supabase || !this.currentUser || !this.currentUserId) return;

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    if (this.channel) {
      try {
        supabase.removeChannel(this.channel);
      } catch {}
      this.channel = null;
    }

    this.isChannelSubscribed = false;
    const activeUser = this.currentUser;

    try {
      // Connect to Realtime Presence Channel
      this.channel = supabase.channel('bjc-community-presence-hub', {
        config: {
          presence: { key: activeUser.id }
        }
      });

      // SYNC: authoritative snapshot of all active sessions on the channel
      this.channel.on('presence', { event: 'sync' }, () => {
        this.handlePresenceSync();
      });

      // JOIN: a user or session joined
      this.channel.on('presence', { event: 'join' }, ({ key, newPresences }: any) => {
        if (!key) return;
        const existing = this.onlineUsersMap.get(key) || [];
        const sessionMap = new Map<string, PresenceUserPayload>();
        existing.forEach(p => {
          if (p.sessionId) sessionMap.set(p.sessionId, p);
        });
        (newPresences || []).forEach((p: PresenceUserPayload) => {
          if (p.sessionId) sessionMap.set(p.sessionId, p);
          if (p.faithNote && p.faithNote.trim()) {
            this.userFaithNotesMap.set(key, p.faithNote.trim());
          }
        });
        const merged = Array.from(sessionMap.values());
        if (merged.length > 0) {
          this.onlineUsersMap.set(key, merged);
        }
        this.saveFaithNotesToStorage();
        this.notifyPresenceChange();
      });

      // LEAVE: a session left or disconnected
      this.channel.on('presence', { event: 'leave' }, ({ key, leftPresences }: any) => {
        if (!key) return;
        const existing = this.onlineUsersMap.get(key) || [];
        const leftSessionIds = new Set((leftPresences || []).map((p: any) => p.sessionId).filter(Boolean));
        const remaining = leftSessionIds.size > 0
          ? existing.filter(p => !leftSessionIds.has(p.sessionId))
          : [];

        if (remaining.length > 0) {
          this.onlineUsersMap.set(key, remaining);
        } else {
          this.onlineUsersMap.delete(key);
          this.lastSeenMap.set(key, Date.now());
          this.saveLastSeenToStorage();
        }
        this.notifyPresenceChange();
      });

      // Subscribe, track, and auto-recover on transient socket drops
      this.channel.subscribe(async (status: string) => {
        if (status === 'SUBSCRIBED') {
          this.isChannelSubscribed = true;
          this.reconnectAttempts = 0;
          if (!this.isMarkedAway && this.currentUser) {
            await this.trackCurrentSession(this.currentUser);
          }
          this.handlePresenceSync();
        } else if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
          this.isChannelSubscribed = false;
          this.notifyPresenceChange();
          this.scheduleReconnect();
        }
      });
    } catch (err) {
      console.warn('PresenceService subscription error:', err);
      this.isChannelSubscribed = false;
      this.scheduleReconnect();
      this.notifyPresenceChange();
    }
  }

  private scheduleReconnect() {
    if (!supabase || !this.currentUser || !this.currentUserId || !this.isInitialized) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (this.reconnectTimer) return;

    const delayMs = Math.min(30000, 1500 * Math.pow(2, this.reconnectAttempts));
    this.reconnectAttempts = Math.min(this.reconnectAttempts + 1, 5);

    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      if (this.currentUser && this.isInitialized && !this.isChannelSubscribed) {
        this.connectChannel();
      }
    }, delayMs);
  }

  private startHeartbeat() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
    }
    this.heartbeatTimer = setInterval(() => {
      if (!this.isInitialized || !this.currentUser) return;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
      if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

      if (this.channel && this.isChannelSubscribed) {
        if (!this.isMarkedAway) {
          this.trackCurrentSession(this.currentUser);
        }
        this.handlePresenceSync();
      } else {
        this.connectChannel();
      }
    }, 30000);
  }

  private isSelfActive(): boolean {
    if (!this.currentUserId || this.isMarkedAway) return false;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return false;
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return false;
    return true;
  }

  private recordSelfPresence(currentUser: UserProfile) {
    const currentNote = this.userFaithNotesMap.get(currentUser.id);
    const selfPayload: PresenceUserPayload = {
      userId: currentUser.id,
      sessionId: this.sessionId,
      name: currentUser.name,
      role: currentUser.roleTitle,
      avatar: currentUser.avatar,
      onlineAt: new Date().toISOString(),
      device: typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
      faithNote: currentNote
    };
    this.onlineUsersMap.set(currentUser.id, [selfPayload]);
  }

  public shareStatus(user: UserProfile, enabled: boolean) {
    localStorage.setItem('bjc-status-'+user.id, String(enabled));
    if (!enabled) void this.channel?.untrack();
    else if (this.isChannelSubscribed) void this.trackCurrentSession(user);
  }

  private async trackCurrentSession(currentUser: UserProfile) {
    if (!this.channel || localStorage.getItem('bjc-status-'+currentUser.id)==='false') return;
    try {
      const currentNote = this.userFaithNotesMap.get(currentUser.id);
      const payload: PresenceUserPayload = {
        userId: currentUser.id,
        sessionId: this.sessionId,
        name: currentUser.name,
        role: currentUser.roleTitle,
        avatar: currentUser.avatar,
        onlineAt: new Date().toISOString(),
        device: typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
        faithNote: currentNote
      };
      await this.channel.track(payload);
    } catch (e) {
      console.warn('trackCurrentSession error:', e);
    }
  }

  private handlePresenceSync() {
    if (!this.channel) return;
    try {
      const state = this.channel.presenceState() as Record<string, PresenceUserPayload[]>;
      const newMap = new Map<string, PresenceUserPayload[]>();

      // Check all remote users and collect faith notes
      Object.entries(state).forEach(([userId, presences]) => {
        if (Array.isArray(presences) && presences.length > 0) {
          newMap.set(userId, presences);
          const withNote = presences.find(p => p.faithNote && p.faithNote.trim());
          if (withNote?.faithNote) {
            this.userFaithNotesMap.set(userId, withNote.faithNote.trim());
          }
        } else if (this.onlineUsersMap.has(userId) && userId !== this.currentUserId) {
          this.lastSeenMap.set(userId, Date.now());
        }
      });

      // Preserve active self session only when genuinely active & online
      if (this.currentUserId && this.isSelfActive()) {
        const selfList = [...(newMap.get(this.currentUserId) || [])];
        if (!selfList.some(p => p.sessionId === this.sessionId)) {
          selfList.push({
            userId: this.currentUserId,
            sessionId: this.sessionId,
            name: this.currentUser?.name || '',
            role: this.currentUser?.roleTitle || '',
            avatar: this.currentUser?.avatar || '',
            onlineAt: new Date().toISOString(),
            device: typeof navigator !== 'undefined' && /iPhone|iPad|iPod|Android/i.test(navigator.userAgent) ? 'mobile' : 'desktop',
            faithNote: this.userFaithNotesMap.get(this.currentUserId)
          });
        }
        newMap.set(this.currentUserId, selfList);
      }

      // Mark disappeared users offline with current timestamp
      this.onlineUsersMap.forEach((_, userId) => {
        if (!newMap.has(userId) && userId !== this.currentUserId) {
          this.lastSeenMap.set(userId, Date.now());
        }
      });

      this.onlineUsersMap = newMap;
      this.saveLastSeenToStorage();
      this.saveFaithNotesToStorage();
      this.notifyPresenceChange();
    } catch (err) {
      console.warn('handlePresenceSync error:', err);
    }
  }

  private handleVisibilityHidden() {
    if (!this.currentUserId || !this.isInitialized) return;
    if (this.hiddenUntrackTimer) {
      clearTimeout(this.hiddenUntrackTimer);
    }
    // Grace period of 15s: quick notification checks or app switches won't flicker;
    // locking the phone or putting the PWA to sleep clears stale "Active Now" promptly.
    this.hiddenUntrackTimer = setTimeout(() => {
      this.hiddenUntrackTimer = null;
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden' && this.currentUserId) {
        this.isMarkedAway = true;
        this.lastSeenMap.set(this.currentUserId, Date.now());
        this.saveLastSeenToStorage();

        const currentSessions = this.onlineUsersMap.get(this.currentUserId) || [];
        const remaining = currentSessions.filter(p => p.sessionId !== this.sessionId);
        if (remaining.length > 0) {
          this.onlineUsersMap.set(this.currentUserId, remaining);
        } else {
          this.onlineUsersMap.delete(this.currentUserId);
        }

        try {
          if (this.channel && this.isChannelSubscribed) {
            this.channel.untrack();
          }
        } catch {}
        this.notifyPresenceChange();
      }
    }, 15000);
  }

  private handleVisibilityReturn() {
    if (this.hiddenUntrackTimer) {
      clearTimeout(this.hiddenUntrackTimer);
      this.hiddenUntrackTimer = null;
    }
    if (!this.currentUserId || !this.currentUser || !this.isInitialized) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    this.isMarkedAway = false;
    this.recordSelfPresence(this.currentUser);

    if (supabase) {
      if (this.channel && this.isChannelSubscribed) {
        this.trackCurrentSession(this.currentUser);
        this.handlePresenceSync();
      } else {
        this.connectChannel();
      }
    }
    this.notifyPresenceChange();
  }

  private handleNetworkReconnect() {
    this.isMarkedAway = false;
    if (this.currentUser && this.currentUserId && this.isInitialized) {
      this.recordSelfPresence(this.currentUser);
      this.connectChannel();
      this.notifyPresenceChange();
    }
  }

  private handleNetworkDisconnect() {
    if (this.currentUserId) {
      this.isChannelSubscribed = false;
      this.onlineUsersMap.clear();
      this.lastSeenMap.set(this.currentUserId, Date.now());
      this.saveLastSeenToStorage();
      this.notifyPresenceChange();
    }
  }

  private handlePageUnload() {
    if (this.currentUserId) {
      this.lastSeenMap.set(this.currentUserId, Date.now());
      this.saveLastSeenToStorage();
      try {
        if (this.channel) {
          this.channel.untrack();
        }
      } catch {}
    }
  }

  private notifyPresenceChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_presence_change', {
        detail: {
          onlineCount: this.getOnlineCount(),
          onlineUserIds: Array.from(this.onlineUsersMap.keys()),
          faithNotes: this.getAllFaithNotes()
        }
      }));
    }
  }

  /**
   * Get real faith note / thought status for a specific user.
   */
  public getUserFaithNote(userId?: string | null): string | undefined {
    if (!userId) return undefined;
    return this.userFaithNotesMap.get(userId);
  }

  /**
   * Set or update faith note for a user.
   */
  public setUserFaithNote(userId: string, note: string) {
    if (!userId) return;
    const trimmed = (note || '').trim();
    if (trimmed) {
      this.userFaithNotesMap.set(userId, trimmed);
    } else {
      this.userFaithNotesMap.delete(userId);
    }
    this.saveFaithNotesToStorage();
    this.notifyPresenceChange();
  }

  /**
   * Update current user's faith note and broadcast to Realtime presence channel.
   */
  public async updateFaithNote(note: string) {
    if (!this.currentUserId) return;
    this.setUserFaithNote(this.currentUserId, note);
    if (this.channel && this.isInitialized && this.isChannelSubscribed) {
      const u = this.currentUser || ({
        id: this.currentUserId,
        name: '',
        roleTitle: '',
        avatar: ''
      } as UserProfile);
      await this.trackCurrentSession(u);
    }
  }

  /**
   * Get all cached and active faith notes as a key-value record.
   */
  public getAllFaithNotes(): Record<string, string> {
    const obj: Record<string, string> = {};
    this.userFaithNotesMap.forEach((note, uid) => {
      obj[uid] = note;
    });
    return obj;
  }

  /**
   * Check if a specific user is currently active with an established connection.
   */
  public isUserOnline(userId?: string | null): boolean {
    if (!userId) return false;
    if (this.currentUserId && userId === this.currentUserId) {
      if (this.isSelfActive()) return true;
      const ownSessions = this.onlineUsersMap.get(userId);
      return Boolean(ownSessions && ownSessions.some(p => p.sessionId !== this.sessionId));
    }
    const sessions = this.onlineUsersMap.get(userId);
    return Boolean(sessions && sessions.length > 0);
  }

  /**
   * Get total number of distinct authenticated users currently online.
   */
  public getOnlineCount(includeSelf: boolean = true): number {
    return this.getOnlineUserIds(includeSelf).size;
  }

  /**
   * Get number of OTHER authenticated users currently online (excluding current user).
   */
  public getOtherOnlineCount(excludeUserId?: string | null): number {
    const excluded = excludeUserId || this.currentUserId;
    let count = 0;
    this.onlineUsersMap.forEach((sessions, uid) => {
      if (uid !== excluded && sessions && sessions.length > 0) {
        count++;
      }
    });
    return count;
  }

  /**
   * Check whether a group room has at least one OTHER member actively online.
   */
  public isAnyOtherMemberOnline(memberIds?: string[] | null, excludeUserId?: string | null): boolean {
    const excluded = excludeUserId || this.currentUserId;
    if (memberIds && memberIds.length > 0) {
      return memberIds.some((id) => id !== excluded && this.isUserOnline(id));
    }
    return this.getOtherOnlineCount(excluded) > 0;
  }

  /**
   * Count active online members for a specific group conversation.
   */
  public getRoomOnlineCount(memberIds?: string[] | null, includeSelf: boolean = true): number {
    if (memberIds && memberIds.length > 0) {
      let count = 0;
      const seen = new Set<string>();
      for (const id of memberIds) {
        if (!id || seen.has(id)) continue;
        if (!includeSelf && id === this.currentUserId) continue;
        seen.add(id);
        if (this.isUserOnline(id)) count++;
      }
      return count;
    }
    return this.getOnlineCount(includeSelf);
  }

  /**
   * Get first names of other online members in a room (or across the church hub).
   */
  public getOnlineOtherFirstNames(
    memberIds?: string[] | null,
    registeredUsers?: UserProfile[]
  ): string[] {
    const names: string[] = [];
    const seenIds = new Set<string>();
    const scopedSet = memberIds && memberIds.length > 0 ? new Set(memberIds) : null;

    this.onlineUsersMap.forEach((sessions, uid) => {
      if (!uid || uid === this.currentUserId || seenIds.has(uid)) return;
      if (scopedSet && !scopedSet.has(uid)) return;
      if (!sessions || sessions.length === 0) return;

      seenIds.add(uid);
      const fromPayload = sessions.find((s) => s.name && s.name.trim())?.name;
      const fromUser = registeredUsers?.find((u) => u.id === uid)?.name;
      const fullName = (fromPayload || fromUser || '').trim();
      if (fullName) {
        names.push(fullName.split(/\s+/)[0]);
      }
    });

    return names;
  }

  /**
   * Get set of distinct online user IDs.
   */
  public getOnlineUserIds(includeSelf: boolean = true): Set<string> {
    const set = new Set<string>();
    this.onlineUsersMap.forEach((sessions, uid) => {
      if (!includeSelf && uid === this.currentUserId) return;
      if (uid === this.currentUserId) {
        if (this.isUserOnline(uid)) set.add(uid);
      } else if (sessions && sessions.length > 0) {
        set.add(uid);
      }
    });
    return set;
  }

  /**
   * Get formatted last-seen text for an offline user.
   */
  public getLastSeenText(userId?: string | null, fallbackDate?: string | number): string {
    if (!userId) return 'Offline';
    if (this.isUserOnline(userId)) {
      return 'Active Now';
    }

    const recordedTime = this.lastSeenMap.get(userId);
    if (recordedTime) {
      return formatLastSeenTimestamp(recordedTime);
    }

    if (fallbackDate) {
      return formatLastSeenTimestamp(fallbackDate);
    }

    return 'Offline';
  }

  /**
   * Records a user's last activity timestamp manually (e.g. from message receipt)
   * without overwriting newer timestamps or marking currently active peers away.
   */
  public recordUserActivity(userId: string, timestampMs: number = Date.now()) {
    if (!userId || !timestampMs || Number.isNaN(timestampMs)) return;
    const prev = this.lastSeenMap.get(userId) || 0;
    if (timestampMs > prev) {
      this.lastSeenMap.set(userId, timestampMs);
      this.saveLastSeenToStorage();
    }
  }

  /**
   * Unsubscribe and cleanup presence channel.
   */
  public cleanup() {
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.hiddenUntrackTimer) {
      clearTimeout(this.hiddenUntrackTimer);
      this.hiddenUntrackTimer = null;
    }
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = null;
    }
    if (this.channel && supabase) {
      try {
        this.channel.untrack();
        supabase.removeChannel(this.channel);
      } catch {}
      this.channel = null;
    }
    this.onlineUsersMap.clear();
    this.currentUser = null;
    this.currentUserId = null;
    this.isInitialized = false;
    this.isChannelSubscribed = false;
    this.isMarkedAway = false;
    this.reconnectAttempts = 0;
  }
}

export const PresenceService = new PresenceServiceImpl();
