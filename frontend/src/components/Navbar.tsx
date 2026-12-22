import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu, RefreshCw } from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { LogoMark } from './LogoMark';
import { NAV_ITEMS } from './navItems';

export function Navbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const {
    health,
    backendOnline,
    checkingHealth,
    selectedModel,
    notifications,
    unreadCount,
    refreshHealth,
    markAllRead,
    clearNotifications,
  } = useLab();
  const [notifOpen, setNotifOpen] = useState(false);
  const location = useLocation();

  const currentNav = NAV_ITEMS.find((item) => item.path === location.pathname);

  const statusColor = !backendOnline
    ? 'bg-[#EF4444]'
    : health?.ollama_reachable
      ? 'bg-[#10B981]'
      : 'bg-[#F59E0B]';

  return (
    <header className="sticky top-0 z-20 flex h-12 items-center justify-between gap-3 border-b border-[#1C212A] bg-[#0A0C0F] px-4 sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-md p-1.5 text-zinc-400 hover:text-white lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="lg:hidden">
          <LogoMark compact />
        </div>
        <span className="text-[13px] font-medium text-zinc-200 truncate">
          {currentNav?.label ?? 'Dashboard'}
        </span>
      </div>

      <div className="flex items-center gap-3">
        <Link
          to="/settings"
          className="flex items-center gap-2 text-[12px] text-zinc-400 hover:text-zinc-100"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${statusColor}`} />
          <span>{selectedModel ? selectedModel.name : 'No model'}</span>
        </Link>

        <button
          type="button"
          onClick={() => void refreshHealth()}
          title="Refresh"
          className="text-zinc-500 hover:text-zinc-200"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
        </button>

        <div className="relative">
          <button
            type="button"
            onClick={() => {
              const next = !notifOpen;
              setNotifOpen(next);
              if (next) markAllRead();
            }}
            aria-label="Notifications"
            className="relative text-zinc-500 hover:text-zinc-200"
          >
            <Bell className="h-3.5 w-3.5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-[#0EA5E9]" />
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-72 overflow-hidden rounded-lg border border-[#252B36] bg-[#111419]">
              <div className="flex items-center justify-between border-b border-[#1C212A] px-3 py-2 text-[12px]">
                <span className="text-zinc-200">Notifications</span>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearNotifications}
                    className="text-zinc-500 hover:text-zinc-200"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-60 overflow-y-auto divide-y divide-[#1A1F27]">
                {notifications.length === 0 ? (
                  <div className="px-3 py-5 text-center text-[12px] text-zinc-500">
                    Empty
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="px-3 py-2.5 text-[12px]">
                      <div className="font-medium text-zinc-200">{n.title}</div>
                      <p className="mt-0.5 text-zinc-400">{n.message}</p>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
