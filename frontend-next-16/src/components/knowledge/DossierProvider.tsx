"use client";

/**
 * One word dossier for the whole portal (Knowledge Everywhere P2).
 *
 * Mounted once in app/providers.tsx; any surface calls
 * useDossier().open(word, lang). One card at a time: a bottom sheet below
 * `sm`, a card anchored to the element that opened it above. Escape or a tap
 * outside closes it and focus returns to the opener. Never locks the page's
 * scroll - it is a popover, not a modal.
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import dynamic from "next/dynamic";
import type { StudyLang } from "@/lib/studyLang";

// Loaded on the first open: the provider sits in the root layout, so the
// card's code stays out of every page's first load.
const LexemeDossier = dynamic(() => import("@/components/knowledge/LexemeDossier"), { ssr: false });

export interface DossierApi {
  open: (word: string, lang: StudyLang) => void;
  close: () => void;
}

const NOOP: DossierApi = { open: () => {}, close: () => {} };
const DossierContext = createContext<DossierApi>(NOOP);

/** Open / close the word dossier. Outside the provider both are no-ops. */
export function useDossier(): DossierApi {
  return useContext(DossierContext);
}

const CARD_WIDTH = 320; // sm:w-80
const GAP = 8;
const SM_BREAKPOINT = 640;

type Placement = { top?: number; bottom?: number; left: number } | null;

/** Where the anchored card goes: under the opener, or above it in the lower part of the screen. */
export function placeNear(
  rect: { top: number; bottom: number; left: number } | null,
  viewport: { width: number; height: number }
): Placement {
  if (viewport.width < SM_BREAKPOINT) return null; // bottom sheet
  const maxLeft = Math.max(GAP, viewport.width - CARD_WIDTH - GAP);
  if (!rect) return { top: 96, left: Math.min(maxLeft, Math.max(GAP, (viewport.width - CARD_WIDTH) / 2)) };
  const left = Math.min(maxLeft, Math.max(GAP, rect.left));
  return rect.bottom > viewport.height * 0.6
    ? { bottom: viewport.height - rect.top + GAP, left }
    : { top: rect.bottom + GAP, left };
}

export function DossierProvider({ children }: { children: ReactNode }) {
  const [entry, setEntry] = useState<{ word: string; lang: StudyLang; place: Placement } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const cardRef = useRef<HTMLDivElement | null>(null);

  const close = useCallback(() => {
    setEntry(null);
    const el = opener.current;
    opener.current = null;
    // Back to where the learner was (the word they tapped).
    if (el && el.isConnected) el.focus({ preventScroll: true });
  }, []);

  const open = useCallback((word: string, lang: StudyLang) => {
    if (!word) return;
    const active = typeof document !== "undefined" ? (document.activeElement as HTMLElement | null) : null;
    const anchor = active && active !== document.body ? active : null;
    if (!opener.current) opener.current = anchor;
    const rect = anchor?.getBoundingClientRect() ?? null;
    setEntry({ word, lang, place: placeNear(rect, { width: window.innerWidth, height: window.innerHeight }) });
  }, []);

  useEffect(() => {
    if (!entry) return;
    cardRef.current?.focus({ preventScroll: true });
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        close();
      }
    };
    // Capture: an Escape here must not also close a modal underneath.
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, [entry, close]);

  const api = useMemo(() => ({ open, close }), [open, close]);
  const place = entry?.place ?? null;

  return (
    <DossierContext.Provider value={api}>
      {children}
      {entry && (
        <>
          {/* Invisible click-catcher: tap anywhere outside to close */}
          <div className="fixed inset-0 z-[60]" onClick={close} aria-hidden="true" />
          <div
            ref={cardRef}
            tabIndex={-1}
            role="dialog"
            aria-label={`Word details: ${entry.word}`}
            className={`fixed z-[61] focus:outline-none ${place ? "" : "inset-x-0 bottom-0 p-2"}`}
            style={place ? { top: place.top, bottom: place.bottom, left: place.left } : undefined}
          >
            <LexemeDossier
              key={`${entry.lang}:${entry.word}`}
              word={entry.word}
              lang={entry.lang}
              onClose={close}
              className="w-full max-w-md mx-auto sm:w-80 max-h-[70vh] overflow-y-auto"
            />
          </div>
        </>
      )}
    </DossierContext.Provider>
  );
}
