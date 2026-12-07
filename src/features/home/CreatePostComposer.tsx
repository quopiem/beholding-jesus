import React, { useState, useRef, useEffect } from 'react';
import { 
  Image as ImageIcon, X, Send, Bell, Users, Lock, Globe,
  Smile, AlertCircle, Video, ChevronDown, Tag, ShieldOff, Clock
} from 'lucide-react';
import { UserProfile, FeedPostType, PrayerAudience, PostAudience, FeedFeeling, MemberRestriction } from '../../types';
import { isChurchAdmin, ChurchFeedStore } from '../../services/churchFeedStore';
import { ChurchDataStore } from '../../services/churchDataStore';
import { MemberModerationService } from '../../services/memberModerationService';

interface CreatePostComposerProps {
  currentUser: UserProfile;
  isOpenAsModal?: boolean;
  initialPostType?: FeedPostType;
  initialExpanded?: boolean;
  onCloseModal?: () => void;
  onPostCreated: () => void;
}

const FEELING_OPTIONS: FeedFeeling[] = [
  { emoji: '🙏', label: 'Grateful' },
  { emoji: '✨', label: 'Blessed' },
  { emoji: '🙌', label: 'Thankful' },
  { emoji: '🎵', label: 'Worshiping' },
  { emoji: '💪', label: 'Encouraged' },
  { emoji: '📖', label: 'Studying the Word' },
  { emoji: '🤝', label: 'Serving in Ministry' },
  { emoji: '❤️', label: 'Loved' },
  { emoji: '🕊️', label: 'Peaceful' },
  { emoji: '😢', label: 'Seeking Prayer' }
];

const POST_CATEGORIES = [
  { label: 'Personal Update', emoji: '💬' },
  { label: 'Testimony', emoji: '✨' },
  { label: 'Scripture Reflection', emoji: '📖' },
  { label: 'Prayer Encouragement', emoji: '🙏' },
  { label: 'Worship Team', emoji: '🎵' },
  { label: 'Jesus Gen Youth', emoji: '🔥' },
  { label: 'Multi Media', emoji: '🎥' },
  { label: 'Ministry Activity', emoji: '🤝' }
];

