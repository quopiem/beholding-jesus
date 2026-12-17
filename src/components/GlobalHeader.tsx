import React from 'react';
import {
  Home,
  Users,
  Calendar,
  MessageSquare,
  Bell,
  Search,
  Moon,
  Sun,
  Menu,
  X,
  Sparkles,
} from 'lucide-react';
import { UserProfile } from '../types';

interface GlobalHeaderProps {
  currentTab: string;
  onTabChange: (tab: string) => void;
  currentUser: UserProfile;
  isDarkMode: boolean;
  onToggleDarkMode: () => void;
  isMobileMenuOpen: boolean;
  onToggleMobileMenu: () => void;
  isNotifOpen: boolean;
  setIsNotifOpen: React.Dispatch<React.SetStateAction<boolean>>;
  unreadNotifCount: number;
  unreadGroupsCount: number;
  unreadDirectCount: number;
  searchQuery: string;
  onSearchQueryChange: (val: string) => void;
  onOpenSearchModal: () => void;
}

/**
 * Shared Facebook-style fixed global header used consistently across
 * Community Feed, Fellowship, Bible, and all authenticated app sections.
 */
export const GlobalHeader: React.FC<GlobalHeaderProps> = ({
  currentTab,
  onTabChange,
  currentUser,
  isDarkMode,
  onToggleDarkMode,
  isMobileMenuOpen,
  onToggleMobileMenu,
  isNotifOpen,
  setIsNotifOpen,
  unreadNotifCount,
  unreadGroupsCount,
  unreadDirectCount,
  searchQuery,
  onSearchQueryChange,
  onOpenSearchModal,
}) => {
  const navQuickItems = [
    { id: 'app-home', label: 'Home', icon: Home, badge: 0, matchTabs: ['app-home'] },
    { id: 'feed', label: 'Feed', icon: Sparkles, badge: 0, matchTabs: ['feed'] },
    { id: 'fellowship', label: 'Groups', icon: Users, badge: unreadGroupsCount, matchTabs: ['fellowship', 'community'] },
    { id: 'events', label: 'Events', icon: Calendar, badge: 0, matchTabs: ['events'] },
    { id: 'messages', label: 'Messages', icon: MessageSquare, badge: unreadDirectCount, matchTabs: ['messages'] },
  ];

  return (
    <header
      id="bjc-global-header"
      className="fixed top-0 left-0 right-0 md:left-64 lg:left-68 z-40 bg-[#FAF8F5]/95 dark:bg-[#111319]/95 backdrop-blur-xl border-b border-stone-200/80 dark:border-white/[0.08] px-3 sm:px-5 h-14 sm:h-16 flex items-center justify-between gap-2 shadow-sm select-none"
    >
      {/* Left: Mobile toggle + BJC Logo */}
      <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0">
        <button
          onClick={onToggleMobileMenu}
          className="md:hidden p-2.5 rounded-xl hover:bg-stone-200/60 dark:hover:bg-white/[0.08] text-stone-700 dark:text-slate-200 transition shrink-0 cursor-pointer"
          aria-label="Toggle Navigation"
          aria-expanded={isMobileMenuOpen}
          aria-haspopup="dialog"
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
      <nav className="hidden md:flex items-center justify-center gap-1 lg:gap-2 h-full" aria-label="Global Quick Navigation">
        {navQuickItems.map((navItem) => {
          const NavIcon = navItem.icon;
          const active = navItem.matchTabs.includes(currentTab);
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
            setIsNotifOpen((prev) => !prev);
          }}
          className={`relative h-full px-4 lg:px-5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-semibold transition-colors cursor-pointer ${
            isNotifOpen
              ? 'text-[#3B82F6]'
              : 'text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 hover:bg-black/[0.03] dark:hover:bg-white/[0.04]'
          }`}
          aria-expanded={isNotifOpen}
          aria-label="Notifications"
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

      {/* Right Controls: Search Input Pill (xl+), Search icon (<xl), Theme, Mobile Bell, Avatar */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 relative">
        <div className="hidden xl:flex items-center bg-stone-100 dark:bg-[#181B24] border border-stone-200/90 dark:border-white/[0.08] rounded-full px-3 py-1.5 w-52 focus-within:border-[#3B82F6]/60 transition-colors">
          <Search className="w-3.5 h-3.5 text-slate-500 dark:text-slate-400 shrink-0 mr-2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => onSearchQueryChange(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter' && searchQuery.trim()) {
                onOpenSearchModal();
              }
            }}
            placeholder="Search in Beholding Jesus..."
            className="bg-transparent text-xs text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none w-full"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => onSearchQueryChange('')}
              className="text-slate-500 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white ml-1 cursor-pointer"
              aria-label="Clear search"
            >
              <X className="w-3 h-3" />
            </button>
          )}
        </div>

        {/* Search Modal Trigger Button (mobile & compact desktops) */}
        <button
          onClick={onOpenSearchModal}
          className="xl:hidden w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] transition cursor-pointer"
          title="Search"
          aria-label="Search"
        >
          <Search className="w-4 h-4 stroke-[2]" />
        </button>

        {/* Dark/Light Mode Button */}
        <button
          onClick={onToggleDarkMode}
          className="w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] transition cursor-pointer"
          title={isDarkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
          aria-label="Toggle theme"
        >
          {isDarkMode ? <Sun className="w-4 h-4 text-amber-400 stroke-[2]" /> : <Moon className="w-4 h-4 stroke-[2]" />}
        </button>

        {/* Mobile Notifications Bell */}
        <button
          type="button"
          onClick={() => {
            setIsNotifOpen((prev) => !prev);
          }}
          className="md:hidden w-9 h-9 rounded-full bg-white dark:bg-[#1A1D26] border border-stone-200/80 dark:border-white/[0.08] flex items-center justify-center text-stone-700 dark:text-slate-300 hover:bg-stone-50 dark:hover:bg-white/[0.12] relative transition cursor-pointer"
          title="Notifications"
          aria-label="Notifications"
          aria-expanded={isNotifOpen}
        >
          <Bell className="w-4 h-4 stroke-[2]" />
          {unreadNotifCount > 0 && (
            <span className="absolute -top-0.5 -right-0.5 min-w-[16px] h-4 px-1 rounded-full bg-rose-500 text-white text-[9px] font-bold flex items-center justify-center">
              {unreadNotifCount > 9 ? '9+' : unreadNotifCount}
            </span>
          )}
        </button>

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
  );
};
