"use client";

import { useCallback, useEffect, useRef } from "react";
import type React from "react";

interface LineGestureOptions {
  onSwipeLeft: () => void;
  onSwipeRight: () => void;
  onLongPress: () => void;
  enabled: boolean;
}

const LONG_PRESS_MS = 500;
const MOVE_CANCEL_PX = 10;
const SWIPE_MIN_PX = 50;

/**
 * Thumb gestures for the phone subtitle line: swipe left/right for the
 * next/previous line, hold to loop it. Word taps inside the line keep working
 * - a swipe or a hold swallows the click the browser fires after it, so the
 * gesture never also opens the word sheet.
 */
export function useLineGestures({ onSwipeLeft, onSwipeRight, onLongPress, enabled }: LineGestureOptions) {
  const start = useRef<{ x: number; y: number; t: number } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const suppressClickUntil = useRef(0);

  const clearTimer = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };
  useEffect(() => clearTimer, []);

  const onTouchStart = useCallback((e: React.TouchEvent) => {
    if (!enabled || e.touches.length !== 1) return;
    const t = e.touches[0];
    start.current = { x: t.clientX, y: t.clientY, t: Date.now() };
    clearTimer();
    timer.current = setTimeout(() => {
      timer.current = null;
      start.current = null;
      suppressClickUntil.current = Date.now() + 800;
      try { navigator.vibrate?.(12); } catch { /* unsupported */ }
      onLongPress();
    }, LONG_PRESS_MS);
  }, [enabled, onLongPress]);

  const onTouchMove = useCallback((e: React.TouchEvent) => {
    const s = start.current;
    if (!s) return;
    const t = e.touches[0];
    if (Math.abs(t.clientX - s.x) > MOVE_CANCEL_PX || Math.abs(t.clientY - s.y) > MOVE_CANCEL_PX) clearTimer();
  }, []);

  const onTouchEnd = useCallback((e: React.TouchEvent) => {
    clearTimer();
    const s = start.current;
    start.current = null;
    if (!s) return;
    const t = e.changedTouches[0];
    const dx = t.clientX - s.x;
    const dy = t.clientY - s.y;
    if (Math.abs(dx) >= SWIPE_MIN_PX && Math.abs(dx) > Math.abs(dy) * 1.5 && Date.now() - s.t < 700) {
      suppressClickUntil.current = Date.now() + 400;
      if (dx < 0) onSwipeLeft();
      else onSwipeRight();
    }
  }, [onSwipeLeft, onSwipeRight]);

  const onClickCapture = useCallback((e: React.MouseEvent) => {
    if (Date.now() < suppressClickUntil.current) {
      e.preventDefault();
      e.stopPropagation();
      suppressClickUntil.current = 0;
    }
  }, []);

  // A hold also raises the Android context menu / iOS callout otherwise.
  const onContextMenu = useCallback((e: React.MouseEvent) => {
    if (enabled) e.preventDefault();
  }, [enabled]);

  // The browser took the touch over (page scroll) - never read it as a swipe.
  const onTouchCancel = useCallback(() => {
    clearTimer();
    start.current = null;
  }, []);

  return { onTouchStart, onTouchMove, onTouchEnd, onTouchCancel, onClickCapture, onContextMenu };
}
