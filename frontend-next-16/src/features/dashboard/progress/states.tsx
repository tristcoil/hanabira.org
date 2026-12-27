"use client";

/**
 * The small pieces every Progress section shares: a failed load in words
 * with a Retry (never a blank or a wall of zeros), a static loading
 * placeholder (no pulse), and a door.
 */

import Link from "next/link";
import type { ReactNode } from "react";
import { muted, skeleton, textLink } from "../shared/ui";

export function RetryLine({ children, onRetry }: { children: ReactNode; onRetry: () => void }) {
  return (
    <p className={`text-sm ${muted}`}>
      {children}
      <span aria-hidden="true"> · </span>
      <button type="button" onClick={onRetry} className={textLink}>
        Retry
      </button>
    </p>
  );
}

/** Placeholder lines at roughly the height of what loads. */
export function LoadingLines({ lines = 3, label = "Loading…" }: { lines?: number; label?: string }) {
  return (
    <div role="status" className="space-y-2">
      <span className="sr-only">{label}</span>
      {Array.from({ length: lines }, (_, i) => (
        <div key={i} aria-hidden="true" className={`${skeleton} h-3 ${i === lines - 1 ? "w-1/2" : "w-full"}`} />
      ))}
    </div>
  );
}

/** "Open flashcards →": a section's way out to the tool itself. */
export function Door({ href, children, quiet = false }: { href: string; children: ReactNode; quiet?: boolean }) {
  return (
    <Link
      href={href}
      className={quiet ? `text-sm ${muted} rounded transition-colors hover:text-gray-700 dark:hover:text-[#d8dee9]` : `${textLink} font-medium`}
    >
      {children} →
    </Link>
  );
}

