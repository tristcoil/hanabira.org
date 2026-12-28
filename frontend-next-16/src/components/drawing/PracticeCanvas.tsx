"use client";

import React, {
  useState,
  useRef,
  useEffect,
  useCallback,
  forwardRef,
  useImperativeHandle,
} from "react";
import {
  ArrowUturnLeftIcon,
  LightBulbIcon,
  PlayIcon,
  StopIcon,
  TrashIcon,
  PencilIcon,
  HandRaisedIcon,
  CursorArrowRaysIcon,
  ArrowRightIcon,
  ArrowPathIcon,
} from "@heroicons/react/24/outline";
import {
  matchStroke,
  sampleTemplateStrokes,
  polylineLength,
  KVG_VIEW_SIZE,
  type Point,
  type TemplateStroke,
} from "@/features/drawing/strokeMatch";

export type PracticeMode = "trace" | "recall" | "free";

export interface PracticeResult {
  grade: number; // 0..100
  misses: number;
  hints: number;
  mode: PracticeMode;
}

export interface PracticeCanvasHandle {
  undo: () => void;
  clear: () => void;
  hint: () => void;
  toggleDemo: () => void;
}

/** Ink point in template space (0..109) + pressure (0..1). */
interface InkPoint extends Point {
  p: number;
}

interface AcceptedStroke {
  ink: InkPoint[];
  templateIndex: number; // -1 in free mode
}

interface Props {
  character: string;
  strokes: string[]; // KVG path data
  mode: PracticeMode;
  snap: boolean;
  penOnly: boolean;
  isDarkMode: boolean;
  loading?: boolean;
  onComplete?: (result: PracticeResult) => void;
  onNext?: () => void; // renders a "Next" button in the completion overlay
}

type Feedback = { kind: "ok" | "warn" | "error"; text: string } | null;

/** How long touch input stays ignored after pen input (palm rejection). */
const PEN_PRIORITY_MS = 8000;
/** Fraction of the canvas used by the character box (rest is margin). */
const BOX = 0.88;

const gradeLabel = (g: number) =>
  g >= 95 ? "Perfect!" : g >= 85 ? "Excellent" : g >= 70 ? "Good" : g >= 50 ? "Almost there" : "Keep practicing";

/** rAF-driven stroke-order draw animation for one SVG path. */
function AnimatedStrokePath({
  d,
  length,
  duration,
  color,
  width,
  loop = false,
  onDone,
}: {
  d: string;
  length: number;
  duration: number; // seconds
  color: string;
  width: number;
  loop?: boolean;
  onDone?: () => void;
}) {
  const ref = useRef<SVGPathElement>(null);
  const onDoneRef = useRef(onDone);
  onDoneRef.current = onDone;

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let raf = 0;
    let start: number | null = null;
    let cancelled = false;
    const total = Math.max(0.15, duration) * 1000;
    const tick = (t: number) => {
      if (cancelled) return;
      if (start === null) start = t;
      const k = Math.min(1, (t - start) / total);
      el.setAttribute("stroke-dashoffset", String(length * (1 - k)));
      if (k < 1) {
        raf = requestAnimationFrame(tick);
      } else if (loop) {
        start = null;
        raf = requestAnimationFrame(tick);
      } else {
        onDoneRef.current?.();
      }
    };
    raf = requestAnimationFrame(tick);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
    };
  }, [d, length, duration, loop]);

  return (
    <path
      ref={ref}
      d={d}
      fill="none"
      stroke={color}
      strokeWidth={width}
      strokeLinecap="round"
      strokeLinejoin="round"
      strokeDasharray={length}
      strokeDashoffset={length}
    />
  );
}

