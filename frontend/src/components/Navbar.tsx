import { useLocation } from 'react-router-dom';
import { Menu, RefreshCw } from 'lucide-react';
import { useLab } from '../hooks/useLab';
import { LogoMark } from './LogoMark';
import { NAV_ITEMS } from './navItems';

export function Navbar({ onOpenMobileMenu }: { onOpenMobileMenu: () => void }) {
  const { checkingHealth, refreshHealth } = useLab();
  const { pathname } = useLocation();

  const current = NAV_ITEMS.find((i) =>
    i.matchPaths ? i.matchPaths.includes(pathname) : i.path === pathname
  );

  return (
    <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-[#181D26] bg-[#0C0F14]/90 px-5 backdrop-blur-md lg:px-8">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open menu"
          className="rounded-lg p-1.5 text-zinc-400 hover:bg-white/[0.05] hover:text-white lg:hidden"
        >
          <Menu className="h-4 w-4" />
        </button>
        <div className="lg:hidden">
          <LogoMark compact />
        </div>
        <span className="text-[13px] font-medium text-zinc-300">
          {current?.label ?? 'Overview'}
        </span>
      </div>

      <button
        type="button"
        onClick={() => void refreshHealth()}
        title="Refresh status"
        className="flex h-8 w-8 items-center justify-center rounded-lg text-zinc-500 transition-colors hover:bg-white/[0.05] hover:text-zinc-200"
      >
        <RefreshCw className={`h-3.5 w-3.5 ${checkingHealth ? 'animate-spin' : ''}`} />
      </button>
    </header>
  );
}
