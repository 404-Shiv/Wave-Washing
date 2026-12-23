import { Link, NavLink, useLocation } from 'react-router-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLab } from '../hooks/useLab';
import { LogoMark } from './LogoMark';
import { PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM, type NavItem } from './navItems';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarLink({
  item,
  onNavigate,
}: {
  item: NavItem;
  onNavigate?: () => void;
}) {
  const { pathname } = useLocation();
  const isCurrent = item.matchPaths
    ? item.matchPaths.includes(pathname)
    : item.path === '/'
      ? pathname === '/'
      : pathname.startsWith(item.path);

  return (
    <NavLink
      to={item.path}
      onClick={onNavigate}
      className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-[13px] font-medium transition-colors ${
        isCurrent
          ? 'bg-white/[0.08] text-white'
          : 'text-zinc-400 hover:bg-white/[0.04] hover:text-zinc-100'
      }`}
    >
      <span className={isCurrent ? 'text-white' : 'text-zinc-500'}>{item.icon}</span>
      <span>{item.label}</span>
    </NavLink>
  );
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  const { health, backendOnline, selectedModel } = useLab();
  const dotColor = !backendOnline
    ? 'bg-[#F43F5E]'
    : health?.ollama_reachable
      ? 'bg-[#10B981]'
      : 'bg-[#F59E0B]';

  return (
    <div className="flex h-full flex-col border-r border-[#1A1F29] bg-[#090B0F]">
      <div className="flex h-14 items-center px-4">
        <LogoMark />
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Primary Navigation">
        {PRIMARY_NAV_ITEMS.map((item) => (
          <SidebarLink key={item.id} item={item} onNavigate={onNavigate} />
        ))}
      </nav>

      <div className="border-t border-[#161B24] p-3 space-y-2">
        <SidebarLink item={SETTINGS_NAV_ITEM} onNavigate={onNavigate} />

        <Link
          to="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg px-3 py-2 text-[12px] transition-colors hover:bg-white/[0.04]"
        >
          <span className={`h-2 w-2 shrink-0 rounded-full ${dotColor}`} />
          <span className="truncate font-mono text-zinc-300">
            {selectedModel ? selectedModel.name : 'No model'}
          </span>
        </Link>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-56">
        <SidebarContent />
      </aside>

      <AnimatePresence>
        {mobileOpen && (
          <div className="fixed inset-0 z-50 lg:hidden">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={onCloseMobile}
              className="absolute inset-0 bg-black/70 backdrop-blur-sm"
            />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              className="relative h-full w-56 max-w-[80vw]"
            >
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="absolute right-3 top-3.5 z-10 rounded-md p-1 text-zinc-400 hover:text-white"
              >
                <X className="h-4 w-4" />
              </button>
              <SidebarContent onNavigate={onCloseMobile} />
            </motion.aside>
          </div>
        )}
      </AnimatePresence>
    </>
  );
}
