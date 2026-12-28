'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from './Sidebar';
import MobileBottomNav from './MobileBottomNav';
import Footer from './Footer';
import InstallPrompt from './InstallPrompt';
import { InterruptProvider } from './InterruptSlot';

export default function LayoutWrapper({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  // Paper is white: print in the light theme (report cards, term reviews, QR
  // cards and monthly reports otherwise print near-white text on white).
  useEffect(() => {
    const root = document.documentElement;
    let wasDark = false;
    const before = () => { wasDark = root.classList.contains('dark'); if (wasDark) root.classList.remove('dark'); };
    const after = () => { if (wasDark) root.classList.add('dark'); };
    window.addEventListener('beforeprint', before);
    window.addEventListener('afterprint', after);
    return () => { window.removeEventListener('beforeprint', before); window.removeEventListener('afterprint', after); };
  }, []);
  const isFullWidth = pathname?.startsWith('/text-parser');

  if (isFullWidth) {
    return (
      <InterruptProvider>
        <div className="w-full min-h-screen">
          {children}
        </div>
      </InterruptProvider>
    );
  }

  // Standard layout with sidebar
  return (
    <InterruptProvider>
      {/* overflow-x-clip (not -hidden): hidden turns these into scroll containers, which breaks position:sticky on every page */}
      {/* grid-cols-1 (minmax(0,1fr)) below lg: without it the implicit auto column
          sizes to the widest child's max-content, laying every page out wider than
          the phone viewport and clipping the right side */}
      <div suppressHydrationWarning className="h-full grid grid-cols-1 lg:grid-cols-body overflow-x-clip w-full">
        <Sidebar />
        <div suppressHydrationWarning className="flex flex-col h-full w-full overflow-x-clip pt-[var(--mobile-topbar-height,5rem)] lg:pt-0">
          <div className="w-full max-w-full overflow-x-clip">
            {children}
          </div>
        </div>
      </div>
      <Footer />
      <MobileBottomNav />
      <InstallPrompt />
    </InterruptProvider>
  );
}
