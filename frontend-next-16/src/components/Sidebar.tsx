"use client";

import { useState, useEffect, useLayoutEffect, useCallback, useRef } from "react";
import type { JSX } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useUser } from "@/lib/localUser";
import { makeAuthenticatedRequest, getTokens } from "@/utils/api";

import UserDisplay from "@/components/UserDisplay";
import DueBadge from "@/components/DueBadge";
import StreakChip from "@/components/StreakChip";
import { StreakSessionEffects } from "@/components/StreakRepairBanner";
import { refreshStreak } from "@/hooks/useStreak";
import { JapaneseFlagIcon } from "@/components/FlagIcons";
import { getProfile, getProgress } from "@/lib/path-progress";
import { APP_VERSION_LABEL } from "@/constants/appVersion";
import { pruneVideoCaches } from "@/lib/storageJanitor";

// Cached YouTube subtitles were never evicted and could fill the origin's
// storage, breaking every later write. Trim them once per page load, at module
// evaluation - before any component effect writes. Re-fetching an evicted
// video is free (src/lib/storageJanitor.ts).
if (typeof window !== "undefined") pruneVideoCaches();

// Define interfaces for tokens and backend response
interface Tokens {
  idToken: string;
  accessToken: string;
}

interface NotifyResponse {
  message?: string;
  error?: string;
}

