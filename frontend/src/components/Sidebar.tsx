import { NavLink } from 'react-router-dom';
import { X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { LogoMark } from './LogoMark';
import { NAV_ITEMS } from './navItems';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

function SidebarContent({ onNavigate }: { onNavigate?: () => void }) {
  return (
    <div className="flex h-full flex-col border-r border-[#1C212A] bg-[#0C0E12]">
      <div className="flex h-12 items-center px-4 border-b border-[#1C212A]">
        <LogoMark />
      </div>

      <nav className="flex-1 overflow-y-auto px-2 py-3" aria-label="Primary Navigation">
        <ul className="space-y-0.5">
          {NAV_ITEMS.map((item) => (
            <li key={item.id}>
              <NavLink
                to={item.path}
                end={item.path === '/'}
                onClick={onNavigate}
                className={({ isActive }) =>
                  `relative flex items-center gap-2.5 rounded-md px-2.5 py-2 text-[13px] transition-colors ${
                    isActive
                      ? 'bg-[#151A22] font-medium text-white'
                      : 'text-zinc-400 hover:bg-[#12161C] hover:text-zinc-200'
                  }`
                }
              >
                {({ isActive }) => (
                  <>
                    {isActive && (
                      <span className="absolute left-0 top-2 bottom-2 w-[2px] rounded-r bg-[#0EA5E9]" />
                    )}
                    <span className={isActive ? 'text-zinc-100' : 'text-zinc-500'}>
                      {item.icon}
                    </span>
                    <span className="truncate">{item.label}</span>
                  </>
                )}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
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
              className="absolute inset-0 bg-black/70"
            />
            <motion.aside
              initial={{ x: -240 }}
              animate={{ x: 0 }}
              exit={{ x: -240 }}
              transition={{ duration: 0.15, ease: 'easeOut' }}
              className="relative h-full w-56 max-w-[82vw]"
            >
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="absolute right-2.5 top-2.5 z-10 rounded-md p-1 text-zinc-400 hover:text-white"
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
