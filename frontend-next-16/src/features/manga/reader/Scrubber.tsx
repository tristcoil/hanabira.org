"use client";

// Where you are in the volume: a hairline along the bottom edge while you read,
// which opens into a slider and page thumbnails when you reach for it (hover on
// desktop, the bars on a phone). Thumbnails are small bitmaps made on demand -
// never the full-size pages - and follow the reading direction.

import { memo, useEffect, useRef, useState } from "react";
import { cachedThumbnail, thumbnailFor } from "../thumbnails";
import type { PageEntry } from "../types";
import { currentVisible, useReader } from "./store";

const Thumb = memo(function Thumb({
  page,
  index,
  active,
  hasText,
  onPick,
}: {
  page: PageEntry;
  index: number;
  active: boolean;
  hasText: boolean;
  onPick: (i: number) => void;
}) {
  const [src, setSrc] = useState<string | undefined>(() => cachedThumbnail(page.objectUrl));
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (src) return;
    const el = ref.current;
    if (!el) return;
    let cancelled = false;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        io.disconnect();
        void thumbnailFor(page.objectUrl, page.file).then((url) => {
          if (!cancelled && url) setSrc(url);
        });
      },
      { rootMargin: "200px" }
    );
    io.observe(el);
    return () => {
      cancelled = true;
      io.disconnect();
    };
  }, [page, src]);
  return (
    <button
      ref={ref}
      type="button"
      onClick={() => onPick(index)}
      aria-label={`Page ${index + 1}`}
      aria-current={active ? "page" : undefined}
      className={`relative h-16 w-11 flex-shrink-0 overflow-hidden rounded border-2 bg-gray-100 transition-colors dark:bg-[#2e3440] ${
        active ? "border-indigo-500 dark:border-[#88c0d0]" : "border-transparent hover:border-gray-300 dark:hover:border-[#4c566a]"
      }`}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" className="h-full w-full object-cover" draggable={false} />
      ) : (
        <span className="text-[10px] tabular-nums text-gray-400 dark:text-[#81a1c1]">{index + 1}</span>
      )}
      {!hasText && <span className="absolute inset-x-0 bottom-0 h-0.5 bg-gray-300/80 dark:bg-[#4c566a]" title="No text yet" />}
    </button>
  );
});

export default function Scrubber() {
  const pages = useReader((s) => s.pages);
  const ocr = useReader((s) => s.ocr);
  const rtl = useReader((s) => s.settings.rtl);
  const chrome = useReader((s) => s.chrome);
  const touch = useReader((s) => s.viewport.touch);
  const visibleKey = useReader((s) => currentVisible(s).join(","));
  const [hover, setHover] = useState(false);
  const stripRef = useRef<HTMLDivElement>(null);
  const visible = visibleKey.split(",").filter(Boolean).map(Number);
  const last = visible[visible.length - 1] ?? 0;
  const n = pages.length;
  const progress = n > 1 ? (last + 1) / n : 1;
  const open = touch ? chrome : hover || chrome;

  // Keep the current page's thumbnail in view.
  useEffect(() => {
    if (!open) return;
    const strip = stripRef.current;
    const el = strip?.querySelector<HTMLElement>("[aria-current=page]");
    el?.scrollIntoView({ block: "nearest", inline: "center" });
  }, [open, visibleKey]);

  if (n < 2) return null;
  const pick = (i: number) => useReader.getState().goTo(i);

  return (
    <div
      className="pointer-events-none absolute inset-x-0 bottom-0 z-20"
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
    >
      {/* the reach area: the bottom edge wakes the scrubber on desktop */}
      {!touch && !open && <div className="pointer-events-auto h-6" aria-hidden="true" />}
      <div
        data-reader-chrome=""
        className={`border-t border-gray-200/80 bg-white/90 backdrop-blur-sm transition-all duration-200 dark:border-[#4c566a]/80 dark:bg-[#3b4252]/90 ${
          open ? "pointer-events-auto translate-y-0 opacity-100" : "translate-y-3 opacity-0"
        }`}
      >
        <div className="flex items-center gap-3 px-3 pt-2">
          <input
            type="range"
            min={1}
            max={n}
            value={last + 1}
            dir={rtl ? "rtl" : "ltr"}
            onChange={(e) => pick(Number(e.target.value) - 1)}
            aria-label="Page"
            className="h-1 flex-1 cursor-pointer accent-indigo-600 dark:accent-[#88c0d0]"
          />
          <span className="text-xs tabular-nums text-gray-500 dark:text-[#81a1c1]">{Math.round(progress * 100)}%</span>
        </div>
        <div ref={stripRef} className={`flex gap-1.5 overflow-x-auto px-3 pb-2 pt-2 ${rtl ? "flex-row-reverse" : ""}`}>
          {pages.map((page, i) => (
            <Thumb key={page.objectUrl} page={page} index={i} active={visible.includes(i)} hasText={ocr[i] !== undefined} onPick={pick} />
          ))}
        </div>
      </div>
      {/* the hairline, always there */}
      {!open && (
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-[3px] bg-black/5 dark:bg-white/5" aria-hidden="true">
          <div
            className={`absolute inset-y-0 bg-indigo-500/70 transition-[width] duration-300 dark:bg-[#88c0d0]/70 ${rtl ? "right-0" : "left-0"}`}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
      )}
    </div>
  );
}
