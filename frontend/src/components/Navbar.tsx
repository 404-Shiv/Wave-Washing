import { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Bell,
  Cpu,
  Menu,
  RefreshCw,
  Server,
  ShieldCheck,
  User,
} from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLab } from '../hooks/useLab';
import { LogoMark } from './LogoMark';
import { StatusBadge } from './StatusBadge';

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

  const systemTone = !backendOnline
    ? 'red'
    : health?.ollama_reachable
      ? 'green'
      : 'amber';

  const systemLabel = !backendOnline
    ? 'Backend Offline'
    : health?.ollama_reachable
      ? 'Lab Operational'
      : 'Ollama Offline';

  return (
    <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b border-white/[0.06] bg-[#080A0F]/85 px-4 backdrop-blur-xl sm:px-6">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          className="rounded-lg border border-white/10 bg-[#11151D] p-2 text-slate-300 transition hover:border-[#00D9FF]/40 hover:text-white lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>

        <div className="lg:hidden">
          <LogoMark compact />
        </div>

        <div className="hidden sm:flex items-center gap-2.5">
          <StatusBadge label={systemLabel} tone={systemTone} dot pulse={backendOnline} />
          <div className="hidden xl:flex items-center gap-1.5 rounded-full border border-white/[0.07] bg-[#11151D] px-2.5 py-0.5 text-[11px] text-slate-300">
            <Server className="h-3 w-3 text-[#00D9FF]" />
            <span className="font-mono">
              API: {backendOnline ? '127.0.0.1:8010' : 'disconnected'}
            </span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2.5 sm:gap-3">
        <Link
          to="/settings"
          className="hidden md:flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#11151D] px-3 py-1.5 text-xs transition hover:border-[#00D9FF]/40"
        >
          <Cpu className="h-3.5 w-3.5 text-[#8B5CF6]" />
          <span className="text-slate-400">Model:</span>
          <span className="font-mono font-medium text-white">
            {selectedModel ? selectedModel.name : 'None selected'}
          </span>
        </Link>

        <button
          type="button"
          onClick={() => void refreshHealth()}
          title="Refresh system health"
          className="flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#11151D] text-slate-300 transition hover:border-[#00D9FF]/40 hover:text-[#00D9FF]"
        >
          <RefreshCw className={`h-4 w-4 ${checkingHealth ? 'animate-spin text-[#00D9FF]' : ''}`} />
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
            className="relative flex h-9 w-9 items-center justify-center rounded-lg border border-white/[0.08] bg-[#11151D] text-slate-300 transition hover:border-[#00D9FF]/40 hover:text-white"
          >
            <Bell className="h-4 w-4" />
            {unreadCount > 0 && (
              <span className="absolute -right-1 -top-1 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-[#00D9FF] px-1 text-[10px] font-bold text-[#080A0F]">
                {unreadCount}
              </span>
            )}
          </button>

          <AnimatePresence>
            {notifOpen && (
              <motion.div
                initial={{ opacity: 0, y: 8, scale: 0.97 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.97 }}
                transition={{ duration: 0.16 }}
                className="absolute right-0 mt-2 w-80 overflow-hidden rounded-xl border border-white/10 bg-[#11151D] shadow-2xl"
              >
                <div className="flex items-center justify-between border-b border-white/[0.07] px-4 py-3">
                  <span className="text-xs font-semibold text-white">Lab Notifications</span>
                  {notifications.length > 0 && (
                    <button
                      type="button"
                      onClick={clearNotifications}
                      className="text-[11px] text-slate-400 hover:text-[#00D9FF]"
                    >
                      Clear
                    </button>
                  )}
                </div>
                <div className="max-h-72 overflow-y-auto divide-y divide-white/[0.05]">
                  {notifications.length === 0 ? (
                    <div className="px-4 py-6 text-center text-xs text-slate-500">
                      <ShieldCheck className="mx-auto mb-2 h-5 w-5 text-slate-600" />
                      No notifications yet.
                    </div>
                  ) : (
                    notifications.map((n) => (
                      <div key={n.id} className="px-4 py-3">
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-medium text-slate-100">{n.title}</span>
                          <span
                            className={`h-1.5 w-1.5 rounded-full ${
                              n.level === 'success'
                                ? 'bg-[#22C55E]'
                                : n.level === 'error'
                                  ? 'bg-[#FF3B4D]'
                                  : n.level === 'warning'
                                    ? 'bg-[#F59E0B]'
                                    : 'bg-[#00D9FF]'
                            }`}
                          />
                        </div>
                        <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
                          {n.message}
                        </p>
                      </div>
                    ))
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </div>

        <div className="flex items-center gap-2 rounded-lg border border-white/[0.08] bg-[#11151D] px-2.5 py-1.5">
          <div className="flex h-6 w-6 items-center justify-center rounded-md bg-gradient-to-br from-[#00D9FF]/25 to-[#8B5CF6]/25 text-[#00D9FF]">
            <User className="h-3.5 w-3.5" />
          </div>
          <span className="hidden sm:inline text-xs font-medium text-slate-200">
            Lab Operator
          </span>
        </div>
      </div>
    </header>
  );
}
