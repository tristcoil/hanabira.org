"use client";

/**
 * Brings a hash target into view: opens the fold that owns it, waits for
 * async content to render (MutationObserver, 5 s cap), scrolls it under the
 * top bar (targets carry `scroll-mt-20`, ui.hashTarget) and focuses its
 * [data-hash-focus] element once that exists. While content above it is
 * still loading it keeps the target in place. Any scroll, tap or key press
 * by the learner ends it at once.
 */

import { useEffect } from "react";
import { cancelOpenDisclosure, openDisclosure } from "../shared/Disclosure";

const WAIT_MS = 5000;
const FOCUS = "[data-hash-focus]";
const STOP_EVENTS = ["wheel", "touchstart", "keydown", "pointerdown"] as const;

/** Reveals the element with this id. Returns a function that stops waiting. */
export function revealHashTarget(id: string, waitMs: number = WAIT_MS): () => void {
  if (typeof document === "undefined" || !id) return () => {};
  let done = false;
  let frame = 0;
  let alignedTop: number | null = null;
  let focused = false;

  const step = () => {
    frame = 0;
    if (done) return;
    const target = document.getElementById(id);
    if (!target) return;
    const top = target.getBoundingClientRect().top;
    // first sight, or content above pushed it away: (re)align under the top bar
    if (alignedTop === null || Math.abs(top - alignedTop) > 8) {
      target.scrollIntoView({ block: "start" });
      alignedTop = target.getBoundingClientRect().top;
    }
    if (!focused) {
      const focusTarget = target.matches(FOCUS) ? target : target.querySelector<HTMLElement>(FOCUS);
      if (focusTarget) {
        focusTarget.focus({ preventScroll: true });
        focused = true;
      }
    }
  };
  const schedule = () => {
    if (!done && !frame) frame = window.requestAnimationFrame(step);
  };

  const observer = new MutationObserver(schedule);
  const stop = () => {
    if (done) return;
    done = true;
    observer.disconnect();
    window.clearTimeout(timer);
    if (frame) window.cancelAnimationFrame(frame);
    for (const type of STOP_EVENTS) window.removeEventListener(type, stop, true);
    cancelOpenDisclosure(id);
  };
  const timer = window.setTimeout(stop, waitMs);

  openDisclosure(id);
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
  for (const type of STOP_EVENTS) window.addEventListener(type, stop, { capture: true, passive: true });
  schedule();
  return stop;
}

/** Reveals the URL's hash target whenever it, its nonce or the tab changes. Mount it with the panel. */
export function useHashTarget(anchor: string | null, nonce: number, tab: string): void {
  useEffect(() => {
    if (!anchor) return;
    return revealHashTarget(anchor);
  }, [anchor, nonce, tab]);
}
