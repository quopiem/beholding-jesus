import React, { useState, useEffect, useRef } from 'react';
import { AdminApplicationDialog } from '../components/AdminApplicationDialog';
import { HeaderDialog } from '../components/HeaderDialog';
import { 
  Home, BookOpen, MessageSquare, Users, Music, Calendar, 
  Heart, Shield, Bell, Moon, Sun, Search, Menu, X, 
  Sparkles, CheckCircle2, ChevronRight, ChevronDown, MapPin, ExternalLink, Plus,
  UserPlus, LogIn, LogOut, KeyRound, UserCheck, User, HandHeart, Compass, BookMarked, RefreshCw
} from 'lucide-react';
import { GlobalHeader } from '../components/GlobalHeader';
import { NotificationsModal } from '../components/NotificationsModal';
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
  'app-home',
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
    handleNotifs();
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
  }, [currentUser.id]);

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

  const [showAdminApplication, setShowAdminApplication] = useState(false);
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
  const isFullscreenAi = currentTab === 'bjc-ai';
  const isBibleSection = currentTab === 'bible' || currentTab === 'stories';
  const isFeedSection = currentTab === 'feed';

  const [isMobileViewport, setIsMobileViewport] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth < 768 : false
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onResize = () => {
      setIsMobileViewport(window.innerWidth < 768);
      if (window.innerWidth >= 768) setIsMobileMenuOpen(false);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const hideGlobalHeader =
    isFullscreenAi ||
    isBibleSection ||
    isFeedSection ||
    (isInsideConversation && isMobileViewport);

  // Mobile Floating Navigation Visibility & Independent Viewport Lock
  const mainScrollRef = useRef<HTMLElement | null>(null);
  const [isNavVisible, setIsNavVisible] = useState(true);
  const lastScrollYRef = useRef(0);

  // Lock document root so native mobile rubber-band / pull-to-refresh never moves GlobalHeader
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevHtmlOverscroll = html.style.overscrollBehaviorY;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehaviorY;

    html.style.overflow = 'hidden';
    html.style.overscrollBehaviorY = 'none';
    body.style.overflow = 'hidden';
    body.style.overscrollBehaviorY = 'none';

    return () => {
      html.style.overflow = prevHtmlOverflow;
      html.style.overscrollBehaviorY = prevHtmlOverscroll;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehaviorY = prevBodyOverscroll;
    };
  }, []);

  useEffect(() => {
    const scrollEl = mainScrollRef.current;
    if (!scrollEl) return;

    let ticking = false;

    const handleScroll = () => {
      if (!ticking) {
        window.requestAnimationFrame(() => {
          const currentScrollY = scrollEl.scrollTop;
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

    const handleScrollTopEvent = (e: Event) => {
      const behavior = (e as CustomEvent<{ behavior?: ScrollBehavior }>).detail?.behavior || 'smooth';
      scrollEl.scrollTo({ top: 0, behavior });
    };

    const handleChildScrollDir = (e: Event) => {
      const visible = (e as CustomEvent<{ visible?: boolean }>).detail?.visible;
      if (typeof visible === 'boolean') {
        setIsNavVisible(visible);
      }
    };

    scrollEl.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('bjc_scroll_top', handleScrollTopEvent);
    window.addEventListener('bjc_scroll_direction', handleChildScrollDir);
    return () => {
      scrollEl.removeEventListener('scroll', handleScroll);
      window.removeEventListener('bjc_scroll_top', handleScrollTopEvent);
      window.removeEventListener('bjc_scroll_direction', handleChildScrollDir);
    };
  }, []);

  // Pull-to-refresh physics isolated strictly to page content (never moves fixed header)
  const canPullRef = useRef<boolean>(false);
  const [pullOffset, setPullOffset] = useState<number>(0);
  const [isPullRefreshing, setIsPullRefreshing] = useState<boolean>(false);
  const pullResetTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // When changing tabs, reveal nav bar cleanly and reset scroll position below GlobalHeader
  useEffect(() => {
    setIsNavVisible(true);
    lastScrollYRef.current = 0;
    setPullOffset(0);
    if (mainScrollRef.current) {
      mainScrollRef.current.scrollTo({ top: 0, behavior: 'instant' as ScrollBehavior });
    }
  }, [currentTab]);

  const isBottomNavHidden = isInsideConversation || isFullscreenAi || !isNavVisible;

  // Instagram-style horizontal swipe navigation + isolated content pull-to-refresh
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

  const canTargetPullRefresh = (target: HTMLElement | null): boolean => {
    const scroller = mainScrollRef.current;
    if (!scroller || scroller.scrollTop > 1) return false;
    let node: HTMLElement | null = target;
    while (node && node !== scroller) {
      if (node.scrollHeight > node.clientHeight + 2 && node.scrollTop > 1) {
        return false;
      }
      node = node.parentElement;
    }
    return true;
  };

  const handleTouchStart = (e: React.TouchEvent) => {
    if (isFullscreenAi || isInsideConversation) {
      canPullRef.current = false;
      return;
    }
    const target = e.target as HTMLElement | null;
    if (target && target.closest('input, textarea, select, [data-no-swipe]')) {
      canPullRef.current = false;
      return;
    }

    touchStartXRef.current = e.touches[0].clientX;
    touchStartYRef.current = e.touches[0].clientY;
    touchStartTimeRef.current = Date.now();
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
    canPullRef.current = canTargetPullRefresh(target);
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (isFullscreenAi || touchStartXRef.current === null || touchStartYRef.current === null) return;

    const currentX = e.touches[0].clientX;
    const currentY = e.touches[0].clientY;
    const deltaX = currentX - touchStartXRef.current;
    const deltaY = currentY - touchStartYRef.current;

    // Detect direction on initial movement
    if (isHorizontalSwipeRef.current === null) {
      const absX = Math.abs(deltaX);
      const absY = Math.abs(deltaY);

      if (absY > 8 && absY >= absX) {
        isHorizontalSwipeRef.current = false;
      } else if (absX > 8 && absX > absY * 1.2) {
        if (isInsideConversation || !MAIN_SWIPE_SECTIONS.includes(currentTab)) {
          isHorizontalSwipeRef.current = false;
          return;
        }
        const scrollable = (e.target as HTMLElement | null)?.closest('.overflow-x-auto, .overflow-x-scroll');
        if (scrollable && scrollable.scrollWidth > scrollable.clientWidth) {
          isHorizontalSwipeRef.current = false;
          return;
        }
        isHorizontalSwipeRef.current = true;
        setIsSwipingDrag(true);
        canPullRef.current = false;
        return;
      } else {
        return;
      }
    }

    if (isHorizontalSwipeRef.current === true) {
      if (isInsideConversation || !MAIN_SWIPE_SECTIONS.includes(currentTab)) return;
      const currentIndex = MAIN_SWIPE_SECTIONS.indexOf(currentTab);
      const isAtFirst = currentIndex === 0 && deltaX > 0;
      const isAtLast = currentIndex === MAIN_SWIPE_SECTIONS.length - 1 && deltaX < 0;

      // Add elastic resistance at endpoints
      const offset = (isAtFirst || isAtLast) ? deltaX * 0.18 : deltaX * 0.95;
      setSwipeDragOffset(offset);
      return;
    }

    // Vertical pull-to-refresh on page content ONLY when at very top of scroll container
    if (canPullRef.current && deltaY > 0 && (!mainScrollRef.current || mainScrollRef.current.scrollTop <= 1)) {
      const damped = Math.min(84, deltaY * 0.45);
      setPullOffset(damped);
    } else if (pullOffset > 0 && deltaY <= 0) {
      setPullOffset(0);
    }
  };

  const handleTouchEnd = () => {
    if (isHorizontalSwipeRef.current === true && touchStartXRef.current !== null && !isInsideConversation) {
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

    if (pullOffset >= 52 && !isPullRefreshing) {
      setIsPullRefreshing(true);
      setPullOffset(44);
      window.dispatchEvent(new CustomEvent('bjc_pull_refresh', { detail: { tab: currentTab } }));
      if (pullResetTimerRef.current) clearTimeout(pullResetTimerRef.current);
      pullResetTimerRef.current = setTimeout(() => {
        setIsPullRefreshing(false);
        setPullOffset(0);
      }, 650);
    } else if (!isPullRefreshing) {
      setPullOffset(0);
    }

    canPullRef.current = false;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
  };

  const handleTouchCancel = () => {
    canPullRef.current = false;
    touchStartXRef.current = null;
    touchStartYRef.current = null;
    isHorizontalSwipeRef.current = null;
    setIsSwipingDrag(false);
    setSwipeDragOffset(0);
    if (!isPullRefreshing) setPullOffset(0);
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
        { id: 'app-home', label: 'Home', icon: Home },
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
    <div className="h-[100dvh] w-full overflow-hidden bg-[#F6F3EE] dark:bg-[#0B0D12] flex flex-col md:flex-row text-stone-800 dark:text-stone-100 transition-colors duration-200">
      
      {/* ============================================================== */}
      {/* DESKTOP SIDEBAR NAVIGATION */}
      {/* ============================================================== */}
      <aside className="hidden md:flex flex-col w-64 lg:w-68 bg-[#FAF8F5] dark:bg-[#111319] border-r border-stone-200/70 dark:border-white/[0.08] shrink-0 h-full z-30">
        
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
      {/* MAIN VIEWPORT (Locked shell + fixed GlobalHeader + independent scroll) */}
      {/* ============================================================== */}
      <div className="flex-1 flex flex-col min-w-0 h-full overflow-hidden relative">
        
        {/* Shared Fixed Global Header Bar (hidden in BJC AI, Bible views, Feed, and active mobile Fellowship conversation) */}
        {!hideGlobalHeader && (
          <GlobalHeader
            currentTab={currentTab}
            onTabChange={onTabChange}
            currentUser={currentUser}
            isDarkMode={isDarkMode}
            onToggleDarkMode={() => setIsDarkMode(!isDarkMode)}
            isMobileMenuOpen={isMobileMenuOpen}
            onToggleMobileMenu={() => {
              const next = !isMobileMenuOpen;
              setIsMobileMenuOpen(next);
              if (next) {
                setIsNotifOpen(false);
                setIsMoreDrawerOpen(false);
              }
            }}
            isNotifOpen={isNotifOpen}
            setIsNotifOpen={(val) => {
              const next = typeof val === 'function' ? val(isNotifOpen) : val;
              setIsNotifOpen(next);
              if (next) {
                setIsMobileMenuOpen(false);
                setIsMoreDrawerOpen(false);
              }
            }}
            unreadNotifCount={unreadNotifCount}
            unreadGroupsCount={unreadGroupsCount}
            unreadDirectCount={unreadDirectCount}
            searchQuery={searchQuery}
            onSearchQueryChange={(val) => {
              setSearchQuery(val);
              window.dispatchEvent(new CustomEvent('bjc_feed_search', { detail: { query: val } }));
            }}
            onOpenSearchModal={() => setIsSearchOpen(true)}
          />
        )}

        <NotificationsModal
          isOpen={isNotifOpen}
          onClose={() => setIsNotifOpen(false)}
          notifications={notifications}
          setNotifications={setNotifications}
          unreadNotifCount={unreadNotifCount}
          onNavigateTab={onTabChange}
        />

        {/* Exact spacer reserving fixed GlobalHeader height (56px mobile / 64px sm+) */}
        {!hideGlobalHeader && <div className="h-14 sm:h-16 shrink-0" aria-hidden="true" />}

        {isMobileMenuOpen && isMobileViewport && (
          <HeaderDialog label="Navigation menu" onClose={() => setIsMobileMenuOpen(false)}>
            <div className="min-h-0 overflow-y-auto overscroll-contain touch-pan-y bg-white dark:bg-[#111319] rounded-2xl px-4 pb-3 space-y-1">
              <div className="sticky top-0 flex items-center justify-between py-2 bg-white dark:bg-[#111319] border-b border-stone-200 dark:border-white/10">
                <span className="font-bold text-sm text-stone-900 dark:text-white">Menu</span>
                <button type="button" aria-label="Close navigation menu" onClick={() => setIsMobileMenuOpen(false)}
                  className="p-2 text-stone-600 dark:text-stone-200">
                  <X className="w-5 h-5" />
                </button>
              </div>
              {navItems.map(item => {
                const Icon = item.icon;
                const active = currentTab === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      onTabChange(item.id);
                      setIsMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-medium transition cursor-pointer ${
                      active
                        ? 'bg-[#2563EB] text-white font-semibold shadow-xs'
                        : 'text-slate-700 dark:text-slate-200 hover:bg-stone-100 dark:hover:bg-white/[0.06]'
                    }`}
                  >
                    <div className="flex items-center gap-3">
                      <Icon className="w-4 h-4 shrink-0" />
                      <span>{item.label}</span>
                    </div>
                    {item.badge && (
                      <span className={`text-[10px] px-2 py-0.5 rounded-full font-bold ${
                        active
                          ? 'bg-white text-[#2563EB]'
                          : 'bg-[#DDA74F]/20 text-[#99793D] dark:text-[#F4C978]'
                      }`}>
                        {item.badge}
                      </span>
                    )}
                  </button>
                );
              })}

              {canAccessAdmin && (
                <div className="pt-2 mt-2 border-t border-stone-200/80 dark:border-white/[0.08] space-y-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      onTabChange('admin');
                      setIsMobileMenuOpen(false);
                    }}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold text-amber-700 dark:text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/25 cursor-pointer"
                  >
                    <div className="flex items-center gap-3">
                      <Shield className="w-4 h-4" />
                      <span>Admin Console</span>
                    </div>
                    <span className={`text-[9px] px-2 py-0.5 rounded font-bold uppercase tracking-wider ${
                      isSuperAdmin ? 'bg-purple-600 text-white' : 'bg-amber-500/20 text-amber-700 dark:text-amber-300'
                    }`}>
                      {isSuperAdmin ? 'Super Admin' : 'Admin'}
                    </span>
                  </button>

                  <a
                    href="/admin.html"
                    onClick={() => setIsMobileMenuOpen(false)}
                    className="w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-xs font-semibold text-[#8C5858] dark:text-[#F4C978] bg-[#F8F3F0] dark:bg-white/[0.05] border border-[#EBDCD5] dark:border-white/[0.1]"
                  >
                    <span className="flex items-center gap-2">
                      <Sparkles className="w-3.5 h-3.5 text-purple-500" />
                      <span>Dedicated Admin Site</span>
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </div>
              )}

              {/* Mobile Sanctuary Info & Sign Out */}
              <div className="pt-2 mt-2 border-t border-stone-200/80 dark:border-white/[0.08] space-y-2 pb-1">
                <a
                  href={CHURCH_INFO.googleMapsUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-3 rounded-xl bg-stone-50 dark:bg-white/[0.04] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-between text-xs"
                >
                  <div className="space-y-0.5">
                    <div className="font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                      <MapPin className="w-3.5 h-3.5 text-[#DDA74F]" />
                      <span>Church Sanctuary</span>
                    </div>
                    <div className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-1">{CHURCH_INFO.shortAddress}</div>
                  </div>
                  <ExternalLink className="w-4 h-4 text-slate-400 shrink-0" />
                </a>

                <button
                  type="button"
                  onClick={() => {
                    setIsMobileMenuOpen(false);
                    handleLogout();
                  }}
                  className="w-full flex items-center justify-between p-2.5 rounded-xl bg-rose-50 dark:bg-rose-950/40 text-rose-600 dark:text-rose-400 text-xs font-semibold cursor-pointer"
                >
                  <div className="flex items-center gap-2">
                    <LogOut className="w-4 h-4" />
                    <span>Sign Out (@{currentUser.username || 'member'})</span>
                  </div>
                </button>
              </div>
            </div>
          </HeaderDialog>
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

        {/* Independent Scrollable Main Content Viewport */}
        <main
          id="bjc-main-scroll"
          ref={mainScrollRef}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          onTouchCancel={handleTouchCancel}
          className={`flex-1 min-h-0 ${
            isFullscreenAi || isBibleSection || (isInsideConversation && isMobileViewport)
              ? 'overflow-hidden pb-0'
              : `overflow-y-auto overflow-x-hidden overscroll-y-contain ${
                  currentTab === 'app-home' || currentTab === 'home' || currentTab === 'feed' ? 'pb-28 md:pb-6' : 'pb-24 md:pb-0'
                }`
          } relative`}
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {/* Pull-to-Refresh Indicator tucked cleanly under the fixed header */}
          {!hideGlobalHeader && (pullOffset > 4 || isPullRefreshing) && (
            <div
              className="pointer-events-none sticky top-2 z-20 flex justify-center h-0 overflow-visible"
              aria-hidden="true"
            >
              <div className="h-9 w-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.12] shadow-lg flex items-center justify-center text-[#3B82F6]">
                <RefreshCw
                  className={`w-4 h-4 ${isPullRefreshing ? 'animate-spin' : ''}`}
                  style={!isPullRefreshing ? { transform: `rotate(${Math.min(360, pullOffset * 4.5)}deg)` } : undefined}
                />
              </div>
            </div>
          )}

          <div
            key={currentTab}
            style={
              !(isFullscreenAi || isBibleSection || isInsideConversation) && (isSwipingDrag || pullOffset > 0)
                ? {
                    transform: `translate3d(${swipeDragOffset}px, ${pullOffset}px, 0)`,
                    transition: isSwipingDrag || (pullOffset > 0 && !isPullRefreshing)
                      ? 'none'
                      : 'transform 220ms cubic-bezier(0.2, 0.8, 0.2, 1)',
                    willChange: 'transform',
                  }
                : undefined
            }
            className={
              isFullscreenAi || isBibleSection || isInsideConversation
                ? 'h-full'
                : slideDirection === 'right'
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
          className={`fixed bottom-3 sm:bottom-5 left-1/2 -translate-x-1/2 w-[calc(100%-12px)] max-w-[500px] z-35 md:hidden select-none transition-all duration-300 ease-in-out ${
            !isBottomNavHidden 
              ? 'translate-y-0 opacity-100 pointer-events-auto' 
              : 'translate-y-36 opacity-0 pointer-events-none'
          }`}
        >
          <div className="relative flex items-center justify-between px-2 py-1.5 sm:py-2 rounded-[28px] bg-[#12131A]/95 dark:bg-[#0A0C14]/96 border border-white/20 dark:border-[#C5A46D]/40 shadow-[0_16px_50px_rgba(0,0,0,0.65)] ring-1 ring-white/10 backdrop-blur-2xl gap-1 overflow-x-auto scrollbar-none no-scrollbar">
            {([
              { id: 'app-home', label: 'Home', icon: Home },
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
                      mainScrollRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
                    }
                  }}
                  className={`relative flex flex-col items-center justify-center min-w-[54px] flex-1 py-1.5 px-1 rounded-[20px] transition-all duration-300 cursor-pointer active:scale-95 shrink-0 group ${
                    isActive 
                      ? 'bg-white/20 dark:bg-gradient-to-b dark:from-[#C5A46D]/30 dark:to-[#9E7C44]/20 text-white dark:text-[#E8D4A8] border border-white/25 dark:border-[#C5A46D]/50 shadow-[0_3px_14px_rgba(197,164,109,0.25)]'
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

        {showAdminApplication && !AdminService.isAdmin(currentUser) && (
          <AdminApplicationDialog key={currentUser.id} user={currentUser} onClose={() => setShowAdminApplication(false)} />
        )}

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

              {!AdminService.isAdmin(currentUser) && !currentUser.isSuspended && (
                <button
                  type="button"
                  aria-haspopup="dialog"
                  onClick={() => {
                    setIsMoreDrawerOpen(false);
                    setShowAdminApplication(true);
                  }}
                  className="mb-4 flex w-full items-center gap-3 rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-sm font-semibold text-amber-900 dark:text-amber-300"
                >
                  <Shield className="w-5 h-5" />
                  Apply for Admin
                  <ChevronRight className="w-4 h-4 ml-auto" />
                </button>
              )}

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
                        setIsMoreDrawerOpen(false);
                        setIsNotifOpen(true);
                      }}
                      className="w-full flex items-center justify-between p-3 rounded-xl bg-white dark:bg-slate-800/80 border border-stone-200/60 dark:border-slate-800 text-slate-800 dark:text-slate-200 text-xs font-medium cursor-pointer"
                    >
                      <div className="flex items-center gap-3">
                        <Bell className="w-4 h-4 text-[#DDA74F]" />
                        <span>Notifications</span>
                      </div>
                      <div className="flex items-center gap-2">
                        {unreadNotifCount > 0 && (
                          <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                            {unreadNotifCount}
                          </span>
                        )}
                        <ChevronRight className="w-4 h-4 text-slate-400" />
                      </div>
                    </button>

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
