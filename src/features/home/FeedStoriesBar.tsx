import React, { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  MessageCircle,
  Plus,
  Send,
  Sparkles,
  X,
  Check,
  Radio,
} from 'lucide-react';
import { FeedPost, UserProfile } from '../../types';
import { ChurchDataStore } from '../../services/churchDataStore';
import { PresenceService } from '../../services/presenceService';

interface FeedStoriesBarProps {
  currentUser: UserProfile;
  posts: FeedPost[];
  onNavigate: (tab: string) => void;
  onOpenCreatePost: () => void;
  onFocusPost?: (postId: string) => void;
}

const QUICK_FAITH_NOTES = [
  '🙏 Praying for everyone today',
  '📖 Psalm 23:1 — The Lord is my shepherd',
  '✨ Grateful for Sunday worship!',
  '💛 Available for fellowship & prayer',
];

export const FeedStoriesBar: React.FC<FeedStoriesBarProps> = ({
  currentUser,
  posts,
  onNavigate,
  onOpenCreatePost,
  onFocusPost,
}) => {
  const [users, setUsers] = useState<UserProfile[]>(() => ChurchDataStore.getUsers());
  const [presenceTick, setPresenceTick] = useState(0);
  const [faithNotesMap, setFaithNotesMap] = useState<Record<string, string>>(() =>
    PresenceService.getAllFaithNotes()
  );
  const [isNoteModalOpen, setIsNoteModalOpen] = useState(false);
  const [draftNote, setDraftNote] = useState('');
  const [isSavingNote, setIsSavingNote] = useState(false);
  const [selectedMember, setSelectedMember] = useState<UserProfile | null>(null);
  const [openingDm, setOpeningDm] = useState(false);
  const [failedAvatars, setFailedAvatars] = useState<Record<string, boolean>>({});

  const markAvatarFailed = (id: string) => {
    setFailedAvatars((prev) => (prev[id] ? prev : { ...prev, [id]: true }));
  };

  const getInitials = (name: string) => {
    const parts = (name || 'BJC').trim().split(/\s+/);
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return (parts[0]?.slice(0, 2) || 'BJ').toUpperCase();
  };

  useEffect(() => {
    let mounted = true;
    ChurchDataStore.fetchUsersFromCloud()
      .then((cloudUsers) => {
        if (mounted && Array.isArray(cloudUsers)) {
          setUsers(cloudUsers);
        }
      })
      .catch(() => {});

    const onUsersChange = () => {
      if (mounted) setUsers(ChurchDataStore.getUsers());
    };
    const onPresenceChange = () => {
      if (mounted) {
        setPresenceTick((t) => t + 1);
        setFaithNotesMap(PresenceService.getAllFaithNotes());
      }
    };

    window.addEventListener('bjc_users_change', onUsersChange);
    window.addEventListener('bjc_presence_change', onPresenceChange);
    return () => {
      mounted = false;
      window.removeEventListener('bjc_users_change', onUsersChange);
      window.removeEventListener('bjc_presence_change', onPresenceChange);
    };
  }, []);

  const myNote = faithNotesMap[currentUser.id] || '';
  const onlineCount = useMemo(() => {
    void presenceTick;
    return PresenceService.getOnlineCount(true);
  }, [presenceTick]);

  const storyMembers = useMemo(() => {
    void presenceTick;
    return users
      .filter((u) => u.id && u.id !== 'guest-visitor' && u.id !== currentUser.id)
      .sort((a, b) => {
        const aOnline = PresenceService.isUserOnline(a.id) ? 1 : 0;
        const bOnline = PresenceService.isUserOnline(b.id) ? 1 : 0;
        if (aOnline !== bOnline) return bOnline - aOnline;

        const aNote = faithNotesMap[a.id] ? 1 : 0;
        const bNote = faithNotesMap[b.id] ? 1 : 0;
        if (aNote !== bNote) return bNote - aNote;

        return a.name.localeCompare(b.name);
      })
      .slice(0, 18);
  }, [users, currentUser.id, faithNotesMap, presenceTick]);

  const latestPostByAuthor = useMemo(() => {
    const map = new Map<string, FeedPost>();
    for (const post of posts) {
      if (!post.isHidden && !map.has(post.authorId)) {
        map.set(post.authorId, post);
      }
    }
    return map;
  }, [posts]);

  const handleOpenNoteEditor = () => {
    setDraftNote(myNote);
    setIsNoteModalOpen(true);
  };

  const handleSaveNote = async (noteText: string) => {
    setIsSavingNote(true);
    try {
      const cleanNote = noteText.trim().slice(0, 60);
      PresenceService.setUserFaithNote(currentUser.id, cleanNote);
      await PresenceService.updateFaithNote(cleanNote);
      setFaithNotesMap(PresenceService.getAllFaithNotes());
      setIsNoteModalOpen(false);
    } finally {
      setIsSavingNote(false);
    }
  };

  const handleMessageMember = async (target: UserProfile) => {
    if (!currentUser.id || currentUser.id === 'guest-visitor') {
      setSelectedMember(null);
      onNavigate('fellowship');
      return;
    }
    setOpeningDm(true);
    try {
      const pair = [currentUser.id, target.id].sort().join('_');
      const dmRoomId = `dm_${pair}`;
      localStorage.setItem('bjc_last_active_room_id', dmRoomId);
      window.dispatchEvent(new CustomEvent('bjc_open_chat_room', { detail: { roomId: dmRoomId } }));

      const existingRooms = await ChurchDataStore.fetchChatRoomsFromCloud(true);
      const exists = existingRooms.some((r) => r.id === dmRoomId);
      if (!exists) {
        await ChurchDataStore.createChatRoomInCloud({
          id: dmRoomId,
          title: target.name,
          type: 'direct',
          avatar: target.avatar || '/icons/church-logo.png',
          createdBy: currentUser.id,
        });
      }
      setSelectedMember(null);
      onNavigate('fellowship');
    } catch {
      setSelectedMember(null);
      onNavigate('fellowship');
    } finally {
      setOpeningDm(false);
    }
  };

  const selectedNote = selectedMember ? faithNotesMap[selectedMember.id] : '';
  const selectedOnline = selectedMember ? PresenceService.isUserOnline(selectedMember.id) : false;
  const selectedLatestPost = selectedMember ? latestPostByAuthor.get(selectedMember.id) : undefined;

  return (
    <>
      <section
        aria-label="Fellowship stories and faith notes"
        className="rounded-none sm:rounded-3xl bg-white/95 dark:bg-[#13161E]/95 backdrop-blur-md border-y sm:border border-stone-200/80 dark:border-white/[0.08] shadow-xs px-3.5 py-3 sm:px-4 sm:py-3.5 transition-colors"
      >
        {/* Header bar */}
        <div className="flex items-center justify-between gap-2 mb-2.5">
          <div className="flex items-center gap-2">
            <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-stone-400">
              Fellowship Moments
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-[10px] font-bold text-emerald-700 dark:text-emerald-300">
              <Radio className="w-2.5 h-2.5" />
              <span>{onlineCount} active</span>
            </span>
          </div>

          <button
            type="button"
            onClick={() => onNavigate('fellowship')}
            className="text-[11px] font-semibold text-[#B8860B] dark:text-[#DDA74F] hover:underline cursor-pointer"
          >
            Open Chat &rarr;
          </button>
        </div>

        {/* Horizontal IG-style Story & Note Rings */}
        <div className="flex items-start gap-3.5 overflow-x-auto no-scrollbar pt-3 pb-1">
          {/* 1. Self Faith Note / Share Story Tile */}
          <button
            type="button"
            onClick={handleOpenNoteEditor}
            className="group relative flex flex-col items-center w-[70px] shrink-0 cursor-pointer focus:outline-none"
          >
            {/* Floating Thought Bubble */}
            <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 max-w-[74px] px-2 py-0.5 rounded-full bg-white dark:bg-[#1E2230] border border-stone-200 dark:border-white/15 shadow-sm text-[9.5px] font-medium text-slate-700 dark:text-stone-200 truncate pointer-events-none">
              {myNote ? myNote : 'Faith note…'}
            </div>

            <div className="relative p-[2.5px] rounded-full bg-gradient-to-tr from-[#DDA74F] via-amber-400 to-rose-400 shadow-xs group-hover:scale-105 transition-transform duration-200">
              <div className="p-[2px] rounded-full bg-white dark:bg-[#13161E]">
                <img
                  src={currentUser.avatar || '/icons/church-logo.png'}
                  alt={currentUser.name}
                  className="w-14 h-14 rounded-full object-cover bg-stone-100 dark:bg-stone-900"
                />
              </div>
              <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 rounded-full bg-gradient-to-tr from-[#2563EB] to-[#6366F1] text-white border-2 border-white dark:border-[#13161E] flex items-center justify-center shadow-xs">
                <Plus className="w-3 h-3 stroke-[2.75]" />
              </span>
            </div>

            <span className="mt-1.5 text-[11px] font-semibold text-slate-700 dark:text-stone-200 truncate w-full text-center">
              Your Note
            </span>
          </button>

          {/* 2. Church Family Story Rings */}
          {storyMembers.map((member) => {
            const isOnline = PresenceService.isUserOnline(member.id);
            const note = faithNotesMap[member.id];
            const memberPost = latestPostByAuthor.get(member.id);
            const hasHighlight = Boolean(isOnline || note || memberPost);

            return (
              <button
                key={member.id}
                type="button"
                onClick={() => setSelectedMember(member)}
                className="group relative flex flex-col items-center w-[70px] shrink-0 cursor-pointer focus:outline-none"
              >
                {note && (
                  <div
                    className="absolute -top-2.5 left-1/2 -translate-x-1/2 z-10 max-w-[74px] px-2 py-0.5 rounded-full bg-white dark:bg-[#1E2230] border border-amber-300/70 dark:border-[#DDA74F]/35 shadow-sm text-[9.5px] font-medium text-slate-800 dark:text-stone-100 truncate pointer-events-none"
                    title={note}
                  >
                    {note}
                  </div>
                )}

                <div
                  className={`relative p-[2.5px] rounded-full transition-transform duration-200 group-hover:scale-105 ${
                    hasHighlight
                      ? 'bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#6366F1] shadow-xs'
                      : 'bg-stone-200 dark:bg-white/15'
                  }`}
                >
                  <div className="p-[2px] rounded-full bg-white dark:bg-[#13161E]">
                    {member.avatar && !failedAvatars[member.id] ? (
                      <img
                        src={member.avatar}
                        alt={member.name}
                        onError={() => markAvatarFailed(member.id)}
                        className="w-14 h-14 rounded-full object-cover bg-stone-100 dark:bg-stone-900"
                      />
                    ) : (
                      <div className="w-14 h-14 rounded-full bg-gradient-to-br from-[#1E293B] via-[#312E81] to-[#1E1B4B] text-[#F4C978] flex items-center justify-center font-bold text-sm tracking-wide">
                        {getInitials(member.name)}
                      </div>
                    )}
                  </div>
                  {isOnline && (
                    <span
                      className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-full bg-emerald-500 border-2 border-white dark:border-[#13161E] shadow-xs"
                      title="Active Now"
                    />
                  )}
                </div>

                <span className="mt-1.5 text-[11px] font-medium text-slate-700 dark:text-stone-300 truncate w-full text-center group-hover:text-slate-950 dark:group-hover:text-white">
                  {member.name.split(' ')[0]}
                </span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Faith Note Quick Editor Modal */}
      {isNoteModalOpen &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={() => setIsNoteModalOpen(false)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-md rounded-3xl bg-white dark:bg-[#161922] border border-stone-200 dark:border-white/12 shadow-2xl p-5 space-y-4 text-slate-900 dark:text-white"
            >
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-2xl bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#6366F1] flex items-center justify-center text-white shadow-sm">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold">Share a Faith Note</h3>
                    <p className="text-[11px] text-slate-500 dark:text-stone-400">
                      Visible above your avatar in Feed &amp; Fellowship
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsNoteModalOpen(false)}
                  className="p-1.5 rounded-full text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div className="relative">
                <input
                  type="text"
                  maxLength={60}
                  value={draftNote}
                  onChange={(e) => setDraftNote(e.target.value)}
                  placeholder="Share a quick prayer, verse, or encouragement..."
                  className="w-full px-4 py-3 rounded-2xl bg-stone-50 dark:bg-[#0F1219] border border-stone-200 dark:border-white/12 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#DDA74F]"
                />
                <span className="absolute right-3 top-1/2 -translate-y-1/2 text-[10px] font-semibold text-slate-400">
                  {draftNote.length}/60
                </span>
              </div>

              <div className="flex flex-wrap gap-1.5">
                {QUICK_FAITH_NOTES.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setDraftNote(preset)}
                    className="px-2.5 py-1 rounded-full bg-stone-100 hover:bg-stone-200 dark:bg-white/[0.06] dark:hover:bg-white/[0.12] text-[11px] font-medium text-slate-700 dark:text-stone-300 transition cursor-pointer"
                  >
                    {preset}
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-stone-200 dark:border-white/10">
                <button
                  type="button"
                  onClick={() => {
                    setIsNoteModalOpen(false);
                    onOpenCreatePost();
                  }}
                  className="px-3.5 py-2 rounded-xl bg-stone-100 hover:bg-stone-200 dark:bg-white/[0.07] dark:hover:bg-white/[0.12] text-xs font-semibold text-slate-700 dark:text-stone-200 transition cursor-pointer"
                >
                  Create Full Post
                </button>

                <div className="flex items-center gap-2">
                  {myNote && (
                    <button
                      type="button"
                      disabled={isSavingNote}
                      onClick={() => handleSaveNote('')}
                      className="px-3 py-2 rounded-xl text-xs font-semibold text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition cursor-pointer"
                    >
                      Clear
                    </button>
                  )}
                  <button
                    type="button"
                    disabled={isSavingNote}
                    onClick={() => handleSaveNote(draftNote)}
                    className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#2563EB] to-[#4F46E5] text-white text-xs font-bold shadow-md hover:opacity-95 transition active:scale-95 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <Check className="w-3.5 h-3.5" />
                    <span>{isSavingNote ? 'Sharing...' : 'Share Note'}</span>
                  </button>
                </div>
              </div>
            </div>
          </div>,
          document.body
        )}

      {/* Member Story / Moment Preview Modal */}
      {selectedMember &&
        createPortal(
          <div
            className="fixed inset-0 z-[9999] bg-black/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-150"
            onClick={() => setSelectedMember(null)}
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="w-full max-w-sm rounded-3xl overflow-hidden bg-gradient-to-b from-[#171C28] via-[#11151E] to-[#0B0D14] text-white border border-white/15 shadow-2xl"
            >
              {/* Top Story Header */}
              <div className="p-4 flex items-center justify-between border-b border-white/10">
                <div className="flex items-center gap-3 min-w-0">
                  <div className="p-[2px] rounded-full bg-gradient-to-tr from-[#F59E0B] via-[#EC4899] to-[#6366F1] shrink-0">
                    <img
                      src={selectedMember.avatar || '/icons/church-logo.png'}
                      alt={selectedMember.name}
                      className="w-10 h-10 rounded-full object-cover bg-slate-900"
                    />
                  </div>
                  <div className="min-w-0">
                    <div className="font-bold text-sm truncate">{selectedMember.name}</div>
                    <div className="text-[11px] text-slate-300 flex items-center gap-1.5 truncate">
                      <span
                        className={`w-2 h-2 rounded-full ${
                          selectedOnline ? 'bg-emerald-400' : 'bg-slate-500'
                        }`}
                      />
                      <span>
                        {selectedOnline
                          ? 'Active Now'
                          : PresenceService.getLastSeenText(selectedMember.id)}
                      </span>
                      {selectedMember.ministryLabel && (
                        <>
                          <span>•</span>
                          <span className="text-[#F4C978] truncate">{selectedMember.ministryLabel}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setSelectedMember(null)}
                  className="p-1.5 rounded-full text-slate-300 hover:text-white hover:bg-white/10 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Moment Body */}
              <div className="p-5 space-y-4">
                {selectedNote ? (
                  <div className="p-4 rounded-2xl bg-gradient-to-br from-[#DDA74F]/15 via-white/[0.04] to-purple-500/15 border border-[#DDA74F]/30 text-center space-y-1.5">
                    <div className="text-[10px] font-bold uppercase tracking-[0.16em] text-[#F4C978]">
                      Current Faith Note
                    </div>
                    <p className="text-base font-medium leading-relaxed text-white">
                      &ldquo;{selectedNote}&rdquo;
                    </p>
                  </div>
                ) : (
                  <div className="p-4 rounded-2xl bg-white/[0.04] border border-white/10 text-center space-y-1">
                    <p className="text-xs text-slate-300">
                      {selectedMember.roleTitle || 'Beholding Jesus Church Member'}
                    </p>
                    <p className="text-[11px] text-slate-400">
                      Connected in the Beholding Jesus Church community.
                    </p>
                  </div>
                )}

                {selectedLatestPost && (
                  <div className="rounded-2xl bg-white/[0.04] border border-white/10 overflow-hidden">
                    {selectedLatestPost.imageUrls?.[0] && (
                      <img
                        src={selectedLatestPost.imageUrls[0]}
                        alt="Recent moment"
                        className="w-full h-40 object-cover"
                      />
                    )}
                    <div className="p-3 space-y-1.5">
                      <div className="flex items-center justify-between text-[10px] text-slate-400">
                        <span className="font-semibold text-[#F4C978]">Recent Feed Post</span>
                        <span>{selectedLatestPost.category || 'Fellowship'}</span>
                      </div>
                      <p className="text-xs text-slate-200 line-clamp-3 leading-relaxed">
                        {selectedLatestPost.content}
                      </p>
                      {onFocusPost && (
                        <button
                          type="button"
                          onClick={() => {
                            const id = selectedLatestPost.id;
                            setSelectedMember(null);
                            onFocusPost(id);
                          }}
                          className="text-[11px] font-semibold text-blue-400 hover:underline cursor-pointer"
                        >
                          Jump to post &rarr;
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>

              {/* Footer DM Action */}
              <div className="p-4 pt-0 flex items-center gap-2">
                <button
                  type="button"
                  disabled={openingDm}
                  onClick={() => handleMessageMember(selectedMember)}
                  className="w-full py-2.5 px-4 rounded-2xl bg-gradient-to-r from-[#2563EB] via-[#4F46E5] to-[#7C3AED] hover:opacity-95 text-white text-xs font-bold shadow-lg flex items-center justify-center gap-2 transition active:scale-95 cursor-pointer disabled:opacity-50"
                >
                  <MessageCircle className="w-4 h-4" />
                  <span>
                    {openingDm
                      ? 'Opening Chat...'
                      : `Message ${selectedMember.name.split(' ')[0]}`}
                  </span>
                  <Send className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          </div>,
          document.body
        )}
    </>
  );
};
