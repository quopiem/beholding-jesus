import { 
  FeedPost, PostReaction, PostComment, PostReport, ModerationAuditLog,
  FeedReactionType, UserProfile, FeedPostType, PrayerAudience, PostAudience,
  FeedFeeling, SharedPostSummary, createEmptyReactionCounts, normalizeReactionType
} from '../types';
import { supabase } from '../lib/supabase';
import { ChurchDataStore } from './churchDataStore';
import { PushNotificationService } from './pushNotificationService';
import { MemberModerationService } from './memberModerationService';

const KEY_FEED_POSTS = 'bjc_feed_posts_v11';
const KEY_REACTIONS = 'bjc_post_reactions_v11';
const KEY_COMMENTS = 'bjc_post_comments_v11';
const KEY_REPORTS = 'bjc_post_reports_v11';
const KEY_MODERATION_LOGS = 'bjc_moderation_logs_v11';
const KEY_DELETED_POST_IDS = 'bjc_deleted_feed_ids_v11';
const KEY_SAVED_POSTS_PREFIX = 'bjc_saved_posts_v1_';
const DEFAULT_DELETED_IDS: string[] = [];

// Helper to check if a user is an authorized Church Admin or Pastor
export const isChurchAdmin = (user?: UserProfile | null): boolean => {
  if (!user) return false;
  return (
    user.role === 'super_admin' || 
    user.role === 'church_admin' || 
    user.role === 'pastor' ||
    user.roleTitle?.toLowerCase().includes('pastor') ||
    user.roleTitle?.toLowerCase().includes('admin') ||
    user.roleTitle?.toLowerCase().includes('manager')
  );
};

// Feed is 100% clean and authentic — populated only by real church members
const INITIAL_FEED_POSTS: FeedPost[] = [];
const INITIAL_COMMENTS: PostComment[] = [];
const INITIAL_REACTIONS: PostReaction[] = [];

interface EncodedFeedMeta {
  feeling?: FeedFeeling;
  category?: string;
  audience?: PostAudience;
  ministryLabel?: string;
  targetGroupId?: string;
  targetGroupName?: string;
  videoUrl?: string;
  extraImages?: string[];
  sharedPost?: SharedPostSummary;
  commentsEnabled?: boolean;
  isHidden?: boolean;
}

function encodeFeedContent(post: Partial<FeedPost>): string {
  let prefix = '';

  const meta: EncodedFeedMeta = {};
  if (post.feeling) meta.feeling = post.feeling;
  if (post.category && post.category !== 'Personal Update') meta.category = post.category;
  if (post.audience && post.audience !== 'community') meta.audience = post.audience;
  if (post.ministryLabel && post.ministryLabel !== 'Church Community') meta.ministryLabel = post.ministryLabel;
  if (post.targetGroupId) meta.targetGroupId = post.targetGroupId;
  if (post.targetGroupName) meta.targetGroupName = post.targetGroupName;
  if (post.videoUrl) meta.videoUrl = post.videoUrl;
  if (post.imageUrls && post.imageUrls.length > 1) meta.extraImages = post.imageUrls.slice(1);
  if (post.sharedPost) meta.sharedPost = post.sharedPost;
  if (post.commentsEnabled === false) meta.commentsEnabled = false;
  if (post.isHidden) meta.isHidden = true;

  if (Object.keys(meta).length > 0) {
    try {
      const encoded = encodeURIComponent(JSON.stringify(meta));
      prefix += `[BJC_META:${encoded}] `;
    } catch {}
  }

  if (post.postType === 'prayer_request') {
    prefix += `[PRAYER:${post.prayerAudience || 'community'}${post.targetGroupId ? `:${post.targetGroupId}` : ''}] `;
    if (post.isAnswered) {
      prefix += `[ANSWERED:${encodeURIComponent(post.praiseNote || '')}] `;
    }
  }

  return `${prefix}${(post.content || '').trim()}`.trim();
}

function decodeFeedContent(rawContent: string, rawImageUrl?: string | null): {
  content: string;
  postType: FeedPostType;
  category: string;
  feeling?: FeedFeeling;
  audience: PostAudience;
  ministryLabel?: string;
  prayerAudience?: PrayerAudience;
  targetGroupId?: string;
  targetGroupName?: string;
  isAnswered: boolean;
  praiseNote?: string;
  imageUrls: string[];
  videoUrl?: string;
  sharedPost?: SharedPostSummary;
  commentsEnabled: boolean;
  isHidden: boolean;
} {
  let cleanContent = rawContent || '';
  let meta: EncodedFeedMeta = {};

  const metaMatch = cleanContent.match(/^\[BJC_META:([^\]]+)\]\s*(.*)$/s);
  if (metaMatch) {
    try {
      meta = JSON.parse(decodeURIComponent(metaMatch[1]));
    } catch {}
    cleanContent = metaMatch[2] || '';
  }

  let isAnswered = false;
  let praiseNote: string | undefined = undefined;
  const ansMatch = cleanContent.match(/\[ANSWERED:([^\]]*)\]/);
  if (ansMatch) {
    isAnswered = true;
    try {
      praiseNote = decodeURIComponent(ansMatch[1]);
    } catch {
      praiseNote = ansMatch[1];
    }
    cleanContent = cleanContent.replace(/\[ANSWERED:([^\]]*)\]\s*/, '');
  }

  let postType: FeedPostType = 'community';
  let category = meta.category || 'Personal Update';
  let prayerAudience: PrayerAudience | undefined = undefined;
  let targetGroupId = meta.targetGroupId;

  const prayerMatch = cleanContent.match(/^\[PRAYER:([^:\]]+)(?::([^\]]+))?\]\s*(.*)$/s);
  if (prayerMatch) {
    postType = 'prayer_request';
    category = 'Prayer Request';
    prayerAudience = prayerMatch[1] as PrayerAudience;
    targetGroupId = prayerMatch[2] || targetGroupId;
    cleanContent = prayerMatch[3] || '';
  }

  // Also handle inline ansMatch after prayerMatch if ordered differently
  const postAnsMatch = cleanContent.match(/^\[ANSWERED:([^\]]*)\]\s*(.*)$/s);
  if (postAnsMatch) {
    isAnswered = true;
    try {
      praiseNote = decodeURIComponent(postAnsMatch[1]);
    } catch {
      praiseNote = postAnsMatch[1];
    }
    cleanContent = postAnsMatch[2] || '';
  }

  const imageUrls: string[] = [];
  if (rawImageUrl) {
    if (rawImageUrl.startsWith('[')) {
      try {
        const arr = JSON.parse(rawImageUrl);
        if (Array.isArray(arr)) imageUrls.push(...arr.filter(Boolean));
      } catch {
        imageUrls.push(rawImageUrl);
      }
    } else {
      imageUrls.push(rawImageUrl);
    }
  }
  if (Array.isArray(meta.extraImages)) {
    meta.extraImages.forEach(img => {
      if (img && !imageUrls.includes(img)) imageUrls.push(img);
    });
  }

  const resolvedAudience: PostAudience =
    meta.audience ||
    (prayerAudience === 'private' ? 'private' : prayerAudience === 'group' ? 'group' : 'community');

  return {
    content: cleanContent,
    postType,
    category,
    feeling: meta.feeling,
    audience: resolvedAudience,
    ministryLabel: meta.ministryLabel,
    prayerAudience,
    targetGroupId,
    targetGroupName: meta.targetGroupName,
    isAnswered,
    praiseNote,
    imageUrls,
    videoUrl: meta.videoUrl,
    sharedPost: meta.sharedPost,
    commentsEnabled: meta.commentsEnabled !== false,
    isHidden: Boolean(meta.isHidden)
  };
}

export class ChurchFeedStore {
  // In-memory cache holding full-fidelity cloud posts
  private static memoryPosts: FeedPost[] | null = null;
  private static feedHubChannel: any = null;
  private static _lastFeedFetchTime = 0;
  private static _lastSavedMutationAt = 0;
  private static _recentRxMutations = new Map<string, { reaction: PostReaction | null; at: number }>();
  private static _cachedForUserId: string | null = null;
  private static _cachedFeedResult: FeedPost[] = [];

  static invalidateCache() {
    this._lastFeedFetchTime = 0;
    this._cachedFeedResult = [];
  }

  static getFeedHub() {
    if (!supabase) return null;
    if (!this.feedHubChannel) {
      this.feedHubChannel = supabase.channel('bjc-feed-realtime-hub', {
        config: { broadcast: { self: false } }
      });
      this.feedHubChannel.subscribe();
    }
    return this.feedHubChannel;
  }

  static broadcastFeedEvent(event: string, payload: any) {
    try {
      const hub = this.getFeedHub();
      if (hub) {
        hub.send({
          type: 'broadcast',
          event,
          payload
        });
      }
    } catch (e) {
      console.warn('broadcastFeedEvent error:', e);
    }
  }

  private static load<T>(key: string, fallback: T): T {
    try {
      const item = localStorage.getItem(key);
      return item ? JSON.parse(item) : fallback;
    } catch {
      return fallback;
    }
  }

  private static save<T>(key: string, data: T, silent: boolean = false): void {
    if (key === KEY_FEED_POSTS && Array.isArray(data)) {
      this.memoryPosts = data as FeedPost[];
    }
    try {
      localStorage.setItem(key, JSON.stringify(data));
      if (!silent) window.dispatchEvent(new CustomEvent('bjc_feed_change'));
    } catch (e) {
      console.warn(`Failed to save to localStorage (${key}), keeping live data in memory:`, e);
      if (!silent) window.dispatchEvent(new CustomEvent('bjc_feed_change'));
    }
  }

  static getDeletedIds(): string[] {
    return this.load<string[]>(KEY_DELETED_POST_IDS, DEFAULT_DELETED_IDS);
  }

  static addDeletedId(id: string): void {
    const list = this.getDeletedIds();
    if (!list.includes(id)) {
      list.push(id);
      this.save(KEY_DELETED_POST_IDS, list);
    }
  }

  // --- SAVED / BOOKMARKED POSTS ---
  static getSavedPostIds(userId?: string): string[] {
    const uid = userId || ChurchDataStore.getCurrentUser()?.id;
    if (!uid) return [];
    return this.load<string[]>(`${KEY_SAVED_POSTS_PREFIX}${uid}`, []);
  }

