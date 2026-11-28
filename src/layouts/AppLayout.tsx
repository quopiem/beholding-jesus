import React, { useState, useEffect, useRef } from 'react';
import { 
  Home, BookOpen, MessageSquare, Users, Music, Calendar, 
  Heart, Shield, Bell, Moon, Sun, Search, Menu, X, 
  Sparkles, CheckCircle2, ChevronRight, ChevronDown, MapPin, ExternalLink, Plus,
  UserPlus, LogIn, LogOut, KeyRound, UserCheck, User, HandHeart, Compass, BookMarked
} from 'lucide-react';
import { ChurchDataStore } from '../services/churchDataStore';
import { AuthService } from '../services/authService';
import { AdminService } from '../services/adminService';
import { CHURCH_INFO } from '../services/churchInfo';
import { AuthModal } from '../features/auth/AuthModal';
import { UserProfile, UserRole, NotificationItem } from '../types';

interface AppLayoutProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  children: React.ReactNode;
  onOpenQuickAction?: (action: string) => void;
  currentUser?: UserProfile;
  onLogout?: () => void;
  isDirectChatOpen?: boolean;
  isChatConversationOpen?: boolean;
}

const MAIN_SWIPE_SECTIONS: string[] = [
  'feed',
  'fellowship',
  'messages',
  'bible',
  'stories',
  'ministries',
  'profile'
];

