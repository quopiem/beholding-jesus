import React from 'react';
import { HeaderDialog } from './HeaderDialog';
import { Bell, X } from 'lucide-react';
import { ChurchDataStore } from '../services/churchDataStore';
import { NotificationItem } from '../types';

interface NotificationsModalProps {
  isOpen: boolean;
  onClose: () => void;
  notifications: NotificationItem[];
  setNotifications: React.Dispatch<React.SetStateAction<NotificationItem[]>>;
  unreadNotifCount: number;
  onNavigateTab: (tab: string) => void;
}

export const NotificationsModal: React.FC<NotificationsModalProps> = ({
  isOpen,
  onClose,
  notifications,
  setNotifications,
  unreadNotifCount,
  onNavigateTab,
}) => {
  if (!isOpen) return null;

  return (
    <HeaderDialog label="Notifications" onClose={onClose} alignRight>
      <div className="flex flex-col min-h-0 overflow-hidden bg-white dark:bg-[#16181F] rounded-2xl border border-slate-200 dark:border-white/[0.12]">
        {/* Header */}
        <div className="shrink-0 flex flex-wrap gap-1 items-center justify-between px-3 py-2 border-b border-slate-100 dark:border-white/[0.08]">
          <div className="flex items-center gap-2">
            <span className="font-bold text-sm text-slate-900 dark:text-white">Notifications</span>
            {unreadNotifCount > 0 && (
              <span className="px-2 py-0.5 rounded-full bg-rose-500 text-white text-[10px] font-bold">
                {unreadNotifCount}
              </span>
            )}
          </div>
          <div className="flex items-center gap-2 ml-auto">
            {unreadNotifCount > 0 && (
              <button
                type="button"
                onClick={() => {
                  ChurchDataStore.markAllNotificationsRead();
                  setNotifications(ChurchDataStore.getNotifications());
                }}
                className="text-xs font-semibold text-[#2563EB] dark:text-[#60A5FA] hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
            {notifications.length > 0 && (
              <button
                type="button"
                onClick={() => {
                  ChurchDataStore.clearNotifications();
                  setNotifications([]);
                }}
                className="text-xs font-medium text-slate-400 hover:text-rose-500 transition cursor-pointer"
              >
                Clear
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="text-slate-400 hover:text-slate-900 dark:hover:text-white p-1 rounded-full hover:bg-slate-100 dark:hover:bg-white/10 transition cursor-pointer"
              aria-label="Close notifications"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Scrollable Notification List */}
        <div
          className="flex-1 min-h-0 overflow-y-auto touch-pan-y overscroll-contain px-2 py-2 space-y-1"
          style={{ WebkitOverflowScrolling: 'touch' }}
        >
          {notifications.length === 0 ? (
            <div className="py-10 text-center text-xs text-slate-400 space-y-2">
              <Bell className="w-7 h-7 mx-auto text-slate-300 dark:text-slate-600" />
              <p>No notifications right now.</p>
            </div>
          ) : (
            notifications.map((n) => (
              <button
                key={n.id}
                type="button"
                onClick={() => {
                  ChurchDataStore.markNotificationRead(n.id);
                  setNotifications(ChurchDataStore.getNotifications());
                  if (n.linkRoute) {
                    const targetRoute = n.linkRoute === 'home' ? 'app-home' : n.linkRoute;
                    onNavigateTab(targetRoute);
                  }
                  onClose();
                }}
                className={`w-full text-left py-3 px-3 rounded-xl cursor-pointer transition ${
                  n.isRead
                    ? 'opacity-75 hover:bg-slate-50 dark:hover:bg-white/[0.04]'
                    : 'bg-blue-500/10 hover:bg-blue-500/15 border border-blue-500/20'
                }`}
              >
                <div className="text-xs font-semibold text-slate-900 dark:text-white flex items-center justify-between gap-2">
                  <span className="truncate">{n.title}</span>
                  {!n.isRead && <span className="w-2 h-2 rounded-full bg-[#3B82F6] shrink-0" />}
                </div>
                <p className="text-xs text-slate-600 dark:text-slate-300 mt-1 leading-relaxed [overflow-wrap:anywhere]">
                  {n.message}
                </p>
              </button>
            ))
          )}
        </div>

        {/* Web Push Quick Action Footer */}
        <div className="shrink-0 px-4 py-3 border-t border-slate-100 dark:border-white/[0.08] flex items-center justify-between text-xs bg-slate-50/70 dark:bg-[#111319]/70">
          <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center gap-1.5">
            <Bell className="w-3.5 h-3.5 text-[#DDA74F]" />
            <span>Lock screen alerts</span>
          </div>
          <button
            type="button"
            onClick={() => {
              onClose();
              onNavigateTab('web-push');
            }}
            className="text-[11px] font-bold text-[#B8860B] dark:text-[#DDA74F] hover:underline flex items-center gap-1 cursor-pointer"
          >
            Web Push Settings &rarr;
          </button>
        </div>
      </div>
    </HeaderDialog>
  );
};
