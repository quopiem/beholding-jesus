import React, { useState, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import {
  X, Send, CornerDownRight, Smile, Share2, ShieldCheck, Globe, Users, Lock,
  MessageSquare, Maximize2, Clock
} from 'lucide-react';
import {
  FeedPost, PostComment, UserProfile, FeedReactionType,
  FEED_REACTIONS, FEED_REACTION_ORDER, MemberRestriction
} from '../../types';
import { ChurchFeedStore, isChurchAdmin } from '../../services/churchFeedStore';
import { MemberModerationService } from '../../services/memberModerationService';
import { ReactionPickerButton } from './ReactionPicker';

interface CommentPopupModalProps {
  post: FeedPost | null;
  currentUser: UserProfile;
  onClose: () => void;
  onReact: (postId: string, reactionType: FeedReactionType) => void;
  onOpenWhoReacted: (post: FeedPost) => void;
  onOpenShare: (post: FeedPost) => void;
  onOpenImageLightbox: (imageUrl: string) => void;
  onOpenReportModal: (postId: string, commentId?: string | null, authorName?: string) => void;
  onCommentsUpdated: () => void;
}

const QUICK_COMMENT_EMOJIS = ['🙏', '🙌', '❤️', '👍', '✨', '🔥', '😊', '😂', '😭', '🕊️'];

export const CommentPopupModal: React.FC<CommentPopupModalProps> = ({
  post,
  currentUser,
  onClose,
  onReact,
  onOpenWhoReacted,
  onOpenShare,
  onOpenImageLightbox,
  onOpenReportModal,
  onCommentsUpdated
}) => {
  const [commentText, setCommentText] = useState('');
  const [replyingTo, setReplyingTo] = useState<PostComment | null>(null);
  const [editingCommentId, setEditingCommentId] = useState<string | null>(null);
  const [editCommentText, setEditCommentText] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isEmojiOpen, setIsEmojiOpen] = useState(false);
  const [viewportHeight, setViewportHeight] = useState<number | null>(null);

  const inputRef = useRef<HTMLInputElement>(null);
  const scrollEndRef = useRef<HTMLDivElement>(null);
  const isAdmin = isChurchAdmin(currentUser);

  const [postRestriction, setPostRestriction] = useState<MemberRestriction | null>(() =>
    MemberModerationService.getActiveRestriction(currentUser.id, 'post', currentUser.username)
  );

  useEffect(() => {
    const sync = () =>
      setPostRestriction(
        MemberModerationService.getActiveRestriction(currentUser.id, 'post', currentUser.username)
      );
    sync();
    window.addEventListener('bjc_member_restrictions_change', sync);
    window.addEventListener('storage', sync);
    return () => {
      window.removeEventListener('bjc_member_restrictions_change', sync);
      window.removeEventListener('storage', sync);
    };
  }, [currentUser.id, currentUser.username, post]);

  // Track mobile virtual keyboard resize using visualViewport so Send button is never covered
  useEffect(() => {
    if (!post || typeof window === 'undefined') return;
    const vv = window.visualViewport;
    if (!vv) return;

    const handleResize = () => {
      if (window.innerWidth < 640) {
        setViewportHeight(vv.height);
      } else {
        setViewportHeight(null);
      }
    };

    handleResize();
    vv.addEventListener('resize', handleResize);
    return () => {
      vv.removeEventListener('resize', handleResize);
    };
  }, [post]);

  // Escape key closes modal
  useEffect(() => {
    if (!post) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [post, onClose]);

  // Focus input when clicking Reply
  useEffect(() => {
    if (replyingTo) {
      setTimeout(() => inputRef.current?.focus(), 60);
    }
  }, [replyingTo]);

  if (!post || typeof document === 'undefined') return null;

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

  const handleSubmitComment = (e: React.FormEvent) => {
    e.preventDefault();
    if (!commentText.trim() || isSubmitting) return;

    setIsSubmitting(true);
    try {
      ChurchFeedStore.addComment(
        post.id,
        currentUser,
        commentText.trim(),
        replyingTo ? replyingTo.id : null
      );
      setCommentText('');
      setReplyingTo(null);
      setIsEmojiOpen(false);
      onCommentsUpdated();
      setTimeout(() => {
        scrollEndRef.current?.scrollIntoView({ behavior: 'smooth' });
      }, 80);
    } catch (err: any) {
      alert(err.message || 'Could not submit comment.');
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSaveEdit = (commentId: string) => {
    if (!editCommentText.trim()) return;
    try {
      ChurchFeedStore.editComment(commentId, editCommentText.trim(), currentUser);
      setEditingCommentId(null);
      setEditCommentText('');
      onCommentsUpdated();
    } catch (err: any) {
      alert(err.message || 'Could not update comment.');
    }
  };

  const handleDeleteComment = (commentId: string) => {
    if (window.confirm('Delete this comment?')) {
      try {
        ChurchFeedStore.deleteComment(commentId, currentUser);
        onCommentsUpdated();
      } catch (err: any) {
        alert(err.message || 'Could not delete comment.');
      }
    }
  };

  const handleCommentReact = (commentId: string, reactionType: FeedReactionType) => {
    ChurchFeedStore.toggleCommentReaction(commentId, currentUser, reactionType);
    onCommentsUpdated();
  };

  // Group top-level comments and replies
  const topLevelComments = post.comments.filter(c => !c.parentCommentId);
  const repliesByParent = new Map<string, PostComment[]>();
  post.comments.filter(c => c.parentCommentId).forEach(r => {
    const pid = r.parentCommentId!;
    const list = repliesByParent.get(pid) || [];
    list.push(r);
    repliesByParent.set(pid, list);
  });

  const totalReactions = Object.values(post.reactionCounts).reduce((a, b) => a + b, 0);
  const topReactionTypes = FEED_REACTION_ORDER.filter(t => (post.reactionCounts[t] || 0) > 0).slice(0, 3);
  const isAnnouncement = post.postType === 'announcement';

  const renderCommentReactionBadges = (c: PostComment) => {
    if (!c.reactionCounts) return null;
    const total = Object.values(c.reactionCounts).reduce((a, b) => a + b, 0);
    if (total === 0) return null;
    const activeTypes = FEED_REACTION_ORDER.filter(t => (c.reactionCounts?.[t] || 0) > 0).slice(0, 3);
    return (
      <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-stone-100 dark:bg-[#242731] border border-stone-200 dark:border-white/10 text-[10px] text-slate-700 dark:text-stone-200 font-semibold shadow-sm">
        <span className="flex -space-x-1">
          {activeTypes.map(t => (
            <span key={t} className="leading-none">{FEED_REACTIONS[t].emoji}</span>
          ))}
        </span>
        <span>{total}</span>
      </span>
    );
  };

  return createPortal(
    <div
      className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4 animate-in fade-in duration-150"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`${post.authorName}'s Post Comments`}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={viewportHeight ? { height: `${viewportHeight}px` } : undefined}
        className="w-full sm:max-w-2xl h-[100dvh] sm:h-auto sm:max-h-[88dvh] bg-white dark:bg-[#16181F] text-slate-900 dark:text-stone-100 border-0 sm:border sm:border-stone-200 dark:sm:border-white/12 rounded-none sm:rounded-3xl shadow-2xl dark:shadow-[0_24px_64px_rgba(0,0,0,0.8)] flex flex-col overflow-hidden animate-in slide-in-from-bottom-4 sm:zoom-in-95 duration-200"
      >
        {/* 1. Modal Header */}
        <div className="shrink-0 px-4 py-3.5 border-b border-stone-200 dark:border-white/10 bg-white dark:bg-[#181A22] flex items-center justify-between">
          <div className="w-9" />
          <h3 className="font-bold text-sm sm:text-base text-slate-900 dark:text-white truncate px-2 text-center">
            {post.authorName}&apos;s Post
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-white/8 dark:hover:bg-white/15 text-slate-500 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer shrink-0 active:scale-95"
            aria-label="Close comments"
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 2. Scrollable Body: Original Post Preview + Comments */}
        <div className="flex-1 overflow-y-auto overscroll-contain divide-y divide-stone-200 dark:divide-white/8">
          
          {/* Original Post Preview */}
          <div className="p-4 space-y-3 bg-white dark:bg-[#16181F]">
            <div className="flex items-center gap-3">
              <img
                src={post.authorAvatar || '/icons/church-logo.png'}
                alt={post.authorName}
                className="w-10 h-10 rounded-full object-cover border border-[#C5A46D]/40 bg-stone-100 dark:bg-stone-900 shrink-0"
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{post.authorName}</span>
                  {isAnnouncement && <ShieldCheck className="w-4 h-4 text-[#B8860B] dark:text-[#DDA74F] shrink-0" />}
                  {post.feeling && (
                    <span className="text-xs text-slate-500 dark:text-stone-400 font-normal">
                      is feeling <span className="text-slate-800 dark:text-stone-200 font-medium">{post.feeling.emoji} {post.feeling.label}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-1.5 text-[11px] text-slate-500 dark:text-stone-400">
                  <span>{formatRelativeTime(post.createdAt)}</span>
                  <span>•</span>
                  {post.audience === 'private' ? (
                    <span className="inline-flex items-center gap-1"><Lock className="w-3 h-3" /> Private</span>
                  ) : post.audience === 'group' || post.audience === 'ministry' ? (
                    <span className="inline-flex items-center gap-1"><Users className="w-3 h-3" /> {post.targetGroupName || 'Fellowship'}</span>
                  ) : (
                    <span className="inline-flex items-center gap-1"><Globe className="w-3 h-3" /> Church Community</span>
                  )}
                </div>
              </div>
            </div>

            {post.announcementTitle && (
              <h4 className="font-serif font-bold text-base text-[#99793D] dark:text-[#F4C978]">{post.announcementTitle}</h4>
            )}

            {post.content && (
              <p className="text-sm text-slate-800 dark:text-stone-200 whitespace-pre-line leading-relaxed">
                {post.content}
              </p>
            )}

            {post.category && (
              <span className="inline-block text-[11px] font-semibold text-[#99793D] dark:text-[#DDA74F] bg-[#DDA74F]/10 px-2.5 py-0.5 rounded-full border border-[#DDA74F]/25">
                #{post.category.replace(/\s+/g, '')}
              </span>
            )}

            {/* Media Preview (Image or Video) */}
            {post.videoUrl && (
              <div className="rounded-2xl overflow-hidden bg-black border border-stone-200 dark:border-white/10">
                <video
                  src={post.videoUrl}
                  controls
                  playsInline
                  preload="metadata"
                  className="w-full max-h-72 object-contain"
                />
              </div>
            )}

            {post.imageUrls && post.imageUrls.length > 0 && (
              <div className={`grid gap-1 rounded-2xl overflow-hidden bg-black/5 dark:bg-black/40 border border-stone-200 dark:border-white/10 ${post.imageUrls.length > 1 ? 'grid-cols-2' : 'grid-cols-1'}`}>
                {post.imageUrls.slice(0, 4).map((url, idx) => (
                  <div
                    key={idx}
                    onClick={() => onOpenImageLightbox(url)}
                    className={`relative cursor-pointer group overflow-hidden flex items-center justify-center bg-black/5 dark:bg-black/50 ${
                      post.imageUrls!.length === 1 ? '' : 'max-h-72'
                    }`}
                  >
                    <img
                      src={url}
                      alt={`Attachment ${idx + 1}`}
                      className={post.imageUrls!.length === 1 ? 'w-full h-auto object-contain block' : 'w-full h-full max-h-72 object-cover'}
                    />
                  </div>
                ))}
              </div>
            )}

            {/* Stats & Action Strip inside modal */}
            <div className="pt-2 border-t border-stone-200 dark:border-white/10 space-y-2">
              <div className="flex items-center justify-between text-xs text-slate-500 dark:text-stone-400">
                <button
                  type="button"
                  onClick={() => totalReactions > 0 && onOpenWhoReacted(post)}
                  className={`flex items-center gap-1.5 ${totalReactions > 0 ? 'hover:underline text-slate-700 dark:text-stone-200 cursor-pointer' : 'cursor-default'}`}
                >
                  {totalReactions > 0 ? (
                    <>
                      <span className="flex -space-x-1">
                        {topReactionTypes.map(t => (
                          <span key={t} className="text-sm leading-none">{FEED_REACTIONS[t].emoji}</span>
                        ))}
                      </span>
                      <span className="font-semibold">{totalReactions}</span>
                    </>
                  ) : (
                    <span>Be the first to react</span>
                  )}
                </button>
                <span>{post.commentsCount} {post.commentsCount === 1 ? 'comment' : 'comments'}</span>
              </div>

              <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-stone-200 dark:border-white/10">
                <ReactionPickerButton
                  activeReaction={post.userReaction}
                  onReact={(rType) => onReact(post.id, rType)}
                  align="left"
                />
                <button
                  type="button"
                  onClick={() => onOpenShare(post)}
                  className="w-full min-h-[38px] py-2 px-2 rounded-xl text-xs sm:text-[13px] font-semibold text-slate-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-white/8 hover:text-slate-950 dark:hover:text-white flex items-center justify-center gap-1.5 transition cursor-pointer active:scale-95"
                >
                  <Share2 className="w-4 h-4" />
                  <span>Share</span>
                </button>
              </div>
            </div>
          </div>

          {/* Comment List */}
          <div className="p-4 space-y-4 bg-stone-50 dark:bg-[#13151B]">
            {topLevelComments.length > 0 ? (
              topLevelComments.map((comment) => {
                const isCommentAuthor = currentUser.id === comment.userId;
                const replies = repliesByParent.get(comment.id) || [];

                return (
                  <div key={comment.id} className="space-y-2.5">
                    {/* Top Level Comment */}
                    <div className="flex items-start gap-2.5">
                      <img
                        src={comment.userAvatar || '/icons/church-logo.png'}
                        alt={comment.userName}
                        className="w-8 h-8 rounded-full object-cover border border-stone-200 dark:border-white/10 mt-0.5 shrink-0"
                      />

                      <div className="flex-1 min-w-0">
                        {editingCommentId === comment.id ? (
                          <div className="flex items-center gap-2">
                            <input
                              type="text"
                              value={editCommentText}
                              onChange={(e) => setEditCommentText(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter') handleSaveEdit(comment.id);
                                if (e.key === 'Escape') setEditingCommentId(null);
                              }}
                              className="flex-1 px-3 py-1.5 rounded-xl bg-white dark:bg-[#222530] border border-stone-300 dark:border-white/15 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => handleSaveEdit(comment.id)}
                              className="px-3 py-1.5 rounded-xl bg-[#2563EB] text-white text-xs font-bold cursor-pointer"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              onClick={() => setEditingCommentId(null)}
                              className="px-2 py-1.5 text-xs text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white cursor-pointer"
                            >
                              Cancel
                            </button>
                          </div>
                        ) : (
                          <div className="inline-block bg-white dark:bg-[#222530] border border-stone-200 dark:border-white/8 rounded-2xl px-3.5 py-2 max-w-full shadow-xs">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-xs text-slate-900 dark:text-white">{comment.userName}</span>
                              {comment.userRole && (
                                <span className="text-[10px] text-[#99793D] dark:text-[#DDA74F] font-medium">{comment.userRole}</span>
                              )}
                            </div>
                            <p className="text-xs sm:text-[13px] text-slate-700 dark:text-stone-200 mt-0.5 leading-relaxed whitespace-pre-line break-words">
                              {comment.content}
                            </p>
                          </div>
                        )}

                        {/* Sub-actions row */}
                        <div className="flex items-center gap-3 mt-1 ml-2 text-[11px] text-slate-500 dark:text-stone-400 flex-wrap">
                          <span>{formatRelativeTime(comment.createdAt)}</span>

                          <ReactionPickerButton
                            compact
                            activeReaction={comment.userReaction}
                            onReact={(rType) => handleCommentReact(comment.id, rType)}
                            align="left"
                          />

                          {post.commentsEnabled && (
                            <button
                              type="button"
                              onClick={() => setReplyingTo(comment)}
                              className="font-semibold hover:underline text-slate-600 dark:text-stone-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                            >
                              Reply
                            </button>
                          )}

                          {isCommentAuthor && (
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCommentId(comment.id);
                                setEditCommentText(comment.content);
                              }}
                              className="hover:underline text-slate-500 dark:text-stone-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                            >
                              Edit
                            </button>
                          )}

                          {(isCommentAuthor || isAdmin) && (
                            <button
                              type="button"
                              onClick={() => handleDeleteComment(comment.id)}
                              className="hover:underline text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                            >
                              Delete
                            </button>
                          )}

                          {!isCommentAuthor && (
                            <button
                              type="button"
                              onClick={() => onOpenReportModal(post.id, comment.id, comment.userName)}
                              className="hover:underline text-slate-400 dark:text-stone-500 hover:text-rose-500 dark:hover:text-rose-400 cursor-pointer"
                            >
                              Report
                            </button>
                          )}

                          {renderCommentReactionBadges(comment)}
                        </div>
                      </div>
                    </div>

                    {/* Nested Replies */}
                    {replies.length > 0 && (
                      <div className="pl-8 sm:pl-10 space-y-2.5 ml-3 border-l border-stone-200 dark:border-white/10">
                        {replies.map((reply) => {
                          const isReplyAuthor = currentUser.id === reply.userId;
                          return (
                            <div key={reply.id} className="flex items-start gap-2">
                              <img
                                src={reply.userAvatar || '/icons/church-logo.png'}
                                alt={reply.userName}
                                className="w-6 h-6 rounded-full object-cover border border-stone-200 dark:border-white/10 mt-0.5 shrink-0"
                              />
                              <div className="flex-1 min-w-0">
                                {editingCommentId === reply.id ? (
                                  <div className="flex items-center gap-2">
                                    <input
                                      type="text"
                                      value={editCommentText}
                                      onChange={(e) => setEditCommentText(e.target.value)}
                                      onKeyDown={(e) => {
                                        if (e.key === 'Enter') handleSaveEdit(reply.id);
                                        if (e.key === 'Escape') setEditingCommentId(null);
                                      }}
                                      className="flex-1 px-2.5 py-1 rounded-xl bg-white dark:bg-[#222530] border border-stone-300 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none"
                                      autoFocus
                                    />
                                    <button
                                      type="button"
                                      onClick={() => handleSaveEdit(reply.id)}
                                      className="px-2.5 py-1 rounded-lg bg-[#2563EB] text-white text-[11px] font-bold"
                                    >
                                      Save
                                    </button>
                                  </div>
                                ) : (
                                  <div className="inline-block bg-white dark:bg-[#222530] border border-stone-200 dark:border-white/8 rounded-2xl px-3 py-1.5 max-w-full shadow-2xs">
                                    <div className="flex items-center gap-1.5 flex-wrap">
                                      <span className="font-bold text-[11px] text-slate-900 dark:text-white">{reply.userName}</span>
                                      {reply.userRole && (
                                        <span className="text-[9px] text-[#99793D] dark:text-[#DDA74F] font-medium">{reply.userRole}</span>
                                      )}
                                    </div>
                                    <p className="text-xs text-slate-700 dark:text-stone-200 mt-0.5 leading-relaxed whitespace-pre-line break-words">
                                      {reply.content}
                                    </p>
                                  </div>
                                )}

                                <div className="flex items-center gap-2.5 mt-1 ml-2 text-[10px] text-slate-500 dark:text-stone-400 flex-wrap">
                                  <span>{formatRelativeTime(reply.createdAt)}</span>

                                  <ReactionPickerButton
                                    compact
                                    activeReaction={reply.userReaction}
                                    onReact={(rType) => handleCommentReact(reply.id, rType)}
                                    align="left"
                                  />

                                  {post.commentsEnabled && (
                                    <button
                                      type="button"
                                      onClick={() => setReplyingTo(comment)}
                                      className="font-semibold hover:underline text-slate-600 dark:text-stone-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                                    >
                                      Reply
                                    </button>
                                  )}

                                  {isReplyAuthor && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setEditingCommentId(reply.id);
                                        setEditCommentText(reply.content);
                                      }}
                                      className="hover:underline text-slate-500 dark:text-stone-400 hover:text-slate-950 dark:hover:text-white cursor-pointer"
                                    >
                                      Edit
                                    </button>
                                  )}

                                  {(isReplyAuthor || isAdmin) && (
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteComment(reply.id)}
                                      className="hover:underline text-rose-600 dark:text-rose-400 hover:text-rose-700 dark:hover:text-rose-300 cursor-pointer"
                                    >
                                      Delete
                                    </button>
                                  )}

                                  {renderCommentReactionBadges(reply)}
                                </div>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            ) : (
              <div className="py-10 text-center space-y-2">
                <div className="w-11 h-11 rounded-full bg-stone-200/70 dark:bg-white/5 border border-stone-300/70 dark:border-white/10 flex items-center justify-center mx-auto text-slate-500 dark:text-stone-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-sm font-semibold text-slate-600 dark:text-stone-300">
                  Be the first to comment.
                </p>
              </div>
            )}
            <div ref={scrollEndRef} />
          </div>
        </div>

        {/* 3. Sticky Bottom Comment Composer (Accessible when mobile keyboard opens) */}
        <div className="shrink-0 bg-white dark:bg-[#181A22] border-t border-stone-200 dark:border-white/10 px-3 sm:px-4 py-2.5 pb-[max(env(safe-area-inset-bottom),10px)] space-y-2">
          {replyingTo && (
            <div className="flex items-center justify-between px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-[#2563EB]/15 border border-blue-200 dark:border-[#3B82F6]/30 text-xs text-blue-700 dark:text-blue-200">
              <div className="flex items-center gap-1.5 truncate">
                <CornerDownRight className="w-3.5 h-3.5 text-[#2563EB] dark:text-blue-400 shrink-0" />
                <span className="truncate">
                  Replying to <strong className="text-blue-900 dark:text-white">{replyingTo.userName}</strong>
                </span>
              </div>
              <button
                type="button"
                onClick={() => setReplyingTo(null)}
                className="p-0.5 text-blue-500 dark:text-blue-300 hover:text-blue-900 dark:hover:text-white cursor-pointer"
                aria-label="Cancel reply"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {isEmojiOpen && (
            <div className="flex items-center gap-1.5 overflow-x-auto no-scrollbar pb-1">
              {QUICK_COMMENT_EMOJIS.map((em) => (
                <button
                  key={em}
                  type="button"
                  onClick={() => {
                    setCommentText(prev => prev + em);
                    inputRef.current?.focus();
                  }}
                  className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-[#242731] dark:hover:bg-[#2F3340] text-base transition active:scale-90 cursor-pointer shrink-0"
                >
                  {em}
                </button>
              ))}
            </div>
          )}

          {postRestriction ? (
            <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 text-xs text-rose-700 dark:text-rose-300 flex items-center gap-2">
              <Clock className="w-4 h-4 shrink-0 text-rose-500" />
              <span>{MemberModerationService.formatRestrictionMessage(postRestriction, 'comment')}</span>
            </div>
          ) : post.commentsEnabled ? (
            <form onSubmit={handleSubmitComment} className="flex items-center gap-2">
              <img
                src={currentUser.avatar || '/icons/church-logo.png'}
                alt={currentUser.name}
                className="w-8 h-8 rounded-full object-cover border border-[#C5A46D]/40 shrink-0 hidden xs:block"
              />

              <div className="flex-1 flex items-center bg-stone-100 dark:bg-[#232630] border border-stone-200 dark:border-white/10 focus-within:border-[#3B82F6] rounded-full px-3 py-1.5 transition">
                <input
                  ref={inputRef}
                  type="text"
                  placeholder={replyingTo ? `Reply to ${replyingTo.userName}...` : 'Write a comment...'}
                  value={commentText}
                  onChange={(e) => setCommentText(e.target.value)}
                  className="flex-1 bg-transparent text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-400 focus:outline-none min-w-0"
                />
                <button
                  type="button"
                  onClick={() => setIsEmojiOpen(!isEmojiOpen)}
                  className="p-1.5 rounded-full text-slate-400 dark:text-stone-400 hover:text-[#99793D] dark:hover:text-[#DDA74F] transition cursor-pointer shrink-0"
                  title="Insert emoji"
                  aria-label="Insert emoji"
                >
                  <Smile className="w-4 h-4" />
                </button>
              </div>

              <button
                type="submit"
                disabled={isSubmitting || !commentText.trim()}
                className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-40 text-white flex items-center justify-center transition shadow-md cursor-pointer shrink-0 active:scale-95"
                title="Send Comment"
                aria-label="Send Comment"
              >
                <Send className="w-4 h-4" />
              </button>
            </form>
          ) : (
            <div className="text-center py-1.5 text-xs text-stone-400 italic">
              Comments have been disabled for this post.
            </div>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
};
