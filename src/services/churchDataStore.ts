import { 
  Song, Singer, WorshipSetlist, Ministry, ChurchEvent, Announcement, 
  PrayerRequest, UserProfile, UserRole, CommunityPost, ChatRoom, ChatMessage,
  NotificationItem, MinistryJoinRequest, MusicalKey
} from '../types';
import { 
  INITIAL_SONGS, INITIAL_SINGERS, INITIAL_SETLISTS, INITIAL_MINISTRIES, 
  INITIAL_EVENTS, INITIAL_ANNOUNCEMENTS, INITIAL_PRAYER_REQUESTS, INITIAL_USERS,
  INITIAL_CHAT_ROOMS, INITIAL_POSTS 
} from './initialData';
import { supabase } from '../lib/supabase';
import { MinistryStore, MinistryId } from './ministryStore';
import { StorageManager } from './storageManager';
import { MemberModerationService } from './memberModerationService';

// Local storage storage keys
const KEY_SONGS = 'bjc_songs_v2';
const KEY_SINGERS = 'bjc_singers_v2';
const KEY_SETLISTS = 'bjc_setlists_v2';
const KEY_MINISTRIES = 'bjc_ministries_v4';
const KEY_EVENTS = 'bjc_events_v2';
const KEY_ANNOUNCEMENTS = 'bjc_announcements_v4';
const KEY_PRAYERS = 'bjc_prayers_v4';
const KEY_POSTS = 'bjc_posts_v4';
const KEY_CHAT_ROOMS = 'bjc_chat_rooms_v4';
const KEY_CHAT_MESSAGES = 'bjc_chat_messages_v4';
const KEY_NOTIFICATIONS = 'bjc_notifications_v4';
const KEY_JOIN_REQUESTS = 'bjc_join_requests_v4';
const KEY_CURRENT_USER_ID = 'bjc_current_user_id_v4';
const KEY_USERS = 'bjc_users_v4';
const KEY_WORSHIP_PREFS = 'bjc_worship_prefs_v1';