  static isPostSaved(postId: string, userId?: string): boolean {
    return this.getSavedPostIds(userId).includes(postId);
  }

  static toggleSavePost(postId: string, user: UserProfile): boolean {
    if (!user?.id) return false;
    const key = `${KEY_SAVED_POSTS_PREFIX}${user.id}`;
    const list = this.getSavedPostIds(user.id);
    const exists = list.includes(postId);
    const next = exists ? list.filter(id => id !== postId) : [postId, ...list];
    this._lastSavedMutationAt = Date.now();
    this.save(key, next);
    this.invalidateCache();

    // Sync bookmark list in cloud quietly
    if (supabase) {
      const roomId = `saved_posts_${user.id}`;
      supabase.from('church_chat_messages').upsert({
        id: `saved-${user.id}`,
        room_id: roomId,
        sender_id: user.id,
        sender_name: user.name,
        sender_avatar: '/icons/church-logo.png',
        sender_role: user.roleTitle || 'Church Member',
        content: JSON.stringify(next),
        is_delivered: true
      }).then(() => {});
    }

    return !exists;
  }

  // --- RAW GETTERS ---
  private static getRawPosts(): FeedPost[] {
    const deleted = this.getDeletedIds();
    if (this.memoryPosts && this.memoryPosts.length > 0) {
      return this.memoryPosts.filter(p => !deleted.includes(p.id));
    }
    const posts = this.load<FeedPost[]>(KEY_FEED_POSTS, INITIAL_FEED_POSTS);
    return posts.filter(p => !deleted.includes(p.id));
  }

  private static getRawReactions(): PostReaction[] {
    return this.load<PostReaction[]>(KEY_REACTIONS, INITIAL_REACTIONS);
  }

  private static getRawComments(): PostComment[] {
    return this.load<PostComment[]>(KEY_COMMENTS, INITIAL_COMMENTS);
  }

  static getReports(): PostReport[] {
    return this.load<PostReport[]>(KEY_REPORTS, []);
  }

  static getAuditLogs(): ModerationAuditLog[] {
    return this.load<ModerationAuditLog[]>(KEY_MODERATION_LOGS, []);
  }

  // --- MEDIA UPLOAD HELPER (Photos & Videos) ---
  static async uploadFeedMedia(file: File): Promise<{ url: string; type: 'image' | 'video' }> {
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|3gp)$/i.test(file.name);

    if (isVideo) {
      if (file.size > 30 * 1024 * 1024) {
        throw new Error('Video file is larger than 30MB. Please select a shorter clip.');
      }
      if (supabase) {
        try {
          const cleanName = `feed-vid-${Date.now()}-${file.name.replace(/[^a-zA-Z0-9.-]/g, '_')}`;
          const { data, error } = await supabase.storage
            .from('announcements')
            .upload(cleanName, file, { cacheControl: '3600', upsert: true });
          if (data && !error) {
            const { data: urlData } = supabase.storage.from('announcements').getPublicUrl(cleanName);
            if (urlData?.publicUrl) return { url: urlData.publicUrl, type: 'video' };
          }
        } catch (err) {
          console.warn('Video storage upload fallback:', err);
        }
      }
      if (file.size > 4 * 1024 * 1024) {
        throw new Error('Cloud video bucket unavailable for large files. Please upload a clip under 4MB.');
      }
      return new Promise((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = (e) => resolve({ url: (e.target?.result as string) || '', type: 'video' });
        reader.onerror = () => reject(new Error('Failed to read video file.'));
        reader.readAsDataURL(file);
      });
    }

    // Image handling: compress cleanly client-side first so egress & storage stay minimal
    if (file.size > 15 * 1024 * 1024) {
      throw new Error(`Image ${file.name} is larger than 15MB.`);
    }

