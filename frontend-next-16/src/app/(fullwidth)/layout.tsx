'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import { SunIcon, MoonIcon } from '@heroicons/react/24/outline';
import { useParserStore } from '@/features/parser/store';

// Readers keep this group's own top bar. Every other page in the group is a game
// (or a toy): the sidebar already carries the brand, the account and the way
// home, so a second bar above the game only costs vertical space. Games get no
// bar, no offset (--fw-nav: 0px, which their height rules subtract) and fill
// the window.
const READER_PREFIXES = ['/text-parser', '/epub-reader', '/light-novel-reader'];

function FullWidthLayoutContent({
  children,
}: {
  children: React.ReactNode;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const pathname = usePathname() ?? '';
  const bare = !READER_PREFIXES.some(p => pathname.startsWith(p));
  // The store reads darkMode from localStorage when it is created, so the
  // server (always light) and the first client render could disagree. Apply
  // the stored theme only after mount; that is what lets this layout render
  // on the server at all (it used to be ssr:false, which left every page in
  // this group - text parser, EPUB reader - as an empty shell to crawlers).
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  const storedDarkMode = useParserStore(s => s.darkMode);
  const darkMode = mounted && storedDarkMode;
  const toggleDarkMode = useParserStore(s => s.toggleDarkMode);

  return (
    <div
      className={`${bare ? 'min-h-[calc(100dvh_-_var(--fw-nav,0px))]' : 'min-h-screen'} ${darkMode ? 'dark dark:bg-gray-900' : 'bg-gray-50'}`}
      style={bare ? ({ '--fw-nav': '0px' } as React.CSSProperties) : undefined}
    >
      {/* Mobile top bar - visible on small screens */}
  {!bare && <nav data-mobile-topbar className="lg:hidden bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700 shadow-sm fixed top-0 left-0 right-0 z-50">
        <div className="px-4 sm:px-6">
          <div className="flex justify-between items-center h-14">
            {/* Logo/Brand */}
            <Link 
              href="/" 
              className="flex items-center gap-2 text-lg font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent"
            >
              <span
                className="w-6 h-6 rounded-full flex items-center justify-center text-xs font-semibold border border-blue-500/60 dark:border-blue-300/50 text-blue-700 dark:text-blue-200"
                aria-hidden="true"
              >
                花
              </span>
              Hanabira
            </Link>

            {/* Right-side controls: theme toggle + menu */}
            <div className="flex items-center gap-1.5">
              <button
                onClick={toggleDarkMode}
                className="p-2 rounded-md text-slate-700 dark:text-gray-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800"
                aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                title={darkMode ? 'Light mode' : 'Dark mode'}
              >
                {darkMode ? (
                  <SunIcon className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <MoonIcon className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
              <button
                onClick={() => setMobileMenuOpen(!mobileMenuOpen)}
                className="p-2 rounded-md text-slate-700 dark:text-gray-200 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-gray-800"
                aria-label="Toggle menu"
              >
                {mobileMenuOpen ? (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                  </svg>
                ) : (
                  <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M4 6h16M4 12h16M4 18h16" />
                  </svg>
                )}
              </button>
            </div>
          </div>
        </div>

        {/* Mobile dropdown menu */}
        {mobileMenuOpen && (
          <div className="bg-white dark:bg-gray-900 border-t border-slate-200 dark:border-gray-700 shadow-lg">
            <div className="px-4 py-3 space-y-2">
              <Link
                href="/"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                Home
              </Link>
              <Link
                href="/user-dashboard"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                Dashboard
              </Link>
              <Link
                href="/podcasts"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                YouTube Library
              </Link>
              <Link
                href="/my-podcasts"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                My YouTube Library
              </Link>
              <Link
                href="/my-vocabulary"
                onClick={() => setMobileMenuOpen(false)}
                className="block px-3 py-2 text-sm text-slate-700 dark:text-gray-200 hover:bg-slate-100 dark:hover:bg-gray-800 rounded-lg transition-colors"
              >
                My Vocabulary
              </Link>
            </div>
          </div>
        )}
      </nav>}

      {/* Desktop navigation - only visible on large screens */}
  {!bare && <nav className="hidden lg:block bg-white dark:bg-gray-900 border-b border-slate-200 dark:border-gray-700 shadow-sm">
        <div className="max-w-full mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            {/* Logo/Brand */}
            <Link 
              href="/" 
              className="flex items-center gap-2 text-xl font-bold bg-gradient-to-r from-blue-600 to-indigo-600 bg-clip-text text-transparent hover:from-blue-700 hover:to-indigo-700 transition-all"
            >
              <span
                className="w-8 h-8 rounded-full flex items-center justify-center text-sm font-semibold border border-blue-500/60 dark:border-blue-300/50 text-blue-700 dark:text-blue-200"
                aria-hidden="true"
              >
                花
              </span>
              Hanabira
            </Link>

            {/* Right side navigation */}
            <div className="flex items-center gap-4">
              <Link
                href="/my-vocabulary"
                className="text-sm text-slate-700 dark:text-gray-200 hover:text-slate-900 dark:hover:text-white transition-colors"
              >
                My Vocabulary
              </Link>
              <button
                onClick={toggleDarkMode}
                className="text-slate-700 dark:text-gray-200 hover:text-slate-900 dark:hover:text-white"
                aria-label={darkMode ? 'Switch to light theme' : 'Switch to dark theme'}
                title={darkMode ? 'Light mode' : 'Dark mode'}
              >
                {darkMode ? (
                  <SunIcon className="h-5 w-5" aria-hidden="true" />
                ) : (
                  <MoonIcon className="h-5 w-5" aria-hidden="true" />
                )}
              </button>
            </div>
          </div>
        </div>
      </nav>}

      {/* Main content - full width */}
      <main data-fw-main className={bare ? 'w-full' : 'w-full lg:pt-0 pt-14'}>
        {children}
      </main>
    </div>
  );
}

// Server-rendered. Pages in this group that must stay client-only (games,
// readers touching window at render) wrap themselves in dynamic(..., { ssr:
// false }) - every current one does. Do the same for any new page here.
export default function FullWidthLayout({ children }: { children: React.ReactNode }) {
  return <FullWidthLayoutContent>{children}</FullWidthLayoutContent>;
}