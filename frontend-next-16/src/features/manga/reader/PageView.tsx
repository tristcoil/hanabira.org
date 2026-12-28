"use client";

// The page - the one thing the reader is for, so it gets the whole screen.
//
// - Pages are sized in pixels from the measured stage, per fit mode, so a
//   spread is one unit and nothing depends on CSS percentage circularity.
//   The default fits the whole page; the old default (fit to width) drew a
//   manga page 1,324 px tall in a 738 px window.
// - Bubbles are dormant: invisible hit areas, a hairline on hover, a tint only
//   when selected. The i+1 dot is the one mark that stays.
// - Clicks on the outer thirds turn the page (by reading direction); the middle
//   clears the selection or, on touch, shows and hides the bars.
// - On a phone the sheet covers the lower third, so the page slides up far
//   enough to keep the tapped bubble in view.

import { memo, useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@heroicons/react/24/outline";
import { isIPlusOne, type BlockReadiness } from "../iPlusOne";
import type { BoxMode, HighlightTheme, OcrBlock, PageEntry } from "../types";
import { currentVisible, useReader } from "./store";

const THEME_RGB: Record<HighlightTheme, string> = {
  yellow: "250,204,21",
  blue: "56,189,248",
  green: "52,211,153",
  pink: "244,114,182",
  red: "251,146,60",
};

/** Height of the phone sheet when peeking - keep in step with ReadingPanel. */
export const SHEET_PEEK = 0.4;

function estimateFontPx(block: OcrBlock, w: number, h: number): number {
  const n = Math.max(1, block.lines?.length ?? 1);
  const vertical = block.vertical ?? h > w;
  return vertical ? (w / n) * 0.85 : (h / n) * 0.8;
}

interface CanvasProps {
  page: PageEntry;
  index: number;
  width: number;
  height: number;
  blocks: OcrBlock[];
  boxes: BoxMode;
  highlight: HighlightTheme;
  selected: OcrBlock | null;
  readiness: Map<OcrBlock, BlockReadiness> | null;
  numbered: boolean;
  hoverText: boolean;
  hitSlop: number;
  flash: boolean;
  busy: boolean;
  onSelect: (index: number, block: OcrBlock) => void;
}

const PageCanvas = memo(function PageCanvas({
  page, index, width, height, blocks, boxes, highlight, selected, readiness,
  numbered, hoverText, hitSlop, flash, busy, onSelect,
}: CanvasProps) {
  const scale = page.naturalWidth ? width / page.naturalWidth : 1;
  const rgb = THEME_RGB[highlight];
  return (
    <div className="relative flex-shrink-0 bg-white shadow-[0_1px_10px_rgba(15,23,42,0.14)] dark:shadow-[0_2px_16px_rgba(0,0,0,0.5)]" style={{ width, height }}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={page.objectUrl}
        alt={`Page ${index + 1}`}
        draggable={false}
        decoding="async"
        className="block h-full w-full select-none dark:brightness-[.93]"
      />
      {busy && (
        <div className="absolute inset-0 flex items-center justify-center bg-white/30 dark:bg-black/25">
          <span className="rounded-full bg-white/95 px-3 py-1.5 text-xs text-gray-700 shadow dark:bg-[#3b4252]/95 dark:text-[#d8dee9]">
            Reading the text…
          </span>
        </div>
      )}
      {blocks.map((block, i) => {
        const x = block.bbox.x0 * scale;
        const y = block.bbox.y0 * scale;
        const w = Math.max(4, (block.bbox.x1 - block.bbox.x0) * scale);
        const h = Math.max(4, (block.bbox.y1 - block.bbox.y0) * scale);
        const isSel = block === selected;
        const verdict = readiness?.get(block);
        const oneAway = verdict ? isIPlusOne(verdict) : false;
        const vertical = block.vertical ?? h > w;
        const fontPx = Math.max(8, block.fontSize ? block.fontSize * scale : estimateFontPx(block, w, h));
        const visual = isSel
          ? "bg-indigo-500/[.12] ring-2 ring-indigo-500/80 dark:bg-[#88c0d0]/15 dark:ring-[#88c0d0]/90"
          : boxes === "hover"
            ? `group-hover/bubble:ring-1 group-hover/bubble:ring-indigo-500/60 dark:group-hover/bubble:ring-[#88c0d0]/70 group-focus-visible/bubble:ring-2 group-focus-visible/bubble:ring-indigo-500 ${flash ? "ring-1 ring-indigo-400/60 bg-indigo-400/10" : ""}`
            : boxes === "never"
              ? "group-focus-visible/bubble:ring-2 group-focus-visible/bubble:ring-indigo-500"
              : "group-focus-visible/bubble:ring-2 group-focus-visible/bubble:ring-indigo-500";
        return (
          <div
            key={i}
            role="button"
            tabIndex={0}
            data-bubble=""
            {...(isSel ? { "data-selected-bubble": "" } : {})}
            aria-label={block.text}
            aria-pressed={isSel}
            onClick={(e) => {
              e.stopPropagation();
              onSelect(index, block);
            }}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                onSelect(index, block);
              }
            }}
            title={hoverText ? block.text : undefined}
            className="group/bubble absolute cursor-pointer focus:outline-none"
            style={{ left: x - hitSlop, top: y - hitSlop, width: w + 2 * hitSlop, height: h + 2 * hitSlop }}
          >
            <div
              aria-hidden="true"
              className={`pointer-events-none absolute rounded-[3px] transition-[background-color,box-shadow] duration-300 ${visual}`}
              style={{
                inset: hitSlop,
                ...(boxes === "always" && !isSel
                  ? { backgroundColor: `rgba(${rgb},0.16)`, boxShadow: `inset 0 0 0 1px rgba(${rgb},0.65)` }
                  : {}),
              }}
            />
            {/* A real text layer under the cursor: selectable, and scanned by
                popup dictionaries such as Yomitan. */}
            <span
              lang="ja"
              className="absolute block overflow-hidden text-transparent select-text"
              style={{
                inset: hitSlop,
                fontSize: fontPx,
                lineHeight: 1.15,
                writingMode: vertical ? "vertical-rl" : "horizontal-tb",
                whiteSpace: "pre-line",
              }}
            >
              {(block.lines?.length ? block.lines : [block.text]).join("\n")}
            </span>
            {numbered && (
              <span
                className="pointer-events-none absolute rounded-br bg-sky-600/90 px-1 text-[9px] font-bold leading-tight text-white dark:bg-[#5e81ac]"
                style={{ left: hitSlop, top: hitSlop }}
              >
                {i + 1}
              </span>
            )}
            {oneAway && !isSel && (
              <span
                aria-hidden="true"
                className="pointer-events-none absolute h-2.5 w-2.5 rounded-full bg-[#a3be8c] ring-2 ring-white dark:ring-[#2e3440]"
                style={{ right: hitSlop - 5, top: hitSlop - 5 }}
              />
            )}
          </div>
        );
      })}
    </div>
  );
});

