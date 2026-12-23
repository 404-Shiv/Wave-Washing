import { useState } from 'react';
import { Outlet } from 'react-router-dom';
import { Navbar } from '../components/Navbar';
import { Sidebar } from '../components/Sidebar';

export function AppLayout() {
  const [mobileOpen, setMobileOpen] = useState(false);

  return (
    <div className="min-h-screen bg-[#0B0C0E] text-[#EDEEF0]">
      {/* Mobile-only navigation drawer */}
      <Sidebar mobileOpen={mobileOpen} onCloseMobile={() => setMobileOpen(false)} />

      {/* Full-width workspace with auto-hiding top menu bar */}
      <div className="flex min-h-screen flex-col">
        <Navbar onOpenMobileMenu={() => setMobileOpen(true)} />

        <main className="flex-1 w-full px-5 py-6 lg:px-8 lg:pt-9">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
