import React, { useState, useRef, useEffect, useMemo } from 'react';
import { 
  Users, Search, MoreHorizontal, Paperclip,
  Smile, Send, CheckCheck, Pin, SquarePen, Heart, 
  Sparkles, CheckCircle2, X, Plus, ChevronLeft, ChevronDown,
  Trash2, Image as ImageIcon, Camera, MessageSquare, User, Mail, Phone, ExternalLink, Shield, Maximize2,
  CornerUpLeft, Reply, Film, Download, ZoomIn, ZoomOut, Bell, BellRing, Play, Pause, Circle,
  ThumbsUp, Mic, Forward, UserPlus, LogOut, EyeOff, BookOpen, Share2, Clock, ShieldOff
} from 'lucide-react';
import { HeaderDialog } from '../../components/HeaderDialog';
import { ChurchFeedStore } from '../../services/churchFeedStore';
import { ChatShare, pollOptions, type ShareKind } from './ChatShare';
import { FindMessages } from './FindMessages';
import { VoiceNote } from './VoiceNote';
import { useRoomSignals } from './useRoomSignals';
import { useChatReading } from './useChatReading';
import { ChurchDataStore } from '../../services/churchDataStore';
import { UserProfile, BibleNote, SharedPostSummary, MemberRestriction } from '../../types';
import { supabase } from '../../lib/supabase';
import { NotificationService } from '../../services/notificationService';
import { PushNotificationService } from '../../services/pushNotificationService';
import { PresenceService, formatLastSeenTimestamp } from '../../services/presenceService';
import { MemberModerationService } from '../../services/memberModerationService';
import { BibleService } from '../bible/bibleService';

// Available faith & community reaction emojis
const COMMUNITY_EMOJIS = [
  { emoji: '❤️', label: 'Love' },
  { emoji: '🙏', label: 'Praying for you' },
  { emoji: '👍', label: 'Agree' },
  { emoji: '🔥', label: 'Holy Spirit / Fire' },
  { emoji: '✝️', label: 'Cross / Faith' },
  { emoji: '🙌', label: 'Praise' },
  { emoji: '😊', label: 'Blessing' },
  { emoji: '🕊️', label: 'Peace / Dove' }
];

interface ReactionItem {
  emoji: string;
  count: number;
  reacted: boolean;
  userIds?: string[];
}

interface ChatMessageItem {
  id: string;
  senderId: string;
  senderName: string;
  senderAvatar: string;
  senderRole?: string;
  isMe: boolean;
  content: string;
  timestamp: string;
  createdAt?: string;
  isDelivered?: boolean;
  status?: 'sending' | 'failed' | 'sent';
  reactions?: ReactionItem[];
}

interface ParsedMessage {
  reply: {
    id: string;
    senderName: string;
    text: string;
  } | null;
  sharedPost: SharedPostSummary | null;
  voice?: string;
  photoUrl: string | null;
  videoUrl: string | null;
  caption: string;
}

// Clean preview snippet from media/reply prefixes for lobby
function cleanPreviewText(raw: string): string {
  if (!raw) return '';
  if (raw.includes('[VOICE:')) return 'Voice note';
  if (raw.includes('[SHARED_POST:')) return '📌 Shared post';
  if (raw.includes('[PHOTO:')) return '📷 Photo';
  if (raw.includes('[VIDEO:')) return '🎥 Video';
  if (raw.startsWith('[REPLY:')) {
    const afterReply = raw.replace(/^\[REPLY:[^\]]+\]\s*/, '');
    if (afterReply.includes('[SHARED_POST:')) return '📌 Shared post';
    if (afterReply.includes('[PHOTO:')) return '📷 Photo';
    if (afterReply.includes('[VIDEO:')) return '🎥 Video';
    return afterReply || 'Replied to a message';
  }
  return raw;
}

// Format human-friendly Messenger timestamps (e.g., Just now, 5m, 1:25 PM, Yesterday, Wed, Nov 2)
function formatMessengerTimestamp(dateInput: number | string | Date): string {
  if (!dateInput) return 'Just now';
  const d = new Date(dateInput);
  if (isNaN(d.getTime())) return typeof dateInput === 'string' ? dateInput : 'Just now';

  const now = new Date();
  const diffMs = now.getTime() - d.getTime();
  const diffMinutes = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMs / (1000 * 60 * 60));

  if (diffMinutes < 1) return 'Just now';
  if (diffMinutes < 60) return `${diffMinutes}m`;
  
  const isToday = now.toDateString() === d.toDateString();
  if (isToday) {
    return d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
  }

  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (yesterday.toDateString() === d.toDateString()) {
    return 'Yesterday';
  }

  if (diffHours < 24 * 6) {
    return d.toLocaleDateString([], { weekday: 'short' });
  }

  return d.toLocaleDateString([], { month: 'short', day: 'numeric' });
}

// Gentle pleasant sacred audio chime via Web Audio API (cross-platform, zero external files)
const playAestheticMessageChime = () => {
  try {
    const AudioCtx = window.AudioContext || (window as any).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const now = ctx.currentTime;
    
    // Tone 1: 659.25 Hz (E5)
    const osc1 = ctx.createOscillator();
    const gain1 = ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(659.25, now);
    gain1.gain.setValueAtTime(0.06, now);
    gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.35);
    osc1.connect(gain1);
    gain1.connect(ctx.destination);
    osc1.start(now);
    osc1.stop(now + 0.35);

    // Tone 2: 880 Hz (A5 - harmonious fifth above)
    const osc2 = ctx.createOscillator();
    const gain2 = ctx.createGain();
    osc2.type = 'sine';
    osc2.frequency.setValueAtTime(880, now + 0.08);
    gain2.gain.setValueAtTime(0.09, now + 0.08);
    gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.55);
    osc2.connect(gain2);
    gain2.connect(ctx.destination);
    osc2.start(now + 0.08);
    osc2.stop(now + 0.55);
  } catch (_) {}
};

interface ConversationItem {
  id: string;
  title: string;
  symbol?: string;
  avatar: string;
  isOnline?: boolean;
  type: 'group' | 'direct';
  lastMessage: string;
  timestamp: string;
  lastMessageTimestamp: number;
  unreadCount?: number;
  isDirectCheck?: boolean;
  memberCountText?: string;
  otherUserId?: string;
  memberIds?: string[];
}

const getCachedConversationsKey = (userId?: string) => `bjc_cached_conversations_${userId || 'guest'}`;
const cachedMessagesKey = (userId: string) => 'bjc_cached_room_messages_' + userId;

const INITIAL_DEFAULT_FELLOWSHIP: ConversationItem = {
  id: 'fellowship',
  title: 'Church-Wide Fellowship',
  symbol: '💬',
  avatar: '/icons/church-logo.png',
  type: 'group',
  lastMessage: 'Welcome to Beholding Jesus Church community!',
  timestamp: 'Just now',
  lastMessageTimestamp: Date.now(),
  unreadCount: 0,
  isDirectCheck: false,
  memberCountText: 'Church Fellowship Group',
  isOnline: false
};