export const CreatePostComposer: React.FC<CreatePostComposerProps> = ({
  currentUser,
  isOpenAsModal = false,
  initialPostType = 'community',
  initialExpanded = false,
  onCloseModal,
  onPostCreated
}) => {
  const [isExpanded, setIsExpanded] = useState(isOpenAsModal || initialExpanded);
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<string>('Personal Update');
  const [postType, setPostType] = useState<FeedPostType>(initialPostType);
  const [audience, setAudience] = useState<PostAudience>('community');
  const [prayerAudience, setPrayerAudience] = useState<PrayerAudience>('community');
  const [targetGroupId, setTargetGroupId] = useState<string>('');
  const [targetGroupName, setTargetGroupName] = useState<string>('');
  const [selectedFeeling, setSelectedFeeling] = useState<FeedFeeling | undefined>(undefined);
  const [showFeelingPicker, setShowFeelingPicker] = useState(false);
  const [imageUrls, setImageUrls] = useState<string[]>([]);
  const [videoUrl, setVideoUrl] = useState<string | undefined>(undefined);
  const [isProcessingMedia, setIsProcessingMedia] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Announcement fields (Admin exclusive)
  const [announcementTitle, setAnnouncementTitle] = useState('');
  const [announcementPriority, setAnnouncementPriority] = useState<'pinned' | 'high' | 'normal'>('normal');
  const [eventDate, setEventDate] = useState('');
  const [eventTime, setEventTime] = useState('');
  const [eventLocation, setEventLocation] = useState('');
  const [actionButtonLabel, setActionButtonLabel] = useState('');
  const [actionButtonUrl, setActionButtonUrl] = useState('');

  const fileInputRef = useRef<HTMLInputElement>(null);
  const isAdmin = isChurchAdmin(currentUser);
  const ministries = ChurchDataStore.getMinistries();

  const [postRestriction, setPostRestriction] = useState<MemberRestriction | null>(() =>
    MemberModerationService.getActiveRestriction(currentUser.id, 'post', currentUser.username)
  );

  useEffect(() => {
    const syncRestriction = () => {
      setPostRestriction(
        MemberModerationService.getActiveRestriction(currentUser.id, 'post', currentUser.username)
      );
    };
    syncRestriction();
    const timer = setInterval(syncRestriction, 30000);
    window.addEventListener('bjc_member_restrictions_change', syncRestriction);
    window.addEventListener('storage', syncRestriction);
    return () => {
      clearInterval(timer);
      window.removeEventListener('bjc_member_restrictions_change', syncRestriction);
      window.removeEventListener('storage', syncRestriction);
    };
  }, [currentUser.id, currentUser.username]);

  const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    setIsProcessingMedia(true);
    setErrorMessage(null);

    try {
      for (const file of Array.from(files)) {
        const uploaded = await ChurchFeedStore.uploadFeedMedia(file);
        if (uploaded.type === 'video') {
          setVideoUrl(uploaded.url);
        } else {
          setImageUrls(prev => [...prev, uploaded.url]);
        }
      }
    } catch (err: any) {
      setErrorMessage(err?.message || 'Could not process attachment.');
    } finally {
      setIsProcessingMedia(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const removeImage = (index: number) => {
    setImageUrls(prev => prev.filter((_, idx) => idx !== index));
  };

  const handleClose = () => {
    setIsExpanded(false);
    setShowFeelingPicker(false);
    setErrorMessage(null);
    if (onCloseModal) onCloseModal();
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isUploading || isProcessingMedia) return;

    if (!content.trim() && imageUrls.length === 0 && !videoUrl) {
      setErrorMessage('Please enter a message or attach a photo/video to share.');
      return;
    }

    if (postType === 'announcement' && !announcementTitle.trim()) {
      setErrorMessage('Please provide a title for this official announcement.');
      return;
    }

    const liveRestriction = MemberModerationService.getActiveRestriction(currentUser.id, 'post', currentUser.username);
    if (liveRestriction) {
      setPostRestriction(liveRestriction);
      setErrorMessage(MemberModerationService.formatRestrictionMessage(liveRestriction, 'post'));
      return;
    }

    if (currentUser.isSuspended) {
      setErrorMessage('Your account posting privileges are currently suspended.');
      return;
    }

    setIsUploading(true);
    setErrorMessage(null);

    try {
      const effectiveType: FeedPostType = postType === 'announcement'
        ? (isAdmin ? 'announcement' : 'community')
        : postType;

      const resolvedAudience: PostAudience =
        effectiveType === 'prayer_request'
          ? (prayerAudience === 'private' ? 'private' : prayerAudience === 'group' ? 'group' : 'community')
          : audience;

      await ChurchFeedStore.createPost({
        author: currentUser,
        content,
        imageUrls,
        videoUrl,
        category: effectiveType === 'prayer_request' ? 'Prayer Request' : category,
        feeling: selectedFeeling,
        audience: resolvedAudience,
        ministryLabel: resolvedAudience === 'ministry' || resolvedAudience === 'group'
          ? (targetGroupName || category)
          : undefined,
        postType: effectiveType,
        prayerAudience: effectiveType === 'prayer_request' ? prayerAudience : undefined,
        targetGroupId: (resolvedAudience === 'group' || resolvedAudience === 'ministry')
          ? (targetGroupId || currentUser.groupRooms?.[0] || currentUser.ministryIds?.[0])
          : undefined,
        targetGroupName: (resolvedAudience === 'group' || resolvedAudience === 'ministry')
          ? (targetGroupName || 'Fellowship Group')
          : undefined,
        announcementTitle: isAdmin && effectiveType === 'announcement' ? announcementTitle : undefined,
        announcementPriority: isAdmin && effectiveType === 'announcement' ? announcementPriority : undefined,
        eventDate: eventDate.trim() || undefined,
        eventTime: eventTime.trim() || undefined,
        eventLocation: eventLocation.trim() || undefined,
        actionButtonLabel: actionButtonLabel.trim() || undefined,
        actionButtonUrl: actionButtonUrl.trim() || undefined
      });

      // Reset composer cleanly
      setContent('');
      setImageUrls([]);
      setVideoUrl(undefined);
      setSelectedFeeling(undefined);
      setShowFeelingPicker(false);
      setAnnouncementTitle('');
      setEventDate('');
      setEventTime('');
      setEventLocation('');
      setActionButtonLabel('');
      setActionButtonUrl('');
      setIsExpanded(false);

      if (onCloseModal) onCloseModal();
      onPostCreated();
    } catch (err: any) {
      console.error('Failed to create post:', err);
      setErrorMessage(err?.message || 'An error occurred while publishing your post.');
    } finally {
      setIsUploading(false);
    }
  };

  const firstName = currentUser.name.split(' ')[0] || 'believer';

  return (
    <div className={
      isOpenAsModal
        ? "w-full max-w-xl bg-white dark:bg-[#161922] text-slate-900 dark:text-stone-100 rounded-t-3xl sm:rounded-3xl shadow-2xl border border-stone-200 dark:border-white/12 flex flex-col max-h-[92dvh] overflow-hidden"
        : "rounded-none sm:rounded-3xl bg-white dark:bg-[#13161E] text-slate-900 dark:text-stone-100 border-y sm:border border-stone-200/80 dark:border-white/[0.08] shadow-[0_2px_12px_rgba(15,23,42,0.03)] dark:shadow-[0_12px_32px_rgba(0,0,0,0.4)] p-3.5 sm:p-4 transition-colors"
    }>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        multiple
        className="hidden"
        onChange={handleFileSelect}
      />
      
      {/* Top collapsed Facebook-inspired composer card */}
      {postRestriction ? (
        <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/70 flex items-start gap-3">
          <div className="w-9 h-9 rounded-xl bg-rose-100 dark:bg-rose-900/60 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
            <ShieldOff className="w-4 h-4" />
          </div>
          <div className="flex-1 min-w-0 space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-xs sm:text-sm text-rose-900 dark:text-rose-200">
                Posting Temporarily Restricted
              </span>
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900/70 text-[10px] font-bold text-rose-700 dark:text-rose-200">
                <Clock className="w-3 h-3" />
                {MemberModerationService.formatRemainingTime(postRestriction.restrictedUntil)} left
              </span>
            </div>
            <p className="text-xs text-rose-700 dark:text-rose-300 leading-relaxed">
              {MemberModerationService.formatRestrictionMessage(postRestriction, 'post')}
            </p>
          </div>
          {isOpenAsModal && (
            <button
              type="button"
              onClick={handleClose}
              className="p-1 text-rose-500 hover:text-rose-700 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          )}
        </div>
      ) : !isExpanded ? (
        <div className="space-y-3">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 sm:w-11 sm:h-11 rounded-full p-[2px] bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#6366F1] shrink-0 shadow-xs">
              <div className="w-full h-full rounded-full p-[1.5px] bg-white dark:bg-[#13161E]">
                <img 
                  src={currentUser.avatar || '/icons/church-logo.png'} 
                  alt={currentUser.name} 
                  className="w-full h-full rounded-full object-cover bg-stone-100 dark:bg-stone-900"
                />
              </div>
            </div>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="flex-1 bg-stone-100/80 hover:bg-stone-200/70 dark:bg-[#1B1F2A] dark:hover:bg-[#232836] text-left px-4 py-2.5 sm:py-3 rounded-full text-xs sm:text-sm text-slate-500 dark:text-stone-400 border border-stone-200/70 dark:border-white/[0.06] hover:border-stone-300 dark:hover:border-white/15 transition cursor-pointer truncate"
            >
              Share a testimony, verse, or moment, {firstName}...
            </button>
          </div>

          {/* Quick Action Pills */}
          <div className="flex items-center justify-between pt-2.5 border-t border-stone-200/70 dark:border-white/[0.06] gap-1.5">
            <div className="flex items-center gap-1.5 sm:gap-2 overflow-x-auto no-scrollbar">
              <button
                type="button"
                onClick={() => {
                  setIsExpanded(true);
                  fileInputRef.current?.click();
                }}
                className="px-3 py-1.5 rounded-full bg-emerald-50/80 hover:bg-emerald-100 dark:bg-emerald-500/10 dark:hover:bg-emerald-500/20 text-emerald-700 dark:text-emerald-300 border border-emerald-200/60 dark:border-emerald-500/20 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 active:scale-95"
              >
                <ImageIcon className="w-3.5 h-3.5 shrink-0" />
                <span>Photo / Video</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setIsExpanded(true);
                  setShowFeelingPicker(true);
                }}
                className="px-3 py-1.5 rounded-full bg-amber-50/80 hover:bg-amber-100 dark:bg-amber-500/10 dark:hover:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-200/60 dark:border-amber-500/20 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 active:scale-95"
              >
                <Smile className="w-3.5 h-3.5 shrink-0" />
                <span>Feeling / Mood</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setPostType('community');
                  setAudience('group');
                  setIsExpanded(true);
                }}
                className="px-3 py-1.5 rounded-full bg-indigo-50/80 hover:bg-indigo-100 dark:bg-indigo-500/10 dark:hover:bg-indigo-500/20 text-indigo-700 dark:text-indigo-300 border border-indigo-200/60 dark:border-indigo-500/20 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer shrink-0 active:scale-95"
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Fellowship</span>
              </button>
            </div>

            <button
              type="button"
              onClick={() => setIsExpanded(true)}
              className="px-3.5 sm:px-4 py-1.5 sm:py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] text-white text-xs font-bold flex items-center gap-1.5 transition cursor-pointer shrink-0 shadow-md active:scale-95"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Post</span>
            </button>
          </div>
        </div>
      ) : (
        /* Expanded Composer Form */
        <form 
          onSubmit={handleSubmit} 
          className={isOpenAsModal ? "flex-1 flex flex-col min-h-0 overflow-hidden" : "space-y-4 animate-in fade-in duration-150"}
        >
          {/* Header */}
          <div className={
            isOpenAsModal
              ? "shrink-0 px-4 py-3.5 border-b border-stone-200 dark:border-white/10 bg-white dark:bg-[#181A22] flex items-center justify-between z-10"
              : "flex items-center justify-between pb-3 border-b border-stone-200 dark:border-white/10"
          }>
            <div className="flex items-center gap-3 min-w-0">
              <img 
                src={currentUser.avatar || '/icons/church-logo.png'} 
                alt={currentUser.name} 
                className="w-10 h-10 rounded-full object-cover border border-[#DDA74F]/40 shrink-0"
              />
              <div className="min-w-0">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="font-bold text-sm text-slate-900 dark:text-white truncate">{currentUser.name}</span>
                  {selectedFeeling && (
                    <span className="text-xs text-slate-500 dark:text-stone-400">
                      is feeling <strong className="text-[#99793D] dark:text-[#DDA74F]">{selectedFeeling.emoji} {selectedFeeling.label}</strong>
                    </span>
                  )}
                </div>

                {/* Audience / Privacy selector */}
                <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                  <button
                    type="button"
                    onClick={() => {
                      const nextOrder: PostAudience[] = ['community', 'ministry', 'group', 'private'];
                      const idx = nextOrder.indexOf(audience);
                      const next = nextOrder[(idx + 1) % nextOrder.length];
                      setAudience(next);
                      if (postType === 'prayer_request') {
                        setPrayerAudience(next === 'private' ? 'private' : next === 'group' || next === 'ministry' ? 'group' : 'community');
                      }
                    }}
                    className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-lg bg-stone-100 hover:bg-stone-200 dark:bg-[#242731] dark:hover:bg-[#2C303D] border border-stone-200 dark:border-white/10 text-[11px] font-semibold text-slate-700 dark:text-stone-200 transition cursor-pointer"
                    title="Change post audience / privacy"
                  >
                    {audience === 'private' ? (
                      <><Lock className="w-3 h-3 text-amber-500 dark:text-amber-400" /><span>Only Me / Pastoral Care</span></>
                    ) : audience === 'group' ? (
                      <><Users className="w-3 h-3 text-purple-500 dark:text-purple-400" /><span>Fellowship Group</span></>
                    ) : audience === 'ministry' ? (
                      <><Users className="w-3 h-3 text-blue-500 dark:text-blue-400" /><span>Ministry Team</span></>
                    ) : (
                      <><Globe className="w-3 h-3 text-emerald-500 dark:text-emerald-400" /><span>Church Community</span></>
                    )}
                    <ChevronDown className="w-3 h-3 text-slate-400 dark:text-stone-400" />
                  </button>
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleClose}
              className="w-9 h-9 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-white/8 dark:hover:bg-white/15 text-slate-500 dark:text-stone-300 hover:text-slate-900 dark:hover:text-white flex items-center justify-center transition cursor-pointer shrink-0"
              title="Close"
              aria-label="Close composer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Scrollable Body */}
          <div className={isOpenAsModal ? "flex-1 overflow-y-auto p-4 space-y-3.5 overscroll-contain" : "space-y-3.5"}>
            {/* Post Type Switcher */}
            <div className="flex items-center gap-1.5 p-1 rounded-2xl bg-stone-100 dark:bg-[#111318] border border-stone-200/80 dark:border-white/8 text-xs">
              <button
                type="button"
                onClick={() => {
                  setPostType('community');
                  if (category === 'Prayer Request' || category === 'Official Announcement') {
                    setCategory('Personal Update');
                  }
                }}
                className={`flex-1 py-1.5 px-2 rounded-xl font-bold transition text-center cursor-pointer ${
                  postType === 'community' 
                    ? 'bg-[#2563EB] text-white shadow-xs' 
                    : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                💬 Community Post
              </button>
              <button
                type="button"
                onClick={() => {
                  setPostType('prayer_request');
                  setCategory('Prayer Request');
                }}
                className={`flex-1 py-1.5 px-2 rounded-xl font-bold transition text-center cursor-pointer ${
                  postType === 'prayer_request' 
                    ? 'bg-rose-600 text-white shadow-xs' 
                    : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
                }`}
              >
                🙌 Prayer Request
              </button>
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => {
                    setPostType('announcement');
                    setCategory('Official Announcement');
                  }}
                  className={`flex-1 py-1.5 px-2 rounded-xl font-bold transition text-center cursor-pointer flex items-center justify-center gap-1 ${
                    postType === 'announcement' 
                      ? 'bg-gradient-to-r from-[#DDA74F] to-amber-300 text-slate-950 shadow-xs' 
                      : 'text-slate-600 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white'
                  }`}
                >
                  <Bell className="w-3.5 h-3.5" />
                  <span>Announcement</span>
                </button>
              )}
            </div>

            {/* Ministry / Fellowship Group selector when audience is ministry or group */}
            {(audience === 'ministry' || audience === 'group') && postType !== 'announcement' && (
              <div className="flex items-center gap-2 p-2.5 rounded-2xl bg-stone-100 dark:bg-[#22252F] border border-stone-200 dark:border-white/10 text-xs">
                <Users className="w-4 h-4 text-purple-500 dark:text-purple-400 shrink-0" />
                <span className="text-slate-700 dark:text-stone-300 font-semibold shrink-0">Target:</span>
                <select
                  value={targetGroupId}
                  onChange={(e) => {
                    const val = e.target.value;
                    setTargetGroupId(val);
                    const minMatch = ministries.find(m => m.id === val);
                    setTargetGroupName(minMatch ? minMatch.name : val === 'fellowship' ? 'Sanctuary Fellowship' : '');
                  }}
                  className="flex-1 bg-white dark:bg-[#16181F] border border-stone-200 dark:border-white/10 rounded-xl px-2.5 py-1.5 text-xs text-slate-900 dark:text-white focus:outline-none"
                >
                  <option value="fellowship">Sanctuary Fellowship</option>
                  {ministries.map(m => (
                    <option key={m.id} value={m.id}>{m.name}</option>
                  ))}
                </select>
              </div>
            )}

            {/* Prayer Request Privacy & Audience Options */}
            {postType === 'prayer_request' && (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-500/10 border border-rose-200 dark:border-rose-500/25 space-y-2">
                <div className="flex items-center justify-between text-[11px] font-bold text-rose-700 dark:text-rose-300 uppercase tracking-wide">
                  <span>🙌 Prayer Privacy</span>
                  <span>{prayerAudience === 'private' ? 'Confidential' : prayerAudience === 'group' ? 'Fellowship Group' : 'Church Wide'}</span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {[
                    { id: 'community', label: 'Church Family', icon: Globe, color: 'text-emerald-500 dark:text-emerald-400' },
                    { id: 'group', label: 'Fellowship', icon: Users, color: 'text-sky-500 dark:text-sky-400' },
                    { id: 'private', label: 'Pastoral Care', icon: Lock, color: 'text-amber-500 dark:text-amber-400' }
                  ].map(opt => {
                    const Icon = opt.icon;
                    const active = prayerAudience === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => {
                          setPrayerAudience(opt.id as PrayerAudience);
                          setAudience(opt.id as PostAudience);
                        }}
                        className={`p-2 rounded-xl border text-center transition cursor-pointer flex flex-col items-center gap-1 ${
                          active
                            ? 'bg-white dark:bg-[#181A22] border-rose-500 dark:border-rose-400 text-slate-900 dark:text-white shadow-xs'
                            : 'bg-white/60 dark:bg-[#111318]/60 border-stone-200 dark:border-white/8 text-slate-500 dark:text-stone-400 hover:border-stone-300 dark:hover:border-white/20'
                        }`}
                      >
                        <Icon className={`w-4 h-4 ${opt.color}`} />
                        <span className="text-[11px] font-bold leading-tight">{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Admin Announcement Fields */}
            {postType === 'announcement' && isAdmin && (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-[#DDA74F]/10 border border-amber-200 dark:border-[#DDA74F]/25 space-y-2.5">
                <div className="text-xs font-bold text-[#99793D] dark:text-[#DDA74F] flex items-center gap-1.5">
                  <Bell className="w-4 h-4" />
                  <span>OFFICIAL ANNOUNCEMENT DETAILS</span>
                </div>
                <input
                  type="text"
                  placeholder="Announcement Title *"
                  value={announcementTitle}
                  onChange={(e) => setAnnouncementTitle(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-xs sm:text-sm text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none focus:ring-2 focus:ring-[#DDA74F]"
                  required
                />
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <select
                    value={announcementPriority}
                    onChange={(e: any) => setAnnouncementPriority(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-xs text-slate-900 dark:text-white focus:outline-none"
                  >
                    <option value="pinned">📌 Pin to Top of Feed</option>
                    <option value="high">High Priority</option>
                    <option value="normal">Normal Announcement</option>
                  </select>
                  <input
                    type="text"
                    placeholder="Event Date (Optional)"
                    value={eventDate}
                    onChange={(e) => setEventDate(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none"
                  />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                  <input
                    type="text"
                    placeholder="Event Time (Optional)"
                    value={eventTime}
                    onChange={(e) => setEventTime(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none"
                  />
                  <input
                    type="text"
                    placeholder="Location (Optional)"
                    value={eventLocation}
                    onChange={(e) => setEventLocation(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl bg-white dark:bg-[#111318] border border-stone-200 dark:border-white/15 text-xs text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 focus:outline-none"
                  />
                </div>
              </div>
            )}

            {/* Ministry / Community Category Chips */}
            {postType === 'community' && (
              <div className="space-y-1.5">
                <div className="text-[11px] font-semibold text-slate-500 dark:text-stone-400 flex items-center gap-1">
                  <Tag className="w-3 h-3 text-[#B8860B] dark:text-[#DDA74F]" />
                  <span>Category / Ministry:</span>
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {POST_CATEGORIES.map(cat => (
                    <button
                      key={cat.label}
                      type="button"
                      onClick={() => setCategory(cat.label)}
                      className={`px-2.5 py-1 rounded-full text-[11px] font-semibold transition cursor-pointer flex items-center gap-1 ${
                        category === cat.label
                          ? 'bg-[#DDA74F] text-slate-950 font-bold shadow-xs'
                          : 'bg-stone-100 dark:bg-[#22252F] text-slate-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-[#2C303D] border border-stone-200/80 dark:border-white/5'
                      }`}
                    >
                      <span>{cat.emoji}</span>
                      <span>{cat.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* Feeling / Activity Picker */}
            {showFeelingPicker && (
              <div className="p-3 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 space-y-2 animate-in fade-in duration-150">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-slate-800 dark:text-stone-200">How are you feeling or what are you doing?</span>
                  {selectedFeeling && (
                    <button
                      type="button"
                      onClick={() => setSelectedFeeling(undefined)}
                      className="text-[11px] text-rose-500 dark:text-rose-400 hover:underline cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {FEELING_OPTIONS.map((f) => {
                    const active = selectedFeeling?.label === f.label;
                    return (
                      <button
                        key={f.label}
                        type="button"
                        onClick={() => {
                          setSelectedFeeling(active ? undefined : f);
                          setShowFeelingPicker(false);
                        }}
                        className={`px-2.5 py-1 rounded-full text-xs flex items-center gap-1.5 transition cursor-pointer ${
                          active
                            ? 'bg-[#2563EB] text-white font-bold'
                            : 'bg-white dark:bg-[#22252F] hover:bg-stone-100 dark:hover:bg-[#2C303D] text-slate-700 dark:text-stone-300 border border-stone-200 dark:border-transparent'
                        }`}
                      >
                        <span>{f.emoji}</span>
                        <span>{f.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Textarea */}
            <textarea
              rows={4}
              placeholder={
                postType === 'prayer_request'
                  ? `Share your prayer request or praise with your church family, ${firstName}...`
                  : postType === 'announcement'
                  ? 'Write the official church announcement...'
                  : `What would you like to share with the church family, ${firstName}?`
              }
              value={content}
              onChange={(e) => setContent(e.target.value)}
              className="w-full p-3.5 rounded-2xl bg-stone-50 dark:bg-[#111318] border border-stone-200 dark:border-white/10 text-slate-900 dark:text-white placeholder:text-slate-400 dark:placeholder:text-stone-500 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB] resize-none leading-relaxed"
              autoFocus
            />

            {/* Video Preview */}
            {videoUrl && (
              <div className="relative rounded-2xl overflow-hidden bg-black border border-white/15">
                <video src={videoUrl} controls playsInline className="w-full max-h-60 object-contain" />
                <button
                  type="button"
                  onClick={() => setVideoUrl(undefined)}
                  className="absolute top-2 right-2 p-1.5 rounded-full bg-black/75 hover:bg-black text-white transition cursor-pointer"
                  title="Remove Video"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Attached Images Preview Grid */}
            {imageUrls.length > 0 && (
              <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                {imageUrls.map((url, index) => (
                  <div key={index} className="relative rounded-2xl overflow-hidden aspect-video sm:aspect-square bg-black border border-white/10">
                    <img src={url} alt={`Upload ${index + 1}`} className="w-full h-full object-cover" />
                    <button
                      type="button"
                      onClick={() => removeImage(index)}
                      className="absolute top-1.5 right-1.5 p-1 rounded-full bg-black/75 hover:bg-black text-white transition cursor-pointer"
                      title="Remove Image"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            )}

            {isProcessingMedia && (
              <div className="text-xs text-[#3B82F6] font-semibold animate-pulse">
                Optimizing photo/video attachment...
              </div>
            )}

            {errorMessage && (
              <div className="flex items-center gap-2 p-3 rounded-xl bg-rose-500/15 border border-rose-500/30 text-rose-300 text-xs">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{errorMessage}</span>
              </div>
            )}
          </div>

          {/* Footer controls */}
          <div className={
            isOpenAsModal
              ? "shrink-0 p-3.5 border-t border-stone-200 dark:border-white/10 bg-white dark:bg-[#181A22] flex items-center justify-between gap-2 z-10 pb-[max(env(safe-area-inset-bottom),14px)]"
              : "flex flex-wrap items-center justify-between gap-2 pt-2.5 border-t border-stone-200 dark:border-white/10"
          }>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={isProcessingMedia}
                className="px-3 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-[#22252F] dark:hover:bg-[#2B2F3C] text-slate-700 dark:text-stone-200 text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer"
                title="Add Photo or Video"
              >
                <ImageIcon className="w-4 h-4 text-emerald-500 dark:text-emerald-400" />
                <Video className="w-4 h-4 text-sky-500 dark:text-sky-400 hidden xs:inline" />
                <span>Photo / Video</span>
              </button>

              <button
                type="button"
                onClick={() => setShowFeelingPicker(!showFeelingPicker)}
                className={`px-3 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition cursor-pointer ${
                  showFeelingPicker || selectedFeeling
                    ? 'bg-amber-500/15 dark:bg-amber-500/20 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                    : 'bg-stone-100 hover:bg-stone-200 dark:bg-[#22252F] dark:hover:bg-[#2B2F3C] text-slate-700 dark:text-stone-200'
                }`}
                title="Add Feeling or Activity"
              >
                <Smile className="w-4 h-4 text-amber-500 dark:text-amber-400" />
                <span className="hidden sm:inline">Feeling</span>
              </button>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <button
                type="button"
                onClick={handleClose}
                className="px-3.5 py-2 rounded-xl text-slate-500 dark:text-stone-400 hover:text-slate-900 dark:hover:text-white text-xs font-semibold transition cursor-pointer"
              >
                Cancel
              </button>

              <button
                type="submit"
                disabled={isUploading || isProcessingMedia || (!content.trim() && imageUrls.length === 0 && !videoUrl)}
                className="px-5 py-2 rounded-xl bg-[#2563EB] hover:bg-[#1D4ED8] disabled:opacity-45 text-white font-bold text-xs shadow-lg flex items-center gap-1.5 transition cursor-pointer active:scale-95"
              >
                <Send className="w-3.5 h-3.5" />
                <span>{isUploading ? 'Publishing...' : postType === 'prayer_request' ? 'Share Prayer' : 'Post'}</span>
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
};
