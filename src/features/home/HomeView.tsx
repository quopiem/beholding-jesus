import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  Sparkles, Heart, BookOpen, Users, SlidersHorizontal, PenLine,
  Plus, RefreshCw, X, ChevronRight, Bookmark,
  Clock, MapPin, Smartphone, Download, Search, Shield
} from 'lucide-react';
import { UserProfile, FeedPost, FeedReactionType } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { ChurchFeedStore, isChurchAdmin } from '../../services/churchFeedStore';
import { AdminAnnouncementService } from '../../admin/services/adminAnnouncementService';
import { PinnedAnnouncementHero } from './PinnedAnnouncementHero';
import { CreatePostComposer } from './CreatePostComposer';
import { MediaViewer } from '../../components/MediaViewer';
import { FeedPostCard } from './FeedPostCard';
import { FeedSidebarRight } from './FeedSidebarRight';
import { WhoReactedModal } from './WhoReactedModal';
import { CommentPopupModal } from './CommentPopupModal';
import { SharePostModal, ShareModalMode } from './SharePostModal';
import { ReportPostModal } from './ReportPostModal';
import { AdminModerationModal } from './AdminModerationModal';
import { DownloadAppModal } from '../../components/DownloadAppModal';

interface HomeViewProps {
  onNavigate: (tab: string) => void;
  onOpenQuickAction?: (action: string) => void;
  currentUser?: UserProfile;
}