export default function Sidebar(): JSX.Element {
  const [active, setActive] = useState<boolean>(false);
  // null = saved preference not loaded yet; the sync effect below must not
  // write to localStorage before then, or it wipes the saved value on mount
  const [darkMode, setDarkMode] = useState<boolean | null>(null);
  const pathname = usePathname();
  const [collapsed, setCollapsed] = useState<boolean>(false);
  const [libraryOpen, setLibraryOpen] = useState<boolean>(false);
  const { user, isLoading } = useUser();
  // Guided-path presence - the "Start here" door shows for
  // ANYONE without a path, logged in or not; new signups are exactly who
  // must not lose it. localStorage read → mount-gated to avoid hydration drift.
  const [hasPath, setHasPath] = useState<boolean>(true);
  useEffect(() => {
    try {
      setHasPath(Boolean(getProfile("ja")) || Object.keys(getProgress("ja")).length > 0);
    } catch {
      setHasPath(false);
    }
  }, [user]);
  const [tokens, setTokens] = useState<Tokens>({ idToken: "", accessToken: "" });
  const mobileTopBarRef = useRef<HTMLDivElement | null>(null);
  
  // Randomly pick a branding theme: standard or all-Japanese
  // Use useState with default values to avoid hydration mismatch, then update in useEffect
  const [flowerIcon, setFlowerIcon] = useState<string>('花');
  const [brandName, setBrandName] = useState<string>('Hanabira');
  
  // Desktop sidebar sections: exclusive accordion - one section open at a
  // time keeps the link wall away, and every page load starts fully
  // collapsed. Labeled groups inside a section are a second accordion level
  // (openGroup, keyed "sectionKey/label") so big sections open to a handful
  // of rows. The section/group holding the current page gets accent text as
  // the orientation cue instead of auto-opening.
  const [openSection, setOpenSection] = useState<string | null>(null);
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  // Privacy: hide user identity for screen recording / sharing
  const [hideIdentity, setHideIdentity] = useState<boolean>(false);

  // Toggle dark mode by updating the document's root class
  useEffect(() => {
    if (darkMode === null) return;
    if (darkMode) {
      document.documentElement.classList.add("dark");
    } else {
      document.documentElement.classList.remove("dark");
    }
    // Guarded: the Sidebar is on every page, and a storage throw inside an
    // effect takes the whole page down when the origin's storage is full.
    try {
      localStorage.setItem("darkMode", darkMode ? "true" : "false");
    } catch {
      /* storage full/blocked */
    }
  }, [darkMode]);

  // Initialize dark mode from localStorage
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const savedDarkMode = localStorage.getItem("darkMode");
    setDarkMode(savedDarkMode === "true");
    
    // Initialize collapsed state from localStorage
    const savedCollapsed = localStorage.getItem("sidebarCollapsed");
    if (savedCollapsed === "true") {
      setCollapsed(true);
      // Set initial CSS custom property
      document.documentElement.style.setProperty('--sidebar-width', '64px');
    } else {
      // Set initial CSS custom property for expanded state
      document.documentElement.style.setProperty('--sidebar-width', '200px');
    }
    

    
    const savedHideIdentity = localStorage.getItem("sidebarHideIdentity");
    if (savedHideIdentity !== null) setHideIdentity(savedHideIdentity === "true");
    
  }, []);

  // Randomly pick a branding theme on mount: standard or all-Japanese
  useEffect(() => {
    const themes = [
      { icon: '花', name: 'Hanabira' },
      { icon: '花', name: '花びら' },
    ];
    const theme = themes[Math.floor(Math.random() * themes.length)];
    setFlowerIcon(theme.icon);
    setBrandName(theme.name);
  }, []);

  // Measure mobile top bar height and expose as CSS variable for content offset.
  useLayoutEffect(() => {
    const updateTopBarHeight = () => {
      if (typeof document === 'undefined') return;
      const lgBreakpoint = 1024; // Tailwind lg breakpoint
      if (window.innerWidth >= lgBreakpoint) {
        document.documentElement.style.setProperty('--mobile-topbar-height', '0px');
        return;
      }
      const el = mobileTopBarRef.current;
      const h = el ? el.offsetHeight : 0;
      document.documentElement.style.setProperty('--mobile-topbar-height', `${h}px`);
    };
    updateTopBarHeight();
    window.addEventListener('resize', updateTopBarHeight);
    return () => window.removeEventListener('resize', updateTopBarHeight);
  }, []);
  
  // Save collapsed state to localStorage
  useEffect(() => {
    try {
      localStorage.setItem("sidebarCollapsed", collapsed.toString());
    } catch {
      /* storage full/blocked */
    }
    
    // Update CSS custom property for grid layout
    if (typeof document !== 'undefined') {
      document.documentElement.style.setProperty(
        '--sidebar-width',
        collapsed ? '64px' : '200px'
      );
    }
  }, [collapsed]);
  
  useEffect(() => {
    try {
      localStorage.setItem("sidebarHideIdentity", hideIdentity.toString());
    } catch {
      /* storage full/blocked */
    }
  }, [hideIdentity]);

  
  // Sync dark mode changes from other components (Nav.tsx)
  useEffect(() => {
    const handleStorageChange = () => {
      const savedDarkMode = localStorage.getItem("darkMode");
      setDarkMode(savedDarkMode === "true");
    };
    
    window.addEventListener("storage", handleStorageChange);
    return () => window.removeEventListener("storage", handleStorageChange);
  }, []);

  // Fetch tokens when the user is available
  useEffect(() => {
    getTokens(setTokens);
  }, [user]);

  
  const notifyLogin = useCallback(async (userId: string): Promise<void> => {
    try {
      if (!tokens.idToken) {
        console.error("No ID token available.");
        return;
      }
      const notifyResponse: NotifyResponse = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/notify-login",
        tokens.idToken,
        { userId }
      );
      if (notifyResponse.message) {
        console.log("Notify login:", notifyResponse.message);
      } else if (notifyResponse.error) {
        console.error("Error notifying login:", notifyResponse.error);
      }

      // notify-login credits today's streak day - refresh the streak chip.
      refreshStreak();
    } catch (error: unknown) {
      if (error instanceof Error) {
        console.error("Error during notifyLogin:", error.message);
      } else {
        console.error("An unknown error occurred during notifyLogin", error);
      }
    }
  }, [tokens.idToken]);

  // When tokens are available, notify the backend
  useEffect(() => {
    if (tokens.idToken) {
      notifyLogin(user.sub ?? '');
    }
  }, [user, tokens.idToken, notifyLogin]);





  const showMenu = () => {
    setActive(!active);
  };

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && active) setActive(false);
    };
    document.addEventListener('keydown', handleKeyDown);
    return () => document.removeEventListener('keydown', handleKeyDown);
  }, [active]);

  // The mobile bottom nav's "More" tab toggles this menu (§4). Events keep the
  // two components decoupled - the bar never needs a handle on sidebar state,
  // it just tells the sidebar to flip and listens for the resulting state so
  // its own icon/label can follow (open -> "Close", closed -> "More").
  useEffect(() => {
    const toggle = () => setActive((prev) => !prev);
    document.addEventListener('hanabira:toggle-sidebar', toggle);
    return () => document.removeEventListener('hanabira:toggle-sidebar', toggle);
  }, []);

  useEffect(() => {
    document.dispatchEvent(new CustomEvent('hanabira:sidebar-state', { detail: { open: active } }));
  }, [active]);

  // A route change closes the phone menu - back/forward included. Left open, it
  // would sit over a phone game, whose bar has no MENU/CLOSE button.
  useEffect(() => {
    setActive(false);
  }, [pathname]);

  return (
  <div suppressHydrationWarning className={`sidebar-scroll flex flex-col items-center p-1 border-r border-gray-200 dark:border-[#4c566a] fixed w-full bg-[#eceff4] dark:bg-[#2e3440] lg:sticky top-0 lg:max-h-screen lg:overflow-y-auto z-20 lg:z-10 transition-all duration-300 ${collapsed ? 'lg:w-16' : 'lg:w-[200px]'}`}>

      {/* Once-per-session streak side effects (repair eligibility, freeze toasts) */}
      <StreakSessionEffects />

      <div className="flex lg:flex-col items-center justify-between w-full p-1 px-4 lg:p-0">
        {/* Mobile Top Bar - Optimized Layout */}
  <div ref={mobileTopBarRef} className={`fixed top-0 left-0 right-0 flex lg:hidden items-center justify-between w-full bg-white dark:bg-gray-900 shadow-md z-50 p-2 px-4`}>
          {/* Hanabira Branding - Left Side */}
          <div className="flex-shrink-0">
            <Link href="/" className="flex items-center gap-2.5">
              <span
                suppressHydrationWarning
                className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold border border-blue-500/60 dark:border-blue-300/50 text-blue-700 dark:text-blue-200 text-[13px]`}
                aria-hidden="true"
              >
                {flowerIcon}
              </span>
              {/* Ultra-narrow screens (<360px): icon-only brand so the
                  logged-in controls row never pushes MENU off-screen.
                  Not an <h1>: the brand sits on every page, so each page's
                  own heading must be its only h1. */}
              <p suppressHydrationWarning className={`max-[359px]:hidden text-blue-900 dark:text-blue-300 font-semibold tracking-tight text-xl`}>
                {brandName}
              </p>
            </Link>
            <p className="max-[359px]:hidden text-center text-blue-900/90 dark:text-blue-300/60 text-xs">
              {APP_VERSION_LABEL}
            </p>
          </div>

          {/* Right Side Controls - kept to four items so the bar fits 360px
              logged in; dark mode, Discord and Logout live in the
              mobile menu overlay instead */}
          <div className="flex items-center gap-1.5 min-w-0">
            {/* Due reviews chip */}
            <DueBadge />

            {/* Streak chip */}
            <StreakChip />

            {/* User Avatar or Login Link */}
            <Link
                href="/user-dashboard"
                aria-label="User Dashboard"
                className="flex-shrink-0 w-8 h-8 rounded-full bg-blue-500 hover:bg-blue-600 transition-colors flex items-center justify-center text-white font-bold text-xs"
                title={hideIdentity ? 'User (identity hidden)' : (user.name || user.email || 'User')}
              >
                {hideIdentity ? '?' : (user.name?.[0] || user.email?.[0] || 'U').toUpperCase()}
              </Link>

            {/* Menu Button - Far Right */}
            <button
              onClick={showMenu}
              className="flex-shrink-0 pl-1 text-primary dark:text-white text-lg font-bold focus:outline-none"
            >
              {active ? "CLOSE" : "MENU"}
            </button>
          </div>
        </div>

        {/* Desktop Branding Section - Compact */}
        <div className={`hidden lg:block text-center w-full ${collapsed ? 'lg:px-0 lg:mt-1' : 'lg:mt-2'}`}>
          <Link href="/" className={`dashboardOptionHeader ${collapsed ? 'justify-center' : 'flex flex-col items-center'}`}>
            {collapsed ? (
              <p className={`text-blue-900 dark:text-blue-300 font-bold transition-all text-center text-3xl`}>
                {flowerIcon}
              </p>
            ) : (
              <div className="flex flex-col items-start mb-0.5">
                <div className="flex items-center gap-2">
                  <span
                    className={`w-7 h-7 rounded-full flex items-center justify-center font-semibold border border-blue-500/60 dark:border-blue-300/50 text-blue-700 dark:text-blue-200 text-sm`}
                    aria-hidden="true"
                  >
                    {flowerIcon}
                  </span>
                  <p suppressHydrationWarning className={`text-blue-900 dark:text-blue-300 font-semibold tracking-tight ${
                    brandName === '花びら' ? 'text-2xl' : 'text-3xl'
                  }`}>
                    {brandName}
                  </p>
                </div>
                <p className="text-blue-700 dark:text-blue-400 text-[10px] leading-tight ml-9 opacity-70">
                  一輪の花、一ひらの花びら
                </p>
              </div>
            )}
          </Link>
          
          {/* Compact Controls Row: Collapse Toggle, Dark Mode */}
          {!collapsed && (
            <div className="flex flex-wrap items-center justify-center gap-2 mt-2 w-full px-2">
              {/* Due reviews chip */}
              <DueBadge />

              {/* Streak chip */}
              <StreakChip align="left" />

              {/* Collapse Toggle */}
              <button
                onClick={() => setCollapsed(!collapsed)}
                className="p-1.5 hover:bg-[#88c0d0]/20 dark:hover:bg-[#434c5e] rounded-lg transition-colors"
                title="Collapse sidebar"
              >
                <ChevronLeftIcon />
              </button>

              {/* Dark Mode Toggle */}
              <div
                className="p-1.5 border-2 dark:border-[#4c566a] h-8 w-8 flex items-center justify-center rounded-full cursor-pointer hover:bg-[#88c0d0]/20 dark:hover:bg-[#434c5e] transition-colors"
                onClick={() => {
                  setDarkMode(!darkMode);
                }}
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <MoonIcon /> : <SunIcon />}
              </div>

            </div>
          )}

          {/* User Display - Compact */}
          {!collapsed && (
            <div className="flex items-center">
              <div className="flex-1 min-w-0">
                <UserDisplay hideIdentity={hideIdentity} />
              </div>
              <button
                  onClick={() => setHideIdentity(!hideIdentity)}
                  className="flex-shrink-0 p-1 mr-2 rounded text-gray-400 hover:text-gray-600 dark:hover:text-gray-200 transition-colors"
                  title={hideIdentity ? 'Show identity' : 'Hide identity (for screen recording)'}
                >
                  {hideIdentity ? <EyeOffIcon /> : <EyeIcon />}
                </button>
            </div>
          )}
          
          {/* Expand Toggle Button (Collapsed State Only) */}
          {collapsed && (
            <button
              onClick={() => setCollapsed(!collapsed)}
              className="hidden lg:flex items-center justify-center mt-2 p-1.5 hover:bg-[#88c0d0]/20 dark:hover:bg-[#434c5e] rounded-lg transition-colors w-full"
              title="Expand sidebar"
            >
              <ChevronRightIcon />
            </button>
          )}
          
          {/* Compact User Info when collapsed */}
          {collapsed && user && (
            <div className="hidden lg:flex flex-col items-center mt-3 w-full">
              <Link
                href="/user-dashboard"
                aria-label="User Dashboard"
                className="w-9 h-9 rounded-full bg-blue-500 hover:bg-blue-600 transition-colors flex items-center justify-center text-white font-bold text-xs"
                title={hideIdentity ? 'User (identity hidden)' : (user.name || 'User')}
              >
                {hideIdentity ? '?' : (user.name?.[0] || 'U').toUpperCase()}
              </Link>
            </div>
          )}

          {/* Due reviews chip in collapsed view */}
          {collapsed && (
            <div className="hidden lg:flex items-center justify-center mt-3 w-full">
              <DueBadge />
            </div>
          )}

          {/* Streak chip in collapsed view */}
          {collapsed && (
            <div className="hidden lg:flex items-center justify-center mt-3 w-full">
              <StreakChip align="left" />
            </div>
          )}
          
          {/* Dark Mode Toggle in collapsed view */}
          {collapsed && (
            <div className="hidden lg:flex items-center justify-center mt-3 w-full">
              <div
                className="p-1.5 border-2 h-8 w-8 flex items-center justify-center rounded-full cursor-pointer hover:bg-[#88c0d0]/20 dark:hover:bg-[#434c5e] transition-colors"
                onClick={() => {
                  setDarkMode(!darkMode);
                }}
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <MoonIcon /> : <SunIcon />}
              </div>
            </div>
          )}

          {/* Discord icon in collapsed view */}
          {collapsed && (
            <div className="hidden lg:flex flex-col items-center gap-1 mt-3 w-full">
              <a
                href="https://discord.com/invite/afefVyfAkH"
                target="_blank"
                rel="noopener noreferrer"
                className="h-8 w-8 flex items-center justify-center rounded-full text-[#5865F2] dark:text-[#7289da] hover:bg-[#5865F2]/10 dark:hover:bg-[#5865F2]/20 transition-colors"
                title="Join our Discord"
              >
                <DiscordIcon />
              </a>
            </div>
          )}
        </div>

        {/* Desktop Sidebar (visible on lg and up) */}
        <div className={`items-center hidden lg:flex flex-col w-full transition-all ${collapsed ? 'overflow-hidden' : ''}`}>
          <div className="flex flex-col w-full mt-4">
            {!collapsed && <hr className="mx-2 mb-1 border-gray-200 dark:border-[#4c566a]" />}

            {/* The guided path is the beginner product - it needs a door that
                stays put. Before a path exists it invites; after, it resumes. */}
            {!collapsed && (
              <Link
                href={hasPath ? "/learn" : "/start"}
                aria-current={pathname === '/learn' ? 'page' : undefined}
                className="mx-2 mt-1 mb-2 flex items-center gap-2 px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/30 text-blue-700 dark:text-blue-300 text-xs font-semibold hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
              >
                <MapIcon />
                <span className="whitespace-nowrap">{hasPath ? "Your learning path →" : "New? Start here →"}</span>
              </Link>
            )}
            {collapsed && (
              <Link
                href={hasPath ? "/learn" : "/start"}
                title={hasPath ? "Your learning path" : "Start here"}
                aria-label={hasPath ? "Your learning path" : "Start here"}
                className="mx-2 mt-1 mb-1 flex items-center justify-center px-3 py-2 rounded-lg bg-blue-50 dark:bg-blue-900/20 border border-blue-200 dark:border-blue-800/30 text-blue-700 dark:text-blue-300 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors"
              >
                <MapIcon className="w-5 h-5" />
              </Link>
            )}

            <Link
              href="/user-dashboard"
              className={collapsed ? "dashboardOptionCollapsed" : "dashboardOption py-2 px-3 text-sm gap-2"}
              aria-current={pathname === '/user-dashboard' ? 'page' : undefined}
              title={collapsed ? "User Dashboard" : ""}
            >
              <UserIcon />
              {!collapsed && "User Dashboard"}
            </Link>

            {/* Exclusive accordion: one section open at a time, auto-opens the
                section holding the current page. Full catalog, no link wall. */}
            {!collapsed && (
              <nav className="mt-3" aria-label="Site sections">
                {NAV_SECTIONS.map((section) => {
                  const isOpen = openSection === section.key;
                  const containsActive = section.groups.some((g) =>
                    g.links.some((l) => l.href.split("?")[0] === pathname)
                  );
                  const SectionIcon = section.icon;
                  return (
                    <div key={section.key}>
                      <button
                        type="button"
                        onClick={() => setOpenSection(isOpen ? null : section.key)}
                        aria-expanded={isOpen}
                        className={`w-full flex items-center gap-2 px-3 py-2 rounded-md text-sm font-semibold transition-colors hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] ${
                          containsActive && !isOpen
                            ? 'text-[#5e81ac] dark:text-[#88c0d0]'
                            : 'text-gray-700 dark:text-[#d8dee9]'
                        }`}
                      >
                        <SectionIcon />
                        <span>{section.title}</span>
                        <span className={`ml-auto transition-transform duration-200 ${isOpen ? 'rotate-180' : ''}`}>
                          <ChevronDownIcon />
                        </span>
                      </button>
                      {isOpen && (
                        <div className="ml-5 pl-1.5 mb-2 border-l border-gray-200 dark:border-[#4c566a]/60">
                          {section.groups.map((group, gi) => {
                            const groupKey = group.label ? `${section.key}/${group.label}` : null;
                            const groupOpen = !groupKey || openGroup === groupKey;
                            const groupActive = group.links.some(
                              (l) => l.href.split("?")[0] === pathname
                            );
                            const links = group.links
                              .filter((link) => !link.devOnly || process.env.NODE_ENV === 'development')
                              .map((link) => (
                                <Link
                                  key={`${link.href}-${link.label}`}
                                  href={link.href}
                                  className={`dashboardOption py-2 px-2.5 text-sm${link.emphasis ? ' font-medium' : ''}${link.accent ? ' font-medium text-violet-600 dark:text-violet-400' : ''}${link.indent ? ' pl-6' : ''}`}
                                  aria-current={pathname === link.href.split("?")[0] ? 'page' : undefined}
                                >
                                  <span className="flex-1">{link.label}</span>
                                </Link>
                              ));
                            if (!groupKey) return <div key={gi}>{links}</div>;
                            return (
                              <div key={groupKey}>
                                <button
                                  type="button"
                                  onClick={() => setOpenGroup(groupOpen ? null : groupKey)}
                                  aria-expanded={groupOpen}
                                  className={`w-full flex items-center justify-between gap-1 pl-2.5 pr-2 py-1.5 mt-1 rounded text-[10px] font-semibold uppercase tracking-widest transition-colors hover:text-[#5e81ac] dark:hover:text-[#88c0d0] ${
                                    groupActive && !groupOpen
                                      ? 'text-[#5e81ac] dark:text-[#88c0d0]'
                                      : 'text-gray-400 dark:text-gray-500'
                                  }`}
                                >
                                  <span className="text-left">{group.label}</span>
                                  <span className={`flex-shrink-0 transition-transform duration-200 ${groupOpen ? 'rotate-180' : ''}`}>
                                    <ChevronDownIcon className="w-3 h-3" />
                                  </span>
                                </button>
                                {groupOpen && links}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </nav>
            )}

            {/* Quiet footer - meta links, community, version */}
            {!collapsed && (
              <>
                <hr className="mx-2 mt-4 border-gray-200 dark:border-[#4c566a]" />
                <div className="mt-2 flex items-center justify-center gap-0.5 text-xs">
                  <Link
                    href="/about"
                    className="px-2 py-1 rounded text-gray-500 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] transition-colors"
                    aria-current={pathname === '/about' ? 'page' : undefined}
                  >
                    About
                  </Link>
                </div>
                <div className="flex items-center justify-center gap-3 mt-1">
                  <a
                    href="https://discord.com/invite/afefVyfAkH"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="p-1.5 h-7 w-7 flex items-center justify-center rounded-full text-[#5865F2] dark:text-[#7289da] hover:bg-[#5865F2]/10 dark:hover:bg-[#5865F2]/20 transition-colors"
                    title="Join our Discord"
                  >
                    <DiscordIcon />
                  </a>
                </div>
                <div className="mt-1.5 text-center text-[10px] leading-tight text-blue-900/60 dark:text-blue-300/40">
                  <p>{APP_VERSION_LABEL}</p>
                  <p>Open-Source</p>
                </div>
              </>
            )}

            <div className="pb-8" />
          </div>
        </div>

        {/* Mobile Logout lives in the menu overlay; top bar shows Login only when logged out */}
      </div>

      {/* Mobile Menu */}
      <div
        id="menu"
        className={
          active
            ? "fixed inset-0 lg:hidden w-full h-screen bg-[#fafafb] dark:bg-[#2e3440] text-black dark:text-white overflow-y-auto z-40 pt-20 px-4"
            : "hidden"
        }
        style={{
          backgroundImage: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 56 28' width='56' height='28'%3E%3Cpath fill='%238fabb9' fill-opacity='0.15' d='M56 26v2h-7.75c2.3-1.27 4.94-2 7.75-2zm-26 2a2 2 0 1 0-4 0h-4.09A25.98 25.98 0 0 0 0 16v-2c.67 0 1.34.02 2 .07V14a2 2 0 0 0-2-2v-2a4 4 0 0 1 3.98 3.6 28.09 28.09 0 0 1 2.8-3.86A8 8 0 0 0 0 6V4a9.99 9.99 0 0 1 8.17 4.23c.94-.95 1.96-1.83 3.03-2.63A13.98 13.98 0 0 0 0 0h7.75c2 1.1 3.73 2.63 5.1 4.45 1.12-.72 2.3-1.37 3.53-1.93A20.1 20.1 0 0 0 14.28 0h2.7c.45.56.88 1.14 1.29 1.74 1.3-.48 2.63-.87 4-1.15-.11-.2-.23-.4-.36-.59H26v.07a28.4 28.4 0 0 1 4 0V0h4.09l-.37.59c1.38.28 2.72.67 4.01 1.15.4-.6.84-1.18 1.3-1.74h2.69a20.1 20.1 0 0 0-2.1 2.52c1.23.56 2.41 1.2 3.54 1.93A16.08 16.08 0 0 1 48.25 0H56c-4.58 0-8.65 2.2-11.2 5.6 1.07.8 2.09 1.68 3.03 2.63A9.99 9.99 0 0 1 56 4v2a8 8 0 0 0-6.77 3.74c1.03 1.2 1.97 2.5 2.79 3.86A4 4 0 0 1 56 10v2a2 2 0 0 0-2 2.07 28.4 28.4 0 0 1 2-.07v2c-9.2 0-17.3 4.78-21.91 12H30zM7.75 28H0v-2c2.81 0 5.46.73 7.75 2zM56 20v2c-5.6 0-10.65 2.3-14.28 6h-2.7c4.04-4.89 10.15-8 16.98-8zm-39.03 8h-2.69C10.65 24.3 5.6 22 0 22v-2c6.83 0 12.94 3.11 16.97 8zm15.01-.4a28.09 28.09 0 0 1 2.8-3.86 8 8 0 0 0-13.55 0c1.03 1.2 1.97 2.5 2.79 3.86a4 4 0 0 1 7.96 0zm14.29-11.86c1.3-.48 2.63-.87 4-1.15a25.99 25.99 0 0 0-44.55 0c1.38.28 2.72.67 4.01 1.15a21.98 21.98 0 0 1 36.54 0zm-5.43 2.71c1.13-.72 2.3-1.37 3.54-1.93a19.98 19.98 0 0 0-32.76 0c1.23.56 2.41 1.2 3.54 1.93a15.98 15.98 0 0 1 25.68 0zm-4.67 3.78c.94-.95 1.96-1.83 3.03-2.63a13.98 13.98 0 0 0-22.4 0c1.07.8 2.09 1.68 3.03 2.63a9.99 9.99 0 0 1 16.34 0z'%3E%3C/path%3E%3C/svg%3E")`
        }}
      >
        <div className="space-y-2">
            {/* Controls relocated from the top bar: dark mode, community, session */}
            <div className="flex items-center gap-2 pb-1">
              <button
                type="button"
                className="p-1 border-2 border-gray-300 dark:border-[#4c566a] h-9 w-9 flex items-center justify-center rounded-full cursor-pointer hover:bg-[#88c0d0]/20 dark:hover:bg-[#434c5e] transition-colors"
                onClick={() => {
                  setDarkMode(!darkMode);
                }}
                title={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
                aria-label={darkMode ? 'Switch to light mode' : 'Switch to dark mode'}
              >
                {darkMode ? <MoonIcon /> : <SunIcon />}
              </button>
              <a
                href="https://discord.com/invite/afefVyfAkH"
                target="_blank"
                rel="noopener noreferrer"
                className="p-1 h-9 w-9 flex items-center justify-center rounded-full text-[#5865F2] dark:text-[#7289da] hover:bg-[#5865F2]/10 dark:hover:bg-[#5865F2]/20 transition-colors"
                title="Join our Discord"
              >
                <DiscordIcon />
              </a>
            </div>

            <Link onClick={showMenu} href="/my-podcasts" className="flex items-center gap-1.5 py-2 px-2.5 rounded-lg bg-white dark:bg-[#3b4252] border border-gray-200 dark:border-[#4c566a] shadow-sm hover:bg-gray-50 dark:hover:bg-[#434c5e] transition-colors">
              <span className="shrink-0 w-5 h-5 rounded bg-gray-900 dark:bg-[#2e3440] text-white dark:text-[#88c0d0] flex items-center justify-center">
                <svg viewBox="0 0 20 20" fill="currentColor" className="w-3 h-3 translate-x-px" aria-hidden="true">
                  <path d="M6.3 2.84A1.5 1.5 0 0 0 4 4.11v11.78a1.5 1.5 0 0 0 2.3 1.27l9.344-5.891a1.5 1.5 0 0 0 0-2.538L6.3 2.841Z" />
                </svg>
              </span>
              <span className="text-sm font-semibold leading-tight whitespace-nowrap text-gray-900 dark:text-[#eceff4]">My videos</span>
            </Link>

            {/* Dashboard + Start here - 2 columns, one line each */}
            <div className="grid grid-cols-2 gap-2">
              <Link onClick={showMenu} href="/user-dashboard" className="flex items-center gap-2 py-2 px-3 bg-blue-50 dark:bg-blue-900/20 rounded-lg border border-blue-200 dark:border-blue-800/30 hover:bg-blue-100 dark:hover:bg-blue-900/30 transition-colors">
                <span className="shrink-0"><UserIcon /></span>
                <span className="min-w-0 truncate text-sm font-medium leading-tight">Dashboard</span>
              </Link>

              {/* The path keeps its door on mobile too - invite, then resume. */}
              <Link onClick={showMenu} href={hasPath ? "/learn" : "/start"} className="flex items-center gap-2 py-2 px-3 bg-green-50 dark:bg-green-900/20 rounded-lg border border-green-200 dark:border-green-800/30 text-green-700 dark:text-green-300 hover:bg-green-100 dark:hover:bg-green-900/30 transition-colors">
                <span className="shrink-0"><SparklesIcon /></span>
                <span className="min-w-0 truncate text-sm font-semibold leading-tight">{hasPath ? "Your path" : "Start here"}</span>
              </Link>
            </div>

            <details className="group">
              <summary className="cursor-pointer list-none">
                <div className="flex items-center justify-between py-2 px-3 bg-[#88c0d0]/20 dark:bg-[#5e81ac]/20 text-[#2e3440] dark:text-[#eceff4] rounded-lg border border-[#88c0d0]/30 dark:border-[#5e81ac]/30">
                  <div className="flex items-center gap-2">
                    <DocumentIcon />
                    <span className="font-semibold text-sm">Text &amp; Analysis</span>
                  </div>
                  <svg className="w-4 h-4 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </summary>
              <div className="mt-1.5 p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 hidden group-open:grid grid-cols-2 gap-2">
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/text-parser">
                  <DocumentIcon />
                  <span className="text-sm flex-1">Text Parser</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/text-parser?type=youtube">
                  <VideoIcon />
                  <span className="text-sm flex-1">YouTube Immersion</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/epub-reader">
                  <BookIcon />
                  <span className="text-sm flex-1">EPUB Reader</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/manga-reader">
                  <BookIcon />
                  <span className="text-sm flex-1">Online Manga Reader</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/light-novel-reader">
                  <BookIcon />
                  <span className="text-sm flex-1">Light Novel Reader</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/mokuro-reader">
                  <BookIcon />
                  <span className="text-sm">Self-hosted Mokuro</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/ichiran">
                  <AnalyticsIcon />
                  <span className="text-sm">Word Breakdown</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/sentence-analysis">
                  <AnalyticsIcon />
                  <span className="text-sm">Sentence Analysis</span>
                </Link>
              </div>
            </details>

            <details className="group">
              <summary className="cursor-pointer list-none">
                <div className="flex items-center justify-between py-2 px-3 bg-[#88c0d0]/20 dark:bg-[#5e81ac]/20 text-[#2e3440] dark:text-[#eceff4] rounded-lg border border-[#88c0d0]/30 dark:border-[#5e81ac]/30">
                  <div className="flex items-center gap-2">
                    <AnalyticsIcon />
                    <span className="font-semibold text-sm">Maps &amp; Graphs</span>
                  </div>
                  <svg className="w-4 h-4 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </summary>
              <div className="mt-1.5 p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 hidden group-open:grid grid-cols-2 gap-2">
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/grammar-graph">
                  <AnalyticsIcon />
                  <span className="text-sm flex-1">Sentence Analyzer</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/word-relations">
                  <LinkIcon />
                  <span className="text-sm flex-1">Word Web</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/knowledge-map">
                  <AnalyticsIcon />
                  <span className="text-sm flex-1">Vocabulary Map</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/grammar-map">
                  <AnalyticsIcon />
                  <span className="text-sm">Grammar Navigator</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/user-dashboard?tab=words">
                  <AnalyticsIcon />
                  <span className="text-sm">My Words</span>
                </Link>
              </div>
            </details>

            <details className="group">
              <summary className="cursor-pointer list-none">
                <div className={`flex items-center justify-between py-2 px-3 text-[#2e3440] dark:text-[#eceff4] rounded-lg border bg-[#5e81ac]/20 dark:bg-[#5e81ac]/20 border-[#5e81ac]/30 dark:border-[#5e81ac]/30`}>
                  <div className="flex items-center gap-2">
                    <BookIcon />
                    <span className="font-semibold text-sm">
                      <span className="inline-flex items-center gap-1.5"><JapaneseFlagIcon size={14} /> Japanese Learning</span>
                    </span>
                  </div>
                  <svg className="w-4 h-4 transition-transform group-open:rotate-180" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                  </svg>
                </div>
              </summary>
              <div className="mt-1.5 p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 hidden group-open:grid grid-cols-2 gap-2">
                {/* Japanese: one switch by topic instead of twenty-six links at once */}
                <MobileJapaneseTopics onNavigate={showMenu} />
              </div>
            </details>

            {/* Library; the open panel drops in full width below */}
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => setLibraryOpen((open) => !open)}
                aria-expanded={libraryOpen}
                className="flex-1 min-w-0 flex items-center justify-between py-2 px-3 bg-[#8fbcbb]/20 dark:bg-[#8fbcbb]/20 text-[#2e3440] dark:text-[#eceff4] rounded-lg border border-[#8fbcbb]/30 dark:border-[#8fbcbb]/30"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <LibraryIcon />
                  <span className="font-semibold text-sm whitespace-nowrap">Library</span>
                </span>
                <svg className={`w-4 h-4 shrink-0 transition-transform ${libraryOpen ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                </svg>
              </button>
            </div>
            {libraryOpen && (
              <div className="mt-1.5 p-2 bg-white dark:bg-gray-700 rounded-lg border border-gray-200 dark:border-gray-600 grid grid-cols-2 gap-2">
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/comprehensible">
                  <LibraryIcon />
                  <span className="text-sm">Ready for You</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/subtitle-library">
                  <VideoIcon />
                  <span className="text-sm">Movie Library</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/podcasts">
                  <LibraryIcon />
                  <span className="text-sm">Video Library</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/my-podcasts">
                  <VideoIcon />
                  <span className="text-sm">My Videos</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/my-vocabulary">
                  <BookIcon />
                  <span className="text-sm">My Vocabulary</span>
                </Link>
                <Link onClick={showMenu} className="flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors" href="/content">
                  <DocumentIcon />
                  <span className="text-sm">Content Hub</span>
                </Link>
              </div>
            )}

        </div>


      </div>
    </div>
  );
}




// SunIcon Component
const SunIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-6 h-6"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M12 3v2.25m6.364.386-1.591 1.591M21 12h-2.25m-.386 6.364-1.591-1.591M12 18.75V21m-4.773-4.227-1.591 1.591M5.25 12H3m4.227-4.773L5.636 5.636M15.75 12a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0Z"
    />
  </svg>
);

// MoonIcon Component
const MoonIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={1.5}
    stroke="currentColor"
    className="w-6 h-6"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M21.752 15.002A9.72 9.72 0 0 1 18 15.75c-5.385 0-9.75-4.365-9.75-9.75 0-1.33.266-2.597.748-3.752A9.753 9.753 0 0 0 3 11.25C3 16.635 7.365 21 12.75 21a9.753 9.753 0 0 0 9.002-5.998Z"
    />
  </svg>
);

// ChevronLeftIcon Component
const ChevronLeftIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M18.75 19.5l-7.5-7.5 7.5-7.5m-6 15L5.25 12l7.5-7.5"
    />
  </svg>
);

// ChevronRightIcon Component
const ChevronRightIcon = () => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className="w-5 h-5"
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M11.25 4.5l7.5 7.5-7.5 7.5m-6-15l7.5 7.5-7.5 7.5"
    />
  </svg>
);

// ChevronDownIcon Component
const ChevronDownIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg
    xmlns="http://www.w3.org/2000/svg"
    fill="none"
    viewBox="0 0 24 24"
    strokeWidth={2}
    stroke="currentColor"
    className={`${className} transition-transform`}
  >
    <path
      strokeLinecap="round"
      strokeLinejoin="round"
      d="M19.5 8.25l-7.5 7.5-7.5-7.5"
    />
  </svg>
);

// Icon Components for Collapsed Sidebar
const UserIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M15.75 6a3.75 3.75 0 1 1-7.5 0 3.75 3.75 0 0 1 7.5 0ZM4.501 20.118a7.5 7.5 0 0 1 14.998 0A17.933 17.933 0 0 1 12 21.75c-2.676 0-5.216-.584-7.499-1.632Z" />
  </svg>
);




const DocumentIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M19.5 14.25v-2.625a3.375 3.375 0 0 0-3.375-3.375h-1.5A1.125 1.125 0 0 1 13.5 7.125v-1.5a3.375 3.375 0 0 0-3.375-3.375H8.25m0 12.75h7.5m-7.5 3H12M10.5 2.25H5.625c-.621 0-1.125.504-1.125 1.125v17.25c0 .621.504 1.125 1.125 1.125h12.75c.621 0 1.125-.504 1.125-1.125V11.25a9 9 0 0 0-9-9Z" />
  </svg>
);

const VideoIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="m15.75 10.5 4.72-4.72a.75.75 0 0 1 1.28.53v11.38a.75.75 0 0 1-1.28.53l-4.72-4.72M4.5 18.75h9a2.25 2.25 0 0 0 2.25-2.25v-9a2.25 2.25 0 0 0-2.25-2.25h-9A2.25 2.25 0 0 0 2.25 7.5v9a2.25 2.25 0 0 0 2.25 2.25Z" />
  </svg>
);


const LinkIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M13.19 8.688a4.5 4.5 0 0 1 1.242 7.244l-4.5 4.5a4.5 4.5 0 0 1-6.364-6.364l1.757-1.757m13.35-.622 1.757-1.757a4.5 4.5 0 0 0-6.364-6.364l-4.5 4.5a4.5 4.5 0 0 0 1.242 7.244" />
  </svg>
);

const AnalyticsIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M10.5 6a7.5 7.5 0 1 0 7.5 7.5h-7.5V6Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M13.5 10.5H21A7.5 7.5 0 0 0 13.5 3v7.5Z" />
  </svg>
);


const BookIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M12 6.042A8.967 8.967 0 0 0 6 3.75c-1.052 0-2.062.18-3 .512v14.25A8.987 8.987 0 0 1 6 18c2.305 0 4.408.867 6 2.292m0-14.25a8.966 8.966 0 0 1 6-2.292c1.052 0 2.062.18 3 .512v14.25A8.987 8.987 0 0 0 18 18a8.967 8.967 0 0 0-6 2.292m0-14.25v14.25" />
  </svg>
);

const LibraryIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M6.429 9.75 2.25 12l4.179 2.25m0-4.5 5.571 3 5.571-3m-11.142 0L2.25 7.5 12 2.25l9.75 5.25-4.179 2.25m0 0L21.75 12l-4.179 2.25m0 0 4.179 2.25L12 21.75 2.25 16.5l4.179-2.25m11.142 0-5.571 3-5.571-3" />
  </svg>
);



const SparklesIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-5 h-5">
    <path strokeLinecap="round" strokeLinejoin="round" d="M9.813 15.904 9 18.75l-.813-2.846a4.5 4.5 0 0 0-3.09-3.09L2.25 12l2.846-.813a4.5 4.5 0 0 0 3.09-3.09L9 5.25l.813 2.846a4.5 4.5 0 0 0 3.09 3.09L15.75 12l-2.846.813a4.5 4.5 0 0 0-3.09 3.09ZM18.259 8.715 18 9.75l-.259-1.035a3.375 3.375 0 0 0-2.455-2.456L14.25 6l1.036-.259a3.375 3.375 0 0 0 2.455-2.456L18 2.25l.259 1.035a3.375 3.375 0 0 0 2.456 2.456L21.75 6l-1.035.259a3.375 3.375 0 0 0-2.456 2.456ZM16.894 20.567 16.5 21.75l-.394-1.183a2.25 2.25 0 0 0-1.423-1.423L13.5 18.75l1.183-.394a2.25 2.25 0 0 0 1.423-1.423l.394-1.183.394 1.183a2.25 2.25 0 0 0 1.423 1.423l1.183.394-1.183.394a2.25 2.25 0 0 0-1.423 1.423Z" />
  </svg>
);

// MapIcon Component (guided-path door)
const MapIcon = ({ className = "w-4 h-4" }: { className?: string }) => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className={`${className} flex-shrink-0`}>
    <path strokeLinecap="round" strokeLinejoin="round" d="M9 6.75V15m6-6v8.25m.503 3.498 4.875-2.437c.381-.19.622-.58.622-1.006V4.82c0-.836-.88-1.38-1.628-1.006l-3.869 1.934c-.317.159-.69.159-1.006 0L9.503 3.252a1.125 1.125 0 0 0-1.006 0L3.622 5.689C3.24 5.88 3 6.27 3 6.695V19.18c0 .836.88 1.38 1.628 1.006l3.869-1.934c.317-.159.69-.159 1.006 0l4.994 2.497c.317.158.69.158 1.006 0Z" />
  </svg>
);

const DiscordIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" fill="currentColor" className="w-5 h-5">
    <path d="M20.317 4.37a19.791 19.791 0 0 0-4.885-1.515.074.074 0 0 0-.079.037c-.21.375-.444.864-.608 1.25a18.27 18.27 0 0 0-5.487 0 12.64 12.64 0 0 0-.617-1.25.077.077 0 0 0-.079-.037A19.736 19.736 0 0 0 3.677 4.37a.07.07 0 0 0-.032.027C.533 9.046-.32 13.58.099 18.057c.002.022.015.043.031.056a19.9 19.9 0 0 0 5.993 3.03.078.078 0 0 0 .084-.028c.462-.63.874-1.295 1.226-1.994a.076.076 0 0 0-.041-.106 13.107 13.107 0 0 1-1.872-.892.077.077 0 0 1-.008-.128 10.2 10.2 0 0 0 .372-.292.074.074 0 0 1 .077-.01c3.928 1.793 8.18 1.793 12.062 0a.074.074 0 0 1 .078.01c.12.098.246.198.373.292a.077.077 0 0 1-.006.127 12.299 12.299 0 0 1-1.873.892.077.077 0 0 0-.041.107c.36.698.772 1.362 1.225 1.993a.076.076 0 0 0 .084.028 19.839 19.839 0 0 0 6.002-3.03.077.077 0 0 0 .032-.054c.5-5.177-.838-9.674-3.549-13.66a.061.061 0 0 0-.031-.03zM8.02 15.33c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.956-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.956 2.418-2.157 2.418zm7.975 0c-1.183 0-2.157-1.085-2.157-2.419 0-1.333.955-2.419 2.157-2.419 1.21 0 2.176 1.096 2.157 2.42 0 1.333-.946 2.418-2.157 2.418z" />
  </svg>
);

const EyeIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M2.036 12.322a1.012 1.012 0 0 1 0-.639C3.423 7.51 7.36 4.5 12 4.5c4.638 0 8.573 3.007 9.963 7.178.07.207.07.431 0 .639C20.577 16.49 16.64 19.5 12 19.5c-4.638 0-8.573-3.007-9.963-7.178Z" />
    <path strokeLinecap="round" strokeLinejoin="round" d="M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z" />
  </svg>
);

const EyeOffIcon = () => (
  <svg xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24" strokeWidth={1.5} stroke="currentColor" className="w-4 h-4">
    <path strokeLinecap="round" strokeLinejoin="round" d="M3.98 8.223A10.477 10.477 0 0 0 1.934 12C3.226 16.338 7.244 19.5 12 19.5c.993 0 1.953-.138 2.863-.395M6.228 6.228A10.451 10.451 0 0 1 12 4.5c4.756 0 8.773 3.162 10.065 7.498a10.522 10.522 0 0 1-4.293 5.774M6.228 6.228 3 3m3.228 3.228 3.65 3.65m7.894 7.894L21 21m-3.228-3.228-3.65-3.65m0 0a3 3 0 1 0-4.243-4.243m4.242 4.242L9.88 9.88" />
  </svg>
);

// ------------------------------------------------------------------------ //

// ------------------------------------------------------------------------ //
// Desktop nav catalog: one entry per accordion section. Every link the
// sidebar offers lives here, grouped by learner task - the render loop above
// keeps structure and styling uniform.

interface SidebarNavLink {
  href: string;
  label: string;
  emphasis?: boolean;  // font-medium (guided-path doors)
  accent?: boolean;    // violet explainer link ("What can OCR do?")
  indent?: boolean;    // nested under the link above
  devOnly?: boolean;   // experimental prototypes, dev builds only
}

interface SidebarNavSection {
  key: string;
  title: string;
  icon: () => JSX.Element;
  groups: { label?: string; links: SidebarNavLink[] }[];
}

// The phone menu's Japanese panel, by topic behind the same one-line switch as
// Games (owner 2026-11-25: twenty-six links at first glance was too much). The
// topic picked last is remembered on this device. Every link that was in the
// flat list is still here, one tap away.
const JAPANESE_TOPICS: { key: string; short: string; links: { href: string; label: string; bold?: true }[] }[] = [
  {
    key: "start",
    short: "Start",
    links: [
      { href: "/learn?lang=ja", label: "Guided path", bold: true },
      { href: "/japanese/kana", label: "Hiragana & Katakana" },
      { href: "/japanese/grammarlist", label: "Grammar List" },
      { href: "/japanese/quick_vocab", label: "JLPT Vocabulary" },
      { href: "/resources", label: "Free Study PDFs" },
      { href: "/typewriter", label: "Typing Practice" },
    ],
  },
  {
    key: "practice",
    short: "Practice",
    links: [
      { href: "/japanese/flashcards", label: "SRS Flashcards" },
      { href: "/japanese/jlpt-drills", label: "JLPT Drills" },
      { href: "/japanese/grammar-quiz", label: "Grammar Quiz" },
      { href: "/japanese/kanji-quiz", label: "Kanji Quiz" },
      { href: "/japanese/conjugation-practice", label: "Conjugation Practice" },
      { href: "/japanese/wheels", label: "Pattern Wheels" },
    ],
  },
  {
    key: "kanji",
    short: "Kanji",
    links: [
      { href: "/japanese/kanji-mnemonics", label: "Kanji Mnemonics" },
      { href: "/japanese/quick_kanji", label: "Quick Kanji" },
      { href: "/radicals", label: "Radicals" },
      { href: "/kanji", label: "All JLPT Kanji" },
      { href: "/kanji-dashboard-prod", label: "Kanji Dashboard" },
      { href: "/japanese/drawing", label: "Kanji Canvas" },
    ],
  },
  {
    key: "use",
    short: "Use it",
    links: [
      { href: "/japanese/reading", label: "Reading Practice" },
      { href: "/japanese/conversations", label: "Conversation Practice" },
      { href: "/ocr", label: "Book OCR" },
    ],
  },
];
const PHONE_JAPANESE_TOPIC_KEY = "hanabira-phone-japanese-topic";

function MobileJapaneseTopics({ onNavigate }: { onNavigate: () => void }) {
  // Mounts on a tap, never on the server, so the saved topic can be read right away
  const [saved, setSaved] = useState<string | null>(() => {
    try {
      return localStorage.getItem(PHONE_JAPANESE_TOPIC_KEY);
    } catch {
      return null;
    }
  });
  const shown = JAPANESE_TOPICS.find((t) => t.key === saved)?.key ?? JAPANESE_TOPICS[0].key;
  const pick = (key: string) => {
    setSaved(key);
    try {
      localStorage.setItem(PHONE_JAPANESE_TOPIC_KEY, key);
    } catch {
      // private mode: the switch still works, it just starts on the first topic next time
    }
  };

  return (
    <div className="col-span-2">
      <div role="group" aria-label="Topic" className="flex gap-0.5 p-0.5 mb-1.5 rounded-lg bg-gray-100 dark:bg-[#2e3440]">
        {JAPANESE_TOPICS.map((topic) => (
          <button
            key={topic.key}
            type="button"
            aria-pressed={topic.key === shown}
            onClick={() => pick(topic.key)}
            className={`flex-1 py-1.5 rounded-md text-xs font-medium whitespace-nowrap transition-colors ${
              topic.key === shown
                ? "bg-white text-indigo-700 shadow-sm dark:bg-[#434c5e] dark:text-[#88c0d0]"
                : "text-gray-600 dark:text-[#d8dee9]"
            }`}
          >
            {topic.short}
          </button>
        ))}
      </div>
      {/* Every topic sits in the same grid cell, so the panel is as tall as the longest one and never jumps on a switch */}
      <div className="grid pb-1">
        {JAPANESE_TOPICS.map((topic) => (
          <div key={topic.key} className={`col-start-1 row-start-1 grid grid-cols-2 gap-2 content-start ${topic.key === shown ? "" : "invisible"}`}>
            {topic.links.map((link) => (
              <Link
                key={link.href}
                onClick={onNavigate}
                tabIndex={topic.key === shown ? undefined : -1}
                className={`flex items-center gap-2 py-1.5 px-2 rounded hover:bg-[#88c0d0]/10 dark:hover:bg-[#434c5e] transition-colors ${link.bold ? "font-medium" : ""}`}
                href={link.href}
              >
                <span className="text-sm flex-1 whitespace-nowrap">{link.label}</span>
              </Link>
            ))}
          </div>
        ))}
      </div>
    </div>
  );
}

