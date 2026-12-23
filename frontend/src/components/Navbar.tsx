import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Bell, Menu, RefreshCw, Shield } from 'lucide-react';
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
  const online = backendOnline && Boolean(health?.ollama_reachable);

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between gap-3 border-b border-[#1A1F29] bg-[#0C0F14]/90 px-4 backdrop-blur-md sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg border border-[#232A36] bg-[#131821] p-1.5 text-zinc-400 hover:text-white lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="lg:hidden">
          <LogoMark compact />
        </div>

        <div className="hidden sm:flex items-center gap-2 text-[13px]">
          <span className="text-zinc-500">Workspace</span>
          <span className="text-zinc-700">/</span>
          <span className="font-medium text-zinc-100">
            {currentNav?.label ?? 'Dashboard'}
          </span>
        </div>
      </div>

      <div className="flex items-center gap-2">
        <Link
          to="/settings"
          className="hidden md:flex items-center gap-2 rounded-full border border-[#222936] bg-[#11151C] px-3 py-1 text-[11.5px] transition hover:border-[#343E50]"
        >
          <span className={`h-1.5 w-1.5 rounded-full ${online ? 'bg-[#10B981]' : 'bg-[#F59E0B]'}`} />
          <span className="font-mono text-zinc-200">
            {selectedModel ? selectedModel.name : 'Select model'}
          </span>
        </Link>

        <button
          type="button"
          onClick={() => void refreshHealth()}
          title="Refresh health"
          className="flex h-8 w-8 items-center justify-center rounded-lg border border-[#222936] bg-[#11151C] text-zinc-400 transition hover:border-[#343E50] hover:text-white"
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
            className="relative flex h-8 w-8 items-center justify-center rounded-lg border border-[#222936] bg-[#11151C] text-zinc-400 transition hover:border-[#343E50] hover:text-white"
          >
            <Bell className="h-3.5 w-3.5" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#F43F5E] px-1 text-[9px] font-semibold text-white">
                {unreadCount}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-[#28303E] bg-[#11151C] shadow-2xl">
              <div className="flex items-center justify-between border-b border-[#1E242E] px-3.5 py-2.5 text-[12px]">
                <span className="font-medium text-zinc-100">Notifications</span>
                {notifications.length > 0 && (
                  <button
                    type="button"
                    onClick={clearNotifications}
                    className="text-zinc-500 hover:text-white"
                  >
                    Clear
                  </button>
                )}
              </div>
              <div className="max-h-64 overflow-y-auto divide-y divide-[#181D26]">
                {notifications.length === 0 ? (
                  <div className="px-4 py-6 text-center text-[12px] text-zinc-500">
                    <Shield className="mx-auto mb-1.5 h-4 w-4 text-zinc-600" />
                    All quiet
                  </div>
                ) : (
                  notifications.map((n) => (
                    <div key={n.id} className="px-3.5 py-2.5 text-[12px]">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-medium text-zinc-100">{n.title}</span>
                        <span
                          className={`h-1.5 w-1.5 rounded-full ${
                            n.level === 'success'
                              ? 'bg-[#10B981]'
                              : n.level === 'error'
                                ? 'bg-[#F43F5E]'
                                : n.level === 'warning'
                                  ? 'bg-[#F59E0B]'
                                  : 'bg-[#38BDF8]'
                          }`}
                        />
                      </div>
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
