"use client";

import AccountBoundary from "@/components/AccountBoundary";
import type { Owner } from "@/lib/path-progress";
import { Suspense, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { CheckCircleIcon, MapIcon } from "@heroicons/react/24/outline";
import { findUnitFor, nextUnitAfterFor } from "@/content/curriculum/registry";
import { isUnitComplete, markUnitComplete } from "@/lib/path-progress";

/**
 * Thin app-wide ribbon shown only when a page is opened from the learning
 * path (?path=<unitId>). Lets the learner mark the unit done and continue -
 * no changes needed inside the tools themselves. Tools that can detect real
 * completion (a passed quiz, a finished reading) dispatch
 * `hanabira:path-step-done` and the ribbon auto-completes the unit.
 */
function PathRibbonInner({ owner }: { owner: Owner }) {
  const searchParams = useSearchParams();
  const unitId = searchParams.get("path");
  const [completed, setCompleted] = useState<string | null>(null);
  const done = Boolean(unitId && (completed === unitId || isUnitComplete(unitId, owner)));

  useEffect(() => {
    if (!unitId) return;
    const onStepDone = () => {
      markUnitComplete(unitId, owner);
      setCompleted(unitId);
    };
    window.addEventListener("hanabira:path-step-done", onStepDone);
    return () => window.removeEventListener("hanabira:path-step-done", onStepDone);
  }, [unitId, owner]);

  if (!unitId) return null;
  const found = findUnitFor(unitId);
  if (!found) return null;

  const next = nextUnitAfterFor(unitId);

  return (
    <div className="fixed bottom-0 inset-x-0 z-[55]">
      <div className="mx-auto max-w-2xl px-3 pb-3">
        <div className="flex items-center gap-2.5 rounded-xl border border-indigo-200 dark:border-[#5e81ac]/50 bg-white/95 dark:bg-nord1/95 backdrop-blur px-3 py-2 shadow-lg">
          <MapIcon className="h-4 w-4 shrink-0 text-indigo-500 dark:text-[#88c0d0]" />
          <span className="flex-1 truncate text-xs text-gray-700 dark:text-nord4">
            <span className="text-gray-400 dark:text-nord4/60">Path · </span>
            {found.unit.title}
          </span>
          {done ? (
            <Link
              href={"/learn"}
              className="shrink-0 rounded-lg bg-emerald-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-600 transition-colors"
            >
              {next ? "Next unit →" : "Back to path →"}
            </Link>
          ) : (
            <button
              type="button"
              onClick={() => {
                markUnitComplete(unitId, owner);
                setCompleted(unitId);
              }}
              className="shrink-0 inline-flex items-center gap-1 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 transition-colors"
            >
              <CheckCircleIcon className="h-3.5 w-3.5" />
              Mark unit done
            </button>
          )}
          <Link
            href={"/learn"}
            className="shrink-0 text-[11px] text-gray-400 hover:text-indigo-600 dark:text-nord4/60 dark:hover:text-[#88c0d0] underline transition-colors"
          >
            Path
          </Link>
        </div>
      </div>
    </div>
  );
}

export default function PathRibbon() {
  return (
    <Suspense fallback={null}>
      <AccountBoundary quiet>{(owner) => <PathRibbonInner owner={owner} />}</AccountBoundary>
    </Suspense>
  );
}
