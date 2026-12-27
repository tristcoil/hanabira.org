"use client";

import React from "react";

interface FlipCardProps {
  front: React.ReactNode;
  back: React.ReactNode;
  flipped: boolean;
  onFlip: () => void;
}

/**
 * 3D flip container. Both faces stay mounted in the same grid cell so the
 * card height is stable (max of both faces) and flipping needs no re-fetch.
 * Clicking anywhere on the card flips it, except on interactive elements.
 * Falls back to an instant switch under prefers-reduced-motion.
 *
 * `overflow-clip` is load-bearing: mid-rotation the perspective projection
 * makes the near edge taller than the layout box, and the browser counts that
 * in the scroll container's overflow - measured at +31px, enough to flash a
 * scrollbar (and reflow the card) for ~150ms on every flip. Clipping pins the
 * contributed overflow to the card's own box; the softer 2000px perspective
 * keeps the clipped overhang (~11px, only near edge-on) invisible, and the
 * clip margin lets the card's own shadow still paint (clip margins add no
 * scrollable overflow, so it stays free).
 */
export default function FlipCard({ front, back, flipped, onFlip }: FlipCardProps) {
  const handleClick = (e: React.MouseEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("button, a, [data-no-flip]")) return;
    onFlip();
  };

  return (
    <div
      className="w-full cursor-pointer select-none overflow-clip [overflow-clip-margin:8px] [perspective:2000px]"
      onClick={handleClick}
      role="button"
      aria-label={flipped ? "Show question side" : "Show answer side"}
    >
      <div
        className={`relative grid w-full transition-transform duration-500 [transform-style:preserve-3d] motion-reduce:transition-none ${
          flipped ? "[transform:rotateY(180deg)]" : ""
        }`}
      >
        <div
          className={`[grid-area:1/1] [backface-visibility:hidden] ${flipped ? "pointer-events-none" : ""}`}
          aria-hidden={flipped}
        >
          {front}
        </div>
        <div
          className={`[grid-area:1/1] [backface-visibility:hidden] [transform:rotateY(180deg)] ${flipped ? "" : "pointer-events-none"}`}
          aria-hidden={!flipped}
        >
          {back}
        </div>
      </div>
    </div>
  );
}
