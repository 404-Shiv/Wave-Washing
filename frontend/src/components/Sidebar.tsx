import { Link, NavLink } from 'react-router-dom';
import { Cpu, X } from 'lucide-react';
import { AnimatePresence, motion } from 'framer-motion';
import { useLab } from '../hooks/useLab';
import { LogoMark } from './LogoMark';
import { NAV_GROUPS, NAV_ITEMS } from './navItems';

interface SidebarProps {
  mobileOpen: boolean;
  onCloseMobile: () => void;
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
      <div className="flex h-14 items-center px-4 border-b border-[#161B24]">
        <LogoMark />
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-4 space-y-5" aria-label="Primary Navigation">
        {NAV_GROUPS.map((group) => {
          const items = NAV_ITEMS.filter((i) => i.group === group.key);
          return (
            <div key={group.key}>
              <div className="mb-1.5 px-2.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-zinc-600">
                {group.title}
              </div>
              <ul className="space-y-0.5">
                {items.map((item) => (
                  <li key={item.id}>
                    <NavLink
                      to={item.path}
                      end={item.path === '/'}
                      onClick={onNavigate}
                      className={({ isActive }) =>
                        `group flex items-center gap-2.5 rounded-lg px-2.5 py-2 text-[12.5px] font-medium transition-all ${
                          isActive
                            ? 'bg-white/[0.07] text-white shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ring-1 ring-white/[0.08]'
                            : 'text-zinc-400 hover:bg-white/[0.03] hover:text-zinc-100'
                        }`
                      }
                    >
                      {({ isActive }) => (
                        <>
                          <span className={isActive ? 'text-white' : 'text-zinc-500 group-hover:text-zinc-300'}>
                            {item.icon}
                          </span>
                          <span className="truncate">{item.label}</span>
                          {item.id === 'red-team' && (
                            <span className="ml-auto rounded bg-[#F43F5E]/15 px-1.5 py-0.5 font-mono text-[9px] font-medium text-[#FDA4AF]">
                              LIVE
                            </span>
                          )}
                        </>
                      )}
                    </NavLink>
                  </li>
                ))}
              </ul>
            </div>
          );
        })}
      </nav>

      {/* Bottom target status card */}
      <div className="border-t border-[#161B24] p-3">
        <Link
          to="/settings"
          onClick={onNavigate}
          className="flex items-center gap-2.5 rounded-lg border border-[#1E242E] bg-[#10141B] p-2.5 transition hover:border-[#2E3747]"
        >
          <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md bg-white/[0.05] text-zinc-300">
            <Cpu className="h-3.5 w-3.5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5">
              <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
              <span className="truncate font-mono text-[11px] font-medium text-zinc-100">
                {selectedModel ? selectedModel.name : 'No target'}
              </span>
            </div>
            <div className="text-[10px] text-zinc-500">
              {backendOnline ? (health?.ollama_reachable ? 'Ollama connected' : 'Ollama offline') : 'Backend offline'}
            </div>
          </div>
        </Link>
      </div>
    </div>
  );
}

export function Sidebar({ mobileOpen, onCloseMobile }: SidebarProps) {
  return (
    <>
      <aside className="hidden lg:fixed lg:inset-y-0 lg:left-0 lg:z-30 lg:block lg:w-60">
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
              initial={{ x: -260 }}
              animate={{ x: 0 }}
              exit={{ x: -260 }}
              transition={{ type: 'spring', stiffness: 360, damping: 36 }}
              className="relative h-full w-60 max-w-[82vw]"
            >
              <button
                type="button"
                onClick={onCloseMobile}
                aria-label="Close navigation menu"
                className="absolute right-3 top-3.5 z-10 rounded-md border border-white/10 bg-[#141922] p-1 text-zinc-400 hover:text-white"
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