    const compressedDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const raw = event.target?.result as string;
        if (!raw) return reject(new Error('Failed to read image.'));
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
            resolve(canvas.toDataURL('image/jpeg', 0.72));
          } else {
            resolve(raw);
          }
        };
        img.onerror = () => reject(new Error('Invalid image file.'));
        img.src = raw;
      };
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });

    if (supabase) {
      try {
        const res = await fetch(compressedDataUrl);
        const blob = await res.blob();
        const cleanName = `feed-img-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.jpg`;
        const { data, error } = await supabase.storage
          .from('announcements')
          .upload(cleanName, blob, { contentType: 'image/jpeg', cacheControl: '3600', upsert: true });
        if (data && !error) {
          const { data: urlData } = supabase.storage.from('announcements').getPublicUrl(cleanName);
          if (urlData?.publicUrl) return { url: urlData.publicUrl, type: 'image' };
        }
      } catch (err) {
        console.warn('Image storage upload fallback to compressed Data URL:', err);
      }
    }

    return { url: compressedDataUrl, type: 'image' };
  }

  // --- HIGH LEVEL FEED RETRIEVAL ---
  static getFeedPosts(currentUser?: UserProfile | null): FeedPost[] {
    const rawPosts = this.getRawPosts();
    const allReactions = this.getRawReactions();
    const allComments = this.getRawComments();
    const user = currentUser || ChurchDataStore.getCurrentUser();
    const currentUserId = user?.id;
    const savedIds = new Set(this.getSavedPostIds(currentUserId));

    // Group deduplicated reactions by postId (1 active reaction per user per post)
    const reactionsByPost = new Map<string, PostReaction[]>();
    const seenUserPost = new Set<string>();
    for (const r of allReactions) {
      const dedupeKey = `${r.postId}:${r.userId}`;
      if (seenUserPost.has(dedupeKey)) continue;
      seenUserPost.add(dedupeKey);
      const list = reactionsByPost.get(r.postId) || [];
      list.push({ ...r, reactionType: normalizeReactionType(r.reactionType) });
      reactionsByPost.set(r.postId, list);
    }

    // Group comments by postId
    const commentsByPost = new Map<string, PostComment[]>();
    for (const c of allComments) {
      const list = commentsByPost.get(c.postId) || [];
      list.push(c);
      commentsByPost.set(c.postId, list);
    }

    const enrichedPosts = rawPosts.map(post => {
      const postReactions = reactionsByPost.get(post.id) || [];
      const postComments = commentsByPost.get(post.id) || [];

      const counts = createEmptyReactionCounts();
      let userReaction: FeedReactionType | null = null;

      for (const r of postReactions) {
        const normType = normalizeReactionType(r.reactionType);
        counts[normType] = (counts[normType] || 0) + 1;
        if (currentUserId && r.userId === currentUserId) {
          userReaction = normType;
        }
      }

      // Sort comments chronologically & enrich comment reactions
      postComments.sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
      const enrichedComments = postComments.map(c => {
        const rawReactions = c.reactions || {};
        const normalizedReactions: Record<string, FeedReactionType> = {};
        const cCounts = createEmptyReactionCounts();
        for (const [uid, rType] of Object.entries(rawReactions)) {
          const norm = normalizeReactionType(rType as string);
          normalizedReactions[uid] = norm;
          cCounts[norm] = (cCounts[norm] || 0) + 1;
        }
        return {
          ...c,
          reactions: normalizedReactions,
          reactionCounts: cCounts,
          userReaction: (currentUserId && normalizedReactions[currentUserId]) ? normalizedReactions[currentUserId] : null
        };
      });

      return {
        ...post,
        reactions: postReactions,
        reactionCounts: counts,
        userReaction,
        comments: enrichedComments,
        commentsCount: postComments.length,
        isSaved: savedIds.has(post.id)
      };
    });

    const isAdmin = user ? isChurchAdmin(user) : false;

    // Strict Privacy Filtering (Community, Group, Ministry, Private)
    const visiblePosts = enrichedPosts.filter(post => {
      const audience: PostAudience =
        post.audience ||
        (post.postType === 'prayer_request' && post.prayerAudience
          ? (post.prayerAudience === 'private' ? 'private' : post.prayerAudience === 'group' ? 'group' : 'community')
          : 'community');

      if (audience === 'private') {
        return (user && post.authorId === user.id) || isAdmin;
      }
      if (audience === 'group' || audience === 'ministry') {
        if ((user && post.authorId === user.id) || isAdmin) return true;
        if (post.targetGroupId && user) {
          const inGroup = user.groupRooms?.includes(post.targetGroupId);
          const inMinistry = user.ministryIds?.includes(post.targetGroupId);
          return Boolean(inGroup || inMinistry);
        }
        return true;
      }
      return true;
    });

    // Sort order: Pinned announcements first, then newest createdAt desc
    return visiblePosts.sort((a, b) => {
      const aIsPinned = !a.isHidden && a.postType === 'announcement' && a.isPinned === true && a.announcementPriority === 'pinned';
      const bIsPinned = !b.isHidden && b.postType === 'announcement' && b.isPinned === true && b.announcementPriority === 'pinned';

      if (aIsPinned && !bIsPinned) return -1;
      if (!aIsPinned && bIsPinned) return 1;

      const timeA = new Date(a.createdAt).getTime();
      const timeB = new Date(b.createdAt).getTime();
      return timeB - timeA;
    });
  }

  // --- CLOUD SYNC WITH SUPABASE ---
  static async fetchFeedPostsFromCloud(currentUser?: UserProfile | null, force: boolean = false): Promise<FeedPost[]> {
    const user = currentUser || ChurchDataStore.getCurrentUser();
    const currentUserId = user?.id || null;

    if (!supabase) return this.getFeedPosts(user);

    const now = Date.now();
    if (
      !force &&
      this._cachedForUserId === currentUserId &&
      this._cachedFeedResult.length > 0 &&
      (now - this._lastFeedFetchTime < 30000)
    ) {
      return this._cachedFeedResult;
    }

    try {
      const deletedIds = this.getDeletedIds();

      const fetchFast = async (queryPromise: any, ms: number = 6000) => {
        try {
          return await Promise.race([
            queryPromise,
            new Promise<any>((resolve) => setTimeout(() => resolve({ data: null, error: 'timeout' }), ms))
          ]);
        } catch (err) {
          return { data: null, error: err };
        }
      };

      const [annRes, commRes, commMsgRes, annRxRes, savedRes] = await Promise.all([
        fetchFast(
          supabase
            .from('church_announcements')
            .select('id, title, content, description, category, date, event_date, expiration_date, status, priority, is_important, is_read, author_name, author_role, target_audience, cover_image, image_url, created_by, created_at, updated_at')
            .neq('status', 'archived')
            .order('created_at', { ascending: false })
            .limit(20),
          5000
        ),
        fetchFast(
          supabase
            .from('church_community_posts')
            .select('id, user_id, author_name, author_avatar, author_role, content, image_url, likes_count, liked_user_ids, comments_count, status, created_at')
            .neq('status', 'deleted')
            .order('created_at', { ascending: false })
            .limit(40),
          5000
        ),
        fetchFast(
          supabase
            .from('church_chat_messages')
            .select('id, room_id, sender_id, sender_name, sender_avatar, sender_role, content, reactions, created_at')
            .like('room_id', 'post_comments_%')
            .order('created_at', { ascending: true })
            .limit(250),
          4000
        ),
        fetchFast(
          supabase
            .from('church_chat_messages')
            .select('id, room_id, sender_id, sender_name, sender_avatar, content, created_at')
            .like('room_id', 'post_reactions_%')
            .order('created_at', { ascending: true })
            .limit(200),
          3000
        ),
        currentUserId
          ? fetchFast(
              supabase
                .from('church_chat_messages')
                .select('content')
                .eq('room_id', `saved_posts_${currentUserId}`)
                .limit(1),
              2500
            )
          : Promise.resolve({ data: null })
      ]);

      // Sync saved posts if present in cloud (skip overwriting during recent local toggle)
      if (currentUserId && savedRes?.data?.[0]?.content && (Date.now() - this._lastSavedMutationAt) > 10000) {
        try {
          const parsedSaved = JSON.parse(savedRes.data[0].content);
          if (Array.isArray(parsedSaved)) {
            this.save(`${KEY_SAVED_POSTS_PREFIX}${currentUserId}`, parsedSaved, true);
          }
        } catch {}
      }

      const cloudAnnouncements = annRes?.data ?? null;
      const cloudCommPosts = commRes?.data ?? null;
      const cloudComments = commMsgRes?.data ?? null;
      const cloudAnnReactions = annRxRes?.data ?? null;

      // Sync cloud comments cleanly (authoritative sync so edits & deletes propagate)
      const commentsByPostId = new Map<string, PostComment[]>();
      if (cloudComments && Array.isArray(cloudComments)) {
        const syncedCloudComments: PostComment[] = [];
        const syncedIds = new Set<string>();

        for (const m of cloudComments) {
          const postId = m.room_id.replace('post_comments_', '');
          let parentId: string | null = null;
          let cleanContent = m.content || '';
          if (cleanContent.startsWith('[PARENT:')) {
            const closingIdx = cleanContent.indexOf(']');
            if (closingIdx !== -1) {
              parentId = cleanContent.substring(8, closingIdx);
              cleanContent = cleanContent.substring(closingIdx + 1).trim();
            }
          }

          // Parse reactions (supports Record<userId, reactionType> or Array)
          const parsedReactions: Record<string, FeedReactionType> = {};
          if (m.reactions) {
            if (Array.isArray(m.reactions)) {
              for (const item of m.reactions) {
                if (item?.userId && item?.reactionType) {
                  parsedReactions[item.userId] = normalizeReactionType(item.reactionType);
                }
              }
            } else if (typeof m.reactions === 'object') {
              for (const [uid, rType] of Object.entries(m.reactions)) {
                if (typeof rType === 'string') {
                  parsedReactions[uid] = normalizeReactionType(rType);
                }
              }
            }
          }

          const commentObj: PostComment = {
            id: m.id,
            postId,
            userId: m.sender_id,
            userName: m.sender_name || 'Church Believer',
            userAvatar: m.sender_avatar || '/icons/church-logo.png',
            userRole: m.sender_role || 'Church Member',
            parentCommentId: parentId,
            content: cleanContent,
            reactions: parsedReactions,
            createdAt: m.created_at || new Date().toISOString()
          };

          syncedCloudComments.push(commentObj);
          syncedIds.add(commentObj.id);
          const list = commentsByPostId.get(postId) || [];
          list.push(commentObj);
          commentsByPostId.set(postId, list);
        }

        // Keep only very recent optimistic comments from current user not yet confirmed in cloud
        const existingLocal = this.getRawComments();
        const recentOptimistic = existingLocal.filter(c => {
          if (syncedIds.has(c.id)) return false;
          const isSelf = currentUserId && c.userId === currentUserId;
          const isRecent = (Date.now() - new Date(c.createdAt).getTime()) < 15000;
          return Boolean(isSelf && isRecent);
        });
        for (const opt of recentOptimistic) {
          const list = commentsByPostId.get(opt.postId) || [];
          list.push(opt);
          commentsByPostId.set(opt.postId, list);
        }

        this.save(KEY_COMMENTS, [...syncedCloudComments, ...recentOptimistic], true);
      }

      // Sync reactions from church_community_posts.liked_user_ids AND post_reactions_% (announcements)
      const reactionsByPostId = new Map<string, PostReaction[]>();
      const syncedReactions: PostReaction[] = [];
      const seenRxKeys = new Set<string>();

      if (cloudCommPosts && Array.isArray(cloudCommPosts)) {
        for (const p of cloudCommPosts) {
          if (Array.isArray(p.liked_user_ids)) {
            const rxList: PostReaction[] = [];
            for (const item of p.liked_user_ids) {
              if (item && item.userId && item.reactionType) {
                const key = `${p.id}:${item.userId}`;
                if (seenRxKeys.has(key)) continue;
                seenRxKeys.add(key);
                const rx: PostReaction = {
                  id: item.id || `rx-${p.id}-${item.userId}`,
                  postId: p.id,
                  userId: item.userId,
                  userName: item.userName || 'Church Believer',
                  userAvatar: item.userAvatar || '/icons/church-logo.png',
                  reactionType: normalizeReactionType(item.reactionType),
                  createdAt: item.created_at || p.created_at || new Date().toISOString()
                };
                rxList.push(rx);
                syncedReactions.push(rx);
              }
            }
            if (rxList.length > 0) {
              reactionsByPostId.set(p.id, rxList);
            }
          }
        }
      }

      if (cloudAnnReactions && Array.isArray(cloudAnnReactions)) {
        for (const r of cloudAnnReactions) {
          const postId = r.room_id.replace('post_reactions_', '');
          if (!r.content || r.content === 'removed') continue;
          const key = `${postId}:${r.sender_id}`;
          if (seenRxKeys.has(key)) continue;
          seenRxKeys.add(key);
          const rx: PostReaction = {
            id: r.id,
            postId,
            userId: r.sender_id,
            userName: r.sender_name || 'Church Believer',
            userAvatar: r.sender_avatar || '/icons/church-logo.png',
            reactionType: normalizeReactionType(r.content),
            createdAt: r.created_at || new Date().toISOString()
          };
          const list = reactionsByPostId.get(postId) || [];
          list.push(rx);
          reactionsByPostId.set(postId, list);
          syncedReactions.push(rx);
        }
      }

      if (cloudCommPosts || cloudAnnReactions) {
        // Reconcile recent local reaction mutations (< 12s) so neither newly added nor removed
        // reactions get overwritten while an async cloud update is in flight.
        const nowTs = Date.now();
        for (const [k, mut] of this._recentRxMutations.entries()) {
          if (nowTs - mut.at > 12000) {
            this._recentRxMutations.delete(k);
            continue;
          }
          const colonIdx = k.indexOf(':');
          if (colonIdx === -1) continue;
          const postId = k.slice(0, colonIdx);
          const userId = k.slice(colonIdx + 1);

          // Remove stale cloud version for this post+user
          const existingList = (reactionsByPostId.get(postId) || []).filter(r => r.userId !== userId);
          for (let i = syncedReactions.length - 1; i >= 0; i--) {
            if (syncedReactions[i].postId === postId && syncedReactions[i].userId === userId) {
              syncedReactions.splice(i, 1);
            }
          }
          if (mut.reaction) {
            existingList.push(mut.reaction);
            syncedReactions.push(mut.reaction);
          }
          reactionsByPostId.set(postId, existingList);
          seenRxKeys.add(k);
        }

        // Also keep any other ultra-recent optimistic self reactions (< 10s)
        const existingLocalRx = this.getRawReactions();
        for (const lrx of existingLocalRx) {
          const key = `${lrx.postId}:${lrx.userId}`;
          if (!seenRxKeys.has(key) && !this._recentRxMutations.has(key)) {
            const isSelf = currentUserId && lrx.userId === currentUserId;
            const isRecent = (nowTs - new Date(lrx.createdAt).getTime()) < 10000;
            if (isSelf && isRecent) {
              seenRxKeys.add(key);
              syncedReactions.push(lrx);
              const list = reactionsByPostId.get(lrx.postId) || [];
              list.push(lrx);
              reactionsByPostId.set(lrx.postId, list);
            }
          }
        }
        this.save(KEY_REACTIONS, syncedReactions, true);
      }

      const mappedAnnouncements: FeedPost[] = [];
      if (cloudAnnouncements && Array.isArray(cloudAnnouncements)) {
        for (const a of cloudAnnouncements) {
          if (deletedIds.includes(a.id)) continue;
          if (a.status === 'draft' || a.priority === 'draft' || a.status === 'archived' || a.status === 'deleted' || a.priority === 'archived') continue;

          const isPinned = a.priority === 'pinned';
          const authorAvatar = (a.author_name && a.author_name.toLowerCase().includes('miko'))
            ? '/images/avatar-john-miko.png'
            : '/icons/church-logo.png';

          mappedAnnouncements.push({
            id: a.id,
            authorId: a.created_by || 'church-admin',
            authorName: a.author_name || 'Church Leadership',
            authorAvatar,
            authorRole: a.author_role || 'Church Administration',
            ministryLabel: a.category || 'Church Leadership',
            content: a.description || a.content || '',
            postType: 'announcement',
            category: a.category || 'Sunday Services',
            audience: 'community',
            imageUrls: a.cover_image ? [a.cover_image] : (a.image_url ? [a.image_url] : []),
            createdAt: a.created_at || new Date().toISOString(),
            updatedAt: a.updated_at || a.created_at || new Date().toISOString(),
            isHidden: false,
            commentsEnabled: true,
            announcementTitle: a.title,
            announcementPriority: isPinned ? 'pinned' : (a.priority === 'high' ? 'high' : 'normal'),
            isPinned,
            pinnedAt: isPinned ? (a.updated_at || a.created_at) : undefined,
            eventDate: a.date || a.event_date,
            reactions: reactionsByPostId.get(a.id) || [],
            reactionCounts: createEmptyReactionCounts(),
            comments: commentsByPostId.get(a.id) || [],
            commentsCount: (commentsByPostId.get(a.id) || []).length
          });
        }
      }

      const mappedCommPosts: FeedPost[] = [];
      if (cloudCommPosts && Array.isArray(cloudCommPosts)) {
        for (const p of cloudCommPosts) {
          if (deletedIds.includes(p.id)) continue;
          if (p.content === '[deleted]' || p.status === 'deleted') continue;

          const parsed = decodeFeedContent(p.content || '', p.image_url);
          if (!parsed.content?.trim() && parsed.imageUrls.length === 0 && !parsed.videoUrl && !parsed.sharedPost) continue;

          const postRx = reactionsByPostId.get(p.id) || [];
          const postComments = commentsByPostId.get(p.id) || [];

          const counts = createEmptyReactionCounts();
          let userReaction: FeedReactionType | null = null;
          for (const r of postRx) {
            const norm = normalizeReactionType(r.reactionType);
            counts[norm] = (counts[norm] || 0) + 1;
            if (currentUserId && r.userId === currentUserId) userReaction = norm;
          }

          const localMatch = this.getRawPosts().find(lp => lp.id === p.id);
          const prayerCount = localMatch?.prayerCount ?? counts.prayer ?? 0;
          const prayedUserIds = localMatch?.prayedUserIds || [];

          mappedCommPosts.push({
            id: p.id,
            authorId: p.user_id,
            authorName: p.author_name,
            authorAvatar: p.author_avatar || '/icons/church-logo.png',
            authorRole: p.author_role || 'Church Member',
            ministryLabel: parsed.ministryLabel || 'Church Community',
            content: parsed.content,
            postType: parsed.postType,
            category: parsed.category,
            feeling: parsed.feeling,
            audience: parsed.audience,
            prayerAudience: parsed.prayerAudience,
            targetGroupId: parsed.targetGroupId,
            targetGroupName: parsed.targetGroupName,
            prayerCount,
            prayedUserIds,
            isAnswered: parsed.isAnswered || Boolean(localMatch?.isAnswered),
            praiseNote: parsed.praiseNote || localMatch?.praiseNote,
            imageUrls: parsed.imageUrls,
            videoUrl: parsed.videoUrl,
            sharedPost: parsed.sharedPost,
            createdAt: p.created_at || new Date().toISOString(),
            updatedAt: p.created_at || new Date().toISOString(),
            isHidden: parsed.isHidden,
            commentsEnabled: parsed.commentsEnabled,
            reactions: postRx,
            reactionCounts: counts,
            userReaction,
            comments: postComments,
            commentsCount: postComments.length
          });
        }
      }

      const localCommunity = (cloudCommPosts && Array.isArray(cloudCommPosts))
        ? this.getRawPosts().filter(p => {
            if ((p.postType !== 'community' && p.postType !== 'prayer_request') || deletedIds.includes(p.id)) return false;
            if (mappedCommPosts.some(cp => cp.id === p.id)) return false;
            const isSelf = user && p.authorId === user.id;
            const isRecent = (Date.now() - new Date(p.createdAt).getTime()) < 2 * 60 * 1000;
            return Boolean(isSelf && isRecent);
          })
        : this.getRawPosts().filter(p => (p.postType === 'community' || p.postType === 'prayer_request') && !deletedIds.includes(p.id));

      const localAdminMap = new Map<string, any>();
      try {
        const rawLocalAnn = localStorage.getItem('bjc_admin_announcements_cache_v1');
        if (rawLocalAnn) {
          const parsed = JSON.parse(rawLocalAnn);
          if (Array.isArray(parsed)) {
            for (const a of parsed) {
              if (a.id) localAdminMap.set(a.id, a);
            }
          }
        }
      } catch {}

      for (const ann of mappedAnnouncements) {
        const local = localAdminMap.get(ann.id);
        if (local) {
          if (local.cover_image || local.image_url) {
            const localImg = local.cover_image || local.image_url;
            if (ann.imageUrls.length === 0 || !ann.imageUrls[0]) {
              ann.imageUrls = [localImg];
            }
          }
          if (local.priority && local.priority !== 'pinned' && ann.isPinned) {
            ann.isPinned = false;
            ann.announcementPriority = local.priority === 'high' ? 'high' : 'normal';
          }
        }
      }

      const seenIds = new Set<string>();
      const combined: FeedPost[] = [];

      for (const p of [...mappedAnnouncements, ...mappedCommPosts, ...localCommunity]) {
        if (!seenIds.has(p.id) && !deletedIds.includes(p.id)) {
          seenIds.add(p.id);
          combined.push(p);
        }
      }

      this.save(KEY_FEED_POSTS, combined, true);
      this._lastFeedFetchTime = Date.now();
      this._cachedForUserId = currentUserId;
      const finalResult = this.getFeedPosts(user);
      this._cachedFeedResult = finalResult;
      return finalResult;
    } catch (e) {
      console.warn('fetchFeedPostsFromCloud error, falling back to local storage:', e);
    }

    const fallbackResult = this.getFeedPosts(user);
    this._cachedFeedResult = fallbackResult;
    return fallbackResult;
  }

  // --- REALTIME SYNC LISTENER (Broadcast + Postgres changes) ---
  static subscribeToFeedRealtime(onUpdate: (posts: FeedPost[]) => void): () => void {
    if (!supabase) return () => {};

    try {
      if (this.feedHubChannel) {
        try {
          supabase.removeChannel(this.feedHubChannel);
        } catch {}
        this.feedHubChannel = null;
      }

      const channel = supabase.channel('bjc-feed-realtime-hub', {
        config: { broadcast: { self: false } }
      });

      this.feedHubChannel = channel;

      channel
        .on('broadcast', { event: 'new_feed_post' }, async ({ payload }: any) => {
          if (payload?.post) {
            const current = this.getRawPosts();
            if (!current.some(p => p.id === payload.post.id)) {
              current.unshift(payload.post);
              this.save(KEY_FEED_POSTS, current);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_reaction' }, async ({ payload }: any) => {
          if (payload?.postId && payload?.actorId) {
            let allReactions = this.getRawReactions().filter(
              r => !(r.postId === payload.postId && r.userId === payload.actorId)
            );
            if (payload.reaction) {
              allReactions.push({
                ...payload.reaction,
                reactionType: normalizeReactionType(payload.reaction.reactionType)
              });
            }
            this.save(KEY_REACTIONS, allReactions);
            this.invalidateCache();
            onUpdate(this.getFeedPosts());
          } else if (payload?.postId && payload?.reactions) {
            const allReactions = this.getRawReactions().filter(r => r.postId !== payload.postId);
            allReactions.push(...payload.reactions);
            this.save(KEY_REACTIONS, allReactions);
            this.invalidateCache();
            onUpdate(this.getFeedPosts());
          }
        })
        .on('broadcast', { event: 'new_feed_comment' }, async ({ payload }: any) => {
          if (payload?.comment) {
            const allComments = this.getRawComments();
            if (!allComments.some(c => c.id === payload.comment.id)) {
              allComments.push(payload.comment);
              this.save(KEY_COMMENTS, allComments);
              const posts = this.getRawPosts();
              const target = posts.find(p => p.id === payload.postId);
              if (target) {
                target.commentsCount = (target.commentsCount || 0) + 1;
                this.save(KEY_FEED_POSTS, posts);
              }
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_comment_edit' }, async ({ payload }: any) => {
          if (payload?.commentId) {
            const allComments = this.getRawComments();
            const target = allComments.find(c => c.id === payload.commentId);
            if (target) {
              target.content = payload.content;
              target.updatedAt = payload.updatedAt;
              this.save(KEY_COMMENTS, allComments);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_comment_delete' }, async ({ payload }: any) => {
          if (payload?.commentId) {
            const allComments = this.getRawComments().filter(
              c => c.id !== payload.commentId && c.parentCommentId !== payload.commentId
            );
            this.save(KEY_COMMENTS, allComments);
            const posts = this.getRawPosts();
            const target = posts.find(p => p.id === payload.postId);
            if (target && target.commentsCount && target.commentsCount > 0) {
              target.commentsCount -= 1;
              this.save(KEY_FEED_POSTS, posts);
            }
            this.invalidateCache();
            onUpdate(this.getFeedPosts());
          }
        })
        .on('broadcast', { event: 'feed_comment_reaction' }, async ({ payload }: any) => {
          if (payload?.commentId && payload?.reactions) {
            const allComments = this.getRawComments();
            const target = allComments.find(c => c.id === payload.commentId);
            if (target) {
              target.reactions = payload.reactions;
              this.save(KEY_COMMENTS, allComments);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_delete_post' }, async ({ payload }: any) => {
          if (payload?.postId) {
            this.addDeletedId(payload.postId);
            const current = this.getRawPosts().filter(p => p.id !== payload.postId);
            this.save(KEY_FEED_POSTS, current);
            this.invalidateCache();
            onUpdate(this.getFeedPosts());
          }
        })
        .on('broadcast', { event: 'feed_edit_post' }, async ({ payload }: any) => {
          if (payload?.post) {
            const current = this.getRawPosts();
            const idx = current.findIndex(p => p.id === payload.post.id);
            if (idx >= 0) {
              current[idx] = { ...current[idx], ...payload.post };
              this.save(KEY_FEED_POSTS, current);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_pin_post' }, async () => {
          const fresh = await ChurchFeedStore.fetchFeedPostsFromCloud(undefined, true);
          onUpdate(fresh);
        })
        .on('broadcast', { event: 'feed_prayer_update' }, async ({ payload }: any) => {
          if (payload?.postId) {
            const current = this.getRawPosts();
            const target = current.find(p => p.id === payload.postId);
            if (target) {
              target.prayerCount = payload.prayerCount;
              target.prayedUserIds = payload.prayedUserIds;
              this.save(KEY_FEED_POSTS, current);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('broadcast', { event: 'feed_prayer_answered' }, async ({ payload }: any) => {
          if (payload?.postId) {
            const current = this.getRawPosts();
            const target = current.find(p => p.id === payload.postId);
            if (target) {
              target.isAnswered = true;
              target.answeredAt = payload.answeredAt;
              if (payload.praiseNote) target.praiseNote = payload.praiseNote;
              this.save(KEY_FEED_POSTS, current);
              this.invalidateCache();
              onUpdate(this.getFeedPosts());
            }
          }
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'church_announcements' }, async () => {
          const fresh = await ChurchFeedStore.fetchFeedPostsFromCloud(undefined, true);
          onUpdate(fresh);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'church_community_posts' }, async () => {
          const fresh = await ChurchFeedStore.fetchFeedPostsFromCloud(undefined, true);
          onUpdate(fresh);
        })
        .on('postgres_changes', { event: '*', schema: 'public', table: 'church_chat_messages' }, async (payload: any) => {
          const room = payload?.new?.room_id || payload?.old?.room_id || '';
          if (typeof room === 'string' && (room.startsWith('post_comments_') || room.startsWith('post_reactions_'))) {
            const fresh = await ChurchFeedStore.fetchFeedPostsFromCloud(undefined, true);
            onUpdate(fresh);
          }
        })
        .subscribe();

      return () => {
        try {
          supabase?.removeChannel(channel);
          if (this.feedHubChannel === channel) {
            this.feedHubChannel = null;
          }
        } catch {}
      };
    } catch (e) {
      console.warn('subscribeToFeedRealtime initialization error:', e);
      return () => {};
    }
  }

  // --- POST CREATION ---
  static async createPost(params: {
    author: UserProfile;
    content: string;
    imageUrls?: string[];
    videoUrl?: string;
    category?: string;
    feeling?: FeedFeeling;
    audience?: PostAudience;
    ministryLabel?: string;
    postType?: FeedPostType;
    prayerAudience?: PrayerAudience;
    targetGroupId?: string;
    targetGroupName?: string;
    sharedPost?: SharedPostSummary;
    announcementTitle?: string;
    announcementPriority?: 'pinned' | 'high' | 'normal';
    eventDate?: string;
    eventTime?: string;
    eventLocation?: string;
    actionButtonLabel?: string;
    actionButtonUrl?: string;
  }): Promise<FeedPost> {
    const activeRestriction = MemberModerationService.getActiveRestriction(
      params.author.id,
      'post',
      params.author.username
    );
    if (activeRestriction) {
      throw new Error(MemberModerationService.formatRestrictionMessage(activeRestriction, 'post'));
    }

    const isAdmin = isChurchAdmin(params.author);
    const requestedPostType = params.postType || 'community';

    const effectivePostType: FeedPostType = (requestedPostType === 'announcement' && !isAdmin)
      ? 'community'
      : requestedPostType;

    const isPinned = isAdmin && effectivePostType === 'announcement' && params.announcementPriority === 'pinned';
    const nowIso = new Date().toISOString();
    const newId = `post-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`;

    const effectiveAudience: PostAudience = params.audience || (
      effectivePostType === 'prayer_request' && params.prayerAudience
        ? (params.prayerAudience === 'private' ? 'private' : params.prayerAudience === 'group' ? 'group' : 'community')
        : 'community'
    );

    const newPost: FeedPost = {
      id: newId,
      authorId: params.author.id,
      authorName: params.author.name,
      authorAvatar: params.author.avatar || '/icons/church-logo.png',
      authorRole: params.author.roleTitle || 'Church Member',
      ministryLabel: params.ministryLabel || params.author.ministryLabel || (isAdmin ? 'Church Leadership' : 'Church Community'),
      content: params.content.trim(),
      postType: effectivePostType,
      category: params.category || (effectivePostType === 'announcement' ? 'Official Announcement' : effectivePostType === 'prayer_request' ? 'Prayer Request' : 'Personal Update'),
      feeling: params.feeling,
      audience: effectiveAudience,
      imageUrls: params.imageUrls || [],
      videoUrl: params.videoUrl,
      sharedPost: params.sharedPost,
      createdAt: nowIso,
      updatedAt: nowIso,
      isHidden: false,
      commentsEnabled: true,
      announcementTitle: effectivePostType === 'announcement' ? params.announcementTitle?.trim() : undefined,
      announcementPriority: effectivePostType === 'announcement' ? (params.announcementPriority || 'normal') : undefined,
      isPinned: Boolean(isPinned),
      pinnedAt: isPinned ? nowIso : undefined,
      eventDate: params.eventDate,
      eventTime: params.eventTime,
      eventLocation: params.eventLocation,
      actionButtonLabel: params.actionButtonLabel,
      actionButtonUrl: params.actionButtonUrl,

      prayerAudience: effectivePostType === 'prayer_request' ? (params.prayerAudience || 'community') : undefined,
      targetGroupId: params.targetGroupId,
      targetGroupName: params.targetGroupName,
      prayerCount: 0,
      prayedUserIds: [],
      isAnswered: false,

      reactions: [],
      reactionCounts: createEmptyReactionCounts(),
      comments: [],
      commentsCount: 0
    };

    const currentPosts = this.getRawPosts();
    currentPosts.unshift(newPost);
    this.save(KEY_FEED_POSTS, currentPosts);
    this.invalidateCache();

    // Sync to Supabase Live Database
    if (supabase) {
      try {
        if (effectivePostType === 'announcement') {
          await supabase.from('church_announcements').insert({
            id: newPost.id,
            title: newPost.announcementTitle || 'Church Announcement',
            content: newPost.content,
            description: newPost.content,
            category: newPost.category || 'General Church',
            date: newPost.eventDate || new Date().toISOString().split('T')[0],
            event_date: newPost.eventDate || null,
            status: 'published',
            priority: newPost.isPinned ? 'pinned' : 'normal',
            is_important: Boolean(newPost.isPinned),
            author_name: newPost.authorName,
            author_role: newPost.authorRole,
            cover_image: newPost.imageUrls[0] || null,
            image_url: newPost.imageUrls[0] || null,
            created_by: newPost.authorId,
            created_at: newPost.createdAt,
            updated_at: newPost.updatedAt
          });
        } else {
          const encodedContent = encodeFeedContent(newPost);
          const { error: insErr } = await supabase.from('church_community_posts').insert({
            id: newPost.id,
            user_id: newPost.authorId,
            author_name: newPost.authorName,
            author_avatar: newPost.authorAvatar,
            author_role: newPost.authorRole,
            content: encodedContent,
            image_url: newPost.imageUrls[0] || null,
            likes_count: 0,
            liked_user_ids: [],
            comments_count: 0,
            status: 'published',
            created_at: newPost.createdAt
          });
          if (insErr) {
            console.error('createPost supabase insert error:', insErr);
          }
        }
      } catch (e) {
        console.warn('createPost cloud sync error:', e);
      }
    }

    this.broadcastFeedEvent('new_feed_post', { post: newPost });

    if (newPost.postType === 'announcement') {
      ChurchDataStore.addNotification({
        id: `notif-announcement-${newPost.id}`,
        type: 'announcement',
        title: `Church Announcement: ${newPost.authorName}`,
        message: (newPost.content || '').slice(0, 80),
        linkRoute: 'feed',
        createdAt: newPost.createdAt
      });

      PushNotificationService.notifyChurchAnnouncement([], newPost.announcementTitle || newPost.authorName, newPost.content || '', true);
    } else if (newPost.postType === 'prayer_request' && effectiveAudience !== 'private') {
      ChurchDataStore.addNotification({
        id: `notif-prayer-${newPost.id}`,
        type: 'prayer',
        title: `Prayer Request from ${newPost.authorName}`,
        message: (newPost.content || '').slice(0, 80),
        linkRoute: 'feed',
        createdAt: newPost.createdAt
      });
    }

    const postMentions = (newPost.content || '').match(/@([a-zA-Z0-9_.-]+)/g);
    if (postMentions) {
      const allUsers = ChurchDataStore.getUsers();
      postMentions.forEach(m => {
        const cleanUname = m.replace('@', '').toLowerCase();
        const mentionedUser = allUsers.find(u => u.username?.toLowerCase() === cleanUname);
        if (mentionedUser && mentionedUser.id !== newPost.authorId) {
          PushNotificationService.notifyMention(
            mentionedUser.id,
            newPost.authorName,
            newPost.content || '',
            `/?tab=feed&postId=${newPost.id}`,
            false
          );
        }
      });
    }

    return newPost;
  }

  // --- POST EDITING ---
  static async editPost(
    postId: string, 
    content: string, 
    imageUrls?: string[], 
    announcementTitle?: string,
    editor?: UserProfile,
    extraUpdates?: {
      category?: string;
      feeling?: FeedFeeling | null;
      audience?: PostAudience;
      videoUrl?: string | null;
    }
  ): Promise<FeedPost | null> {
    const currentPosts = this.getRawPosts();
    const target = currentPosts.find(p => p.id === postId);
    if (!target) return null;

    const isAdmin = isChurchAdmin(editor);
    const isAuthor = editor && editor.id === target.authorId;

    if (!isAdmin && !isAuthor) {
      throw new Error("You do not have permission to edit this post.");
    }

    target.content = content.trim();
    if (imageUrls !== undefined) target.imageUrls = imageUrls;
    if (extraUpdates?.category !== undefined) target.category = extraUpdates.category;
    if (extraUpdates?.feeling !== undefined) target.feeling = extraUpdates.feeling || undefined;
    if (extraUpdates?.audience !== undefined) target.audience = extraUpdates.audience;
    if (extraUpdates?.videoUrl !== undefined) target.videoUrl = extraUpdates.videoUrl || undefined;
    if (target.postType === 'announcement' && announcementTitle !== undefined) {
      target.announcementTitle = announcementTitle.trim();
    }
    target.updatedAt = new Date().toISOString();

    this.save(KEY_FEED_POSTS, currentPosts);
    this.invalidateCache();

    if (supabase) {
      try {
        if (target.postType === 'announcement') {
          await supabase.from('church_announcements').update({
            title: target.announcementTitle,
            description: target.content,
            content: target.content,
            cover_image: target.imageUrls[0] || null,
            image_url: target.imageUrls[0] || null,
            updated_at: target.updatedAt
          }).eq('id', postId);
        } else {
          await supabase.from('church_community_posts').update({
            content: encodeFeedContent(target),
            image_url: target.imageUrls[0] || null
          }).eq('id', postId);
        }
      } catch (e) {
        console.warn('editPost cloud sync error:', e);
      }
    }

    this.broadcastFeedEvent('feed_edit_post', { post: target });

    return target;
  }

  // --- POST DELETION ---
  static async deletePost(postId: string, actor: UserProfile): Promise<boolean> {
    const currentPosts = this.getRawPosts();
    const target = currentPosts.find(p => p.id === postId);
    if (!target) return false;

    const isAdmin = isChurchAdmin(actor);
    const isAuthor = actor.id === target.authorId;

    if (!isAdmin && !isAuthor) {
      throw new Error("You do not have permission to delete this post.");
    }

    this.addDeletedId(postId);
    const filtered = currentPosts.filter(p => p.id !== postId);
    this.save(KEY_FEED_POSTS, filtered);

    const allReactions = this.getRawReactions().filter(r => r.postId !== postId);
    this.save(KEY_REACTIONS, allReactions);

    const allComments = this.getRawComments().filter(c => c.postId !== postId);
    this.save(KEY_COMMENTS, allComments);
    this.invalidateCache();

    if (isAdmin && !isAuthor) {
      this.recordAuditLog({
        adminId: actor.id,
        adminName: actor.name,
        action: 'delete_post',
        targetId: postId,
        targetType: 'post',
        reason: 'Post removed by church administrator'
      });
    }

    if (supabase) {
      try {
        await supabase.from('church_community_posts').delete().eq('id', postId);
        await supabase.from('church_announcements').delete().eq('id', postId);
        await supabase.from('church_chat_messages').delete().eq('room_id', `post_comments_${postId}`);
        await supabase.from('church_chat_messages').delete().eq('room_id', `post_reactions_${postId}`);

        await supabase.from('church_community_posts').update({ content: '[deleted]', status: 'deleted' }).eq('id', postId);
        await supabase.from('church_announcements').update({ status: 'archived', priority: 'archived' }).eq('id', postId);
      } catch (e) {
        console.warn('deletePost cloud sync error:', e);
      }
    }

    this.broadcastFeedEvent('feed_delete_post', { postId });

    return true;
  }

  // --- PIN / UNPIN ANNOUNCEMENT (ADMIN ONLY) ---
  static async togglePinAnnouncement(postId: string, isPinned: boolean, adminUser: UserProfile): Promise<boolean> {
    if (!isChurchAdmin(adminUser)) {
      throw new Error("Only church administrators can pin or unpin announcements.");
    }

    const currentPosts = this.getRawPosts();
    const post = currentPosts.find(p => p.id === postId);
    if (post) {
      post.isPinned = isPinned;
      post.announcementPriority = isPinned ? 'pinned' : 'normal';
      post.pinnedAt = isPinned ? new Date().toISOString() : undefined;
      post.updatedAt = new Date().toISOString();
      this.save(KEY_FEED_POSTS, currentPosts);
      this.invalidateCache();
    }

    try {
      const rawAdmin = localStorage.getItem('bjc_admin_announcements_cache_v1');
      if (rawAdmin) {
        const adminList = JSON.parse(rawAdmin);
        if (Array.isArray(adminList)) {
          const adm = adminList.find(a => a.id === postId);
          if (adm) {
            adm.priority = isPinned ? 'pinned' : 'normal';
            adm.is_important = isPinned;
            localStorage.setItem('bjc_admin_announcements_cache_v1', JSON.stringify(adminList));
          }
        }
      }
    } catch {}

    this.recordAuditLog({
      adminId: adminUser.id,
      adminName: adminUser.name,
      action: isPinned ? 'pin_announcement' : 'unpin_announcement',
      targetId: postId,
      targetType: 'post'
    });

    if (supabase) {
      try {
        await supabase.from('church_announcements').update({
          priority: isPinned ? 'pinned' : 'normal',
          is_important: isPinned,
          updated_at: new Date().toISOString()
        }).eq('id', postId);
      } catch (e) {
        console.warn('togglePin cloud sync error:', e);
      }
    }

    try {
      window.dispatchEvent(new CustomEvent('bjc_feed_change'));
      window.dispatchEvent(new CustomEvent('bjc_announcements_updated'));
    } catch {}

    this.broadcastFeedEvent('feed_pin_post', { postId, isPinned });

    if (isPinned && post) {
      PushNotificationService.broadcastPush({
        title: `📌 Pinned Announcement: ${post.announcementTitle || post.authorName}`,
        body: (post.content || '').slice(0, 100) || 'An important announcement has been pinned in the Sanctuary.',
        url: '/?tab=feed',
        category: 'announcements',
        notificationId: `pin-${postId}-${Date.now()}`,
      }).catch(err => console.warn('[BJC Feed] Pin push broadcast warning:', err));
    }

    return true;
  }

  // --- HIDE / RESTORE POST (ADMIN ONLY) ---
  static async setPostHidden(postId: string, isHidden: boolean, adminUser: UserProfile, reason?: string): Promise<boolean> {
    if (!isChurchAdmin(adminUser)) {
      throw new Error("Only church administrators can hide or restore posts.");
    }

    const currentPosts = this.getRawPosts();
    const post = currentPosts.find(p => p.id === postId);
    if (!post) return false;

    post.isHidden = isHidden;
    post.updatedAt = new Date().toISOString();
    this.save(KEY_FEED_POSTS, currentPosts);
    this.invalidateCache();

    this.recordAuditLog({
      adminId: adminUser.id,
      adminName: adminUser.name,
      action: isHidden ? 'hide_post' : 'restore_post',
      targetId: postId,
      targetType: 'post',
      reason
    });

    if (supabase && post.postType !== 'announcement') {
      try {
        await supabase.from('church_community_posts').update({
          content: encodeFeedContent(post)
        }).eq('id', postId);
      } catch (e) {
        console.warn('setPostHidden cloud sync error:', e);
      }
    }

    return true;
  }

  // --- DISABLE / ENABLE COMMENTS (ADMIN ONLY) ---
  static async setPostCommentsEnabled(postId: string, enabled: boolean, adminUser: UserProfile): Promise<boolean> {
    if (!isChurchAdmin(adminUser)) {
      throw new Error("Only church administrators can modify comment settings on posts.");
    }

    const currentPosts = this.getRawPosts();
    const post = currentPosts.find(p => p.id === postId);
    if (!post) return false;

    post.commentsEnabled = enabled;
    post.updatedAt = new Date().toISOString();
    this.save(KEY_FEED_POSTS, currentPosts);
    this.invalidateCache();

    this.recordAuditLog({
      adminId: adminUser.id,
      adminName: adminUser.name,
      action: enabled ? 'enable_comments' : 'disable_comments',
      targetId: postId,
      targetType: 'post'
    });

    if (supabase && post.postType !== 'announcement') {
      try {
        await supabase.from('church_community_posts').update({
          content: encodeFeedContent(post)
        }).eq('id', postId);
      } catch (e) {
        console.warn('setCommentsEnabled cloud sync error:', e);
      }
    }

    return true;
  }

  // --- REACTION SYSTEM ---
  static reactToPost(postId: string, user: UserProfile, reactionType: FeedReactionType): boolean {
    const normalizedType = normalizeReactionType(reactionType);
    const allReactions = this.getRawReactions();
    const existingIndex = allReactions.findIndex(r => r.postId === postId && r.userId === user.id);

    let changed = false;
    let activeUserReaction: PostReaction | null = null;
    const isNewReaction = existingIndex === -1;

    if (existingIndex >= 0) {
      const existing = allReactions[existingIndex];
      const existingType = normalizeReactionType(existing.reactionType);
      if (existingType === normalizedType) {
        allReactions.splice(existingIndex, 1);
        changed = true;
      } else {
        allReactions[existingIndex].reactionType = normalizedType;
        allReactions[existingIndex].createdAt = new Date().toISOString();
        activeUserReaction = allReactions[existingIndex];
        changed = true;
      }
    } else {
      const newReaction: PostReaction = {
        id: `rx-${postId}-${user.id}`,
        postId,
        userId: user.id,
        userName: user.name,
        userAvatar: user.avatar || '/icons/church-logo.png',
        reactionType: normalizedType,
        createdAt: new Date().toISOString()
      };
      allReactions.push(newReaction);
      activeUserReaction = newReaction;
      changed = true;
    }

    // Deduplicate safeguard (1 reaction per user per post)
    const dedupedReactions: PostReaction[] = [];
    const seenKeys = new Set<string>();
    for (const r of allReactions) {
      const k = `${r.postId}:${r.userId}`;
      if (!seenKeys.has(k)) {
        seenKeys.add(k);
        dedupedReactions.push(r);
      }
    }

    if (changed) {
      this._recentRxMutations.set(`${postId}:${user.id}`, {
        reaction: activeUserReaction ? { ...activeUserReaction } : null,
        at: Date.now()
      });
      this.save(KEY_REACTIONS, dedupedReactions);
      this.invalidateCache();

      const posts = this.getRawPosts();
      const post = posts.find(p => p.id === postId);
      const postReactions = dedupedReactions.filter(r => r.postId === postId);

      // Sync to Supabase safely (merging with latest cloud reactions to avoid race overwrites)
      if (supabase) {
        if (post?.postType === 'announcement') {
          const rxRowId = `rx-${postId}-${user.id}`;
          if (activeUserReaction) {
            supabase.from('church_chat_messages').upsert({
              id: rxRowId,
              room_id: `post_reactions_${postId}`,
              sender_id: user.id,
              sender_name: user.name,
              sender_avatar: user.avatar?.startsWith('data:') ? '/icons/church-logo.png' : (user.avatar || '/icons/church-logo.png'),
              sender_role: user.roleTitle || 'Church Member',
              content: activeUserReaction.reactionType,
              created_at: activeUserReaction.createdAt,
              is_delivered: true
            }).then(() => {});
          } else {
            supabase.from('church_chat_messages').delete().eq('id', rxRowId).then(() => {});
          }
        } else {
          (async () => {
            try {
              const { data: latestRow } = await supabase!
                .from('church_community_posts')
                .select('liked_user_ids')
                .eq('id', postId)
                .single();

              const cloudArr: any[] = Array.isArray(latestRow?.liked_user_ids) ? latestRow.liked_user_ids : [];
              const mergedMap = new Map<string, any>();
              for (const item of cloudArr) {
                if (item?.userId && item.userId !== user.id) {
                  mergedMap.set(item.userId, item);
                }
              }
              if (activeUserReaction) {
                mergedMap.set(user.id, {
                  ...activeUserReaction,
                  userAvatar: activeUserReaction.userAvatar.startsWith('data:')
                    ? '/icons/church-logo.png'
                    : activeUserReaction.userAvatar
                });
              }
              const mergedArr = Array.from(mergedMap.values());
              await supabase!
                .from('church_community_posts')
                .update({
                  likes_count: mergedArr.length,
                  liked_user_ids: mergedArr
                })
                .eq('id', postId);
            } catch (err) {
              console.warn('reactToPost cloud sync warning:', err);
            }
          })();
        }
      }

      this.broadcastFeedEvent('feed_reaction', {
        postId,
        actorId: user.id,
        reaction: activeUserReaction,
        reactions: postReactions
      });

      if (isNewReaction && post && post.authorId && post.authorId !== user.id) {
        ChurchDataStore.addNotification({
          id: `rx-notif-${postId}-${user.id}`,
          userId: post.authorId,
          type: 'reaction',
          title: `${user.name} reacted to your post`,
          message: `${user.name} reacted (${normalizedType}) on: "${(post.content || '').slice(0, 45)}..."`,
          linkRoute: 'feed',
          createdAt: new Date().toISOString()
        });

        PushNotificationService.notifyFeedReaction(
          post.authorId,
          user.name,
          normalizedType,
          post.content || '',
          postId
        );
      }
    }

    return changed;
  }

  /**
   * Toggles prayer support for a prayer request or post.
   */
  static togglePrayForPost(postId: string, user: UserProfile): { prayed: boolean; prayerCount: number } {
    const posts = this.getRawPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error("Post not found.");

    let prayedUserIds = Array.isArray(post.prayedUserIds) ? [...post.prayedUserIds] : [];
    const hasPrayed = prayedUserIds.includes(user.id);
    let prayed = false;

    if (hasPrayed) {
      prayedUserIds = prayedUserIds.filter(id => id !== user.id);
      prayed = false;
    } else {
      prayedUserIds.push(user.id);
      prayed = true;
    }

    post.prayedUserIds = prayedUserIds;
    post.prayerCount = prayedUserIds.length;
    this.save(KEY_FEED_POSTS, posts);
    this.invalidateCache();

    if (supabase) {
      supabase.from('church_community_posts').update({
        likes_count: post.prayerCount
      }).eq('id', postId).then(() => {});
    }

    this.broadcastFeedEvent('feed_prayer_update', {
      postId,
      prayerCount: post.prayerCount,
      prayedUserIds: post.prayedUserIds,
      actorId: user.id,
      prayed
    });

    if (prayed && post.authorId && post.authorId !== user.id) {
      ChurchDataStore.addNotification({
        id: `pray-notif-${postId}-${user.id}`,
        userId: post.authorId,
        type: 'prayer',
        title: `${user.name} is praying for you`,
        message: `${user.name} lifted your prayer request up in prayer: "${(post.content || '').slice(0, 45)}..."`,
        linkRoute: 'feed',
        createdAt: new Date().toISOString()
      });

      PushNotificationService.notifyPrayerResponse(
        post.authorId,
        user.name,
        post.content || 'Prayer Request',
        postId
      );
    }

    return { prayed, prayerCount: post.prayerCount };
  }

  /**
   * Marks a prayer request as answered with optional praise report note.
   */
  static markPrayerAnswered(postId: string, user: UserProfile, praiseNote?: string): boolean {
    const posts = this.getRawPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) return false;

    if (post.authorId !== user.id && !isChurchAdmin(user)) {
      throw new Error("Only the author or pastor can mark this prayer request as answered.");
    }

    post.isAnswered = true;
    post.answeredAt = new Date().toISOString();
    if (praiseNote && praiseNote.trim()) {
      post.praiseNote = praiseNote.trim();
    }
    this.save(KEY_FEED_POSTS, posts);
    this.invalidateCache();

    if (supabase) {
      supabase.from('church_community_posts').update({
        content: encodeFeedContent(post)
      }).eq('id', postId).then(() => {});
    }

    this.broadcastFeedEvent('feed_prayer_answered', {
      postId,
      isAnswered: true,
      answeredAt: post.answeredAt,
      praiseNote: post.praiseNote
    });

    if (Array.isArray(post.prayedUserIds)) {
      post.prayedUserIds.forEach(prayingUserId => {
        if (prayingUserId !== user.id) {
          ChurchDataStore.addNotification({
            id: `answered-notif-${postId}-${prayingUserId}`,
            userId: prayingUserId,
            type: 'prayer',
            title: `✨ Answered Prayer! Praise God!`,
            message: `${post.authorName}'s prayer was answered: "${(post.praiseNote || post.content || '').slice(0, 50)}..."`,
            linkRoute: 'feed',
            createdAt: new Date().toISOString()
          });

          PushNotificationService.notifyPrayerAnswered(
            prayingUserId,
            post.authorName,
            post.praiseNote || post.content || 'Answered Prayer',
            postId
          );
        }
      });
    }

    return true;
  }

  // --- COMMENT SYSTEM ---
  static addComment(
    postId: string, 
    user: UserProfile, 
    content: string, 
    parentCommentId?: string | null
  ): PostComment {
    const activeRestriction = MemberModerationService.getActiveRestriction(
      user.id,
      'post',
      user.username
    );
    if (activeRestriction) {
      throw new Error(MemberModerationService.formatRestrictionMessage(activeRestriction, 'comment'));
    }

    const posts = this.getRawPosts();
    const post = posts.find(p => p.id === postId);
    if (!post) throw new Error("Post not found.");
    if (post.commentsEnabled === false) {
      throw new Error("Comments have been disabled for this post.");
    }

    const allComments = this.getRawComments();
    const newComment: PostComment = {
      id: `comm-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      postId,
      userId: user.id,
      userName: user.name,
      userAvatar: user.avatar || '/icons/church-logo.png',
      userRole: user.roleTitle || 'Church Member',
      parentCommentId: parentCommentId || null,
      content: content.trim(),
      reactions: {},
      createdAt: new Date().toISOString()
    };

    allComments.push(newComment);
    this.save(KEY_COMMENTS, allComments);

    post.commentsCount = allComments.filter(c => c.postId === postId).length;
    this.save(KEY_FEED_POSTS, posts);
    this.invalidateCache();

    if (supabase) {
      const fullContent = (parentCommentId ? `[PARENT:${parentCommentId}] ` : '') + newComment.content;
      const safeAvatar = user.avatar?.startsWith('data:') ? '/icons/church-logo.png' : (user.avatar || '/icons/church-logo.png');
      supabase.from('church_chat_messages').insert({
        id: newComment.id,
        room_id: 'post_comments_' + postId,
        sender_id: user.id,
        sender_name: user.name,
        sender_avatar: safeAvatar,
        sender_role: user.roleTitle || 'Church Member',
        content: fullContent,
        reactions: {},
        created_at: newComment.createdAt,
        is_delivered: true
      }).then(() => {});

      if (post.postType !== 'announcement') {
        supabase.from('church_community_posts').update({
          comments_count: post.commentsCount
        }).eq('id', postId).then(() => {});
      }
    }

    this.broadcastFeedEvent('new_feed_comment', {
      postId,
      comment: newComment
    });

    const parentComment = parentCommentId ? allComments.find(c => c.id === parentCommentId) : null;
    if (parentComment && parentComment.userId !== user.id) {
      ChurchDataStore.addNotification({
        id: `reply-notif-${newComment.id}`,
        userId: parentComment.userId,
        type: 'comment',
        title: `${user.name} replied to your comment`,
        message: `${user.name}: "${newComment.content.slice(0, 50)}..."`,
        linkRoute: 'feed',
        createdAt: newComment.createdAt
      });

      PushNotificationService.notifyFeedCommentReply(
        parentComment.userId,
        user.name,
        newComment.content,
        postId
      );
    }

    if (post.authorId && post.authorId !== user.id && post.authorId !== parentComment?.userId) {
      ChurchDataStore.addNotification({
        id: `comm-notif-${newComment.id}`,
        userId: post.authorId,
        type: 'comment',
        title: `${user.name} commented on your post`,
        message: `${user.name}: "${newComment.content.slice(0, 50)}..."`,
        linkRoute: 'feed',
        createdAt: newComment.createdAt
      });

      PushNotificationService.notifyFeedComment(
        post.authorId,
        user.name,
        newComment.content,
        postId
      );
    }

    const commentMentions = (newComment.content || '').match(/@([a-zA-Z0-9_.-]+)/g);
    if (commentMentions) {
      const allUsers = ChurchDataStore.getUsers();
      commentMentions.forEach(m => {
        const cleanUname = m.replace('@', '').toLowerCase();
        const mentionedUser = allUsers.find(u => u.username?.toLowerCase() === cleanUname);
        if (
          mentionedUser && 
          mentionedUser.id !== user.id && 
          mentionedUser.id !== post.authorId && 
          mentionedUser.id !== parentComment?.userId
        ) {
          PushNotificationService.notifyMention(
            mentionedUser.id,
            user.name,
            newComment.content,
            `/?tab=feed&postId=${postId}`,
            false
          );
        }
      });
    }

    return newComment;
  }

  static editComment(commentId: string, newContent: string, user: UserProfile): boolean {
    const allComments = this.getRawComments();
    const comment = allComments.find(c => c.id === commentId);
    if (!comment) return false;

    if (comment.userId !== user.id && !isChurchAdmin(user)) {
      throw new Error("You do not have permission to edit this comment.");
    }

    comment.content = newContent.trim();
    comment.updatedAt = new Date().toISOString();
    this.save(KEY_COMMENTS, allComments);
    this.invalidateCache();

    if (supabase) {
      const fullContent = (comment.parentCommentId ? `[PARENT:${comment.parentCommentId}] ` : '') + comment.content;
      supabase.from('church_chat_messages').update({
        content: fullContent
      }).eq('id', commentId).then(() => {});
    }

    this.broadcastFeedEvent('feed_comment_edit', {
      postId: comment.postId,
      commentId,
      content: comment.content,
      updatedAt: comment.updatedAt
    });

    return true;
  }

  static deleteComment(commentId: string, user: UserProfile): boolean {
    const allComments = this.getRawComments();
    const comment = allComments.find(c => c.id === commentId);
    if (!comment) return false;

    if (comment.userId !== user.id && !isChurchAdmin(user)) {
      throw new Error("You do not have permission to delete this comment.");
    }

    const postId = comment.postId;
    const childIds = allComments.filter(c => c.parentCommentId === commentId).map(c => c.id);
    const filtered = allComments.filter(c => c.id !== commentId && c.parentCommentId !== commentId);
    this.save(KEY_COMMENTS, filtered);

    const posts = this.getRawPosts();
    const post = posts.find(p => p.id === postId);
    if (post) {
      post.commentsCount = filtered.filter(c => c.postId === postId).length;
      this.save(KEY_FEED_POSTS, posts);
    }
    this.invalidateCache();

    if (supabase) {
      supabase.from('church_chat_messages').delete().in('id', [commentId, ...childIds]).then(() => {});
      if (post && post.postType !== 'announcement') {
        supabase.from('church_community_posts').update({
          comments_count: post.commentsCount || 0
        }).eq('id', postId).then(() => {});
      }
    }

    this.broadcastFeedEvent('feed_comment_delete', {
      postId,
      commentId
    });

    return true;
  }

  static toggleCommentReaction(
    commentId: string, 
    user: UserProfile, 
    reactionType: FeedReactionType = 'like'
  ): boolean {
    const normalized = normalizeReactionType(reactionType);
    const allComments = this.getRawComments();
    const comment = allComments.find(c => c.id === commentId);
    if (!comment) return false;

    if (!comment.reactions) {
      comment.reactions = {};
    }

    const currentReaction = comment.reactions[user.id]
      ? normalizeReactionType(comment.reactions[user.id])
      : null;

    if (currentReaction === normalized) {
      delete comment.reactions[user.id];
    } else {
      comment.reactions[user.id] = normalized;
    }

    const counts = createEmptyReactionCounts();
    for (const r of Object.values(comment.reactions)) {
      const norm = normalizeReactionType(r);
      counts[norm] = (counts[norm] || 0) + 1;
    }
    comment.reactionCounts = counts;
    comment.userReaction = comment.reactions[user.id] || null;

    this.save(KEY_COMMENTS, allComments);
    this.invalidateCache();

    if (supabase) {
      supabase.from('church_chat_messages').update({
        reactions: comment.reactions
      }).eq('id', commentId).then(() => {});
    }

    this.broadcastFeedEvent('feed_comment_reaction', {
      postId: comment.postId,
      commentId,
      reactions: comment.reactions
    });

    return true;
  }

  // --- SHARING POSTS TO FELLOWSHIP CONVERSATIONS & FEED ---
  static buildSharedPostSummary(post: FeedPost): SharedPostSummary {
    return {
      postId: post.id,
      authorId: post.authorId,
      authorName: post.authorName,
      authorAvatar: post.authorAvatar?.startsWith('data:') ? '/icons/church-logo.png' : post.authorAvatar,
      content: post.announcementTitle ? `${post.announcementTitle}\n${post.content}` : post.content,
      imageUrl: post.imageUrls?.[0]?.startsWith('data:') && post.imageUrls[0].length > 30000
        ? undefined
        : post.imageUrls?.[0],
      videoUrl: post.videoUrl?.startsWith('data:') ? undefined : post.videoUrl,
      createdAt: post.createdAt,
      postType: post.postType,
      category: post.category
    };
  }

  static async sharePostToFellowshipConversation(params: {
    post: FeedPost;
    sender: UserProfile;
    roomId?: string;
    roomTitle?: string;
    recipientUser?: UserProfile;
    optionalMessage?: string;
  }): Promise<{ roomId: string }> {
    const { post, sender, recipientUser, optionalMessage } = params;

    // Enforce post privacy
    if (post.audience === 'private' || post.prayerAudience === 'private') {
      throw new Error('Private posts cannot be shared outside their private audience.');
    }

    let targetRoomId = params.roomId || 'fellowship';
    if (recipientUser) {
      const sortedIds = [sender.id, recipientUser.id].sort();
      targetRoomId = `dm_${sortedIds.join('_')}`;
      await ChurchDataStore.createChatRoomInCloud({
        id: targetRoomId,
        title: `${sender.name} & ${recipientUser.name}`,
        type: 'direct',
        symbol: JSON.stringify({ members: sortedIds }),
        avatar: recipientUser.avatar || '/icons/church-logo.png',
        createdBy: sender.id
      });
    }

    const summary = this.buildSharedPostSummary(post);
    const encodedSummary = encodeURIComponent(JSON.stringify(summary));
    const note = (optionalMessage || '').trim();
    const messageContent = `[SHARED_POST:${encodedSummary}]${note ? ` ${note}` : ''}`;

    const newMsgId = `msg-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const timeString = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

    // Save to DB + local chat store
    await ChurchDataStore.sendChatMessageToCloud({
      id: newMsgId,
      roomId: targetRoomId,
      senderId: sender.id,
      senderName: sender.name,
      senderAvatar: sender.avatar || '/icons/church-logo.png',
      senderRole: sender.roleTitle || 'Church Member',
      content: messageContent,
      reactions: []
    });

    // Broadcast to live Fellowship chat channel
    if (supabase) {
      try {
        const chatHub = supabase.channel('bjc-community-chat-hub', {
          config: { broadcast: { self: false } }
        });
        chatHub.subscribe((status: string) => {
          if (status === 'SUBSCRIBED') {
            chatHub.send({
              type: 'broadcast',
              event: 'new_chat_message',
              payload: {
                roomId: targetRoomId,
                targetUserId: recipientUser?.id,
                message: {
                  id: newMsgId,
                  senderId: sender.id,
                  senderName: sender.name,
                  senderAvatar: sender.avatar || '/icons/church-logo.png',
                  senderRole: sender.roleTitle || 'Church Member',
                  isMe: false,
                  content: messageContent,
                  timestamp: timeString,
                  isDelivered: true,
                  reactions: []
                }
              }
            });
            setTimeout(() => {
              try { supabase?.removeChannel(chatHub); } catch {}
            }, 800);
          }
        });
      } catch {}
    }

    // Notifications
    const previewSnippet = `Shared a post from ${post.authorName}${note ? `: ${note}` : ''}`;
    if (recipientUser) {
      PushNotificationService.notifyDirectMessage(
        recipientUser.id,
        sender.name,
        previewSnippet,
        targetRoomId
      );
    } else {
      const users = ChurchDataStore.getUsers().filter(u => u.id !== sender.id).slice(0, 30).map(u => u.id);
      PushNotificationService.notifyGroupMessage(
        users,
        sender.name,
        params.roomTitle || 'Sanctuary Fellowship',
        previewSnippet,
        targetRoomId
      );
    }

    return { roomId: targetRoomId };
  }

  // --- REPORTING SYSTEM ---
  static reportPost(
    postId: string, 
    reporter: UserProfile, 
    reason: PostReport['reason'], 
    reasonText?: string, 
    commentId?: string | null
  ): PostReport {
    const reports = this.getReports();
    const newReport: PostReport = {
      id: `rep-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      postId,
      commentId: commentId || null,
      reportedBy: reporter.id,
      reporterName: reporter.name,
      reason,
      reasonText: reasonText?.trim(),
      status: 'pending',
      createdAt: new Date().toISOString()
    };

    reports.unshift(newReport);
    this.save(KEY_REPORTS, reports);

    if (supabase) {
      supabase.from('church_post_reports').insert({
        id: newReport.id,
        post_id: newReport.postId,
        comment_id: newReport.commentId,
        reported_by: newReport.reportedBy,
        reporter_name: newReport.reporterName,
        reason: newReport.reason,
        reason_text: newReport.reasonText,
        status: newReport.status,
        created_at: newReport.createdAt
      }).then(() => {});
    }

    return newReport;
  }

  static updateReportStatus(reportId: string, status: 'reviewed' | 'dismissed', adminUser: UserProfile): boolean {
    if (!isChurchAdmin(adminUser)) return false;
    const reports = this.getReports();
    const target = reports.find(r => r.id === reportId);
    if (!target) return false;

    target.status = status;
    this.save(KEY_REPORTS, reports);

    if (supabase) {
      supabase.from('church_post_reports').update({ status }).eq('id', reportId).then(() => {});
    }

    return true;
  }

  // --- AUDIT LOGGING ---
  private static recordAuditLog(log: Omit<ModerationAuditLog, 'id' | 'createdAt'>): void {
    const logs = this.getAuditLogs();
    const newLog: ModerationAuditLog = {
      id: `log-${Date.now()}-${Math.random().toString(36).substr(2, 6)}`,
      ...log,
      createdAt: new Date().toISOString()
    };
    logs.unshift(newLog);
    this.save(KEY_MODERATION_LOGS, logs);

    if (supabase) {
      supabase.from('church_moderation_audit_logs').insert({
        id: newLog.id,
        admin_id: newLog.adminId,
        admin_name: newLog.adminName,
        action: newLog.action,
        target_id: newLog.targetId,
        target_type: newLog.targetType,
        reason: newLog.reason,
        created_at: newLog.createdAt
      }).then(() => {});
    }
  }
}