export const HomeView: React.FC<HomeViewProps> = ({ 
  onNavigate, 
  onOpenQuickAction, 
  currentUser: userProp 
}) => {
  const currentUser: UserProfile = userProp || ChurchDataStore.getCurrentUser() || ChurchDataStore.getRequiredCurrentUser();
  const isAdmin = isChurchAdmin(currentUser);

  // Feed State
  const [posts, setPosts] = useState<FeedPost[]>(() => ChurchFeedStore.getFeedPosts(currentUser));
  const [activeFilter, setActiveFilter] = useState<'all' | 'announcements' | 'testimonies' | 'reflections' | 'saved' | 'my_posts'>('all');
  const [searchOpen, setSearchOpen] = useState(false);
  const collectionKey='bjc-collections-'+currentUser.id;
  const [collections,setCollections]=useState<Record<string,string>>(()=>{
    try{return JSON.parse(localStorage.getItem(collectionKey)||'{}');}catch{return {};}
  });
  const [collection,setCollection]=useState('');
  const [loading,setLoading]=useState(!posts.length);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [feedSearchQuery, setFeedSearchQuery] = useState('');
  const [displayCount, setDisplayCount] = useState<number>(10);
  const [isRefreshing, setIsRefreshing] = useState(false);

  // Modals & Lightbox State
  const [selectedLightboxImage, setSelectedLightboxImage] = useState<string | null>(null);
  const [whoReactedPost, setWhoReactedPost] = useState<FeedPost | null>(null);
  const [commentingPostId, setCommentingPostId] = useState<string | null>(null);
  const [sharingState, setSharingState] = useState<{ post: FeedPost; mode: ShareModalMode } | null>(null);
  const [isCreatePostModalOpen, setIsCreatePostModalOpen] = useState(false);
  const [highlightedPostId, setHighlightedPostId] = useState<string | null>(null);
  const [reportingPostInfo, setReportingPostInfo] = useState<{
    postId: string;
    commentId?: string | null;
    authorName?: string;
  } | null>(null);
  const [isAdminModerationOpen, setIsAdminModerationOpen] = useState(false);
  const [isCreateAnnouncementOpen, setIsCreateAnnouncementOpen] = useState(false);
  const [editingPost, setEditingPost] = useState<FeedPost | null>(null);
  const [editContent, setEditContent] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [isDownloadModalOpen, setIsDownloadModalOpen] = useState(false);

  // Lock body scroll whenever any modal, lightbox, or composer modal is open
  const isAnyModalActive = Boolean(
    isCreateAnnouncementOpen ||
    isCreatePostModalOpen ||
    editingPost ||
    selectedLightboxImage ||
    whoReactedPost ||
    commentingPostId ||
    sharingState ||
    reportingPostInfo ||
    isAdminModerationOpen ||
    isDownloadModalOpen
  );

  useEffect(() => {
    if (!isAnyModalActive) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [isAnyModalActive]);

  // Sync and Realtime Listener
  const refreshFeed = async () => {
    setIsRefreshing(true);
    try {
      const fresh = await ChurchFeedStore.fetchFeedPostsFromCloud(currentUser);
      setPosts(fresh);
    } finally {
      setIsRefreshing(false);
    }
  };

  useEffect(() => {
    // Initial fetch from Supabase cloud
    ChurchFeedStore.fetchFeedPostsFromCloud(currentUser).then(p => {
      if (p) setPosts(p);
    }).catch(()=>{}).finally(()=>setLoading(false));

    const handleFeedChange = () => {
      setPosts(ChurchFeedStore.getFeedPosts(currentUser));
    };

    const handleWindowFocus = () => {
      ChurchFeedStore.fetchFeedPostsFromCloud(currentUser).then(p => {
        if (p) setPosts(p);
      });
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        ChurchFeedStore.fetchFeedPostsFromCloud(currentUser).then(p => {
          if (p) setPosts(p);
        });
      }
    };

    const handlePullRefresh = (e: Event) => {
      const tab = (e as CustomEvent<{ tab?: string }>).detail?.tab;
      if (!tab || tab === 'feed' || tab === 'home') {
        refreshFeed();
      }
    };

    // 1. Local event & storage listeners
    window.addEventListener('bjc_feed_change', handleFeedChange);
    window.addEventListener('storage', handleFeedChange);
    window.addEventListener('focus', handleWindowFocus);
    window.addEventListener('bjc_pull_refresh', handlePullRefresh);
    document.addEventListener('visibilitychange', handleVisibilityChange);

    // 2. Realtime WebSocket subscription to Supabase cloud
    const unsubscribeRealtime = ChurchFeedStore.subscribeToFeedRealtime((fresh) => {
      if (fresh) setPosts(fresh);
    });

    // 3. Low-overhead background safety-sync (only when page is active, every 3 minutes)
    // Note: Live updates are delivered instantly via Supabase Realtime WebSocket above
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        ChurchFeedStore.fetchFeedPostsFromCloud(currentUser).then(p => {
          if (p) setPosts(p);
        });
      }
    }, 180000);

    return () => {
      window.removeEventListener('bjc_feed_change', handleFeedChange);
      window.removeEventListener('storage', handleFeedChange);
      window.removeEventListener('focus', handleWindowFocus);
      window.removeEventListener('bjc_pull_refresh', handlePullRefresh);
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      unsubscribeRealtime();
      clearInterval(pollTimer);
    };
  }, [currentUser]);

  // Focus and highlight a specific post (used by shared post deep-links)
  const focusPostById = useCallback((postId: string) => {
    if (!postId) return;
    setActiveFilter('all');
    setFeedSearchQuery('');
    setDisplayCount((prev) => Math.max(prev, posts.length + 20, 50));
    setHighlightedPostId(postId);

    setTimeout(() => {
      const el = document.getElementById(`post-${postId}`);
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 120);

    setTimeout(() => {
      setHighlightedPostId((curr) => (curr === postId ? null : curr));
    }, 3200);
  }, [posts.length]);

  useEffect(() => {
    const pendingHighlight = localStorage.getItem('bjc_highlight_post_id');
    if (pendingHighlight && posts.some((p) => p.id === pendingHighlight)) {
      localStorage.removeItem('bjc_highlight_post_id');
      focusPostById(pendingHighlight);
    }
  }, [posts, focusPostById]);

  useEffect(() => {
    const onFocusPost = (e: Event) => {
      const detail = (e as CustomEvent<{ postId?: string }>).detail;
      if (detail?.postId) {
        localStorage.removeItem('bjc_highlight_post_id');
        focusPostById(detail.postId);
      }
    };
    const onFeedSearch = (e: Event) => {
      const detail = (e as CustomEvent<{ query?: string }>).detail;
      setFeedSearchQuery(detail?.query || '');
    };
    window.addEventListener('bjc_focus_post', onFocusPost);
    window.addEventListener('bjc_feed_search', onFeedSearch);
    return () => {
      window.removeEventListener('bjc_focus_post', onFocusPost);
      window.removeEventListener('bjc_feed_search', onFeedSearch);
    };
  }, [focusPostById]);

  const handleToggleSave = (postId: string) => {
    ChurchFeedStore.toggleSavePost(postId, currentUser);
    setPosts(ChurchFeedStore.getFeedPosts(currentUser));
  };

  // Handle Reactions smoothly without full page reload
  const handleReact = (postId: string, reactionType: FeedReactionType) => {
    const updated = ChurchFeedStore.reactToPost(postId, currentUser, reactionType);
    if (updated) {
      setPosts(ChurchFeedStore.getFeedPosts(currentUser));
    }
  };

  // Moderation & Post Actions
  const handleTogglePin = async (post: FeedPost) => {
    if (!isAdmin) return;
    const nextPinned = !post.isPinned;
    await ChurchFeedStore.togglePinAnnouncement(post.id, nextPinned, currentUser);
    try {
      await AdminAnnouncementService.togglePin(post.id, nextPinned);
    } catch {}
    setPosts(ChurchFeedStore.getFeedPosts(currentUser));
  };

  const handleToggleHide = async (post: FeedPost) => {
    if (!isAdmin) return;
    await ChurchFeedStore.setPostHidden(post.id, !post.isHidden, currentUser);
    setPosts(ChurchFeedStore.getFeedPosts(currentUser));
  };

  const handleToggleCommentsEnabled = async (post: FeedPost) => {
    if (!isAdmin) return;
    await ChurchFeedStore.setPostCommentsEnabled(post.id, !post.commentsEnabled, currentUser);
    setPosts(ChurchFeedStore.getFeedPosts(currentUser));
  };

  const handleDeletePost = async (post: FeedPost) => {
    if (window.confirm('Are you sure you want to delete this post?')) {
      await ChurchFeedStore.deletePost(post.id, currentUser);
      if (post.postType === 'announcement') {
        try {
          await AdminAnnouncementService.deleteAnnouncement(post.id);
        } catch {}
      }
      setPosts(ChurchFeedStore.getFeedPosts(currentUser));
      refreshFeed();
    }
  };

  const handleOpenEditModal = (post: FeedPost) => {
    setEditingPost(post);
    setEditContent(post.content);
    setEditTitle(post.announcementTitle || '');
  };

  const handleSaveEdit = async () => {
    if (!editingPost) return;
    await ChurchFeedStore.editPost(
      editingPost.id, 
      editContent, 
      undefined, 
      editingPost.postType === 'announcement' ? editTitle : undefined,
      currentUser
    );
    setEditingPost(null);
    setPosts(ChurchFeedStore.getFeedPosts(currentUser));
  };

  // Filter Posts: Strictly pinned announcements only
  const pinnedAnnouncements = posts.filter(p => !p.isHidden && p.postType === 'announcement' && p.isPinned === true && p.announcementPriority === 'pinned');
  const pendingReportsCount = isAdmin
    ? ChurchFeedStore.getReports().filter((r) => r.status === 'pending').length
    : 0;

  const filteredPosts = posts.filter(p => {
    // If regular member, hide hidden posts
    if (!isAdmin && p.isHidden) return false;

    const q = feedSearchQuery.trim().toLowerCase();
    if (q) {
      const hay = `${p.authorName} ${p.content} ${p.announcementTitle || ''} ${p.category || ''}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }

    if (activeFilter === 'announcements') {
      return p.postType === 'announcement';
    }
    if (activeFilter === 'testimonies') {
      return p.category === 'Testimony';
    }
    if (activeFilter === 'reflections') {
      return p.category === 'Scripture Reflection' || p.category === 'Bible Verse Reflection';
    }
    if (activeFilter === 'saved') {
      return Boolean(p.isSaved) && (!collection || collections[p.id]===collection);
    }
    if (activeFilter === 'my_posts') {
      return p.authorId === currentUser.id;
    }
    return true; // 'all'
  });

  const secondaryFilters = [
    { id: 'testimonies', label: 'Testimonies', icon: Heart },
    { id: 'reflections', label: 'Scriptures', icon: BookOpen },
    { id: 'saved', label: 'Saved', icon: Bookmark },
    { id: 'my_posts', label: 'My posts', icon: Users }
  ] as const;

  const commentingPost = commentingPostId
    ? posts.find((p) => p.id === commentingPostId) || null
    : null;
  const album=selectedLightboxImage ? posts.find(p=>p.imageUrls?.includes(selectedLightboxImage))?.imageUrls || [selectedLightboxImage] : [];
  const visiblePosts = filteredPosts.slice(0, displayCount);

  return (
    <div className="community-feed">
      <div className="community-page">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-0 sm:gap-8 items-start">
          <main className="lg:col-span-8 min-w-0">
            <div className="feed-heading">
              <h1 className="community-title">Church feed</h1>
              {isAdmin && (
                <button className="lg:hidden" onClick={() => setIsAdminModerationOpen(true)} aria-label="Moderation Queue">
                  <Shield size={20} /> {pendingReportsCount || ''}
                </button>
              )}
              <button onClick={() => setSearchOpen(!searchOpen)} aria-label="Search feed" aria-expanded={searchOpen}>
                <Search size={21} />
              </button>
            </div>
            {searchOpen && (
              <input autoFocus type="search" placeholder="Search posts and people" aria-label="Search posts and people"
                value={feedSearchQuery} onChange={event => {
                  window.dispatchEvent(new CustomEvent('bjc_feed_search', { detail: { query: event.target.value } }));
                }}
                className="w-full border rounded-xl p-3 my-2 bg-transparent" />
            )}
            <div className="feed-tabs">
              <button aria-pressed={activeFilter === 'all'} onClick={() => { setActiveFilter('all'); setFiltersOpen(false); }}>For you</button>
              <button aria-pressed={activeFilter === 'announcements'} onClick={() => { setActiveFilter('announcements'); setFiltersOpen(false); }}>Announcements</button>
              <button aria-expanded={filtersOpen} aria-pressed={activeFilter !== 'all' && activeFilter !== 'announcements'}
                onClick={() => setFiltersOpen(!filtersOpen)}><SlidersHorizontal size={16} /> Filters</button>
            </div>
            {filtersOpen && (
              <div className="grid grid-cols-2 gap-2 my-3">
                {secondaryFilters.map(({id, label, icon: Icon}) => (
                  <button key={id} className="community-tool" aria-pressed={activeFilter === id}
                    onClick={() => setActiveFilter(id)}><Icon size={16} />{label}</button>
                ))}
                <button className="community-tool col-span-2" onClick={refreshFeed} disabled={isRefreshing}>
                  <RefreshCw size={15} className={isRefreshing ? 'animate-spin' : ''} /> Refresh feed
                </button>
              </div>
            )}
            {!filtersOpen && secondaryFilters.some(f => f.id === activeFilter) && (
              <button className="community-tool my-2" onClick={() => setActiveFilter('all')}>
                {secondaryFilters.find(f => f.id === activeFilter)?.label} <X size={14}/>
              </button>
            )}

            {/* Search filter active notice */}
            {feedSearchQuery.trim() && (
              <div className="mx-3 sm:mx-0 flex items-center justify-between gap-2 px-4 py-2.5 rounded-2xl bg-white/95 dark:bg-[#13161E]/95 backdrop-blur-md border border-[#3B82F6]/30 text-xs text-slate-700 dark:text-slate-200 shadow-xs">
                <div className="flex items-center gap-2 truncate">
                  <Search className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                  <span className="truncate">
                    Filtering posts for <strong className="text-slate-900 dark:text-white">&ldquo;{feedSearchQuery}&rdquo;</strong> ({filteredPosts.length})
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setFeedSearchQuery('');
                    window.dispatchEvent(new CustomEvent('bjc_feed_search', { detail: { query: '' } }));
                  }}
                  className="text-[11px] font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline shrink-0 cursor-pointer"
                >
                  Clear
                </button>
              </div>
            )}

            {/* 1. PINNED ANNOUNCEMENT HERO SECTION */}
            {!feedSearchQuery.trim() && (activeFilter === 'all' || activeFilter === 'announcements') && <PinnedAnnouncementHero
              pinnedPosts={pinnedAnnouncements}
              currentUser={currentUser}
              onNavigate={onNavigate}
              onOpenCreateAnnouncement={() => setIsCreateAnnouncementOpen(true)}
              onEditPost={handleOpenEditModal}
              onDeletePost={handleDeletePost}
              onTogglePin={handleTogglePin}
              onOpenImageLightbox={(url) => setSelectedLightboxImage(url)}
              onOpenComments={(post) => setCommentingPostId(post.id)}
              onOpenWhoReacted={(post) => setWhoReactedPost(post)}
              onReact={handleReact}
            />}

            {activeFilter === 'all' && !feedSearchQuery.trim() && (
              <button className="feed-compose" onClick={() => setIsCreatePostModalOpen(true)}>
                {currentUser.avatar ? <img src={currentUser.avatar} alt="" /> :
                  <span className="home-symbol">{currentUser.name.charAt(0)}</span>}
                <span className="flex-1 text-left">Share with your church…</span>
                <span className="home-symbol"><PenLine size={18} /></span>
              </button>
            )}
            {activeFilter==='saved'&&<label className="block p-3 text-sm">Collection on this device
              <select aria-label="Saved collection" className="community-tool ml-2 bg-transparent max-w-full" value={collection} onChange={e=>setCollection(e.target.value)}>
                <option value="">All saved</option>
                {[...new Set(Object.values(collections))].map(c=><option className="text-slate-900" key={c}>{c}</option>)}
              </select>
            </label>}
            <div className="feed-list">
              {loading && !posts.length ? <div role="status" aria-label="Loading posts" className="space-y-3 p-4 motion-safe:animate-pulse">
                <div className="rounded-xl h-10 bg-slate-400/15 w-1/2"/>
                <div className="rounded-xl h-32 bg-slate-400/15"/>
              </div> : visiblePosts.length > 0 ? (
                visiblePosts.map(post => (
                  <div
                    key={post.id}
                    id={`post-${post.id}`}
                    className={`rounded-2xl transition-all duration-500 ${
                      highlightedPostId === post.id
                        ? 'ring-2 ring-[#3B82F6] ring-offset-2 ring-offset-[#F0F2F5] dark:ring-offset-[#0B0D12]'
                        : ''
                    }`}
                  >
                    {activeFilter==='saved'&&<label className="flex items-center px-4 gap-3 text-xs">Collection
                      <input key={collections[post.id]||''} defaultValue={collections[post.id]||''} placeholder="Add a collection name" maxLength={36}
                        className="flex-1 min-w-0 p-2 bg-transparent border-b border-slate-400/30"
                        onKeyDown={e=>{if(e.key==='Enter')e.currentTarget.blur();}}
                        onBlur={e=>{
                          const name=e.target.value.trim();
                          const next={...collections};
                          if(name)next[post.id]=name;else delete next[post.id];
                          localStorage.setItem(collectionKey,JSON.stringify(next));
                          setCollections(next);
                          if(collection)setCollection('');
                        }}/>
                    </label>}
                    <FeedPostCard
                      post={post}
                      currentUser={currentUser}
                      onReact={handleReact}
                      onOpenCommentsModal={(p) => setCommentingPostId(p.id)}
                      onOpenShareModal={(p, mode) => setSharingState({ post: p, mode })}
                      onToggleSave={handleToggleSave}
                      onOpenImageLightbox={(url) => setSelectedLightboxImage(url)}
                      onOpenWhoReacted={(p) => setWhoReactedPost(p)}
                      onOpenReportModal={(postId, commentId, authorName) => {
                        setReportingPostInfo({ postId, commentId, authorName });
                      }}
                      onEditPost={handleOpenEditModal}
                      onDeletePost={handleDeletePost}
                      onTogglePin={handleTogglePin}
                      onToggleHide={handleToggleHide}
                      onToggleCommentsEnabled={handleToggleCommentsEnabled}
                      onCommentAdded={() => {
                        setPosts(ChurchFeedStore.getFeedPosts(currentUser));
                      }}
                      onOpenOriginalPost={focusPostById}
                    />
                  </div>
                ))
              ) : (
                <div className="mx-3 sm:mx-0 rounded-2xl bg-white dark:bg-[#16181F] border border-stone-200 dark:border-white/[0.08] p-8 sm:p-10 text-center space-y-4 shadow-sm dark:shadow-lg dark:shadow-black/25">
                  <div className="w-12 h-12 rounded-2xl bg-[#2563EB]/10 dark:bg-[#2563EB]/15 border border-[#2563EB]/25 dark:border-[#2563EB]/30 flex items-center justify-center mx-auto text-[#2563EB] dark:text-[#60A5FA]">
                    <Sparkles className="w-6 h-6" />
                  </div>
                  {activeFilter === 'all' && !feedSearchQuery.trim() ? (
                    <>
                      <p className="text-sm sm:text-base font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto leading-relaxed">
                        No posts yet. Be the first to share something with your church community.
                      </p>
                      <button
                        type="button"
                        onClick={() => setIsCreatePostModalOpen(true)}
                        className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#193247] hover:bg-[#294860] text-white text-xs sm:text-sm font-semibold shadow-lg shadow-slate-900/10 transition active:scale-95 cursor-pointer"
                      >
                        <Plus className="w-4 h-4" />
                        <span>Create Post</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <p className="text-sm font-medium text-slate-700 dark:text-slate-200 max-w-md mx-auto">
                        {feedSearchQuery.trim()
                          ? `No posts matching "${feedSearchQuery}".`
                          : 'No posts in this view yet.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2.5">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveFilter('all');
                            setFeedSearchQuery('');
                          }}
                          className="px-4 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] border border-stone-200 dark:border-white/10 text-xs font-semibold text-slate-700 dark:text-slate-200 transition cursor-pointer"
                        >
                          Show All Posts
                        </button>
                        <button
                          type="button"
                          onClick={() => setIsCreatePostModalOpen(true)}
                          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#193247] hover:bg-[#294860] text-white text-xs font-semibold transition cursor-pointer"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>Create Post</span>
                        </button>
                      </div>
                    </>
                  )}
                </div>
              )}
            </div>

            {/* Pagination / Load More Posts */}
            {filteredPosts.length > visiblePosts.length && (
              <div className="text-center pt-2">
                <button
                  onClick={() => setDisplayCount(prev => prev + 6)}
                  className="px-6 py-2.5 rounded-full bg-white dark:bg-[#16181F] border border-stone-200 dark:border-white/[0.08] text-slate-700 dark:text-slate-200 hover:border-[#3B82F6]/50 text-xs font-semibold transition shadow-sm cursor-pointer inline-flex items-center gap-2"
                >
                  <span>Load More Posts</span>
                  <span className="text-[10px] text-slate-500 dark:text-slate-400">
                    ({visiblePosts.length} of {filteredPosts.length})
                  </span>
                </button>
              </div>
            )}

          </main>

          {/* ============================================================== */}
          {/* RIGHT SIDEBAR (Desktop lg:col-span-4)                          */}
          {/* ============================================================== */}
          <div className="hidden lg:block lg:col-span-4 min-w-0">
            <FeedSidebarRight
              currentUser={currentUser}
              onNavigate={onNavigate}
              isAdmin={isAdmin}
              pendingModerationCount={pendingReportsCount}
              onOpenModeration={() => setIsAdminModerationOpen(true)}
            />
          </div>

        </div>

      </div>

      {/* ============================================================== */}
      {/* 5. GRAND SACRED FOOTER (Preserved with Institutional Details)   */}
      {/* ============================================================== */}
      <details className="community-info">
        <summary>Church information &amp; resources</summary>
      <footer className="mt-4 bg-gradient-to-b from-[#111c2e] via-[#0c121e] to-[#070b12] text-white pt-12 pb-16 px-6 sm:px-10 border-t border-[#C5A46D]/30 shadow-2xl">
        <div className="bjc-app-container space-y-10">
          
          <div className="flex flex-col md:flex-row items-center md:items-start justify-between gap-6 pb-8 border-b border-white/10 text-center md:text-left">
            <div className="flex flex-col md:flex-row items-center gap-4">
              <div className="w-16 h-16 rounded-full p-1 bg-gradient-to-tr from-[#C5A46D] via-[#E6CA92] to-[#99793D] shadow-lg shrink-0">
                <img 
                  src="/icons/church-logo.png" 
                  alt="Beholding Jesus Church" 
                  className="w-full h-full rounded-full object-cover bg-white" 
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-center md:justify-start gap-2">
                  <h3 className="font-serif font-black text-xl sm:text-2xl tracking-wider text-white">
                    BEHOLDING JESUS CHURCH
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-[#C5A46D]/20 text-[#EADBB8] border border-[#C5A46D]/40 text-[9px] font-bold tracking-widest uppercase hidden sm:inline-block">
                    SANCTUARY
                  </span>
                </div>
                <p className="text-xs text-slate-300 font-sans tracking-wide max-w-md">
                  &ldquo;And we all, with unveiled face, beholding the glory of the Lord, are being transformed into the same image.&rdquo; — 2 Cor 3:18
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-center gap-2">
              <button 
                onClick={() => onNavigate('bible')}
                className="px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
              >
                <BookOpen className="w-3.5 h-3.5 text-gold" />
                <span>Read Scripture</span>
              </button>
              <button 
                onClick={() => onNavigate('community')}
                className="px-3.5 py-1.5 rounded-xl bg-white/5 hover:bg-white/10 text-white border border-white/10 text-xs font-medium transition flex items-center gap-1.5 cursor-pointer"
              >
                <Users className="w-3.5 h-3.5 text-gold" />
                <span>Messenger Chat</span>
              </button>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-4 gap-8 text-xs text-slate-300">
            
            {/* Col 1 */}
            <div className="space-y-3">
              <h4 className="font-serif font-bold text-sm text-gold uppercase tracking-wider flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5" />
                <span>Our Mission</span>
              </h4>
              <p className="leading-relaxed text-slate-400">
                We exist to glorify God by making passionate disciples of Jesus Christ who worship God, live in authentic community, and engage the world with the transformative power of the Gospel, empowered by the Holy Spirit to discover, develop, and deploy their spiritual gifts for the edification of the body and the advancement of God&apos;s Kingdom.
              </p>
              <div className="pt-1 flex items-center gap-2 text-stone-300">
                <span className="text-[11px] font-semibold text-white">Senior Pastor:</span>
                <span className="text-[11px] text-[#EADBB8] font-medium">John Eric Manjares</span>
              </div>
            </div>

            {/* Col 2 */}
            <div className="space-y-3">
              <h4 className="font-serif font-bold text-sm text-gold uppercase tracking-wider">
                Explore Sanctuary
              </h4>
              <ul className="space-y-2">
                <li>
                  <button onClick={() => onNavigate('feed')} className="hover:text-gold transition flex items-center gap-1.5 cursor-pointer">
                    <ChevronRight className="w-3 h-3 text-gold/60" /> Home Sanctuary Feed
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('bible')} className="hover:text-gold transition flex items-center gap-1.5 cursor-pointer">
                    <ChevronRight className="w-3 h-3 text-gold/60" /> Holy Bible & Audio
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('songs')} className="hover:text-gold transition flex items-center gap-1.5 cursor-pointer">
                    <ChevronRight className="w-3 h-3 text-gold/60" /> Worship Songs & Chords
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('community')} className="hover:text-gold transition flex items-center gap-1.5 cursor-pointer">
                    <ChevronRight className="w-3 h-3 text-gold/60" /> Messenger & Groups
                  </button>
                </li>
                <li>
                  <button onClick={() => onNavigate('events')} className="hover:text-gold transition flex items-center gap-1.5 cursor-pointer">
                    <ChevronRight className="w-3 h-3 text-gold/60" /> Events & Gatherings
                  </button>
                </li>
              </ul>
            </div>

            {/* Col 3 */}
            <div className="space-y-3">
              <h4 className="font-serif font-bold text-sm text-gold uppercase tracking-wider flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5" />
                <span>Gathering Times</span>
              </h4>
              <div className="space-y-2 text-slate-400">
                <div>
                  <div className="font-semibold text-white">Sunday Worship Gathering</div>
                  <div>9:00 AM – 11:30 AM • Main Sanctuary</div>
                </div>
                <div>
                  <div className="font-semibold text-white">Youth & NextGen Service</div>
                  <div>Saturday • 4:00 PM</div>
                </div>
                <div>
                  <div className="font-semibold text-white">Midweek Prayer & Intercession</div>
                  <div>Wednesday • 7:00 PM</div>
                </div>
              </div>
            </div>

            {/* Col 4 */}
            <div className="space-y-3">
              <h4 className="font-serif font-bold text-sm text-gold uppercase tracking-wider flex items-center gap-1.5">
                <MapPin className="w-3.5 h-3.5" />
                <span>Visit Us</span>
              </h4>
              <p className="text-slate-400 leading-relaxed">
                Beholding Jesus Church Sanctuary<br />
                2nd Flr. MV Villar Ave. Ph2 Central Camella Springville Molino 3, Bacoor, Cavite
              </p>
              <a 
                href="https://maps.google.com/?q=Beholding+Jesus+Church+Camella+Springville+Molino+3+Bacoor+Cavite"
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/15 text-gold border border-gold/30 text-[11px] font-semibold transition"
              >
                <MapPin className="w-3.5 h-3.5 text-gold" />
                <span>Open in Google Maps</span>
              </a>
              <div className="pt-1">
                <button
                  onClick={() => setIsDownloadModalOpen(true)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-gold hover:bg-[#b09058] text-slate-950 text-[11px] font-bold transition shadow-xs cursor-pointer"
                >
                  <Smartphone className="w-3.5 h-3.5" />
                  <span>Get Mobile App</span>
                </button>
              </div>
            </div>

          </div>

          <div className="pt-6 border-t border-white/10 flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-slate-400">
            <div>
              © 2026 Beholding Jesus Church. All rights reserved. Built with grace for the body of Christ.
            </div>
            <div className="flex items-center gap-4 text-slate-400">
              <span className="flex items-center gap-1 text-gold">
                <span>✝️</span> Soli Deo Gloria
              </span>
              <span>•</span>
              <span>Version 3.0.0</span>
            </div>
          </div>

        </div>
      </footer>
      </details>

      {/* ============================================================== */}
      {/* 6. MODALS & LIGHTBOXES                                          */}
      {/* ============================================================== */}
      
      {selectedLightboxImage && <MediaViewer files={album} initial={album.indexOf(selectedLightboxImage)}
        close={()=>setSelectedLightboxImage(null)}/>}

      {/* Who Reacted Modal */}
      <WhoReactedModal
        post={whoReactedPost}
        onClose={() => setWhoReactedPost(null)}
      />

      {/* Facebook-style Comment Popup Modal */}
      <CommentPopupModal
        post={commentingPost}
        currentUser={currentUser}
        onClose={() => setCommentingPostId(null)}
        onReact={handleReact}
        onOpenWhoReacted={(p) => setWhoReactedPost(p)}
        onOpenShare={(p) => setSharingState({ post: p, mode: 'menu' })}
        onOpenImageLightbox={(url) => setSelectedLightboxImage(url)}
        onOpenReportModal={(postId, commentId, authorName) => {
          setReportingPostInfo({ postId, commentId, authorName });
        }}
        onCommentsUpdated={() => setPosts(ChurchFeedStore.getFeedPosts(currentUser))}
      />

      {/* Share Post Modal */}
      <SharePostModal
        post={sharingState?.post || null}
        currentUser={currentUser}
        initialMode={sharingState?.mode || 'menu'}
        onClose={() => setSharingState(null)}
        onNavigate={onNavigate}
      />

      {/* Create Post Floating Modal */}
      {isCreatePostModalOpen && typeof document !== 'undefined' && createPortal(
        <div
          className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] animate-in fade-in duration-150"
          onClick={() => setIsCreatePostModalOpen(false)}
        >
          <div className="w-full max-w-lg flex flex-col max-h-full" onClick={(e) => e.stopPropagation()}>
            <CreatePostComposer
              currentUser={currentUser}
              isOpenAsModal={true}
              initialExpanded={true}
              onCloseModal={() => setIsCreatePostModalOpen(false)}
              onPostCreated={() => {
                setIsCreatePostModalOpen(false);
                setPosts(ChurchFeedStore.getFeedPosts(currentUser));
              }}
            />
          </div>
        </div>,
        document.body
      )}

      {/* Floating Bottom-Right Create Post Button (stacked cleanly above BJC AI button) */}
      <button
        type="button"
        onClick={() => setIsCreatePostModalOpen(true)}
        aria-label="Create new post"
        title="Create Post"
        className="bjc-bottom-control community-new-post fixed bottom-36 md:bottom-20 right-4 md:right-6 z-30 w-12 h-12 sm:w-13 sm:h-13 rounded-full bg-[#193247] hover:bg-[#294860] text-white shadow-xl shadow-slate-900/15 flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
      >
        <Plus className="w-6 h-6" />
      </button>

      {/* Report Post Modal */}
      <ReportPostModal
        reportInfo={reportingPostInfo}
        currentUser={currentUser}
        onClose={() => setReportingPostInfo(null)}
      />

      {/* Admin Moderation Modal */}
      <AdminModerationModal
        currentUser={currentUser}
        isOpen={isAdminModerationOpen}
        onClose={() => setIsAdminModerationOpen(false)}
        onRefreshFeed={() => setPosts(ChurchFeedStore.getFeedPosts(currentUser))}
      />

      {/* Admin Create Announcement Modal */}
      {isCreateAnnouncementOpen && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] animate-in fade-in duration-200"
          onClick={() => setIsCreateAnnouncementOpen(false)}
        >
          <div className="w-full max-w-lg flex flex-col max-h-full" onClick={(e) => e.stopPropagation()}>
            <CreatePostComposer
              currentUser={currentUser}
              isOpenAsModal={true}
              initialPostType="announcement"
              onCloseModal={() => setIsCreateAnnouncementOpen(false)}
              onPostCreated={() => {
                setIsCreateAnnouncementOpen(false);
                setPosts(ChurchFeedStore.getFeedPosts(currentUser));
              }}
            />
          </div>
        </div>,
        document.body
      )}

      {/* Edit Post Modal */}
      {editingPost && typeof document !== 'undefined' && createPortal(
        <div 
          className="fixed inset-0 z-[1100] bg-black/75 backdrop-blur-md flex items-center justify-center p-3 sm:p-5 pt-[max(env(safe-area-inset-top),16px)] pb-[max(env(safe-area-inset-bottom),16px)] animate-in fade-in duration-200"
          onClick={() => setEditingPost(null)}
        >
          <div 
            className="w-full max-w-lg bg-white dark:bg-[#16181F] border border-stone-200 dark:border-white/12 rounded-3xl shadow-2xl p-5 space-y-4 max-h-[calc(100dvh-2.5rem)] sm:max-h-[85vh] overflow-y-auto overscroll-contain text-slate-900 dark:text-slate-100"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-3 border-b border-stone-200 dark:border-white/10">
              <h3 className="font-bold text-base text-slate-900 dark:text-white">
                Edit {editingPost.postType === 'announcement' ? 'Announcement' : 'Post'}
              </h3>
              <button 
                onClick={() => setEditingPost(null)}
                className="min-w-[40px] min-h-[40px] w-10 h-10 rounded-full flex items-center justify-center text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/10 transition cursor-pointer"
                title="Close"
                aria-label="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {editingPost.postType === 'announcement' && (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Announcement Title
                </label>
                <input
                  type="text"
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white focus:outline-none focus:border-[#3B82F6]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Post Content
              </label>
              <textarea
                rows={5}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                className="w-full p-3 rounded-2xl bg-stone-50 dark:bg-[#0B0D12] border border-stone-200 dark:border-white/10 text-xs sm:text-sm text-slate-900 dark:text-white resize-none focus:outline-none focus:border-[#3B82F6]"
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2 border-t border-stone-200 dark:border-white/10">
              <button
                onClick={() => setEditingPost(null)}
                className="px-4 py-2 rounded-xl text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white text-xs font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveEdit}
                className="px-5 py-2 rounded-xl bg-[#193247] hover:bg-[#294860] text-white font-semibold text-xs transition cursor-pointer"
              >
                Save Changes
              </button>
            </div>
          </div>
        </div>,
        document.body
      )}

      {/* Download App Modal */}
      <DownloadAppModal
        isOpen={isDownloadModalOpen}
        onClose={() => setIsDownloadModalOpen(false)}
      />

    </div>
  );
};
