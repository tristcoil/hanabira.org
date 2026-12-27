"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AdjustmentsHorizontalIcon } from "@heroicons/react/24/outline";

/** Controls overlay the cards, so opening Options does not move the lesson grid. */
export default function QuizOptions({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const id = useId();
  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        root.current?.querySelector("button")?.focus();
      }
    };
    document.addEventListener("pointerdown", outside);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside);
      document.removeEventListener("keydown", escape);
    };
  }, [open]);
  return (
    <div ref={root} className="relative ml-auto">
      <button type="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen((value) => !value)} className="inline-flex items-center gap-2 rounded-md border border-gray-200 bg-white px-3 py-2 text-sm text-gray-600 transition-colors hover:bg-gray-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:border-[#4c566a] dark:bg-[#3b4252] dark:text-[#d8dee9] dark:hover:bg-[#434c5e]">
        <AdjustmentsHorizontalIcon className="h-4 w-4" aria-hidden="true" /> Options
      </button>
      {open && <div id={id} className="absolute right-0 top-full z-30 mt-2 w-80 max-w-[calc(100vw-2rem)] rounded-lg border border-gray-200 bg-white p-4 shadow-lg dark:border-[#4c566a] dark:bg-[#3b4252]">{children}</div>}
    </div>
  );
}
