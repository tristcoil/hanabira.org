"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";

/**
 * Single-interrupt-slot coordinator (bonsai principle): at most ONE
 * attention-grabbing overlay (install prompt, full-screen reader) is visible at any moment. Each overlay keeps its own
 * eligibility logic (timers, dismissals) and asks for the slot; the
 * provider grants it to the highest-priority requester, with a short pause
 * between consecutive interrupts so they never feel chained.
 */

// Lower number = higher priority.
export const INTERRUPT_PRIORITY = {
  installPrompt: 3,
} as const;

const HANDOFF_MS = 1500;

type InterruptContextValue = {
  activeId: string | null;
  register: (id: string, priority: number) => void;
  unregister: (id: string) => void;
};

const InterruptContext = createContext<InterruptContextValue | null>(null);

export function InterruptProvider({ children }: { children: React.ReactNode }) {
  const [requests, setRequests] = useState<Record<string, number>>({});
  const [activeId, setActiveId] = useState<string | null>(null);
  const hasShownOnce = useRef(false);

  const register = useCallback((id: string, priority: number) => {
    setRequests((prev) => (prev[id] === priority ? prev : { ...prev, [id]: priority }));
  }, []);

  const unregister = useCallback((id: string) => {
    setRequests((prev) => {
      if (!(id in prev)) return prev;
      const next = { ...prev };
      delete next[id];
      return next;
    });
  }, []);

  useEffect(() => {
    // Current holder still wants the slot - nothing to do.
    if (activeId && requests[activeId] !== undefined) return;

    const next =
      Object.keys(requests).sort((a, b) => requests[a] - requests[b])[0] ?? null;

    if (!next) {
      if (activeId) setActiveId(null);
      return;
    }

    // First interrupt shows immediately; later ones wait out a short gap.
    const delay = hasShownOnce.current ? HANDOFF_MS : 0;
    const timer = setTimeout(() => {
      hasShownOnce.current = true;
      setActiveId(next);
    }, delay);
    return () => clearTimeout(timer);
  }, [requests, activeId]);

  // Memoized so consumers don't re-run their register effects (and reset the
  // handoff timer) on every provider render.
  const value = useMemo(
    () => ({ activeId, register, unregister }),
    [activeId, register, unregister]
  );

  return (
    <InterruptContext.Provider value={value}>
      {children}
    </InterruptContext.Provider>
  );
}

/**
 * Claim the interrupt slot while `wants` is true. Returns whether this
 * component currently holds the slot and may render its overlay.
 * Without a provider it falls back to `wants` (previous behavior).
 */
export function useInterruptSlot(id: string, priority: number, wants: boolean): boolean {
  const ctx = useContext(InterruptContext);
  // Depend on the stable callbacks, not the ctx object, so the registration
  // effect runs only when `wants` actually changes.
  const register = ctx?.register;
  const unregister = ctx?.unregister;

  useEffect(() => {
    if (!register || !unregister || !wants) return;
    register(id, priority);
    return () => unregister(id);
  }, [register, unregister, id, priority, wants]);

  if (!ctx) return wants;
  return wants && ctx.activeId === id;
}
