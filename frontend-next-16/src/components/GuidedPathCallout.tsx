"use client";

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { useEffect, useState } from "react";
import Link from "next/link";
import { SparklesIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { CURRICULUM, getPathLang, langOfUnit, type PathLang } from "@/content/curriculum/registry";
import { getProfile, getProgress, nextUnit } from "@/lib/path-progress";

/**
 * The guided-path door for content surfaces (content hub, grammar pages,
 * dashboard). Self-gating:
 *  - visitor has NO path anywhere → "Start the guided path" → /start
 *  - path exists and variant="card" → "Continue: <next unit>" → /learn
 *  - path exists and variant="strip" → renders nothing (the strip is an
 *    acquisition door, not chrome for regulars)
 * Renders nothing until mounted (localStorage reads).
 */
interface CalloutProps { variant?: "strip" | "card"; className?: string }
export default function GuidedPathCallout(props: CalloutProps) {
  return <AccountBoundary quiet>{(owner) => <GuidedPathBody {...props} owner={owner} />}</AccountBoundary>;
}
function GuidedPathBody({ variant = "strip", className = "", owner }: CalloutProps & { owner: Owner }) {
  const [state, setState] = useState<
    | { kind: "hidden" }
    | { kind: "start" }
    | { kind: "continue"; title: string; lang: PathLang }
  >({ kind: "hidden" });

  useEffect(() => {
    try {
      const hasPath = (Object.keys(CURRICULUM) as PathLang[]).some(
        (l) => Boolean(getProfile(l, owner)) || Object.keys(getProgress(l, owner)).length > 0
      );
      if (!hasPath) {
        setState({ kind: "start" });
        return;
      }
      if (variant === "card") {
        const lang = getPathLang();
        const unit = nextUnit(lang, owner);
        if (unit) setState({ kind: "continue", title: unit.title, lang: langOfUnit(unit.id) });
      }
    } catch {
      /* unreadable storage - stay hidden */
    }
  }, [variant, owner]);

  if (state.kind === "hidden") return null;

  if (variant === "card") {
    return (
      <div
        className={`rounded-lg border border-indigo-200 dark:border-[#5e81ac]/50 bg-indigo-50 dark:bg-[#5e81ac]/20 overflow-hidden ${className}`}
      >
        <Link
          href={state.kind === "start" ? "/start" : `/learn?lang=${state.lang}`}
          className="flex items-center gap-3 px-4 py-3 hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/30 transition-colors group"
        >
          <SparklesIcon className="h-5 w-5 shrink-0 text-indigo-500 dark:text-[#88c0d0]" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold text-gray-900 dark:text-[#eceff4]">
              {state.kind === "start" ? "Start the guided path" : "Continue your path"}
            </span>
            <span className="block text-xs text-gray-600 dark:text-[#d8dee9] truncate">
              {state.kind === "start"
                ? "Japanese from zero to real content, one lesson at a time"
                : state.title}
            </span>
          </span>
          <ChevronRightIcon className="h-4 w-4 shrink-0 text-indigo-400 dark:text-[#88c0d0] group-hover:translate-x-0.5 transition-transform" />
        </Link>
      </div>
    );
  }

  // strip - acquisition door only
  if (state.kind !== "start") return null;
  return (
    <Link
      href="/start"
      className={`flex items-center gap-2 rounded-lg border border-indigo-200 dark:border-[#5e81ac]/50 bg-indigo-50 dark:bg-[#5e81ac]/20 px-3 py-2 text-sm text-indigo-800 dark:text-[#88c0d0] hover:bg-indigo-100 dark:hover:bg-[#5e81ac]/30 transition-colors ${className}`}
    >
      <SparklesIcon className="h-4 w-4 shrink-0" />
      <span className="flex-1">
        <span className="font-semibold">New here?</span> Follow the free guided
        path - short Japanese lessons from zero.
      </span>
      <span aria-hidden>→</span>
    </Link>
  );
}
