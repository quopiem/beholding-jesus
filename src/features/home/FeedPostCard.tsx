import React, { useState, useRef, useEffect } from 'react';
import { 
  MoreHorizontal, MessageCircle, Share2, Send, Bookmark, Pin, PinOff, 
  Trash2, Edit3, EyeOff, Eye, MessageSquareOff, MessageSquarePlus,
  Flag, X, Bell, Calendar, MapPin, Maximize2, Sparkles, ShieldCheck, 
  Download, Globe, Users, Lock, ExternalLink
} from 'lucide-react';
import { 
  FeedPost, UserProfile, FeedReactionType, FEED_REACTIONS, FEED_REACTION_ORDER
} from '../../types';
import { isChurchAdmin, ChurchFeedStore } from '../../services/churchFeedStore';
import { MediaViewer } from '../../components/MediaViewer';
import { ReactionPickerButton } from './ReactionPicker';

interface FeedPostCardProps {
  post: FeedPost;
  currentUser: UserProfile;
  onReact: (postId: string, reactionType: FeedReactionType) => void;
  onOpenCommentsModal: (post: FeedPost) => void;
  onOpenShareModal: (post: FeedPost, mode: 'menu' | 'fellowship' | 'conversation') => void;
  onToggleSave: (postId: string) => void;
  onOpenImageLightbox: (imageUrl: string) => void;
  onOpenWhoReacted: (post: FeedPost) => void;
  onOpenReportModal: (postId: string, commentId?: string | null, authorName?: string) => void;
  onEditPost: (post: FeedPost) => void;
  onDeletePost: (post: FeedPost) => void;
  onTogglePin: (post: FeedPost) => void;
  onToggleHide: (post: FeedPost) => void;
  onToggleCommentsEnabled: (post: FeedPost) => void;
  onCommentAdded: () => void;
  onOpenOriginalPost?: (postId: string) => void;
}

