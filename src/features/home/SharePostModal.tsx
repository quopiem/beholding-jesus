import React, { useState, useEffect, useMemo } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Users, MessageCircle, Link2, MoreHorizontal, Send, Check,
  ChevronLeft, Search, Lock, Share2, ExternalLink, Sparkles, Video
} from 'lucide-react';
import { FeedPost, UserProfile, ChatRoom } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { ChurchFeedStore } from '../../services/churchFeedStore';
import { PresenceService } from '../../services/presenceService';

export type ShareModalMode = 'menu' | 'fellowship' | 'conversation';

interface SharePostModalProps {
  post: FeedPost | null;
  currentUser: UserProfile;
  initialMode?: ShareModalMode;
  onClose: () => void;
  onNavigate?: (tab: string) => void;
}

interface SelectableTarget {
  kind: 'room' | 'user';
  id: string;
  title: string;
  subtitle: string;
  avatar: string;
  isOnline?: boolean;
  roomObj?: ChatRoom;
  userObj?: UserProfile;
}

export const SharePostModal: React.FC<SharePostModalProps> = ({
  post,
  currentUser,
  initialMode = 'menu',
  onClose,
  onNavigate
}) => {
  const [mode, setMode] = useState<ShareModalMode>(initialMode);
  const [optionalMessage, setOptionalMessage] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedTarget, setSelectedTarget] = useState<SelectableTarget | null>(null);
  const [rooms, setRooms] = useState<any[]>([]);
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [isLoadingTargets, setIsLoadingTargets] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);
  const [sentResult, setSentResult] = useState<{ roomId: string; title: string } | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  useEffect(() => {
    setMode(initialMode);
    setOptionalMessage('');
    setSearchQuery('');
    setSelectedTarget(null);
    setCopiedLink(false);
    setSentResult(null);
    setErrorMsg(null);
  }, [post?.id, initialMode]);

  useEffect(() => {
    if (!post) return;
    let mounted = true;
    setIsLoadingTargets(true);

    Promise.all([
      ChurchDataStore.fetchChatRoomsFromCloud(true).catch(() => ChurchDataStore.getChatRooms()),
      ChurchDataStore.fetchUsersFromCloud(true).catch(() => ChurchDataStore.getUsers())
    ])
      .then(([cloudRooms, cloudUsers]) => {
        if (!mounted) return;
        setRooms(Array.isArray(cloudRooms) ? cloudRooms : []);
        setUsers(Array.isArray(cloudUsers) ? cloudUsers : []);
      })
      .finally(() => {
        if (mounted) setIsLoadingTargets(false);
      });

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      mounted = false;
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [post, onClose]);

  const selectableTargets: SelectableTarget[] = useMemo(() => {
    const list: SelectableTarget[] = [];
    const seenRoomIds = new Set<string>();

    // Always include Church-Wide Fellowship group room
    list.push({
      kind: 'room',
      id: 'fellowship',
      title: 'Sanctuary Fellowship',
      subtitle: 'Church-Wide Fellowship Group',
      avatar: '/icons/church-logo.png',
      isOnline: true
    });
    seenRoomIds.add('fellowship');

    // Add real group & existing DM rooms from DB
    rooms.forEach((r) => {
      const rid = r.id;
      if (!rid || seenRoomIds.has(rid)) return;
      // Skip internal comment/reaction rooms
      if (rid.startsWith('post_comments_') || rid.startsWith('post_reactions_') || rid.startsWith('saved_posts_')) return;

      const isDm = r.type === 'direct' || rid.startsWith('dm_');
      if (isDm) {
        // Check if currentUser belongs to this DM
        const members = rid.replace('dm_', '').split('_');
        if (!members.includes(currentUser.id)) return;
        const otherId = members.find((id: string) => id !== currentUser.id);
        const otherUser = users.find((u) => u.id === otherId);
        if (!otherUser) return;
        seenRoomIds.add(rid);
        list.push({
          kind: 'user',
          id: otherUser.id,
          title: otherUser.name,
          subtitle: otherUser.roleTitle || 'Fellowship Member',
          avatar: otherUser.avatar || '/icons/church-logo.png',
          isOnline: PresenceService.isUserOnline(otherUser.id),
          userObj: otherUser
        });
      } else {
        seenRoomIds.add(rid);
        list.push({
          kind: 'room',
          id: rid,
          title: r.title || r.name || 'Fellowship Group',
          subtitle: 'Fellowship Conversation',
          avatar: r.avatar || '/icons/church-logo.png',
          roomObj: r
        });
      }
    });

    // Add all other real registered Fellowship members
    const existingMemberIds = new Set(list.filter(t => t.kind === 'user').map(t => t.id));
    users.forEach((u) => {
      if (!u.id || u.id === currentUser.id || u.id === 'guest-visitor') return;
      if (existingMemberIds.has(u.id)) return;
      existingMemberIds.add(u.id);
      list.push({
        kind: 'user',
        id: u.id,
        title: u.name,
        subtitle: u.roleTitle || 'Church Member',
        avatar: u.avatar || '/icons/church-logo.png',
        isOnline: PresenceService.isUserOnline(u.id),
        userObj: u
      });
    });

    const q = searchQuery.trim().toLowerCase();
    if (!q) return list;
    return list.filter(
      (item) =>
        item.title.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q)
    );
  }, [rooms, users, currentUser.id, searchQuery]);

  if (!post || typeof document === 'undefined') return null;

  const isPrivatePost = post.audience === 'private' || post.prayerAudience === 'private';

  const getPostLink = () => {
    if (typeof window === 'undefined') return `/?tab=feed&postId=${post.id}`;
    return `${window.location.origin}/?tab=feed&postId=${post.id}`;
  };

  const handleCopyLink = async () => {
    const link = getPostLink();
    try {
      await navigator.clipboard.writeText(link);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    } catch {
      const textarea = document.createElement('textarea');
      textarea.value = link;
      document.body.appendChild(textarea);
      textarea.select();
      document.execCommand('copy');
      document.body.removeChild(textarea);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2500);
    }
  };

  const handleNativeShare = async () => {
    if (isPrivatePost) {
      setErrorMsg('Private posts cannot be shared.');
      return;
    }
    const shareUrl = getPostLink();
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: `Beholding Jesus Church — Post by ${post.authorName}`,
          text: (post.content || '').slice(0, 140),
          url: shareUrl
        });
        onClose();
        return;
      } catch (err: any) {
        if (err?.name === 'AbortError') return;
      }
    }
    // Fallback to conversation selector
    setMode('conversation');
  };

  const handleConfirmShareToFellowship = async () => {
    if (isSending || isPrivatePost) return;
    setIsSending(true);
    setErrorMsg(null);
    try {
      const res = await ChurchFeedStore.sharePostToFellowshipConversation({
        post,
        sender: currentUser,
        roomId: 'fellowship',
        roomTitle: 'Sanctuary Fellowship',
        optionalMessage
      });
      setSentResult({ roomId: res.roomId, title: 'Sanctuary Fellowship' });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to share post to Fellowship.');
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmShareToConversation = async () => {
    if (isSending || !selectedTarget || isPrivatePost) return;
    setIsSending(true);
    setErrorMsg(null);
    try {
      const res = await ChurchFeedStore.sharePostToFellowshipConversation({
        post,
        sender: currentUser,
        roomId: selectedTarget.kind === 'room' ? selectedTarget.id : undefined,
        roomTitle: selectedTarget.title,
        recipientUser: selectedTarget.userObj,
        optionalMessage
      });
      setSentResult({ roomId: res.roomId, title: selectedTarget.title });
    } catch (err: any) {
      setErrorMsg(err?.message || 'Failed to send post to conversation.');
    } finally {
      setIsSending(false);
    }
  };

  const handleOpenSentConversation = () => {
    if (!sentResult) return;
    try {
      localStorage.setItem('bjc_last_active_room_id', sentResult.roomId);
      window.dispatchEvent(new CustomEvent('bjc_open_chat_room', { detail: { roomId: sentResult.roomId } }));
    } catch {}
    onClose();
    if (onNavigate) onNavigate('fellowship');
  };

  const renderPostPreviewCard = () => (
    <div className="rounded-2xl bg-stone-50 dark:bg-[#101217] border border-stone-200 dark:border-white/10 p-3 space-y-2">
      <div className="flex items-center gap-2">
        <img
          src={post.authorAvatar || '/icons/church-logo.png'}
          alt={post.authorName}
          className="w-7 h-7 rounded-full object-cover border border-[#C5A46D]/40 shrink-0"
        />
        <div className="min-w-0">
          <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{post.authorName}</div>
          <div className="text-[10px] text-slate-500 dark:text-stone-400">Original Post</div>
        </div>
      </div>

      {post.announcementTitle && (
        <div className="text-xs font-bold text-[#99793D] dark:text-[#F4C978] line-clamp-1">{post.announcementTitle}</div>
      )}

      {post.content && (
        <p className="text-xs text-slate-700 dark:text-stone-300 line-clamp-3 leading-relaxed">
          {post.content}
        </p>
      )}

      {post.imageUrls?.[0] && (
        <div className="rounded-xl overflow-hidden max-h-36 bg-black/5 dark:bg-black/50 border border-stone-200 dark:border-white/5">
          <img src={post.imageUrls[0]} alt="Post preview" className="w-full h-32 object-cover" />
        </div>
      )}

      {!post.imageUrls?.[0] && post.videoUrl && (
        <div className="rounded-xl p-2.5 bg-stone-100 dark:bg-black/50 border border-stone-200 dark:border-white/10 flex items-center gap-2 text-xs text-slate-700 dark:text-stone-300">
          <Video className="w-4 h-4 text-[#2563EB] dark:text-[#3B82F6] shrink-0" />
          <span>Video attachment included</span>
        </div>
      )}
    </div>
  );

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="Share Post"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="w-full sm:max-w-md bg-white dark:bg-[#181A22] text-slate-900 dark:text-stone-100 border-t sm:border border-stone-200 dark:border-white/12 rounded-t-3xl sm:rounded-3xl shadow-2xl dark:shadow-[0_24px_64px_rgba(0,0,0,0.85)] overflow-hidden flex flex-col max-h-[90dvh] animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* Header */}
        <div className="shrink-0 px-4 py-3.5 border-b border-stone-200 dark:border-white/10 flex items-center justify-between">
          <div className="flex items-center gap-2">
            {mode !== 'menu' && !sentResult && initialMode === 'menu' && (
              <button
                type="button"
                onClick={() => {
                  setMode('menu');
                  setErrorMsg(null);
                }}
                className="w-8 h-8 rounded-full hover:bg-stone-100 dark:hover:bg-white/10 text-slate-600 dark:text-stone-300 flex items-center justify-center transition cursor-pointer"
                aria-label="Back"
              >
                <ChevronLeft className="w-5 h-5" />
              </button>
            )}
            <Share2 className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F]" />
            <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white">
              {sentResult
                ? 'Shared Successfully'
                : mode === 'fellowship'
                ? 'Share to Fellowship'
                : mode === 'conversation'
                ? 'Share to Conversation'
                : 'Share Post'}
            </h3>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="w-8 h-8 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-white/8 dark:hover:bg-white/15 text-slate-500 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
            aria-label="Close share dialog"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto overscroll-contain p-4 pb-[max(env(safe-area-inset-bottom),16px)] space-y-3">
          {sentResult ? (
            <div className="py-6 text-center space-y-4">
              <div className="w-12 h-12 rounded-full bg-emerald-500/15 border border-emerald-500/30 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                <Check className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <div className="font-bold text-base text-slate-900 dark:text-white">Post shared to {sentResult.title}!</div>
                <p className="text-xs text-slate-500 dark:text-stone-400">
                  Members in that conversation can view and open the original post directly.
                </p>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-2">
                {onNavigate && (
                  <button
                    type="button"
                    onClick={handleOpenSentConversation}
                    className="px-4 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shadow-md"
                  >
                    <ExternalLink className="w-3.5 h-3.5" />
                    <span>Open in Fellowship</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-white/10 dark:hover:bg-white/15 text-slate-700 dark:text-stone-200 text-xs font-semibold transition cursor-pointer"
                >
                  Done
                </button>
              </div>
            </div>
          ) : isPrivatePost && mode !== 'menu' ? (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-200 text-xs flex items-start gap-3">
              <Lock className="w-5 h-5 text-amber-500 dark:text-amber-400 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div className="font-bold text-sm">Private Post Protection</div>
                <p className="text-slate-600 dark:text-stone-300 leading-relaxed">
                  This post is marked confidential / private and cannot be shared to Fellowship groups or conversations.
                </p>
              </div>
            </div>
          ) : mode === 'menu' ? (
            <div className="space-y-2">
              {isPrivatePost && (
                <div className="p-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/25 text-amber-800 dark:text-amber-200 text-xs flex items-center gap-2 mb-2">
                  <Lock className="w-4 h-4 text-amber-500 dark:text-amber-400 shrink-0" />
                  <span>Private posts cannot be shared to Fellowship.</span>
                </div>
              )}

              {/* Option 1: Share to Fellowship */}
              <button
                type="button"
                disabled={isPrivatePost}
                onClick={() => setMode('fellowship')}
                className="w-full p-3 rounded-2xl hover:bg-stone-100 dark:hover:bg-white/8 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-3.5 text-left transition cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-[#2563EB]/15 dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#3B82F6] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <Users className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">Share to Fellowship</div>
                  <div className="text-xs text-slate-500 dark:text-stone-400">Share with your church community</div>
                </div>
              </button>

              {/* Option 2: Share to a Fellowship conversation */}
              <button
                type="button"
                disabled={isPrivatePost}
                onClick={() => setMode('conversation')}
                className="w-full p-3 rounded-2xl hover:bg-stone-100 dark:hover:bg-white/8 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-3.5 text-left transition cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-[#DDA74F]/20 text-[#99793D] dark:text-[#DDA74F] flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <MessageCircle className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">Share to a Fellowship conversation</div>
                  <div className="text-xs text-slate-500 dark:text-stone-400">Send directly to a member or group</div>
                </div>
              </button>

              {/* Option 3: Copy post link */}
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full p-3 rounded-2xl hover:bg-stone-100 dark:hover:bg-white/8 flex items-center gap-3.5 text-left transition cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-white/10 text-slate-700 dark:text-stone-200 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  {copiedLink ? <Check className="w-5 h-5 text-emerald-500 dark:text-emerald-400" /> : <Link2 className="w-5 h-5" />}
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">
                    {copiedLink ? 'Post Link Copied!' : 'Copy post link'}
                  </div>
                  <div className="text-xs text-slate-500 dark:text-stone-400">Copy direct link to open this post</div>
                </div>
              </button>

              {/* Option 4: More Options (Existing messaging / Native Share) */}
              <button
                type="button"
                disabled={isPrivatePost}
                onClick={handleNativeShare}
                className="w-full p-3 rounded-2xl hover:bg-stone-100 dark:hover:bg-white/8 disabled:opacity-45 disabled:cursor-not-allowed flex items-center gap-3.5 text-left transition cursor-pointer group"
              >
                <div className="w-10 h-10 rounded-full bg-stone-100 dark:bg-white/10 text-slate-700 dark:text-stone-200 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
                  <MoreHorizontal className="w-5 h-5" />
                </div>
                <div className="min-w-0 flex-1">
                  <div className="font-bold text-sm text-slate-900 dark:text-white">Share via device or Messenger</div>
                  <div className="text-xs text-slate-500 dark:text-stone-400">Use system share sheet or existing messaging</div>
                </div>
              </button>
            </div>
          ) : mode === 'fellowship' ? (
            <div className="space-y-3.5">
              <div className="flex items-center gap-2.5 p-2.5 rounded-2xl bg-blue-50 dark:bg-[#2563EB]/10 border border-blue-200 dark:border-[#3B82F6]/25">
                <div className="w-9 h-9 rounded-full bg-[#2563EB]/15 dark:bg-[#2563EB]/20 text-[#2563EB] dark:text-[#3B82F6] flex items-center justify-center shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div className="text-xs">
                  <div className="font-bold text-slate-900 dark:text-white">Sanctuary Fellowship</div>
                  <div className="text-slate-500 dark:text-stone-400">Sending to Church-Wide Fellowship</div>
                </div>
              </div>

              <textarea
                rows={2}
                value={optionalMessage}
                onChange={(e) => setOptionalMessage(e.target.value)}
                placeholder="Write a note to accompany this shared post (optional)..."
                className="w-full p-3 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none"
              />

              {renderPostPreviewCard()}

              {errorMsg && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-2.5 rounded-xl">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={isSending}
                  onClick={handleConfirmShareToFellowship}
                  className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-50 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer shadow-lg active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSending ? 'Sharing...' : 'Share to Fellowship'}</span>
                </button>
              </div>
            </div>
          ) : (
            /* mode === 'conversation' */
            <div className="space-y-3">
              {/* Search Fellowship members & conversations */}
              <div className="relative flex items-center bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 focus-within:border-[#3B82F6] rounded-2xl px-3 py-2">
                <Search className="w-4 h-4 text-slate-400 dark:text-stone-400 mr-2 shrink-0" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search Fellowship members or conversations..."
                  className="w-full bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none"
                />
              </div>

              {/* Recipient List */}
              <div className="max-h-48 overflow-y-auto space-y-1.5 pr-1">
                {isLoadingTargets && selectableTargets.length === 0 ? (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-stone-400">Loading Fellowship members...</div>
                ) : selectableTargets.length > 0 ? (
                  selectableTargets.map((target) => {
                    const isSelected = selectedTarget?.id === target.id && selectedTarget?.kind === target.kind;
                    return (
                      <button
                        key={`${target.kind}-${target.id}`}
                        type="button"
                        onClick={() => setSelectedTarget(isSelected ? null : target)}
                        className={`w-full p-2.5 rounded-2xl flex items-center justify-between gap-3 text-left transition cursor-pointer border ${
                          isSelected
                            ? 'bg-blue-50 dark:bg-[#2563EB]/20 border-[#3B82F6] shadow-xs'
                            : 'bg-stone-50 dark:bg-[#12141A] border-stone-200/80 dark:border-white/5 hover:bg-stone-100 dark:hover:bg-white/8'
                        }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="relative shrink-0">
                            <img
                              src={target.avatar}
                              alt={target.title}
                              className="w-9 h-9 rounded-full object-cover border border-stone-200 dark:border-white/10"
                            />
                            {target.isOnline && (
                              <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#181A22]" />
                            )}
                          </div>
                          <div className="min-w-0">
                            <div className="text-xs sm:text-sm font-bold text-slate-900 dark:text-white truncate">{target.title}</div>
                            <div className="text-[11px] text-slate-500 dark:text-stone-400 truncate">{target.subtitle}</div>
                          </div>
                        </div>

                        <div
                          className={`w-5 h-5 rounded-full flex items-center justify-center border shrink-0 transition ${
                            isSelected
                              ? 'bg-[#2563EB] border-[#2563EB] text-white'
                              : 'border-stone-300 dark:border-white/25 bg-transparent'
                          }`}
                        >
                          {isSelected && <Check className="w-3 h-3" />}
                        </div>
                      </button>
                    );
                  })
                ) : (
                  <div className="py-6 text-center text-xs text-slate-500 dark:text-stone-400">
                    No matching Fellowship conversations or members found.
                  </div>
                )}
              </div>

              {/* Optional message + Post Preview */}
              <input
                type="text"
                value={optionalMessage}
                onChange={(e) => setOptionalMessage(e.target.value)}
                placeholder="Add an optional message..."
                className="w-full px-3.5 py-2.5 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
              />

              {renderPostPreviewCard()}

              {errorMsg && (
                <div className="text-xs text-rose-600 dark:text-rose-400 bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/20 p-2.5 rounded-xl">
                  {errorMsg}
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2.5 rounded-xl text-xs font-semibold text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={!selectedTarget || isSending}
                  onClick={handleConfirmShareToConversation}
                  className="px-5 py-2.5 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white text-xs font-bold flex items-center gap-2 transition cursor-pointer shadow-lg active:scale-95"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{isSending ? 'Sending...' : 'Share'}</span>
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