const NAV_SECTIONS: SidebarNavSection[] = [
  {
    key: "tools",
    title: "Study Tools",
    icon: AnalyticsIcon,
    groups: [
      {
        label: "Text & Analysis",
        links: [
          { href: "/text-parser", label: "Text Parser" },
          { href: "/ichiran", label: "Word Breakdown" },
          { href: "/sentence-analysis", label: "Sentence Analysis" },
          { href: "/translate", label: "Translator" },
        ],
      },
      {
        label: "Maps & Graphs",
        links: [
          { href: "/grammar-graph", label: "Sentence Analyzer" },
          { href: "/word-relations", label: "Word Web" },
          { href: "/knowledge-map", label: "Vocabulary Map" },
          { href: "/grammar-map", label: "Grammar Navigator" },
          { href: "/user-dashboard?tab=words", label: "My Words" },
        ],
      },
      {
        label: "Kanji & SRS",
        links: [
          { href: "/kanji-dashboard-prod", label: "Kanji Dashboard" },
          { href: "/japanese/drawing", label: "Kanji Canvas" },
          { href: "/japanese/flashcards", label: "SRS Flashcards" },
          { href: "/typewriter", label: "Typing Practice" },
        ],
      },
    ],
  },
  {
    key: "reading",
    title: "Reading & OCR",
    icon: BookIcon,
    groups: [
      {
        label: "Immersion",
        links: [
          { href: "/text-parser?type=youtube", label: "YouTube Immersion" },
          { href: "/epub-reader", label: "EPUB Reader" },
          { href: "/immersion-landing", label: "Immersion Hub" },
        ],
      },
      {
        label: "Manga & OCR",
        links: [
          { href: "/ocr", label: "Book OCR" },
          { href: "/manga-reader", label: "Online Manga Reader" },
          { href: "/light-novel-reader", label: "Light Novel Reader" },
          { href: "/mokuro-reader", label: "Self-hosted Mokuro Reader" },
        ],
      },
    ],
  },
  {
    key: "library",
    title: "Library",
    icon: LibraryIcon,
    groups: [
      {
        label: "Browse",
        links: [
          { href: "/comprehensible", label: "Ready for You" },
          { href: "/subtitle-library", label: "Movie Library" },
          { href: "/podcasts", label: "Video Library" },
          { href: "/content", label: "Content Hub" },
        ],
      },
      {
        label: "Personal",
        links: [
          { href: "/my-podcasts", label: "My Video Library" },
          { href: "/custom-text", label: "My Articles" },
          { href: "/my-vocabulary", label: "My Vocabulary" },
        ],
      },
    ],
  },
  {
    key: "japanese",
    title: "Japanese",
    icon: () => <JapaneseFlagIcon size={16} />,
    groups: [
      {
        label: "Foundations",
        links: [
          { href: "/learn?lang=ja", label: "Guided path - beginner", emphasis: true },
          { href: "/japanese/kana", label: "Kana" },
          { href: "/radicals", label: "Radicals" },
        ],
      },
      {
        label: "Kanji",
        links: [
          { href: "/japanese/quick_kanji", label: "Quick Kanji" },
          { href: "/kanji", label: "All JLPT Kanji" },
          { href: "/japanese/kanji-mnemonics", label: "Kanji Mnemonics" },
        ],
      },
      {
        label: "Vocabulary & Grammar",
        links: [
          { href: "/japanese/quick_vocab", label: "JLPT Vocabulary" },
          { href: "/japanese/vocabulary_selection/essential_verbs", label: "Essential Verbs" },
          { href: "/japanese/vocabulary", label: "Vocabulary Index" },
          { href: "/japanese/grammarlist", label: "JLPT Grammar List" },
          { href: "/resources", label: "Free Study PDFs" },
        ],
      },
      {
        // Its own group: it used to sit among the quizzes, easy to miss.
        label: "Reading",
        links: [
          { href: "/japanese/reading", label: "Reading Practice", emphasis: true },
        ],
      },
      {
        label: "Practice",
        links: [
          { href: "/japanese/jlpt-drills", label: "JLPT Drills" },
          { href: "/japanese/grammar-quiz", label: "Grammar Quiz" },
          { href: "/japanese/kanji-quiz", label: "Kanji Quiz" },
          { href: "/japanese/vocab-quiz", label: "Vocab Quiz" },
          { href: "/japanese/conjugation-practice", label: "Conjugation Practice" },
          { href: "/japanese/wheels", label: "Pattern Wheels" },
          { href: "/japanese/conversations", label: "Conversation Practice" },
        ],
      },
    ],
  },
];