export const FeedPostCard: React.FC<FeedPostCardProps> = ({
  post,
  currentUser,
  onReact,
  onOpenCommentsModal,
  onOpenShareModal,
  onToggleSave,
  onOpenImageLightbox,
  onOpenWhoReacted,
  onOpenReportModal,
  onEditPost,
  onDeletePost,
  onTogglePin,
  onToggleHide,
  onToggleCommentsEnabled,
  onCommentAdded,
  onOpenOriginalPost
}) => {
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isAnswerModalOpen, setIsAnswerModalOpen] = useState(false);
  const [praiseReportNote, setPraiseReportNote] = useState('');
  const [isSubmittingAnswer, setIsSubmittingAnswer] = useState(false);

  const menuRef = useRef<HTMLDivElement>(null);
  const isAdmin = isChurchAdmin(currentUser);
  const isAuthor = currentUser.id === post.authorId;

  // Close 3-dots options menu when clicking outside
  useEffect(() => {
    if (!isMenuOpen) return;
    const handleOutside = (e: MouseEvent | TouchEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) {
        setIsMenuOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('touchstart', handleOutside, { passive: true });
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('touchstart', handleOutside);
    };
  }, [isMenuOpen]);

  const formatRelativeTime = (isoString: string): string => {
    try {
      const date = new Date(isoString);
      const now = new Date();
      const diffSec = Math.floor((now.getTime() - date.getTime()) / 1000);
      if (diffSec < 60) return 'Just now';
      const diffMin = Math.floor(diffSec / 60);
      if (diffMin < 60) return `${diffMin}m`;
      const diffHr = Math.floor(diffMin / 60);
      if (diffHr < 24) return `${diffHr}h`;
      const diffDays = Math.floor(diffHr / 24);
      if (diffDays === 1) return 'Yesterday';
      if (diffDays < 7) return `${diffDays}d`;
      return date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    } catch {
      return 'Recently';
    }
  };

  // Highlight hashtags smoothly in modern blue
  const renderFormattedText = (text: string) => {
    if (!text) return null;
    const parts = text.split(/(#[a-zA-Z0-9_]+)/g);
    return parts.map((part, i) => {
      if (part.startsWith('#') && part.length > 1) {
        return (
          <span key={i} className="text-[#2563EB] dark:text-[#60A5FA] font-medium">
            {part}
          </span>
        );
      }
      return <React.Fragment key={i}>{part}</React.Fragment>;
    });
  };

  const handleDownloadImage = (url: string) => {
    const a = document.createElement('a');
    a.href = url;
    a.download = `bjc-church-photo-${Date.now()}.jpg`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  const handleTogglePray = () => {
    try {
      ChurchFeedStore.togglePrayForPost(post.id, currentUser);
      onCommentAdded();
    } catch (err: any) {
      alert(err.message || 'Could not update prayer support.');
    }
  };

  const handleMarkAnswered = () => {
    setIsSubmittingAnswer(true);
    try {
      ChurchFeedStore.markPrayerAnswered(post.id, currentUser, praiseReportNote);
      setIsAnswerModalOpen(false);
      setPraiseReportNote('');
      onCommentAdded();
    } catch (err: any) {
      alert(err.message || 'Could not mark prayer as answered.');
    } finally {
      setIsSubmittingAnswer(false);
    }
  };

  const [videoOpen,setVideoOpen]=React.useState(false);
  const photoTimer=React.useRef<number|undefined>(undefined);
  const lastPhoto=React.useRef('');
  React.useEffect(()=>()=>window.clearTimeout(photoTimer.current),[]);
  const photoClick=(url:string)=>{
    if(photoTimer.current && lastPhoto.current===url){
      window.clearTimeout(photoTimer.current);
      photoTimer.current=undefined;
      if(post.userReaction!=='love')onReact(post.id,'love');
      return;
    }
    window.clearTimeout(photoTimer.current);
    lastPhoto.current=url;
    photoTimer.current=window.setTimeout(()=>{photoTimer.current=undefined;onOpenImageLightbox(url);},275);
  };
  const totalReactions = Object.values(post.reactionCounts).reduce((a, b) => a + b, 0);
  const activeReactionBadges = FEED_REACTION_ORDER
    .filter(t => (post.reactionCounts[t] || 0) > 0)
    .sort((a, b) => (post.reactionCounts[b] || 0) - (post.reactionCounts[a] || 0))
    .slice(0, 3);

  const buildReactionSummaryText = (): string => {
    if (totalReactions === 0) return 'Be the first to react';
    const userReacted = Boolean(post.userReaction);
    const otherReactions = post.reactions.filter(r => r.userId !== currentUser.id);
    if (userReacted) {
      if (totalReactions === 1) return currentUser.name;
      if (otherReactions.length > 0) {
        const remaining = totalReactions - 2;
        if (remaining <= 0) return `You and ${otherReactions[0].userName}`;
        return `You, ${otherReactions[0].userName} and ${remaining} ${remaining === 1 ? 'other' : 'others'}`;
      }
      return `You and ${totalReactions - 1} ${totalReactions - 1 === 1 ? 'other' : 'others'}`;
    }
    if (totalReactions === 1 && post.reactions[0]) return post.reactions[0].userName;
    if (post.reactions[0]) {
      return `${post.reactions[0].userName} and ${totalReactions - 1} ${totalReactions - 1 === 1 ? 'other' : 'others'}`;
    }
    return String(totalReactions);
  };

  const isAnnouncement = post.postType === 'announcement';
  const isPrayerRequest = post.postType === 'prayer_request';
  const hasUserPrayed = Array.isArray(post.prayedUserIds) && post.prayedUserIds.includes(currentUser.id);

  return (
    <article onDoubleClick={event=>{
      if (!(event.target as HTMLElement).closest('a,button,input,textarea,video,img,[role="button"]') && !post.userReaction)
        onReact(post.id,'love');
    }}
      className={`w-full overflow-hidden bg-white dark:bg-[#13161E] text-slate-900 dark:text-stone-100 border-y sm:border border-stone-200/80 dark:border-white/[0.08] rounded-none sm:rounded-3xl shadow-[0_2px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] hover:sm:border-stone-300 dark:hover:sm:border-white/[0.15] transition-all duration-200 ${
        post.isHidden
          ? 'opacity-60 border-rose-400/50 dark:border-rose-500/30'
          : isAnnouncement
          ? 'bg-gradient-to-br from-[#DDA74F]/[0.05] via-white to-white dark:from-[#DDA74F]/[0.05] dark:via-[#13161E] dark:to-[#13161E]'
          : ''
      }`}
    >
      {/* Subtle Top Luminous Hairline Accent for Announcements & Prayer Requests */}
      {isAnnouncement && (
        <div className="h-[3px] w-full bg-gradient-to-r from-[#DDA74F] via-[#F4C978] to-[#C5A46D]" />
      )}
      {!isAnnouncement && isPrayerRequest && (
        <div
          className={`h-[3px] w-full bg-gradient-to-r ${
            post.isAnswered
              ? 'from-amber-400 via-yellow-300 to-[#DDA74F]'
              : 'from-rose-500 via-pink-500 to-amber-400'
          }`}
        />
      )}

      {/* 1. Post Header */}
      <div className="px-3.5 py-3 sm:px-4 sm:py-3.5 flex items-start justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative shrink-0">
            <div className="w-10 h-10 rounded-full overflow-hidden">
              <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-[#13161E]">
                <img
                  src={post.authorAvatar || '/icons/church-logo.png'}
                  alt={post.authorName}
                  className="w-full h-full rounded-full object-cover bg-stone-100 dark:bg-stone-900"
                />
              </div>
            </div>
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap leading-snug">
              <span className="font-bold text-sm text-slate-900 dark:text-white truncate">
                {post.authorName}
              </span>
              {isAnnouncement && (
                <ShieldCheck className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F] fill-[#DDA74F]/20 shrink-0" />
              )}
              {post.feeling && (
                <span className="text-xs text-slate-500 dark:text-stone-400 font-normal">
                  is feeling <span className="text-slate-800 dark:text-stone-200 font-medium">{post.feeling.emoji} {post.feeling.label}</span>
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5 text-[11px] sm:text-xs text-slate-500 dark:text-stone-400 flex-wrap mt-0.5">
              <span title={new Date(post.createdAt).toLocaleString()}>
                {formatRelativeTime(post.createdAt)}
              </span>
              <span>•</span>
              {post.audience === 'private' || post.prayerAudience === 'private' ? (
                <span className="inline-flex items-center gap-1 text-amber-600 dark:text-amber-400" title="Confidential">
                  <Lock className="w-3 h-3" />
                  <span className="hidden xs:inline">Private</span>
                </span>
              ) : post.audience === 'group' || post.audience === 'ministry' || post.prayerAudience === 'group' ? (
                <span className="inline-flex items-center gap-1 text-purple-600 dark:text-purple-300" title="Fellowship Group">
                  <Users className="w-3 h-3" />
                  <span>{post.targetGroupName || 'Fellowship'}</span>
                </span>
              ) : (
                <span className="inline-flex items-center gap-1 text-slate-400 dark:text-stone-400" title="Church Community">
                  <Globe className="w-3 h-3" />
                </span>
              )}
              {post.authorRole && (
                <>
                  <span className="hidden sm:inline">•</span>
                  <span className={`hidden sm:inline font-medium ${isAnnouncement ? 'text-[#99793D] dark:text-[#DDA74F]' : 'text-slate-500 dark:text-stone-400'}`}>
                    {post.authorRole}
                  </span>
                </>
              )}
            </div>
          </div>
        </div>

        {/* Right Badges & Options Menu */}
        <div className="flex items-center gap-1.5 shrink-0">
          {isAnnouncement && (
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#DDA74F]/15 text-[#99793D] dark:text-[#DDA74F] border border-[#DDA74F]/30 text-[9px] sm:text-[10px] font-bold uppercase tracking-wider">
              <Bell className="w-3 h-3" />
              <span className="hidden xs:inline">Announcement</span>
            </span>
          )}

          {isPrayerRequest && (
            <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[9px] sm:text-[10px] font-bold uppercase tracking-wider ${
              post.isAnswered
                ? 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                : 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30'
            }`}>
              <span>{post.isAnswered ? '✨ Answered' : '🙌 Prayer'}</span>
            </span>
          )}

          {post.isPinned && (
            <span className="p-1 rounded-full bg-[#DDA74F]/20 text-[#99793D] dark:text-[#DDA74F]" title="Pinned Announcement">
              <Pin className="w-3.5 h-3.5 rotate-45 fill-current" />
            </span>
          )}

          <div className="relative" ref={menuRef}>
            <button
              type="button"
              onClick={() => setIsMenuOpen(!isMenuOpen)}
              className="w-8 h-8 rounded-full hover:bg-stone-100 dark:hover:bg-white/10 text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer"
              title="Post Options"
              aria-label="Post Options"
            >
              <MoreHorizontal className="w-4 h-4" />
            </button>

            {isMenuOpen && (
              <div className="absolute right-0 top-9 z-40 w-56 rounded-2xl bg-white dark:bg-[#1E212B] border border-stone-200 dark:border-white/12 shadow-2xl py-1.5 text-xs animate-in fade-in zoom-in-95 duration-150">
                <button
                  type="button"
                  onClick={() => {
                    setIsMenuOpen(false);
                    onToggleSave(post.id);
                  }}
                  className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                >
                  <Bookmark className={`w-3.5 h-3.5 ${post.isSaved ? 'text-[#2563EB] dark:text-[#3B82F6] fill-current' : 'text-slate-400 dark:text-stone-400'}`} />
                  <span>{post.isSaved ? 'Remove from Saved' : 'Save Post'}</span>
                </button>

                {isAuthor && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onEditPost(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Edit3 className="w-3.5 h-3.5 text-slate-400 dark:text-stone-400" />
                    <span>Edit Post</span>
                  </button>
                )}

                {isPrayerRequest && (isAuthor || isAdmin) && !post.isAnswered && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      setIsAnswerModalOpen(true);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-amber-500/10 text-amber-700 dark:text-amber-300 flex items-center gap-2.5 transition cursor-pointer font-medium"
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#DDA74F]" />
                    <span>Mark as Answered Prayer</span>
                  </button>
                )}

                {isAdmin && isAnnouncement && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onTogglePin(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    {post.isPinned ? <PinOff className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#DDA74F]" /> : <Pin className="w-3.5 h-3.5 text-[#B8860B] dark:text-[#DDA74F]" />}
                    <span>{post.isPinned ? 'Unpin from Top' : 'Pin to Top of Home'}</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onToggleHide(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    {post.isHidden ? <Eye className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" /> : <EyeOff className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />}
                    <span>{post.isHidden ? 'Restore to Feed' : 'Hide from Feed'}</span>
                  </button>
                )}

                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onToggleCommentsEnabled(post);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    {post.commentsEnabled ? <MessageSquareOff className="w-3.5 h-3.5 text-rose-500 dark:text-rose-400" /> : <MessageSquarePlus className="w-3.5 h-3.5 text-emerald-500 dark:text-emerald-400" />}
                    <span>{post.commentsEnabled ? 'Disable Comments' : 'Enable Comments'}</span>
                  </button>
                )}

                {!isAuthor && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      onOpenReportModal(post.id, null, post.authorName);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Flag className="w-3.5 h-3.5 text-amber-500 dark:text-amber-400" />
                    <span>Report Post</span>
                  </button>
                )}

                {post.imageUrls && post.imageUrls.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsMenuOpen(false);
                      handleDownloadImage(post.imageUrls[0]);
                    }}
                    className="w-full px-3.5 py-2 text-left hover:bg-stone-100 dark:hover:bg-white/8 text-slate-700 dark:text-stone-200 flex items-center gap-2.5 transition cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5 text-slate-400 dark:text-stone-400" />
                    <span>Save Photo</span>
                  </button>
                )}

                {(isAuthor || isAdmin) && (
                  <div className="pt-1 mt-1 border-t border-stone-200 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setIsMenuOpen(false);
                        onDeletePost(post);
                      }}
                      className="w-full px-3.5 py-2 text-left hover:bg-rose-50 dark:hover:bg-rose-500/15 text-rose-600 dark:text-rose-400 flex items-center gap-2.5 transition cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Post</span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Announcement Title */}
      {isAnnouncement && post.announcementTitle && (
        <div className="px-3.5 sm:px-4 pb-1.5">
          <h3 className="font-serif font-black text-base sm:text-lg text-[#99793D] dark:text-[#F4C978] leading-snug">
            {post.announcementTitle}
          </h3>
        </div>
      )}

      {/* Answered Prayer Celebration Banner */}
      {isPrayerRequest && post.isAnswered && (
        <div className="mx-3.5 sm:mx-4 mb-3 p-3 rounded-2xl bg-gradient-to-r from-[#DDA74F]/15 via-amber-500/10 to-transparent border border-[#DDA74F]/35 text-slate-900 dark:text-white">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-bold text-xs sm:text-sm text-[#99793D] dark:text-[#F4C978]">
              <Sparkles className="w-4 h-4 animate-pulse shrink-0" />
              <span>PRAISE THE LORD — ANSWERED PRAYER!</span>
            </div>
            {post.answeredAt && (
              <span className="text-[10px] text-slate-500 dark:text-stone-400">{formatRelativeTime(post.answeredAt)}</span>
            )}
          </div>
          {post.praiseNote && (
            <div className="mt-2 text-xs sm:text-sm text-slate-700 dark:text-stone-200 italic bg-white/70 dark:bg-black/30 p-2.5 rounded-xl border border-stone-200 dark:border-white/10">
              &ldquo;{post.praiseNote}&rdquo;
            </div>
          )}
        </div>
      )}

      {/* 2. Post Text Content */}
      {(post.content || (post.category && post.category !== 'Personal Update')) && (
        <div className="px-3.5 sm:px-4 pb-2.5 space-y-2">
          {post.content && (
            <p className="text-base text-slate-800 dark:text-stone-100 whitespace-pre-line leading-relaxed font-sans break-words">
              {renderFormattedText(post.content)}
            </p>
          )}

          {post.category && post.category !== 'Personal Update' && post.category !== 'General' && (
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="text-[11px] font-semibold text-[#99793D] dark:text-[#DDA74F] bg-[#DDA74F]/10 px-2.5 py-0.5 rounded-full border border-[#DDA74F]/25">
                #{post.category.replace(/\s+/g, '')}
              </span>
            </div>
          )}
        </div>
      )}

      {/* Shared Post Reference Card (when shared to feed) */}
      {post.sharedPost && (
        <div className="mx-3.5 sm:mx-4 mb-3 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 overflow-hidden">
          <div className="p-3 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0">
                <img
                  src={post.sharedPost.authorAvatar || '/icons/church-logo.png'}
                  alt={post.sharedPost.authorName}
                  className="w-7 h-7 rounded-full object-cover border border-stone-300 dark:border-white/15 shrink-0"
                />
                <div className="min-w-0">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">{post.sharedPost.authorName}</div>
                  <div className="text-[10px] text-slate-500 dark:text-stone-400">{formatRelativeTime(post.sharedPost.createdAt)}</div>
                </div>
              </div>
              {onOpenOriginalPost && (
                <button
                  type="button"
                  onClick={() => onOpenOriginalPost(post.sharedPost!.postId)}
                  className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline flex items-center gap-1 shrink-0 cursor-pointer"
                >
                  <span>Original Post</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              )}
            </div>
            {post.sharedPost.content && (
              <p className="text-xs sm:text-sm text-slate-700 dark:text-stone-300 whitespace-pre-line leading-relaxed">
                {post.sharedPost.content}
              </p>
            )}
          </div>
          {post.sharedPost.imageUrl && (
            <div
              onClick={() => onOpenImageLightbox(post.sharedPost!.imageUrl!)}
              className="bg-black/5 dark:bg-black/50 overflow-hidden cursor-pointer border-t border-stone-200 dark:border-white/8"
            >
              <img src={post.sharedPost.imageUrl} alt="Shared post" className="w-full h-auto object-contain block" />
            </div>
          )}
        </div>
      )}

      {/* Prayer Action Bar for Prayer Requests */}
      {isPrayerRequest && (
        <div className="mx-3.5 sm:mx-4 mb-3 p-2.5 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 flex items-center justify-between gap-2">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-full bg-rose-500/15 dark:bg-rose-500/20 text-rose-600 dark:text-rose-300 flex items-center justify-center text-base shrink-0">
              🙌
            </div>
            <div className="min-w-0">
              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 flex-wrap">
                <span>{(post.prayerCount || 0)} {(post.prayerCount === 1) ? 'believer is' : 'believers are'} praying</span>
                {hasUserPrayed && (
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-rose-500 text-white font-semibold">You prayed</span>
                )}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-stone-400 truncate">
                Standing in faith with {post.authorName}
              </div>
            </div>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={handleTogglePray}
              className={`px-3 py-1.5 rounded-xl font-bold text-xs flex items-center gap-1.5 transition cursor-pointer shadow-xs active:scale-95 ${
                hasUserPrayed
                  ? 'bg-rose-600 text-white hover:bg-rose-700'
                  : 'bg-[#22252F] text-rose-300 hover:bg-[#2A2E3B] border border-rose-500/30'
              }`}
            >
              <span>🙌</span>
              <span>{hasUserPrayed ? 'Praying' : 'Pray'}</span>
            </button>

            {(isAuthor || isAdmin) && !post.isAnswered && (
              <button
                type="button"
                onClick={() => setIsAnswerModalOpen(true)}
                className="px-2.5 py-1.5 rounded-xl bg-[#DDA74F]/20 hover:bg-[#DDA74F]/30 text-[#F4C978] border border-[#DDA74F]/30 font-semibold text-xs flex items-center gap-1 transition cursor-pointer active:scale-95"
                title="Mark this prayer as answered"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">Answered</span>
              </button>
            )}
          </div>
        </div>
      )}

      {/* Optional Event Details Box */}
      {(post.eventDate || post.eventLocation) && (
        <div className="mx-3.5 sm:mx-4 mb-2.5 p-2.5 rounded-xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-700 dark:text-stone-300">
          {post.eventDate && (
            <div className="flex items-center gap-2">
              <Calendar className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F] shrink-0" />
              <span>{post.eventDate} {post.eventTime && `• ${post.eventTime}`}</span>
            </div>
          )}
          {post.eventLocation && (
            <div className="flex items-center gap-2">
              <MapPin className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F] shrink-0" />
              <span className="truncate">{post.eventLocation}</span>
            </div>
          )}
        </div>
      )}

      {/* 3. Video Attachment */}
      {post.videoUrl && (
        <div className="w-full mb-2 bg-black overflow-hidden border-y border-white/8">
          <video
            src={post.videoUrl}
            controls
            playsInline
            preload="metadata"
            className="w-full max-h-[520px] object-contain mx-auto"
          />
          <button className="text-white text-sm px-4 py-2" onClick={e=>{
            e.currentTarget.previousElementSibling instanceof HTMLVideoElement && e.currentTarget.previousElementSibling.pause();
            setVideoOpen(true);
          }}>Full screen</button>
          {videoOpen&&<MediaViewer files={[post.videoUrl]} initial={0} video close={()=>setVideoOpen(false)}/>}
        </div>
      )}

      {/* 4. Image Gallery (Instagram-Caliber Framing) */}
      {post.imageUrls && post.imageUrls.length > 0 && (
        <div className="w-full mb-1.5 bg-stone-100 dark:bg-[#0B0D12] overflow-hidden border-y border-stone-200/70 dark:border-white/[0.06]">
          {post.imageUrls.length === 1 ? (
            <div 
              onClick={() => photoClick(post.imageUrls[0])}
              className="relative w-full bg-stone-100 dark:bg-[#0B0D12] overflow-hidden cursor-pointer group flex items-center justify-center"
            >
              <img
                src={post.imageUrls[0]}
                alt="Post attachment"
                className="w-full max-h-[600px] h-auto object-contain block"
                loading="lazy"
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleDownloadImage(post.imageUrls[0]);
                }}
                className="absolute bottom-3 right-3 px-3 py-1.5 rounded-full bg-black/70 hover:bg-[#DDA74F] text-white hover:text-slate-950 text-[11px] font-semibold flex items-center gap-1.5 border border-white/15 backdrop-blur-md shadow-md opacity-90 sm:opacity-0 sm:group-hover:opacity-100 transition cursor-pointer"
                title="Save Photo"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Save</span>
              </button>
            </div>
          ) : post.imageUrls.length === 2 ? (
            <div className="grid grid-cols-2 gap-[2px] w-full bg-stone-200 dark:bg-white/10">
              {post.imageUrls.map((url, idx) => (
                <div 
                  key={idx} 
                  onClick={() => photoClick(url)}
                  className="relative aspect-[4/5] overflow-hidden cursor-pointer group bg-stone-100 dark:bg-[#0B0D12]"
                >
                  <img src={url} alt={`Attachment ${idx + 1}`} className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300" />
                </div>
              ))}
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-[2px] w-full bg-stone-200 dark:bg-white/10">
              <div 
                onClick={() => photoClick(post.imageUrls[0])}
                className="relative aspect-square overflow-hidden cursor-pointer group col-span-1 row-span-2 bg-stone-100 dark:bg-[#0B0D12]"
              >
                <img src={post.imageUrls[0]} alt="Attachment 1" className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300" />
              </div>
              <div 
                onClick={() => photoClick(post.imageUrls[1])}
                className="relative aspect-square overflow-hidden cursor-pointer group bg-stone-100 dark:bg-[#0B0D12]"
              >
                <img src={post.imageUrls[1]} alt="Attachment 2" className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300" />
              </div>
              <div 
                onClick={() => photoClick(post.imageUrls[2])}
                className="relative aspect-square overflow-hidden cursor-pointer group bg-stone-100 dark:bg-[#0B0D12]"
              >
                <img src={post.imageUrls[2]} alt="Attachment 3" className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300" />
                {post.imageUrls.length > 3 && (
                  <div className="absolute inset-0 bg-black/60 text-white font-bold text-lg flex items-center justify-center backdrop-blur-xs">
                    +{post.imageUrls.length - 3} more
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}

      {/* 5. Reaction and Comment Counts Row */}
      <div className="px-3.5 sm:px-4 py-2 flex items-center justify-between text-xs text-slate-500 dark:text-stone-400">
        <button
          type="button"
          onClick={() => totalReactions > 0 && onOpenWhoReacted(post)}
          className={`flex items-center gap-1.5 min-w-0 truncate transition ${
            totalReactions > 0 ? 'cursor-pointer hover:underline text-slate-700 dark:text-stone-300 font-medium' : 'cursor-default text-slate-400 dark:text-stone-500'
          }`}
          title="See who reacted"
        >
          {totalReactions > 0 && (
            <span className="flex -space-x-1 items-center shrink-0">
              {activeReactionBadges.map(type => (
                <span
                  key={type}
                  className="inline-flex items-center justify-center w-5 h-5 rounded-full bg-stone-100 dark:bg-[#242731] ring-2 ring-white dark:ring-[#13161E] text-xs leading-none"
                >
                  {FEED_REACTIONS[type].emoji}
                </span>
              ))}
            </span>
          )}
          <span className="truncate">{buildReactionSummaryText()}</span>
        </button>

        <button
          type="button"
          onClick={() => onOpenCommentsModal(post)}
          className="hover:underline font-medium text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white cursor-pointer shrink-0 ml-2"
        >
          {post.commentsCount} {post.commentsCount === 1 ? 'comment' : 'comments'}
        </button>
      </div>

      {/* 6. Instagram-Inspired Action Row: Left Engagement + Right Bookmark */}
      <div className="px-2.5 sm:px-3.5 py-1.5 border-t border-stone-200/70 dark:border-white/[0.06] flex items-center justify-between gap-1 relative">
        <div className="flex items-center gap-0.5 sm:gap-1.5 min-w-0">
          {/* 1. Like / React (Hover on desktop, Long-press on mobile) */}
          <ReactionPickerButton
            activeReaction={post.userReaction}
            onReact={(rType) => onReact(post.id, rType)}
            align="left"
            className="!w-auto"
          />

          {/* 2. Comment -> Opens Comment Popup */}
          <button
            type="button"
            onClick={() => onOpenCommentsModal(post)}
            className="min-h-[38px] py-2 px-2 sm:px-3 rounded-xl text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.07] hover:text-slate-950 dark:hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 touch-manipulation"
            title="Comment on this post"
          >
            <MessageCircle className="w-4 h-4 shrink-0" />
            <span className="hidden min-[380px]:inline">Comment</span>
          </button>

          {/* 3. Send -> Direct Send to Fellowship Conversation */}
          <button
            type="button"
            onClick={() => onOpenShareModal(post, 'conversation')}
            className="min-h-[38px] py-2 px-2 sm:px-3 rounded-xl text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.07] hover:text-slate-950 dark:hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 touch-manipulation"
            title="Send to a Fellowship conversation"
          >
            <Send className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Send</span>
          </button>

          {/* 4. Share -> Opens Share Post Popup */}
          <button
            type="button"
            onClick={() => onOpenShareModal(post, 'menu')}
            className="min-h-[38px] py-2 px-2 sm:px-3 rounded-xl text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.07] hover:text-slate-950 dark:hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 touch-manipulation"
            title="Share post"
          >
            <Share2 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">Share</span>
          </button>
        </div>

        {/* 5. Save -> Right-Anchored Bookmark */}
        <button
          type="button"
          onClick={() => onToggleSave(post.id)}
          className={`min-h-[38px] py-2 px-2.5 sm:px-3 rounded-xl text-xs sm:text-[13px] font-semibold flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95 touch-manipulation shrink-0 ${
            post.isSaved
              ? 'text-[#99793D] dark:text-[#DDA74F] bg-[#DDA74F]/15 border border-[#DDA74F]/35 font-bold'
              : 'text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/[0.07] hover:text-slate-950 dark:hover:text-white border border-transparent'
          }`}
          title={post.isSaved ? 'Saved to your posts' : 'Save post'}
          aria-pressed={Boolean(post.isSaved)}
        >
          <Bookmark className={`w-4 h-4 shrink-0 ${post.isSaved ? 'fill-current' : ''}`} />
          <span className="hidden xs:inline">{post.isSaved ? 'Saved' : 'Save'}</span>
        </button>
      </div>

      {/* Answered Prayer Testimony Modal */}
      {isAnswerModalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
          onClick={() => setIsAnswerModalOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#181A22] text-slate-900 dark:text-white rounded-3xl p-5 border border-stone-200 dark:border-white/15 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-white/10">
              <div className="flex items-center gap-2">
                <span className="text-xl">✨</span>
                <h3 className="font-bold text-base text-slate-900 dark:text-white">Praise God! Mark as Answered</h3>
              </div>
              <button
                type="button"
                onClick={() => setIsAnswerModalOpen(false)}
                className="p-1 rounded-full text-slate-400 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-stone-300">
              Share a praise report or testimony with the church family on how the Lord answered this prayer.
            </p>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-stone-300 mb-1">
                Praise Report / Testimony (Optional)
              </label>
              <textarea
                rows={3}
                value={praiseReportNote}
                onChange={(e) => setPraiseReportNote(e.target.value)}
                placeholder="Give glory to God! How did the Lord answer your prayer?..."
                className="w-full p-3 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-slate-900 dark:text-white text-xs focus:ring-2 focus:ring-[#DDA74F] focus:outline-none resize-none"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setIsAnswerModalOpen(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={isSubmittingAnswer}
                onClick={handleMarkAnswered}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#DDA74F] to-amber-400 text-slate-950 font-bold text-xs shadow-md transition active:scale-95 disabled:opacity-50 flex items-center gap-1.5 cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>{isSubmittingAnswer ? 'Saving...' : 'Confirm Answered Prayer'}</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </article>
  );
};
