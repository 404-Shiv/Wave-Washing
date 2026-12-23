import { useEffect, useRef, useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ChevronDown, Menu, RefreshCw } from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { formatClock } from '../utils/formatTime';
import { LogoMark } from './LogoMark';
import { PRIMARY_NAV_ITEMS, SETTINGS_NAV_ITEM, type NavItem } from './navItems';

function TopNavLink({ item }: { item: NavItem }) {
  const { pathname } = useLocation();
  const isCurrent = item.matchPaths
    ? item.matchPaths.includes(pathname)
    : item.path === '/'
      ? pathname === '/'
      : pathname.startsWith(item.path);

  return (
    <NavLink
      to={item.path}
      className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-[14px] whitespace-nowrap transition-colors ${
        isCurrent
          ? 'bg-[#1D2026] font-medium text-[#EDEEF0]'
          : 'font-normal text-[#9DA3AE] hover:bg-[#16181D] hover:text-[#EDEEF0]'
      }`}
    >
      <span className={isCurrent ? 'text-[#EDEEF0]' : 'text-[#6C727E]'}>{item.icon}</span>
      <span>{item.label}</span>
    </NavLink>
  );
}

export function Navbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const { health, backendOnline, selectedModel, checkingHealth, refreshHealth } = useLab();
  const { pathname } = useLocation();
  const [revealed, setRevealed] = useState(false);
  const [hovered, setHovered] = useState(false);
  const hideTimer = useRef<number | null>(null);

  const clearTimer = () => {
    if (hideTimer.current !== null) {
      window.clearTimeout(hideTimer.current);
      hideTimer.current = null;
    }
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (e.clientY <= 68) {
        clearTimer();
        setRevealed(true);
      } else if (e.clientY > 96 && !hovered) {
        clearTimer();
        hideTimer.current = window.setTimeout(() => {
          setRevealed(false);
        }, 220);
      }
    };

    const onMouseLeave = () => {
      if (!hovered) {
        clearTimer();
        hideTimer.current = window.setTimeout(() => {
          setRevealed(false);
        }, 250);
      }
    };

    window.addEventListener('mousemove', onMouseMove);
    document.addEventListener('mouseleave', onMouseLeave);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      document.removeEventListener('mouseleave', onMouseLeave);
      clearTimer();
    };
  }, [hovered]);

  const current = PRIMARY_NAV_ITEMS.concat(SETTINGS_NAV_ITEM).find((i) =>
    i.matchPaths ? i.matchPaths.includes(pathname) : i.path === pathname
  );

  const dotColor = !backendOnline
    ? 'bg-[#E5484D]'
    : health?.ollama_reachable
      ? 'bg-[#30A46C]'
      : 'bg-[#E5A93B]';

  const isOpen = revealed || hovered;

  return (
    <>
      {/* Mobile fixed top bar (touch devices don't hover) */}
      <header className="sticky top-0 z-30 flex h-14 items-center justify-between gap-3 border-b border-[#22252B] bg-[#0F1013] px-4 lg:hidden">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onOpenMobileMenu}
            aria-label="Open menu"
            className="rounded-md p-2 text-[#9DA3AE] hover:bg-[#181A1F] hover:text-[#EDEEF0]"
          >
            <Menu className="h-5 w-5" />
          </button>
          <LogoMark compact />
          <span className="truncate text-[14px] font-medium text-[#EDEEF0]">
            {current?.label ?? 'Overview'}
          </span>
        </div>

        <button
          type="button"
          onClick={() => void refreshHealth()}
          title="Refresh status"
          className="flex h-8 w-8 items-center justify-center rounded-md text-[#6C727E] hover:bg-[#181A1F] hover:text-[#EDEEF0]"
        >
          <RefreshCw className={`h-4 w-4 ${checkingHealth ? 'animate-spin' : ''}`} />
        </button>
      </header>

      {/* Desktop invisible hover trigger strip at the very top edge */}
      <div
        className="hidden lg:block fixed inset-x-0 top-0 z-40 h-5"
        onMouseEnter={() => {
          clearTimer();
          setRevealed(true);
        }}
        aria-hidden="true"
      />

      {/* Subtle top-edge handle shown when menu bar is tucked away */}
      <div
        className={`hidden lg:flex fixed left-1/2 top-0 z-40 -translate-x-1/2 items-center gap-1.5 rounded-b-md border border-t-0 border-[#2A2D35] bg-[#121418]/95 px-3.5 py-1 text-[12px] text-[#9DA3AE] backdrop-blur-sm transition-opacity duration-150 cursor-pointer ${
          isOpen ? 'pointer-events-none opacity-0' : 'opacity-85 hover:opacity-100'
        }`}
        onMouseEnter={() => {
          clearTimer();
          setRevealed(true);
        }}
        onClick={() => setRevealed(true)}
      >
        <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
        <span>{current?.label ?? 'Menu'}</span>
        <ChevronDown className="h-3 w-3 text-[#6C727E]" />
      </div>

      {/* Desktop floating auto-hide / pop-down top menu bar */}
      <header
        onMouseEnter={() => {
          clearTimer();
          setHovered(true);
          setRevealed(true);
        }}
        onMouseLeave={() => {
          setHovered(false);
          clearTimer();
          hideTimer.current = window.setTimeout(() => {
            setRevealed(false);
          }, 220);
        }}
        onFocus={() => {
          clearTimer();
          setRevealed(true);
        }}
        onBlur={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node | null) && !hovered) {
            setRevealed(false);
          }
        }}
        className={`hidden lg:flex fixed inset-x-0 top-0 z-50 h-16 items-center justify-between gap-6 border-b border-[#262930] bg-[#0F1013]/95 px-8 shadow-[0_10px_30px_rgba(0,0,0,0.45)] backdrop-blur-md transition-transform duration-200 ease-out ${
          isOpen ? 'translate-y-0' : '-translate-y-full'
        }`}
        aria-label="Top Navigation"
      >
        <div className="flex items-center gap-7 min-w-0">
          <Link to="/" className="shrink-0">
            <LogoMark />
          </Link>

          <nav className="flex items-center gap-1.5" aria-label="Primary Navigation">
            {PRIMARY_NAV_ITEMS.map((item) => (
              <TopNavLink key={item.id} item={item} />
            ))}
          </nav>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <Link
            to="/settings"
            className="hidden xl:flex items-center gap-2 rounded-md border border-[#22252B] bg-[#121418] px-3 py-1.5 text-[12px] text-[#9DA3AE] transition-colors hover:border-[#32363F] hover:text-[#EDEEF0]"
            title="Active target model"
          >
            <span className={`h-1.5 w-1.5 rounded-full ${dotColor}`} />
            <span>
              {!backendOnline
                ? 'Backend offline'
                : selectedModel
                  ? selectedModel.name
                  : health?.ollama_reachable
                    ? 'No model'
                    : 'Ollama offline'}
            </span>
          </Link>

          {health?.timestamp && (
            <span className="hidden 2xl:inline text-[12px] text-[#6C727E] tabular">
              {formatClock(health.timestamp)}
            </span>
          )}

          <TopNavLink item={SETTINGS_NAV_ITEM} />

          <button
            type="button"
            onClick={() => void refreshHealth()}
            title="Refresh status"
            className="flex h-9 w-9 items-center justify-center rounded-md border border-[#22252B] text-[#9DA3AE] transition-colors hover:border-[#32363F] hover:bg-[#181A1F] hover:text-[#EDEEF0]"
          >
            <RefreshCw className={`h-4 w-4 ${checkingHealth ? 'animate-spin' : ''}`} />
          </button>
        </div>
      </header>
    </>
  );
}
