"use client";

import React, { useCallback, useRef, useState } from "react";

type PlayerSeekBarProps = {
  currentTime: number;
  duration: number;
  onSeek: (seconds: number) => void;
  formatTime: (seconds: number) => string;
  /** A-B loop range, rendered as a highlighted band when both are set */
  abStart?: number | null;
  abEnd?: number | null;
};

/**
 * Slim custom seekbar for the immersion player - the single seek surface now
 * that the native YouTube control bar is off by default. Click or drag
 * anywhere on the track to seek; hover shows a timestamp tooltip. Kept
 * deliberately minimal: played fill, A-B band, knob on hover.
 */
const PlayerSeekBar: React.FC<PlayerSeekBarProps> = ({
  currentTime,
  duration,
  onSeek,
  formatTime,
  abStart = null,
  abEnd = null,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const [hoverX, setHoverX] = useState<number | null>(null); // fraction 0–1
  const [dragging, setDragging] = useState(false);
  const [dragX, setDragX] = useState<number | null>(null); // fraction while dragging

  const fractionFromEvent = useCallback((clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
  }, []);

  const handlePointerDown = (e: React.PointerEvent) => {
    if (duration <= 0) return;
    (e.target as HTMLElement).setPointerCapture?.(e.pointerId);
    const f = fractionFromEvent(e.clientX);
    setDragging(true);
    setDragX(f);
  };

  const handlePointerMove = (e: React.PointerEvent) => {
    const f = fractionFromEvent(e.clientX);
    setHoverX(f);
    if (dragging) setDragX(f);
  };

  const handlePointerUp = (e: React.PointerEvent) => {
    if (!dragging) return;
    const f = fractionFromEvent(e.clientX);
    setDragging(false);
    setDragX(null);
    if (duration > 0) onSeek(f * duration);
  };

  const playedFraction = duration > 0
    ? Math.min(1, Math.max(0, (dragging && dragX !== null ? dragX * duration : currentTime) / duration))
    : 0;
  const abBand = duration > 0 && abStart !== null && abEnd !== null && abEnd > abStart
    ? { left: (abStart / duration) * 100, width: ((abEnd - abStart) / duration) * 100 }
    : null;
  const hoverTime = hoverX !== null && duration > 0 ? hoverX * duration : null;

  return (
    <div className="flex items-center gap-2 px-1 select-none">
      <span className="text-[10px] tabular-nums text-gray-400 dark:text-nord4/60 w-12 text-right">
        {formatTime(dragging && dragX !== null ? dragX * duration : currentTime)}
      </span>
      <div
        ref={trackRef}
        role="slider"
        aria-label="Seek"
        aria-valuemin={0}
        aria-valuemax={Math.floor(duration)}
        aria-valuenow={Math.floor(currentTime)}
        aria-valuetext={`${formatTime(currentTime)} of ${formatTime(duration)}`}
        tabIndex={0}
        onKeyDown={(e) => {
          if (duration <= 0) return;
          if (e.key === 'ArrowLeft') { e.preventDefault(); e.stopPropagation(); onSeek(Math.max(0, currentTime - 5)); }
          if (e.key === 'ArrowRight') { e.preventDefault(); e.stopPropagation(); onSeek(Math.min(duration, currentTime + 5)); }
        }}
        className="relative flex-1 h-5 flex items-center cursor-pointer group touch-none"
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={() => { setHoverX(null); if (dragging) { setDragging(false); setDragX(null); } }}
      >
        {/* Track */}
        <div className="relative w-full h-1 group-hover:h-1.5 rounded-full bg-gray-200 dark:bg-nord3 transition-all">
          {/* A-B loop band */}
          {abBand && (
            <div
              className="absolute inset-y-0 rounded-full bg-amber-300/60 dark:bg-[#ebcb8b]/40"
              style={{ left: `${abBand.left}%`, width: `${abBand.width}%` }}
            />
          )}
          {/* Played fill */}
          <div
            className="absolute inset-y-0 left-0 rounded-full bg-[#5e81ac] dark:bg-[#88c0d0]"
            style={{ width: `${playedFraction * 100}%`, transition: dragging ? 'none' : 'width 250ms linear' }}
          />
          {/* Knob */}
          <div
            className={`absolute top-1/2 -translate-y-1/2 -translate-x-1/2 w-3 h-3 rounded-full bg-[#5e81ac] dark:bg-[#88c0d0] shadow transition-opacity ${
              dragging ? 'opacity-100 scale-110' : 'opacity-0 group-hover:opacity-100'
            }`}
            style={{ left: `${playedFraction * 100}%` }}
          />
        </div>
        {/* Hover timestamp tooltip */}
        {hoverTime !== null && !dragging && (
          <div
            className="absolute bottom-full mb-1.5 -translate-x-1/2 px-1.5 py-0.5 rounded text-[10px] tabular-nums bg-gray-800/90 text-white dark:bg-nord3 dark:text-nord6 pointer-events-none whitespace-nowrap"
            style={{ left: `${hoverX! * 100}%` }}
          >
            {formatTime(hoverTime)}
          </div>
        )}
      </div>
      <span className="text-[10px] tabular-nums text-gray-400 dark:text-nord4/60 w-12">
        {duration > 0 ? formatTime(duration) : '–:––'}
      </span>
    </div>
  );
};

export default PlayerSeekBar;