export const AppLayout: React.FC<AppLayoutProps> = ({
  currentTab,
  onTabChange,
  children,
  onOpenQuickAction,
  currentUser: currentUserProp,
  onLogout,
  isDirectChatOpen: isDirectChatOpenProp,
  isChatConversationOpen: isChatConversationOpenProp
}) => {
  const [currentUser, setCurrentUser] = useState<UserProfile>(() => {
    return currentUserProp || ChurchDataStore.getCurrentUser() || ChurchDataStore.getRequiredCurrentUser();
  });
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    return localStorage.getItem('bjc_theme') !== 'light';
  });
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isRolePickerOpen, setIsRolePickerOpen] = useState(false);
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [authModalTab, setAuthModalTab] = useState<'login' | 'register' | 'recovery'>('login');
  const [searchQuery, setSearchQuery] = useState('');
  const [isSearchOpen, setIsSearchOpen] = useState(false);

  const [notifications, setNotifications] = useState<NotificationItem[]>(() => ChurchDataStore.getNotifications());
  const unreadNotifCount = notifications.filter(n => !n.isRead).length;

  useEffect(() => {
    const handleNotifs = () => {
      setNotifications(ChurchDataStore.getNotifications());
    };
    window.addEventListener('bjc_notifications_change', handleNotifs);
    window.addEventListener('storage', handleNotifs);
    const handleSyncFeedSearch = (e: Event) => {
      const q = (e as CustomEvent<{ query?: string }>).detail?.query ?? '';
      setSearchQuery(q);
    };
    window.addEventListener('bjc_feed_search', handleSyncFeedSearch);
    return () => {
      window.removeEventListener('bjc_notifications_change', handleNotifs);
      window.removeEventListener('storage', handleNotifs);
      window.removeEventListener('bjc_feed_search', handleSyncFeedSearch);
    };
  }, []);

  useEffect(() => {
    if (currentUserProp) {
      setCurrentUser(currentUserProp);
    } else {
      const u = ChurchDataStore.getCurrentUser() || ChurchDataStore.getRequiredCurrentUser();
      setCurrentUser(u);
    }
  }, [currentUserProp]);

  const handleAuthSuccess = (authenticatedUser: UserProfile) => {
    setCurrentUser(authenticatedUser);
    ChurchDataStore.setCurrentUser(authenticatedUser.id);
    setIsAuthModalOpen(false);
  };

  const handleLogout = () => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
    document.documentElement.scrollTop = 0;
    document.body.scrollTop = 0;
    if (onLogout) {
      onLogout();
    } else {
      AuthService.logout();
    }
    setIsRolePickerOpen(false);
    setIsMobileMenuOpen(false);
  };

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('bjc_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('bjc_theme', 'light');
    }
  }, [isDarkMode]);

  const [isMoreDrawerOpen, setIsMoreDrawerOpen] = useState(false);

  const [unreadChatCount, setUnreadChatCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('bjc_unread_chat_count');
      return raw ? parseInt(raw, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const [unreadGroupsCount, setUnreadGroupsCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('bjc_unread_groups_count');
      return raw ? parseInt(raw, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  const [unreadDirectCount, setUnreadDirectCount] = useState<number>(() => {
    try {
      const raw = localStorage.getItem('bjc_unread_direct_count');
      return raw ? parseInt(raw, 10) || 0 : 0;
    } catch {
      return 0;
    }
  });

  useEffect(() => {
    const handleCount = (e: any) => {
      setUnreadChatCount(e.detail?.count || 0);
      if (typeof e.detail?.groupsCount === 'number') {
        setUnreadGroupsCount(e.detail.groupsCount);
      }
      if (typeof e.detail?.directCount === 'number') {
        setUnreadDirectCount(e.detail.directCount);
      }
    };
    window.addEventListener('bjc_unread_chat_count', handleCount);
    return () => window.removeEventListener('bjc_unread_chat_count', handleCount);
  }, []);

  // Active Chat State (Hides bottom navigation and disables swiping when inside any conversation: DM or GC)
  const [isChatViewActive, setIsChatViewActive] = useState<boolean>(false);

  useEffect(() => {
    const handleChatEvent = (e: any) => {
      setIsChatViewActive(Boolean(e.detail?.isOpen));
    };
    window.addEventListener('bjc_chat_conversation_view', handleChatEvent);
    window.addEventListener('bjc_direct_chat_view', handleChatEvent);
    return () => {
      window.removeEventListener('bjc_chat_conversation_view', handleChatEvent);
      window.removeEventListener('bjc_direct_chat_view', handleChatEvent);
    };
  }, []);

  const isInsideConversation = (currentTab === 'community' || currentTab === 'fellowship' || currentTab === 'messages') && Boolean(
    isChatConversationOpenProp || 
    isDirectChatOpenProp || 
    isChatViewActive
  );

  // Mobile Floating Navigation Visibility on Scroll (Disappears on scroll down, reappears on scroll up)
  const [isNavVisible, setIsNavVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  useEffect(() => {
    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = window.scrollY;
          const diff = currentScrollY - lastScrollYRef.current;

          // Always visible near top of screen (< 60px)
          if (currentScrollY < 60) {
            setIsNavVisible(true);
          } else if (diff > 8) {
            // Scrolling down -> hide buttons
            setIsNavVisible(false);
          } else if (diff < -8) {
            // Scrolling up -> show buttons
            setIsNavVisible(true);
          }

          lastScrollYRef.current = currentScrollY;
          ticking = false;
        });
        ticking = true;
      }
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  // When changing tabs, immediately reveal the nav bar
  useEffect(() => {
    setIsNavVisible(true);
    lastScrollYRef.current = 0;
  }, [currentTab]);

  const isBottomNavHidden = isInsideConversation || !isNavVisible;

  // Instagram-style horizontal swipe navigation & smooth side-by-side animation (Part 6)
  const touchStartXRef = useRef<number | null>(null);
  const touchStartYRef = useRef<number | null>(null);
  const touchStartTimeRef = useRef<number>(0);
  const isHorizontalSwipeRef = useRef<boolean | null>(null);
  const [swipeDragOffset, setSwipeDragOffset] = useState<number>(0);
  const [isSwipingDrag, setIsSwipingDrag] = useState<boolean>(false);
  const [slideDirection, setSlideDirection] = useState<'right' | 'left' | 'fade'>('fade');
  const prevTabRef = useRef<string>(currentTab);

  useEffect(() => {
    const prevIndex = MAIN_SWIPE_SECTIONS.indexOf(prevTabRef.current);
    const nextIndex = MAIN_SWIPE_SECTIONS.indexOf(currentTab);

    if (prevIndex !== -1 && nextIndex !== -1 && prevIndex !== nextIndex) {
      setSlideDirection(nextIndex > prevIndex ? 'right' : 'left');
    } else {
      setSlideDirection('fade');
    }
    prevTabRef.current = currentTab;
  }, [currentTab]);

  const handleTouchStart = (e: React.TouchEvent) => {
    // CRITICAL REQUIREMENT: Completely disable horizontal side-by-side scrolling when inside conversation with someone or GC
    if (isInsideConversation) return;

    // Only apply swipe navigation on the 7 main application sections
    if (!MAIN_SWIPE_SECTIONS.includes(currentTab)) return;

    // Avoid hijacking interactive elements or elements with explicit horizontal scroll
    const target = e.target as HTMLElement | null;
    if (target) {
      if (target.closest('input, textarea, select, button, [data-no-swipe], .no-swipe')) {
        return;
      }
      const scrollable = target.closest('.overflow-x-auto, .overflow-x-scroll');
      if (scrollable && scrollable.scrollWidth > scrollable.clientWidth) {
        return;
      }
    }

    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    touchStartTimeRef.current = Date.now();
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isInsideConversation || touchStartXRef.current === null || touchStartYRef.current === null) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartXRef.current;
    const deltaY = currentY - touchStartYRef.current;

    // Detect direction on initial movement
    if (isHorizontalSwipeRef.current === null) {
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (absY > 8 && absY >= absX) {
        // User is scrolling vertically! Lock out horizontal swipe for this gesture.
        isHorizontalSwipeRef.current = false;
        return;
      }

      if (absX > 8 && absX > absY * 1.2) {
        // User is swiping horizontally!
        isHorizontalSwipeRef.current = true;
        setIsSwipingDrag(true);
      } else {
        return;
      }
    }

    if (isHorizontalSwipeRef.current === true) {
      const currentIndex = MAIN_SWIPE_SECTIONS.indexOf(currentTab);
      const isAtFirst = currentIndex === 0 && deltaX > 0;
      const isAtLast = currentIndex === MAIN_SWIPE_SECTIONS.length - 1 && deltaX < 0;

      // Add elastic resistance at endpoints
      const offset = (isAtFirst || isAtLast) ? deltaX * 0.18 : deltaX * 0.95;
      setSwipeDragOffset(offset);
    }
  };

  const handleTouchEnd = () => {
    if (isInsideConversation) return;

    if (isHorizontalSwipeRef.current === true && touchStartXRef.current !== null) {
      const threshold = 45; // Smooth natural threshold
      const elapsed = Date.now() - touchStartTimeRef.current;
      const velocity = Math.abs(swipeDragOffset) / Math.max(elapsed, 1);
      const currentIndex = MAIN_SWIPE_SECTIONS.indexOf(currentTab);

      if ((Math.abs(swipeDragOffset) > threshold || velocity > 0.22) && currentIndex !== -1) {
        if (swipeDragOffset < 0 && currentIndex < MAIN_SWIPE_SECTIONS.length - 1) {
          // Swipe Left -> Next Section
          onTabChange(MAIN_SWIPE_SECTIONS[currentIndex + 1]);
        } else if (swipeDragOffset > 0 && currentIndex > 0) {
          // Swipe Right -> Previous Section
          onTabChange(MAIN_SWIPE_SECTIONS[currentIndex - 1]);
        }
      }
    }

    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
  };

  const handleTouchCancel = () => {
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
  };

  const handleRoleChange = (role: UserRole) => {
    const users = ChurchDataStore.getUsers();
    const targetUser = users.find(u => u.role === role) || users[0];
    ChurchDataStore.setCurrentUser(targetUser.id);
    setCurrentUser(targetUser);
    setIsRolePickerOpen(false);
  };

  const navSections = [
    {
      title: 'Community',
      items: [
        { id: 'feed', label: 'Community Feed', icon: Sparkles },
        { 
          id: 'fellowship', 
          label: 'Fellowship', 
          icon: Users,
          badge: (unreadGroupsCount + unreadDirectCount) > 0 ? ((unreadGroupsCount + unreadDirectCount) > 99 ? '99+' : String(unreadGroupsCount + unreadDirectCount)) : undefined,
          isCountBadge: true
        },
      ]
    },
    {
      title: 'Spiritual Life',
      items: [
        { id: 'bible', label: 'Bible', icon: BookOpen },
        { id: 'stories', label: 'Bible Stories', icon: BookMarked },
      ]
    },
    {
      title: 'Church Life',
      items: [
        { id: 'events', label: 'Events & Calendar', icon: Calendar },
        { id: 'bjc-ai', label: 'BJC AI Assistant', icon: Compass },
        { id: 'ministries', label: 'Ministries', icon: Shield },
      ]
    },
    {
      title: 'Account',
      items: [
        { id: 'profile', label: 'Profile & Settings', icon: User },
        { id: 'web-push', label: 'Push Notifications', icon: Bell },
        { id: 'public-website', label: 'Public Church Site', icon: ExternalLink },
      ]
    }
  ];

  const navItems = navSections.flatMap(s => s.items);

  const isSuperAdmin = AdminService.isSuperAdmin(currentUser);
  const canAccessAdmin = AdminService.canAccessAdminDashboard(currentUser);

  return (
    <div className="min-h-screen bg-[#F6F3EE] dark:bg-[#0B0D12] flex flex-col md:flex-row text-stone-800 dark:text-stone-100 transition-colors duration-200">
      
      {/* ============================================================== */}
      {/* DESKTOP SIDEBAR NAVIGATION */}
      {/* ============================================================== */}
      <aside className="hidden md:flex flex-col w-64 lg:w-68 bg-[#FAF8F5] dark:bg-[#111319] border-r border-stone-200/70 dark:border-white/[0.08] shrink-0 sticky top-0 h-screen z-30">
        
        {/* Church Brand Header with Crest & 3-line Title */}
        <div className="p-4 border-b border-slate-100 dark:border-slate-800/80">
          <div className="flex items-center gap-3 cursor-pointer" onClick={() => onTabChange('feed')}>
            <img 
              src="/icons/church-seal-gold.png" 
              alt="Beholding Jesus Church" 
              className="w-10 h-10 object-contain drop-shadow-sm shrink-0" 
            />
            <div>
              <h1 className="font-serif font-bold text-sm lg:text-base leading-tight tracking-wider text-[#1e293b] dark:text-white uppercase">
                Beholding Jesus
              </h1>
              <div className="text-[10px] tracking-[0.25em] font-semibold text-slate-400 dark:text-slate-500 uppercase leading-tight">
                Church
              </div>
              <div className="text-[9px] font-bold tracking-wider text-gold dark:text-gold-300 uppercase leading-tight mt-0.5">
                {CHURCH_INFO.primaryMotto}
              </div>
            </div>
          </div>
        </div>

        {/* Navigation Links Grouped Semantically */}
        <nav className="flex-1 px-3 py-3 space-y-4 overflow-y-auto">
          {navSections.map(section => (
            <div key={section.title} className="space-y-1">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500">
                {section.title}
              </div>
              {section.items.map(item => {
                const Icon = item.icon;
                const isActive = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    onClick={() => {
                      onTabChange(item.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3.5 py-2.5 rounded-xl text-xs sm:text-[13.5px] font-medium transition-all duration-150 group relative cursor-pointer active:scale-[0.98] ${
                      isActive 
                        ? 'bg-[#2563EB] text-white shadow-md shadow-blue-600/25 font-semibold' 
                        : 'text-slate-600 dark:text-slate-300 hover:bg-stone-200/60 dark:hover:bg-white/[0.06] hover:text-slate-900 dark:hover:text-white'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className={`w-4 h-4 transition-transform duration-150 group-hover:scale-105 ${isActive ? 'text-white' : 'text-slate-400 dark:text-slate-400 group-hover:text-[#60A5FA]'}`} />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full transition-transform group-hover:scale-105 ${
                        (item as any).isCountBadge
                          ? (isActive ? 'bg-white text-[#2563EB] font-black' : 'bg-[#2563EB] text-white font-bold')
                          : isActive 
                            ? 'bg-white/20 text-white text-[9px] uppercase' 
                            : 'bg-gold-50 dark:bg-white/[0.08] text-gold-dark dark:text-[#DDA74F] border border-gold/30 text-[9px] uppercase'
                      }`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          ))}

          {/* Admin Console Entry (Strictly guarded by RBAC) */}
          {canAccessAdmin && (
            <div className="pt-2 border-t border-slate-200/60 dark:border-slate-800/80">
              <div className="px-3 pb-1 text-[10px] font-bold uppercase tracking-wider text-amber-600 dark:text-amber-500">
                Administration
              </div>
              <button
                onClick={() => onTabChange('admin')}
                className={`w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium transition-all ${
                  currentTab === 'admin'
                    ? 'bg-[#1e293b] dark:bg-slate-800 text-white shadow-soft font-semibold'
                    : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800/60 hover:text-slate-900'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Shield className="w-4 h-4 text-amber-500" />
                  <span>Admin Console</span>
                </div>
                <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                  isSuperAdmin 
                    ? 'bg-purple-600 text-white shadow-xs' 
                    : 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                }`}>
                  {isSuperAdmin ? 'Super Admin' : 'Admin'}
                </span>
              </button>

              {canAccessAdmin && (
                <a
                  href="/admin.html"
                  className="mt-1.5 w-full flex items-center justify-between px-3.5 py-2 rounded-xl text-xs font-semibold text-[#8C5858] dark:text-[#E8DBD4] bg-[#F8F3F0] dark:bg-slate-800/80 border border-[#EBDCD5] dark:border-slate-700 hover:bg-[#F0E6E1] dark:hover:bg-slate-700 transition-all"
                  title="Open Dedicated Admin Dashboard (admin.bjcchurch.com)"
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                    <span>Dedicated Admin Site</span>
                  </div>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              )}
            </div>
          )}
        </nav>

        {/* Inspirational Psalm 46:10 Sidebar Card (Exact Match to Screenshot) */}
        <div className="mx-3 mb-2 rounded-2xl overflow-hidden shadow-sm relative group cursor-pointer border border-slate-200/80 dark:border-slate-800">
          <img 
            src="/images/sidebar-psalm-card.png" 
            alt="Be still, and know that I am God - Psalm 46:10" 
            className="w-full h-auto object-cover transition-transform duration-300 group-hover:scale-105" 
          />
        </div>

        {/* User Profile Bar (Exact Match: Avatar with green dot + Name + Active • Member + ChevronDown) */}
        <div className="p-2 border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 mx-3 mb-3 rounded-2xl border border-slate-200/80 dark:border-slate-800 shadow-sm">
          <div className="relative">
            <button
              onClick={() => setIsRolePickerOpen(!isRolePickerOpen)}
              className="w-full flex items-center justify-between p-1 rounded-xl hover:bg-slate-50 dark:hover:bg-slate-800 transition text-left"
            >
              <div className="flex items-center gap-2.5 overflow-hidden">
                <div className="relative shrink-0">
                  <img 
                    src={currentUser.avatar || '/icons/church-logo.png'} 
                    alt={currentUser.name} 
                    className="w-9 h-9 rounded-full object-cover shadow-sm border border-slate-200 dark:border-slate-700" 
                  />
                  <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-500 border-2 border-white dark:border-slate-900"></span>
                </div>
                <div className="truncate">
                  <div className="text-xs font-bold text-slate-900 dark:text-white truncate">
                    {currentUser.name}
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400 font-medium flex items-center gap-1.5 truncate">
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                    <span>{currentUser.roleTitle}</span>
                  </div>
                </div>
              </div>
              <ChevronDown className="w-4 h-4 text-slate-400 shrink-0" />
            </button>

            {/* Role dropdown switcher & Authentication controls */}
            {isRolePickerOpen && (
              <div className="absolute bottom-full left-0 right-0 mb-2 p-3 bg-white dark:bg-slate-800 rounded-2xl shadow-elevated border border-slate-200 dark:border-slate-700 z-50 text-xs space-y-2.5">
                <div className="px-1 py-0.5 font-semibold text-slate-400 dark:text-slate-400 uppercase tracking-wider text-[10px] flex items-center justify-between border-b border-slate-100 dark:border-slate-700/60 pb-1.5">
                  <span>Current Account</span>
                  <Sparkles className="w-3 h-3 text-gold" />
                </div>

                {/* Authenticated Account Info Box */}
                <div className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-700/40 border border-slate-100 dark:border-slate-700/50 space-y-1">
                  <div className="font-bold text-slate-900 dark:text-white text-xs leading-tight">
                    {currentUser.name}
                  </div>
                  <div className="text-[11px] text-gold font-medium">
                    @{currentUser.username || 'member'} • {currentUser.roleTitle}
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">
                    {currentUser.email}
                  </div>
                </div>

                {/* Profile Shortcut */}
                <button
                  onClick={() => { onTabChange('profile'); setIsRolePickerOpen(false); }}
                  className="w-full flex items-center justify-between p-2 rounded-xl bg-slate-50 dark:bg-slate-700/50 hover:bg-gold/10 text-slate-800 dark:text-white transition font-medium"
                >
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-3.5 h-3.5 text-gold" />
                    <span>View Member Profile</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
                </button>

                {/* Auth Actions: Register & Sign In / Sign Out */}
                <div className="pt-2 border-t border-slate-100 dark:border-slate-700/60 space-y-1">
                  <button
                    onClick={() => {
                      setIsRolePickerOpen(false);
                      setAuthModalTab('register');
                      setIsAuthModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2 p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition text-[11px] font-semibold"
                  >
                    <UserPlus className="w-3.5 h-3.5 text-emerald-500" />
                    <span>Register New Member</span>
                  </button>

                  <button
                    onClick={() => {
                      setIsRolePickerOpen(false);
                      window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                      document.documentElement.scrollTop = 0;
                      document.body.scrollTop = 0;
                      setAuthModalTab('login');
                      setIsAuthModalOpen(true);
                    }}
                    className="w-full flex items-center gap-2 p-1.5 rounded-lg text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-700/60 transition text-[11px] font-semibold"
                  >
                    <LogIn className="w-3.5 h-3.5 text-gold" />
                    <span>Switch / Sign In Account</span>
                  </button>

                  <button
                    onClick={handleLogout}
                    className="w-full flex items-center gap-2 p-1.5 rounded-lg text-rose-600 dark:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-950/40 transition text-[11px] font-semibold"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        </div>

      </aside>

      {/* ============================================================== */}
      {/* MAIN VIEWPORT */}
      {/* ============================================================== */}
      <div className="flex-1 flex flex-col min-w-0">
        
        {/* Top Header Bar (Facebook-inspired BJC Dark Header on Feed) */}
        {currentTab === 'feed' && (
          <header className="sticky top-0 z-20 bg-[#FAF8F5]/95 dark:bg-[#111319]/95 backdrop-blur-xl border-b border-stone-200/80 dark:border-white/[0.08] px-3 sm:px-5 h-14 sm:h-16 flex items-center justify-between gap-2 shadow-sm">
            
            {/* Left: Mobile toggle + BJC Logo */}
            <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
              <button
                onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
                className="md:hidden p-1.5 rounded-xl hover:bg-stone-200/60 dark:hover:bg-white/[0.08] text-stone-700 dark:text-slate-200 transition shrink-0"
                aria-label="Toggle Navigation"
              >
                {isMobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5 stroke-[2]" />}
              </button>

              <button
                type="button"
                onClick={() => onTabChange('public-website')}
                className="flex items-center gap-2 cursor-pointer group text-left min-w-0"
                title="Church Home"
              >
                <div className="w-8 h-8 sm:w-9 sm:h-9 rounded-full p-0.5 bg-gradient-to-tr from-[#C5A46D] to-amber-200 shadow-sm shrink-0 group-hover:scale-105 transition-transform">
                  <img src="/icons/church-logo.png" alt="BJC" className="w-full h-full rounded-full object-cover bg-white" />
                </div>
                <div className="flex flex-col min-w-0">
                  <span className="font-serif font-black text-[11px] sm:text-sm tracking-wide sm:tracking-wider text-slate-900 dark:text-white truncate">
                    BEHOLDING JESUS
                  </span>
                  <span className="text-[8.5px] sm:text-[9.5px] text-[#B8924A] dark:text-[#DDA74F] font-semibold tracking-[0.14em] sm:tracking-[0.18em] uppercase truncate">
                    CHURCH • CAVITE
                  </span>
                </div>
              </button>
            </div>

            {/* Center: Facebook-Style Header Nav Strip (Desktop md+) */}
            <nav className="hidden md:flex items-center justify-center gap-1 lg:gap-2 h-full" aria-label="Feed Quick Navigation">
              {[
                { id: 'feed', label: 'Home', icon: Home, badge: 0 },
                { id: 'fellowship', label: 'Groups', icon: Users, badge: unreadGroupsCount },
                { id: 'events', label: 'Events', icon: Calendar, badge: 0 },
                { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadDirectCount }
              ].map((navItem) => {
                const NavIcon = navItem.icon;
                const active = currentTab === navItem.id;
                return (
                  <button
                    key={navItem.id}
                    type="button"
                    onClick={() => onTabChange(navItem.id)}
                    className={`relative h-full px-4 lg:px-5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                      active
                        ? 'text-[#3B82F6]'
                        : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                    }`}
                  >
                    <div className="relative">
                      <NavIcon className={`w-5 h-5 ${active ? 'text-[#3B82F6]' : ''}`} />
                      {navItem.badge > 0 && (
                        <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                          {navItem.badge > 99 ? '99+' : navItem.badge}
                        </span>
                      )}
                    </div>
                    <span className="hidden lg:inline">{navItem.label}</span>
                    {active && (
                      <span className="absolute bottom-0 left-2 right-2 h-[3px] rounded-t-full bg-[#3B82F6]" />
                    )}
                  </button>
                );
              })}

              {/* Center Notifications Button */}
              <button
                type="button"
                onClick={() => {
                  const nextState = !isNotifOpen;
                  setIsNotifOpen(nextState);
                  if (nextState && unreadNotifCount > 0) {
                    ChurchDataStore.markAllNotificationsRead();
                    setNotifications(ChurchDataStore.getNotifications());
                  }
                }}
                className={`relative h-full px-4 lg:px-5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
                  isNotifOpen
                    ? 'text-[#3B82F6]'
                    : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
                }`}
              >
                <div className="relative">
                  <Bell className="w-5 h-5" />
                  {unreadNotifCount > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                      {unreadNotifCount > 99 ? '99+' : unreadNotifCount}
                    </span>
                  )}
                </div>
                <span className="hidden lg:inline">Notifications</span>
              </button>
            </nav>

            {/* Right Controls: Search Input Pill (lg+), Search icon (<lg), Theme, Mobile Bell, Avatar */}
            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
              <div className="hidden xl:flex items-center bg-stone-100 dark:bg-[#181B24] border border-stone-200/90 dark:border-white/[0.08] rounded-full px-3 py-1.5 w-52 focus-within:border-[#3B82F6]/60 transition-colors">
                <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 mr-2" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => {
                    const val = e.target.value;
                    setSearchQuery(val);
                    window.dispatchEvent(new CustomEvent('bjc_feed_search', { detail: { query: val } }));
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && searchQuery.trim()) {
                      setIsSearchOpen(true);
                    }
                  }}
                  placeholder="Search in Beholding Jesus..."
                  className="bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none w-full"
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchQuery('');
                      window.dispatchEvent(new CustomEvent('bjc_feed_search', { detail: { query: '' } }));
                    }}
                    className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white ml-1 cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3 h-3" />
                  </button>
                )}
              </div>

              {/* Search Modal Trigger Button (mobile & compact desktops) */}
              <button
                onClick={() => setIsSearchOpen(true)}
                className="xl:hidden w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] transition cursor-pointer"
                title="Search"
                aria-label="Search"
              >
                <Search className="w-4 h-4 stroke-[2]" />
              </button>

              {/* Dark/Light Mode Button */}
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] transition cursor-pointer"
                title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label="Toggle theme"
              >
                {isDarkMode ? <Sun className="w-4 h-4 text-amber-400 stroke-[2]" /> : <Moon className="w-4 h-4 stroke-[2]" />}
              </button>

              {/* Mobile Notifications Bell */}
              <button
                onClick={() => {
                  const nextState = !isNotifOpen;
                  setIsNotifOpen(nextState);
                  if (nextState && unreadNotifCount > 0) {
                    ChurchDataStore.markAllNotificationsRead();
                    setNotifications(ChurchDataStore.getNotifications());
                  }
                }}
                className="md:hidden w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] relative transition cursor-pointer"
                title="Notifications"
                aria-label="Notifications"
              >
                <Bell className="w-4 h-4 stroke-[2]" />
                {unreadNotifCount > 0 && (
                  <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
                    {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
                  </span>
                )}
              </button>

              {/* Notifications Popover */}
              {isNotifOpen && (
                <div className="fixed sm:absolute right-3 sm:right-0 top-15 sm:top-full sm:mt-2 w-[calc(100vw-24px)] sm:w-96 bg-white dark:bg-[#16181F] rounded-2xl shadow-2xl border border-slate-200 dark:border-white/[0.1] p-4 z-50">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-white/[0.08]">
                    <div className="font-semibold text-sm text-slate-900 dark:text-white">Notifications</div>
                    <div className="flex items-center gap-3">
                      {unreadNotifCount > 0 && (
                        <button
                          onClick={() => {
                            ChurchDataStore.markAllNotificationsRead();
                            setNotifications(ChurchDataStore.getNotifications());
                          }}
                          className="text-xs text-[#3B82F6] hover:underline cursor-pointer"
                        >
                          Mark all read
                        </button>
                      )}
                      {notifications.length > 0 && (
                        <button
                          onClick={() => {
                            ChurchDataStore.clearNotifications();
                            setNotifications([]);
                          }}
                          className="text-xs text-slate-400 hover:text-rose-500 transition cursor-pointer"
                        >
                          Clear
                        </button>
                      )}
                      <button
                        onClick={() => setIsNotifOpen(false)}
                        className="text-slate-400 hover:text-white p-1"
                        aria-label="Close notifications"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                  {notifications.length === 0 ? (
                    <div className="py-8 text-center text-xs text-slate-400">
                      No notifications right now.
                    </div>
                  ) : (
                    <div className="divide-y divide-slate-100 dark:divide-white/[0.06] max-h-72 overflow-y-auto">
                      {notifications.map(n => (
                        <div 
                          key={n.id} 
                          onClick={() => {
                            ChurchDataStore.markNotificationRead(n.id);
                            setNotifications(ChurchDataStore.getNotifications());
                            if (n.linkRoute) onTabChange(n.linkRoute);
                            setIsNotifOpen(false);
                          }}
                          className={`py-3 px-2 rounded-lg cursor-pointer transition ${n.isRead ? 'opacity-70' : 'bg-blue-500/10'}`}
                        >
                          <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between">
                            <span>{n.title}</span>
                            {!n.isRead && <span className="w-1.5 h-1.5 rounded-full bg-[#3B82F6]"></span>}
                          </div>
                          <p className="text-xs text-slate-600 dark:text-slate-400 mt-1">{n.message}</p>
                        </div>
                      ))}
                    </div>
                  )}

                  {/* Web Push Quick Action Footer */}
                  <div className="mt-3 pt-3 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between text-xs">
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
                      <Bell className="w-3.5 h-3.5 text-[#DDA74F]" />
                      <span>Lock screen alerts</span>
                    </div>
                    <button
                      onClick={() => {
                        setIsNotifOpen(false);
                        onTabChange('web-push');
                      }}
                      className="text-[11px] font-bold text-[#DDA74F] hover:underline flex items-center gap-1 cursor-pointer"
                    >
                      Web Push Settings →
                    </button>
                  </div>
                </div>
              )}

              {/* Profile Avatar on Far Right */}
              <button
                onClick={() => onTabChange('profile')}
                className="w-9 h-9 rounded-full overflow-hidden border border-stone-300 dark:border-white/20 shadow-2xs shrink-0 hover:ring-2 hover:ring-[#3B82F6]/50 transition cursor-pointer"
                title={`${currentUser.name} (${currentUser.roleTitle})`}
              >
                <img 
                  src={currentUser.avatar || '/icons/church-logo.png'} 
                  alt={currentUser.name} 
                  className="w-full h-full object-cover" 
                />
              </button>
            </div>
          </header>
        )}

        {/* Mobile Dropdown Drawer */}
        {isMobileMenuOpen && (
          <div className="md:hidden bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800 px-4 py-3 space-y-1">
            {navItems.map(item => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    onTabChange(item.id);
                    setIsMobileMenuOpen(false);
                  }}
                  className={`w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium ${
                    currentTab === item.id 
                      ? 'bg-[#1e293b] text-white font-semibold' 
                      : 'text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800'
                  }`}
                >
                  <div className="flex items-center gap-3">
                    <Icon className="w-4 h-4" />
                    <span>{item.label}</span>
                  </div>
                  {item.badge && (
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-gold/20 text-gold-dark font-bold">
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
            {canAccessAdmin && (
              <>
                <button
                  onClick={() => {
                    onTabChange('admin');
                    setIsMobileMenuOpen(false);
                  }}
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-sm font-medium text-amber-600 dark:text-amber-400"
                >
                  <div className="flex items-center gap-3">
                    <Shield className="w-4 h-4" />
                    <span>Admin Console</span>
                  </div>
                  <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                    isSuperAdmin ? 'bg-purple-600 text-white' : 'bg-amber-500/20 text-amber-700'
                  }`}>
                    {isSuperAdmin ? 'Super Admin' : 'Admin'}
                  </span>
                </button>

                <a
                  href="/admin.html"
                  className="w-full flex items-center justify-between px-3 py-2 rounded-lg text-xs font-semibold text-[#8C5858] bg-[#F8F3F0] dark:bg-slate-800/80 border border-[#EBDCD5] dark:border-slate-700"
                >
                  <span className="flex items-center gap-2">
                    <Sparkles className="w-3.5 h-3.5 text-purple-600" />
                    <span>Dedicated Admin Site</span>
                  </span>
                  <ExternalLink className="w-3.5 h-3.5" />
                </a>
              </>
            )}

            {/* Mobile Sanctuary Info & Sign Out */}
            <div className="pt-2 mt-2 border-t border-slate-100 dark:border-slate-800 space-y-2">
              <a
                href={CHURCH_INFO.googleMapsUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="p-3 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-800 flex items-center justify-between text-xs"
              >
                <div className="space-y-0.5">
                  <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                    <MapPin className="w-3.5 h-3.5 text-gold" />
                    <span>Church Sanctuary</span>
                  </div>
                  <div className="text-[11px] text-slate-500 line-clamp-1">{CHURCH_INFO.shortAddress}</div>
                </div>
                <ExternalLink className="w-4 h-4 text-slate-400" />
              </a>

              <button
                onClick={handleLogout}
                className="w-full flex items-center justify-between p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold"
              >
                <div className="flex items-center gap-2">
                  <LogOut className="w-4 h-4" />
                  <span>Sign Out (@{currentUser.username || 'member'})</span>
                </div>
              </button>
            </div>
          </div>
        )}

        {/* Global Search Modal */}
        {isSearchOpen && (
          <div className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-start justify-center pt-16 px-4">
            <div className="w-full max-w-lg bg-white dark:bg-slate-900 rounded-2xl shadow-elevated border border-slate-200 dark:border-slate-800 overflow-hidden">
              <div className="p-4 border-b border-slate-100 dark:border-slate-800 flex items-center gap-3">
                <Search className="w-5 h-5 text-slate-400" />
                <input
                  type="text"
                  placeholder="Search Bible verses, songs, vocal keys, events..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  autoFocus
                  className="flex-1 bg-transparent border-none outline-none text-sm text-slate-900 dark:text-white placeholder:text-slate-400"
                />
                <button 
                  onClick={() => setIsSearchOpen(false)}
                  className="p-1 rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-400"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="p-3 text-xs text-slate-500 space-y-2">
                <div className="font-semibold text-slate-400 uppercase text-[10px] tracking-wider px-2">Quick Shortcuts</div>
                <div className="grid grid-cols-2 gap-2">
                  <button 
                    onClick={() => { onTabChange('bible'); setIsSearchOpen(false); }}
                    className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-left flex items-center gap-2"
                  >
                    <BookOpen className="w-4 h-4 text-emerald-500" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Bible Reader</div>
                      <div className="text-[10px]">Read Scripture</div>
                    </div>
                  </button>
                  <button 
                    onClick={() => { onTabChange('events'); setIsSearchOpen(false); }}
                    className="p-2.5 rounded-xl border border-slate-100 dark:border-slate-800 hover:bg-slate-50 dark:hover:bg-slate-800 text-left flex items-center gap-2 cursor-pointer"
                  >
                    <Calendar className="w-4 h-4 text-gold" />
                    <div>
                      <div className="font-semibold text-slate-900 dark:text-white">Church Events</div>
                      <div className="text-[10px]">Calendar & Schedule</div>
                    </div>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Main Content Area */}
        <main 
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          style={
            isSwipingDrag
              ? {
                  transform: `translate3d(${swipeDragOffset}px, 0, 0)`,
                  transition: 'none',
                  willChange: 'transform'
                }
              : undefined
          }
          className={`flex-1 overflow-x-hidden ${isInsideConversation ? 'pb-0' : (currentTab === 'home' || currentTab === 'feed' ? 'pb-28 md:pb-6' : 'pb-24 md:pb-0')}`}
        >
          <div 
            key={currentTab} 
            className={
              slideDirection === 'right' 
                ? 'animate-slide-in-right' 
                : slideDirection === 'left' 
                ? 'animate-slide-in-left' 
                : 'animate-fade-in'
            }
          >
            {children}
          </div>
        </main>

        {/* ============================================================== */}
        {/* MOBILE FLOATING PILL ISLAND NAVIGATION BAR (5 Clean Items)     */}
        {/* ============================================================== */}
        <nav 
          aria-label="Mobile Navigation"
          className={`fixed ${currentTab === 'bible' ? 'bottom-0 left-0 right-0 w-full' : 'bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 w-[calc(100%-12px)] max-w-[500px]'} z-35 md:hidden select-none transition-all duration-300 ease-in-out ${
            !isBottomNavHidden 
              ? 'translate-y-0 opacity-100 pointer-events-auto' 
              : 'translate-y-36 opacity-0 pointer-events-none'
          }`}
        >
          <div className={`relative flex items-center justify-between px-2 py-1.5 sm:py-2 ${
            currentTab === 'bible' 
              ? 'rounded-none bg-[#121214]/96 border-t border-neutral-800/80 shadow-[0_-4px_20px_rgba(0,0,0,0.5)]' 
              : 'rounded-[28px] bg-[#12131A]/95 dark:bg-[#0A0C14]/96 border border-white/20 dark:border-[#C5A46D]/40 shadow-[0_16px_50px_rgba(0,0,0,0.65)] ring-1 ring-white/10'
          } backdrop-blur-2xl gap-1 overflow-x-auto scrollbar-none no-scrollbar`}>
            {([
              { id: 'feed', label: 'Feed', icon: Sparkles },
              { 
                id: 'fellowship', 
                label: 'Fellowship', 
                icon: Users,
                badge: (unreadGroupsCount + unreadDirectCount) > 0 ? ((unreadGroupsCount + unreadDirectCount) > 99 ? '99+' : String(unreadGroupsCount + unreadDirectCount)) : undefined
              },
              { id: 'bible', label: 'Bible', icon: BookOpen },
              { 
                id: 'more', 
                label: 'More', 
                icon: Menu,
                badge: unreadNotifCount > 0 ? '•' : undefined
              }
            ] as Array<{ id: string; label: string; icon: any; badge?: string }>).map(item => {
              const Icon = item.icon;
              const isMore = item.id === 'more';
              const isActive = !isMore && (
                currentTab === item.id || 
                (item.id === 'fellowship' && currentTab === 'community')
              );

              return (
                <button
                  key={item.id}
                  onClick={() => {
                    if (isMore) {
                      setIsMoreDrawerOpen(true);
                    } else {
                      onTabChange(item.id);
                      window.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center min-w-[54px] flex-1 py-1.5 px-1 ${currentTab === 'bible' ? 'rounded-xl' : 'rounded-[20px]'} transition-all duration-300 cursor-pointer active:scale-95 shrink-0 group ${
                    isActive 
                      ? (currentTab === 'bible' ? 'text-white font-bold' : 'bg-white/20 dark:bg-gradient-to-b dark:from-[#C5A46D]/30 dark:to-[#9E7C44]/20 text-white dark:text-[#E8D4A8] border border-white/25 dark:border-[#C5A46D]/50 shadow-[0_3px_14px_rgba(197,164,109,0.25)]')
                      : 'text-stone-400 hover:text-white dark:text-stone-400 dark:hover:text-stone-200 hover:bg-white/5 border border-transparent'
                  }`}
                  aria-label={item.label}
                  title={item.label}
                >
                  <div className="relative flex items-center justify-center">
                    <Icon className={`w-5 h-5 transition-all duration-300 ${isActive ? 'stroke-[2.4] scale-110 drop-shadow-[0_2px_8px_rgba(197,164,109,0.35)]' : 'stroke-[1.8] group-hover:scale-105'}`} />
                    {item.badge && (
                      <span className="absolute -top-1 -right-2 min-w-[17px] h-[17px] px-1 rounded-full bg-gradient-to-r from-amber-500 to-amber-600 text-slate-950 font-black text-[9.5px] flex items-center justify-center shadow-md shadow-amber-500/40 ring-1.5 ring-[#12131A] animate-pulse">
                        {item.badge}
                      </span>
                    )}
                  </div>
                  <span className={`text-[10px] sm:text-[11px] mt-1 tracking-tight transition-colors whitespace-nowrap leading-tight ${
                    isActive ? 'font-bold text-white dark:text-[#E8D4A8]' : 'font-medium text-stone-400 dark:text-stone-400 group-hover:text-stone-200'
                  }`}>
                    {item.label}
                  </span>
                </button>
              );
            })}
          </div>
        </nav>

        {/* Mobile Slide-Up "More" Sheet / Drawer */}
        {isMoreDrawerOpen && (
          <div className="md:hidden fixed inset-0 z-50 flex flex-col justify-end">
            {/* Backdrop */}
            <div 
              className="fixed inset-0 bg-black/60 backdrop-blur-xs transition-opacity animate-fade-in"
              onClick={() => setIsMoreDrawerOpen(false)}
            />

            {/* Bottom Sheet Modal */}
            <div className="relative w-full max-h-[85vh] bg-[#FAF8F5] dark:bg-slate-900 rounded-t-[28px] border-t border-stone-200/80 dark:border-slate-800 shadow-2xl p-5 overflow-y-auto z-10 animate-slide-in-up">
              {/* Top Grab Handle */}
              <div className="w-12 h-1.5 bg-stone-300 dark:bg-slate-700 rounded-full mx-auto mb-4" />

              {/* User Header Profile Card */}
              <div className="flex items-center justify-between pb-4 mb-4 border-b border-stone-200/70 dark:border-slate-800">
                <div 
                  className="flex items-center gap-3 cursor-pointer"
                  onClick={() => {
                    onTabChange('profile');
                    setIsMoreDrawerOpen(false);
                  }}
                >
                  <img 
                    src={currentUser.avatar || '/icons/church-logo.png'} 
                    alt={currentUser.name} 
                    className="w-12 h-12 rounded-full object-cover border-2 border-gold/40 shadow-sm"
                  />
                  <div>
                    <div className="font-bold text-sm text-slate-900 dark:text-white leading-tight">
                      {currentUser.name}
                    </div>
                    <div className="text-xs text-slate-500 dark:text-slate-400">
                      @{currentUser.username || 'member'} • <span className="text-gold font-semibold">{currentUser.roleTitle}</span>
                    </div>
                  </div>
                </div>
                <button 
                  onClick={() => setIsMoreDrawerOpen(false)}
                  className="p-2 rounded-full hover:bg-stone-200/60 dark:hover:bg-slate-800 text-slate-500 dark:text-slate-400"
                  aria-label="Close"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Grid of Secondary Modules */}
              <div className="space-y-4">
                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                    Spiritual Life
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {[
                      { id: 'stories', label: 'Bible Stories', icon: BookMarked, color: 'text-emerald-500' },
                      { id: 'bible', label: 'Bible Study', icon: BookOpen, color: 'text-amber-500' },
                    ].map(m => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          onClick={() => {
                            onTabChange(m.id);
                            setIsMoreDrawerOpen(false);
                          }}
                          className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all ${
                            currentTab === m.id
                              ? 'bg-gold/15 border-gold text-slate-900 dark:text-white font-bold'
                              : 'bg-white dark:bg-slate-800/80 border-stone-200/60 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-gold/40'
                          }`}
                        >
                          <Icon className={`w-5 h-5 mb-1.5 ${m.color}`} />
                          <span className="text-xs text-center leading-tight">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                    Church Life & Ministries
                  </div>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { id: 'events', label: 'Events', icon: Calendar, color: 'text-sky-500' },
                      { id: 'bjc-ai', label: 'BJC AI Studio', icon: Compass, color: 'text-gold' },
                      { id: 'ministries', label: 'Ministries', icon: Shield, color: 'text-purple-500' },
                    ].map(m => {
                      const Icon = m.icon;
                      return (
                        <button
                          key={m.id}
                          onClick={() => {
                            onTabChange(m.id);
                            setIsMoreDrawerOpen(false);
                          }}
                          className={`flex flex-col items-center justify-center p-3 rounded-2xl border transition-all ${
                            currentTab === m.id
                              ? 'bg-gold/15 border-gold text-slate-900 dark:text-white font-bold'
                              : 'bg-white dark:bg-slate-800/80 border-stone-200/60 dark:border-slate-800 text-slate-700 dark:text-slate-300 hover:border-gold/40'
                          }`}
                        >
                          <Icon className={`w-5 h-5 mb-1.5 ${m.color}`} />
                          <span className="text-xs text-center leading-tight">{m.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div>
                  <div className="text-[10px] font-bold uppercase tracking-wider text-slate-400 dark:text-slate-500 mb-2">
                    Account & Links
                  </div>
                  <div className="space-y-1.5">
                    <button
                      onClick={() => {
                        onTabChange('profile');
                        setIsMoreDrawerOpen(false);
                      }}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-stone-200/60 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <User className="w-4 h-4 text-slate-500" />
                        <span>Profile & Account Settings</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>

                    <button
                      onClick={() => {
                        onTabChange('public-website');
                        setIsMoreDrawerOpen(false);
                      }}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-stone-200/60 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium"
                    >
                      <div className="flex items-center gap-3">
                        <ExternalLink className="w-4 h-4 text-slate-500" />
                        <span>Public Church Website</span>
                      </div>
                      <ChevronRight className="w-4 h-4 text-slate-400" />
                    </button>

                    {canAccessAdmin && (
                      <button
                        onClick={() => {
                          onTabChange('admin');
                          setIsMoreDrawerOpen(false);
                        }}
                        className="w-full flex items-center justify-between p-3 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-800 dark:text-amber-300 text-xs font-medium"
                      >
                        <div className="flex items-center gap-3">
                          <Shield className="w-4 h-4 text-amber-500" />
                          <span>Admin Console</span>
                        </div>
                        <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                          isSuperAdmin 
                            ? 'bg-purple-600 text-white shadow-xs' 
                            : 'bg-amber-500/20 text-amber-700 dark:text-amber-400 border border-amber-500/30'
                        }`}>
                          {isSuperAdmin ? 'Super Admin' : 'Admin'}
                        </span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Sign Out Button */}
                <div className="pt-2">
                  <button
                    onClick={() => {
                      setIsMoreDrawerOpen(false);
                      handleLogout();
                    }}
                    className="w-full flex items-center justify-center gap-2 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-600 dark:text-rose-400 text-xs font-bold hover:bg-rose-500/20 transition cursor-pointer"
                  >
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out of BJC</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Global Authentication Modal */}
        <AuthModal
          isOpen={isAuthModalOpen}
          onClose={() => setIsAuthModalOpen(false)}
          onAuthSuccess={handleAuthSuccess}
          initialTab={authModalTab}
        />

      </div>
    </div>
  );
};
