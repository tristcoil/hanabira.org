"use client";

import React, { useEffect, useRef } from "react";
import { XMarkIcon } from "@heroicons/react/24/outline";

interface BottomSheetProps {
  isOpen: boolean;
  onClose: () => void;
  /** Accessible name and visible header text. */
  title: string;
  children: React.ReactNode;
  /** Portrait: one fixed height (62dvh, the word card's) instead of the
      content's - for sheets whose content arrives after they open, so the
      sheet does not climb under the thumb when it does. */
  fixedHeight?: boolean;
}

/**
 * Phone sheet shell for the immersion page's secondary controls (settings,
 * video menu). Anchored to the bottom edge so it can never open off-screen -
 * the dropdown menus it replaces opened downward from a pinned player and
 * landed below the fold. Landscape turns it into a right-hand panel.
 * z-[80] keeps it above the immersive stage (z-[60]).
 */
export default function BottomSheet({ isOpen, onClose, title, children, fixedHeight = false }: BottomSheetProps) {
  const panelRef = useRef<HTMLDivElement>(null);
  const touchStartY = useRef<number | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    const restore = document.activeElement as HTMLElement | null;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    panelRef.current?.focus({ preventScroll: true });
    return () => {
      window.removeEventListener("keydown", onKey);
      restore?.focus?.({ preventScroll: true });
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-[80]" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-black/30 dark:bg-black/50" onClick={onClose} aria-hidden="true" />
      <div
        ref={panelRef}
        tabIndex={-1}
        className={`absolute inset-x-0 bottom-0 flex flex-col max-h-[85dvh] ${fixedHeight ? 'portrait:h-[62dvh]' : ''} rounded-t-2xl bg-white dark:bg-[#3b4252] border-t border-gray-200 dark:border-[#4c566a] shadow-2xl outline-none pb-[env(safe-area-inset-bottom)]
          landscape:inset-y-0 landscape:left-auto landscape:right-0 landscape:w-[min(380px,70vw)] landscape:max-h-none landscape:rounded-t-none landscape:rounded-l-2xl landscape:border-t-0 landscape:border-l landscape:pb-0`}
      >
        <div
          className="relative flex-shrink-0 flex items-center justify-between pl-4 pr-1.5 pt-2.5 pb-1"
          onTouchStart={(e) => { touchStartY.current = e.touches[0].clientY; }}
          onTouchEnd={(e) => {
            if (touchStartY.current === null) return;
            const dy = e.changedTouches[0].clientY - touchStartY.current;
            touchStartY.current = null;
            if (dy > 60) onClose();
          }}
        >
          <span aria-hidden="true" className="pointer-events-none absolute top-1 left-1/2 -translate-x-1/2 w-10 h-1 rounded-full bg-gray-300 dark:bg-[#4c566a] landscape:hidden" />
          <h2 className="text-sm font-semibold text-gray-900 dark:text-[#eceff4]">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] min-w-[44px] flex items-center justify-center rounded-full text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            aria-label={`Close ${title.toLowerCase()}`}
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
        <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain px-4 pb-4">{children}</div>
      </div>
    </div>
  );
}

/** Uppercase section label used inside sheets. */
export function SheetSection({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <section className="pt-3 first:pt-1">
      <h3 className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-gray-400 dark:text-[#81a1c1]">{label}</h3>
      {children}
    </section>
  );
}

/** Full-width sheet row: icon, label, optional trailing value. */
export function SheetRow({
  icon,
  label,
  trailing,
  onClick,
  disabled,
  pressed,
}: {
  icon?: React.ReactNode;
  label: React.ReactNode;
  trailing?: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  pressed?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={pressed}
      className="w-full min-h-[44px] flex items-center gap-3 px-2 -mx-2 rounded-lg text-left text-sm text-gray-700 dark:text-[#d8dee9] hover:bg-gray-50 dark:hover:bg-[#434c5e] disabled:opacity-50 disabled:cursor-wait transition-colors"
    >
      {icon && <span className="w-5 h-5 flex items-center justify-center text-gray-400 dark:text-[#81a1c1] flex-shrink-0">{icon}</span>}
      <span className="flex-1 min-w-0">{label}</span>
      {trailing}
    </button>
  );
}

/** Segmented control for sheet settings (engine, speed, English mode). */
export function SheetSegmented<T extends string | number>({
  options,
  value,
  onChange,
  ariaLabel,
}: {
  options: { value: T; label: React.ReactNode; title?: string }[];
  value: T;
  onChange: (v: T) => void;
  ariaLabel: string;
}) {
  return (
    <div role="radiogroup" aria-label={ariaLabel} className="flex gap-0.5 p-0.5 rounded-lg bg-gray-100 dark:bg-[#2e3440]">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          title={o.title}
          onClick={() => onChange(o.value)}
          className={`flex-1 min-h-[36px] px-2 rounded-md text-xs font-medium tabular-nums transition-colors ${
            o.value === value
              ? "bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] shadow-sm"
              : "text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#d8dee9]"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** On/off switch row for sheets. */
export function SheetToggle({
  label,
  hint,
  checked,
  onChange,
}: {
  label: string;
  hint?: string;
  checked: boolean;
  onChange: () => void;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={onChange}
      className="w-full min-h-[44px] flex items-center gap-3 text-left"
    >
      <span className="flex-1 min-w-0">
        <span className="block text-sm text-gray-700 dark:text-[#d8dee9]">{label}</span>
        {hint && <span className="block text-xs text-gray-400 dark:text-[#81a1c1]">{hint}</span>}
      </span>
      <span className={`relative inline-flex h-5 w-9 flex-shrink-0 items-center rounded-full transition-colors ${checked ? "bg-indigo-600 dark:bg-[#5e81ac]" : "bg-gray-300 dark:bg-[#4c566a]"}`}>
        <span className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${checked ? "translate-x-4" : "translate-x-0.5"}`} />
      </span>
    </button>
  );
}