// Aggregates all cached messages across versions to guarantee ZERO message loss
function loadAllCachedMessages(currentUserId?: string): Record<string, ChatMessageItem[]> {
  const result: Record<string, ChatMessageItem[]> = {};
  const seenIdsByRoom: Record<string, Set<string>> = {};

  const mergeIn = (rawObj: any) => {
    if (!rawObj || typeof rawObj !== 'object') return;
    for (const roomId of Object.keys(rawObj)) {
      const msgs = rawObj[roomId];
      if (!Array.isArray(msgs)) continue;
      if (!result[roomId]) result[roomId] = [];
      if (!seenIdsByRoom[roomId]) seenIdsByRoom[roomId] = new Set();

      for (const m of msgs) {
        if (!m || !m.id) continue;
        if (!seenIdsByRoom[roomId].has(m.id)) {
          seenIdsByRoom[roomId].add(m.id);
          const senderId = m.senderId || m.sender_id || '';
          result[roomId].push({
            id: m.id,
            senderId,
            senderName: m.senderName || m.sender_name || 'Church Believer',
            senderAvatar: m.senderAvatar || m.sender_avatar || '/icons/church-logo.png',
            senderRole: m.senderRole || m.sender_role || 'Church Member',
            isMe: senderId === currentUserId,
            createdAt: m.createdAt || m.created_at,
            status: m.status === 'sending' ? 'failed' : m.status,
            content: m.content || '',
            timestamp: m.timestamp || (m.created_at ? new Date(m.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now'),
            isDelivered: m.isDelivered ?? m.is_delivered ?? true,
            reactions: Array.isArray(m.reactions) ? m.reactions : []
          });
        }
      }
    }
  };

  try {
    const cache = localStorage.getItem(cachedMessagesKey(currentUserId || 'guest'));
    if (cache) mergeIn(JSON.parse(cache));
  } catch (e) {
    console.warn('Error loading cached chat messages:', e);
  }

  // Ensure default fellowship room exists
  if (!result['fellowship']) {
    result['fellowship'] = [];
  }

  // Sort each room's messages chronologically
  for (const rId of Object.keys(result)) {
    result[rId].sort((a, b) => {
      const tA = a.id.startsWith('msg-') ? parseInt(a.id.replace('msg-', ''), 10) : 0;
      const tB = b.id.startsWith('msg-') ? parseInt(b.id.replace('msg-', ''), 10) : 0;
      return tA - tB;
    });
  }

  return result;
}

interface CommunityViewProps {
  isActive?: boolean;
  currentUser?: UserProfile;
  onDirectChatStateChange?: (isOpen: boolean) => void;
  onConversationActiveChange?: (isActive: boolean) => void;
  initialFilter?: 'all' | 'groups' | 'direct' | 'members';
  onNavigate?: (tab: string) => void;
}

export const CommunityView: React.FC<CommunityViewProps> = ({ 
  currentUser: userProp,
  onDirectChatStateChange,
  onConversationActiveChange,
  isActive = true,
  initialFilter,
  onNavigate
}) => {
  const currentUser: UserProfile = userProp || ChurchDataStore.getCurrentUser() || ChurchDataStore.getRequiredCurrentUser();
  const [filterTab, setFilterTab] = useState<'all' | 'groups' | 'direct' | 'members' | 'unread' | 'archived'>(initialFilter || 'all');
  const [msgRestriction, setMsgRestriction] = useState<MemberRestriction | null>(() =>
    MemberModerationService.getActiveRestriction(currentUser.id, 'message', currentUser.username)
  );

  useEffect(() => {
    const syncRes = () => {
      setMsgRestriction(
        MemberModerationService.getActiveRestriction(currentUser.id, 'message', currentUser.username)
      );
    };
    syncRes();
    const timer = setInterval(syncRes, 30000);
    window.addEventListener('bjc_member_restrictions_change', syncRes);
    window.addEventListener('storage', syncRes);
    return () => {
      clearInterval(timer);
      window.removeEventListener('bjc_member_restrictions_change', syncRes);
      window.removeEventListener('storage', syncRes);
    };
  }, [currentUser.id, currentUser.username]);

  useEffect(() => {
    if (initialFilter) {
      setFilterTab(initialFilter);
    }
  }, [initialFilter]);
  const [searchQuery, setSearchQuery] = useState('');
  const [activeRoomId, setActiveRoomId] = useState<string>(() => {
    try {
      const saved = localStorage.getItem('bjc_last_active_room_id_' + currentUser.id);
      if (saved) return saved;
    } catch {}
    return 'fellowship';
  });

  useEffect(() => {
    if (activeRoomId) {
      try {
        localStorage.setItem('bjc_last_active_room_id_' + currentUser.id, activeRoomId);
      } catch {}
    }
  }, [activeRoomId]);
  const [mobileActiveView, setMobileActiveView] = useState<'list' | 'chat'>('list');

  useEffect(() => {
    const handleOpenChatRoom = (e: Event) => {
      const roomId = (e as CustomEvent<{ roomId?: string }>).detail?.roomId;
      if (roomId) {
        setActiveRoomId(roomId);
        setMobileActiveView('chat');
      }
    };
    window.addEventListener('bjc_open_chat_room', handleOpenChatRoom);
    return () => window.removeEventListener('bjc_open_chat_room', handleOpenChatRoom);
  }, []);
  const prefsKey = 'bjc_chat_prefs_' + currentUser.id;
  type RoomPref = { pinned?: boolean; muted?: boolean; archived?: boolean };
  const [prefs, setPrefs] = useState<Record<string, RoomPref>>(() => {
    try { return JSON.parse(localStorage.getItem(prefsKey) || '{}') || {}; } catch { return {}; }
  });
  const prefsRef = useRef(prefs);
  prefsRef.current = prefs;
  const togglePref = (room: string, key: keyof RoomPref) => {
    const next = { ...prefs, [room]: { ...prefs[room], [key]: !prefs[room]?.[key] } };
    setPrefs(next);
    try { localStorage.setItem(prefsKey, JSON.stringify(next)); } catch {}
    setLongPressedConv(null);
  };
  const [quietHours,setQuietHours] = useState(() => localStorage.getItem('bjc_quiet_' + currentUser.id) === 'true');
  const quietRef = useRef(quietHours);
  quietRef.current = quietHours;
  const silent = (room: string) => {
    const h = new Date().getHours();
    return prefsRef.current[room]?.muted || (quietRef.current && (h >= 22 || h < 7));
  };
  const [drafts, setDrafts] = useState<Record<string,string>>(() => {
    try { return JSON.parse(localStorage.getItem('bjc_drafts_' + currentUser.id) || '{}') || {}; } catch { return {}; }
  });
  const inputText = drafts[activeRoomId] || '';
  const setInputText = (change: React.SetStateAction<string>) => {
    setDrafts(prev => {
      const value = typeof change === 'function' ? change(prev[activeRoomId] || '') : change;
      const next = {...prev, [activeRoomId]: value};
      if (!value) delete next[activeRoomId];
      return next;
    });
  };
  useEffect(() => {
    try { localStorage.setItem('bjc_drafts_' + currentUser.id, JSON.stringify(drafts)); } catch {}
  }, [drafts, currentUser.id]);
  const [shareKind, setShareKind] = useState<ShareKind | null>(null);
  const [pinnedPost, setPinnedPost] = useState('');
  useEffect(() => {
    const sync = () => {
      const post = ChurchFeedStore.getFeedPosts(currentUser).find(p =>
        p.postType === 'announcement' && !p.isHidden && p.isPinned && p.announcementPriority === 'pinned');
      setPinnedPost(post?.announcementTitle || post?.content || '');
    };
    sync();
    window.addEventListener('bjc_feed_change', sync);
    return () => window.removeEventListener('bjc_feed_change', sync);
  },[currentUser,activeRoomId,mobileActiveView]);
  const [voiceRoom, setVoiceRoom] = useState('');
  const [actionMessage, setActionMessage] = useState<ChatMessageItem | null>(null);
  const gesture = useRef<{x:number; y:number; timer:number} | null>(null);
  const stopGesture = () => {
    if (gesture.current) window.clearTimeout(gesture.current.timer);
    gesture.current = null;
  };
  const [isEmojiPickerOpen, setIsEmojiPickerOpen] = useState(false);
  const [notesOpen, setNotesOpen] = useState(false);
  const [isComposeModalOpen, setIsComposeModalOpen] = useState(false);
  const [finding,setFinding]=useState(false);
  const [editing,setEditing]=useState<ChatMessageItem|null>(null);
  const [change,setChange]=useState('');
  const [editError,setEditError]=useState('');
  const [busy,setBusy]=useState(false);
  const [groupPhoto,setGroupPhoto]=useState('');
  const [photoBusy,setPhotoBusy]=useState(false);
  const [photoError,setPhotoError]=useState('');
  const [onlineVisible,setOnlineVisible]=useState(()=>localStorage.getItem('bjc-status-'+currentUser.id)!=='false');
  const pinKey='bjc-pin-'+currentUser.id+'-'+activeRoomId;
  const [pinnedId,setPinnedId]=useState(()=>localStorage.getItem(pinKey)||'');
  useEffect(()=>{
    setPinnedId(localStorage.getItem(pinKey)||'');
    setFinding(false);
    setEditing(null);
    setActionMessage(null);
  },[pinKey,isActive]);
  const [newChatTitle, setNewChatTitle] = useState('');
  
  // Notification State
  const [notifPermission, setNotifPermission] = useState<NotificationPermission>(() => NotificationService.getPermission());
  const [showNotifToast, setShowNotifToast] = useState(false);

  // Replying state
  const [replyingTo, setReplyingTo] = useState<{ id: string; senderName: string; text: string } | null>(null);

  // Floating reaction picker on message
  const [activeReactionMsgId, setActiveReactionMsgId] = useState<string | null>(null);

  // Media attachments
  const [attachedImage, setAttachedImage] = useState<string | null>(null);
  const [attachedVideo, setAttachedVideo] = useState<string | null>(null);
  const [attachedVideoName, setAttachedVideoName] = useState<string | null>(null);
  const [isAttachMenuOpen, setIsAttachMenuOpen] = useState(false);

  // Faith Note state
  const [userFaithNote, setUserFaithNote] = useState<string>(() => {
    try {
      return localStorage.getItem('bjc_my_faith_note') || '';
    } catch {
      return '';
    }
  });
  const [userFaithNotes, setUserFaithNotes] = useState<Record<string, string>>(() => PresenceService.getAllFaithNotes());
  const [isFaithNoteModalOpen, setIsFaithNoteModalOpen] = useState(false);
  const [noteInput, setNoteInput] = useState(userFaithNote);

  // Lightbox Modal for high-resolution photo full view
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const [lightboxZoom, setLightboxZoom] = useState(1);

  // Profile Modal & User List
  const [viewingProfileUser, setViewingProfileUser] = useState<UserProfile | null>(null);
  const [registeredUsers, setRegisteredUsers] = useState<UserProfile[]>(() =>
    ChurchDataStore.getUsers().filter((u) => u.id && u.id !== 'guest-visitor')
  );
  const [composeTab, setComposeTab] = useState<'direct' | 'group'>('direct');
  const [directSearchQuery, setDirectSearchQuery] = useState('');

  // Participant Selection for Group Creation
  const [selectedGroupMemberIds, setSelectedGroupMemberIds] = useState<string[]>([]);
  const [groupMemberSearch, setGroupMemberSearch] = useState('');

  // Group Details & Participant Management
  const [isGroupDetailsOpen, setIsGroupDetailsOpen] = useState(false);
  const [isAddMemberToGroupOpen, setIsAddMemberToGroupOpen] = useState(false);
  const [newMemberIdsToAdd, setNewMemberIdsToAdd] = useState<string[]>([]);

  // Message Deletion Dialog state ("Delete for me" vs "Delete for everyone")
  const [messageToDelete, setMessageToDelete] = useState<ChatMessageItem | null>(null);
  const [deletedForMeTimestamp, setDeletedForMeTimestamp] = useState<number>(Date.now());

  // Long press conversation management (Delete group chats / conversations)
  const [longPressedConv, setLongPressedConv] = useState<ConversationItem | null>(null);
  const swipeStart = useRef<{x:number;y:number} | null>(null);
  const longPressTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isLongPressTriggeredRef = useRef(false);

  useEffect(() => () => { if (longPressTimerRef.current) clearTimeout(longPressTimerRef.current); }, []);
  const startLongPress = (conv: ConversationItem) => {
    cancelLongPress();
    isLongPressTriggeredRef.current = false;
    longPressTimerRef.current = setTimeout(() => {
      isLongPressTriggeredRef.current = true;
      setLongPressedConv(conv);
    }, 550);
  };

  const cancelLongPress = () => {
    if (longPressTimerRef.current) {
      clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Hide a conversation from current user's list ("Delete for me") WITHOUT deleting data for other users
  const hideConversationForMe = (convId: string) => {
    if (convId === 'fellowship') {
      alert("The church-wide fellowship room cannot be deleted or hidden.");
      return;
    }
    const hiddenKey = `bjc_hidden_conversations_${currentUser.id}`;
    let currentHidden: Record<string, number> = {};
    try {
      currentHidden = JSON.parse(localStorage.getItem(hiddenKey) || '{}');
    } catch {}
    currentHidden[convId] = Date.now();
    localStorage.setItem(hiddenKey, JSON.stringify(currentHidden));

    setConversations(prev => prev.filter(c => c.id !== convId));
    if (activeRoomId === convId) {
      setActiveRoomId('fellowship');
      setMobileActiveView('list');
    }
    setLongPressedConv(null);
  };

  // Leave a group chat (Removes currentUser from participants in cloud)
  const handleLeaveGroup = async (roomId: string) => {
    if (roomId === 'fellowship') {
      alert("The church-wide fellowship room cannot be left.");
      return;
    }
    if (!confirm("Are you sure you want to leave this group chat?")) return;

    const conv = conversations.find(c => c.id === roomId);
    if (conv) {
      let currentMembers: string[] = [];
      let icon = '👥';
      try {
        if (conv.symbol && conv.symbol.startsWith('{')) {
          const parsed = JSON.parse(conv.symbol);
          if (Array.isArray(parsed.members)) currentMembers = parsed.members;
          if (parsed.icon) icon = parsed.icon;
        }
      } catch {}

      const updatedMembers = currentMembers.filter(id => id !== currentUser.id);
      const updatedSymbol = JSON.stringify({ icon, members: updatedMembers });

      await ChurchDataStore.updateChatRoomInCloud(roomId, {
        symbol: updatedSymbol
      });

      const leaveMsgId = `msg-${Date.now()}`;
      await ChurchDataStore.sendChatMessageToCloud({
        id: leaveMsgId,
        roomId: roomId,
        senderId: currentUser.id,
        senderName: currentUser.name,
        senderAvatar: currentUser.avatar || '/icons/church-logo.png',
        senderRole: currentUser.roleTitle || 'Church Member',
        content: `👋 ${currentUser.name} left the group.`,
        reactions: []
      });
    }

    hideConversationForMe(roomId);
    setIsGroupDetailsOpen(false);
  };

  // Permanently delete conversation for everyone (Creator or Super Admin only)
  const handleDeleteConversationForEveryone = async (conv: ConversationItem) => {
    if (conv.id === 'fellowship') {
      alert("The main Fellowship room is a permanent church room and cannot be deleted.");
      return;
    }
    if (!confirm(`Are you sure you want to delete "${conv.title}" for everyone? All messages will be permanently removed.`)) {
      return;
    }

    await ChurchDataStore.deleteChatRoom(conv.id);
    setConversations(prev => prev.filter(c => c.id !== conv.id));
    setRoomMessages(prev => {
      const copy = { ...prev };
      delete copy[conv.id];
      return copy;
    });

    if (activeRoomId === conv.id) {
      setActiveRoomId('fellowship');
      setMobileActiveView('list');
    }

    setLongPressedConv(null);
    setIsGroupDetailsOpen(false);
  };

  // Message Deletion: Delete for me (hides only for current user)
  const handleExecuteDeleteForMe = async (msgId: string) => {
    const delKey = `bjc_deleted_for_me_${currentUser.id}`;
    let currentList: string[] = [];
    try {
      currentList = JSON.parse(localStorage.getItem(delKey) || '[]');
    } catch {}
    if (!currentList.includes(msgId)) {
      currentList.push(msgId);
      localStorage.setItem(delKey, JSON.stringify(currentList));
    }
    setDeletedForMeTimestamp(Date.now());

    setRoomMessages(prev => {
      const list = (prev[activeRoomId] || []).filter(m => m.id !== msgId);
      return { ...prev, [activeRoomId]: list };
    });

    if (supabase) {
      try {
        const { data: currentMsg } = await supabase
          .from('church_chat_messages')
          .select('reactions')
          .eq('id', msgId)
          .single();

        if (currentMsg) {
          let rx: any[] = Array.isArray(currentMsg.reactions) ? currentMsg.reactions : [];
          let deletedForObj = rx.find(r => r && r.type === 'deleted_for');
          if (!deletedForObj) {
            deletedForObj = { type: 'deleted_for', userIds: [] };
            rx.push(deletedForObj);
          }
          if (!deletedForObj.userIds.includes(currentUser.id)) {
            deletedForObj.userIds.push(currentUser.id);
          }
          await supabase
            .from('church_chat_messages')
            .update({ reactions: rx })
            .eq('id', msgId);
        }
      } catch (e) {
        console.warn('delete for me sync error:', e);
      }
    }

    setMessageToDelete(null);
  };

  // Message Deletion: Delete for everyone (removes message in Supabase & broadcasts)
  const handleExecuteDeleteForEveryone = async (msgId: string) => {
    setRoomMessages(prev => {
      const list = (prev[activeRoomId] || []).filter(m => m.id !== msgId);
      return {
        ...prev,
        [activeRoomId]: list
      };
    });

    if (chatHubRef.current) {
      chatHubRef.current.send({
        type: 'broadcast',
        event: 'chat_delete',
        payload: {
          roomId: activeRoomId,
          messageId: msgId
        }
      });
    }

    await ChurchDataStore.deleteChatMessageFromCloud(msgId);
    ChurchDataStore.deleteMessage(activeRoomId, msgId);
    setMessageToDelete(null);
  };

  // Add members to existing group chat
  const handleAddMembersToGroup = async () => {
    if (newMemberIdsToAdd.length === 0) return;
    const conv = conversations.find(c => c.id === activeRoomId);
    if (!conv) return;

    let currentMembers: string[] = [];
    let icon = '👥';
    try {
      if (conv.symbol && conv.symbol.startsWith('{')) {
        const parsed = JSON.parse(conv.symbol);
        if (Array.isArray(parsed.members)) currentMembers = parsed.members;
        if (parsed.icon) icon = parsed.icon;
      }
    } catch {}

    const updatedMembers = Array.from(new Set([...currentMembers, ...newMemberIdsToAdd]));
    const updatedSymbol = JSON.stringify({ icon, members: updatedMembers });

    await ChurchDataStore.updateChatRoomInCloud(activeRoomId, {
      symbol: updatedSymbol
    });

    setConversations(prev => prev.map(c => {
      if (c.id === activeRoomId) {
        return {
          ...c,
          symbol: updatedSymbol,
          memberCountText: `${updatedMembers.length} members`
        };
      }
      return c;
    }));

    const addedUsers = registeredUsers.filter(u => newMemberIdsToAdd.includes(u.id));
    const names = addedUsers.map(u => u.name).join(', ');
    const announcementMsgId = `msg-${Date.now()}`;
    await ChurchDataStore.sendChatMessageToCloud({
      id: announcementMsgId,
      roomId: activeRoomId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar || '/icons/church-logo.png',
      senderRole: currentUser.roleTitle || 'Church Member',
      content: `📢 ${currentUser.name} added ${names} to the group. Welcome! 🙏`,
      reactions: []
    });

    setNewMemberIdsToAdd([]);
    setIsAddMemberToGroupOpen(false);
  };

  // Refs
  const fileInputRef = useRef<HTMLInputElement>(null);
  const videoInputRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => () => stopGesture(), []);
  React.useLayoutEffect(() => {
    setVoiceRoom('');
    setShareKind(null);
    setActionMessage(null);
    setAttachedImage(null);
    setAttachedVideo(null);
    setAttachedVideoName(null);
    setReplyingTo(null);
    setIsEmojiPickerOpen(false);
    setIsAttachMenuOpen(false);
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
  }, [activeRoomId]);
  const prevMessageCountRef = useRef<number>(0);

  // Local persistent reaction cache to prevent reaction flickering or wipeout from polling
  const localReactionsRef = useRef<Record<string, ReactionItem[]>>((() => {
    try {
      const raw = localStorage.getItem('bjc_local_reactions');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  })());

  // Accurate Active Users Tracking via Supabase Realtime Presence
  const [onlineUserIds, setOnlineUserIds] = useState<Set<string>>(() => PresenceService.getOnlineUserIds());
  const [, setPresenceTick] = useState(0);

  useEffect(() => {
    // Initialize presence for current user session with active faith note
    PresenceService.init(currentUser, userFaithNote);
    setOnlineUserIds(new Set(PresenceService.getOnlineUserIds()));
    setUserFaithNotes(PresenceService.getAllFaithNotes());

    const handlePresenceUpdate = () => {
      setOnlineUserIds(new Set(PresenceService.getOnlineUserIds()));
      setUserFaithNotes(PresenceService.getAllFaithNotes());
    };

    // Refresh "Active Xm ago" strings once per 30s in memory (zero network egress)
    const tickInterval = setInterval(() => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        setPresenceTick((t) => t + 1);
      }
    }, 30000);

    window.addEventListener('bjc_presence_change', handlePresenceUpdate);
    return () => {
      window.removeEventListener('bjc_presence_change', handlePresenceUpdate);
      clearInterval(tickInterval);
    };
  }, [currentUser]);

  // Mobile Visual Viewport Handling for iOS & Android Virtual Keyboard (Part 2 & Part 5)
  const [chatViewportStyle, setChatViewportStyle] = useState<React.CSSProperties>({});

  useEffect(() => {
    if (typeof window === 'undefined') return;

    const updateViewport = () => {
      const isMobile = window.innerWidth < 768;
      if (isMobile && mobileActiveView === 'chat') {
        const vv = window.visualViewport;
        if (vv) {
          // GlobalHeader is hidden on mobile inside an active conversation,
          // so bind directly to the full visualViewport (moves cleanly above keyboard).
          setChatViewportStyle({
            position: 'fixed',
            top: `${vv.offsetTop}px`,
            left: `${vv.offsetLeft}px`,
            width: `${vv.width}px`,
            height: `${vv.height}px`,
            zIndex: 50
          });
        } else {
          setChatViewportStyle({
            position: 'fixed',
            top: 0,
            left: 0,
            width: '100%',
            height: '100dvh',
            zIndex: 50
          });
        }
      } else {
        setChatViewportStyle({});
      }
    };

    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', updateViewport);
      window.visualViewport.addEventListener('scroll', updateViewport);
    }
    window.addEventListener('resize', updateViewport);
    updateViewport();

    return () => {
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', updateViewport);
        window.visualViewport.removeEventListener('scroll', updateViewport);
      }
      window.removeEventListener('resize', updateViewport);
    };
  }, [mobileActiveView]);

  // Conversations and Room Messages with instant user-scoped cache (0ms instant display, clean account isolation)
  const [conversations, setConversations] = useState<ConversationItem[]>(() => {
    try {
      const userKey = getCachedConversationsKey(currentUser.id);
      const raw = localStorage.getItem(userKey);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [INITIAL_DEFAULT_FELLOWSHIP];
  });

  const [roomMessages, setRoomMessages] = useState<Record<string, ChatMessageItem[]>>(() => {
    return loadAllCachedMessages(currentUser.id);
  });

  const chatHubRef = useRef<any>(null);
  const availableRooms = useRef(conversations);
  availableRooms.current = conversations;

  // Persist conversations to user-scoped cache
  useEffect(() => {
    if (conversations.length > 0 && currentUser?.id) {
      try {
        localStorage.setItem(getCachedConversationsKey(currentUser.id), JSON.stringify(conversations));
      } catch {}
    }
  }, [conversations, currentUser.id]);

  // Persist up to 200 messages per room to cache & backup store
  useEffect(() => {
    const keys = Object.keys(roomMessages);
    if (keys.length > 0) {
      try {
        const trimmed: Record<string, ChatMessageItem[]> = {};
        for (const k of keys) {
          trimmed[k] = (roomMessages[k] || []).slice(-200);
        }
        localStorage.setItem(cachedMessagesKey(currentUser.id), JSON.stringify(trimmed));
      } catch {}
    }
  }, [roomMessages]);

  // Read state mapping: roomId -> timestamp (ms) of when user last viewed/read messages in that room
  const [readState, setReadState] = useState<Record<string, number>>(() => {
    try {
      const raw = localStorage.getItem(`bjc_chat_read_state_${currentUser.id}`);
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const readStateRef = useRef<Record<string, number>>(readState);
  useEffect(() => {
    readStateRef.current = readState;
  }, [readState]);

  // Incoming message toast alert
  const [incomingAlert, setIncomingAlert] = useState<{
    id: string;
    senderName: string;
    senderAvatar: string;
    roomTitle: string;
    roomId: string;
    preview: string;
  } | null>(null);

  const seenMessageIdsRef = useRef<Set<string>>(new Set());
  const isInitialLoadRef = useRef(true);

  // Mark room as read
  const markRoomAsRead = (roomId: string, now: number) => {
    if ((readStateRef.current[roomId] || 0) >= now) return;
    readStateRef.current = { ...readStateRef.current, [roomId]: now };
    setReadState(prev => {
      const next = { ...prev, [roomId]: now };
      try {
        localStorage.setItem(`bjc_chat_read_state_${currentUser.id}`, JSON.stringify(next));
      } catch {}
      return next;
    });

    setConversations(prev => prev.map(c => {
      if (c.id === roomId) {
        return { ...c, unreadCount: 0 };
      }
      return c;
    }));
  };

  // Total unread counts across rooms
  const totalUnreadCount = conversations.reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const groupsUnreadCount = conversations.filter(c => c.type === 'group').reduce((sum, c) => sum + (c.unreadCount || 0), 0);
  const directUnreadCount = conversations.filter(c => c.type === 'direct').reduce((sum, c) => sum + (c.unreadCount || 0), 0);

  // Broadcast unread count to AppLayout
  useEffect(() => {
    try {
      localStorage.setItem('bjc_unread_chat_count', String(totalUnreadCount));
      localStorage.setItem('bjc_unread_groups_count', String(groupsUnreadCount));
      localStorage.setItem('bjc_unread_direct_count', String(directUnreadCount));
      window.dispatchEvent(new CustomEvent('bjc_unread_chat_count', { 
        detail: { 
          count: totalUnreadCount,
          groupsCount: groupsUnreadCount,
          directCount: directUnreadCount
        } 
      }));
    } catch (_) {}
  }, [totalUnreadCount, groupsUnreadCount, directUnreadCount]);

  const activeConversation = conversations.find(c => c.id === activeRoomId) || conversations[0];
  const currentMessages = useMemo(() => {
    if (!activeRoomId) return [];
    const list = roomMessages[activeRoomId] || [];
    let localDeleted: string[] = [];
    try {
      const raw = localStorage.getItem(`bjc_deleted_for_me_${currentUser.id}`);
      if (raw) localDeleted = JSON.parse(raw);
    } catch {}
    const deletedSet = new Set(localDeleted);

    return list.filter(m => {
      if (deletedSet.has(m.id)) return false;
      if (Array.isArray(m.reactions)) {
        const delObj = m.reactions.find((r: any) => r && r.type === 'deleted_for');
        if (delObj && Array.isArray(delObj.userIds) && delObj.userIds.includes(currentUser.id)) {
          return false;
        }
      }
      return true;
    });
  }, [activeRoomId, roomMessages, currentUser.id, deletedForMeTimestamp]);

  const reading = useChatReading(activeRoomId, isActive, mobileActiveView === 'chat',
    currentMessages, readState[activeRoomId] || 0, markRoomAsRead);
  const newest = currentMessages[currentMessages.length - 1];
  const signals = useRoomSignals(activeRoomId, currentUser.id,
    activeConversation?.type === 'direct' ? activeConversation.otherUserId : undefined,
    reading.open, !reading.away && newest && !newest.isMe && Date.parse(newest.createdAt || '') <= readState[activeRoomId] ? newest.id : '');
  const readingAway = useRef(false);
  readingAway.current = reading.away;
  const viewingRoom = useRef('');
  viewingRoom.current = isActive && (mobileActiveView === 'chat' || reading.desktop) ? activeRoomId : '';

  // Active Conversation Tracker (Hides bottom nav and BJC AI button when inside any conversation: DM or GC)
  useEffect(() => {
    const isChatActive = isActive && mobileActiveView === 'chat';
    onConversationActiveChange?.(isChatActive);
    onDirectChatStateChange?.(isChatActive);

    const eventDetail = {
      isOpen: isChatActive,
      isDirect: activeConversation?.type === 'direct',
      isGroup: activeConversation?.type === 'group',
      roomId: activeRoomId
    };

    window.dispatchEvent(new CustomEvent('bjc_chat_conversation_view', { detail: eventDetail }));
    window.dispatchEvent(new CustomEvent('bjc_direct_chat_view', { detail: eventDetail }));

    return () => {
      onConversationActiveChange?.(false);
      onDirectChatStateChange?.(false);
      window.dispatchEvent(new CustomEvent('bjc_chat_conversation_view', { detail: { isOpen: false } }));
      window.dispatchEvent(new CustomEvent('bjc_direct_chat_view', { detail: { isOpen: false } }));
    };
  }, [isActive, mobileActiveView, activeConversation?.type, activeRoomId, onConversationActiveChange, onDirectChatStateChange]);

  // Scroll independent container to top on mobile when opening conversation (GlobalHeader stays locked)
  useEffect(() => {
    if (mobileActiveView === 'chat' && typeof window !== 'undefined' && window.innerWidth < 768) {
      window.dispatchEvent(new CustomEvent('bjc_scroll_top', { detail: { behavior: 'instant' } }));
    }
  }, [mobileActiveView]);

  // Sync registered users from Supabase Cloud & live updates
  useEffect(() => {
    let isMounted = true;
    const syncUsers = () => {
      if (!isMounted) return;
      const cached = ChurchDataStore.getUsers().filter((u) => u.id && u.id !== 'guest-visitor');
      setRegisteredUsers(cached);
    };

    ChurchDataStore.fetchUsersFromCloud().then(users => {
      if (isMounted && users && users.length > 0) {
        setRegisteredUsers(users.filter((u) => u.id && u.id !== 'guest-visitor'));
      }
    });

    window.addEventListener('bjc_users_change', syncUsers);
    return () => {
      isMounted = false;
      window.removeEventListener('bjc_users_change', syncUsers);
    };
  }, []);

  // Filter conversations & STRICT SORTING: Newest chat ALWAYS on top!
  const filteredConversations = useMemo(() => {
    return conversations
      .filter(c => {
        if (Boolean(prefs[c.id]?.archived) !== (filterTab === 'archived')) return false;
        if (filterTab === 'unread' && !c.unreadCount) return false;
        if (filterTab === 'groups' && c.type !== 'group') return false;
        if (filterTab === 'direct' && c.type !== 'direct') return false;
        if (filterTab === 'members') return false;
        if (searchQuery.trim()) {
          const q = searchQuery.toLowerCase();
          return c.title.toLowerCase().includes(q) || c.lastMessage.toLowerCase().includes(q);
        }
        return true;
      })
      .sort((a,b) => Number(!!prefs[b.id]?.pinned) - Number(!!prefs[a.id]?.pinned) ||
        (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0));
  }, [conversations, filterTab, searchQuery, prefs]);

  // Real-time member search across all registered church members
  const searchedMembers = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q && filterTab !== 'members') return [];

    return registeredUsers
      .filter(u => {
        if (!q) return true; // On 'members' tab with no search query, show all
        const note = (userFaithNotes[u.id] || PresenceService.getUserFaithNote(u.id) || '').toLowerCase();
        return (
          u.name.toLowerCase().includes(q) ||
          (u.username || '').toLowerCase().includes(q) ||
          (u.roleTitle || '').toLowerCase().includes(q) ||
          (u.bio || '').toLowerCase().includes(q) ||
          note.includes(q)
        );
      })
      .sort((a, b) => {
        // Online users first!
        const aOnline = PresenceService.isUserOnline(a.id);
        const bOnline = PresenceService.isUserOnline(b.id);
        if (aOnline && !bOnline) return -1;
        if (!aOnline && bOnline) return 1;
        // Pastors / Leaders
        if (a.role === 'pastor' && b.role !== 'pastor') return -1;
        if (a.role !== 'pastor' && b.role === 'pastor') return 1;
        return a.name.localeCompare(b.name);
      });
  }, [registeredUsers, searchQuery, filterTab, onlineUserIds, userFaithNotes]);

  // Request Lock Screen & Closed-App Web Push Notifications
  const handleEnableNotifications = async () => {
    const res = await PushNotificationService.subscribe(currentUser);
    if (!res.success && res.status !== 'ios_pwa_required') {
      await NotificationService.requestPermission();
    } else if (res.success) {
      await NotificationService.init();
    }
    setNotifPermission(NotificationService.getPermission());
    if (res.success || NotificationService.getPermission() === 'granted') {
      setShowNotifToast(true);
      setTimeout(() => setShowNotifToast(false), 4500);
    }
  };

  // Helper to parse message content for replies, shared posts, photos, and videos
  const parseMessageContent = (raw: string): ParsedMessage => {
    if (!raw) return { reply: null, sharedPost: null, photoUrl: null, videoUrl: null, caption: '' };

    let content = raw;
    let reply: { id: string; senderName: string; text: string } | null = null;
    let sharedPost: SharedPostSummary | null = null;
    let photoUrl: string | null = null;
    let videoUrl: string | null = null;

    // 1. Check for [REPLY:id|senderName|encodedText]
    const replyMatch = content.match(/^\[REPLY:([^|]+)\|([^|]+)\|([^\]]*)\]\s*(.*)$/s);
    if (replyMatch) {
      let decodedText = replyMatch[3];
      try {
        decodedText = decodeURIComponent(replyMatch[3]);
      } catch {
        decodedText = replyMatch[3];
      }
      reply = {
        id: replyMatch[1],
        senderName: replyMatch[2],
        text: decodedText
      };
      content = replyMatch[4] || '';
    }

    // 2. Check for [SHARED_POST:<encodedJson>]
    const sharedMatch = content.match(/^\[SHARED_POST:([^\]]+)\]\s*(.*)$/s);
    if (sharedMatch) {
      try {
        const parsed = JSON.parse(decodeURIComponent(sharedMatch[1]));
        if (parsed && parsed.postId) {
          sharedPost = parsed as SharedPostSummary;
        }
      } catch {}
      content = sharedMatch[2] || '';
    }

    // 3. Check for [PHOTO:url]
    const photoMatch = content.match(/^\[PHOTO:([^\]]+)\]\s*(.*)$/s);
    if (photoMatch) {
      photoUrl = photoMatch[1];
      content = photoMatch[2] || '';
    }

    // 4. Check for [VIDEO:url]
    const videoMatch = content.match(/^\[VIDEO:([^\]]+)\]\s*(.*)$/s);
    if (videoMatch) {
      videoUrl = videoMatch[1];
      content = videoMatch[2] || '';
    }

    return {
      reply,
      sharedPost,
      photoUrl,
      videoUrl,
      ...(content.startsWith('[VOICE:data:audio/') && content.endsWith(']') ?
        {voice:content.slice(7,-1),caption:''} : {caption:content.trim()})
    };
  };

  // Helper to render rich shared-post attachment cards inside Fellowship chat bubbles
  const renderSharedPostCard = (shared: SharedPostSummary, isOutgoing: boolean) => (
    <div
      className={`rounded-xl overflow-hidden border text-left transition ${
        isOutgoing
          ? 'bg-black/25 border-white/15 text-slate-100'
          : 'bg-slate-50 dark:bg-[#0E131D] border-slate-200 dark:border-slate-700/80 text-slate-900 dark:text-slate-100'
      }`}
    >
      <div className="p-2.5 space-y-2">
        <div className="flex items-center gap-2">
          <img
            src={shared.authorAvatar || '/icons/church-logo.png'}
            alt={shared.authorName}
            className="w-6 h-6 rounded-full object-cover border border-[#C5A46D]/40 shrink-0"
          />
          <div className="min-w-0 flex-1">
            <div className="text-[11px] font-bold truncate">{shared.authorName}</div>
            <div className={`text-[9.5px] ${isOutgoing ? 'text-[#DDA74F]' : 'text-[#99793D] dark:text-[#DDA74F]'}`}>
              Shared Community Post{shared.category ? ` • ${shared.category}` : ''}
            </div>
          </div>
        </div>

        {shared.content && (
          <p className={`text-xs leading-snug line-clamp-3 ${isOutgoing ? 'text-slate-200' : 'text-slate-700 dark:text-slate-300'}`}>
            {shared.content}
          </p>
        )}

        {shared.imageUrl && (
          <div className="rounded-lg overflow-hidden max-h-44 border border-black/15">
            <img src={shared.imageUrl} alt="Shared post media" className="w-full max-h-44 object-cover" />
          </div>
        )}

        {!shared.imageUrl && shared.videoUrl && (
          <div className="rounded-lg overflow-hidden bg-black border border-black/20">
            <video src={shared.videoUrl} controls playsInline preload="metadata" className="w-full max-h-44" />
          </div>
        )}
      </div>

      <button
        type="button"
        onClick={() => {
          localStorage.setItem('bjc_highlight_post_id', shared.postId);
          window.dispatchEvent(new CustomEvent('bjc_focus_post', { detail: { postId: shared.postId } }));
          onNavigate?.('feed');
        }}
        className={`w-full px-3 py-2 text-[11px] font-semibold flex items-center justify-center gap-1.5 border-t transition cursor-pointer ${
          isOutgoing
            ? 'border-white/10 bg-white/5 hover:bg-white/10 text-[#60A5FA]'
            : 'border-slate-200 dark:border-slate-700/80 bg-slate-100/80 dark:bg-slate-800/60 hover:bg-slate-200 dark:hover:bg-slate-800 text-[#2563EB] dark:text-[#60A5FA]'
        }`}
      >
        <ExternalLink className="w-3 h-3" />
        <span>Open Original Post</span>
      </button>
    </div>
  );

  // Scroll smoothly to a referenced quoted message
  const personalPin=currentMessages.find(m=>m.id===pinnedId);
  const pinMessage=(id:string)=>{
    localStorage.setItem(pinKey,id);
    setPinnedId(id);
    setActionMessage(null);
  };
  async function saveChange() {
    const text=change.trim();
    if(!editing || !text || busy || editing.senderId!==currentUser.id || msgRestriction) return;
    if(text===editing.content){setEditing(null);return;}
    if(/^\[(PHOTO|VIDEO|VOICE|REPLY|SHARED_POST):/.test(text)){
      setEditError('Use the attachment menu for media.');return;
    }
    setBusy(true);
    try {
      if(!supabase) throw Error();
      const {data,error}=await supabase.from('church_chat_messages').update({content:text})
        .eq('room_id',activeRoomId).eq('sender_id',currentUser.id).eq('id',editing.id)
        .eq('content',editing.content).select('id,content').single();
      if(error||data?.content!==text||data.id!==editing.id)throw Error();
      setRoomMessages(prev=>({...prev,[activeRoomId]:(prev[activeRoomId]||[]).map(item=>
        item.id===editing.id?{...item,content:text}:item)}));
      if (newest?.id===editing.id) setConversations(prev=>prev.map(c=>c.id===activeRoomId?{...c,lastMessage:text}:c));
      setEditing(null);
    } catch {setEditError('Edit not confirmed. Check your connection and reopen the message.');}
    finally {setBusy(false);}
  }

  const scrollToMessage = (msgId: string) => {
    const el = document.getElementById(`msg-${msgId}`);
    if (el) {
      el.scrollIntoView({ behavior: 'smooth', block: 'center' });
      el.classList.add('ring-2', 'ring-gold', 'bg-gold/10', 'rounded-2xl', 'transition-all', 'duration-500');
      setTimeout(() => {
        el.classList.remove('ring-2', 'ring-gold', 'bg-gold/10');
      }, 2000);
    }
  };

  // Cloud Rooms & Recent Messages Sync with Supabase (Cross-device PC & Mobile)
  useEffect(() => {
    let isMounted = true;
    const loadCloudRooms = async () => {
      try {
        const [cloudRooms, recentActivity, myDirectMessages] = await Promise.all([
          ChurchDataStore.fetchChatRoomsFromCloud(),
          ChurchDataStore.fetchRecentChatActivity(50),
          supabase
            ? supabase
                .from('church_chat_messages')
                .select('id, room_id, sender_id, sender_name, created_at')
                .or(`sender_id.eq.${currentUser.id},room_id.ilike.%${currentUser.id}%`)
                .order('created_at', { ascending: false })
                .limit(50)
            : Promise.resolve({ data: [] } as any)
        ]);
        if (!isMounted) return;

        const allUsers = registeredUsers.length > 0 ? registeredUsers : ChurchDataStore.getUsers();

        // Synthesize any missing DM rooms from myDirectMessages to guarantee all past chats appear
        const effectiveCloudRooms = [...(cloudRooms || [])];
        const knownRoomIds = new Set(effectiveCloudRooms.map((r: any) => r.id));

        if (myDirectMessages?.data && Array.isArray(myDirectMessages.data)) {
          for (const msg of myDirectMessages.data) {
            if (msg.room_id && msg.room_id.startsWith('dm_') && !knownRoomIds.has(msg.room_id)) {
              knownRoomIds.add(msg.room_id);
              const senderUser = allUsers.find(u => u.id === msg.sender_id);
              effectiveCloudRooms.push({
                id: msg.room_id,
                title: 'Direct Message',
                type: 'direct',
                symbol: '💬',
                avatar: senderUser?.avatar || '/icons/church-logo.png',
                last_message: 'Direct Message',
                last_message_time: msg.created_at,
                created_at: msg.created_at
              });
            }
          }
        }

        // Check for brand new incoming messages to notify (toast + chime + push)
        if (!isInitialLoadRef.current && recentActivity && recentActivity.length > 0) {
          for (const msg of recentActivity) {
            if (msg.room_id !== 'fellowship' && !availableRooms.current.some(r => r.id === msg.room_id) &&
              !(msg.room_id?.startsWith('dm_') && msg.room_id.slice(3).split('_').includes(currentUser.id))) continue;
            if (!seenMessageIdsRef.current.has(msg.id)) {
              seenMessageIdsRef.current.add(msg.id);

              if (msg.sender_id !== currentUser.id) {
                const isCurrentlyViewing = viewingRoom.current === msg.room_id;
                if (!isCurrentlyViewing && !silent(msg.room_id)) {
                  playAestheticMessageChime();

                  const roomTitle = effectiveCloudRooms?.find((r: any) => r.id === msg.room_id)?.title || 'Community Chat';
                  setIncomingAlert({
                    id: msg.id,
                    senderName: msg.sender_name || 'Church Believer',
                    senderAvatar: msg.sender_avatar || '/icons/church-logo.png',
                    roomTitle,
                    roomId: msg.room_id,
                    preview: cleanPreviewText(msg.content)
                  });

                  setTimeout(() => {
                    setIncomingAlert(prev => (prev?.id === msg.id ? null : prev));
                  }, 5000);

                  NotificationService.showNotification(
                    `💬 ${msg.sender_name || 'New Message'} in ${roomTitle}`,
                    cleanPreviewText(msg.content),
                    {
                      tag: `bjc-msg-${msg.room_id}`,
                      icon: msg.sender_avatar || '/icons/church-logo.png'
                    }
                  ).catch(() => {});
                }
              }
            }
          }
        } else if (recentActivity && recentActivity.length > 0) {
          recentActivity.forEach((m: any) => seenMessageIdsRef.current.add(m.id));
          isInitialLoadRef.current = false;
        }

        // Aggregate room activity map: latestMsg & unreadCount per room
        const roomActivityMap = new Map<string, { latestMsg: any; unreadCount: number }>();
        const currentReadState = readStateRef.current;

        const allCombinedActivity = [...(recentActivity || [])];
        if (myDirectMessages?.data && Array.isArray(myDirectMessages.data)) {
          allCombinedActivity.push(...myDirectMessages.data);
        }

        if (allCombinedActivity.length > 0) {
          allCombinedActivity.sort((a,b)=>Date.parse(b.created_at)-Date.parse(a.created_at));
          const counted = new Set<string>();
          for (const msg of allCombinedActivity) {
            if (msg.id && counted.has(msg.id)) continue;
            if (msg.id) counted.add(msg.id);
            if (msg.sender_id && msg.created_at) {
              PresenceService.recordUserActivity(msg.sender_id, new Date(msg.created_at).getTime());
            }
            let entry = roomActivityMap.get(msg.room_id);
            if (!entry) {
              entry = {
                latestMsg: msg,
                unreadCount: 0
              };
              roomActivityMap.set(msg.room_id, entry);
            }

            if (msg.sender_id !== currentUser.id) {
              const lastReadAt = currentReadState[msg.room_id] ?? 0;
              const msgTime = new Date(msg.created_at).getTime();
              if (msgTime > lastReadAt) {
                entry.unreadCount += 1;
              }
            }
          }
        }

        const hiddenKey = `bjc_hidden_conversations_${currentUser.id}`;
        let hiddenRoomsMap: Record<string, number> = {};
        try {
          const rawH = localStorage.getItem(hiddenKey);
          if (rawH) hiddenRoomsMap = JSON.parse(rawH);
        } catch {}

        const mapped: ConversationItem[] = [];

        // Fellowship default activity
        const fellowshipActivity = roomActivityMap.get('fellowship');
        const defaultFellowship: ConversationItem = {
          id: 'fellowship',
          title: 'Church-Wide Fellowship',
          symbol: '💬',
          avatar: '/icons/church-logo.png',
          type: 'group',
          lastMessage: fellowshipActivity?.latestMsg ? cleanPreviewText(fellowshipActivity.latestMsg.content) : 'Welcome to Beholding Jesus Church community!',
          timestamp: fellowshipActivity?.latestMsg ? formatMessengerTimestamp(fellowshipActivity.latestMsg.created_at) : 'Just now',
          lastMessageTimestamp: fellowshipActivity?.latestMsg ? new Date(fellowshipActivity.latestMsg.created_at).getTime() : 1,
          unreadCount: fellowshipActivity?.unreadCount || 0,
          isDirectCheck: fellowshipActivity?.latestMsg ? fellowshipActivity.latestMsg.sender_id === currentUser.id : false,
          memberCountText: 'Church Fellowship Group',
          isOnline: PresenceService.getOtherOnlineCount(currentUser.id) > 0
        };

        if (effectiveCloudRooms.length > 0 || fellowshipActivity) {
          for (const r of effectiveCloudRooms) {
            const isDirect = r.type === 'direct' || r.id.startsWith('dm_');
            const activity = roomActivityMap.get(r.id);
            const unreadCount = activity?.unreadCount || 0;

            const lastMsgText = activity?.latestMsg 
              ? cleanPreviewText(activity.latestMsg.content) 
              : (r.last_message || (isDirect ? 'Personal message started.' : 'Group chat created.'));
            
            const lastMsgTime = activity?.latestMsg
              ? formatMessengerTimestamp(activity.latestMsg.created_at)
              : (r.last_message_time ? formatMessengerTimestamp(r.last_message_time) : 'Just now');

            const lastTimestampMs = activity?.latestMsg
              ? new Date(activity.latestMsg.created_at).getTime()
              : (r.created_at ? new Date(r.created_at).getTime() : 0);

            const isDirectCheck = activity?.latestMsg ? (activity.latestMsg.sender_id === currentUser.id) : false;

            if (isDirect) {
              const parts = r.id.replace('dm_', '').split('_');
              const [id1, id2] = parts;

              if (currentUser.id !== id1 && currentUser.id !== id2) {
                continue;
              }

              // Check if room was hidden by current user
              const hideTime = hiddenRoomsMap[r.id] || 0;
              if (hideTime > 0 && lastTimestampMs <= hideTime) {
                continue;
              }

              const otherUserId = (currentUser.id === id1) ? id2 : id1;
              const otherUser = allUsers.find(u => u.id === otherUserId);
              const isOtherOnline = otherUserId ? PresenceService.isUserOnline(otherUserId) : false;

              mapped.push({
                id: r.id,
                title: otherUser ? otherUser.name : (r.title && !r.title.includes('&') ? r.title : 'Direct Message'),
                symbol: '💬',
                avatar: otherUser?.avatar || r.avatar || '/icons/church-logo.png',
                type: 'direct',
                lastMessage: lastMsgText,
                timestamp: lastMsgTime,
                lastMessageTimestamp: lastTimestampMs,
                unreadCount,
                isDirectCheck,
                memberCountText: otherUser?.roleTitle || 'Personal Message',
                isOnline: isOtherOnline,
                otherUserId: otherUserId
              });
            } else {
              if (r.id === 'fellowship') {
                mapped.push(defaultFellowship);
                continue;
              }

              // Parse members & icon from r.symbol
              let members: string[] = [];
              let displaySymbol = '👥';
              try {
                if (r.symbol && r.symbol.startsWith('{')) {
                  const parsed = JSON.parse(r.symbol);
                  if (Array.isArray(parsed.members)) members = parsed.members;
                  if (parsed.icon) displaySymbol = parsed.icon;
                } else if (r.symbol) {
                  displaySymbol = r.symbol;
                }
              } catch {
                displaySymbol = r.symbol || '👥';
              }

              // Group chat privacy: Only show if user is creator, member, or admin
              const isCreator = r.created_by === currentUser.id;
              const isMember = members.length === 0 || members.includes(currentUser.id) || isCreator || ['super_admin', 'pastor'].includes(currentUser.role);
              if (!isMember) {
                continue;
              }

              // Check if room was hidden by current user
              const hideTime = hiddenRoomsMap[r.id] || 0;
              if (hideTime > 0 && lastTimestampMs <= hideTime) {
                continue;
              }

              mapped.push({
                id: r.id,
                title: r.title,
                symbol: displaySymbol,
                avatar: r.avatar || '/icons/church-logo.png',
                type: 'group',
                lastMessage: lastMsgText,
                timestamp: lastMsgTime,
                lastMessageTimestamp: lastTimestampMs,
                unreadCount,
                isDirectCheck,
                memberCountText: members.length > 0 ? `${members.length} members` : 'Church Group Chat',
                memberIds: members,
                isOnline: PresenceService.isAnyOtherMemberOnline(members.length > 0 ? members : null, currentUser.id)
              });
            }
          }

          if (!mapped.some(c => c.id === 'fellowship')) {
            mapped.unshift(defaultFellowship);
          }

          setConversations(mapped.sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0)));

          setActiveRoomId(prev => (prev && mapped.some(m => m.id === prev)) ? prev : (mapped[0]?.id || 'fellowship'));
        }
      } catch (err) {
        console.warn('Rooms cloud load error:', err);
      }
    };

    loadCloudRooms();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadCloudRooms();
      }
    }, 120000);
    return () => {
      isMounted = false;
      clearInterval(interval);
    };
  }, [currentUser.id, registeredUsers]);

  // Cloud Message Sync with Supabase (Cross-device PC & Mobile)
  useEffect(() => {
    if (!activeRoomId) return;
    let isMounted = true;

    const allUsers = registeredUsers.length > 0 ? registeredUsers : ChurchDataStore.getUsers();

    const loadCloudMessages = async () => {
      try {
        const cloudData = await ChurchDataStore.fetchChatMessagesFromCloud(activeRoomId, 50);
        if (!isMounted) return;

        if (cloudData && cloudData.length > 0) {
          const mapped: ChatMessageItem[] = cloudData.map(d => {
            const cachedReactions = localReactionsRef.current ? localReactionsRef.current[d.id] : undefined;
            const cloudReactions: ReactionItem[] = Array.isArray(d.reactions) ? d.reactions.map((r: any) => ({
              emoji: r.emoji,
              count: r.count || 0,
              reacted: Array.isArray(r.userIds) ? r.userIds.includes(currentUser.id) : (r.reacted || false),
              userIds: r.userIds || []
            })) : [];

            // Robust reaction merge: Never let periodic cloud poll erase user's active reaction
            let effectiveReactions: ReactionItem[] = cloudReactions;
            if (cachedReactions && cachedReactions.length > 0) {
              if (effectiveReactions.length === 0) {
                effectiveReactions = cachedReactions;
              } else {
                const map = new Map<string, ReactionItem>();
                effectiveReactions.forEach(r => map.set(r.emoji, { ...r }));
                cachedReactions.forEach(cr => {
                  const curr = map.get(cr.emoji);
                  if (curr) {
                    if (cr.reacted && !curr.reacted) {
                      curr.reacted = true;
                      curr.count = Math.max(curr.count, cr.count);
                    }
                  } else {
                    map.set(cr.emoji, { ...cr });
                  }
                });
                effectiveReactions = Array.from(map.values());
              }
            }

            const senderUser = allUsers.find(u => u.id === d.sender_id);
            if (d.sender_id && d.sender_id !== currentUser.id && d.created_at) {
              PresenceService.recordUserActivity(d.sender_id, new Date(d.created_at).getTime());
            }
            return {
              id: d.id,
              senderId: d.sender_id,
              senderName: d.sender_name,
              senderAvatar: senderUser?.avatar || d.sender_avatar || '/icons/church-logo.png',
              senderRole: d.sender_role || 'Church Member',
              isMe: d.sender_id === currentUser.id,
              content: d.content,
              timestamp: new Date(d.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
              createdAt: d.created_at,
              isDelivered: d.is_delivered ?? true,
              reactions: effectiveReactions
            };
          });

          // Trigger Lock Screen / Push Notification if new message arrived from someone else
          if (mapped.length > prevMessageCountRef.current && prevMessageCountRef.current > 0) {
            const latest = mapped[mapped.length - 1];
            if (latest && !seenMessageIdsRef.current.has(latest.id) && !latest.isMe && !silent(activeRoomId) && viewingRoom.current !== activeRoomId) {
              NotificationService.notifyNewMessage(latest.senderName, cleanPreviewText(latest.content), {
                roomId: activeRoomId,
                isDirect: activeConversation?.type === 'direct'
              });
            }
          }
          prevMessageCountRef.current = mapped.length;

          // Safe non-destructive merge: Never wipe out local or previous messages!
          setRoomMessages(prev => {
            const current = prev[activeRoomId] || [];
            const map = new Map<string, ChatMessageItem>();
            current.forEach(m => map.set(m.id, m));
            mapped.forEach(m => {
              const ex = map.get(m.id);
              if (ex) {
                map.set(m.id, {
                  ...ex,
                  ...m,
                  status: 'sent',
                  reactions: m.reactions && m.reactions.length > 0 ? m.reactions : ex.reactions
                });
              } else {
                map.set(m.id, m);
              }
            });
            const merged = Array.from(map.values()).sort((a, b) => {
              const tA = a.createdAt ? new Date(a.createdAt).getTime() : (a.id.startsWith('msg-') ? parseInt(a.id.replace('msg-', ''), 10) : 0);
              const tB = b.createdAt ? new Date(b.createdAt).getTime() : (b.id.startsWith('msg-') ? parseInt(b.id.replace('msg-', ''), 10) : 0);
              return tA - tB;
            });
            return {
              ...prev,
              [activeRoomId]: merged
            };
          });

          const last = mapped[mapped.length - 1];
          if (last) {
            const parsed = parseMessageContent(last.content);
            let previewSnippet = last.content;
            if (parsed.photoUrl) {
              previewSnippet = '📷 Photo' + (parsed.caption ? `: ${parsed.caption}` : '');
            } else if (parsed.videoUrl) {
              previewSnippet = '🎥 Video' + (parsed.caption ? `: ${parsed.caption}` : '');
            } else if (parsed.caption) {
              previewSnippet = parsed.caption;
            }

            setConversations(prev => prev.map(c => c.id === activeRoomId ? {
              ...c,
              lastMessage: cleanPreviewText(previewSnippet),
              lastMessageTimestamp: Date.parse(last.createdAt || '') || c.lastMessageTimestamp,
              timestamp: last.timestamp
            } : c));
          }
        }
      } catch (err) {
        console.warn('Chat cloud load error:', err);
      }
    };

    loadCloudMessages();
    window.addEventListener('online',loadCloudMessages);
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState === 'visible') {
        loadCloudMessages();
      }
    }, 120000);

    let channel: any = null;
    if (supabase) {
      try {
        channel = supabase
          .channel(`room-${activeRoomId}`)
          .on('broadcast', {event:'room_signal'}, signals.receive)
          .on('postgres_changes', { 
            event: '*', 
            schema: 'public', 
            table: 'church_chat_messages',
            filter: `room_id=eq.${activeRoomId}` 
          }, (payload: any) => {
            if (payload?.eventType === 'INSERT' && payload.new) {
              const d = payload.new;
              const senderUser = allUsers.find(u => u.id === d.sender_id);
              const cloudReactions: ReactionItem[] = Array.isArray(d.reactions) ? d.reactions.map((r: any) => ({
                emoji: r.emoji,
                count: r.count || 0,
                reacted: Array.isArray(r.userIds) ? r.userIds.includes(currentUser.id) : (r.reacted || false),
                userIds: r.userIds || []
              })) : [];
              const newMsgItem: ChatMessageItem = {
                id: d.id,
                senderId: d.sender_id,
                senderName: d.sender_name || 'Church Believer',
                senderAvatar: senderUser?.avatar || d.sender_avatar || '/icons/church-logo.png',
                senderRole: d.sender_role || 'Church Member',
                isMe: d.sender_id === currentUser.id,
                content: d.content || '',
                timestamp: d.created_at ? new Date(d.created_at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : 'Just now',
                createdAt: d.created_at,
                isDelivered: d.is_delivered ?? true,
                reactions: cloudReactions
              };
              setRoomMessages(prev => {
                const existing = prev[activeRoomId] || [];
                if (existing.some(m => m.id === newMsgItem.id)) return prev;
                return {
                  ...prev,
                  [activeRoomId]: [...existing, newMsgItem]
                };
              });
            } else if (payload?.eventType === 'UPDATE' && payload.new) {
              const d = payload.new;
              setRoomMessages(prev => {
                const existing = prev[activeRoomId] || [];
                const updated = existing.map(m => {
                  if (m.id === d.id) {
                    const cloudReactions: ReactionItem[] = Array.isArray(d.reactions) ? d.reactions.map((r: any) => ({
                      emoji: r.emoji,
                      count: r.count || 0,
                      reacted: Array.isArray(r.userIds) ? r.userIds.includes(currentUser.id) : (r.reacted || false),
                      userIds: r.userIds || []
                    })) : m.reactions;
                    return {
                      ...m,
                      content: d.content ?? m.content,
                      reactions: cloudReactions
                    };
                  }
                  return m;
                });
                return { ...prev, [activeRoomId]: updated };
              });
            } else if (payload?.eventType === 'DELETE' && payload.old) {
              setRoomMessages(prev => {
                const existing = prev[activeRoomId] || [];
                return {
                  ...prev,
                  [activeRoomId]: existing.filter(m => m.id !== payload.old.id)
                };
              });
            } else {
              loadCloudMessages();
            }
          })
          .subscribe(status => {if (status === 'SUBSCRIBED') signals.connected();});
        signals.channel.current = channel;
      } catch {
        // channel error fallback
      }
    }

    return () => {
      isMounted = false;
      clearInterval(interval);
      window.removeEventListener('online',loadCloudMessages);
      signals.channel.current = null;
      if (channel && supabase) {
        try {
          supabase.removeChannel(channel);
        } catch {
          // ignore
        }
      }
    };
  }, [activeRoomId, currentUser.id, activeConversation?.type]);

  // Global Real-Time Supabase WebSocket Broadcast Channel (Sub-50ms message sync across all devices)
  useEffect(() => {
    if (!supabase) return;
    let isSubscribed = true;

    try {
      const channel = supabase.channel('bjc-community-chat-hub', {
        config: {
          broadcast: { self: false }
        }
      });

      channel.on('broadcast', { event: 'chat_activity' }, async ({payload}: any) => {
        if (!isSubscribed || !payload?.id || !payload?.roomId || !supabase || seenMessageIdsRef.current.has(payload.id)) return;
        const room = payload.roomId;
        if (room !== 'fellowship' && !availableRooms.current.some(c => c.id === room) &&
          !(room.startsWith('dm_') && room.slice(3).split('_').includes(currentUser.id))) return;
        const {data} = await supabase.from('church_chat_messages')
          .select('id,room_id,sender_id,sender_name,sender_avatar,sender_role,content,created_at,reactions')
          .eq('room_id',room).eq('id',payload.id).maybeSingle();
        if (data && isSubscribed && data.sender_id !== currentUser.id) {
          handleIncomingBroadcastMessage({ roomId: room, message: data });
        }
      });

      channel.on('broadcast', { event: 'new_chat_message' }, ({ payload }: any) => {
        if (!isSubscribed) return;
        handleIncomingBroadcastMessage(payload);
      });

      channel.on('broadcast', { event: 'chat_reaction' }, ({ payload }: any) => {
        if (!isSubscribed) return;
        handleIncomingBroadcastReaction(payload);
      });

      channel.on('broadcast', { event: 'chat_delete' }, ({ payload }: any) => {
        if (!isSubscribed) return;
        handleIncomingBroadcastDelete(payload);
      });

      channel.on('broadcast', { event: 'faith_note_sync' }, ({ payload }: any) => {
        if (!isSubscribed) return;
        if (payload?.userId && payload?.note !== undefined) {
          PresenceService.setUserFaithNote(payload.userId, payload.note);
          setUserFaithNotes(PresenceService.getAllFaithNotes());
        }
      });

      channel.subscribe((status: string) => {
        if (status === 'SUBSCRIBED') {
          chatHubRef.current = channel;
        }
      });

      chatHubRef.current = channel;

      return () => {
        isSubscribed = false;
        try {
          supabase.removeChannel(channel);
        } catch (_) {}
      };
    } catch (e) {
      console.warn('Realtime chat hub error:', e);
    }
  }, [currentUser.id]);

  // Handle Real-Time Incoming Message from another user
  const handleIncomingBroadcastMessage = (payload: { message: any; roomId: string; targetUserId?: string }) => {
    if (!payload || !payload.message || !payload.roomId) return;
    const msg = payload.message;
    if (payload.roomId !== 'fellowship' && !payload.roomId.startsWith('dm_') &&
        !availableRooms.current.some(room => room.id === payload.roomId)) return;

    // Check if seen to prevent duplicate rendering
    if (seenMessageIdsRef.current.has(msg.id)) return;
    seenMessageIdsRef.current.add(msg.id);

    // If direct message, verify if this user is a participant
    if (payload.roomId.startsWith('dm_')) {
      const isParticipant = payload.roomId.slice(3).split('_').includes(currentUser.id) || payload.targetUserId === currentUser.id;
      if (!isParticipant) return;
    }

    // Format to ChatMessageItem
    const formattedMsg: ChatMessageItem = {
      id: msg.id,
      senderId: msg.senderId || msg.sender_id || '',
      senderName: msg.senderName || msg.sender_name || 'Church Believer',
      senderAvatar: msg.senderAvatar || msg.sender_avatar || '/icons/church-logo.png',
      senderRole: msg.senderRole || msg.sender_role || 'Church Member',
      isMe: (msg.senderId || msg.sender_id) === currentUser.id,
      content: msg.content || '',
      createdAt: msg.createdAt || msg.created_at || new Date().toISOString(),
      timestamp: msg.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      isDelivered: true,
      reactions: msg.reactions || []
    };

    // 1. Append to room messages
    setRoomMessages(prev => {
      const roomList = prev[payload.roomId] || [];
      if (roomList.some(m => m.id === formattedMsg.id)) return prev;
      return {
        ...prev,
        [payload.roomId]: [...roomList, formattedMsg]
      };
    });

    // 2. Preview text for conversation lobby
    const parsed = parseMessageContent(formattedMsg.content);
    let previewSnippet = formattedMsg.content;
    if (parsed.photoUrl) previewSnippet = '📷 Photo' + (parsed.caption ? `: ${parsed.caption}` : '');
    else if (parsed.videoUrl) previewSnippet = '🎥 Video' + (parsed.caption ? `: ${parsed.caption}` : '');
    else if (parsed.caption) previewSnippet = parsed.caption;

    const isCurrentActive = viewingRoom.current === payload.roomId && !document.hidden;
    const isFollowing = isCurrentActive && !readingAway.current;

    // 3. If actively in this room: play chime & auto-scroll
    if (isCurrentActive) {
      if (!formattedMsg.isMe && !silent(payload.roomId)) {
        playAestheticMessageChime();
      }

    } else if (!silent(payload.roomId)) {
      // 4. If in another room or lobby: alert, chime, notification, unread count
      if (!formattedMsg.isMe) {
        playAestheticMessageChime();

        setIncomingAlert({
          id: formattedMsg.id,
          senderName: formattedMsg.senderName,
          senderAvatar: formattedMsg.senderAvatar,
          roomTitle: conversations.find(c => c.id === payload.roomId)?.title || 'Fellowship',
          roomId: payload.roomId,
          preview: cleanPreviewText(previewSnippet)
        });

        setTimeout(() => {
          setIncomingAlert(prev => prev?.id === formattedMsg.id ? null : prev);
        }, 5000);

        NotificationService.notifyNewMessage(
          formattedMsg.senderName,
          cleanPreviewText(previewSnippet),
          { roomId: payload.roomId, isDirect: payload.roomId.startsWith('dm_') }
        ).catch(() => {});

        const isDm = payload.roomId.startsWith('dm_');
        ChurchDataStore.addNotification({
          id: `msg-${formattedMsg.id}`,
          type: isDm ? 'direct_message' : 'fellowship_message',
          title: isDm ? `Message from ${formattedMsg.senderName}` : `Fellowship: ${formattedMsg.senderName}`,
          message: cleanPreviewText(previewSnippet) || 'Sent a message',
          linkRoute: isDm ? 'messages' : 'fellowship',
          createdAt: new Date().toISOString()
        });
      }
    }

    // 5. Update or insert conversation item in lobby
    setConversations(prev => {
      const now = Date.parse(formattedMsg.createdAt || '') || Date.now();
      const existing = prev.find(c => c.id === payload.roomId);

      if (existing) {
        const updated = prev.map(c => {
          if (c.id === payload.roomId) {
            return {
              ...c,
              lastMessage: cleanPreviewText(previewSnippet),
              timestamp: 'Just now',
              lastMessageTimestamp: now,
              unreadCount: isFollowing ? 0 : ((c.unreadCount || 0) + 1),
              isDirectCheck: formattedMsg.isMe
            };
          }
          return c;
        });
        return [...updated].sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0));
      } else if (payload.roomId.startsWith('dm_')) {
        const otherUserId = formattedMsg.isMe ? payload.targetUserId : formattedMsg.senderId;
        const otherUser = registeredUsers.find(u => u.id === otherUserId);
        const newDmConv: ConversationItem = {
          id: payload.roomId,
          title: otherUser?.name || formattedMsg.senderName,
          symbol: '💬',
          avatar: otherUser?.avatar || formattedMsg.senderAvatar,
          type: 'direct',
          lastMessage: cleanPreviewText(previewSnippet),
          timestamp: 'Just now',
          lastMessageTimestamp: now,
          unreadCount: isFollowing ? 0 : 1,
          isDirectCheck: formattedMsg.isMe,
          memberCountText: otherUser?.roleTitle || 'Personal Message',
          isOnline: PresenceService.isUserOnline(otherUserId),
          otherUserId
        };
        return [newDmConv, ...prev].sort((a, b) => (b.lastMessageTimestamp || 0) - (a.lastMessageTimestamp || 0));
      }
      return prev;
    });
  };

  // Handle Real-Time Incoming Reactions
  const handleIncomingBroadcastReaction = (payload: { roomId: string; messageId: string; reactions: ReactionItem[] }) => {
    if (!payload || !payload.roomId || !payload.messageId || !Array.isArray(payload.reactions)) return;
    setRoomMessages(prev => {
      const list = prev[payload.roomId] || [];
      const updated = list.map(m => {
        if (m.id === payload.messageId) {
          return {
            ...m,
            reactions: payload.reactions.map(r => ({...r,reacted:r.userIds?.includes(currentUser.id) || false}))
          };
        }
        return m;
      });
      return {
        ...prev,
        [payload.roomId]: updated
      };
    });
  };

  // Handle Real-Time Incoming Message Deletion
  const handleIncomingBroadcastDelete = (payload: { roomId: string; messageId: string }) => {
    if (!payload || !payload.roomId || !payload.messageId) return;
    setRoomMessages(prev => {
      const list = (prev[payload.roomId] || []).filter(m => m.id !== payload.messageId);
      return {
        ...prev,
        [payload.roomId]: list
      };
    });
  };

  // Photo file picker handler
  const handlePhotoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
      alert('Please select an image file (PNG, JPG, JPEG, WEBP).');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        const MAX_SIZE = 1000;
        let width = img.width;
        let height = img.height;
        if (width > height) {
          if (width > MAX_SIZE) {
            height = Math.round((height * MAX_SIZE) / width);
            width = MAX_SIZE;
          }
        } else {
          if (height > MAX_SIZE) {
            width = Math.round((width * MAX_SIZE) / height);
            height = MAX_SIZE;
          }
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx?.drawImage(img, 0, 0, width, height);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.88);
        setAttachedImage(dataUrl);
        setAttachedVideo(null);
        setAttachedVideoName(null);
      };
      img.src = event.target?.result as string;
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  // Video file picker handler
  const handleVideoSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const isVideoMime = file.type.startsWith('video/');
    const isVideoExt = file.name.match(/\.(mp4|mov|webm|quicktime|m4v|3gp|avi)$/i);

    if (!isVideoMime && !isVideoExt) {
      alert('Please select a valid video clip (MP4, MOV, WebM, etc.).');
      return;
    }

    // Size limit check: 35MB
    if (file.size > 35 * 1024 * 1024) {
      alert('Video file is larger than 35MB. Please choose a shorter clip for fellowship chat.');
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      setAttachedVideo(event.target?.result as string);
      setAttachedVideoName(file.name);
      setAttachedImage(null);
    };
    reader.readAsDataURL(file);
    e.target.value = '';
    textareaRef.current?.focus();
  };

  // Auto-expanding message textarea handler (Part 3)
  const handleTextareaChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputText(e.target.value);
    if (e.target.value) signals.sendTyping();
    const target = e.target;
    target.style.height = 'auto';
    target.style.height = `${Math.min(target.scrollHeight, 112)}px`;
  };

  const handleTextareaKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && typeof window !== 'undefined' && window.innerWidth >= 768) {
      e.preventDefault();
      if (inputText.trim() || attachedImage || attachedVideo) {
        handleSendMessage(e as any);
      }
    }
  };

  // Send message handler with Reply, Photo, and Video support
  const handleSendMessage = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const liveRes = MemberModerationService.getActiveRestriction(currentUser.id, 'message', currentUser.username);
    if (liveRes) {
      setMsgRestriction(liveRes);
      return;
    }
    if (!inputText.trim() && !attachedImage && !attachedVideo) return;

    let fullContent = inputText.trim();

    // 1. Attach Video or Photo
    if (attachedVideo) {
      fullContent = `[VIDEO:${attachedVideo}] ${fullContent}`.trim();
    } else if (attachedImage) {
      fullContent = `[PHOTO:${attachedImage}] ${fullContent}`.trim();
    }

    // 2. Attach Quoted Reply
    if (replyingTo) {
      const encodedText = encodeURIComponent(replyingTo.text);
      fullContent = `[REPLY:${replyingTo.id}|${replyingTo.senderName}|${encodedText}] ${fullContent}`.trim();
    }

    queueMessage(fullContent);

    // Reset inputs
    setInputText('');
    setAttachedImage(null);
    setAttachedVideo(null);
    setAttachedVideoName(null);
    setReplyingTo(null);
    setIsEmojiPickerOpen(false);

    // Unhide room if previously hidden
    const hiddenKey = `bjc_hidden_conversations_${currentUser.id}`;
    try {
      const currentHidden = JSON.parse(localStorage.getItem(hiddenKey) || '{}');
      if (currentHidden[activeRoomId]) {
        delete currentHidden[activeRoomId];
        localStorage.setItem(hiddenKey, JSON.stringify(currentHidden));
      }
    } catch {}
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto';
    }
  };

  const sending = useRef(new Set<string>());
  const queueMessage = (content: string) => {
    const created = new Date();
    const msg: ChatMessageItem = {
      id: 'msg-' + Date.now() + '-' + crypto.randomUUID(),
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar || '/icons/church-logo.png',
      senderRole: currentUser.roleTitle || 'Church Member',
      content,
      isMe: true,
      createdAt: created.toISOString(),
      timestamp: created.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      status: 'sending',
      reactions: []
    };
    setRoomMessages(prev => ({ ...prev, [activeRoomId]: [...(prev[activeRoomId] || []), msg] }));
    void deliver(msg);
  };

  const deliver = async (msg: ChatMessageItem) => {
    if (!activeRoomId || msg.senderId !== currentUser.id || sending.current.has(msg.id)) return;
    const restriction = MemberModerationService.getActiveRestriction(currentUser.id, 'message', currentUser.username);
    if (restriction) { setMsgRestriction(restriction); return; }
    sending.current.add(msg.id);
    const update = (status: ChatMessageItem['status']) => setRoomMessages(prev => ({
      ...prev,
      [activeRoomId]: (prev[activeRoomId] || []).map(item =>
        item.id === msg.id && item.status !== 'sent' ? {...item, status, isDelivered: status === 'sent'} : item)
    }));
    update('sending');
    const ok = await ChurchDataStore.sendChatMessageToCloud({
      id: msg.id, roomId: activeRoomId, senderId: currentUser.id, senderName: msg.senderName,
      senderAvatar: msg.senderAvatar, senderRole: msg.senderRole, content: msg.content, reactions: []
    }).catch(() => false);
    sending.current.delete(msg.id);
    update(ok ? 'sent' : 'failed');
    if (!ok) return;

    const fullContent = msg.content;
    const previewSnippet = cleanPreviewText(fullContent);
    const now = Date.now();
    setConversations(prev => prev.map(c => c.id !== activeRoomId ? c : {
      ...c, lastMessage: previewSnippet, timestamp: 'Just now', lastMessageTimestamp: now,
      isDirectCheck: true, unreadCount: 0
    }));
    // The shared notification channel must never carry private message bodies.
    void chatHubRef.current?.send({
      type: 'broadcast', event: 'chat_activity',
      payload: { roomId: activeRoomId, id: msg.id }
    });

    // Trigger Web Push Notification
    const directRecipientId = activeConversation?.otherUserId || 
      (activeConversation?.id?.startsWith('dm_') 
        ? activeConversation.id.replace('dm_', '').split('_').find(id => id !== currentUser.id)
        : (activeConversation?.type === 'direct' ? activeConversation.id : null));

    if (directRecipientId) {
      PushNotificationService.notifyDirectMessage(
        directRecipientId,
        currentUser.name,
        previewSnippet,
        activeRoomId
      );
    } else {
      // Group message: determine recipient member IDs
      let recipients: string[] = [];
      if (activeConversation?.symbol && activeConversation.symbol.startsWith('{')) {
        try {
          const meta = JSON.parse(activeConversation.symbol);
          if (Array.isArray(meta.members)) {
            recipients = meta.members.filter((id: string) => id !== currentUser.id);
          }
        } catch {}
      }
      if (recipients.length === 0 && activeRoomId === 'fellowship') {
        recipients = registeredUsers.filter(u => u.id !== currentUser.id).slice(0, 30).map(u => u.id);
      }
      if (activeConversation?.memberIds?.length) recipients = activeConversation.memberIds.filter(id => id !== currentUser.id);
      if (recipients.length) PushNotificationService.notifyGroupMessage(
        recipients,
        currentUser.name,
        activeConversation?.title || 'Sanctuary Fellowship',
        previewSnippet,
        activeRoomId
      );
    }

    // Check for @mentions in chat message
    const chatMentions = cleanPreviewText(fullContent).match(/@([a-zA-Z0-9_.-]+)/g);
    if (chatMentions) {
      chatMentions.forEach(m => {
        const cleanUname = m.replace('@', '').toLowerCase();
        const mentionedUser = registeredUsers.find(u => u.username?.toLowerCase() === cleanUname);
        if (mentionedUser && mentionedUser.id !== currentUser.id && (activeRoomId === 'fellowship' || activeConversation?.memberIds?.includes(mentionedUser.id))) {
          PushNotificationService.notifyMention(
            mentionedUser.id,
            currentUser.name,
            previewSnippet,
            `/?tab=fellowship&room=${activeRoomId}`,
            true
          );
        }
      });
    }
  };

  const handleSendQuickLike = (emoji = '👍') => {
    if (!msgRestriction) queueMessage(emoji);
  };

  // Toggle Reaction on message (Cross-Device Cloud Sync)
  const handleToggleReaction = (msgId: string, emoji: string) => {
    setActiveReactionMsgId(null);

    const list = roomMessages[activeRoomId] || [];
    const targetMsg = list.find(m => m.id === msgId);
    if (!targetMsg) return;

    const reactions: ReactionItem[] = targetMsg.reactions 
      ? targetMsg.reactions.map(r => ({
          emoji: r.emoji,
          count: r.count,
          reacted: r.reacted,
          userIds: r.userIds ? [...r.userIds] : []
        }))
      : [];

    const existing = reactions.find(r => r.emoji === emoji);

    if (existing) {
      const userIds = existing.userIds ? [...existing.userIds] : [];
      if (existing.reacted) {
        existing.count = Math.max(0, existing.count - 1);
        existing.reacted = false;
        existing.userIds = userIds.filter(id => id !== currentUser.id);
      } else {
        existing.count += 1;
        existing.reacted = true;
        if (!userIds.includes(currentUser.id)) userIds.push(currentUser.id);
        existing.userIds = userIds;
      }
    } else {
      reactions.push({ emoji, count: 1, reacted: true, userIds: [currentUser.id] });
    }

    const filteredReactions = reactions.filter(r => r.count > 0);

    // 1. Immediately update React state
    setRoomMessages(prev => {
      const currentList = prev[activeRoomId] || [];
      const updated = currentList.map(msg => {
        if (msg.id !== msgId) return msg;
        return {
          ...msg,
          reactions: filteredReactions
        };
      });
      return {
        ...prev,
        [activeRoomId]: updated
      };
    });

    // 2. Save synchronously to local persistent reaction cache so interval polling never clears it
    if (!localReactionsRef.current) (localReactionsRef as any).current = {};
    localReactionsRef.current[msgId] = filteredReactions;
    try {
      localStorage.setItem('bjc_local_reactions', JSON.stringify(localReactionsRef.current));
    } catch {}

    // 3. Broadcast real-time reaction update over WebSocket
    if (chatHubRef.current) {
      chatHubRef.current.send({
        type: 'broadcast',
        event: 'chat_reaction',
        payload: {
          roomId: activeRoomId,
          messageId: msgId,
          reactions: filteredReactions
        }
      });
    }

    // 4. Sync to Cloud DB
    ChurchDataStore.updateChatReactionsInCloud(msgId, filteredReactions).catch(() => {});
  };

  // Delete message handler (Opens option dialog: Delete for me vs Delete for everyone)
  const handleDeleteMessage = (msg: ChatMessageItem) => {
    setMessageToDelete(msg);
  };

  // Start 1-on-1 Direct Message with another member
  const handleStartDirectMessage = async (targetUser: UserProfile) => {
    if (targetUser.id === currentUser.id) {
      alert("You cannot start a direct message with yourself.");
      return;
    }

    const sortedIds = [currentUser.id, targetUser.id].sort();
    const dmRoomId = `dm_${sortedIds.join('_')}`;

    const existing = conversations.find(c => c.id === dmRoomId);
    if (!existing) {
      const newDm: ConversationItem = {
        id: dmRoomId,
        title: targetUser.name,
        symbol: '💬',
        avatar: targetUser.avatar || '/icons/church-logo.png',
        type: 'direct',
        lastMessage: 'Personal message started.',
        timestamp: 'Just now',
        lastMessageTimestamp: Date.now(),
        unreadCount: 0,
        memberCountText: targetUser.roleTitle || 'Personal Message',
        isOnline: PresenceService.isUserOnline(targetUser.id),
        otherUserId: targetUser.id
      };

      setConversations(prev => [newDm, ...prev]);

      await ChurchDataStore.createChatRoomInCloud({
        id: dmRoomId,
        title: `${currentUser.name} & ${targetUser.name}`,
        type: 'direct',
        symbol: '💬',
        avatar: targetUser.avatar || '/icons/church-logo.png',
        createdBy: currentUser.id
      });
    }

    setActiveRoomId(dmRoomId);
    setFilterTab('direct');
    setMobileActiveView('chat');
    setIsComposeModalOpen(false);
    setViewingProfileUser(null);
  };

  // View Member Profile
  const handleViewProfile = (senderId: string, senderName: string, senderAvatar: string, senderRole?: string) => {
    const found = registeredUsers.find(u => u.id === senderId);
    if (found) {
      setViewingProfileUser(found);
    } else {
      setViewingProfileUser({
        id: senderId,
        name: senderName,
        username: senderName.toLowerCase().replace(/\s+/g, ''),
        email: `${senderName.toLowerCase().replace(/\s+/g, '')}@beholdingjesus.org`,
        role: 'member',
        roleTitle: senderRole || 'Church Member',
        avatar: senderAvatar || '/icons/church-logo.png',
        bio: 'Disciple of Christ at Beholding Jesus Church.',
        joinedDate: 'Active Member'
      });
    }
  };

  // Prepare reply to message
  const handleInitiateReply = (msg: ChatMessageItem) => {
    const parsed = parseMessageContent(msg.content);
    let preview = parsed.voice ? 'Voice note' : parsed.caption || 'Message';
    if (parsed.photoUrl) preview = '📷 Photo' + (parsed.caption ? `: ${parsed.caption}` : '');
    else if (parsed.videoUrl) preview = '🎥 Video' + (parsed.caption ? `: ${parsed.caption}` : '');

    setReplyingTo({
      id: msg.id,
      senderName: msg.senderName,
      text: preview.slice(0, 80)
    });

    textareaRef.current?.focus();
  };

  // Create new group chat with selected participants
  const handleCreateNewChat = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newChatTitle.trim()) return;

    const newId = `gc-${Date.now()}`;
    const title = newChatTitle.trim();
    const allParticipantIds = Array.from(new Set([currentUser.id, ...selectedGroupMemberIds]));
    const symbolMetadata = JSON.stringify({
      icon: '👥',
      members: allParticipantIds
    });

    const newConv: ConversationItem = {
      id: newId,
      title,
      symbol: '👥',
      avatar: groupPhoto || '/icons/church-logo.png',
      type: 'group',
      lastMessage: `Group chat created by ${currentUser.name}.`,
      timestamp: 'Just now',
      lastMessageTimestamp: Date.now(),
      unreadCount: 0,
      memberCountText: `${allParticipantIds.length} members`
    };

    setConversations(prev => [newConv, ...prev]);
    setActiveRoomId(newId);
    // Notify invited participants of new group chat
    selectedGroupMemberIds.forEach(invitedId => {
      ChurchDataStore.addNotification({
        userId: invitedId,
        type: 'fellowship_message',
        title: 'New Group Chat Invitation',
        message: `${currentUser.name} invited you to "${title}"`,
        linkRoute: 'fellowship'
      });
      PushNotificationService.notifyGroupInvitation(
        invitedId,
        currentUser.name,
        title,
        newId
      );
    });

    setNewChatTitle('');
    setGroupPhoto('');
    setSelectedGroupMemberIds([]);
    setIsComposeModalOpen(false);

    await ChurchDataStore.createChatRoomInCloud({
      id: newId,
      title,
      type: 'group',
      symbol: symbolMetadata,
      avatar: groupPhoto || '/icons/church-logo.png',
      createdBy: currentUser.id
    });

    const welcomeMsgId = `msg-${Date.now()}`;
    await ChurchDataStore.sendChatMessageToCloud({
      id: welcomeMsgId,
      roomId: newId,
      senderId: currentUser.id,
      senderName: currentUser.name,
      senderAvatar: currentUser.avatar || '/icons/church-logo.png',
      senderRole: currentUser.roleTitle || 'Church Member',
      content: `Welcome to ${title}! May God bless our fellowship and conversations here. 🙏`,
      reactions: []
    });
  };

  // Real church members for the top story reel: active members first, then offline church family
  const storyTrayMembers = useMemo(() => {
    return registeredUsers
      .filter(u => u.id && u.id !== 'guest-visitor' && u.id !== currentUser.id)
      .map(u => {
        const isOnline = PresenceService.isUserOnline(u.id);
        const note = userFaithNotes[u.id] || PresenceService.getUserFaithNote(u.id) || null;
        return {
          ...u,
          isOnline,
          note
        };
      })
      .sort((a, b) => {
        if (a.isOnline && !b.isOnline) return -1;
        if (!a.isOnline && b.isOnline) return 1;
        if (a.note && !b.note) return -1;
        if (!a.note && b.note) return 1;
        return a.name.localeCompare(b.name);
      })
      .slice(0, 14);
  }, [registeredUsers, onlineUserIds, userFaithNotes, currentUser.id]);

  // Real Faith note getter (strictly user-entered, no hardcoded defaults)
  const getFaithNote = (user: { id: string; role?: string; bio?: string }) => {
    if (user.id === currentUser.id) {
      return userFaithNote && userFaithNote.trim() ? userFaithNote.trim() : null;
    }
    const realNote = userFaithNotes[user.id] || PresenceService.getUserFaithNote(user.id);
    if (realNote && realNote.trim()) {
      return realNote.trim();
    }
    return null;
  };

  const extractUrl = (text: string): string | null => {
    if (!text) return null;
    const match = text.match(/(https?:\/\/[^\s]+)/i);
    return match ? match[0] : null;
  };

  return (
    <div className="bjc-app-container px-0 md:py-3 relative">
      
      {/* Aesthetic In-App Notification Toast */}
      {incomingAlert && (
        <div 
          onClick={() => {

            setActiveRoomId(incomingAlert.roomId);
            setMobileActiveView('chat');
            setIncomingAlert(null);
          }}
          className="fixed top-16 sm:top-20 left-1/2 -translate-x-1/2 z-[9999999] w-[92%] max-w-md bg-[#111c2e]/95 dark:bg-[#0D1017]/95 backdrop-blur-2xl border border-[#DDA74F]/50 rounded-2xl shadow-2xl p-3 flex items-center gap-3 cursor-pointer hover:border-[#DDA74F] transition-all duration-300 animate-in slide-in-from-top-6 text-white"
        >
          <div className="relative shrink-0">
            <img 
              src={incomingAlert.senderAvatar || '/icons/church-logo.png'} 
              alt={incomingAlert.senderName} 
              className="w-11 h-11 rounded-full object-cover ring-2 ring-[#DDA74F]/90 shadow-md"
            />
            <span className="absolute -bottom-0.5 -right-0.5 w-4 h-4 rounded-full bg-[#DDA74F] text-slate-950 flex items-center justify-center text-[9px] font-black shadow-xs ring-1 ring-slate-900">
              <Bell className="w-2.5 h-2.5 fill-current" />
            </span>
          </div>
          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between text-xs gap-1">
              <span className="font-bold text-[#F4C978] truncate">{incomingAlert.senderName}</span>
              <span className="text-[10px] text-slate-300 px-2 py-0.5 rounded-full bg-white/10 shrink-0 font-medium">
                {incomingAlert.roomTitle}
              </span>
            </div>
            <p className="text-xs text-slate-200 truncate mt-0.5 font-medium">
              {incomingAlert.preview}
            </p>
          </div>
          <button 
            onClick={(e) => {
              e.stopPropagation();
              setIncomingAlert(null);
            }}
            className="p-1.5 rounded-full hover:bg-white/10 text-slate-400 hover:text-white transition shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* ============================================================== */}
      {/* MAIN CHAT SYSTEM LAYOUT (Clean Messenger UI, Font & Sizing)     */}
      {/* ============================================================== */}
      <div className={`font-[system-ui,-apple-system,BlinkMacSystemFont,'Segoe_UI',Roboto,Helvetica,Arial,sans-serif] antialiased rounded-none md:rounded-3xl bg-white dark:bg-[#1A1617] border-0 md:border border-stone-200/80 dark:border-white/[0.08] shadow-[0_8px_40px_rgba(15,23,42,0.06)] dark:shadow-[0_24px_60px_rgba(0,0,0,0.55)] overflow-hidden grid grid-cols-1 md:grid-cols-12 ${
        mobileActiveView === 'chat'
          ? 'h-[100dvh] md:h-[calc(100dvh-88px)]'
          : 'h-[calc(100dvh-56px)] sm:h-[calc(100dvh-64px)] md:h-[calc(100dvh-88px)]'
      } min-h-[420px]`}>
        
        {/* ============================================================ */}
        {/* LEFT COLUMN: FELLOWSHIP INBOX, ACTIVE/OFFLINE & FAITH NOTES  */}
        {/* ============================================================ */}
        <div className={`community-inbox ${mobileActiveView === 'chat' ? 'hidden md:flex' : 'flex'} md:col-span-5 lg:col-span-5 xl:col-span-4 border-r border-stone-200/75 dark:border-white/[0.07] flex-col h-full min-h-0 overflow-hidden bg-white dark:bg-[#1A1617]`}>
          
          {/* Top Bar */}
          <div className="shrink-0 px-4 pt-3.5 pb-2 flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div 
                onClick={() => setViewingProfileUser(currentUser)}
                className="relative w-9 h-9 rounded-full shrink-0 cursor-pointer hover:opacity-90 transition"
                title={`${currentUser.name} (View Profile)`}
              >
                <img 
                  src={currentUser.avatar || '/icons/church-logo.png'} 
                  alt="My Profile" 
                  className="w-full h-full rounded-full object-cover border border-stone-200 dark:border-white/15"
                />
                {PresenceService.isUserOnline(currentUser.id) && (
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-[#31A24C] border-2 border-white dark:border-[#1A1617]" />
                )}
              </div>
              <div className="flex items-center gap-2">
                <h1 className="text-[20px] sm:text-[22px] font-bold tracking-[-0.02em] text-slate-900 dark:text-[#F5F2F3]">
                  Fellowship
                </h1>
                {totalUnreadCount > 0 && (
                  <span className="px-2 py-0.5 rounded-full bg-[#2563EB]/15 dark:bg-white/10 text-[#2563EB] dark:text-[#F5F2F3] text-[11px] font-semibold">
                    {totalUnreadCount}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                onClick={handleEnableNotifications}
                className={`p-2 rounded-full relative transition cursor-pointer ${
                  notifPermission === 'granted'
                    ? 'text-[#31A24C] hover:bg-emerald-50 dark:hover:bg-white/[0.07]'
                    : 'text-slate-400 hover:text-slate-700 dark:hover:text-white hover:bg-stone-100 dark:hover:bg-white/[0.07]'
                }`}
                title={notifPermission === 'granted' ? 'Lock Screen Alerts are active' : 'Enable notifications'}
              >
                {notifPermission === 'granted' ? <BellRing className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
              </button>

              <button
                onClick={() => {
                  setComposeTab('direct');
                  setIsComposeModalOpen(true);
                }}
                className="w-9 h-9 rounded-full bg-stone-100 dark:bg-[#2C2729] hover:bg-stone-200 dark:hover:bg-[#383234] text-slate-800 dark:text-[#F5F2F3] flex items-center justify-center transition active:scale-95 cursor-pointer"
                title="New Message or Group"
              >
                <SquarePen className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Search Capsule */}
          <div className="shrink-0 px-4 py-2">
            <div className="relative flex items-center bg-[#F1F1F3] dark:bg-[#2C2729] rounded-full px-3.5 py-2 transition focus-within:ring-2 focus-within:ring-white/20">
              <Search className="w-4 h-4 text-slate-400 dark:text-white/50 shrink-0 mr-2" />
              <input
                type="text"
                aria-label="Search conversations and members"
                placeholder="Search chats and members"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full bg-transparent text-[14px] text-slate-900 dark:text-[#F5F2F3] placeholder:text-slate-400 dark:placeholder:text-white/50 focus:outline-none"
              />
              {searchQuery && (
                <button onClick={() => setSearchQuery('')} className="text-slate-400 hover:text-slate-600 dark:hover:text-white p-0.5 cursor-pointer">
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
            </div>
          </div>

          <button type="button" className="faith-notes-toggle" aria-expanded={notesOpen} onClick={() => setNotesOpen(!notesOpen)}>
            <BookOpen size={16} /> Faith notes &amp; active members
            <ChevronDown size={16} className={notesOpen ? 'ml-auto rotate-180' : 'ml-auto'} />
          </button>
          {notesOpen && <div className="shrink-0 px-3.5 pt-2 pb-2.5 flex items-center gap-3.5 overflow-x-auto no-scrollbar border-b border-stone-200/70 dark:border-white/[0.06]">
            
            {/* 1st Item: Your Faith Note */}
            <div 
              onClick={() => setIsFaithNoteModalOpen(true)}
              className="flex flex-col items-center shrink-0 w-16 cursor-pointer group text-center"
              title="Tap to set your note"
            >
              <div className="relative mb-1 flex flex-col items-center">
                <div className="mb-1 px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-[#2C2729] text-[10px] text-slate-700 dark:text-[#F5F2F3]/80 font-medium max-w-[74px] truncate shadow-xs">
                  {userFaithNote || 'Note…'}
                </div>
                <div 
                  className="relative rounded-full shrink-0 group-hover:scale-105 transition-transform"
                  style={{ width: '52px', height: '52px', minWidth: '52px', minHeight: '52px', maxWidth: '52px', maxHeight: '52px' }}
                >
                  <img 
                    src={currentUser.avatar || '/icons/church-logo.png'} 
                    alt="You" 
                    className="w-full h-full rounded-full object-cover shrink-0 block border border-stone-200 dark:border-white/15" 
                  />
                  <span className="absolute -bottom-0.5 -right-0.5 w-[18px] h-[18px] rounded-full bg-[#302A2D] dark:bg-white text-white dark:text-[#141213] flex items-center justify-center text-[12px] font-bold border-2 border-white dark:border-[#1A1617]">
                    +
                  </span>
                </div>
              </div>
              <span className="text-[11.5px] font-normal text-slate-600 dark:text-[#A09B9D] truncate max-w-[64px]">
                Your note
              </span>
            </div>

            {/* Real Registered Members (Active First, Offline Next) */}
            {storyTrayMembers.map(member => {
              const note = getFaithNote(member);
              return (
                <div
                  key={member.id}
                  onClick={() => handleViewProfile(member.id, member.name, member.avatar, member.roleTitle)}
                  className="flex flex-col items-center shrink-0 w-16 cursor-pointer group text-center"
                  title={`${member.name} — ${member.isOnline ? 'Active now' : PresenceService.getLastSeenText(member.id)}`}
                >
                  <div className="relative mb-1 flex flex-col items-center">
                    {note && (
                      <div className="mb-1 px-2.5 py-0.5 rounded-full bg-stone-100 dark:bg-[#2C2729] text-slate-800 dark:text-[#F5F2F3] text-[10px] font-medium max-w-[74px] truncate shadow-xs">
                        {note}
                      </div>
                    )}
                    <div 
                      className="relative rounded-full shrink-0 transition-transform group-hover:scale-105"
                      style={{ width: '52px', height: '52px', minWidth: '52px', minHeight: '52px', maxWidth: '52px', maxHeight: '52px' }}
                    >
                      <img 
                        src={member.avatar || '/icons/church-logo.png'} 
                        alt={member.name}
                        onError={(e) => {
                          const img = e.currentTarget;
                          if (!img.dataset.fallbackApplied) {
                            img.dataset.fallbackApplied = '1';
                            img.src = '/icons/church-logo.png';
                          }
                        }}
                        className={`w-full h-full rounded-full object-cover border border-stone-200 dark:border-white/15 shrink-0 block transition ${
                          member.isOnline ? '' : 'opacity-75'
                        }`}
                      />
                      {member.isOnline ? (
                        <span
                          title="Active now"
                          className="absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#1A1617] bg-[#31A24C]"
                        />
                      ) : (
                        <span
                          title="Offline"
                          className="absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-[#1A1617] bg-slate-400 dark:bg-[#5E585B]"
                        />
                      )}
                    </div>
                  </div>
                  <span className={`text-[11.5px] font-normal truncate max-w-[64px] transition-colors ${
                    member.isOnline ? 'text-slate-900 dark:text-[#F5F2F3] font-medium' : 'text-slate-500 dark:text-[#8E898B]'
                  }`}>
                    {member.name.split(' ')[0]}
                  </span>
                </div>
              );
            })}
          </div>}

          {/* Inbox filters */}
          <div className="inbox-tabs shrink-0 flex items-center justify-between overflow-x-auto no-scrollbar">
            {[
              { id: 'all', label: 'All', count: totalUnreadCount },
              { id: 'unread', label: 'Unread', count: 0 },
              { id: 'groups', label: 'Groups', count: groupsUnreadCount },
              { id: 'direct', label: 'Direct', count: directUnreadCount },
              { id: 'members', label: 'Members', count: 0 },
              ...(Object.values(prefs).some(p => p.archived) || filterTab === 'archived' ? [{id:'archived', label:'Archived', count:0}] : [])
            ].map(tab => (
              <button
                key={tab.id}
                aria-pressed={filterTab === tab.id}
                onClick={() => setFilterTab(tab.id as any)}
                className={`px-3 py-1.5 rounded-full font-semibold transition-all text-[12.5px] active:scale-95 flex items-center gap-1.5 shrink-0 cursor-pointer ${
                  filterTab === tab.id
                    ? 'bg-slate-900 dark:bg-white text-white dark:text-[#141213]'
                    : 'bg-[#F1F1F3] dark:bg-[#2C2729] text-slate-600 dark:text-[#A8A3A5] hover:bg-stone-200 dark:hover:bg-[#383234]'
                }`}
              >

                <span>{tab.label}</span>
                {tab.count > 0 && (
                  <span className={`px-1.5 py-0.2 rounded-full text-[10px] font-bold ${
                    filterTab === tab.id
                      ? 'bg-[#2563EB] text-white'
                      : 'bg-white/80 dark:bg-white/15 text-slate-800 dark:text-white'
                  }`}>
                    {tab.count > 99 ? '99+' : tab.count}
                  </span>
                )}
              </button>
            ))}
          </div>

          {/* Conversations or Member Directory Scroll Area */}
          <div className="flex-1 min-h-0 overflow-y-auto pt-1 pb-24 md:pb-1 px-1.5 space-y-0.5">
            {filterTab === 'members' ? (
              /* Active & Offline Church Members Directory View */
              <div className="space-y-3 p-1">
                {(() => {
                  const activeMembers = searchedMembers.filter((m) => PresenceService.isUserOnline(m.id));
                  const offlineMembers = searchedMembers.filter((m) => !PresenceService.isUserOnline(m.id));

                  const renderMemberRow = (member: UserProfile, isOnline: boolean) => {
                    const lastSeen = isOnline ? 'Active now' : PresenceService.getLastSeenText(member.id);
                    const note = getFaithNote(member);
                    const isMe = member.id === currentUser.id;

                    return (
                      <div
                        key={member.id}
                        className="p-2.5 rounded-2xl hover:bg-stone-100 dark:hover:bg-[#241F21] transition flex items-center justify-between gap-3 group"
                      >
                        <div 
                          onClick={() => handleViewProfile(member.id, member.name, member.avatar, member.roleTitle)}
                          className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="relative shrink-0">
                            <img
                              src={member.avatar || '/icons/church-logo.png'}
                              alt={member.name}
                              onError={(e) => {
                                const img = e.currentTarget;
                                if (!img.dataset.fallbackApplied) {
                                  img.dataset.fallbackApplied = '1';
                                  img.src = '/icons/church-logo.png';
                                }
                              }}
                              className={`w-11 h-11 rounded-full object-cover border border-stone-200 dark:border-white/10 ${
                                isOnline ? '' : 'opacity-75'
                              }`}
                            />
                            <span
                              title={isOnline ? 'Active now' : 'Offline'}
                              className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-[#1A1617] ${
                                isOnline ? 'bg-[#31A24C]' : 'bg-slate-400 dark:bg-[#5E585B]'
                              }`}
                            />
                          </div>

                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-900 dark:text-[#F5F2F3] truncate">
                              <span className="truncate">{member.name}</span>
                              {isMe && <span className="text-[11px] text-slate-400 font-normal shrink-0">(You)</span>}
                            </div>
                            <div className="text-[12px] text-slate-500 dark:text-[#9D989A] truncate flex items-center gap-1.5">
                              <span className={isOnline ? 'text-[#31A24C] font-medium' : ''}>
                                {lastSeen}
                              </span>
                              {member.roleTitle && (
                                <>
                                  <span>•</span>
                                  <span className="truncate">{member.roleTitle}</span>
                                </>
                              )}
                            </div>
                            {note && (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-100 dark:bg-[#2C2729] text-slate-700 dark:text-[#F5F2F3]/80 text-[10.5px] max-w-full truncate">
                                <span className="truncate">{note}</span>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!isMe && (
                            <button
                              onClick={() => handleStartDirectMessage(member)}
                              className="px-3 py-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#141213] font-semibold text-[12px] hover:opacity-90 transition flex items-center gap-1 cursor-pointer"
                            >
                              <MessageSquare className="w-3 h-3" />
                              <span>Chat</span>
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  };

                  return (
                    <>
                      <div className="flex items-center justify-between px-2 py-1 text-[12px] text-slate-500 dark:text-[#9D989A]">
                        <span className="font-semibold text-slate-800 dark:text-[#F5F2F3]">
                          Members ({searchedMembers.length})
                        </span>
                        <div className="flex items-center gap-2.5 text-[11.5px]">
                          <span className="flex items-center gap-1 text-[#31A24C] font-medium">
                            <span className="w-2 h-2 rounded-full bg-[#31A24C]" />
                            {activeMembers.length} active
                          </span>
                          <span className="flex items-center gap-1 text-slate-400 dark:text-[#8E898B]">
                            <span className="w-2 h-2 rounded-full bg-slate-400 dark:bg-[#5E585B]" />
                            {offlineMembers.length} offline
                          </span>
                        </div>
                      </div>

                      {searchedMembers.length === 0 ? (
                        <div className="p-8 text-center text-slate-400 space-y-2">
                          <Users className="w-8 h-8 mx-auto opacity-50" />
                          <p className="text-[13px] font-medium">
                            {searchQuery.trim() ? `No members found matching "${searchQuery}"` : 'No registered members found.'}
                          </p>
                        </div>
                      ) : (
                        <div className="space-y-3">
                          {activeMembers.length > 0 && (
                            <div className="space-y-0.5">
                              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-[#31A24C]">
                                Active Now ({activeMembers.length})
                              </div>
                              {activeMembers.map((m) => renderMemberRow(m, true))}
                            </div>
                          )}

                          {offlineMembers.length > 0 && (
                            <div className="space-y-0.5">
                              <div className="px-2 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-[#8E898B]">
                                Offline ({offlineMembers.length})
                              </div>
                              {offlineMembers.map((m) => renderMemberRow(m, false))}
                            </div>
                          )}
                        </div>
                      )}
                    </>
                  );
                })()}
              </div>
            ) : (
              /* Regular Conversations + Search Results View */
              <>
                {/* 1. If actively searching, show matching Conversations first */}
                {searchQuery.trim() && filteredConversations.length > 0 && (
                  <div className="px-3 py-1 text-[10px] font-bold text-slate-400 uppercase tracking-wider">
                    Conversations ({filteredConversations.length})
                  </div>
                )}

                {/* List Conversations */}
                {filteredConversations.map(conv => {
                  const isActive = conv.id === activeRoomId && (reading.desktop || mobileActiveView === 'chat');
                  const hasUnread = Boolean(conv.unreadCount && conv.unreadCount > 0);

                  return (
                    <div
                      key={conv.id}
                      data-room={conv.id}
                      tabIndex={0}
                      role="button"
                      aria-label={conv.title}
                      onKeyDown={e => { if (e.key === 'Enter' && e.target === e.currentTarget) e.currentTarget.click(); }}
                      data-no-swipe
                      onTouchStart={e => {
                        swipeStart.current = {x:e.touches[0].clientX,y:e.touches[0].clientY};
                        startLongPress(conv);
                      }}
                      onTouchEnd={() => {cancelLongPress();swipeStart.current=null;}}
                      onTouchCancel={() => {cancelLongPress();swipeStart.current=null;}}
                      onTouchMove={e => {
                        if (!swipeStart.current) return;
                        const dx = e.touches[0].clientX - swipeStart.current.x;
                        const dy = Math.abs(e.touches[0].clientY - swipeStart.current.y);
                        if (Math.abs(dx)>8 || dy>8) cancelLongPress();
                        if (dy>16) swipeStart.current=null;
                        else if (dx < -52) {
                          swipeStart.current=null;
                          isLongPressTriggeredRef.current=true;
                          setLongPressedConv(conv);
                        }
                      }}
                      onMouseDown={() => startLongPress(conv)}
                      onMouseUp={cancelLongPress}
                      onMouseLeave={cancelLongPress}
                      onContextMenu={(e) => {
                        e.preventDefault();
                        setLongPressedConv(conv);
                      }}
                      onClick={() => {
                        if (isLongPressTriggeredRef.current) {
                          isLongPressTriggeredRef.current = false;
                          return;
                        }

                        setActiveRoomId(conv.id);
                        setMobileActiveView('chat');
                      }}
                      className={`px-3 py-2.5 rounded-2xl cursor-pointer transition-all flex items-center gap-3.5 select-none relative ${
                        isActive
                          ? 'bg-stone-100/90 dark:bg-[#2C2729]'
                          : hasUnread
                            ? 'bg-blue-500/[0.06] dark:bg-white/[0.05] hover:bg-blue-500/[0.1]'
                            : 'hover:bg-stone-50 dark:hover:bg-[#241F21]'
                      }`}
                    >
                      {/* Circular avatar with live Active (#31A24C) / Offline status dot */}
                      <div className="relative shrink-0">
                        <img
                          src={conv.avatar}
                          alt={conv.title}
                          onError={(e) => {
                            const img = e.currentTarget;
                            if (!img.dataset.fallbackApplied) {
                              img.dataset.fallbackApplied = '1';
                              img.src = '/icons/church-logo.png';
                            }
                          }}
                          className={`w-12 h-12 rounded-full object-cover transition-all ${
                            hasUnread
                              ? 'ring-2 ring-[#31A24C] ring-offset-2 ring-offset-white dark:ring-offset-[#1A1617]'
                              : 'border border-stone-200/80 dark:border-white/[0.08]'
                          }`}
                        />
                        {(() => {
                          const directId = conv.type === 'direct'
                            ? (conv.otherUserId || conv.id.replace('dm_', '').split('_').find(id => id !== currentUser.id))
                            : null;
                          const isOnline = conv.type === 'direct'
                            ? PresenceService.isUserOnline(directId)
                            : PresenceService.isAnyOtherMemberOnline(conv.id === 'fellowship' ? null : conv.memberIds, currentUser.id);
                          return (
                            <span
                              title={isOnline ? 'Active now' : 'Offline'}
                              className={`absolute bottom-0 right-0 w-3.5 h-3.5 rounded-full border-2 border-white dark:border-[#1A1617] ${
                                isOnline ? 'bg-[#31A24C]' : 'bg-slate-400 dark:bg-[#5E585B]'
                              }`}
                            />
                          );
                        })()}
                      </div>

                      {/* Conversation Title & Preview */}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between text-xs mb-0.5">
                          <div className={`flex items-center gap-1.5 text-[15px] truncate ${
                            hasUnread ? 'font-bold text-slate-950 dark:text-[#F5F2F3]' : 'font-semibold text-slate-800 dark:text-[#F5F2F3]'
                          }`}>
                            <span className="truncate">{conv.title}</span>
                            {prefs[conv.id]?.muted && <Bell size={13} aria-label="Muted" />}
                            {prefs[conv.id]?.pinned && (
                              <Pin className="w-3 h-3 text-slate-400 dark:text-[#A09B9D] shrink-0 rotate-45" />
                            )}
                          </div>
                          <span className={`text-[12px] shrink-0 ml-1 transition-colors ${
                            hasUnread ? 'font-semibold text-[#2563EB] dark:text-white' : 'text-slate-400 dark:text-[#8E898B] font-normal'
                          }`}>
                            {conv.timestamp}
                          </span>
                        </div>

                        <div className="flex items-center justify-between">
                          <p className={`text-xs truncate flex items-center gap-1 ${
                            hasUnread 
                              ? 'font-semibold text-slate-900 dark:text-white' 
                              : 'text-slate-500 dark:text-slate-400 font-normal'
                          }`}>
                            {conv.isDirectCheck && (
                              <CheckCheck className="w-3.5 h-3.5 text-[#3B82F6] shrink-0" />
                            )}
                            <span className="truncate">{drafts[conv.id] ? 'Draft · ' + drafts[conv.id] : conv.lastMessage}</span>
                          </p>

                          <button className="room-options" aria-label={'Options for ' + conv.title}
                            onClick={e => {e.stopPropagation();setLongPressedConv(conv);}}>
                            <MoreHorizontal size={18}/>
                          </button>
                          {/* Clean Unread Indicator Badge */}
                          {hasUnread ? (
                            <div className="flex items-center gap-1.5 shrink-0 ml-2">
                              <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-gradient-to-r from-[#2563EB] to-[#6366F1] text-white font-bold text-[10px] flex items-center justify-center shadow-xs">
                                {conv.unreadCount! > 99 ? '99+' : conv.unreadCount}
                              </span>
                            </div>
                          ) : null}
                        </div>
                      </div>
                    </div>
                  );
                })}

                {/* 2. If actively searching, show matching Church Members directly below */}
                {searchQuery.trim() && searchedMembers.length > 0 && (
                  <div className="mt-3 pt-3 border-t border-stone-200/70 dark:border-white/[0.06] space-y-1">
                    <div className="px-3 py-1 text-[11px] font-semibold text-slate-400 dark:text-[#8E898B] uppercase tracking-wider flex items-center justify-between">
                      <span>Church Members ({searchedMembers.length})</span>
                      <span className="text-[#31A24C] font-medium lowercase">
                        {onlineUserIds.size} active
                      </span>
                    </div>

                    {searchedMembers.map(member => {
                      const isOnline = PresenceService.isUserOnline(member.id);
                      const lastSeen = isOnline ? 'Active now' : PresenceService.getLastSeenText(member.id);
                      const note = getFaithNote(member);
                      const isMe = member.id === currentUser.id;

                      return (
                        <div
                          key={member.id}
                          className="p-2.5 rounded-2xl hover:bg-stone-50 dark:hover:bg-[#241F21] transition flex items-center justify-between gap-3 group"
                        >
                          <div 
                            onClick={() => handleViewProfile(member.id, member.name, member.avatar, member.roleTitle)}
                            className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          >
                            <div className="relative shrink-0">
                              <img
                                src={member.avatar || '/icons/church-logo.png'}
                                alt={member.name}
                                onError={(e) => {
                                  const img = e.currentTarget;
                                  if (!img.dataset.fallbackApplied) {
                                    img.dataset.fallbackApplied = '1';
                                    img.src = '/icons/church-logo.png';
                                  }
                                }}
                                className={`w-10 h-10 rounded-full object-cover border border-stone-200 dark:border-white/10 ${
                                  isOnline ? '' : 'opacity-75'
                                }`}
                              />
                              <span
                                title={isOnline ? 'Active now' : 'Offline'}
                                className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-[#1A1617] ${
                                  isOnline ? 'bg-[#31A24C]' : 'bg-slate-400 dark:bg-[#5E585B]'
                                }`}
                              />
                            </div>

                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 text-[14px] font-semibold text-slate-900 dark:text-[#F5F2F3] truncate">
                                <span className="truncate">{member.name}</span>
                                {isMe && <span className="text-[11px] text-slate-400 font-normal shrink-0">(You)</span>}
                              </div>
                              <div className="text-[12px] text-slate-500 dark:text-[#9D989A] truncate flex items-center gap-1.5">
                                <span className={isOnline ? 'text-[#31A24C] font-medium' : ''}>
                                  {lastSeen}
                                </span>
                                {member.username && (
                                  <>
                                    <span>•</span>
                                    <span className="truncate">@{member.username}</span>
                                  </>
                                )}
                              </div>
                              {note && (
                                <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-gold/10 text-gold-dark dark:text-gold text-[10px] font-medium max-w-full truncate border border-gold/20">
                                  <span>💭</span>
                                  <span className="truncate">{note}</span>
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button
                              onClick={() => handleViewProfile(member.id, member.name, member.avatar, member.roleTitle)}
                              className="px-2 py-1 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 font-bold text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1"
                              title="View Study Notes"
                            >
                              <BookOpen className="w-3 h-3 text-gold" />
                              <span>Notes</span>
                            </button>
                            {!isMe && (
                              <button
                                onClick={() => handleStartDirectMessage(member)}
                                className="px-2.5 py-1 rounded-xl bg-gold text-slate-950 font-bold text-[10px] hover:bg-gold-dark hover:text-white transition shadow-2xs flex items-center gap-1"
                              >
                                <MessageSquare className="w-3 h-3" />
                                <span>Chat</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}

                {/* 3. Empty State if nothing matches */}
                {filteredConversations.length === 0 && (!searchQuery.trim() || searchedMembers.length === 0) && (
                  <div className="p-8 text-center text-slate-400 space-y-3">
                    <div className="w-12 h-12 rounded-full bg-slate-100 dark:bg-slate-800 flex items-center justify-center mx-auto text-slate-400">
                      <MessageSquare className="w-6 h-6" />
                    </div>
                    <p className="text-sm font-bold text-slate-700 dark:text-slate-200">
                      {searchQuery.trim()
                        ? `No conversations or members found for "${searchQuery}"`
                        : filterTab === 'direct'
                        ? 'No direct messages yet.'
                        : filterTab === 'groups'
                        ? 'No group chats yet.'
                        : filterTab === 'unread' ? 'You’re all caught up.'
                        : filterTab === 'archived' ? 'No archived chats.'
                        : 'No conversations yet.'}
                    </p>
                    <p className="text-xs text-slate-500 max-w-[220px] mx-auto">
                      {searchQuery.trim()
                        ? 'Try searching by member name, @username, or pastoral role.'
                        : filterTab === 'direct'
                        ? 'Start a private 1-on-1 conversation with a registered church member!'
                        : filterTab === 'groups'
                        ? 'Create a fellowship group or join one with church believers!'
                        : filterTab === 'unread' || filterTab === 'archived' ? 'Choose All to return to your inbox.'
                        : 'Start a conversation with a church member.'}
                    </p>
                    <button 
                      onClick={() => {
                        if (searchQuery.trim()) {
                          setSearchQuery('');
                          setFilterTab('members');
                        } else {
                          setComposeTab(filterTab === 'groups' ? 'group' : 'direct');
                          setIsComposeModalOpen(true);
                        }
                      }}
                      className="px-4 py-2 rounded-xl bg-gold text-slate-950 font-bold text-xs shadow-gold hover:bg-gold-dark hover:text-white transition"
                    >
                      {searchQuery.trim() ? 'Browse All Church Members' : '+ Start a Conversation'}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>

        </div>

        {/* ============================================================ */}
        {/* RIGHT COLUMN: MESSENGER CHAT ROOM                            */}
        {/* ============================================================ */}
        <div 
          id="bjc-fellowship-conversation"
          data-no-swipe="true"
          style={mobileActiveView === 'chat' && typeof window !== 'undefined' && window.innerWidth < 768 ? chatViewportStyle : undefined}
          className={`${
            mobileActiveView === 'list' ? 'hidden md:flex' : 'flex'
          } md:col-span-7 lg:col-span-7 xl:col-span-8 flex-col h-full min-h-0 overflow-hidden bg-white dark:bg-[#1A1617] ${
            mobileActiveView === 'chat' ? 'fixed inset-0 z-50 md:relative md:inset-auto md:z-auto' : ''
          }`}
        >
          
          {!activeConversation ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center text-slate-400 my-auto">
              <div className="w-16 h-16 rounded-full bg-stone-100 dark:bg-[#2C2729] text-slate-600 dark:text-[#F5F2F3] flex items-center justify-center mb-4">
                <Users className="w-8 h-8" />
              </div>
              <h3 className="text-[17px] font-semibold text-slate-800 dark:text-[#F5F2F3] mb-1.5">Beholding Jesus Church Community</h3>
              <p className="text-[14px] text-slate-500 dark:text-[#9D989A] max-w-md mb-5">Connect, fellowship, and encourage one another in the faith.</p>
              <button 
                onClick={() => {
                  setComposeTab('direct');
                  setIsComposeModalOpen(true);
                }}
                className="px-5 py-2.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#141213] font-semibold text-[13px] hover:opacity-90 transition flex items-center gap-2 cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Start New Conversation</span>
              </button>
            </div>
          ) : (
            <>
          {/* Top Chat Header matching Messenger font, sizing & Active/Offline indicator */}
          <div id="bjc-fellowship-chat-header" className="shrink-0 px-3 py-2.5 sm:px-5 pt-[max(env(safe-area-inset-top),10px)] bg-white/95 dark:bg-[#1A1617]/95 backdrop-blur-xl border-b border-stone-200/75 dark:border-white/[0.06] flex items-center justify-between z-20">
            <div className="flex items-center gap-2.5 min-w-0">
              
              {/* Back button on mobile with optional unread count pill */}
              <button
                onClick={() => setMobileActiveView('list')}
                className="md:hidden py-1 px-1 -ml-1 rounded-full text-slate-900 dark:text-white hover:bg-stone-100 dark:hover:bg-white/10 transition shrink-0 flex items-center gap-0.5 cursor-pointer"
                title="Back to conversations"
                aria-label="Back to conversations"
              >
                <ChevronLeft className="w-6 h-6 stroke-[2.2]" />
                {totalUnreadCount > 0 && (
                  <span className="min-w-[20px] h-5 px-1.5 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#141213] text-[12px] font-bold flex items-center justify-center leading-none">
                    {totalUnreadCount > 99 ? '99+' : totalUnreadCount}
                  </span>
                )}
              </button>

              <div className="relative shrink-0">
                <img
                  src={activeConversation.avatar}
                  alt={activeConversation.title}
                  onClick={() => {
                    if (activeConversation.type === 'direct') {
                      const memberId = activeConversation.otherUserId || activeConversation.id.replace('dm_', '').split('_').find(id => id !== currentUser.id);
                      if (memberId) {
                        const u = registeredUsers.find(ru => ru.id === memberId);
                        if (u) setViewingProfileUser(u);
                      }
                    } else if (activeConversation.type === 'group') {
                      setIsGroupDetailsOpen(true);
                    }
                  }}
                  className="w-9 h-9 sm:w-10 sm:h-10 rounded-full object-cover border border-stone-200 dark:border-white/15 cursor-pointer hover:opacity-90 transition"
                />
                {(() => {
                  const directId = activeConversation.type === 'direct'
                    ? (activeConversation.otherUserId || activeConversation.id.replace('dm_', '').split('_').find(id => id !== currentUser.id))
                    : null;
                  const isOnline = activeConversation.type === 'direct'
                    ? PresenceService.isUserOnline(directId)
                    : PresenceService.isAnyOtherMemberOnline(
                        activeConversation.id === 'fellowship' ? null : activeConversation.memberIds,
                        currentUser.id
                      );
                  return (
                    <span
                      title={isOnline ? 'Active now' : 'Offline'}
                      className={`absolute bottom-0 right-0 w-3 h-3 rounded-full border-2 border-white dark:border-[#1A1617] ${
                        isOnline ? 'bg-[#31A24C]' : 'bg-slate-400 dark:bg-[#5E585B]'
                      }`}
                    />
                  );
                })()}
              </div>

              <div className="min-w-0">
                <h2 
                  onClick={() => {
                    if (activeConversation.type === 'direct') {
                      const memberId = activeConversation.otherUserId || activeConversation.id.replace('dm_', '').split('_').find(id => id !== currentUser.id);
                      if (memberId) {
                        const u = registeredUsers.find(ru => ru.id === memberId);
                        if (u) setViewingProfileUser(u);
                      }
                    } else if (activeConversation.type === 'group') {
                      setIsGroupDetailsOpen(true);
                    }
                  }}
                  className="font-semibold text-[15.5px] sm:text-[16px] leading-tight tracking-[-0.01em] text-slate-900 dark:text-[#F5F2F3] truncate cursor-pointer hover:opacity-80 transition"
                >
                  {activeConversation.title}
                </h2>
                {(() => {
                  const directId = activeConversation.type === 'direct'
                    ? (activeConversation.otherUserId || activeConversation.id.replace('dm_', '').split('_').find(id => id !== currentUser.id))
                    : null;
                  const directUser = directId ? registeredUsers.find((u) => u.id === directId) : null;
                  const roomMemberIds = activeConversation.id === 'fellowship' ? null : activeConversation.memberIds;
                  const onlineFirstNames = activeConversation.type === 'group'
                    ? PresenceService.getOnlineOtherFirstNames(roomMemberIds, registeredUsers)
                    : [];
                  const isOnline = activeConversation.type === 'direct'
                    ? PresenceService.isUserOnline(directId)
                    : onlineFirstNames.length > 0;

                  let statusText = 'Offline';
                  if (activeConversation.type === 'direct') {
                    if (isOnline) {
                      const fn = directUser?.name?.trim().split(/\s+/)[0];
                      statusText = fn ? `${fn} is active now` : 'Active now';
                    } else {
                      statusText = PresenceService.getLastSeenText(directId);
                    }
                  } else {
                    if (onlineFirstNames.length === 1) {
                      statusText = `${onlineFirstNames[0]} is active now`;
                    } else if (onlineFirstNames.length === 2) {
                      statusText = `${onlineFirstNames[0]} & ${onlineFirstNames[1]} are active now`;
                    } else if (onlineFirstNames.length > 2) {
                      statusText = `${onlineFirstNames[0]}, ${onlineFirstNames[1]} +${onlineFirstNames.length - 2} active now`;
                    } else {
                      statusText = 'No members active now';
                    }
                  }

                  return (
                    <p className={`text-[12px] leading-tight mt-0.5 truncate ${
                      isOnline ? 'text-slate-600 dark:text-[#A8A3A5]' : 'text-slate-400 dark:text-[#7E797B]'
                    }`}>
                      {statusText}
                    </p>
                  );
                })()}
              </div>
            </div>

            {/* Right Action Icons (Clean solid icons matching reference UI) */}
            <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
              {activeConversation.type === 'group' && (
                <button
                  onClick={() => setIsGroupDetailsOpen(true)}
                  className="p-2 rounded-full text-slate-700 dark:text-white hover:bg-stone-100 dark:hover:bg-white/10 transition cursor-pointer"
                  title="Group Details & Participants"
                >
                  <Users className="w-[18px] h-[18px]" />
                </button>
              )}

              <button type="button" aria-label="Find messages" className="p-2 rounded-full" onClick={()=>setFinding(true)}>
                <Search size={18}/>
              </button>
              <button type="button" title="Conversation settings" aria-label="Conversation settings"
                onClick={() => setLongPressedConv(activeConversation)} className="p-2 rounded-full">
                <MoreHorizontal size={21} />
              </button>
            </div>
          </div>

          {personalPin&&<div className="flex items-center px-3 py-2 text-xs gap-2 bg-amber-400/10">
            <Pin size={15}/><button className="text-left flex-1 truncate" onClick={()=>scrollToMessage(personalPin.id)}>
              Pinned for you · {cleanPreviewText(personalPin.content)}
            </button>
            <button className="p-1" aria-label="Unpin message" onClick={()=>pinMessage('')}><X size={15}/></button>
          </div>}
          {/* Toast Alert Confirmation */}
          {showNotifToast && (
            <div className="px-4 py-2 bg-emerald-600 text-white text-xs font-semibold flex items-center justify-between shadow-md transition-all">
              <div className="flex items-center gap-2">
                <BellRing className="w-4 h-4" />
                <span>🔔 Lock Screen Notifications Enabled! You will receive church alerts even when your phone is locked.</span>
              </div>
              <button onClick={() => setShowNotifToast(false)} className="text-white hover:opacity-75">
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {/* ============================================================ */}
          {pinnedPost && activeRoomId === 'fellowship' && (
            <button className="chat-pin" onClick={() => onNavigate?.('feed')}>
              <Pin size={15}/><span className="truncate">{pinnedPost}</span>
            </button>
          )}
          {/* Conversation history */}
          {/* ============================================================ */}
          <div ref={reading.scroller} onScroll={reading.onScroll} id="bjc-fellowship-chat-messages" className="flex-1 min-h-0 overflow-y-auto overscroll-y-contain px-3 sm:px-5 py-4 bg-white dark:bg-[#1A1617]" style={{ WebkitOverflowScrolling: 'touch' }}>
            
            <div className="chat-history">
            {/* Centered Room Context Header */}
            <div className="flex justify-center mb-3">
              <span className="text-xs font-medium text-slate-500 dark:text-slate-300">
                Swipe right to reply · Hold for reactions
              </span>
            </div>

            {/* Empty Room State */}
            {currentMessages.length === 0 && (
              <div className="py-12 text-center text-slate-400 space-y-2">
                <div className="w-12 h-12 rounded-full bg-stone-100 dark:bg-[#2C2729] flex items-center justify-center mx-auto text-slate-400">
                  <MessageSquare className="w-5 h-5" />
                </div>
                <p className="text-[13.5px] font-normal">No messages yet. Say hello to start connecting!</p>
              </div>
            )}

            {/* Render Current Room Messages with Consecutive Grouping */}
            {currentMessages.map((msg, index) => {
              const parsed = parseMessageContent(msg.content);
              const isReactionPickerOpen = activeReactionMsgId === msg.id;
              const isSingleEmoji = !parsed.voice && parsed.caption && !parsed.photoUrl && !parsed.videoUrl && !parsed.reply && /^[\p{Emoji}\u200d\uFE0F\s]{1,4}$/u.test(parsed.caption.trim());
              const urlMatch = parsed.caption ? parsed.caption.match(/https?:\/\/[^\s]+/) : null;
              const prevMsg = index > 0 ? currentMessages[index - 1] : null;
              const nextMsg = index < currentMessages.length - 1 ? currentMessages[index + 1] : null;
              const date = msg.createdAt ? new Date(msg.createdAt) : null;
              const showTimestampDivider = !prevMsg || (date && date.toDateString() !== new Date(prevMsg.createdAt || '').toDateString());
              const grouped = (other: ChatMessageItem | null) => !!other && other.senderId === msg.senderId &&
                (date && other.createdAt ? Math.abs(Date.parse(other.createdAt) - date.getTime()) < 300000 &&
                  date.toDateString() === new Date(other.createdAt).toDateString() : other.timestamp === msg.timestamp);
              const isSamePrevSender = grouped(prevMsg) && msg.id !== reading.unreadStart;
              const isSameNextSender = grouped(nextMsg) && nextMsg?.id !== reading.unreadStart;
              const hasReactions = Boolean(msg.reactions && msg.reactions.length > 0);

              return (
                <React.Fragment key={msg.id}>
                  {showTimestampDivider && date && (
                    <div className="chat-date">{date.toDateString() === new Date().toDateString() ? 'Today' :
                      date.toLocaleDateString(undefined, { weekday:'short', month:'short', day:'numeric', year:'numeric' })}</div>
                  )}
                  {reading.unreadStart === msg.id && <div className="chat-unread">New messages</div>}

                  {msg.isMe ? (
                    // OUTGOING MESSAGE (Messenger White Pill on Dark / High-Contrast Pill on Light + Stacked Reply)
                    <div
                      id={`msg-${msg.id}`}
                      onContextMenu={event => {
                        if ((event.target as Element).closest('a,button,video,audio')) return;
                        event.preventDefault();
                        stopGesture();
                        setActionMessage(msg);
                      }}
                      onTouchStart={event => {
                        stopGesture();
                        if ((event.target as Element).closest('a,button,audio,video')) return;
                        const {clientX:x,clientY:y} = event.touches[0];
                        gesture.current = {x,y,timer:window.setTimeout(() => {stopGesture();setActionMessage(msg);},500)};
                      }}
                      onTouchMove={event => {
                        if (!gesture.current) return;
                        const dx = event.touches[0].clientX - gesture.current.x;
                        const dy = Math.abs(event.touches[0].clientY - gesture.current.y);
                        if (dy > 15 || dx < -12) return stopGesture();
                        if (dx > 10) window.clearTimeout(gesture.current.timer);
                        if (dx > 52) {stopGesture();handleInitiateReply(msg);}
                      }}
                      onTouchEnd={stopGesture}
                      onTouchCancel={stopGesture}
                      className={`flex justify-end items-end gap-1.5 group relative chat-line ${
                        isSamePrevSender ? 'mt-[3px]' : 'mt-3'
                      } ${hasReactions ? 'mb-3.5' : ''}`}
                    >
                      
                      {/* Forward Share Button for Links/Media */}
                      {(urlMatch || parsed.photoUrl || parsed.videoUrl) && (
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(urlMatch ? urlMatch[0] : (parsed.photoUrl || parsed.videoUrl || ''));
                            alert('Link copied to clipboard!');
                          }}
                          className="p-1.5 rounded-full bg-stone-100 dark:bg-[#2C2729] text-slate-500 dark:text-[#D5D0D2] hover:bg-stone-200 dark:hover:bg-[#3A3437] transition self-center opacity-0 group-hover:opacity-100 cursor-pointer"
                          title="Share / Forward Link"
                        >
                          <Forward className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* Action Toolbar on Hover (Reaction, Reply, Delete) */}
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 self-center bg-white/95 dark:bg-[#2C2729] border border-stone-200 dark:border-white/10 rounded-full px-1.5 py-0.5 shadow-sm">
                        <button
                          onClick={() => setActiveReactionMsgId(isReactionPickerOpen ? null : msg.id)}
                          className="p-1 rounded-full text-slate-500 dark:text-[#C5C0C2] hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                          title="Add Reaction"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleInitiateReply(msg)}
                          className="p-1 rounded-full text-slate-500 dark:text-[#C5C0C2] hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                          title="Reply to message"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteMessage(msg)}
                          className="p-1 rounded-full text-slate-400 hover:text-rose-500 transition cursor-pointer"
                          title="Delete Message"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Floating Reaction Bar popover */}
                      {isReactionPickerOpen && (
                        <div className="absolute right-4 bottom-full mb-1.5 p-1.5 bg-white dark:bg-[#2C2729] rounded-full shadow-xl border border-stone-200 dark:border-white/15 flex items-center gap-1 z-30 animate-in fade-in zoom-in-95">
                          {COMMUNITY_EMOJIS.map(em => (
                            <button
                              key={em.emoji}
                              onClick={() => handleToggleReaction(msg.id, em.emoji)}
                              className="p-1.5 text-base hover:scale-125 transition rounded-full hover:bg-stone-100 dark:hover:bg-white/10 cursor-pointer"
                              title={em.label}
                            >
                              {em.emoji}
                            </button>
                          ))}
                        </div>
                      )}

                      <div className="flex flex-col items-end max-w-[76%] sm:max-w-[65%]">
                        {/* Messenger Layered Reply Preview stacked above outgoing bubble */}
                        {parsed.reply && (
                          <div className="flex flex-col items-end max-w-full">
                            <span className="text-[11px] text-slate-400 dark:text-[#9D989A] flex items-center gap-1 mb-0.5 pr-1">
                              <CornerUpLeft className="w-2.5 h-2.5" />
                              <span>You replied to {parsed.reply.senderName}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => scrollToMessage(parsed.reply!.id)}
                              className="max-w-full text-left px-3.5 pt-2 pb-3.5 -mb-2.5 rounded-[18px] bg-stone-200/80 dark:bg-[#2B2628] text-slate-600 dark:text-white/65 text-[13.5px] leading-snug truncate hover:opacity-90 transition cursor-pointer"
                              title="View replied message"
                            >
                              {parsed.reply.text}
                            </button>
                          </div>
                        )}

                        {isSingleEmoji ? (
                          <div className="relative text-4xl sm:text-5xl my-0.5 select-none hover:scale-110 transition duration-150">
                            {parsed.caption}
                            {hasReactions && (
                              <div className="absolute -bottom-2 right-0 flex items-center gap-0.5 bg-white dark:bg-[#2A2527] border-2 border-white dark:border-[#1A1617] rounded-full px-1.5 py-0.5 text-[11px] leading-none shadow-sm">
                                {msg.reactions!.map((react, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => handleToggleReaction(msg.id, react.emoji)}
                                    className="inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <span>{react.emoji}</span>
                                    {react.count > 1 && <span className="text-[10px] font-semibold text-slate-700 dark:text-[#F5F2F3]">{react.count}</span>}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="relative max-w-full">
                            <div
                              className={`relative z-10 ${
                                !parsed.caption && !parsed.sharedPost && (parsed.photoUrl || parsed.videoUrl)
                                  ? 'rounded-[18px] overflow-hidden'
                                  : `chat-out px-3.5 py-2 text-[15px] leading-[1.5] font-normal shadow-xs ${
                                      isSamePrevSender && isSameNextSender
                                        ? 'rounded-[20px] rounded-r-[6px]'
                                        : isSamePrevSender
                                        ? 'rounded-[20px] rounded-tr-[6px]'
                                        : isSameNextSender
                                        ? 'rounded-[20px] rounded-br-[6px]'
                                        : 'rounded-[20px]'
                                    }`
                              }`}
                            >
                              {parsed.voice && <audio controls preload="none" className="voice-player" src={parsed.voice} />}
                              {/* Attached Photo */}
                              {parsed.photoUrl && (
                                <div 
                                  onClick={() => {
                                    setLightboxImage(parsed.photoUrl);
                                    setLightboxZoom(1);
                                  }}
                                  className={`rounded-[16px] overflow-hidden cursor-pointer group/photo relative max-w-[260px] sm:max-w-[300px] ${
                                    parsed.caption ? 'mb-1.5' : ''
                                  }`}
                                  title="Click for full-screen photo view"
                                >
                                  <img
                                    src={parsed.photoUrl}
                                    alt="Attached photo"
                                    className="w-full max-h-72 object-cover group-hover/photo:scale-102 transition duration-200 block"
                                  />
                                </div>
                              )}

                              {/* Shared Community Post Preview Card */}
                              {parsed.sharedPost && renderSharedPostCard(parsed.sharedPost, true)}

                              {/* Attached Video Player */}
                              {parsed.videoUrl && (
                                <div className={`rounded-[16px] overflow-hidden max-w-[260px] sm:max-w-[300px] bg-black ${parsed.caption ? 'mb-1.5' : ''}`}>
                                  <video
                                    src={parsed.videoUrl}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full max-h-80"
                                  />
                                </div>
                              )}

                              {/* Text Caption or Content */}
                              {parsed.caption && (
                                <div className="break-words whitespace-pre-wrap">
                                  {parsed.caption}
                                </div>
                              )}

                              {/* URL Preview */}
                              {urlMatch && (
                                <a 
                                  href={urlMatch[0]} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  className="mt-1.5 p-2 block rounded-xl bg-white/10 dark:bg-black/5 hover:opacity-80 transition text-[12px] underline truncate"
                                >
                                  {urlMatch[0].replace(/^https?:\/\//, '')}
                                </a>
                              )}
                            </div>

                            {/* Corner Overlapping Reaction Pill (matching ❤️ / 😆2 in screenshot) */}
                            {hasReactions && (
                              <div className="absolute -bottom-2.5 right-2 z-20 flex items-center gap-1 bg-white dark:bg-[#2A2527] border-2 border-white dark:border-[#1A1617] rounded-full px-1.5 py-0.5 text-[11.5px] leading-none shadow-sm">
                                {msg.reactions!.map((react, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => handleToggleReaction(msg.id, react.emoji)}
                                    className="inline-flex items-center gap-0.5 cursor-pointer hover:scale-110 transition"
                                    title={react.reacted ? 'Remove reaction' : 'React'}
                                  >
                                    <span>{react.emoji}</span>
                                    {react.count > 1 && (
                                      <span className="text-[10.5px] font-semibold text-slate-700 dark:text-[#F5F2F3]">{react.count}</span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  ) : (
                    // INCOMING MESSAGE (Messenger Font, Taupe-Charcoal Pill #302A2D, Bottom-Left Avatar & Single Sender Label)
                    <div
                      id={`msg-${msg.id}`}
                      onContextMenu={event => {
                        if ((event.target as Element).closest('a,button,video,audio')) return;
                        event.preventDefault();
                        stopGesture();
                        setActionMessage(msg);
                      }}
                      onTouchStart={event => {
                        stopGesture();
                        if ((event.target as Element).closest('a,button,audio,video')) return;
                        const {clientX:x,clientY:y} = event.touches[0];
                        gesture.current = {x,y,timer:window.setTimeout(() => {stopGesture();setActionMessage(msg);},500)};
                      }}
                      onTouchMove={event => {
                        if (!gesture.current) return;
                        const dx = event.touches[0].clientX - gesture.current.x;
                        const dy = Math.abs(event.touches[0].clientY - gesture.current.y);
                        if (dy > 15 || dx < -12) return stopGesture();
                        if (dx > 10) window.clearTimeout(gesture.current.timer);
                        if (dx > 52) {stopGesture();handleInitiateReply(msg);}
                      }}
                      onTouchEnd={stopGesture}
                      onTouchCancel={stopGesture}
                      className={`flex items-end gap-2 group relative chat-line ${
                        isSamePrevSender ? 'mt-[3px]' : 'mt-3'
                      } ${hasReactions ? 'mb-3.5' : ''}`}
                    >
                      
                      {/* Bottom-Aligned Sender Avatar (only visible on last bubble of consecutive run) */}
                      <div className="w-7 h-7 shrink-0">
                        {!isSameNextSender && (
                          <img
                            src={msg.senderAvatar}
                            alt={msg.senderName}
                            onError={(e) => {
                              const img = e.currentTarget;
                              if (!img.dataset.fallbackApplied) {
                                img.dataset.fallbackApplied = '1';
                                img.src = '/icons/church-logo.png';
                              }
                            }}
                            onClick={() => handleViewProfile(msg.senderId, msg.senderName, msg.senderAvatar, msg.senderRole)}
                            className="w-7 h-7 rounded-full object-cover border border-stone-200 dark:border-white/10 cursor-pointer hover:opacity-85 transition"
                            title="View Profile"
                          />
                        )}
                      </div>

                      <div className="flex flex-col items-start max-w-[76%] sm:max-w-[65%]">
                        {/* Small Sender Name above first bubble of consecutive incoming run */}
                        {!isSamePrevSender && (
                          <span 
                            onClick={() => handleViewProfile(msg.senderId, msg.senderName, msg.senderAvatar, msg.senderRole)}
                            className="text-[11.5px] font-normal text-slate-500 dark:text-[#9D989A] pl-2.5 mb-0.5 cursor-pointer hover:underline"
                          >
                            {msg.senderName}
                          </span>
                        )}

                        {/* Layered Reply Preview if replying */}
                        {parsed.reply && (
                          <div className="flex flex-col items-start max-w-full">
                            <span className="text-[11px] text-slate-400 dark:text-[#9D989A] flex items-center gap-1 mb-0.5 pl-2">
                              <CornerUpLeft className="w-2.5 h-2.5" />
                              <span>Replied to {parsed.reply.senderName}</span>
                            </span>
                            <button
                              type="button"
                              onClick={() => scrollToMessage(parsed.reply!.id)}
                              className="max-w-full text-left px-3.5 pt-2 pb-3.5 -mb-2.5 rounded-[18px] bg-stone-200/75 dark:bg-[#262123] text-slate-600 dark:text-white/65 text-[13.5px] leading-snug truncate hover:opacity-90 transition cursor-pointer"
                              title="View replied message"
                            >
                              {parsed.reply.text}
                            </button>
                          </div>
                        )}

                        {isSingleEmoji ? (
                          <div className="relative text-4xl sm:text-5xl my-0.5 select-none hover:scale-110 transition duration-150">
                            {parsed.caption}
                            {hasReactions && (
                              <div className="absolute -bottom-2 right-0 flex items-center gap-0.5 bg-white dark:bg-[#2A2527] border-2 border-white dark:border-[#1A1617] rounded-full px-1.5 py-0.5 text-[11px] leading-none shadow-sm">
                                {msg.reactions!.map((react, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => handleToggleReaction(msg.id, react.emoji)}
                                    className="inline-flex items-center gap-0.5 cursor-pointer"
                                  >
                                    <span>{react.emoji}</span>
                                    {react.count > 1 && <span className="text-[10px] font-semibold text-slate-700 dark:text-[#F5F2F3]">{react.count}</span>}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        ) : (
                          <div className="relative max-w-full">
                            <div
                              className={`relative z-10 ${
                                !parsed.caption && !parsed.sharedPost && (parsed.photoUrl || parsed.videoUrl)
                                  ? 'rounded-[18px] overflow-hidden'
                                  : `chat-in px-3.5 py-2 text-[15px] leading-[1.5] font-normal ${
                                      isSamePrevSender && isSameNextSender
                                        ? 'rounded-[20px] rounded-l-[6px]'
                                        : isSamePrevSender
                                        ? 'rounded-[20px] rounded-tl-[6px]'
                                        : isSameNextSender
                                        ? 'rounded-[20px] rounded-bl-[6px]'
                                        : 'rounded-[20px]'
                                    }`
                              }`}
                            >
                              {parsed.voice && <audio controls preload="none" className="voice-player" src={parsed.voice} />}
                              {/* Attached Photo */}
                              {parsed.photoUrl && (
                                <div 
                                  onClick={() => {
                                    setLightboxImage(parsed.photoUrl);
                                    setLightboxZoom(1);
                                  }}
                                  className={`rounded-[16px] overflow-hidden cursor-pointer group/photo relative max-w-[260px] sm:max-w-[300px] ${
                                    parsed.caption ? 'mb-1.5' : ''
                                  }`}
                                  title="Click for full-screen photo view"
                                >
                                  <img
                                    src={parsed.photoUrl}
                                    alt="Attached photo"
                                    className="w-full max-h-72 object-cover group-hover/photo:scale-102 transition duration-200 block"
                                  />
                                </div>
                              )}

                              {/* Attached Video Player */}
                              {parsed.videoUrl && (
                                <div className={`rounded-[16px] overflow-hidden max-w-[260px] sm:max-w-[300px] bg-black ${parsed.caption ? 'mb-1.5' : ''}`}>
                                  <video
                                    src={parsed.videoUrl}
                                    controls
                                    playsInline
                                    preload="metadata"
                                    className="w-full max-h-80"
                                  />
                                </div>
                              )}

                              {/* Shared Community Post Preview Card */}
                              {parsed.sharedPost && renderSharedPostCard(parsed.sharedPost, false)}

                              {/* Text Content */}
                              {parsed.caption && (
                                <div className="break-words whitespace-pre-wrap">
                                  {parsed.caption}
                                </div>
                              )}

                              {/* URL Preview */}
                              {urlMatch && (
                                <a 
                                  href={urlMatch[0]} 
                                  target="_blank" 
                                  rel="noopener noreferrer" 
                                  className="mt-1.5 p-2 block rounded-xl bg-black/5 dark:bg-white/10 hover:opacity-80 transition text-[12px] underline truncate"
                                >
                                  {urlMatch[0].replace(/^https?:\/\//, '')}
                                </a>
                              )}
                            </div>

                            {/* Corner Overlapping Reaction Pill */}
                            {hasReactions && (
                              <div className="absolute -bottom-2.5 right-2 z-20 flex items-center gap-1 bg-white dark:bg-[#2A2527] border-2 border-white dark:border-[#1A1617] rounded-full px-1.5 py-0.5 text-[11.5px] leading-none shadow-sm">
                                {msg.reactions!.map((react, idx) => (
                                  <button
                                    key={idx}
                                    onClick={() => handleToggleReaction(msg.id, react.emoji)}
                                    className="inline-flex items-center gap-0.5 cursor-pointer hover:scale-110 transition"
                                    title={react.reacted ? 'Remove reaction' : 'React'}
                                  >
                                    <span>{react.emoji}</span>
                                    {react.count > 1 && (
                                      <span className="text-[10.5px] font-semibold text-slate-700 dark:text-[#F5F2F3]">{react.count}</span>
                                    )}
                                  </button>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </div>

                      {/* Messenger Forward Share Button beside Media */}
                      {(urlMatch || parsed.photoUrl || parsed.videoUrl) && (
                        <button
                          onClick={() => {
                            navigator.clipboard.writeText(urlMatch ? urlMatch[0] : (parsed.photoUrl || parsed.videoUrl || ''));
                            alert('Link copied to clipboard!');
                          }}
                          className="p-1.5 rounded-full bg-stone-100 dark:bg-[#2C2729] text-slate-500 dark:text-[#D5D0D2] hover:bg-stone-200 dark:hover:bg-[#3A3437] transition self-center cursor-pointer"
                          title="Forward / Copy Link"
                        >
                          <Forward className="w-3.5 h-3.5" />
                        </button>
                      )}

                      {/* Incoming Action Toolbar on Hover */}
                      <div className="opacity-0 group-hover:opacity-100 transition-opacity flex items-center gap-0.5 self-center bg-white/95 dark:bg-[#2C2729] border border-stone-200 dark:border-white/10 rounded-full px-1.5 py-0.5 shadow-sm">
                        <button
                          onClick={() => setActiveReactionMsgId(isReactionPickerOpen ? null : msg.id)}
                          className="p-1 rounded-full text-slate-500 dark:text-[#C5C0C2] hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                          title="Add Reaction"
                        >
                          <Smile className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleInitiateReply(msg)}
                          className="p-1 rounded-full text-slate-500 dark:text-[#C5C0C2] hover:text-slate-900 dark:hover:text-white transition cursor-pointer"
                          title="Reply to message"
                        >
                          <CornerUpLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={() => handleDeleteMessage(msg)}
                          className="p-1 rounded-full text-slate-400 hover:text-rose-500 transition cursor-pointer"
                          title="Delete Message"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>

                      {/* Floating Reaction Bar popover */}
                      {isReactionPickerOpen && (
                        <div className="absolute left-12 bottom-full mb-1.5 p-1.5 bg-white dark:bg-[#2C2729] rounded-full shadow-xl border border-stone-200 dark:border-white/15 flex items-center gap-1 z-30 animate-in fade-in zoom-in-95">
                          {COMMUNITY_EMOJIS.map(em => (
                            <button
                              key={em.emoji}
                              onClick={() => handleToggleReaction(msg.id, em.emoji)}
                              className="p-1.5 text-base hover:scale-125 transition rounded-full hover:bg-stone-100 dark:hover:bg-white/10 cursor-pointer"
                              title={em.label}
                            >
                              {em.emoji}
                            </button>
                          ))}
                        </div>
                      )}

                    </div>
                  )}
                  {parsed.caption.startsWith('📊 ') && (
                    <div className="chat-votes" data-me={msg.isMe}>
                      {pollOptions(parsed.caption).map(number => {
                        const reaction = msg.reactions?.find(r=>r.emoji===number);
                        return <button key={number} disabled={msg.status === 'failed' || msg.status === 'sending'}
                          aria-pressed={!!reaction?.reacted} onClick={()=>handleToggleReaction(msg.id,number)}>
                          {number} {reaction?.count || 0}
                        </button>;
                      })}
                    </div>
                  )}
                  {(!isSameNextSender || msg.status === 'failed' || msg.status === 'sending') && (
                    <div className={msg.isMe ? 'message-time outgoing' : 'message-time'}>
                      <time dateTime={msg.createdAt}>{msg.timestamp}</time>
                      {msg.isMe && (msg.status === 'failed' ?
                        <button type="button" onClick={() => deliver(msg)}>Not sent · Retry</button> :
                        <span>{msg.status === 'sending' ? 'Sending…' : signals.seen === msg.id ? 'Seen' : 'Sent'}</span>)}
                    </div>
                  )}
                </React.Fragment>
              );
            })}

            </div>
          </div>

          {/* ============================================================ */}
          {/* BOTTOM CHAT INPUT BAR (Matching Reference Messenger Pill)    */}
          {/* ============================================================ */}
          <div id="bjc-fellowship-chat-input" className="shrink-0 px-3 py-2.5 sm:px-4 pb-[max(env(safe-area-inset-bottom),10px)] bg-white dark:bg-[#1A1617] border-t border-stone-200/70 dark:border-white/[0.06] relative z-20">
            {signals.typing && <p role="status" className="text-xs mb-2">{activeConversation.type === 'direct' ? activeConversation.title : 'Someone'} is typing…</p>}
            {reading.away && (
              <button type="button" className="chat-jump" onClick={reading.jump}>
                <ChevronDown size={16}/>{reading.newCount ? reading.newCount + (reading.newCount === 1 ? ' new message' : ' new messages') : 'Latest messages'}
              </button>
            )}
            {msgRestriction ? (
              <div className="p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center gap-3 text-xs">
                <div className="w-8 h-8 rounded-xl bg-rose-100 dark:bg-rose-900/70 text-rose-600 dark:text-rose-300 flex items-center justify-center shrink-0">
                  <ShieldOff className="w-4 h-4" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="font-bold text-rose-900 dark:text-rose-200 flex flex-wrap items-center gap-2">
                    <span>Messaging Restricted</span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-100 dark:bg-rose-900 text-[10px] font-bold text-rose-700 dark:text-rose-200">
                      <Clock className="w-3 h-3" />
                      {MemberModerationService.formatRemainingTime(msgRestriction.restrictedUntil)} left
                    </span>
                  </div>
                  <p className="text-[11px] text-rose-700 dark:text-rose-300 mt-0.5">
                    {MemberModerationService.formatRestrictionMessage(msgRestriction, 'message')}
                  </p>
                </div>
              </div>
            ) : (
            <>
            
            {/* Active Quoted Reply Preview Bar */}
            {replyingTo && (
              <div className="mb-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border-l-4 border-gold border border-slate-200 dark:border-slate-700 flex items-center justify-between animate-in fade-in slide-in-from-bottom-2">
                <div className="flex items-center gap-2 overflow-hidden text-xs">
                  <CornerUpLeft className="w-4 h-4 text-gold shrink-0" />
                  <div className="truncate">
                    <span className="font-bold text-slate-800 dark:text-white">Replying to {replyingTo.senderName}: </span>
                    <span className="text-slate-500 dark:text-slate-400 truncate">{replyingTo.text}</span>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setReplyingTo(null)}
                  className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600"
                  title="Cancel reply"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Attached Photo Preview Bar */}
            {attachedImage && (
              <div className="mb-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <img
                    src={attachedImage}
                    alt="Preview"
                    className="w-12 h-12 object-cover rounded-lg border border-slate-300 dark:border-slate-600 shrink-0"
                  />
                  <div className="text-xs truncate">
                    <div className="font-bold text-slate-800 dark:text-white truncate">Photo ready to send</div>
                    <div className="text-[11px] text-slate-500">Tap Send to share photo with fellowship</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setAttachedImage(null)}
                  className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600"
                  title="Remove photo"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Attached Video Preview Bar */}
            {attachedVideo && (
              <div className="mb-2 p-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 flex items-center justify-between">
                <div className="flex items-center gap-2.5 overflow-hidden">
                  <div className="w-12 h-12 rounded-lg bg-black flex items-center justify-center text-white shrink-0">
                    <Film className="w-6 h-6 text-gold" />
                  </div>
                  <div className="text-xs truncate">
                    <div className="font-bold text-slate-800 dark:text-white truncate">
                      {attachedVideoName || 'Video ready to send'}
                    </div>
                    <div className="text-[11px] text-slate-400">Tap Send to share video with fellowship</div>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setAttachedVideo(null);
                    setAttachedVideoName(null);
                  }}
                  className="p-1 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-slate-600"
                  title="Remove video"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            )}

            {/* Quick Emoji Picker popover */}
            {isEmojiPickerOpen && (
              <div className="absolute bottom-full right-16 mb-2 p-2 bg-white dark:bg-slate-800 rounded-2xl shadow-elevated border border-slate-200 dark:border-slate-700 flex items-center gap-1.5 z-30 animate-in fade-in zoom-in-95">
                {COMMUNITY_EMOJIS.map(em => (
                  <button
                    key={em.emoji}
                    onClick={() => {
                      setInputText(prev => prev + ' ' + em.emoji);
                      setIsEmojiPickerOpen(false);
                      textareaRef.current?.focus();
                    }}
                    className="p-1.5 text-lg hover:scale-125 transition"
                    title={em.label}
                  >
                    {em.emoji}
                  </button>
                ))}
              </div>
            )}

            {/* Hidden File Inputs for Photos & Videos */}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              className="hidden"
              onChange={handlePhotoSelect}
            />

            <input
              ref={videoInputRef}
              type="file"
              accept="video/*,video/mp4,video/quicktime,video/mov,video/webm"
              className="hidden"
              onChange={handleVideoSelect}
            />

            {/* Messenger Capsule Form (Single Unified Pill + Right Action Button) */}
            <form onSubmit={handleSendMessage} className="flex items-center gap-2 relative">
              
              {/* Unified Input Capsule Pill matching attached Messenger UI */}
              <div className="flex-1 min-w-0 flex items-center bg-[#F1F1F3] dark:bg-[#2C2729] rounded-full px-1.5 py-1 gap-1 relative">
                {/* Inside Left: '+' Media / Camera / Video / Voice Menu */}
                <div className="relative shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsAttachMenuOpen(!isAttachMenuOpen)}
                    className={`w-8 h-8 rounded-full flex items-center justify-center transition cursor-pointer ${
                      isAttachMenuOpen 
                        ? 'bg-slate-900 dark:bg-white text-white dark:text-[#141213] rotate-45' 
                        : 'text-slate-700 dark:text-[#F5F2F3] hover:bg-black/5 dark:hover:bg-white/10'
                    }`}
                    title="Attach photo, video, or voice note"
                  >
                    <Plus className="w-5 h-5 stroke-[2.2] transition-transform duration-200" />
                  </button>

                  {isAttachMenuOpen && (
                    <div className="absolute bottom-full left-0 mb-2 p-1.5 bg-white dark:bg-[#2C2729] rounded-2xl shadow-xl border border-stone-200 dark:border-white/15 flex flex-col gap-1 z-30 min-w-[195px] max-h-[50dvh] overflow-y-auto overscroll-contain animate-in fade-in zoom-in-95">
                      <button
                        type="button"
                        onClick={() => {
                          fileInputRef.current?.click();
                          setIsAttachMenuOpen(false);
                        }}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 dark:text-[#F5F2F3] hover:bg-stone-100 dark:hover:bg-white/10 transition text-left cursor-pointer"
                      >
                        <Camera className="w-4 h-4 text-[#DDA74F]" />
                        <span>Take / Send Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          videoInputRef.current?.click();
                          setIsAttachMenuOpen(false);
                        }}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 dark:text-[#F5F2F3] hover:bg-stone-100 dark:hover:bg-white/10 transition text-left cursor-pointer"
                      >
                        <Film className="w-4 h-4 text-sky-400" />
                        <span>Send Video Clip</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setVoiceRoom(activeRoomId);
                          setIsAttachMenuOpen(false);
                          textareaRef.current?.focus();
                        }}
                        className="flex items-center gap-2.5 px-3 py-2 rounded-xl text-[13px] font-medium text-slate-700 dark:text-[#F5F2F3] hover:bg-stone-100 dark:hover:bg-white/10 transition text-left cursor-pointer"
                      >
                        <Mic className="w-4 h-4 text-emerald-400" />
                        <span>Record voice note</span>
                      </button>
                      {(['Verse', 'Event', 'Poll'] as const).map(kind => (
                        (kind !== 'Poll' || activeConversation.type === 'group') &&
                        <button key={kind} type="button" onClick={() => {setIsAttachMenuOpen(false);setShareKind(kind);}}
                          className="flex items-center gap-2.5 px-3 py-2 text-[13px] font-medium">
                          {kind === 'Verse' ? <BookOpen size={16}/> : kind === 'Event' ? <Clock size={16}/> : <CheckCircle2 size={16}/>}
                          {kind === 'Verse' ? 'Share Bible verse' : kind === 'Event' ? 'Share church event' : 'Create group poll'}
                        </button>
                      ))}
                    </div>
                  )}
                </div>

                <textarea
                  ref={textareaRef}
                  aria-label="Write a message"
                  rows={1}
                  value={inputText}
                  onChange={handleTextareaChange}
                  onKeyDown={handleTextareaKeyDown}
                  placeholder={
                    replyingTo
                      ? `Replying to ${replyingTo.senderName}...`
                      : attachedVideo
                      ? "Add a caption for this video..."
                      : attachedImage
                      ? "Add a caption for this photo..."
                      : "Message…"
                  }
                  className="flex-1 min-w-0 bg-transparent py-1 px-1 text-base text-slate-900 dark:text-[#F5F2F3] placeholder:text-slate-400 dark:placeholder:text-white/50 focus:outline-none resize-none max-h-28 overflow-y-auto leading-[1.35]"
                  style={{ minHeight: '24px' }}
                />
                
                {/* Inside Right: Smiley Face */}
                <button
                  type="button"
                  onClick={() => setIsEmojiPickerOpen(!isEmojiPickerOpen)}
                  className="p-1.5 rounded-full text-slate-600 dark:text-[#F5F2F3] hover:bg-black/5 dark:hover:bg-white/10 transition shrink-0 cursor-pointer"
                  title="Insert Faith Emoji"
                >
                  <Smile className="w-5 h-5" />
                </button>

                {/* Inside Right: Mic Button */}
                <button
                  type="button"
                  onClick={() => {
                    setVoiceRoom(activeRoomId);
                    textareaRef.current?.focus();
                  }}
                  className="p-1.5 rounded-full text-slate-600 dark:text-[#F5F2F3] hover:bg-black/5 dark:hover:bg-white/10 transition shrink-0 cursor-pointer"
                  title="Send Voice Note"
                >
                  <Mic className="w-5 h-5" />
                </button>
              </div>

              {/* Far Right Circular Action Button */}
              {inputText.trim() || attachedImage || attachedVideo ? (
                <button
                  type="submit"
                  className="w-10 h-10 rounded-full bg-slate-900 dark:bg-white text-white dark:text-[#141213] flex items-center justify-center hover:opacity-90 active:scale-95 shrink-0 cursor-pointer transition"
                  title="Send Message"
                >
                  <Send className="w-4 h-4 stroke-[2.3] translate-x-[-1px]" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => handleSendQuickLike('👍')}
                  className="w-10 h-10 rounded-full bg-[#F1F1F3] dark:bg-[#2C2729] text-[#DDA74F] hover:scale-105 active:scale-95 transition flex items-center justify-center shrink-0 cursor-pointer"
                  title="Send Quick Like 👍"
                >
                  <ThumbsUp className="w-5 h-5 fill-current" />
                </button>
              )}
            </form>
            </>
            )}
          </div>
            </>
          )}

        </div>

      </div>

      {/* ============================================================== */}
      {/* 3.5 FAITH NOTE / TESTIMONY MODAL                               */}
      {/* ============================================================== */}
      {isFaithNoteModalOpen && (
        <div className="fixed inset-0 z-[999999] bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <span className="w-8 h-8 rounded-full bg-gold/15 text-gold flex items-center justify-center text-sm font-bold shadow-xs">
                  💭
                </span>
                <div>
                  <h3 className="font-serif font-bold text-slate-900 dark:text-white text-base leading-tight">Your Faith Note</h3>
                  <p className="text-[10px] text-slate-500">Shared with church fellowship</p>
                </div>
              </div>
              <button 
                onClick={() => setIsFaithNoteModalOpen(false)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Share a scripture, prayer, or encouragement. It displays in a floating bubble above your avatar for fellow believers.
            </p>

            <input
              type="text"
              maxLength={40}
              value={noteInput}
              onChange={(e) => setNoteInput(e.target.value)}
              placeholder="e.g. Grace is sufficient 🙏"
              className="w-full px-4 py-2.5 rounded-2xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs sm:text-sm text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-gold/40"
            />

            {/* Quick Suggestion Chips */}
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                'Grace is sufficient 🙏',
                'Beholding Jesus ✝️',
                'Praying for youth 🔥',
                'God is good always ❤️',
                'Peace be with you 🕊️'
              ].map(chip => (
                <button
                  key={chip}
                  type="button"
                  onClick={() => setNoteInput(chip)}
                  className="px-2.5 py-1 rounded-full bg-slate-100 dark:bg-slate-800 hover:bg-gold/15 text-[10px] font-medium text-slate-700 dark:text-slate-300 transition"
                >
                  {chip}
                </button>
              ))}
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                type="button"
                onClick={async () => {
                  setUserFaithNote('');
                  localStorage.removeItem('bjc_my_faith_note');
                  PresenceService.setUserFaithNote(currentUser.id, '');
                  await PresenceService.updateFaithNote('');
                  setUserFaithNotes(PresenceService.getAllFaithNotes());
                  if (chatHubRef.current) {
                    try {
                      chatHubRef.current.send({
                        type: 'broadcast',
                        event: 'faith_note_sync',
                        payload: { userId: currentUser.id, note: '' }
                      });
                    } catch {}
                  }
                  setIsFaithNoteModalOpen(false);
                }}
                className="flex-1 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Clear Note
              </button>
              <button
                type="button"
                onClick={async () => {
                  const saved = noteInput.trim() || 'Grace is sufficient';
                  setUserFaithNote(saved);
                  localStorage.setItem('bjc_my_faith_note', saved);
                  PresenceService.setUserFaithNote(currentUser.id, saved);
                  await PresenceService.updateFaithNote(saved);
                  setUserFaithNotes(PresenceService.getAllFaithNotes());
                  if (chatHubRef.current) {
                    try {
                      chatHubRef.current.send({
                        type: 'broadcast',
                        event: 'faith_note_sync',
                        payload: { userId: currentUser.id, note: saved }
                      });
                    } catch {}
                  }
                  setIsFaithNoteModalOpen(false);
                }}
                className="flex-1 py-2 rounded-xl bg-gold hover:bg-[#b09058] text-slate-950 text-xs font-bold transition shadow-xs"
              >
                Save Note
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 4. HIGH-RESOLUTION PHOTO LIGHTBOX MODAL (Full View & Zoom)     */}
      {/* ============================================================== */}
      {lightboxImage && (
        <div 
          className="fixed inset-0 z-[9999999] bg-black/95 backdrop-blur-md flex flex-col items-center justify-between p-4"
        >
          {/* Top Lightbox Bar */}
          <div className="w-full max-w-4xl flex items-center justify-between text-white p-2 border-b border-white/10">
            <div className="flex items-center gap-2">
              <ImageIcon className="w-5 h-5 text-gold" />
              <span className="text-sm font-semibold">Church Community Photo Viewer</span>
            </div>

            {/* Lightbox Controls: Zoom In, Zoom Out, Download, Close */}
            <div className="flex items-center gap-2">
              <button
                onClick={() => setLightboxZoom(z => Math.max(0.5, z - 0.25))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="Zoom Out"
              >
                <ZoomOut className="w-4 h-4" />
              </button>
              <button
                onClick={() => setLightboxZoom(1)}
                className="px-2.5 py-1 rounded-xl bg-white/10 hover:bg-white/20 text-xs font-mono text-white transition"
                title="Reset Zoom"
              >
                {Math.round(lightboxZoom * 100)}%
              </button>
              <button
                onClick={() => setLightboxZoom(z => Math.min(3, z + 0.25))}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="Zoom In"
              >
                <ZoomIn className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  const a = document.createElement('a');
                  a.href = lightboxImage;
                  a.download = `bjc-community-photo-${Date.now()}.jpg`;
                  a.click();
                }}
                className="p-2 rounded-xl bg-white/10 hover:bg-white/20 text-white transition"
                title="Download Photo"
              >
                <Download className="w-4 h-4" />
              </button>
              <button
                onClick={() => {
                  setLightboxImage(null);
                  setLightboxZoom(1);
                }}
                className="p-2 rounded-xl bg-rose-600/80 hover:bg-rose-600 text-white transition ml-2"
                title="Close"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
          </div>

          {/* Centered Image with Zoom */}
          <div className="flex-1 flex items-center justify-center overflow-auto p-4 w-full">
            <img
              src={lightboxImage}
              alt="Enlarged community photo"
              style={{ transform: `scale(${lightboxZoom})` }}
              className="max-w-full max-h-[80vh] object-contain rounded-xl shadow-2xl transition-transform duration-200 select-none"
            />
          </div>

          {/* Bottom helper */}
          <div className="text-slate-400 text-xs text-center pb-2">
            Tip: Use the controls above to zoom or download. Press Close or tap outside to exit.
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 5. COMPOSE CHAT & DIRECT MESSAGE MODAL                         */}
      {/* ============================================================== */}
      {isComposeModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl shadow-elevated border border-slate-200 dark:border-slate-800 p-5 sm:p-6 space-y-4 max-h-[85vh] flex flex-col">
            
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <h3 className="font-serif font-bold text-base text-slate-900 dark:text-white">
                Start New Conversation
              </h3>
              <button onClick={() => setIsComposeModalOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Mode Switcher Tabs */}
            <div className="flex rounded-xl bg-slate-100 dark:bg-slate-800 p-1 gap-1 text-xs">
              <button
                type="button"
                onClick={() => setComposeTab('direct')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                  composeTab === 'direct'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <User className="w-3.5 h-3.5 text-gold" />
                <span>Private Message (1-on-1)</span>
              </button>
              <button
                type="button"
                onClick={() => setComposeTab('group')}
                className={`flex-1 py-1.5 rounded-lg font-bold transition flex items-center justify-center gap-1.5 ${
                  composeTab === 'group'
                    ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-900 dark:text-slate-400'
                }`}
              >
                <Users className="w-3.5 h-3.5 text-gold" />
                <span>Group Chat</span>
              </button>
            </div>

            {composeTab === 'direct' ? (
              /* 1-on-1 Direct Message Member List */
              <div className="space-y-3 flex-1 min-h-0 flex flex-col">
                <div className="relative">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    placeholder="Search church members..."
                    value={directSearchQuery}
                    onChange={(e) => setDirectSearchQuery(e.target.value)}
                    className="w-full pl-9 pr-3 py-2 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-gold/30"
                  />
                </div>

                <div className="flex-1 min-h-0 overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 pr-1">
                  {registeredUsers
                    .filter(u => u.id !== currentUser.id)
                    .filter(u => !directSearchQuery.trim() || u.name.toLowerCase().includes(directSearchQuery.toLowerCase()) || (u.username || '').toLowerCase().includes(directSearchQuery.toLowerCase()))
                    .sort((a, b) => {
                      const aOnline = PresenceService.isUserOnline(a.id);
                      const bOnline = PresenceService.isUserOnline(b.id);
                      if (aOnline && !bOnline) return -1;
                      if (!aOnline && bOnline) return 1;
                      return a.name.localeCompare(b.name);
                    })
                    .map(member => {
                      const isOnline = PresenceService.isUserOnline(member.id);
                      const lastSeen = isOnline ? 'Active Now' : PresenceService.getLastSeenText(member.id);
                      const note = getFaithNote(member);
                      return (
                        <div
                          key={member.id}
                          className="p-2.5 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60 transition flex items-center justify-between gap-2"
                        >
                          <div 
                            onClick={() => handleStartDirectMessage(member)}
                            className="flex items-center gap-3 min-w-0 flex-1 cursor-pointer"
                          >
                            <div className="relative shrink-0">
                              <img
                                src={member.avatar || '/icons/church-logo.png'}
                                alt={member.name}
                                className="w-9 h-9 rounded-full object-cover border border-slate-200 dark:border-slate-700 shadow-xs"
                              />
                              <span className={`absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full border-2 border-white dark:border-slate-900 ${
                                isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                              }`}></span>
                            </div>
                            <div className="min-w-0 flex-1">
                              <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1.5 truncate">
                                <span className="truncate">{member.name}</span>
                                {member.role === 'pastor' && (
                                  <span className="px-1.5 py-0.2 rounded-full bg-gold/20 text-gold-dark text-[9px] font-bold shrink-0">PASTOR</span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-500 dark:text-slate-400 truncate flex items-center gap-1">
                                <span>@{member.username || 'member'}</span>
                                <span>•</span>
                                <span className={isOnline ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : ''}>
                                  {lastSeen}
                                </span>
                              </div>
                              {note && (
                                <div className="text-[10px] text-gold-dark dark:text-gold truncate mt-0.5">
                                  💭 {note}
                                </div>
                              )}
                            </div>
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0">
                            <button 
                              type="button"
                              onClick={() => {
                                setIsComposeModalOpen(false);
                                handleViewProfile(member.id, member.name, member.avatar, member.roleTitle);
                              }}
                              className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1"
                              title="View Study Notes & Profile"
                            >
                              <BookOpen className="w-3 h-3 text-gold" />
                              <span>Notes</span>
                            </button>
                            <button 
                              type="button"
                              onClick={() => handleStartDirectMessage(member)}
                              className="px-2.5 py-1 rounded-lg bg-gold/15 text-gold-dark dark:text-gold font-bold text-[11px] hover:bg-gold hover:text-slate-950 transition"
                            >
                              Chat
                            </button>
                          </div>
                        </div>
                      );
                    })}
                </div>
              </div>
            ) : (
              /* Group Chat Creation Form with Member Selection */
              <form onSubmit={handleCreateNewChat} className="space-y-3 flex-1 min-h-0 flex flex-col">
                <label className="flex items-center text-sm gap-2 cursor-pointer">
                  <img src={groupPhoto||'/icons/church-logo.png'} className="rounded-full w-10 h-10 object-cover" alt=""/>
                  {photoBusy?'Saving photo…':groupPhoto?'Change group photo':'Add group photo'}
                  <input className="sr-only" type="file" accept="image/*" disabled={photoBusy} onChange={async e=>{
                    const f=e.target.files?.[0];
                    if(!f?.type.startsWith('image/'))return;
                    setPhotoBusy(true);setPhotoError('');
                    try {
                      const media=await ChurchFeedStore.uploadFeedMedia(f);
                      if(media.type==='image')setGroupPhoto(media.url);
                    }catch {setPhotoError('Photo upload failed. Try a smaller picture.');}
                    finally{setPhotoBusy(false);}
                  }}/>
                </label>
                {photoError&&<p role="alert" className="text-xs">{photoError}</p>}
                <div>
                  <label className="block text-xs font-bold text-slate-700 dark:text-slate-300 mb-1">
                    Group or Discussion Name *
                  </label>
                  <input
                    type="text"
                    required
                    placeholder="e.g. Wednesday Prayer Cell, Youth Ministry"
                    value={newChatTitle}
                    onChange={(e) => setNewChatTitle(e.target.value)}
                    className="w-full px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-gold/40"
                  />
                </div>

                <div className="space-y-1.5 flex-1 min-h-0 flex flex-col">
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-bold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                      <Users className="w-3.5 h-3.5 text-gold" />
                      <span>Select Participants ({selectedGroupMemberIds.length} selected)</span>
                    </span>
                    {selectedGroupMemberIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() => setSelectedGroupMemberIds([])}
                        className="text-[10px] text-rose-500 hover:underline"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  <div className="relative">
                    <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      placeholder="Filter registered members..."
                      value={groupMemberSearch}
                      onChange={(e) => setGroupMemberSearch(e.target.value)}
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-xs text-slate-900 dark:text-white outline-none focus:ring-2 focus:ring-gold/30"
                    />
                  </div>

                  <div className="flex-1 min-h-[120px] max-h-[200px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl p-1">
                    {registeredUsers
                      .filter(u => u.id !== currentUser.id)
                      .filter(u => !groupMemberSearch.trim() || u.name.toLowerCase().includes(groupMemberSearch.toLowerCase()) || (u.username || '').toLowerCase().includes(groupMemberSearch.toLowerCase()))
                      .map(member => {
                        const isSelected = selectedGroupMemberIds.includes(member.id);
                        return (
                          <label
                            key={member.id}
                            className={`p-1.5 rounded-xl flex items-center justify-between cursor-pointer transition select-none ${
                              isSelected ? 'bg-gold/15 dark:bg-gold/20' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                            }`}
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isSelected}
                                onChange={(e) => {
                                  if (e.target.checked) {
                                    setSelectedGroupMemberIds(prev => [...prev, member.id]);
                                  } else {
                                    setSelectedGroupMemberIds(prev => prev.filter(id => id !== member.id));
                                  }
                                }}
                                className="rounded border-slate-300 text-gold focus:ring-gold/30 w-3.5 h-3.5"
                              />
                              <img
                                src={member.avatar || '/icons/church-logo.png'}
                                alt={member.name}
                                className="w-7 h-7 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0"
                              />
                              <div className="min-w-0 truncate">
                                <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                                  {member.name}
                                </div>
                                <div className="text-[10px] text-slate-400 truncate">
                                  {member.roleTitle || 'Church Member'}
                                </div>
                              </div>
                            </div>
                          </label>
                        );
                      })}
                  </div>
                </div>

                <div className="pt-2 flex items-center justify-end gap-2 border-t border-slate-100 dark:border-slate-800">
                  <button
                    type="button"
                    onClick={() => {
                      setIsComposeModalOpen(false);
                      setSelectedGroupMemberIds([]);
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={photoBusy||!newChatTitle.trim()}
                    className="px-4 py-2 rounded-xl text-xs font-bold bg-[#1e293b] text-white hover:bg-slate-800 shadow-soft disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    Create Group ({selectedGroupMemberIds.length + 1} members)
                  </button>
                </div>
              </form>
            )}

          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6. MEMBER PROFILE MODAL                                        */}
      {/* ============================================================== */}
      {viewingProfileUser && (
        <div className="fixed inset-0 z-50 bg-slate-950/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl shadow-elevated border border-slate-200 dark:border-slate-800 p-6 space-y-5 text-center">
            
            <div className="flex justify-end">
              <button 
                onClick={() => setViewingProfileUser(null)}
                className="p-1 rounded-full text-slate-400 hover:text-slate-600 dark:hover:text-white"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Avatar */}
            <div className="relative inline-block mx-auto">
              <img
                src={viewingProfileUser.avatar || '/icons/church-logo.png'}
                alt={viewingProfileUser.name}
                className="w-20 h-20 rounded-full object-cover border-4 border-gold/40 shadow-card mx-auto"
              />
              {(() => {
                const isViewingOnline = PresenceService.isUserOnline(viewingProfileUser.id);
                return (
                  <span className={`absolute bottom-1 right-1 w-4 h-4 rounded-full border-2 border-white dark:border-slate-900 shadow-xs ${
                    isViewingOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                  }`} />
                );
              })()}
            </div>

            {/* Name & Role */}
            <div className="space-y-1">
              <h3 className="font-serif font-bold text-lg sm:text-xl text-slate-900 dark:text-white">
                {viewingProfileUser.name}
              </h3>
              <div className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full bg-gold/15 text-gold-dark dark:text-gold font-bold text-xs uppercase tracking-wide">
                <Shield className="w-3 h-3" />
                <span>{viewingProfileUser.roleTitle || 'Church Member'}</span>
              </div>
              <p className="text-xs text-slate-400">
                @{viewingProfileUser.username || 'member'}
              </p>
              {(() => {
                const isViewingOnline = PresenceService.isUserOnline(viewingProfileUser.id);
                const statusText = isViewingOnline ? 'Active Now' : PresenceService.getLastSeenText(viewingProfileUser.id);
                return (
                  <div className="flex items-center justify-center gap-1.5 text-xs pt-0.5">
                    <span className={`w-2 h-2 rounded-full ${isViewingOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'}`}></span>
                    <span className={isViewingOnline ? 'text-emerald-600 dark:text-emerald-400 font-semibold' : 'text-slate-400'}>
                      {statusText}
                    </span>
                  </div>
                );
              })()}
            </div>

            {/* Faith Thought Note */}
            {(() => {
              const faithNote = viewingProfileUser.id === currentUser.id 
                ? userFaithNote 
                : (userFaithNotes[viewingProfileUser.id] || PresenceService.getUserFaithNote(viewingProfileUser.id));
              if (!faithNote || !faithNote.trim()) return null;
              return (
                <div className="p-3 rounded-2xl bg-gold/10 border border-gold/25 text-center space-y-1">
                  <div className="text-[10px] uppercase font-bold text-gold-dark dark:text-gold flex items-center justify-center gap-1">
                    <span>💭 Fellowship Faith Note</span>
                  </div>
                  <p className="text-xs font-semibold text-slate-800 dark:text-slate-100 italic">
                    “{faithNote}”
                  </p>
                </div>
              );
            })()}

            {/* Bible Study Notes Section */}
            {(() => {
              const memberNotes = BibleService.getNotes(viewingProfileUser.id);
              return (
                <div className="space-y-2 text-left">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-800 dark:text-slate-200">
                    <span className="flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-gold" />
                      <span>Shared Bible Notes ({memberNotes.length})</span>
                    </span>
                  </div>
                  {memberNotes.length === 0 ? (
                    <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/40 text-center text-[11px] text-slate-400">
                      No Bible study notes shared yet.
                    </div>
                  ) : (
                    <div className="max-h-36 overflow-y-auto space-y-2 pr-1 no-scrollbar">
                      {memberNotes.map(n => (
                        <div key={n.id} className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs space-y-1">
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-gold-dark dark:text-gold text-[11px]">
                              {n.book} {n.chapter}{n.verse ? `:${n.verse}` : ''}
                            </span>
                            <span className="text-[10px] text-slate-400">
                              {new Date(n.createdAt).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                            </span>
                          </div>
                          {n.title && <div className="font-semibold text-slate-900 dark:text-white text-xs">{n.title}</div>}
                          <p className="text-[11px] text-slate-600 dark:text-slate-300 line-clamp-2 leading-relaxed">
                            {n.content}
                          </p>
                          <button
                            type="button"
                            onClick={() => {
                              const shareText = `📖 [NOTE: ${n.book} ${n.chapter}${n.verse ? `:${n.verse}` : ''}] ${n.title ? `"${n.title}" - ` : ''}${n.content}`;
                              setInputText(prev => prev ? `${prev}\n\n${shareText}` : shareText);
                              setViewingProfileUser(null);
                              if (mobileActiveView !== 'chat') setMobileActiveView('chat');
                            }}
                            className="mt-1 text-[10px] text-gold hover:underline font-bold flex items-center gap-1"
                          >
                            <Share2 className="w-3 h-3" />
                            <span>Share Note into Chat</span>
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Bio */}
            {viewingProfileUser.bio && (
              <p className="text-xs text-slate-600 dark:text-slate-300 italic px-2 leading-relaxed">
                “{viewingProfileUser.bio}”
              </p>
            )}

            {/* Details */}
            <div className="p-3 rounded-2xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 text-xs text-slate-600 dark:text-slate-300 space-y-1.5 text-left">
              {viewingProfileUser.email && (
                <div className="flex items-center gap-2 truncate">
                  <Mail className="w-3.5 h-3.5 text-gold shrink-0" />
                  <span className="truncate">{viewingProfileUser.email}</span>
                </div>
              )}
              {viewingProfileUser.phone && (
                <div className="flex items-center gap-2 truncate">
                  <Phone className="w-3.5 h-3.5 text-gold shrink-0" />
                  <span>{viewingProfileUser.phone}</span>
                </div>
              )}
              <div className="flex items-center gap-2 text-slate-400">
                <Users className="w-3.5 h-3.5 text-gold shrink-0" />
                <span>Beholding Jesus Church Community</span>
              </div>
            </div>

            {/* Direct Message Action */}
            {viewingProfileUser.id !== currentUser.id && (
              <button
                onClick={() => handleStartDirectMessage(viewingProfileUser)}
                className="w-full py-2.5 rounded-xl bg-[#1e293b] text-white hover:bg-black font-bold text-xs shadow-soft transition flex items-center justify-center gap-2"
              >
                <MessageSquare className="w-4 h-4 text-gold" />
                <span>Send Private Message</span>
              </button>
            )}

            {/* Super Admin Delete Account Action */}
            {currentUser.role === 'super_admin' && viewingProfileUser.id !== currentUser.id && (
              <button
                onClick={async () => {
                  const confirmed = confirm(
                    `[SUPER ADMIN ACTION]\n\nAre you sure you want to permanently delete the account of "${viewingProfileUser.name}" (@${viewingProfileUser.username})?\n\nThis will remove their profile and all church access.`
                  );
                  if (!confirmed) return;
                  await ChurchDataStore.deleteUser(viewingProfileUser.id);
                  setRegisteredUsers(prev => prev.filter(u => u.id !== viewingProfileUser.id));
                  setViewingProfileUser(null);
                  alert(`Account for "${viewingProfileUser.name}" has been permanently deleted.`);
                }}
                className="w-full py-2.5 rounded-xl bg-rose-50 hover:bg-rose-100 dark:bg-rose-950/40 text-rose-600 dark:text-rose-300 border border-rose-200 dark:border-rose-900/60 font-bold text-xs transition flex items-center justify-center gap-1.5"
              >
                <Trash2 className="w-3.5 h-3.5 text-rose-600 dark:text-rose-400" />
                <span>Delete Member Account</span>
              </button>
            )}

          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6.5 LONG-PRESS CHAT ACTION MODAL (Delete Group Chat / Thread)   */}
      {/* ============================================================== */}
      {shareKind && <ChatShare kind={shareKind} close={() => setShareKind(null)} insert={text => {
        setInputText(prev => prev ? prev + '\n' + text : text);
        setShareKind(null);
      }}/>}
      {finding && isActive && <FindMessages items={currentMessages} parse={parseMessageContent} pin={pinnedId}
        close={()=>setFinding(false)} jump={id=>{setFinding(false);scrollToMessage(id);}}/>}
      {editing&&isActive&&<HeaderDialog centered label="Edit message" onClose={()=>setEditing(null)}>
        <div className="community-shell rounded-2xl p-4 space-y-3 overflow-auto">
          <h2 className="community-brand">Edit message</h2>
          <textarea className="w-full p-3 border rounded-xl bg-transparent" aria-label="New message text" rows={4} value={change} maxLength={3000} onChange={e=>setChange(e.target.value)}/>
          {editError&&<p role="alert" className="text-sm">{editError}</p>}
          <div className="flex gap-3"><button className="community-tool" disabled={busy||!change.trim()} onClick={saveChange}>Save changes</button>
          <button disabled={busy} onClick={()=>setEditing(null)}>Cancel</button></div>
        </div>
      </HeaderDialog>}
      {voiceRoom && voiceRoom === activeRoomId && isActive && !msgRestriction && (
        <VoiceNote onClose={() => setVoiceRoom('')} onSend={audio => {
          queueMessage('[VOICE:' + audio + ']');
          setVoiceRoom('');
        }} />
      )}
      {actionMessage && (
        <HeaderDialog centered label="Message actions" onClose={() => setActionMessage(null)}>
          <div className="community-shell room-settings p-4 rounded-2xl overflow-y-auto">
            <button onClick={() => setActionMessage(null)}>{actionMessage.senderName}<X className="ml-auto" size={18}/></button>
            <p className="line-clamp-2 text-sm">{cleanPreviewText(actionMessage.content)}</p>
            <div className="grid grid-cols-4 my-2">
              {COMMUNITY_EMOJIS.map(em => <button key={em.emoji} aria-label={em.label} className="justify-center text-xl"
                onClick={() => { handleToggleReaction(actionMessage.id,em.emoji); setActionMessage(null); }}>{em.emoji}</button>)}
            </div>
            <button onClick={() => { handleInitiateReply(actionMessage); setActionMessage(null); }}><Reply size={16}/> Reply</button>
            <button onClick={()=>pinMessage(actionMessage.id===pinnedId?'':actionMessage.id)}>
              <Pin size={16}/>{actionMessage.id===pinnedId?'Unpin message':'Pin for me'}
            </button>
            {actionMessage.senderId===currentUser.id && !msgRestriction &&
              !['sending','failed'].includes(actionMessage.status||'') && !actionMessage.content.startsWith('[') &&
              <button onClick={()=>{setChange(actionMessage.content);setEditing(actionMessage);setActionMessage(null);setEditError('');}}>
                <SquarePen size={16}/> Edit message
              </button>}
            <button onClick={() => {handleDeleteMessage(actionMessage);setActionMessage(null);}}><Trash2 size={16}/> Delete message</button>
          </div>
        </HeaderDialog>
      )}
      {longPressedConv && (
        <div 
          onClick={() => setLongPressedConv(null)}
          role="dialog" aria-label="Conversation options"
          className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-sm flex items-end sm:items-center justify-center p-3 sm:p-4 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm max-h-[90dvh] overflow-y-auto bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 animate-in slide-in-from-bottom-4"
          >
            <div className="flex items-center gap-3">
              <img 
                src={longPressedConv.avatar} 
                alt={longPressedConv.title} 
                className="w-12 h-12 rounded-full object-cover border border-slate-200 dark:border-slate-700 shrink-0" 
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5">
                  <h4 className="font-bold text-sm text-slate-900 dark:text-white truncate">
                    {longPressedConv.title}
                  </h4>
                  <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-500 font-semibold uppercase">
                    {longPressedConv.type}
                  </span>
                </div>
                <p className="text-[11px] text-slate-400 truncate">
                  {longPressedConv.lastMessage || 'Conversation thread'}
                </p>
              </div>
            </div>

            <div className="room-settings">
              <button onClick={() => togglePref(longPressedConv.id,'pinned')}><Pin size={17} />
                {prefs[longPressedConv.id]?.pinned ? 'Unpin conversation' : 'Pin conversation'}</button>
              <button onClick={() => togglePref(longPressedConv.id,'muted')}><Bell size={17} />
                {prefs[longPressedConv.id]?.muted ? 'Unmute in-app alerts' : 'Mute in-app alerts'}</button>
              <button onClick={() => togglePref(longPressedConv.id,'archived')}><EyeOff size={17} />
                {prefs[longPressedConv.id]?.archived ? 'Restore to inbox' : 'Archive conversation'}</button>
            </div>
            <label className="flex items-center gap-3 text-xs">
              <input type="checkbox" checked={quietHours} onChange={e=>{
                setQuietHours(e.target.checked);
                localStorage.setItem('bjc_quiet_' + currentUser.id,String(e.target.checked));
              }}/>
              Silence all in-app chat alerts from 10 PM to 7 AM
            </label>
            <label className="flex items-center gap-3 text-xs">
              <input type="checkbox" checked={signals.enabled} onChange={e=>signals.toggle(e.target.checked)}/>
              Share typing activity and live direct-message read receipts in Fellowship
            </label>
            <label className="flex items-center gap-3 text-xs">
              <input type="checkbox" checked={onlineVisible} onChange={e=>{
                setOnlineVisible(e.target.checked);PresenceService.shareStatus(currentUser,e.target.checked);
              }}/> Share my online status from this device
            </label>
            {/* Conversation Action Menu */}
            {longPressedConv.id === 'fellowship' ? (
              <div className="p-3.5 rounded-2xl bg-amber-50 dark:bg-amber-950/30 border border-amber-200/80 dark:border-amber-900/40 text-xs text-amber-800 dark:text-amber-300 space-y-1">
                <div className="font-bold flex items-center gap-1.5 text-amber-700 dark:text-amber-400">
                  <Pin className="w-3.5 h-3.5 text-gold rotate-45" />
                  <span>Church-wide Fellowship</span>
                </div>
                <p className="text-[11px] text-amber-700/80 dark:text-amber-300/80 leading-relaxed">
                  Everyone belongs to this group. You can mute or archive it on this device.
                </p>
              </div>
            ) : longPressedConv.type === 'direct' ? (
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => hideConversationForMe(longPressedConv.id)}
                  className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition flex items-center justify-between group"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-gold transition flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                      <span>Delete conversation for me</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Hides this chat from your list. Does not delete messages for the other user.
                    </div>
                  </div>
                </button>

                {['super_admin', 'church_admin', 'pastor'].includes(currentUser.role) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteConversationForEveryone(longPressedConv)}
                    className="w-full p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-left transition"
                  >
                    <div className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete for everyone (Admin)</span>
                    </div>
                    <div className="text-[11px] text-rose-500/80 dark:text-rose-300/80 mt-0.5">
                      Permanently deletes this conversation and all its messages.
                    </div>
                  </button>
                )}
              </div>
            ) : (
              /* Group Chat Actions */
              <div className="space-y-2">
                <button
                  type="button"
                  onClick={() => hideConversationForMe(longPressedConv.id)}
                  className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition flex items-center justify-between group"
                >
                  <div>
                    <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-gold transition flex items-center gap-1.5">
                      <EyeOff className="w-3.5 h-3.5 text-slate-500" />
                      <span>Hide group for me</span>
                    </div>
                    <div className="text-[11px] text-slate-400 mt-0.5">
                      Hides this group from your view without leaving.
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => handleLeaveGroup(longPressedConv.id)}
                  className="w-full p-3 rounded-2xl border border-amber-200 dark:border-amber-900/50 hover:bg-amber-50 dark:hover:bg-amber-950/30 text-left transition"
                >
                  <div className="text-xs font-bold text-amber-700 dark:text-amber-400 flex items-center gap-1.5">
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Leave Group</span>
                  </div>
                  <div className="text-[11px] text-amber-600/80 dark:text-amber-300/80 mt-0.5">
                    Removes you from this group. Other participants can continue chatting.
                  </div>
                </button>

                {['super_admin', 'church_admin', 'pastor'].includes(currentUser.role) && (
                  <button
                    type="button"
                    onClick={() => handleDeleteConversationForEveryone(longPressedConv)}
                    className="w-full p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-left transition"
                  >
                    <div className="text-xs font-bold text-rose-600 dark:text-rose-400 flex items-center gap-1.5">
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>Delete Group for Everyone</span>
                    </div>
                    <div className="text-[11px] text-rose-500/80 dark:text-rose-300/80 mt-0.5">
                      Permanently removes this group and all messages for all members.
                    </div>
                  </button>
                )}
              </div>
            )}

            <div className="pt-1">
              <button
                type="button"
                onClick={() => setLongPressedConv(null)}
                className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 transition"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6.6 MESSAGE DELETION MODAL ("Delete for me" vs "Everyone")     */}
      {/* ============================================================== */}
      {messageToDelete && (
        <div 
          onClick={() => setMessageToDelete(null)}
          className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2 text-slate-900 dark:text-white font-bold text-sm">
                <Trash2 className="w-4 h-4 text-rose-500" />
                <span>Delete Message?</span>
              </div>
              <button onClick={() => setMessageToDelete(null)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-slate-500 dark:text-slate-400">
              Choose how you would like to delete this message:
            </p>

            <div className="space-y-2 pt-1">
              <button
                onClick={() => handleExecuteDeleteForMe(messageToDelete.id)}
                className="w-full p-3 rounded-2xl border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-left transition flex items-center justify-between group"
              >
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white group-hover:text-gold transition">
                    Delete for me
                  </div>
                  <div className="text-[11px] text-slate-400 mt-0.5">
                    This message will be removed for you, but will remain visible to other participants.
                  </div>
                </div>
              </button>

              {(messageToDelete.isMe || ['super_admin', 'church_admin', 'pastor'].includes(currentUser.role)) && (
                <button
                  onClick={() => handleExecuteDeleteForEveryone(messageToDelete.id)}
                  className="w-full p-3 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900/50 hover:bg-rose-100 dark:hover:bg-rose-900/60 text-left transition group"
                >
                  <div className="text-xs font-bold text-rose-600 dark:text-rose-400">
                    Delete for everyone
                  </div>
                  <div className="text-[11px] text-rose-500/80 dark:text-rose-300/80 mt-0.5">
                    Permanently removes this message for all participants in this chat.
                  </div>
                </button>
              )}
            </div>

            <button
              onClick={() => setMessageToDelete(null)}
              className="w-full py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6.7 GROUP DETAILS & PARTICIPANTS MODAL                         */}
      {/* ============================================================== */}
      {isGroupDetailsOpen && activeConversation && activeConversation.type === 'group' && (
        <div 
          onClick={() => setIsGroupDetailsOpen(false)}
          className="fixed inset-0 z-[999999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-slate-900 rounded-3xl p-5 sm:p-6 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4 max-h-[85vh] flex flex-col"
          >
            <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-gold/15 flex items-center justify-center text-gold text-lg">
                  {activeConversation.symbol || '👥'}
                </div>
                <div>
                  <h3 className="font-serif font-bold text-base text-slate-900 dark:text-white">
                    {activeConversation.title}
                  </h3>
                  <p className="text-[11px] text-slate-400">
                    {activeConversation.id === 'fellowship' ? 'Church-Wide Sanctuary Fellowship' : 'Private Church Group Chat'}
                  </p>
                </div>
              </div>
              <button onClick={() => setIsGroupDetailsOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Members Section */}
            <div className="space-y-2 flex-1 min-h-0 flex flex-col">
              <div className="flex items-center justify-between text-xs font-bold text-slate-700 dark:text-slate-300">
                <span>Group Members</span>
                {activeConversation.id !== 'fellowship' && (
                  <button
                    onClick={() => setIsAddMemberToGroupOpen(true)}
                    className="text-gold hover:text-amber-500 font-bold flex items-center gap-1 cursor-pointer"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Add Members</span>
                  </button>
                )}
              </div>

              <div className="flex-1 min-h-[140px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl p-2 space-y-1">
                {(() => {
                  let memberIds: string[] = [];
                  if (activeConversation.id === 'fellowship') {
                    memberIds = registeredUsers.map(u => u.id);
                  } else {
                    try {
                      if (activeConversation.symbol && activeConversation.symbol.startsWith('{')) {
                        const parsed = JSON.parse(activeConversation.symbol);
                        if (Array.isArray(parsed.members)) memberIds = parsed.members;
                      }
                    } catch {}
                    if (memberIds.length === 0) {
                      memberIds = [currentUser.id];
                    }
                  }

                  const membersList = registeredUsers.filter(u => memberIds.includes(u.id));
                  return membersList.map(m => {
                    const isOnline = PresenceService.isUserOnline(m.id);
                    const isMe = m.id === currentUser.id;
                    return (
                      <div key={m.id} className="p-2 flex items-center justify-between rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800/60">
                        <div 
                          onClick={() => {
                            setIsGroupDetailsOpen(false);
                            handleViewProfile(m.id, m.name, m.avatar, m.roleTitle);
                          }}
                          className="flex items-center gap-2.5 min-w-0 flex-1 cursor-pointer"
                        >
                          <div className="relative shrink-0">
                            <img
                              src={m.avatar || '/icons/church-logo.png'}
                              alt={m.name}
                              className="w-8 h-8 rounded-full object-cover border border-slate-200 dark:border-slate-700"
                            />
                            <span className={`absolute bottom-0 right-0 w-2 h-2 rounded-full border border-white dark:border-slate-900 ${
                              isOnline ? 'bg-emerald-500 animate-pulse' : 'bg-slate-400'
                            }`} />
                          </div>
                          <div className="min-w-0 flex-1">
                            <div className="text-xs font-bold text-slate-900 dark:text-white flex items-center gap-1 truncate">
                              <span className="truncate">{m.name}</span>
                              {isMe && <span className="text-[10px] text-gold font-normal shrink-0">(You)</span>}
                            </div>
                            <div className="text-[10px] text-slate-400 truncate flex items-center gap-1">
                              <span>{m.roleTitle || 'Church Member'}</span>
                              <span>•</span>
                              <span className={isOnline ? 'text-emerald-500 font-semibold' : ''}>
                                {isOnline ? 'Active Now' : PresenceService.getLastSeenText(m.id)}
                              </span>
                            </div>
                          </div>
                        </div>

                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => {
                              setIsGroupDetailsOpen(false);
                              handleViewProfile(m.id, m.name, m.avatar, m.roleTitle);
                            }}
                            className="px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300 font-semibold text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 transition flex items-center gap-1"
                            title="View Study Notes"
                          >
                            <BookOpen className="w-3 h-3 text-gold" />
                            <span>Notes</span>
                          </button>
                          {!isMe && (
                            <button
                              type="button"
                              onClick={() => {
                                setIsGroupDetailsOpen(false);
                                handleStartDirectMessage(m);
                              }}
                              className="px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 text-[10px] font-bold text-slate-700 dark:text-slate-300 hover:bg-gold hover:text-slate-950 transition"
                            >
                              Message
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  });
                })()}
              </div>
            </div>

            {/* Group Actions */}
            {activeConversation.id !== 'fellowship' && (
              <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  onClick={() => handleLeaveGroup(activeConversation.id)}
                  className="px-3.5 py-2 rounded-xl border border-rose-200 dark:border-rose-900/60 text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 text-xs font-bold transition flex items-center gap-1.5"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>Leave Group</span>
                </button>
                {['super_admin', 'church_admin', 'pastor'].includes(currentUser.role) && (
                  <button
                    onClick={() => handleDeleteConversationForEveryone(activeConversation)}
                    className="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold transition flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Delete for Everyone</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ============================================================== */}
      {/* 6.8 ADD PARTICIPANTS TO GROUP MODAL                            */}
      {/* ============================================================== */}
      {isAddMemberToGroupOpen && activeConversation && (
        <div 
          onClick={() => setIsAddMemberToGroupOpen(false)}
          className="fixed inset-0 z-[9999999] bg-black/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in"
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-sm bg-white dark:bg-slate-900 rounded-3xl p-5 shadow-2xl border border-slate-200 dark:border-slate-800 space-y-4"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
              <h4 className="font-serif font-bold text-sm text-slate-900 dark:text-white flex items-center gap-1.5">
                <UserPlus className="w-4 h-4 text-gold" />
                <span>Add Participants</span>
              </h4>
              <button onClick={() => setIsAddMemberToGroupOpen(false)} className="text-slate-400 hover:text-slate-600">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="max-h-[220px] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800 border border-slate-200 dark:border-slate-800 rounded-2xl p-1">
              {registeredUsers
                .filter(u => {
                  let currentMembers: string[] = [];
                  try {
                    if (activeConversation.symbol && activeConversation.symbol.startsWith('{')) {
                      const parsed = JSON.parse(activeConversation.symbol);
                      if (Array.isArray(parsed.members)) currentMembers = parsed.members;
                    }
                  } catch {}
                  return !currentMembers.includes(u.id);
                })
                .map(member => {
                  const isSelected = newMemberIdsToAdd.includes(member.id);
                  return (
                    <label
                      key={member.id}
                      className={`p-2 rounded-xl flex items-center justify-between cursor-pointer transition select-none ${
                        isSelected ? 'bg-gold/15' : 'hover:bg-slate-50 dark:hover:bg-slate-800/60'
                      }`}
                    >
                      <div className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={isSelected}
                          onChange={(e) => {
                            if (e.target.checked) {
                              setNewMemberIdsToAdd(prev => [...prev, member.id]);
                            } else {
                              setNewMemberIdsToAdd(prev => prev.filter(id => id !== member.id));
                            }
                          }}
                          className="rounded text-gold focus:ring-gold/30 w-4 h-4"
                        />
                        <img
                          src={member.avatar || '/icons/church-logo.png'}
                          alt={member.name}
                          className="w-7 h-7 rounded-full object-cover"
                        />
                        <span className="text-xs font-bold text-slate-900 dark:text-white">{member.name}</span>
                      </div>
                    </label>
                  );
                })}
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                onClick={() => {
                  setNewMemberIdsToAdd([]);
                  setIsAddMemberToGroupOpen(false);
                }}
                className="px-3.5 py-1.5 rounded-xl text-xs font-semibold text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                onClick={handleAddMembersToGroup}
                disabled={newMemberIdsToAdd.length === 0}
                className="px-4 py-1.5 rounded-xl text-xs font-bold bg-gold text-slate-950 hover:bg-amber-400 disabled:opacity-50 disabled:cursor-not-allowed"
              >
                Add Selected ({newMemberIdsToAdd.length})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ============================================================== */}
    </div>
  );
};