const PracticeCanvas = forwardRef<PracticeCanvasHandle, Props>(function PracticeCanvas(
  { character, strokes, mode, snap, penOnly, isDarkMode, loading, onComplete, onNext },
  handleRef,
) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  const [cssSize, setCssSize] = useState(0);
  const [accepted, setAccepted] = useState<AcceptedStroke[]>([]);
  const [feedback, setFeedback] = useState<Feedback>(null);
  const [hintIndex, setHintIndex] = useState<number | null>(null);
  const [demoPlaying, setDemoPlaying] = useState(false);
  const [demoStroke, setDemoStroke] = useState(0);
  const [completedResult, setCompletedResult] = useState<PracticeResult | null>(null);
  const [inputType, setInputType] = useState<"pen" | "touch" | "mouse" | null>(null);

  const templatesRef = useRef<TemplateStroke[]>([]);
  const currentInkRef = useRef<InkPoint[]>([]);
  const activePointerRef = useRef<number | null>(null);
  const pointerTypeRef = useRef<string>("mouse");
  const canvasRectRef = useRef<DOMRect | null>(null);
  const lastPenTimeRef = useRef(0);
  const missesRef = useRef(0);
  const missesOnCurrentRef = useRef(0);
  const hintsRef = useRef(0);
  const feedbackTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rejectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const acceptedRef = useRef<AcceptedStroke[]>([]);
  acceptedRef.current = accepted;

  const totalStrokes = strokes.length;
  const expectedIndex = mode === "free" ? -1 : accepted.length;

  // ---- geometry helpers -------------------------------------------------
  const pad = cssSize * ((1 - BOX) / 2);
  const scale = cssSize > 0 ? (cssSize * BOX) / KVG_VIEW_SIZE : 1;

  const toTemplate = useCallback(
    (cssX: number, cssY: number): Point => ({ x: (cssX - pad) / scale, y: (cssY - pad) / scale }),
    [pad, scale],
  );
  const toCss = useCallback(
    (p: Point): Point => ({ x: p.x * scale + pad, y: p.y * scale + pad }),
    [pad, scale],
  );

  // ---- colors -----------------------------------------------------------
  const inkColor = isDarkMode ? "#e5e9f0" : "#2e3440";
  const ghostColor = isDarkMode ? "#4c566a" : "#d1d5db";
  const accentColor = isDarkMode ? "#88c0d0" : "#4f46e5";
  const dangerColor = "#bf616a";

  // ---- canvas sizing (DPR-aware) ----------------------------------------
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver((entries) => {
      const w = Math.round(entries[0].contentRect.width);
      if (w > 0) setCssSize(w);
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || cssSize === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.round(cssSize * dpr);
    canvas.height = Math.round(cssSize * dpr);
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }, [cssSize]);

  // ---- template sampling ------------------------------------------------
  useEffect(() => {
    if (strokes.length === 0) {
      templatesRef.current = [];
      return;
    }
    templatesRef.current = sampleTemplateStrokes(strokes);
  }, [strokes]);

  // ---- ink rendering ----------------------------------------------------
  const strokeWidthFor = useCallback(
    (pressure: number) => {
      const base = Math.max(4, cssSize * 0.02);
      return base * (0.55 + 0.9 * pressure);
    },
    [cssSize],
  );

  const drawInkSegments = useCallback(
    (ctx: CanvasRenderingContext2D, pts: InkPoint[], from: number, color: string) => {
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.strokeStyle = color;
      for (let i = Math.max(1, from); i < pts.length; i++) {
        const prev = toCss(pts[i - 1]);
        const curr = toCss(pts[i]);
        ctx.beginPath();
        ctx.lineWidth = strokeWidthFor((pts[i - 1].p + pts[i].p) / 2);
        if (i >= 2) {
          const p0 = toCss(pts[i - 2]);
          ctx.moveTo((p0.x + prev.x) / 2, (p0.y + prev.y) / 2);
          ctx.quadraticCurveTo(prev.x, prev.y, (prev.x + curr.x) / 2, (prev.y + curr.y) / 2);
        } else {
          ctx.moveTo(prev.x, prev.y);
          ctx.lineTo(curr.x, curr.y);
        }
        ctx.stroke();
      }
    },
    [toCss, strokeWidthFor],
  );

  const redrawAll = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, cssSize, cssSize);
    // Snapped strokes are rendered as SVG template paths; raw ink only when
    // snapping is off (or in free mode, which never snaps).
    if (!snap || mode === "free") {
      for (const s of acceptedRef.current) drawInkSegments(ctx, s.ink, 1, inkColor);
    }
  }, [cssSize, snap, mode, drawInkSegments, inkColor]);

  useEffect(() => {
    redrawAll();
  }, [redrawAll, accepted]);

  // ---- reset on character / mode change ----------------------------------
  const resetAll = useCallback(() => {
    currentInkRef.current = [];
    activePointerRef.current = null;
    missesRef.current = 0;
    missesOnCurrentRef.current = 0;
    hintsRef.current = 0;
    setAccepted([]);
    setFeedback(null);
    setHintIndex(null);
    setDemoPlaying(false);
    setCompletedResult(null);
    if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
  }, []);

  useEffect(() => {
    resetAll();
  }, [character, mode, resetAll]);

  // ---- feedback helper ----------------------------------------------------
  const showFeedback = useCallback((fb: Feedback, ms = 2600) => {
    if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
    setFeedback(fb);
    if (fb) feedbackTimerRef.current = setTimeout(() => setFeedback(null), ms);
  }, []);

  useEffect(
    () => () => {
      if (feedbackTimerRef.current) clearTimeout(feedbackTimerRef.current);
      if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
    },
    [],
  );

  // ---- hint ---------------------------------------------------------------
  const triggerHint = useCallback(
    (manual: boolean) => {
      if (mode === "free" || completedResult) return;
      const idx = acceptedRef.current.length;
      if (idx >= totalStrokes) return;
      if (manual) hintsRef.current += 1;
      setHintIndex(idx);
    },
    [mode, completedResult, totalStrokes],
  );

  // ---- demo ---------------------------------------------------------------
  const toggleDemo = useCallback(() => {
    if (completedResult) return;
    setDemoPlaying((prev) => {
      if (!prev) setDemoStroke(0);
      return !prev;
    });
  }, [completedResult]);

  const demoDurationFor = (idx: number) => {
    const len = templatesRef.current[idx]?.length || 100;
    return Math.max(0.4, Math.min(1.6, len / 100));
  };

  // ---- stroke lifecycle ---------------------------------------------------
  const finishCharacter = useCallback(() => {
    const grade = Math.max(0, 100 - 8 * missesRef.current - 12 * hintsRef.current);
    const result: PracticeResult = {
      grade,
      misses: missesRef.current,
      hints: hintsRef.current,
      mode,
    };
    setCompletedResult(result);
    onComplete?.(result);
  }, [mode, onComplete]);

  const finalizeStroke = useCallback(() => {
    const pts = currentInkRef.current;
    currentInkRef.current = [];
    if (pts.length < 2) {
      redrawAll();
      return;
    }
    // Ignore accidental taps (tiny marks)
    if (pts.length < 4 && polylineLength(pts) < KVG_VIEW_SIZE * 0.015) {
      redrawAll();
      return;
    }

    if (mode === "free") {
      setAccepted((prev) => [...prev, { ink: pts, templateIndex: -1 }]);
      return;
    }

    const idx = acceptedRef.current.length;
    if (idx >= totalStrokes) return;

    const remaining: number[] = [];
    for (let i = idx; i < totalStrokes; i++) remaining.push(i);

    const tolerance =
      (pointerTypeRef.current === "touch" ? 1.3 : 1.0) * (mode === "recall" ? 1.15 : 1.0);
    const result = matchStroke(
      pts,
      templatesRef.current.map((t) => t.points),
      idx,
      remaining,
      KVG_VIEW_SIZE,
      tolerance,
    );

    if (result.verdict === "correct") {
      missesOnCurrentRef.current = 0;
      setHintIndex(null);
      showFeedback(null);
      const isLast = idx + 1 >= totalStrokes;
      setAccepted((prev) => [...prev, { ink: pts, templateIndex: idx }]);
      if (isLast) finishCharacter();
      return;
    }

    // Wrong stroke: flash it in red, then remove it
    missesRef.current += 1;
    missesOnCurrentRef.current += 1;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (ctx) {
      redrawAll();
      drawInkSegments(ctx, pts, 1, dangerColor);
      if (rejectTimerRef.current) clearTimeout(rejectTimerRef.current);
      rejectTimerRef.current = setTimeout(() => redrawAll(), 350);
    }

    if (result.verdict === "wrong-direction") {
      showFeedback({ kind: "warn", text: "Right stroke, wrong direction - start from the dot" });
    } else if (result.verdict === "wrong-stroke" && result.matchedIndex !== undefined) {
      showFeedback({
        kind: "warn",
        text: `That's stroke ${result.matchedIndex + 1} - stroke ${idx + 1} comes first`,
      });
    } else {
      showFeedback({ kind: "error", text: "Not quite - try again" });
    }
    if (missesOnCurrentRef.current >= 2) triggerHint(false);
  }, [
    mode,
    totalStrokes,
    redrawAll,
    drawInkSegments,
    dangerColor,
    showFeedback,
    triggerHint,
    finishCharacter,
  ]);

  // ---- pointer handlers ---------------------------------------------------
  const acceptsPointer = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType === "touch") {
        if (penOnly) return false;
        if (Date.now() - lastPenTimeRef.current < PEN_PRIORITY_MS) return false;
      }
      return true;
    },
    [penOnly],
  );

  const handlePointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (demoPlaying || completedResult || loading) return;
      if (activePointerRef.current !== null) return; // one stroke at a time
      if (!acceptsPointer(e)) return;
      if (e.pointerType === "pen") lastPenTimeRef.current = Date.now();
      // Pen eraser tip = undo
      if (e.pointerType === "pen" && (e.buttons & 32) !== 0) {
        setAccepted((prev) => prev.slice(0, -1));
        return;
      }
      if (e.pointerType === "mouse" && e.buttons !== 1) return;
      e.preventDefault();

      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);
      activePointerRef.current = e.pointerId;
      pointerTypeRef.current = e.pointerType;
      setInputType(e.pointerType as "pen" | "touch" | "mouse");
      canvasRectRef.current = canvas.getBoundingClientRect();

      const rect = canvasRectRef.current;
      const pt = toTemplate(e.clientX - rect.left, e.clientY - rect.top);
      currentInkRef.current = [{ ...pt, p: e.pressure > 0 ? e.pressure : 0.5 }];
    },
    [demoPlaying, completedResult, loading, acceptsPointer, toTemplate],
  );

  const handlePointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerRef.current !== e.pointerId) return;
      const rect = canvasRectRef.current;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!rect || !ctx) return;
      e.preventDefault();

      const native = e.nativeEvent as PointerEvent;
      const events: PointerEvent[] =
        typeof native.getCoalescedEvents === "function" && native.getCoalescedEvents().length > 0
          ? native.getCoalescedEvents()
          : [native];

      const pts = currentInkRef.current;
      const before = pts.length;
      for (const ev of events) {
        const pt = toTemplate(ev.clientX - rect.left, ev.clientY - rect.top);
        const last = pts[pts.length - 1];
        // Skip sub-threshold jitter (finger needs a larger dead zone than pen)
        const minDist = (pointerTypeRef.current === "touch" ? 1.2 : 0.35) / scale;
        if (last && Math.hypot(last.x - pt.x, last.y - pt.y) < minDist) continue;
        pts.push({ ...pt, p: ev.pressure > 0 ? ev.pressure : 0.5 });
      }
      if (pts.length > before) drawInkSegments(ctx, pts, before, inkColor);
    },
    [toTemplate, scale, drawInkSegments, inkColor],
  );

  const handlePointerUp = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (activePointerRef.current !== e.pointerId) return;
      activePointerRef.current = null;
      e.preventDefault();
      finalizeStroke();
    },
    [finalizeStroke],
  );

  const handlePointerCancel = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    if (activePointerRef.current !== e.pointerId) return;
    activePointerRef.current = null;
    currentInkRef.current = [];
    redrawAll();
  }, [redrawAll]);

  // ---- imperative API -----------------------------------------------------
  const undo = useCallback(() => {
    if (completedResult) return;
    setAccepted((prev) => prev.slice(0, -1));
    setHintIndex(null);
    showFeedback(null);
  }, [completedResult, showFeedback]);

  const clear = useCallback(() => {
    resetAll();
  }, [resetAll]);

  useImperativeHandle(
    handleRef,
    () => ({ undo, clear, hint: () => triggerHint(true), toggleDemo }),
    [undo, clear, triggerHint, toggleDemo],
  );

  // ---- render -------------------------------------------------------------
  const snappedCount =
    mode !== "free" && snap ? accepted.length : 0;
  const showGhosts = mode === "trace";
  const startDot =
    mode === "trace" && !completedResult && !demoPlaying && expectedIndex >= 0 && expectedIndex < totalStrokes
      ? templatesRef.current[expectedIndex]?.points[0]
      : hintIndex !== null
        ? templatesRef.current[hintIndex]?.points[0]
        : undefined;

  const progressDots = totalStrokes > 0 && totalStrokes <= 16 && mode !== "free";
  const gridColor = isDarkMode ? "#81a1c1" : "#9ca3af";

  const InputBadgeIcon =
    inputType === "pen" ? PencilIcon : inputType === "touch" ? HandRaisedIcon : CursorArrowRaysIcon;
  const penPriorityActive =
    penOnly || Date.now() - lastPenTimeRef.current < PEN_PRIORITY_MS;

  return (
    <div className="select-none">
      <div
        ref={containerRef}
        className="relative w-full aspect-square bg-gray-50 dark:bg-[#2e3440] border-2 border-gray-200 dark:border-[#4c566a] rounded-lg overflow-hidden"
        style={{ touchAction: "none" }}
        onContextMenu={(e) => e.preventDefault()}
      >
        {/* Grid cross lines */}
        <svg className="absolute inset-0 w-full h-full pointer-events-none opacity-20 dark:opacity-10" aria-hidden="true">
          <line x1="50%" y1="0" x2="50%" y2="100%" stroke={gridColor} strokeWidth="1" strokeDasharray="6,4" />
          <line x1="0" y1="50%" x2="100%" y2="50%" stroke={gridColor} strokeWidth="1" strokeDasharray="6,4" />
        </svg>

        {/* Free-mode reference watermark */}
        {mode === "free" && (
          <div className="absolute bottom-2 right-3 text-5xl opacity-[0.07] pointer-events-none text-gray-800 dark:text-[#eceff4]">
            {character}
          </div>
        )}

        {/* Template layer: ghosts, snapped strokes, hint, demo, start dot */}
        <div className="absolute pointer-events-none" style={{ inset: `${((1 - BOX) / 2) * 100}%` }}>
          <svg viewBox={`0 0 ${KVG_VIEW_SIZE} ${KVG_VIEW_SIZE}`} className="w-full h-full">
            {/* Tracing ghosts */}
            {showGhosts &&
              !demoPlaying &&
              strokes.map((d, i) =>
                i >= accepted.length ? (
                  <path
                    key={`ghost-${i}`}
                    d={d}
                    fill="none"
                    stroke={ghostColor}
                    strokeWidth={i === expectedIndex ? 5.5 : 4.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    opacity={i === expectedIndex ? 0.95 : 0.55}
                  />
                ) : null,
              )}

            {/* Snapped (accepted) strokes drawn as clean template paths */}
            {!demoPlaying &&
              strokes.slice(0, snappedCount).map((d, i) => (
                <path
                  key={`snap-${i}`}
                  d={d}
                  fill="none"
                  stroke={inkColor}
                  strokeWidth={5.5}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ))}

            {/* Hint: animated draw of the expected stroke */}
            {hintIndex !== null && !demoPlaying && templatesRef.current[hintIndex] && (
              <AnimatedStrokePath
                d={strokes[hintIndex]}
                length={templatesRef.current[hintIndex].length + 2}
                duration={demoDurationFor(hintIndex)}
                color={accentColor}
                width={5.5}
                loop
              />
            )}

            {/* Demo playback */}
            {demoPlaying && (
              <>
                {strokes.slice(0, demoStroke).map((d, i) => (
                  <path
                    key={`demo-done-${i}`}
                    d={d}
                    fill="none"
                    stroke={inkColor}
                    strokeWidth={5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                ))}
                {demoStroke < totalStrokes && templatesRef.current[demoStroke] && (
                  <AnimatedStrokePath
                    key={`demo-${demoStroke}`}
                    d={strokes[demoStroke]}
                    length={templatesRef.current[demoStroke].length + 2}
                    duration={demoDurationFor(demoStroke)}
                    color={accentColor}
                    width={5.5}
                    onDone={() => {
                      setTimeout(() => {
                        setDemoStroke(demoStroke + 1);
                        if (demoStroke + 1 >= totalStrokes) {
                          setTimeout(() => setDemoPlaying(false), 600);
                        }
                      }, 220);
                    }}
                  />
                )}
              </>
            )}

            {/* Start dot for the next expected stroke */}
            {startDot && (
              <circle cx={startDot.x} cy={startDot.y} r={3.2} fill={accentColor} className="animate-pulse" />
            )}
          </svg>
        </div>

        {/* Ink canvas */}
        <canvas
          ref={canvasRef}
          className="absolute inset-0 w-full h-full cursor-crosshair"
          style={{ width: "100%", height: "100%", touchAction: "none" }}
          onPointerDown={handlePointerDown}
          onPointerMove={handlePointerMove}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onLostPointerCapture={handlePointerCancel}
        />

        {/* Input-type badge */}
        {inputType && (
          <div
            className="absolute top-2 right-2 flex items-center gap-1 px-1.5 py-1 rounded-md bg-white/70 dark:bg-[#3b4252]/70 text-gray-400 dark:text-[#81a1c1] pointer-events-none"
            title={
              inputType === "pen" && penPriorityActive
                ? "Pen detected - touch input is ignored (palm rejection)"
                : `Input: ${inputType}`
            }
          >
            <InputBadgeIcon className="h-3.5 w-3.5" />
            {inputType === "pen" && <span className="text-[10px] font-medium">pen</span>}
          </div>
        )}

        {/* Loading / empty state */}
        {(loading || totalStrokes === 0) && !demoPlaying && (
          <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
            <span className="text-sm text-gray-400 dark:text-[#81a1c1]">
              {loading ? "Loading strokes…" : "No stroke data for this character"}
            </span>
          </div>
        )}

        {/* Completion overlay */}
        {completedResult && (
          <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 dark:bg-[#2e3440]/70 backdrop-blur-[2px]">
            <div className="text-center px-8 py-6 rounded-xl bg-white dark:bg-[#3b4252] shadow-xl border border-gray-200 dark:border-[#4c566a]">
              <div
                className={`text-5xl font-bold mb-1 ${
                  completedResult.grade >= 85
                    ? "text-[#a3be8c]"
                    : completedResult.grade >= 60
                      ? "text-[#ebcb8b]"
                      : "text-[#d08770]"
                }`}
              >
                {completedResult.grade}
              </div>
              <div className="text-sm font-medium text-gray-700 dark:text-[#d8dee9] mb-1">
                {gradeLabel(completedResult.grade)}
              </div>
              {(completedResult.misses > 0 || completedResult.hints > 0) && (
                <div className="text-xs text-gray-400 dark:text-[#81a1c1] mb-2">
                  {completedResult.misses > 0 && `${completedResult.misses} miss${completedResult.misses > 1 ? "es" : ""}`}
                  {completedResult.misses > 0 && completedResult.hints > 0 && " · "}
                  {completedResult.hints > 0 && `${completedResult.hints} hint${completedResult.hints > 1 ? "s" : ""}`}
                </div>
              )}
              <div className="flex gap-2 justify-center mt-3">
                <button
                  onClick={clear}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  <ArrowPathIcon className="h-4 w-4" />
                  Retry
                </button>
                {onNext && (
                  <button
                    onClick={onNext}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md text-sm font-medium text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1] transition-colors shadow-sm"
                  >
                    Next
                    <ArrowRightIcon className="h-4 w-4" />
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Toolbar: progress + feedback (left), actions (right) */}
      <div className="mt-3 flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1">
          {mode !== "free" && totalStrokes > 0 && !completedResult && (
            progressDots ? (
              <div className="flex items-center gap-1 flex-wrap">
                {Array.from({ length: totalStrokes }).map((_, i) => (
                  <span
                    key={i}
                    className={`rounded-full transition-all ${
                      i < accepted.length
                        ? "w-2 h-2 bg-[#a3be8c]"
                        : i === accepted.length
                          ? "w-2.5 h-2.5 ring-2 ring-[#5e81ac]/60 dark:ring-[#88c0d0]/60 bg-transparent"
                          : "w-2 h-2 bg-gray-200 dark:bg-[#434c5e]"
                    }`}
                  />
                ))}
              </div>
            ) : (
              <div className="flex items-center gap-2">
                <span className="text-xs text-gray-500 dark:text-[#81a1c1] whitespace-nowrap">
                  {accepted.length}/{totalStrokes}
                </span>
                <div className="w-24 h-1.5 bg-gray-200 dark:bg-[#434c5e] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#a3be8c] rounded-full transition-all"
                    style={{ width: `${(accepted.length / totalStrokes) * 100}%` }}
                  />
                </div>
              </div>
            )
          )}
          {feedback && (
            <p
              className={`text-xs mt-1 truncate ${
                feedback.kind === "ok"
                  ? "text-[#a3be8c]"
                  : feedback.kind === "warn"
                    ? "text-[#d08770] dark:text-[#ebcb8b]"
                    : "text-[#bf616a]"
              }`}
            >
              {feedback.text}
            </p>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            onClick={toggleDemo}
            disabled={totalStrokes === 0 || !!completedResult}
            className="p-2 rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:text-[#5e81ac] dark:hover:text-[#88c0d0] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label={demoPlaying ? "Stop demonstration" : "Play stroke demonstration"}
            title={demoPlaying ? "Stop demo" : "Demo (Space)"}
          >
            {demoPlaying ? <StopIcon className="h-5 w-5" /> : <PlayIcon className="h-5 w-5" />}
          </button>
          {mode !== "free" && (
            <button
              onClick={() => triggerHint(true)}
              disabled={totalStrokes === 0 || !!completedResult}
              className="p-2 rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:text-[#ebcb8b] dark:hover:text-[#ebcb8b] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
              aria-label="Show a hint for the next stroke"
              title="Hint (H)"
            >
              <LightBulbIcon className="h-5 w-5" />
            </button>
          )}
          <button
            onClick={undo}
            disabled={accepted.length === 0 || !!completedResult}
            className="p-2 rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:text-gray-700 dark:hover:text-[#88c0d0] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Undo last stroke"
            title="Undo (Z)"
          >
            <ArrowUturnLeftIcon className="h-5 w-5" />
          </button>
          <button
            onClick={clear}
            disabled={accepted.length === 0 && !completedResult}
            className="p-2 rounded-lg bg-gray-100 dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:text-[#bf616a] dark:hover:text-[#bf616a] hover:bg-gray-200 dark:hover:bg-[#4c566a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
            aria-label="Clear canvas"
            title="Clear (C)"
          >
            <TrashIcon className="h-5 w-5" />
          </button>
        </div>
      </div>
    </div>
  );
});

export default PracticeCanvas;
