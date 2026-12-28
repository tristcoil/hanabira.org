"use client";

// The frame every Pattern Wheel sits in: washi paper and a seal rail - 輪 for
// the home wheel, then 動 数 声 似. The red seal marks the wheel you are on.
// A vertical rail on wide screens, one row on phones, so switching wheels
// never costs vertical space. Each wheel is still its own page (and URL).

import { useEffect, type ReactNode } from "react";
import Link from "next/link";
import { Seal, Washi } from "@/features/dial/WheelShell";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";
import { HOME_HREF, LAST_WHEEL_KEY, WHEELS, type WheelId } from "./registry";

type Active = WheelId | "home";

const RAIL: { id: Active; glyph: string; label: string; name: string; href: string }[] = [
  { id: "home", glyph: "輪", label: "all", name: "All wheels", href: HOME_HREF },
  ...WHEELS.map((w) => ({ id: w.id, glyph: w.glyph, label: w.label, name: w.name, href: w.href })),
];

function RailItem({ item, on, compact }: { item: (typeof RAIL)[number]; on: boolean; compact: boolean }) {
  const box = compact ? "w-9 h-9 text-lg" : "w-11 h-11 text-2xl";
  return (
    <Link
      href={item.href}
      aria-current={on ? "page" : undefined}
      aria-label={item.name}
      title={item.name}
      className={`group flex flex-col items-center gap-1 rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] ${compact ? "flex-1 py-1" : "w-14 py-1.5"}`}
    >
      {on ? (
        <Seal text={item.glyph} className={box} />
      ) : (
        <span
          lang="ja"
          aria-hidden="true"
          style={{ fontFamily: MINCHO }}
          className={`${box} grid place-items-center rounded-lg text-gray-500 dark:text-[#81a1c1] group-hover:text-gray-900 dark:group-hover:text-[#eceff4] group-hover:bg-white/80 dark:group-hover:bg-[#3b4252] transition-colors`}
        >
          {item.glyph}
        </span>
      )}
      <span className={`text-[10px] tracking-wide ${on ? "text-gray-700 dark:text-[#d8dee9]" : "text-gray-400 dark:text-[#81a1c1]"}`}>{item.label}</span>
    </Link>
  );
}

export default function WheelsShell({ active, children }: { active: Active; children: ReactNode }) {
  // Remembered so the home wheel faces the wheel you last used.
  useEffect(() => {
    if (active === "home") return;
    try {
      localStorage.setItem(LAST_WHEEL_KEY, active);
    } catch {
      /* private mode */
    }
  }, [active]);

  return (
    <div className="relative isolate min-h-screen bg-gray-50 dark:bg-[#2e3440] overflow-x-clip">
      <Washi />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pt-4 pb-16 lg:grid lg:grid-cols-[4.5rem_minmax(0,1fr)] lg:gap-10">
        <nav
          aria-label="Pattern wheels"
          className="hidden lg:flex flex-col items-center gap-1 sticky top-6 self-start pt-2 pr-4 min-h-[70vh] border-r border-gray-200/80 dark:border-[#4c566a]/70"
        >
          {RAIL.map((item, i) => (
            <div key={item.id} className="flex flex-col items-center">
              <RailItem item={item} on={item.id === active} compact={false} />
              {i === 0 && <div className="w-8 h-px my-2 bg-gray-200 dark:bg-[#4c566a]" aria-hidden="true" />}
            </div>
          ))}
          <p className="mt-auto pt-6 [writing-mode:vertical-rl] rotate-180 text-[10px] uppercase tracking-[0.4em] text-gray-400 dark:text-[#81a1c1]">Pattern wheels</p>
        </nav>
        <div className="min-w-0">
          <nav aria-label="Pattern wheels" className="lg:hidden flex items-end justify-between gap-1 pb-2 mb-4 border-b border-gray-200/80 dark:border-[#4c566a]/70">
            {RAIL.map((item) => (
              <RailItem key={item.id} item={item} on={item.id === active} compact />
            ))}
          </nav>
          {children}
        </div>
      </div>
    </div>
  );
}