type Zone = "left" | "center" | "right";

export default function PageView() {
  const pages = useReader((s) => s.pages);
  const ocr = useReader((s) => s.ocr);
  const settings = useReader((s) => s.settings);
  const visibleKey = useReader((s) => currentVisible(s).join(","));
  const selection = useReader((s) => s.selection);
  const readiness = useReader((s) => s.readiness);
  const zoom = useReader((s) => s.zoom);
  const translations = useReader((s) => s.pageTranslations);
  const singleOcr = useReader((s) => s.singleOcr);
  const touch = useReader((s) => s.viewport.touch);
  const viewportH = useReader((s) => s.viewport.h);
  const panelOpen = useReader((s) => s.panel.open);
  const sheetFull = useReader((s) => s.sheetFull);
  const epoch = useReader((s) => s.epoch);

  const visible = useMemo(() => visibleKey.split(",").filter(Boolean).map(Number), [visibleKey]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 0, h: 0 });
  const [hoverZone, setHoverZone] = useState<Zone | null>(null);
  const [flash, setFlash] = useState(false);
  const [shift, setShift] = useState(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBox({ w: el.clientWidth, h: el.clientHeight }));
    ro.observe(el);
    setBox({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  // A new volume: show the tappable areas once, faintly, then let them rest.
  useEffect(() => {
    if (settings.boxes !== "hover") return;
    setFlash(true);
    const t = window.setTimeout(() => setFlash(false), 1400);
    return () => window.clearTimeout(t);
  }, [epoch, settings.boxes]);

  // ── Sizing ──
  const pad = touch ? 0 : 16;
  const availW = Math.max(100, box.w - 2 * pad);
  const availH = Math.max(100, box.h - 2 * pad);
  const aspects = visible.map((i) => {
    const p = pages[i];
    return p && p.naturalWidth && p.naturalHeight ? p.naturalWidth / p.naturalHeight : 0.7;
  });
  const sumAspect = aspects.reduce((a, b) => a + b, 0) || 0.7;
  let baseH: number;
  switch (settings.fit) {
    case "width":
      baseH = availW / sumAspect;
      break;
    case "height":
      baseH = availH;
      break;
    case "original":
      baseH = Math.max(...visible.map((i) => pages[i]?.naturalHeight || availH));
      break;
    default:
      baseH = Math.min(availH, availW / sumAspect);
  }
  const pageH = Math.max(80, Math.round(baseH * zoom));
  const order = settings.rtl ? [...visible].reverse() : visible;
  const overflowing = box.w > 0 && (pageH > box.h + 2 || sumAspect * pageH > box.w + 2);

  // New page(s): back to the top (and the reading side) of a tall page.
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    el.scrollTo({ top: 0, left: settings.rtl ? el.scrollWidth : 0 });
    setShift(0);
  }, [visibleKey, settings.rtl]);

  // Decode the neighbours ahead of time, so a page turn never flashes blank.
  const preloaded = useRef(new Map<string, HTMLImageElement>());
  useEffect(() => {
    if (!visible.length) return;
    const lo = Math.max(0, visible[0] - 2);
    const hi = Math.min(pages.length - 1, visible[visible.length - 1] + 3);
    const keep = new Map<string, HTMLImageElement>();
    for (let i = lo; i <= hi; i++) {
      const url = pages[i]?.objectUrl;
      if (!url || visible.includes(i)) continue;
      const img = preloaded.current.get(url) ?? new window.Image();
      if (!preloaded.current.has(url)) {
        img.src = url;
        img.decode?.().catch(() => {});
      }
      keep.set(url, img);
    }
    preloaded.current = keep;
  }, [visible, pages]);

  // Keep the tapped bubble above the phone sheet.
  useLayoutEffect(() => {
    if (!touch || !panelOpen || sheetFull || !selection) {
      setShift(0);
      return;
    }
    const el = document.querySelector("[data-selected-bubble]");
    const stage = scrollRef.current;
    if (!el || !stage) return;
    const rect = el.getBoundingClientRect();
    const limit = viewportH * (1 - SHEET_PEEK) - 12;
    const overshoot = rect.bottom + shift - limit;
    if (overshoot <= 0) {
      if (shift && rect.bottom + shift < limit) setShift(0);
      return;
    }
    if (stage.scrollHeight > stage.clientHeight + 4) {
      stage.scrollBy({ top: overshoot + 12, behavior: "smooth" });
    } else {
      setShift(Math.min(overshoot + 12, Math.max(0, rect.top + shift - 56)));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selection, panelOpen, sheetFull, touch, viewportH]);

  // ── Selecting ──
  const onSelect = useCallback((index: number, block: OcrBlock) => {
    const s = useReader.getState();
    if (s.selection?.block === block) {
      s.clearSelection();
      return;
    }
    s.select(index, block);
  }, []);

  // ── Zoom (ctrl/cmd + wheel, pinch, double click) ──
  const setZoom = useCallback((next: number) => {
    const z = Math.min(4, Math.max(0.5, +next.toFixed(3)));
    useReader.getState().set({ zoom: z });
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      setZoom(useReader.getState().zoom * (e.deltaY < 0 ? 1.1 : 1 / 1.1));
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [setZoom]);

  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pinch = useRef(0);
  const pan = useRef<{ x: number; y: number; sl: number; st: number; moved: boolean } | null>(null);
  const swipe = useRef<{ x: number; y: number; t: number } | null>(null);
  const suppressClick = useRef(false);

  const onPointerDown = (e: React.PointerEvent) => {
    pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.current.size === 2) {
      const [a, b] = Array.from(pointers.current.values());
      pinch.current = Math.hypot(a.x - b.x, a.y - b.y);
      swipe.current = null;
      return;
    }
    const onBubble = (e.target as HTMLElement).closest("[data-bubble]");
    if (e.pointerType === "touch") {
      swipe.current = { x: e.clientX, y: e.clientY, t: Date.now() };
    } else if (e.pointerType === "mouse" && e.button === 0 && !onBubble && overflowing) {
      const el = scrollRef.current;
      if (el) pan.current = { x: e.clientX, y: e.clientY, sl: el.scrollLeft, st: el.scrollTop, moved: false };
    }
  };

  const onPointerMove = (e: React.PointerEvent) => {
    if (pointers.current.has(e.pointerId)) {
      pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.current.size === 2) {
        const [a, b] = Array.from(pointers.current.values());
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch.current > 0 && d > 0) setZoom(useReader.getState().zoom * (d / pinch.current));
        pinch.current = d;
        return;
      }
      if (pan.current) {
        const el = scrollRef.current;
        const dx = e.clientX - pan.current.x;
        const dy = e.clientY - pan.current.y;
        if (Math.abs(dx) + Math.abs(dy) > 4) pan.current.moved = true;
        if (el) {
          el.scrollLeft = pan.current.sl - dx;
          el.scrollTop = pan.current.st - dy;
        }
      }
    }
    if (e.pointerType === "mouse" && !touch) {
      const zone = zoneOf(e.clientX, e.target as HTMLElement);
      setHoverZone(zone === "center" ? null : zone);
    }
  };

  const endPointer = (e: React.PointerEvent) => {
    pointers.current.delete(e.pointerId);
    if (pointers.current.size < 2) pinch.current = 0;
    if (pan.current?.moved) suppressClick.current = true;
    pan.current = null;
    const start = swipe.current;
    if (start && e.pointerType === "touch" && pointers.current.size === 0) {
      swipe.current = null;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      const el = scrollRef.current;
      const noHScroll = el ? el.scrollWidth <= el.clientWidth + 8 : true;
      if (noHScroll && Date.now() - start.t < 600 && Math.abs(dx) > 60 && Math.abs(dx) > 2 * Math.abs(dy)) {
        suppressClick.current = true;
        // Swiping right reveals the page on the left: next in manga order.
        const s = useReader.getState();
        s.turn(dx > 0 === settings.rtl ? 1 : -1);
      }
    }
  };

  function zoneOf(clientX: number, target: HTMLElement | null): Zone | null {
    const el = scrollRef.current;
    if (!el || target?.closest("[data-bubble]")) return null;
    if (zoom > 1.01 || overflowing) return "center";
    const rect = el.getBoundingClientRect();
    const fx = (clientX - rect.left) / Math.max(1, rect.width);
    return fx < 0.3 ? "left" : fx > 0.7 ? "right" : "center";
  }

  const onClick = (e: React.MouseEvent) => {
    if (suppressClick.current) {
      suppressClick.current = false;
      return;
    }
    if (window.getSelection()?.toString()) return; // selecting text for a dictionary
    const zone = zoneOf(e.clientX, e.target as HTMLElement);
    if (!zone) return;
    const s = useReader.getState();
    if (zone === "center") {
      if (s.selection) s.closePanel();
      else if (touch) s.showChrome(!s.chrome);
      return;
    }
    const forward = zone === "left" ? settings.rtl : !settings.rtl;
    s.turn(forward ? 1 : -1);
  };

  const onDoubleClick = (e: React.MouseEvent) => {
    if ((e.target as HTMLElement).closest("[data-bubble]")) return;
    setZoom(zoom > 1.01 ? 1 : 2);
  };

  if (!pages.length) return null;

  return (
    <div
      ref={scrollRef}
      data-page-stage=""
      className="absolute inset-0 overflow-auto overscroll-none"
      // A page that fits is ours to swipe, tap and pinch: left to the browser,
      // a horizontal swipe was taken as "go back" and closed the reader. A page
      // that is zoomed or taller than the screen pans natively instead.
      style={{ touchAction: overflowing || zoom > 1.01 ? "pan-x pan-y" : "none" }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onPointerLeave={() => setHoverZone(null)}
      onClick={onClick}
      onDoubleClick={onDoubleClick}
    >
      <div
        ref={contentRef}
        className="flex min-h-full min-w-full w-max items-center justify-center transition-transform duration-300 ease-out"
        style={{ padding: pad, transform: shift ? `translateY(${-shift}px)` : undefined }}
      >
        {order.map((i) => {
          const aspect = aspects[visible.indexOf(i)] ?? 0.7;
          const sel = selection?.page === i ? selection.block : null;
          return (
            <PageCanvas
              key={`${i}:${pages[i].objectUrl}`}
              page={pages[i]}
              index={i}
              width={Math.round(pageH * aspect)}
              height={pageH}
              blocks={ocr[i] ?? []}
              boxes={settings.boxes}
              highlight={settings.highlight}
              selected={sel}
              readiness={settings.iPlusOne ? readiness : null}
              numbered={Boolean(translations[i])}
              hoverText={settings.hoverText}
              hitSlop={touch ? 8 : 2}
              flash={flash}
              busy={Boolean(singleOcr?.includes(i))}
              onSelect={onSelect}
            />
          );
        })}
      </div>
      {hoverZone && !touch && (
        <div
          aria-hidden="true"
          className={`pointer-events-none fixed top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/25 p-2 text-white dark:bg-black/40 ${
            hoverZone === "left" ? "left-4" : "right-4"
          }`}
          style={hoverZone === "right" && panelOpen ? { right: "calc(22rem + 1rem)" } : undefined}
        >
          {hoverZone === "left" ? <ChevronLeftIcon className="h-5 w-5" /> : <ChevronRightIcon className="h-5 w-5" />}
        </div>
      )}
    </div>
  );
}