export class ChurchDataStore {
  // Load helper with fallback
  private static load<T>(key: string, fallback: T): T {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) return fallback;
      return JSON.parse(raw);
    } catch {
      return fallback;
    }
  }

  private static save<T>(key: string, data: T) {
    StorageManager.safeSetItem(key, JSON.stringify(data));
  }

  // --- USER & ROLE MANAGEMENT ---
  private static _lastUsersFetchTime = 0;
  private static _cachedUsers: UserProfile[] = [];

  static getUsers(): UserProfile[] {
    const list = this.load<UserProfile[]>(KEY_USERS, supabase ? [] : INITIAL_USERS);
    // Ensure all users have a username, exclude deleted members & guests, and attach active restrictions
    const seenIds = new Set<string>();
    const normalized = list
      .filter((u) => {
        if (!u || !u.id || u.id === 'guest-visitor') return false;
        const uname = u.username || u.name.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (MemberModerationService.isMemberDeleted(u.id, uname)) return false;
        if (seenIds.has(u.id)) return false;
        seenIds.add(u.id);
        return true;
      })
      .map((u) => ({
        ...u,
        username: u.username || u.name.toLowerCase().replace(/[^a-z0-9]/g, '')
      }));
    return MemberModerationService.attachRestrictionsToUsers(normalized);
  }

  static async fetchUsersFromCloud(force = false, requireCloud = false): Promise<UserProfile[]> {
    if (!supabase) {
      if (requireCloud) throw new Error("Member directory unavailable");
      return this.getUsers();
    }
    const now = Date.now();
    if (!requireCloud && !force && now - this._lastUsersFetchTime < 60000) {
      return MemberModerationService.attachRestrictionsToUsers(this._cachedUsers);
    }
    try {
      const client = supabase;
      const page = (offset: number) => client.from('church_members_auth')
        .select('id, name, username, email, role, role_title, avatar, bio, lockout_until, created_at', { count: 'exact' })
        .order('created_at').order('id')
        .range(offset, offset + 499);
      const [first] = await Promise.all([
        page(0),
        MemberModerationService.fetchRestrictionsFromCloud(force),
        MemberModerationService.fetchDeletedMembersFromCloud(force)
      ]);
      if (first.error) throw first.error;
      const data = first.data;
      while (first.count !== null && data.length < first.count) {
        const next = await page(data.length);
        if (next.error || !next.data.length || next.count !== first.count) {
          throw new Error('Member directory changed during sync. Try again.');
        }
        data.push(...next.data);
      }

      const localUsers = new Map(this.getUsers().map(user => [user.id, user]));
      const seenCloudIds = new Set<string>();
      const mapped: UserProfile[] = data
        .filter((d) => {
          if (!d || !d.id || d.id === 'guest-visitor') return false;
          if (MemberModerationService.isMemberDeleted(d.id, d.username)) return false;
          if (seenCloudIds.has(d.id)) return false;
          seenCloudIds.add(d.id);
          return true;
        })
        .map(d => {
          const existing = localUsers.get(d.id);
          const isPending = d.role === 'ministry_member' && Boolean(
            d.role_title && d.role_title.toLowerCase().includes('pending')
          );
          const isSuspended = Boolean(
            d.lockout_until && new Date(d.lockout_until).getTime() > Date.now()
          );
          return {
            id: d.id,
            name: d.name,
            username: d.username,
            email: d.email,
            role: d.role as UserRole,
            roleTitle: d.role_title || (isPending ? 'Ministry Member (Pending)' : 'Church Member'),
            avatar: d.avatar || '/icons/church-logo.png',
            bio: d.bio || 'Faithful member of Beholding Jesus Church.',
            ministryIds: existing?.ministryIds || [],
            approvalStatus: isPending ? 'pending' : 'active',
            isSuspended,
            targetMinistryId: existing?.targetMinistryId,
            ministryMessage: existing?.ministryMessage,
            joinedDate: d.created_at || ''
          };
        });
      this.save(KEY_USERS, mapped);
      this._lastUsersFetchTime = Date.now();
      this._cachedUsers = mapped;

      // If current logged-in user is among the fetched cloud users, refresh active session; if deleted, sign out
      try {
        const sessRaw = localStorage.getItem('bjc_auth_session_v1');
        if (sessRaw) {
          const sess = JSON.parse(sessRaw);
          const isDeleted = MemberModerationService.isMemberDeleted(sess.userId, sess.username);
          const freshMe = mapped.find(u => u.id === sess.userId);
          if (isDeleted || (!freshMe && sess.userId !== 'usr-owner-001')) {
            localStorage.removeItem('bjc_auth_session_v1');
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('bjc_auth_change'));
            }
          } else if (freshMe) {
            sess.role = freshMe.role;
            sess.user = MemberModerationService.attachRestrictionsToUsers([freshMe])[0];
            localStorage.setItem('bjc_auth_session_v1', JSON.stringify(sess));
            if (typeof window !== 'undefined') {
              window.dispatchEvent(new Event('bjc_auth_change'));
            }
          }
        }
      } catch {}

      const enriched = MemberModerationService.attachRestrictionsToUsers(mapped);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('bjc_users_change'));
      }
      return enriched;
    } catch (e) {
      if (requireCloud) throw e;
      console.warn('fetchUsersFromCloud error:', e);
    }
    const fallback = this.getUsers();
    this._cachedUsers = fallback;
    return fallback;
  }

  static addUser(user: UserProfile): void {
    const users = this.getUsers();
    const existingIndex = users.findIndex(u => u.id === user.id || u.username?.toLowerCase() === user.username?.toLowerCase());
    if (existingIndex >= 0) {
      users[existingIndex] = { ...users[existingIndex], ...user };
    } else {
      users.push(user);
    }
    this.save(KEY_USERS, users);
    this._cachedUsers = users;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_users_change'));
    }
  }

  static updateUser(user: Partial<UserProfile> & { id: string }): UserProfile {
    const users = this.getUsers();
    const idx = users.findIndex(u => u.id === user.id);
    if (idx >= 0) {
      users[idx] = { ...users[idx], ...user };
      this.save(KEY_USERS, users);
      this._cachedUsers = users;
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('bjc_users_change'));
      }
      return users[idx];
    }
    return user as UserProfile;
  }

  static async updateProfile(user: Partial<UserProfile> & { id: string }): Promise<UserProfile> {
    const updated = this.updateUser(user);

    // Also update active session if current user
    try {
      const sessRaw = localStorage.getItem('bjc_auth_session_v1');
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (sess && (sess.userId === user.id || sess.username?.toLowerCase() === updated.username?.toLowerCase())) {
          sess.name = updated.name;
          sess.avatar = updated.avatar;
          localStorage.setItem('bjc_auth_session_v1', JSON.stringify(sess));
        }
      }
    } catch {
      // ignore
    }

    // Sync to Supabase church_members_auth
    if (supabase) {
      try {
        const updateData: any = {
          name: updated.name,
          avatar: updated.avatar,
          bio: updated.bio,
          role_title: updated.roleTitle,
          updated_at: new Date().toISOString()
        };
        await supabase
          .from('church_members_auth')
          .update(updateData)
          .eq('id', updated.id);
      } catch (e) {
        console.warn('updateProfile cloud sync error:', e);
      }
    }

    // Dispatch auth change event so UI across the app updates immediately
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_auth_change', { detail: updated }));
    }

    return updated;
  }

  static async deleteUser(userId: string, actorName?: string): Promise<boolean> {
    if (!userId || userId === 'usr-owner-001') {
      return false;
    }

    const existingList = this.load<UserProfile[]>(KEY_USERS, INITIAL_USERS);
    const targetUser = existingList.find(u => u.id === userId);
    const targetUsername = targetUser?.username?.toLowerCase();

    if (targetUsername === 'johnmiko') {
      return false;
    }

    const users = existingList.filter(u => u.id !== userId);
    this.save(KEY_USERS, users);
    this._cachedUsers = this._cachedUsers.filter(u => u.id !== userId);

    // Remove from AuthService credentials store
    try {
      const credsRaw = localStorage.getItem('bjc_auth_credentials_v1');
      if (credsRaw) {
        const creds = JSON.parse(credsRaw);
        if (Array.isArray(creds)) {
          const filtered = creds.filter(
            (c: any) =>
              c.userId !== userId &&
              (!targetUsername || c.username?.toLowerCase() !== targetUsername)
          );
          StorageManager.safeSetItem('bjc_auth_credentials_v1', JSON.stringify(filtered));
        }
      }
    } catch {}

    // Remove from custom credentials if present
    try {
      const credsRaw = localStorage.getItem('bjc_custom_credentials');
      if (credsRaw) {
        const creds = JSON.parse(credsRaw);
        delete creds[userId];
        localStorage.setItem('bjc_custom_credentials', JSON.stringify(creds));
      }
    } catch {}

    // If deleted user is currently signed in on this device, clear session
    try {
      const sessRaw = localStorage.getItem('bjc_auth_session_v1');
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (
          sess &&
          (sess.userId === userId ||
            (targetUsername && sess.username?.toLowerCase() === targetUsername))
        ) {
          localStorage.removeItem('bjc_auth_session_v1');
          window.dispatchEvent(new Event('bjc_auth_change'));
        }
      }
    } catch {}

    // Record tombstone + lift any restriction
    await MemberModerationService.markMemberDeleted(userId, targetUsername, actorName);

    // Delete from Supabase church_members_auth if configured
    if (supabase) {
      try {
        await supabase.from('church_members_auth').delete().eq('id', userId);
        if (targetUsername) {
          await supabase.from('church_members_auth').delete().eq('username', targetUsername);
        }
      } catch (e) {
        console.warn('deleteUser cloud error:', e);
      }
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_users_change'));
      window.dispatchEvent(new Event('storage'));
    }

    return true;
  }

  static getCurrentUser(): UserProfile | null {
    // Check if an active authenticated session exists
    try {
      const sessRaw = localStorage.getItem('bjc_auth_session_v1');
      if (sessRaw) {
        const sess = JSON.parse(sessRaw);
        if (sess && sess.userId && new Date(sess.expiresAt).getTime() > Date.now()) {
          if (MemberModerationService.isMemberDeleted(sess.userId, sess.username)) {
            localStorage.removeItem('bjc_auth_session_v1');
            return null;
          }
          // 1. If full user profile was stored directly in session, use it immediately with live restriction attached
          if (sess.user && (sess.user.id === sess.userId || (sess.username && sess.user.username?.toLowerCase() === sess.username.toLowerCase()))) {
            return MemberModerationService.attachRestrictionsToUsers([sess.user])[0] || sess.user;
          }
          const users = this.getUsers();
          const found = users.find(u => u.id === sess.userId || (sess.username && u.username?.toLowerCase() === sess.username.toLowerCase()));
          if (found) return found;
        }
      }
    } catch {
      // ignore
    }

    // Do NOT automatically authenticate visitors as the App Owner!
    // A visitor must log in through Supabase / AuthService before getting a user profile.
    return null;
  }

  // Safe non-privileged fallback for internal service calls if user session is absent
  static getRequiredCurrentUser(): UserProfile {
    const user = this.getCurrentUser();
    if (user) return user;
    return {
      id: 'guest-visitor',
      name: 'Church Visitor',
      username: 'visitor',
      email: 'visitor@beholdingjesus.org',
      role: 'regular_member',
      roleTitle: 'Church Guest',
      avatar: '/icons/church-logo.png',
      bio: 'Visitor of Beholding Jesus Church.',
      ministryIds: [],
      joinedDate: new Date().toISOString().split('T')[0]
    };
  }

  static setCurrentUser(userId: string): UserProfile {
    localStorage.setItem(KEY_CURRENT_USER_ID, userId);
    const u = this.getCurrentUser();
    return u || this.getRequiredCurrentUser();
  }

  static hasRole(allowedRoles: UserRole[]): boolean {
    const user = this.getCurrentUser();
    if (!user) return false;
    return allowedRoles.includes(user.role);
  }

  // --- WORSHIP: SONGS, SINGERS & VOCAL KEYS ---
  private static _lastSongsFetchTime = 0;
  private static _cachedSongs: Song[] = [];

  static getSongs(): Song[] {
    return this.load<Song[]>(KEY_SONGS, INITIAL_SONGS);
  }

  static async fetchSongsFromCloud(force: boolean = false): Promise<Song[]> {
    if (!supabase) return this.getSongs();
    const now = Date.now();
    if (!force && this._cachedSongs.length > 0 && now - this._lastSongsFetchTime < 120000) {
      return this._cachedSongs;
    }
    try {
      const { data, error } = await supabase
        .from('church_songs')
        .select('id, title, artist, composer, genre, tempo, original_key, mood, notes, lyrics, audio_url, singers, created_at, created_by')
        .order('created_at', { ascending: false })
        .limit(100);

      if (data && !error) {
        const localSongs = this.getSongs();
        const mapped: Song[] = data.map(d => {
          const localMatch = localSongs.find(ls => ls.id === d.id);
          // Preserve local singer vocal key assignments if cloud is empty or outdated
          const mergedSingers = (Array.isArray(d.singers) && d.singers.length > 0)
            ? d.singers
            : (localMatch?.singers || []);

          return {
            id: d.id,
            title: d.title,
            artist: d.artist || '',
            composer: d.composer || '',
            genre: d.genre || 'Worship',
            tempo: d.tempo || '72',
            originalKey: (d.original_key as MusicalKey) || 'D',
            mood: d.mood || '',
            notes: d.notes || '',
            lyrics: d.lyrics || '',
            audioUrl: d.audio_url || '',
            createdAt: d.created_at,
            createdBy: d.created_by,
            singers: mergedSingers
          };
        });

        // Retain any local songs not yet returned by cloud query
        localSongs.forEach(ls => {
          if (!mapped.some(m => m.id === ls.id)) {
            mapped.push(ls);
          }
        });

        this.save(KEY_SONGS, mapped);
        this._cachedSongs = mapped;
        this._lastSongsFetchTime = Date.now();
        return mapped;
      }
    } catch (e) {
      console.warn('fetchSongsFromCloud error:', e);
    }
    const fallback = this.getSongs();
    this._cachedSongs = fallback;
    return fallback;
  }

  static saveSong(song: Partial<Song> & { title: string; originalKey: string }): Song {
    const songs = this.getSongs();
    const currentUser = this.getCurrentUser();
    let saved: Song;

    if (song.id) {
      const idx = songs.findIndex(s => s.id === song.id);
      if (idx >= 0) {
        songs[idx] = { ...songs[idx], ...song } as Song;
        saved = songs[idx];
      } else {
        saved = song as Song;
        songs.unshift(saved);
      }
    } else {
      saved = {
        id: `song-${Date.now()}`,
        title: song.title,
        artist: song.artist || '',
        composer: song.composer || '',
        genre: song.genre || 'Worship',
        tempo: song.tempo || '72',
        originalKey: (song.originalKey as MusicalKey) || 'D',
        mood: song.mood || '',
        notes: song.notes || '',
        lyrics: song.lyrics || '',
        audioUrl: song.audioUrl || '',
        createdAt: new Date().toISOString(),
        createdBy: currentUser ? currentUser.name : 'Worship Team',
        singers: song.singers || []
      };
      songs.unshift(saved);
    }

    this.save(KEY_SONGS, songs);

    if (supabase) {
      supabase.from('church_songs').upsert({
        id: saved.id,
        title: saved.title,
        artist: saved.artist,
        composer: saved.composer,
        genre: saved.genre,
        tempo: saved.tempo,
        original_key: saved.originalKey,
        mood: saved.mood,
        notes: saved.notes,
        lyrics: saved.lyrics,
        audio_url: saved.audioUrl,
        singers: saved.singers || [],
        created_by: saved.createdBy
      }).then();
    }

    return saved;
  }

  static deleteSong(songId: string): Song[] {
    const songs = this.getSongs().filter(s => s.id !== songId);
    this.save(KEY_SONGS, songs);

    if (supabase) {
      supabase.from('church_songs').delete().eq('id', songId).then();
    }

    return songs;
  }

  private static _lastSingersFetchTime = 0;
  private static _cachedSingers: Singer[] = [];

  static getSingers(): Singer[] {
    return this.load<Singer[]>(KEY_SINGERS, INITIAL_SINGERS);
  }

  static async fetchSingersFromCloud(force: boolean = false): Promise<Singer[]> {
    if (!supabase) return this.getSingers();
    const now = Date.now();
    if (!force && this._cachedSingers.length > 0 && now - this._lastSingersFetchTime < 120000) {
      return this._cachedSingers;
    }
    try {
      const { data, error } = await supabase
        .from('church_singers')
        .select('id, name, profile_picture, default_role, vocal_range, notes, assigned_songs_count')
        .order('created_at', { ascending: false })
        .limit(100);

      if (data && !error) {
        const localSingers = this.getSingers();
        const mapped: Singer[] = data.map(d => ({
          id: d.id,
          name: d.name,
          profilePicture: d.profile_picture || '/icons/church-logo.png',
          defaultRole: d.default_role || 'Lead',
          vocalRange: d.vocal_range || '',
          notes: d.notes || '',
          assignedSongsCount: d.assigned_songs_count || 0
        }));

        // Preserve local singers that might not have synchronized yet
        localSingers.forEach(ls => {
          if (!mapped.some(m => m.id === ls.id)) {
            mapped.push(ls);
          }
        });

        this.save(KEY_SINGERS, mapped);
        this._cachedSingers = mapped;
        this._lastSingersFetchTime = Date.now();
        return mapped;
      }
    } catch (e) {
      console.warn('fetchSingersFromCloud error:', e);
    }
    const fallback = this.getSingers();
    this._cachedSingers = fallback;
    return fallback;
  }

  static saveSinger(singer: Partial<Singer> & { name: string }): Singer {
    const singers = this.getSingers();
    let saved: Singer;

    if (singer.id) {
      const idx = singers.findIndex(s => s.id === singer.id);
      if (idx >= 0) {
        singers[idx] = { ...singers[idx], ...singer };
        saved = singers[idx];
      } else {
        saved = singer as Singer;
      }
    } else {
      saved = {
        id: `singer-${Date.now()}`,
        name: singer.name,
        profilePicture: singer.profilePicture || '/icons/church-logo.png',
        defaultRole: singer.defaultRole || 'Lead / Soprano',
        vocalRange: singer.vocalRange || 'C3 – C5',
        notes: singer.notes || '',
        assignedSongsCount: 0
      };
      singers.push(saved);
    }

    this.save(KEY_SINGERS, singers);

    if (supabase) {
      supabase.from('church_singers').upsert({
        id: saved.id,
        name: saved.name,
        profile_picture: saved.profilePicture,
        default_role: saved.defaultRole,
        vocal_range: saved.vocalRange,
        notes: saved.notes,
        assigned_songs_count: saved.assignedSongsCount || 0
      }).then();
    }

    return saved;
  }

  static deleteSinger(singerId: string): Singer[] {
    const singers = this.getSingers().filter(s => s.id !== singerId);
    this.save(KEY_SINGERS, singers);

    if (supabase) {
      supabase.from('church_singers').delete().eq('id', singerId).then();
    }

    // Also remove singer from songs
    const songs = this.getSongs();
    songs.forEach(song => {
      song.singers = song.singers.filter(s => s.singerId !== singerId);
    });
    this.save(KEY_SONGS, songs);

    return singers;
  }

  // Add/Update Vocal Keys for Singer on a specific song (Flowchart Step 3)
  static addVocalKeysToSong(params: {
    songId: string;
    singerId: string;
    singerName: string;
    role: 'Lead' | 'Backup' | 'Duet' | 'Choir' | 'Acoustic Lead';
    keys: {
      key: MusicalKey;
      notation: string;
      range?: string;
      notes?: string;
    }[];
  }): Song | null {
    const songs = this.getSongs();
    const song = songs.find(s => s.id === params.songId);
    if (!song) return null;

    if (!song.singers) song.singers = [];
    const existingAssignment = song.singers.find(s => s.singerId === params.singerId);

    const formattedKeys = params.keys.map(k => ({
      id: `k-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
      key: k.key,
      notation: k.notation,
      range: k.range || 'C3 – C5',
      notes: k.notes || ''
    }));

    if (existingAssignment) {
      existingAssignment.role = params.role;
      existingAssignment.keys = [...existingAssignment.keys, ...formattedKeys];
    } else {
      song.singers.push({
        id: `vocal-${Date.now()}`,
        singerId: params.singerId,
        singerName: params.singerName,
        role: params.role,
        keys: formattedKeys
      });
    }

    this.save(KEY_SONGS, songs);

    // Sync vocal key assignments to Supabase Cloud
    if (supabase) {
      supabase.from('church_songs').update({
        singers: song.singers
      }).eq('id', song.id).then();
    }

    return song;
  }

  static deleteSingerKey(songId: string, singerId: string, keyId: string): Song | null {
    const songs = this.getSongs();
    const song = songs.find(s => s.id === songId);
    if (!song) return null;

    const assignment = song.singers.find(s => s.singerId === singerId);
    if (assignment) {
      assignment.keys = assignment.keys.filter(k => k.id !== keyId);
      if (assignment.keys.length === 0) {
        // remove assignment if no keys remain
        song.singers = song.singers.filter(s => s.singerId !== singerId);
      }
    }

    this.save(KEY_SONGS, songs);

    // Sync updated assignments to Supabase Cloud
    if (supabase) {
      supabase.from('church_songs').update({
        singers: song.singers
      }).eq('id', song.id).then();
    }

    return song;
  }

  // --- WORSHIP SETLISTS ---
  static getSetlists(): WorshipSetlist[] {
    return this.load<WorshipSetlist[]>(KEY_SETLISTS, INITIAL_SETLISTS);
  }

  static saveSetlist(setlist: WorshipSetlist): WorshipSetlist {
    const list = this.getSetlists();
    const idx = list.findIndex(s => s.id === setlist.id);
    if (idx >= 0) {
      list[idx] = setlist;
    } else {
      list.unshift(setlist);
    }
    this.save(KEY_SETLISTS, list);
    return setlist;
  }

  // --- MINISTRIES (Only Multi Media, Worship Team, and Usher) ---
  static getMinistries(): Ministry[] {
    const list = this.load<Ministry[]>(KEY_MINISTRIES, INITIAL_MINISTRIES);
    const allowed = ['ministry-multimedia', 'ministry-worship', 'ministry-usher'];
    const filtered = list.filter(m => allowed.includes(m.id));
    if (filtered.length === 3) {
      return filtered;
    }
    this.save(KEY_MINISTRIES, INITIAL_MINISTRIES);
    return INITIAL_MINISTRIES;
  }

  private static _lastJoinReqFetchTime = 0;
  private static _cachedJoinReqs: MinistryJoinRequest[] = [];

  static getJoinRequests(): MinistryJoinRequest[] {
    return this.load<MinistryJoinRequest[]>(KEY_JOIN_REQUESTS, []);
  }

  static async fetchJoinRequestsFromCloud(force: boolean = false): Promise<MinistryJoinRequest[]> {
    if (!supabase) return this.getJoinRequests();
    const now = Date.now();
    if (!force && this._cachedJoinReqs.length > 0 && now - this._lastJoinReqFetchTime < 60000) {
      return this._cachedJoinReqs;
    }
    try {
      const { data, error } = await supabase
        .from('church_prayer_requests')
        .select('id, title, description, category, user_id, author_name, target_ministry_id, is_answered, testimony_text, created_at')
        .eq('category', 'sys_ministry_join_request')
        .order('created_at', { ascending: false })
        .limit(50);

      if (data && !error) {
        const cloudRequests: MinistryJoinRequest[] = data.map(d => {
          let ministryId = d.target_ministry_id || 'ministry-worship';
          let ministryName = d.title || 'Ministry';
          if (d.title && d.title.includes(':::')) {
            const parts = d.title.split(':::');
            ministryId = parts[0];
            ministryName = parts[1];
          }
          return {
            id: d.id,
            ministryId,
            ministryName,
            userId: d.user_id,
            userName: d.author_name,
            userEmail: `${d.user_id}@beholdingjesus.org`,
            experience: d.description || '',
            status: (d.testimony_text as any) || (d.is_answered ? 'approved' : 'pending'),
            requestedAt: d.created_at
          };
        });

        const localRequests = this.getJoinRequests();

        // If any request in cloud is approved for (userId, ministryId), mark all matching local requests approved
        cloudRequests.forEach(cr => {
          if (cr.status === 'approved') {
            localRequests.forEach(lr => {
              if (lr.userId === cr.userId && lr.ministryId === cr.ministryId) {
                lr.status = 'approved';
              }
            });
          }
        });

        // Merge with any local join requests to ensure complete coverage
        const mergedMap = new Map<string, MinistryJoinRequest>();
        
        cloudRequests.forEach(r => mergedMap.set(r.id, r));
        localRequests.forEach(r => {
          if (!mergedMap.has(r.id)) {
            mergedMap.set(r.id, r);
            // Upsert unsynced local request to cloud
            supabase?.from('church_prayer_requests').upsert({
              id: r.id,
              user_id: r.userId,
              author_name: r.userName,
              is_anonymous: false,
              category: 'sys_ministry_join_request',
              title: `${r.ministryId}:::${r.ministryName}`,
              description: r.experience || '',
              visibility: 'admin_only',
              target_ministry_id: r.ministryId,
              is_answered: r.status === 'approved',
              testimony_text: r.status,
              created_at: r.requestedAt
            }).then();
          }
        });

        const merged = Array.from(mergedMap.values());
        this.save(KEY_JOIN_REQUESTS, merged);
        this._lastJoinReqFetchTime = Date.now();
        this._cachedJoinReqs = merged;

        // If the current logged-in user has an approved join request, upgrade active session immediately
        const curr = this.getCurrentUser();
        if (curr) {
          const userApprovedMins = merged.filter(cr => cr.userId === curr.id && cr.status === 'approved').map(cr => cr.ministryId);
          if (userApprovedMins.length > 0 && curr.role !== 'super_admin' && curr.role !== 'pastor' && curr.role !== 'church_admin') {
            let changed = false;
            if (curr.role !== 'ministry_member') {
              curr.role = 'ministry_member';
              curr.roleTitle = 'Ministry Member';
              curr.approvalStatus = 'active';
              changed = true;
            }
            const currentMins = curr.ministryIds || [];
            const newMins = Array.from(new Set([...currentMins, ...userApprovedMins]));
            if (newMins.length !== currentMins.length) {
              curr.ministryIds = newMins;
              changed = true;
            }
            if (changed) {
              try {
                const sessRaw = localStorage.getItem('bjc_auth_session_v1');
                if (sessRaw) {
                  const sess = JSON.parse(sessRaw);
                  sess.role = 'ministry_member';
                  sess.user = curr;
                  localStorage.setItem('bjc_auth_session_v1', JSON.stringify(sess));
                }
              } catch {}
              this.updateUser(curr);
              if (typeof window !== 'undefined') {
                window.dispatchEvent(new Event('bjc_auth_change'));
              }
            }
          }
        }

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('bjc_join_requests_change'));
        }
        return merged;
      }
    } catch (e) {
      console.warn('fetchJoinRequestsFromCloud error:', e);
    }
    const fallback = this.getJoinRequests();
    this._cachedJoinReqs = fallback;
    return fallback;
  }

  static async syncCurrentUserFromCloud(): Promise<UserProfile | null> {
    try {
      const sessRaw = localStorage.getItem('bjc_auth_session_v1');
      if (!sessRaw) return null;
      const sess = JSON.parse(sessRaw);
      if (!sess || !sess.userId) return null;

      if (!supabase) return this.getCurrentUser();

      // 1. Fetch fresh user row from church_members_auth + restrictions + deleted tombstones
      const [{ data: cloudMember, error: memberErr }] = await Promise.all([
        supabase
          .from('church_members_auth')
          .select('id, name, username, email, role, role_title, avatar, bio, lockout_until, created_at')
          .eq('id', sess.userId)
          .maybeSingle(),
        MemberModerationService.fetchRestrictionsFromCloud(true),
        MemberModerationService.fetchDeletedMembersFromCloud(true)
      ]);

      if (localStorage.getItem('bjc_auth_session_v1') !== sessRaw) return this.getCurrentUser();
      if (
        MemberModerationService.isMemberDeleted(sess.userId, sess.username) ||
        (!memberErr && !cloudMember && sess.userId !== 'usr-owner-001' && sess.username?.toLowerCase() !== 'johnmiko')
      ) {
        localStorage.removeItem('bjc_auth_session_v1');
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('bjc_auth_change'));
        }
        return null;
      }

      // 2. Fetch any approved ministry join requests for this user
      const { data: approvedReqs } = await supabase
        .from('church_prayer_requests')
        .select('target_ministry_id, title')
        .eq('category', 'sys_ministry_join_request')
        .eq('user_id', sess.userId)
        .or('is_answered.eq.true,testimony_text.eq.approved');

      const approvedMinistryIds: string[] = [];
      if (approvedReqs) {
        approvedReqs.forEach(r => {
          let minId = r.target_ministry_id;
          if (!minId && r.title && r.title.includes(':::')) {
            minId = r.title.split(':::')[0];
          }
          if (minId && !approvedMinistryIds.includes(minId)) {
            approvedMinistryIds.push(minId);
          }
        });
      }

      if (!cloudMember) return this.getCurrentUser();
      const existingUser = this.getCurrentUser();
      const currentRole = cloudMember ? cloudMember.role : existingUser?.role || 'regular_member';
      const isPending = Boolean(cloudMember?.role_title && cloudMember.role_title.toLowerCase().includes('pending'));
      const hasLeadershipRole = ['super_admin', 'church_admin', 'admin', 'pastor', 'ministry_leader'].includes(currentRole);

      const finalRole = hasLeadershipRole
        ? currentRole
        : (approvedMinistryIds.length > 0 || currentRole === 'ministry_member')
        ? 'ministry_member'
        : currentRole;
      const finalRoleTitle = hasLeadershipRole
        ? (cloudMember?.role_title || existingUser?.roleTitle || 'Administrator')
        : finalRole === 'ministry_member'
        ? (cloudMember?.role_title && !isPending ? cloudMember.role_title : 'Ministry Member')
        : (cloudMember?.role_title || 'Church Member');
      const finalApproval = (finalRole === 'ministry_member' && !isPending) ? 'active' : (isPending ? 'pending' : 'active');
      const isSuspended = Boolean(cloudMember?.lockout_until && new Date(cloudMember.lockout_until).getTime() > Date.now());

      const mergedMinistryIds = Array.from(new Set([
        ...(existingUser?.ministryIds || []),
        ...approvedMinistryIds
      ]));

      const updatedUser: UserProfile = {
        id: sess.userId,
        name: cloudMember?.name || existingUser?.name || sess.username,
        username: cloudMember?.username || sess.username,
        email: cloudMember?.email || existingUser?.email || `${sess.username}@beholdingjesus.org`,
        role: finalRole as UserRole,
        roleTitle: finalRoleTitle,
        avatar: cloudMember?.avatar || existingUser?.avatar || '/icons/church-logo.png',
        bio: cloudMember?.bio || existingUser?.bio || 'Faithful member of Beholding Jesus Church.',
        ministryIds: mergedMinistryIds,
        approvalStatus: finalApproval,
        isSuspended,
        joinedDate: cloudMember?.created_at ? cloudMember.created_at.split('T')[0] : existingUser?.joinedDate || '2026-11-04'
      };

      if (localStorage.getItem('bjc_auth_session_v1') !== sessRaw) return this.getCurrentUser();
      sess.role = updatedUser.role;
      sess.user = updatedUser;
      localStorage.setItem('bjc_auth_session_v1', JSON.stringify(sess));

      this.addUser(updatedUser);

      if (typeof window !== 'undefined') {
        window.dispatchEvent(new Event('bjc_auth_change'));
      }

      return updatedUser;
    } catch (err) {
      console.warn('syncCurrentUserFromCloud error:', err);
      return this.getCurrentUser();
    }
  }

  static subscribeToJoinRequests(onUpdate: (reqs: MinistryJoinRequest[]) => void) {
    if (!supabase) return () => {};
    const channel = supabase
      .channel('public:sys_ministry_join_requests')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'church_prayer_requests' },
        async (payload: any) => {
          if (payload.new?.category === 'sys_ministry_join_request' || payload.old?.category === 'sys_ministry_join_request') {
            const fresh = await ChurchDataStore.fetchJoinRequestsFromCloud();
            onUpdate(fresh);
          }
        }
      )
      .subscribe();

    return () => {
      supabase.removeChannel(channel);
    };
  }

  static submitJoinRequest(ministryId: string, experience: string): MinistryJoinRequest {
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const ministries = this.getMinistries();
    const min = ministries.find(m => m.id === ministryId);
    const requests = this.getJoinRequests();

    const newReq: MinistryJoinRequest = {
      id: `req-${Date.now()}`,
      ministryId,
      ministryName: min ? min.name : 'Ministry',
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      experience,
      status: 'pending',
      requestedAt: new Date().toISOString()
    };

    requests.unshift(newReq);
    this.save(KEY_JOIN_REQUESTS, requests);
    this._lastJoinReqFetchTime = 0;

    // Sync to Supabase Cloud immediately so Super Admin on any device sees it
    if (supabase) {
      supabase.from('church_prayer_requests').upsert({
        id: newReq.id,
        user_id: newReq.userId,
        author_name: newReq.userName,
        is_anonymous: false,
        category: 'sys_ministry_join_request',
        title: `${ministryId}:::${newReq.ministryName}`,
        description: experience || '',
        visibility: 'admin_only',
        target_ministry_id: ministryId,
        is_answered: false,
        testimony_text: 'pending',
        created_at: newReq.requestedAt
      }).then();
    }

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_join_requests_change'));
      window.dispatchEvent(new Event('storage'));
    }

    return newReq;
  }

  static getPendingMinistryRegistrations(): UserProfile[] {
    const users = this.getUsers();
    return users.filter(u => u.role === 'ministry_member' && u.approvalStatus === 'pending');
  }

  static async approveMinistryRegistration(userId: string, targetMinistryId?: string): Promise<UserProfile | null> {
    const users = this.getUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return null;

    const assignedMinistryId = (targetMinistryId || user.targetMinistryId || 'ministry-worship') as MinistryId;
    user.approvalStatus = 'active';
    user.role = 'ministry_member';
    user.roleTitle = 'Ministry Member';
    if (!user.ministryIds) user.ministryIds = [];
    if (!user.ministryIds.includes(assignedMinistryId)) {
      user.ministryIds.push(assignedMinistryId);
    }
    this.save(KEY_USERS, users);

    // Invalidate users cloud cache so next fetch gets freshest data
    this._lastUsersFetchTime = 0;
    this._cachedUsers = [];

    // Sync approval to Supabase Cloud church_members_auth
    if (supabase) {
      try {
        await supabase.from('church_members_auth').update({
          role: 'ministry_member',
          role_title: 'Ministry Member',
          updated_at: new Date().toISOString()
        }).eq('id', userId);
      } catch (err) {
        console.warn('approveMinistryRegistration cloud sync error:', err);
      }
    }

    // Also add to MinistryStore members list
    try {
      MinistryStore.addMember({
        userId: user.id,
        name: user.name,
        role: 'volunteer',
        roleTitle: 'Ministry Member',
        avatar: user.avatar || '/icons/church-logo.png',
        ministryId: assignedMinistryId,
        joinedDate: new Date().toISOString().split('T')[0]
      });
    } catch (e) {
      console.warn('MinistryStore.addMember fallback:', e);
    }

    // Add to ministries in ChurchDataStore
    const ministries = this.getMinistries();
    const min = ministries.find(m => m.id === assignedMinistryId);
    if (min && !min.memberIds.includes(user.id)) {
      min.memberIds.push(user.id);
      min.membersCount = min.memberIds.length;
      this.save(KEY_MINISTRIES, ministries);
    }

    // Send welcome notification
    this.addNotification({
      userId: user.id,
      type: 'system',
      title: 'Ministry Account Confirmed & Approved!',
      message: `Praise God! Your registration as a Ministry Member for Beholding Jesus Church has been confirmed by the Super Admin. You now have full access to your ministry workspace.`,
      linkRoute: 'ministries'
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_users_change'));
      window.dispatchEvent(new Event('bjc_auth_change'));
    }

    return user;
  }

  static async rejectMinistryRegistration(userId: string, reason?: string): Promise<UserProfile | null> {
    const users = this.getUsers();
    const user = users.find(u => u.id === userId);
    if (!user) return null;

    user.approvalStatus = 'rejected';
    this.save(KEY_USERS, users);

    // Invalidate users cloud cache
    this._lastUsersFetchTime = 0;
    this._cachedUsers = [];

    if (supabase) {
      try {
        await supabase.from('church_members_auth').update({
          role_title: 'Registration Rejected',
          updated_at: new Date().toISOString()
        }).eq('id', userId);
      } catch (err) {
        console.warn('rejectMinistryRegistration cloud sync error:', err);
      }
    }

    this.addNotification({
      userId: user.id,
      type: 'system',
      title: 'Ministry Registration Notice',
      message: reason || `Your registration for ministry membership was not confirmed at this time. Please contact church leadership or worship directors.`,
      linkRoute: 'home'
    });

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_users_change'));
      window.dispatchEvent(new Event('bjc_auth_change'));
    }

    return user;
  }

  static async handleJoinRequest(requestId: string, status: 'approved' | 'declined'): Promise<MinistryJoinRequest[]> {
    const requests = this.getJoinRequests();
    const req = requests.find(r => r.id === requestId);
    if (req) {
      req.status = status;
      this.save(KEY_JOIN_REQUESTS, requests);

      // Invalidate join request cloud cache
      this._lastJoinReqFetchTime = 0;
      this._cachedJoinReqs = [];

      // Sync status change to Supabase Cloud
      if (supabase) {
        try {
          await supabase.from('church_prayer_requests').update({
            is_answered: status === 'approved',
            testimony_text: status
          }).eq('id', requestId);
        } catch (err) {
          console.warn('handleJoinRequest cloud sync error:', err);
        }
      }

      if (status === 'approved') {
        const ministries = this.getMinistries();
        const min = ministries.find(m => m.id === req.ministryId);
        if (min && !min.memberIds.includes(req.userId)) {
          min.memberIds.push(req.userId);
          min.membersCount = min.memberIds.length;
          this.save(KEY_MINISTRIES, ministries);
        }

        // 1. Immediately update member role in Supabase Cloud
        if (supabase) {
          try {
            await supabase.from('church_members_auth').update({
              role: 'ministry_member',
              role_title: 'Ministry Member',
              updated_at: new Date().toISOString()
            }).eq('id', req.userId);
          } catch (err) {
            console.warn('handleJoinRequest cloud role update error:', err);
          }
        }

        // 2. Upgrade requesting church member locally
        const users = this.getUsers();
        let user = users.find(u => u.id === req.userId);
        if (user) {
          user.role = 'ministry_member';
          user.roleTitle = 'Ministry Member';
          user.approvalStatus = 'active';
          if (!user.ministryIds) user.ministryIds = [];
          if (!user.ministryIds.includes(req.ministryId)) {
            user.ministryIds.push(req.ministryId);
          }
        } else {
          user = {
            id: req.userId,
            name: req.userName,
            email: req.userEmail || `${req.userId}@beholdingjesus.org`,
            role: 'ministry_member',
            roleTitle: 'Ministry Member',
            avatar: '/icons/church-logo.png',
            bio: 'Faithful member of Beholding Jesus Church.',
            ministryIds: [req.ministryId],
            approvalStatus: 'active',
            joinedDate: new Date().toISOString().split('T')[0]
          };
          users.push(user);
        }
        this.save(KEY_USERS, users);

        // Update active session if this user is logged in
        try {
          const sessRaw = localStorage.getItem('bjc_auth_session_v1');
          if (sessRaw) {
            const sess = JSON.parse(sessRaw);
            if (sess && sess.userId === req.userId) {
              sess.role = 'ministry_member';
              sess.user = user;
              localStorage.setItem('bjc_auth_session_v1', JSON.stringify(sess));
            }
          }
        } catch {}

        // Add to MinistryStore member list
        try {
          MinistryStore.addMember({
            userId: user.id,
            name: user.name,
            role: 'volunteer',
            roleTitle: 'Ministry Member',
            avatar: user.avatar || '/icons/church-logo.png',
            ministryId: req.ministryId as MinistryId,
            joinedDate: new Date().toISOString().split('T')[0]
          });
        } catch (e) {
          console.warn('MinistryStore.addMember fallback:', e);
        }

        // Send approval notification to user
        this.addNotification({
          userId: user.id,
          type: 'system',
          title: 'Ministry Application Approved!',
          message: `Praise God! Your request to join the ${req.ministryName} has been approved by the Super Admin & pastoral team. You now have full access to your ministry workspace.`,
          linkRoute: 'ministries'
        });

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('bjc_users_change'));
          window.dispatchEvent(new Event('bjc_auth_change'));
        }
      } else {
        // Declined
        this.addNotification({
          userId: req.userId,
          type: 'system',
          title: 'Ministry Application Update',
          message: `Your request to join the ${req.ministryName} was reviewed. Thank you for your servant heart to serve at Beholding Jesus Church!`,
          linkRoute: 'ministries'
        });
      }
    }
    this.save(KEY_JOIN_REQUESTS, requests);
    this._lastJoinReqFetchTime = 0;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('bjc_join_requests_change'));
    }
    return requests;
  }

  // --- ANNOUNCEMENTS ---
  private static _lastAnnouncementsFetchTime = 0;
  private static _cachedAnnouncements: Announcement[] = [];

  static getAnnouncements(): Announcement[] {
    return this.load<Announcement[]>(KEY_ANNOUNCEMENTS, INITIAL_ANNOUNCEMENTS);
  }

  static async fetchAnnouncementsFromCloud(force: boolean = false): Promise<Announcement[]> {
    if (!supabase) return this.getAnnouncements();
    const nowTime = Date.now();
    if (!force && this._cachedAnnouncements.length > 0 && nowTime - this._lastAnnouncementsFetchTime < 60000) {
      return this._cachedAnnouncements;
    }
    try {
      const { data, error } = await supabase
        .from('church_announcements')
        .select('id, title, content, description, category, date, event_date, expiration_date, status, priority, is_important, is_read, author_name, author_role, target_audience, cover_image, image_url, created_by, created_at, updated_at')
        .neq('status', 'archived')
        .order('created_at', { ascending: false })
        .limit(30);

      if (data && !error) {
        // FILTER: Hide drafts and unpublished announcements from regular members
        const now = new Date();
        const publishedOnly = data.filter((d: any) => {
          if (d.status === 'draft' || d.priority === 'draft') return false;
          if (d.content && typeof d.content === 'string' && d.content.startsWith('[DRAFT]')) return false;
          if (d.status === 'scheduled' && d.event_date) {
            return new Date(d.event_date) <= now;
          }
          return true;
        });

        const mapped: Announcement[] = publishedOnly.map((d: any) => {
          const rawContent = d.content || d.description || '';
          const cleanContent = typeof rawContent === 'string' ? rawContent.replace(/^\[DRAFT\]\s*/, '') : rawContent;

          return {
            id: d.id,
            title: d.title,
            content: cleanContent,
            category: d.category || 'General Church',
            date: d.date || (d.created_at ? d.created_at.split('T')[0] : new Date().toISOString().split('T')[0]),
            priority: d.priority === 'pinned' ? 'pinned' : (d.priority === 'high' ? 'high' : 'normal'),
            isImportant: d.priority === 'pinned' || d.priority === 'high',
            isRead: d.is_read || false,
            authorName: d.author_name || 'Pastor Daniel Santos',
            authorRole: d.author_role || 'Senior Pastor',
            targetAudience: d.target_audience || 'all',
            coverImage: d.cover_image || d.image_url || undefined
          };
        });
        this.save(KEY_ANNOUNCEMENTS, mapped);
        this._cachedAnnouncements = mapped;
        this._lastAnnouncementsFetchTime = Date.now();

        // Notify UI listeners in real-time
        if (typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('bjc_announcements_updated', { detail: mapped }));
        }

        return mapped;
      }
    } catch (e) {
      console.warn('fetchAnnouncementsFromCloud error:', e);
    }
    const fallback = this.getAnnouncements();
    this._cachedAnnouncements = fallback;
    return fallback;
  }

  static subscribeToAnnouncementsRealtime(onUpdate: (announcements: Announcement[]) => void): () => void {
    if (!supabase) return () => {};

    try {
      const channel = supabase
        .channel('public:church_announcements_realtime')
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'church_announcements' },
          async () => {
            const fresh = await ChurchDataStore.fetchAnnouncementsFromCloud();
            onUpdate(fresh);
          }
        )
        .subscribe();

      return () => {
        supabase?.removeChannel(channel);
      };
    } catch {
      return () => {};
    }
  }

  static saveAnnouncement(ann: Omit<Announcement, 'id'> & { id?: string }): Announcement {
    const list = this.getAnnouncements();
    let saved: Announcement;
    if (ann.id) {
      const idx = list.findIndex(a => a.id === ann.id);
      list[idx] = { ...list[idx], ...ann };
      saved = list[idx];
    } else {
      saved = {
        ...ann,
        id: `ann-${Date.now()}`,
        isRead: false
      };
      list.unshift(saved);
    }
    this.save(KEY_ANNOUNCEMENTS, list);

    if (supabase) {
      supabase.from('church_announcements').upsert({
        id: saved.id,
        title: saved.title,
        content: saved.content,
        category: saved.category,
        date: saved.date,
        priority: saved.priority || 'normal',
        is_important: (saved as any).isImportant ?? (saved.priority === 'high' || saved.priority === 'pinned'),
        is_read: saved.isRead || false,
        author_name: saved.authorName,
        author_role: saved.authorRole,
        target_audience: saved.targetAudience || 'all',
        cover_image: saved.coverImage
      }).then();
    }

    return saved;
  }

  // --- EVENTS ---
  private static _lastEventsFetchTime = 0;
  private static _cachedEvents: ChurchEvent[] = [];

  static getEvents(): ChurchEvent[] {
    return this.load<ChurchEvent[]>(KEY_EVENTS, INITIAL_EVENTS);
  }

  private static notifyEventsChange() {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_events_change'));
    }
  }

  static async fetchEventsFromCloud(force: boolean = false): Promise<ChurchEvent[]> {
    if (!supabase) return this.getEvents();
    const nowTime = Date.now();
    if (!force && this._cachedEvents.length > 0 && nowTime - this._lastEventsFetchTime < 60000) {
      return this._cachedEvents;
    }
    try {
      const { data, error } = await supabase
        .from('church_events')
        .select('id, title, description, date, start_time, end_time, location, category, cover_image, organizer_name, capacity, attendees_count, registered_user_ids, requires_registration')
        .order('date', { ascending: true })
        .limit(60);

      if (data && !error) {
        const mapped: ChurchEvent[] = data.map(d => ({
          id: d.id,
          title: d.title,
          description: d.description,
          date: d.date,
          startTime: d.start_time,
          endTime: d.end_time,
          location: d.location,
          category: d.category,
          coverImage: d.cover_image,
          organizerName: d.organizer_name,
          capacity: d.capacity,
          attendeesCount: d.attendees_count,
          registeredUserIds: Array.isArray(d.registered_user_ids) ? d.registered_user_ids : [],
          requiresRegistration: d.requires_registration
        }));
        this.save(KEY_EVENTS, mapped);
        this._cachedEvents = mapped;
        this._lastEventsFetchTime = Date.now();
        this.notifyEventsChange();
        return mapped;
      }
    } catch (e) {
      console.warn('fetchEventsFromCloud error:', e);
    }
    const fallback = this.getEvents();
    this._cachedEvents = fallback;
    return fallback;
  }

  static saveEvent(ev: ChurchEvent): ChurchEvent {
    const events = this.getEvents();
    const idx = events.findIndex(e => e.id === ev.id);
    if (idx >= 0) {
      events[idx] = ev;
    } else {
      events.unshift(ev);
      this.addNotification({
        id: `notif-event-${ev.id}`,
        type: 'event',
        title: `New Church Event: ${ev.title}`,
        message: `${ev.date} • ${ev.startTime || '9:00 AM'}${ev.location ? ` at ${ev.location}` : ''}`,
        linkRoute: 'events',
        createdAt: new Date().toISOString()
      });
    }
    this.save(KEY_EVENTS, events);
    this._cachedEvents = events;
    this._lastEventsFetchTime = Date.now();
    this.notifyEventsChange();

    if (supabase) {
      supabase.from('church_events').upsert({
        id: ev.id,
        title: ev.title,
        description: ev.description,
        date: ev.date,
        start_time: ev.startTime,
        end_time: ev.endTime,
        location: ev.location,
        category: ev.category || 'Special Events',
        cover_image: ev.coverImage || null,
        organizer_name: ev.organizerName || 'Beholding Jesus Church',
        capacity: ev.capacity ?? 100,
        attendees_count: ev.attendeesCount ?? 0,
        registered_user_ids: ev.registeredUserIds || [],
        requires_registration: ev.requiresRegistration ?? true
      }).then();
    }
    return ev;
  }

  static async saveEventAsync(ev: ChurchEvent): Promise<{ success: boolean; event: ChurchEvent; error?: string }> {
    const events = this.getEvents();
    const idx = events.findIndex(e => e.id === ev.id);
    const isNew = idx < 0;
    if (idx >= 0) {
      events[idx] = ev;
    } else {
      events.unshift(ev);
    }

    if (supabase) {
      try {
        const { error } = await supabase.from('church_events').upsert({
          id: ev.id,
          title: ev.title,
          description: ev.description,
          date: ev.date,
          start_time: ev.startTime,
          end_time: ev.endTime,
          location: ev.location,
          category: ev.category || 'Special Events',
          cover_image: ev.coverImage || null,
          organizer_name: ev.organizerName || 'Beholding Jesus Church',
          capacity: ev.capacity ?? 100,
          attendees_count: ev.attendeesCount ?? 0,
          registered_user_ids: ev.registeredUserIds || [],
          requires_registration: ev.requiresRegistration ?? true
        });
        if (error) {
          return { success: false, event: ev, error: error.message || 'Failed to save event to Supabase.' };
        }
      } catch (err: any) {
        return { success: false, event: ev, error: err?.message || 'Network error saving event.' };
      }
    }

    if (isNew) {
      this.addNotification({
        id: `notif-event-${ev.id}`,
        type: 'event',
        title: `New Church Event: ${ev.title}`,
        message: `${ev.date} • ${ev.startTime || '9:00 AM'}${ev.location ? ` at ${ev.location}` : ''}`,
        linkRoute: 'events',
        createdAt: new Date().toISOString()
      });
    }

    this.save(KEY_EVENTS, events);
    this._cachedEvents = events;
    this._lastEventsFetchTime = Date.now();
    this.notifyEventsChange();
    return { success: true, event: ev };
  }

  static async deleteEventAsync(eventId: string): Promise<{ success: boolean; error?: string }> {
    if (supabase) {
      try {
        const { error } = await supabase.from('church_events').delete().eq('id', eventId);
        if (error) {
          return { success: false, error: error.message || 'Failed to delete event from Supabase.' };
        }
      } catch (err: any) {
        return { success: false, error: err?.message || 'Network error deleting event.' };
      }
    }

    const updated = this.getEvents().filter(e => e.id !== eventId);
    this.save(KEY_EVENTS, updated);
    this._cachedEvents = updated;
    this._lastEventsFetchTime = Date.now();
    this.notifyEventsChange();
    return { success: true };
  }

  static subscribeToEvents(callback: (events: ChurchEvent[]) => void): () => void {
    const handleLocal = () => {
      callback(this.getEvents());
    };

    if (typeof window !== 'undefined') {
      window.addEventListener('bjc_events_change', handleLocal);
      window.addEventListener('storage', handleLocal);
    }

    let channel: any = null;
    if (supabase) {
      channel = supabase
        .channel(`public_church_events_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`)
        .on(
          'postgres_changes',
          { event: '*', schema: 'public', table: 'church_events' },
          () => {
            this.fetchEventsFromCloud(true).then(fresh => callback(fresh));
          }
        )
        .subscribe();
    }

    return () => {
      if (typeof window !== 'undefined') {
        window.removeEventListener('bjc_events_change', handleLocal);
        window.removeEventListener('storage', handleLocal);
      }
      if (channel && supabase) {
        supabase.removeChannel(channel);
      }
    };
  }

  /**
   * Compresses or uploads an event poster image and returns its URL / Data URI.
   * Uses lightweight client-side resizing first so image previews load reliably
   * with zero Supabase Storage bucket configuration dependency.
   */
  static async uploadEventCoverPhoto(file: File): Promise<string> {
    if (supabase) {
      try {
        const cleanFileName = `events/cover-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
        const { data, error } = await supabase.storage
          .from('announcements')
          .upload(cleanFileName, file, { cacheControl: '3600', upsert: true });
        if (data && !error) {
          const { data: urlData } = supabase.storage.from('announcements').getPublicUrl(cleanFileName);
          if (urlData?.publicUrl) return urlData.publicUrl;
        }
      } catch {
        // Fallback to compressed Data URL cleanly
      }
    }

    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (e) => {
        const raw = e.target?.result as string;
        if (!raw) {
          reject(new Error('Could not read selected image file.'));
          return;
        }
        const img = new Image();
        img.onload = () => {
          const maxDim = 1080;
          let w = img.width;
          let h = img.height;
          if (w > maxDim || h > maxDim) {
            if (w > h) {
              h = Math.round((h * maxDim) / w);
              w = maxDim;
            } else {
              w = Math.round((w * maxDim) / h);
              h = maxDim;
            }
          }
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (ctx) {
            ctx.drawImage(img, 0, 0, w, h);
            resolve(canvas.toDataURL('image/jpeg', 0.78));
          } else {
            resolve(raw);
          }
        };
        img.onerror = () => resolve(raw);
        img.src = raw;
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
  }

  static toggleEventRegistration(eventId: string): ChurchEvent | null {
    const events = this.getEvents();
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const ev = events.find(e => e.id === eventId);
    if (!ev) return null;

    if (ev.registeredUserIds.includes(user.id)) {
      ev.registeredUserIds = ev.registeredUserIds.filter(id => id !== user.id);
    } else {
      ev.registeredUserIds.push(user.id);
    }
    ev.attendeesCount = ev.registeredUserIds.length;
    this.save(KEY_EVENTS, events);

    if (supabase) {
      supabase.from('church_events').update({
        attendees_count: ev.attendeesCount,
        registered_user_ids: ev.registeredUserIds
      }).eq('id', eventId).then();
    }

    return ev;
  }

  // --- PRAYER REQUESTS & TESTIMONIES ---
  private static _lastPrayersFetchTime = 0;
  private static _cachedPrayers: PrayerRequest[] = [];

  static getPrayerRequests(): PrayerRequest[] {
    const list = this.load<PrayerRequest[]>(KEY_PRAYERS, INITIAL_PRAYER_REQUESTS);
    const user = this.getCurrentUser();
    // Filter private prayer requests: visible only to creator or pastoral leadership
    return list.filter(p => {
      if (p.visibility === 'public') return true;
      if (!user) return false;
      if (p.userId === user.id) return true;
      if (['super_admin', 'church_admin', 'pastor'].includes(user.role)) return true;
      return false;
    });
  }

  static async fetchPrayerRequestsFromCloud(force: boolean = false): Promise<PrayerRequest[]> {
    if (!supabase) return this.getPrayerRequests();
    const nowTime = Date.now();
    if (!force && this._cachedPrayers.length > 0 && nowTime - this._lastPrayersFetchTime < 60000) {
      return this._cachedPrayers;
    }
    try {
      const { data, error } = await supabase
        .from('church_prayer_requests')
        .select('id, user_id, author_name, is_anonymous, category, title, description, visibility, target_ministry_id, praying_count, praying_user_ids, is_answered, testimony_text, created_at')
        .not('category', 'in', '("sys_ministry_join_request","sys_account_recovery","sys_admin_access_request","sys_admin_audit_log","sys_member_restriction","sys_deleted_member")')
        .order('created_at', { ascending: false })
        .limit(50);

      if (data && !error) {
        const mapped: PrayerRequest[] = data.map(d => ({
          id: d.id,
          userId: d.user_id,
          authorName: d.author_name,
          isAnonymous: d.is_anonymous,
          category: d.category,
          title: d.title,
          description: d.description,
          visibility: d.visibility,
          targetMinistryId: d.target_ministry_id,
          prayingCount: d.praying_count,
          prayingUserIds: Array.isArray(d.praying_user_ids) ? d.praying_user_ids : [],
          isAnswered: d.is_answered,
          testimonyText: d.testimony_text,
          createdAt: d.created_at
        }));
        this.save(KEY_PRAYERS, mapped);
        this._cachedPrayers = mapped;
        this._lastPrayersFetchTime = Date.now();
        return this.getPrayerRequests();
      }
    } catch (e) {
      console.warn('fetchPrayerRequestsFromCloud error:', e);
    }
    const fallback = this.getPrayerRequests();
    this._cachedPrayers = fallback;
    return fallback;
  }

  static submitPrayerRequest(prayer: {
    title: string;
    description: string;
    category: string;
    visibility: PrayerRequest['visibility'];
    isAnonymous: boolean;
    targetMinistryId?: string;
  }): PrayerRequest {
    const list = this.load<PrayerRequest[]>(KEY_PRAYERS, INITIAL_PRAYER_REQUESTS);
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();

    const restriction = MemberModerationService.getActiveRestriction(user.id, 'post', user.username);
    if (restriction) {
      throw new Error(MemberModerationService.formatRestrictionMessage(restriction, 'prayer'));
    }

    const newPrayer: PrayerRequest = {
      id: `pray-${Date.now()}`,
      userId: user.id,
      authorName: prayer.isAnonymous ? 'Church Member (Anonymous)' : user.name,
      isAnonymous: prayer.isAnonymous,
      category: prayer.category || 'General',
      title: prayer.title,
      description: prayer.description,
      visibility: prayer.visibility,
      targetMinistryId: prayer.targetMinistryId,
      prayingCount: 1,
      prayingUserIds: [user.id],
      isAnswered: false,
      createdAt: new Date().toISOString()
    };

    list.unshift(newPrayer);
    this.save(KEY_PRAYERS, list);

    if (supabase) {
      supabase.from('church_prayer_requests').insert({
        id: newPrayer.id,
        user_id: newPrayer.userId,
        author_name: newPrayer.authorName,
        is_anonymous: newPrayer.isAnonymous,
        category: newPrayer.category,
        title: newPrayer.title,
        description: newPrayer.description,
        visibility: newPrayer.visibility,
        target_ministry_id: newPrayer.targetMinistryId,
        praying_count: newPrayer.prayingCount,
        praying_user_ids: newPrayer.prayingUserIds,
        is_answered: newPrayer.isAnswered,
        testimony_text: newPrayer.testimonyText,
        created_at: newPrayer.createdAt
      }).then();
    }

    return newPrayer;
  }

  static togglePraying(prayerId: string): PrayerRequest | null {
    const list = this.load<PrayerRequest[]>(KEY_PRAYERS, INITIAL_PRAYER_REQUESTS);
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const item = list.find(p => p.id === prayerId);
    if (!item) return null;

    if (!item.prayingUserIds) item.prayingUserIds = [];

    if (item.prayingUserIds.includes(user.id)) {
      item.prayingUserIds = item.prayingUserIds.filter(id => id !== user.id);
    } else {
      item.prayingUserIds.push(user.id);
    }
    item.prayingCount = item.prayingUserIds.length;
    this.save(KEY_PRAYERS, list);

    if (supabase) {
      supabase.from('church_prayer_requests').update({
        praying_count: item.prayingCount,
        praying_user_ids: item.prayingUserIds
      }).eq('id', prayerId).then();
    }

    return item;
  }

  static markPrayerAnswered(prayerId: string, testimonyText: string): PrayerRequest | null {
    const list = this.load<PrayerRequest[]>(KEY_PRAYERS, INITIAL_PRAYER_REQUESTS);
    const item = list.find(p => p.id === prayerId);
    if (!item) return null;

    item.isAnswered = true;
    item.testimonyText = testimonyText;
    this.save(KEY_PRAYERS, list);

    if (supabase) {
      supabase.from('church_prayer_requests').update({
        is_answered: true,
        testimony_text: testimonyText
      }).eq('id', prayerId).then();
    }

    return item;
  }

  // --- COMMUNITY POSTS ---
  static getPosts(): CommunityPost[] {
    return this.load<CommunityPost[]>(KEY_POSTS, INITIAL_POSTS);
  }

  static async fetchPostsFromCloud(): Promise<CommunityPost[]> {
    if (!supabase) return this.getPosts();
    try {
      const { data, error } = await supabase
        .from('church_community_posts')
        .select('id, user_id, author_name, author_avatar, author_role, content, image_url, likes_count, liked_user_ids, comments_count, created_at')
        .neq('status', 'deleted')
        .order('created_at', { ascending: false })
        .limit(30);

      if (data && !error && data.length > 0) {
        const mapped: CommunityPost[] = data.map(d => ({
          id: d.id,
          userId: d.user_id,
          authorName: d.author_name,
          authorAvatar: d.author_avatar,
          authorRole: d.author_role,
          content: d.content,
          imageUrl: d.image_url,
          likesCount: d.likes_count,
          likedUserIds: Array.isArray(d.liked_user_ids) ? d.liked_user_ids : [],
          commentsCount: d.comments_count,
          createdAt: d.created_at
        }));
        this.save(KEY_POSTS, mapped);
        return mapped;
      }
    } catch (e) {
      console.warn('fetchPostsFromCloud error:', e);
    }
    return this.getPosts();
  }

  static createPost(content: string, imageUrl?: string): CommunityPost {
    const posts = this.getPosts();
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();

    const newPost: CommunityPost = {
      id: `post-${Date.now()}`,
      userId: user.id,
      authorName: user.name,
      authorAvatar: user.avatar,
      authorRole: user.roleTitle,
      content,
      imageUrl,
      likesCount: 0,
      likedUserIds: [],
      commentsCount: 0,
      createdAt: new Date().toISOString()
    };

    posts.unshift(newPost);
    this.save(KEY_POSTS, posts);

    if (supabase) {
      supabase.from('church_community_posts').insert({
        id: newPost.id,
        user_id: newPost.userId,
        author_name: newPost.authorName,
        author_avatar: newPost.authorAvatar,
        author_role: newPost.authorRole,
        content: newPost.content,
        image_url: newPost.imageUrl,
        likes_count: 0,
        liked_user_ids: [],
        comments_count: 0,
        created_at: newPost.createdAt
      }).then();
    }

    return newPost;
  }

  static togglePostLike(postId: string): CommunityPost | null {
    const posts = this.getPosts();
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const post = posts.find(p => p.id === postId);
    if (!post) return null;

    if (!post.likedUserIds) post.likedUserIds = [];

    if (post.likedUserIds.includes(user.id)) {
      post.likedUserIds = post.likedUserIds.filter(id => id !== user.id);
    } else {
      post.likedUserIds.push(user.id);
    }
    post.likesCount = post.likedUserIds.length;
    this.save(KEY_POSTS, posts);

    if (supabase) {
      supabase.from('church_community_posts').update({
        likes_count: post.likesCount,
        liked_user_ids: post.likedUserIds
      }).eq('id', postId).then();
    }

    return post;
  }

  // --- COMMUNITY CHAT ROOMS & MESSAGES CLOUD SYNC ---
  private static _lastRoomsFetchTime = 0;
  private static _cachedRooms: any[] = [];

  static getChatRooms(): ChatRoom[] {
    return this.load<ChatRoom[]>(KEY_CHAT_ROOMS, INITIAL_CHAT_ROOMS);
  }

  static async fetchChatRoomsFromCloud(force: boolean = false): Promise<any[]> {
    if (!supabase) return this.getChatRooms();
    const nowTime = Date.now();
    if (!force && this._cachedRooms.length > 0 && nowTime - this._lastRoomsFetchTime < 60000) {
      return this._cachedRooms;
    }
    try {
      const { data, error } = await supabase
        .from('church_chat_rooms')
        .select('id, title, type, symbol, avatar, last_message, last_message_time, created_by, created_at')
        .order('created_at', { ascending: true })
        .limit(50);

      if (data && !error) {
        this._cachedRooms = data;
        this._lastRoomsFetchTime = Date.now();
        return data;
      }
    } catch (e) {
      console.warn('fetchChatRoomsFromCloud error:', e);
    }
    const fallback = this.getChatRooms();
    this._cachedRooms = fallback;
    return fallback;
  }

  static async createChatRoomInCloud(room: {
    id: string;
    title: string;
    type?: string;
    symbol?: string;
    avatar?: string;
    createdBy?: string;
  }): Promise<void> {
    this._lastRoomsFetchTime = 0;
    const list = this.getChatRooms();
    const newRoom: ChatRoom = {
      id: room.id,
      name: room.title,
      type: (room.type as any) || 'group',
      avatar: room.avatar || '/icons/church-logo.png',
      memberIds: room.createdBy ? [room.createdBy] : [],
      unreadCount: 0
    };
    list.unshift(newRoom);
    this.save(KEY_CHAT_ROOMS, list);

    if (supabase) {
      try {
        await supabase.from('church_chat_rooms').upsert({
          id: room.id,
          title: room.title,
          type: room.type || 'group',
          symbol: room.symbol || '💬',
          avatar: room.avatar || '/icons/church-logo.png',
          created_by: room.createdBy
        });
      } catch (e) {
        console.warn('createChatRoomInCloud error:', e);
      }
    }
  }

  static async deleteChatRoom(roomId: string): Promise<boolean> {
    this._lastRoomsFetchTime = 0;
    const list = this.getChatRooms().filter(r => r.id !== roomId);
    this.save(KEY_CHAT_ROOMS, list);

    // Also remove local messages for this room
    const all = this.load<Record<string, any>>(KEY_CHAT_MESSAGES, {});
    delete all[roomId];
    this.save(KEY_CHAT_MESSAGES, all);

    if (supabase) {
      try {
        await supabase.from('church_chat_messages').delete().eq('room_id', roomId);
        await supabase.from('church_chat_rooms').delete().eq('id', roomId);
      } catch (e) {
        console.warn('deleteChatRoom cloud error:', e);
      }
    }

    return true;
  }

  static async updateChatRoomInCloud(roomId: string, updates: {
    title?: string;
    symbol?: string;
    avatar?: string;
  }): Promise<boolean> {
    this._lastRoomsFetchTime = 0;
    if (!supabase) return true;
    try {
      const { error } = await supabase
        .from('church_chat_rooms')
        .update(updates)
        .eq('id', roomId);
      return !error;
    } catch (e) {
      console.warn('updateChatRoomInCloud error:', e);
      return false;
    }
  }

  static async fetchChatMessagesFromCloud(roomId: string, limit: number = 50): Promise<any[]> {
    if (!supabase) return this.getMessages(roomId);
    try {
      const { data, error } = await supabase
        .from('church_chat_messages')
        .select('id, room_id, sender_id, sender_name, sender_avatar, sender_role, content, reactions, is_delivered, created_at')
        .eq('room_id', roomId)
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        // Reverse descending query so UI receives chronological messages
        const chronological = [...data].reverse();
        // Cache to local store
        const all = this.load<Record<string, any>>(KEY_CHAT_MESSAGES, {});
        all[roomId] = chronological;
        this.save(KEY_CHAT_MESSAGES, all);
        return chronological;
      }
    } catch (e) {
      console.warn('fetchChatMessagesFromCloud error:', e);
    }
    return this.getMessages(roomId);
  }

  static async fetchRecentChatActivity(limit: number = 25): Promise<any[]> {
    if (!supabase) return [];
    try {
      const { data, error } = await supabase
        .from('church_chat_messages')
        .select('id, room_id, sender_id, sender_name, sender_role, content, reactions, created_at')
        .order('created_at', { ascending: false })
        .limit(limit);

      if (!error && Array.isArray(data)) {
        return data;
      }
    } catch (e) {
      console.warn('fetchRecentChatActivity error:', e);
    }
    return [];
  }

  static async sendChatMessageToCloud(params: {
    id: string;
    roomId: string;
    senderId: string;
    senderName: string;
    senderAvatar?: string;
    senderRole?: string;
    content: string;
    reactions?: any[];
  }): Promise<boolean> {
    const restriction = MemberModerationService.getActiveRestriction(params.senderId, 'message');
    if (restriction) {
      console.warn('Blocked chat message from restricted user:', params.senderId);
      return false;
    }

    // 1. Always save to local persistent message store so it NEVER disappears
    try {
      const all = this.load<Record<string, any>>(KEY_CHAT_MESSAGES, {});
      if (!all[params.roomId]) all[params.roomId] = [];
      if (!all[params.roomId].some((m: any) => m.id === params.id)) {
        all[params.roomId].push({
          id: params.id,
          roomId: params.roomId,
          sender_id: params.senderId,
          senderId: params.senderId,
          sender_name: params.senderName,
          senderName: params.senderName,
          sender_avatar: params.senderAvatar || '/icons/church-logo.png',
          senderAvatar: params.senderAvatar || '/icons/church-logo.png',
          sender_role: params.senderRole || 'Church Member',
          senderRole: params.senderRole || 'Church Member',
          content: params.content,
          created_at: new Date().toISOString(),
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          reactions: params.reactions || [],
          is_delivered: true
        });
        this.save(KEY_CHAT_MESSAGES, all);
      }
    } catch (_) {}

    // 2. Update local cached rooms for instant lobby ordering
    try {
      const rooms = this.getChatRooms();
      const nowIso = new Date().toISOString();
      const updatedRooms = rooms.map(r => {
        if (r.id === params.roomId) {
          return {
            ...r,
            lastMessage: params.content,
            lastMessageTime: nowIso
          };
        }
        return r;
      });
      this.save(KEY_CHAT_ROOMS, updatedRooms);
    } catch (_) {}

    if (!supabase) return true;
    try {
      // Avoid writing massive base64 URIs into individual message rows; profile avatar resolves by senderId
      const safeCloudAvatar = (params.senderAvatar && params.senderAvatar.startsWith('data:'))
        ? '/icons/church-logo.png'
        : (params.senderAvatar || '/icons/church-logo.png');

      // 3. Save message to Supabase
      const { error: insError } = await supabase.from('church_chat_messages').insert({
        id: params.id,
        room_id: params.roomId,
        sender_id: params.senderId,
        sender_name: params.senderName,
        sender_avatar: safeCloudAvatar,
        sender_role: params.senderRole || 'Church Member',
        content: params.content,
        reactions: params.reactions || [],
        is_delivered: true
      });

      if (insError) {
        console.error('sendChatMessageToCloud insert error:', insError);
        return false;
      }

      // 4. Update room activity WITHOUT OVERWRITING the custom title or symbol!
      const { data: updated } = await supabase
        .from('church_chat_rooms')
        .update({
          last_message: params.content.substring(0, 150),
          last_message_time: new Date().toISOString()
        })
        .eq('id', params.roomId)
        .select('id');

      if (!updated || updated.length === 0) {
        const isDm = params.roomId.startsWith('dm_');
        await supabase.from('church_chat_rooms').insert({
          id: params.roomId,
          title: isDm ? 'Direct Message' : 'Chat Room',
          type: isDm ? 'direct' : 'group',
          symbol: isDm ? JSON.stringify({ members: params.roomId.replace('dm_', '').split('_') }) : '💬',
          avatar: params.senderAvatar || '/icons/church-logo.png',
          last_message: params.content.substring(0, 150),
          last_message_time: new Date().toISOString(),
          created_by: params.senderId
        });
      }

      return true;
    } catch (e) {
      console.error('sendChatMessageToCloud error:', e);
      return false;
    }
  }

  static async updateChatReactionsInCloud(messageId: string, reactions: any[]): Promise<void> {
    if (!supabase) return;
    try {
      await supabase.from('church_chat_messages').update({
        reactions
      }).eq('id', messageId);
    } catch (e) {
      console.warn('updateChatReactionsInCloud error:', e);
    }
  }

  static async deleteChatMessageFromCloud(messageId: string): Promise<boolean> {
    if (!supabase) return true;
    try {
      const { error } = await supabase.from('church_chat_messages').delete().eq('id', messageId);
      return !error;
    } catch (e) {
      console.warn('deleteChatMessageFromCloud error:', e);
      return false;
    }
  }

  // --- COMMUNITY CHAT ---
  static getMessages(roomId: string): ChatMessage[] {
    const all = this.load<Record<string, ChatMessage[]>>(KEY_CHAT_MESSAGES, {});
    return all[roomId] || [];
  }

  static sendMessage(roomId: string, content: string, replyTo?: { id: string; text: string; sender: string }): ChatMessage {
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const restriction = MemberModerationService.getActiveRestriction(user.id, 'message', user.username);
    if (restriction) {
      throw new Error(MemberModerationService.formatRestrictionMessage(restriction, 'message'));
    }
    const all = this.load<Record<string, ChatMessage[]>>(KEY_CHAT_MESSAGES, {});
    if (!all[roomId]) all[roomId] = [];

    const newMsg: ChatMessage = {
      id: `msg-${Date.now()}`,
      roomId,
      senderId: user.id,
      senderName: user.name,
      senderAvatar: user.avatar,
      senderRole: user.roleTitle,
      content,
      replyToId: replyTo?.id,
      replyToText: replyTo?.text,
      replyToSender: replyTo?.sender,
      reactions: {},
      isReadBy: [user.id],
      createdAt: new Date().toISOString()
    };

    all[roomId].push(newMsg);
    this.save(KEY_CHAT_MESSAGES, all);

    // Update room last message
    const rooms = this.getChatRooms();
    const room = rooms.find(r => r.id === roomId);
    if (room) {
      room.lastMessage = {
        text: content,
        senderName: user.name,
        timestamp: 'Just now'
      };
      this.save(KEY_CHAT_ROOMS, rooms);
    }

    return newMsg;
  }

  static toggleReaction(roomId: string, messageId: string, emoji: string): ChatMessage | null {
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const all = this.load<Record<string, ChatMessage[]>>(KEY_CHAT_MESSAGES, {});
    const roomMsgs = all[roomId] || [];
    const msg = roomMsgs.find(m => m.id === messageId);
    if (!msg) return null;

    if (!msg.reactions) msg.reactions = {};
    if (!msg.reactions[emoji]) msg.reactions[emoji] = [];

    if (msg.reactions[emoji].includes(user.id)) {
      msg.reactions[emoji] = msg.reactions[emoji].filter(id => id !== user.id);
      if (msg.reactions[emoji].length === 0) {
        delete msg.reactions[emoji];
      }
    } else {
      msg.reactions[emoji].push(user.id);
    }

    this.save(KEY_CHAT_MESSAGES, all);
    return msg;
  }

  static deleteMessage(roomId: string, messageId: string): void {
    const all = this.load<Record<string, ChatMessage[]>>(KEY_CHAT_MESSAGES, {});
    if (all[roomId]) {
      all[roomId] = all[roomId].filter(m => m.id !== messageId);
      this.save(KEY_CHAT_MESSAGES, all);
    }
  }

  // --- NOTIFICATIONS ---
  private static storedNotifications(): NotificationItem[] {
    const list = this.load<NotificationItem[]>(KEY_NOTIFICATIONS, []);
    // Filter out old mock notifications
    return list.filter(n => !['notif-1', 'notif-2', 'notif-3'].includes(n.id));
  }

  static getNotifications(): NotificationItem[] {
    const userId = this.getCurrentUser()?.id;
    return this.storedNotifications().filter(n => n.userId === userId);
  }

  static markNotificationRead(id: string): void {
    const list = this.storedNotifications();
    const userId = this.getCurrentUser()?.id;
    const target = list.find(n => n.id === id && n.userId === userId);
    if (target && !target.isRead) {
      target.isRead = true;
      this.save(KEY_NOTIFICATIONS, list);
      if (typeof window !== 'undefined') {
        window.dispatchEvent(new CustomEvent('bjc_notifications_change'));
      }
    }
  }

  static markAllNotificationsRead(): NotificationItem[] {
    const list = this.storedNotifications();
    const userId = this.getCurrentUser()?.id;
    list.filter(n => n.userId === userId).forEach(n => n.isRead = true);
    this.save(KEY_NOTIFICATIONS, list);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_notifications_change'));
    }
    return this.getNotifications();
  }

  static clearNotifications(): void {
    const userId = this.getCurrentUser()?.id;
    this.save(KEY_NOTIFICATIONS, this.storedNotifications().filter(n => n.userId !== userId));
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_notifications_change'));
    }
  }

  static addNotification(notif: Partial<NotificationItem>): NotificationItem {
    const list = this.storedNotifications();
    const user = this.getCurrentUser() || this.getRequiredCurrentUser();
    const targetId = notif.id || `notif-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;
    
    // Prevent duplicate notifications by ID
    const existingIndex = list.findIndex(n => n.id === targetId);
    if (existingIndex !== -1) {
      return list[existingIndex];
    }

    const newNotif: NotificationItem = {
      id: targetId,
      userId: notif.userId || user.id,
      type: notif.type || 'system',
      title: notif.title || 'Notification',
      message: notif.message || '',
      linkRoute: notif.linkRoute || 'feed',
      isRead: false,
      createdAt: notif.createdAt || new Date().toISOString()
    };
    list.unshift(newNotif);
    this.save(KEY_NOTIFICATIONS, list.slice(0, 100)); // Keep max 100 latest notifications
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('bjc_notifications_change'));
    }
    return newNotif;
  }

  // --- WORSHIP HUB PREFERENCES SCOPED TO USER ---
  static getUserWorshipPreferences(userId?: string): { favoriteSongIds: string[]; preferredKey?: string } {
    const uid = userId || (this.getCurrentUser() ? this.getCurrentUser()!.id : this.getRequiredCurrentUser().id);
    const all = this.load<Record<string, { favoriteSongIds: string[]; preferredKey?: string }>>(KEY_WORSHIP_PREFS, {});
    return all[uid] || { favoriteSongIds: ['song-1', 'song-2'] };
  }

  static toggleFavoriteSong(songId: string, userId?: string): string[] {
    const uid = userId || (this.getCurrentUser() ? this.getCurrentUser()!.id : this.getRequiredCurrentUser().id);
    const all = this.load<Record<string, { favoriteSongIds: string[]; preferredKey?: string }>>(KEY_WORSHIP_PREFS, {});
    const current = all[uid] || { favoriteSongIds: ['song-1', 'song-2'] };
    
    if (current.favoriteSongIds.includes(songId)) {
      current.favoriteSongIds = current.favoriteSongIds.filter(id => id !== songId);
    } else {
      current.favoriteSongIds.push(songId);
    }
    all[uid] = current;
    this.save(KEY_WORSHIP_PREFS, all);
    return current.favoriteSongIds;
  }

  static setUserPreferredKey(preferredKey: string, userId?: string): void {
    const uid = userId || (this.getCurrentUser() ? this.getCurrentUser()!.id : this.getRequiredCurrentUser().id);
    const all = this.load<Record<string, { favoriteSongIds: string[]; preferredKey?: string }>>(KEY_WORSHIP_PREFS, {});
    const current = all[uid] || { favoriteSongIds: [] };
    current.preferredKey = preferredKey;
    all[uid] = current;
    this.save(KEY_WORSHIP_PREFS, all);
  }
}
