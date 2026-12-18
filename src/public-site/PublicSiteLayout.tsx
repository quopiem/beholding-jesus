import './site.css';
import { pageLink, pages, publicPage } from './routes';
import React, { useState, useEffect } from 'react';
import { PublicPageId } from './types';
import { PublicNavbar } from './components/PublicNavbar';
import { PublicFooter } from './components/PublicFooter';

import { Sermons } from './pages/Sermons';
import { PublicHomePage } from './pages/PublicHomePage';
import { PublicAboutPage } from './pages/PublicAboutPage';
import { PublicVisionMissionPage } from './pages/PublicVisionMissionPage';
import { PublicBeliefsPage } from './pages/PublicBeliefsPage';
import { PublicMinistriesPage } from './pages/PublicMinistriesPage';
import { PublicLifeGroupsPage } from './pages/PublicLifeGroupsPage';
import { PublicPrayerPage } from './pages/PublicPrayerPage';
import { PublicEventsPage } from './pages/PublicEventsPage';
import { PublicFirstTimePage } from './pages/PublicFirstTimePage';
import { PublicContactPage } from './pages/PublicContactPage';

interface PublicSiteLayoutProps {
  initialPage?: PublicPageId;
  onOpenLogin: () => void;
  onOpenRegister: () => void;
  isLoggedIn?: boolean;
  onGoToApp?: () => void;
}

export const PublicSiteLayout: React.FC<PublicSiteLayoutProps> = ({
  initialPage = 'home',
  onOpenLogin,
  onOpenRegister,
  isLoggedIn = false,
  onGoToApp
}) => {
  const [currentPage, setCurrentPage] = useState<PublicPageId>(() => publicPage() ?? initialPage);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(() => {
    if (typeof window === 'undefined') return true;
    const saved = localStorage.getItem('bjc_theme');
    if (saved) return saved === 'dark';
    return window.matchMedia('(prefers-color-scheme: dark)').matches;
  });

  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('bjc_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('bjc_theme', 'light');
    }
  }, [isDarkMode]);

  const toggleTheme = () => {
    setIsDarkMode(prev => !prev);
  };

  useEffect(() => {
    const sync = () => setCurrentPage(publicPage() ?? initialPage);
    window.addEventListener('hashchange', sync);
    return () => window.removeEventListener('hashchange', sync);
  }, [initialPage]);

  useEffect(() => {
    const prior = document.title;
    document.title = (currentPage === 'home' ? 'Bacoor, Cavite' : pages[currentPage]) + ' | Beholding Jesus Church';
    window.scrollTo(0, 0);
    document.getElementById('site-content')?.focus({preventScroll:true});
    return () => { document.title = prior; };
  }, [currentPage]);

  const handleNavigate = (page: PublicPageId) => {
    if (currentPage === page) window.scrollTo(0, 0);
    else location.hash = pageLink(page);
  };

  const renderActivePage = () => {
    switch (currentPage) {
      case 'home':
        return (
          <PublicHomePage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
            onOpenRegister={onOpenRegister}
          />
        );
      case 'sermons':return <Sermons/>;
      case 'about':
        return (
          <PublicAboutPage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
            onOpenRegister={onOpenRegister}
          />
        );
      case 'vision-mission':
        return (
          <PublicVisionMissionPage
            onNavigate={handleNavigate}
            onOpenRegister={onOpenRegister}
          />
        );
      case 'beliefs':
        return (
          <PublicBeliefsPage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
          />
        );
      case 'ministries':
        return (
          <PublicMinistriesPage
            onNavigate={handleNavigate}
            onOpenRegister={onOpenRegister}
            onOpenLogin={onOpenLogin}
          />
        );
      case 'life-groups':
        return (
          <PublicLifeGroupsPage
            onNavigate={handleNavigate}
            onOpenRegister={onOpenRegister}
            onOpenLogin={onOpenLogin}
          />
        );
      case 'prayer':
        return (
          <PublicPrayerPage
            onNavigate={handleNavigate}
            onOpenRegister={onOpenRegister}
            onOpenLogin={onOpenLogin}
          />
        );
      case 'events':
        return (
          <PublicEventsPage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
            onOpenRegister={onOpenRegister}
          />
        );
      case 'first-time':
        return (
          <PublicFirstTimePage
            onNavigate={handleNavigate}
            onOpenRegister={onOpenRegister}
          />
        );
      case 'contact':
        return (
          <PublicContactPage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
            onOpenRegister={onOpenRegister}
          />
        );
      default:
        return (
          <PublicHomePage
            onNavigate={handleNavigate}
            onOpenLogin={onOpenLogin}
            onOpenRegister={onOpenRegister}
          />
        );
    }
  };

  return (
    <div className="church-site" data-page={currentPage}>
      <a className="site-skip" href="#site-content" onClick={event=>{
        event.preventDefault();
        document.getElementById('site-content')?.focus();
      }}>Skip to content</a>

      {/* Dedicated Public Navbar */}
      <PublicNavbar
        currentPage={currentPage}
        onNavigate={handleNavigate}
        onOpenLogin={onOpenLogin}
        onOpenRegister={onOpenRegister}
        isDarkMode={isDarkMode}
        onToggleTheme={toggleTheme}
        isLoggedIn={isLoggedIn}
        onGoToApp={onGoToApp}
      />

      {/* Main Page Content */}
      <main id="site-content" tabIndex={-1}>
        {renderActivePage()}
      </main>

      {/* Dedicated Public Footer */}
      <PublicFooter
        onNavigate={handleNavigate}
        onOpenLogin={onOpenLogin}
        onOpenRegister={onOpenRegister}
      />

    </div>
  );
};
