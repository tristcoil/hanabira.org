"use client";

/**
 * Mobile bottom navigation (BEST_ON_MARKET_INSIGHTS §4).
 *
 * CLAUDE.md opens with "Mobile first. Saving vertical space on smartphones is
 * critical" - yet the only way to navigate on a phone was a top-bar menu that
 * opens a ~70-destination list. This is the bonsai answer for the shell: the
 * four things a learner does daily, always one tap away, with everything else
 * still reachable through "More".
 *
 * Deliberately four items plus More. Every additional icon costs the row its
 * calm and the thumb its accuracy.
 */

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Bars3Icon, XMarkIcon } from "@heroicons/react/24/outline";
import { useStudyNav } from "@/hooks/useStudyNav";


// The four tabs, the Review target and its badge follow the study language
// (src/hooks/useStudyNav.ts), with language-specific destinations and counts.

/** Toggles the existing off-canvas sidebar, whose trigger lives in the top bar. */
function toggleSidebarMenu() {
  document.dispatchEvent(new CustomEvent("hanabira:toggle-sidebar"));
}

export default function MobileBottomNav() {
  const pathname = usePathname();
  const { items, reviewHref, badge: due } = useStudyNav();

  // Mirrors the sidebar's own open/closed state so this tab's icon/label
  // follow it, even when the sidebar is closed some other way (Escape,
  // backdrop tap, tapping a link inside it).
  const [menuOpen, setMenuOpen] = useState(false);
  useEffect(() => {
    const onState = (e: Event) => setMenuOpen(Boolean((e as CustomEvent).detail?.open));
    document.addEventListener("hanabira:sidebar-state", onState);
    return () => document.removeEventListener("hanabira:sidebar-state", onState);
  }, []);

  // Full-bleed apps (the parser, the Kirie diorama) own the bottom edge; a
  // fixed bar would cover their controls.
  if (pathname?.startsWith("/text-parser") || pathname?.startsWith("/kirie")) return null;

  return (
    <>
      {/* Spacer so page content is never hidden behind the fixed bar. */}
      <div className="h-16 lg:hidden" aria-hidden="true" />

      <nav
        aria-label="Primary"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] pb-[env(safe-area-inset-bottom)]"
      >
        <ul className="grid grid-cols-5">
          {items.map(({ href, label, Icon, ActiveIcon, match }) => {
            const active = pathname === href.split("?")[0] || match.some((m) => pathname?.startsWith(m));
            const Glyph = active ? ActiveIcon : Icon;
            const isReview = label === "Review";
            const showDue = isReview && due > 0;
            return (
              <li key={href}>
                <Link
                  href={isReview ? reviewHref : href}
                  aria-current={active ? "page" : undefined}
                  className={`relative flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] transition-colors ${
                    active
                      ? "text-indigo-600 dark:text-[#88c0d0]"
                      : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
                  }`}
                >
                  <span className="relative">
                    <Glyph className="w-6 h-6" aria-hidden="true" />
                    {showDue && (
                      <span
                        aria-hidden="true"
                        className="absolute -top-1 -right-2 min-w-[16px] h-4 px-1 flex items-center justify-center rounded-full text-[9px] font-semibold tabular-nums bg-yellow-400 dark:bg-[#ebcb8b] text-gray-900"
                      >
                        {due > 99 ? "99+" : due}
                      </span>
                    )}
                  </span>
                  <span>{label}</span>
                  {showDue && <span className="sr-only">{due} reviews due</span>}
                </Link>
              </li>
            );
          })}

          <li>
            <button
              type="button"
              onClick={toggleSidebarMenu}
              aria-expanded={menuOpen}
              className={`w-full flex flex-col items-center justify-center gap-0.5 py-2 text-[10px] transition-colors ${
                menuOpen
                  ? "text-indigo-600 dark:text-[#88c0d0]"
                  : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
              }`}
            >
              <span className="relative">
                {menuOpen ? (
                  <XMarkIcon className="w-6 h-6" aria-hidden="true" />
                ) : (
                  <Bars3Icon className="w-6 h-6" aria-hidden="true" />
                )}
              </span>
              <span>{menuOpen ? "Close" : "More"}</span>
            </button>
          </li>
        </ul>
      </nav>
    </>
  );
}
