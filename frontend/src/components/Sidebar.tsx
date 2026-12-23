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

function DrawerLink({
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
      className={`flex items-center gap-2.5 rounded-md px-3 py-2.5 text-[14px] transition-colors ${
        isCurrent
          ? 'bg-[#181A1F] font-medium text-[#EDEEF0]'
          : 'font-normal text-[#9DA3AE] hover:bg-[#15171B] hover:text-[#EDEEF0]'
      }`}
    >
      <span className={isCurrent ? 'text-[#EDEEF0]' : 'text-[#6C727E]'}>{item.icon}</span>
      <span>{item.label}</span>
    </NavLink>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  const { health, backendOnline, selectedModel } = useLab();
  const dotColor = !backendOnline
    ? 'bg-[#E5484D]'
    : health?.ollama_reachable
      ? 'bg-[#30A46C]'
      : 'bg-[#E5A93B]';

  return (
    <AnimatePresence>
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onCloseMobile}
            className="absolute inset-0 bg-black/70"
          />
          <motion.aside
            initial={{ x: -240 }}
            animate={{ x: 0 }}
            exit={{ x: -240 }}
            transition={{ duration: 0.16, ease: 'easeOut' }}
            className="relative flex h-full w-60 max-w-[82vw] flex-col border-r border-[#22252B] bg-[#0F1013]"
          >
            <div className="flex h-14 items-center justify-between border-b border-[#22252B] px-4">
              <LogoMark />
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="rounded p-1 text-[#9DA3AE] hover:text-[#EDEEF0]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <nav className="flex-1 px-3 py-3 space-y-1" aria-label="Mobile Navigation">
              {PRIMARY_NAV_ITEMS.map((item) => (
                <DrawerLink key={item.id} item={item} onNavigate={onCloseMobile} />
              ))}
            </nav>

            <div className="border-t border-[#22252B] p-3 space-y-1">
              <DrawerLink item={SETTINGS_NAV_ITEM} onNavigate={onCloseMobile} />
              <Link
                to="/settings"
                onClick={onCloseMobile}
                className="flex items-center gap-2 rounded-md px-3 py-2 text-[12px] text-[#9DA3AE] hover:bg-[#15171B] hover:text-[#EDEEF0]"
              >
                <span className={`h-1.5 w-1.5 shrink-0 rounded-full ${dotColor}`} />
                <span className="truncate">
                  {selectedModel ? selectedModel.name : 'No model connected'}
                </span>
              </Link>
            </div>
          </motion.aside>
        </div>
      )}
    </AnimatePresence>
  );
}
