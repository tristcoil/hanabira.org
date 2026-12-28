"use client";

// A turnable ring of sectors around a hub. The selected sector docks at
// `pointerAngle` (0 = right, 90 = top) and lifts outward. Drag the ring to
// spin it (it snaps to the nearest sector), tap a sector, or use the arrow
// keys. Motion runs outside React: one rAF loop writes the wheel rotation and
// the per-sector lift straight to the DOM, and stops when everything settles.
// A parent can also spin it like a prize wheel (the `spin` handle), and hear
// about a fast flick of the ring (`onFlick`) instead of the usual snap.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState, type KeyboardEvent, type PointerEvent, type ReactNode } from "react";

export interface DialItem {
  key: string;
  /** the large glyph in the sector */
  label: string;
  /** a short line under the glyph, e.g. a reading; "\n" breaks it in two */
  sub?: string;
  /** font size of `sub` in dial units (default 27) */
  subSize?: number;
  ariaLabel: string;
  /** fill classes for the sector, at rest and when selected */
  sectorClass: string;
  selectedClass: string;
  /** an exact fill colour (e.g. a traditional colour), over the classes */
  fill?: string;
  /** label colour classes; default is primary text */
  labelClass?: string;
  /** 0-1: a mastery arc drawn just outside the sector */
  progress?: number;
  subClass?: string;
  /** text-colour classes for a tiny dot under the label (e.g. a member the
   *  learner knows); say what it means in `ariaLabel` */
  mark?: string;
}

interface DialProps {
  items: DialItem[];
  /** index of the selected sector; -1 selects the hub */
  selected: number;
  onSelect: (i: number) => void;
  /** SVG content drawn at the centre, inside radius ~220 */
  hub: ReactNode;
  /** when set, the hub is a button with this label and selects -1 */
  hubLabel?: string;
  pointerAngle: number;
  ariaLabel: string;
  labelFont?: string;
  /** font size of the labels in dial units; by default they fill the sector */
  labelSize?: number;
  /** a fast flick of the ring (1 = clockwise); without it a flick just snaps */
  onFlick?: (dir: 1 | -1) => void;
}

export interface DialHandle {
  /** Turn |turns| or more full revolutions in the sign's direction and land
   *  sector `index` on the pointer. Resolves once the wheel stops. */
  spin: (index: number, turns: number, ms: number) => Promise<void>;
}

const VIEW = 1000;
const R_IN = 262;
const R_OUT = 432;
const R_LAB = 347;
const DEG = Math.PI / 180;
const LIFT_SELECTED = 18;
const LIFT_HOVER = 7;

const wrap180 = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180;
const polar = (r: number, deg: number): [number, number] => [r * Math.cos(deg * DEG), -r * Math.sin(deg * DEG)];
const r1 = (n: number) => Math.round(n * 10) / 10;
const easeInOut = (x: number) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
/** a prize wheel: fast off the hand, then a long coast to a stop */
const easeOut = (x: number) => 1 - Math.pow(1 - x, 3.4);
/** degrees per second that count as a flick rather than a drag */
const FLICK = 500;

/** An arc along radius r from angle a0 clockwise to a1 (degrees). */
function arcPath(r: number, a0: number, a1: number): string {
  const [x0, y0] = polar(r, a0);
  const [x1, y1] = polar(r, a1);
  return `M${r1(x0)} ${r1(y0)}A${r} ${r} 0 ${a0 - a1 > 180 ? 1 : 0} 1 ${r1(x1)} ${r1(y1)}`;
}

// Sectors unfold from the centre on first paint. Pure CSS, so the server
// HTML animates too - nothing flashes in after hydration.
const DIAL_CSS = `
@keyframes dial-unfold{from{opacity:0;transform:scale(.84)}to{opacity:1;transform:none}}
.dial-unfold{transform-box:view-box;transform-origin:0 0;animation:dial-unfold .75s cubic-bezier(.2,.8,.2,1) both}
@media (prefers-reduced-motion:reduce){.dial-unfold{animation:none}}
`;

function sectorPath(a0: number, a1: number): string {
  const [x0, y0] = polar(R_OUT, a0);
  const [x1, y1] = polar(R_OUT, a1);
  const [x2, y2] = polar(R_IN, a1);
  const [x3, y3] = polar(R_IN, a0);
  const large = a0 - a1 > 180 ? 1 : 0;
  return `M${r1(x0)} ${r1(y0)}A${R_OUT} ${R_OUT} 0 ${large} 1 ${r1(x1)} ${r1(y1)}L${r1(x2)} ${r1(y2)}A${R_IN} ${R_IN} 0 ${large} 0 ${r1(x3)} ${r1(y3)}Z`;
}

/** A dry-brush ensō: a ring whose width swells at the entry and tapers out. */
function ensoPath(R: number): string {
  const N = 96;
  const start = -104;
  const sweep = 318;
  const outer: [number, number][] = [];
  const inner: [number, number][] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = (start + sweep * t) * DEG;
    let w = 24 * (1 - 0.6 * t) * Math.min(1, 0.4 + t / 0.05) * Math.min(1, (1 - t) / 0.14);
    w *= 1 + 0.09 * Math.sin(t * 23) + 0.05 * Math.sin(t * 61 + 1.3);
    const r = R + 4 * Math.sin(t * 3.2 + 0.7) + (t > 0.84 ? (t - 0.84) * 44 : 0);
    outer.push([Math.cos(a) * (r + w / 2), Math.sin(a) * (r + w / 2)]);
    inner.push([Math.cos(a) * (r - w / 2), Math.sin(a) * (r - w / 2)]);
  }
  return `M${[...outer, ...inner.reverse()].map(([x, y]) => `${r1(x)} ${r1(y)}`).join("L")}Z`;
}
const ENSO = ensoPath(212);

function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduce(mq.matches);
    sync();
    mq.addEventListener("change", sync);
    return () => mq.removeEventListener("change", sync);
  }, []);
  return reduce;
}

const Dial = forwardRef<DialHandle, DialProps>(function Dial({ items, selected, onSelect, hub, hubLabel, pointerAngle, ariaLabel, labelFont, labelSize, onFlick }, ref) {
  const n = items.length;
  const step = 360 / n;
  const centre = (i: number) => 90 - i * step;
  const spinFor = useCallback((i: number, pointer: number) => 90 - i * (360 / n) - pointer, [n]);
  const reduce = usePrefersReducedMotion();

  // The server renders the mobile orientation (pointer on top); a wider screen
  // swings the wheel round once on load. The JSX transform stays constant so
  // React never fights the loop for the attribute.
  const [initialSpin] = useState(() => spinFor(Math.max(0, selected), 90));

  const svgRef = useRef<SVGSVGElement>(null);
  const wheelRef = useRef<SVGGElement>(null);
  const liftRefs = useRef<(SVGGElement | null)[]>([]);
  const uprightRefs = useRef<(SVGGElement | null)[]>([]);
  const sectorRefs = useRef<(SVGGElement | null)[]>([]);
  const motion = useRef({
    spin: initialSpin,
    tween: null as null | { from: number; to: number; t0: number; dur: number; ease?: (x: number) => number; done?: () => void },
    lifts: items.map(() => ({ v: 0, vel: 0 })),
    hover: -1,
    selected,
    running: false,
    last: 0,
  });
  const drag = useRef<null | {
    id: number;
    angle: number;
    x: number;
    y: number;
    moved: boolean;
    target: EventTarget | null;
    /** how far the ring has turned during this drag, and recent samples of it */
    acc: number;
    samples: { a: number; t: number }[];
  }>(null);

  const writeSpin = (s: number) => {
    motion.current.spin = s;
    wheelRef.current?.setAttribute("transform", `rotate(${s.toFixed(2)})`);
    for (const u of uprightRefs.current) u?.setAttribute("transform", `rotate(${(-s).toFixed(2)})`);
  };

  const frame = useCallback(
    (now: number) => {
      const m = motion.current;
      const dt = Math.min(0.05, m.last ? (now - m.last) / 1000 : 0.016);
      m.last = now;
      let busy = false;
      if (m.tween) {
        const k = Math.min(1, Math.max(0, (now - m.tween.t0) / m.tween.dur));
        writeSpin(m.tween.from + (m.tween.to - m.tween.from) * (m.tween.ease ?? easeInOut)(k));
        if (k >= 1) {
          const done = m.tween.done;
          m.tween = null;
          done?.();
        } else busy = true;
      }
      m.lifts.forEach((L, i) => {
        const target = i === m.selected ? LIFT_SELECTED : i === m.hover ? LIFT_HOVER : 0;
        if (reduce) {
          L.v = target;
          L.vel = 0;
        } else {
          // lightly underdamped: the lifted sector settles with a small bounce
          L.vel += ((target - L.v) * 260 - L.vel * 22) * dt;
          L.v += L.vel * dt;
          if (Math.abs(target - L.v) > 0.05 || Math.abs(L.vel) > 0.05) busy = true;
          else {
            L.v = target;
            L.vel = 0;
          }
        }
        const [dx, dy] = polar(L.v, centre(i));
        liftRefs.current[i]?.setAttribute("transform", `translate(${dx.toFixed(2)} ${dy.toFixed(2)})`);
      });
      if (busy) requestAnimationFrame(frame);
      else {
        m.running = false;
        m.last = 0;
      }
    },
    // centre depends on n only
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [reduce, n]
  );

  const kick = useCallback(() => {
    if (motion.current.running) return;
    motion.current.running = true;
    requestAnimationFrame(frame);
  }, [frame]);

  const spinTo = useCallback(
    (target: number) => {
      const m = motion.current;
      // a prize spin owns the wheel until it stops; its caller selects after
      if (m.tween?.done) return;
      const to = m.spin + wrap180(target - m.spin);
      if (reduce) {
        m.tween = null;
        writeSpin(to);
      } else m.tween = { from: m.spin, to, t0: performance.now(), dur: 1000 };
      kick();
    },
    [reduce, kick]
  );

  useImperativeHandle(
    ref,
    () => ({
      spin: (index, turns, ms) =>
        new Promise<void>((resolve) => {
          const m = motion.current;
          const dir = turns < 0 ? -1 : 1;
          let to = m.spin + wrap180(spinFor(index, pointerAngle) - m.spin);
          while ((to - m.spin) * dir < Math.abs(turns) * 360) to += 360 * dir;
          m.tween?.done?.();
          if (reduce) {
            m.tween = null;
            writeSpin(to);
            resolve();
          } else m.tween = { from: m.spin, to, t0: performance.now(), dur: ms, ease: easeOut, done: resolve };
          kick();
        }),
    }),
    // writeSpin only touches refs
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [spinFor, pointerAngle, reduce, kick]
  );

  // Follow the selection (and the pointer moving between top and right).
  useEffect(() => {
    motion.current.selected = selected;
    if (selected >= 0) spinTo(spinFor(selected, pointerAngle));
    else kick();
  }, [selected, pointerAngle, spinFor, spinTo, kick]);

  // Keyboard users follow their selection with focus.
  useEffect(() => {
    if (selected >= 0 && svgRef.current?.contains(document.activeElement)) sectorRefs.current[selected]?.focus({ preventScroll: true });
  }, [selected]);

  const screenAngle = (e: PointerEvent) => {
    const r = svgRef.current!.getBoundingClientRect();
    // clockwise-positive, matching SVG rotate()
    return Math.atan2(e.clientY - (r.top + r.height / 2), e.clientX - (r.left + r.width / 2)) / DEG;
  };

  const nearestToPointer = () => {
    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < n; i++) {
      const d = Math.abs(wrap180(centre(i) - motion.current.spin - pointerAngle));
      if (d < bestD) [best, bestD] = [i, d];
    }
    return best;
  };

  const onPointerDown = (e: PointerEvent<SVGSVGElement>) => {
    // a prize spin runs to the end; a grab would leave its caller waiting
    if (e.button !== 0 || motion.current.tween?.done) return;
    drag.current = { id: e.pointerId, angle: screenAngle(e), x: e.clientX, y: e.clientY, moved: false, target: e.target, acc: 0, samples: [] };
  };

  const onPointerMove = (e: PointerEvent<SVGSVGElement>) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    if (!d.moved) {
      if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 6) return;
      d.moved = true;
      d.angle = screenAngle(e);
      motion.current.tween = null;
      svgRef.current?.setPointerCapture(e.pointerId);
      return;
    }
    const a = screenAngle(e);
    const delta = wrap180(a - d.angle);
    writeSpin(motion.current.spin + delta);
    d.angle = a;
    d.acc += delta;
    const t = performance.now();
    d.samples.push({ a: d.acc, t });
    while (d.samples.length > 2 && t - d.samples[0].t > 100) d.samples.shift();
  };

  /** Degrees per second over the last moments of a drag; 0 if the hand had stopped. */
  const releaseSpeed = (d: NonNullable<typeof drag.current>) => {
    const s = d.samples;
    if (s.length < 2 || performance.now() - s[s.length - 1].t > 80) return 0;
    const dt = s[s.length - 1].t - s[0].t;
    return dt > 0 ? ((s[s.length - 1].a - s[0].a) / dt) * 1000 : 0;
  };

  const endDrag = (e: PointerEvent<SVGSVGElement>, cancelled: boolean) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    drag.current = null;
    if (d.moved) {
      const speed = cancelled ? 0 : releaseSpeed(d);
      if (onFlick && Math.abs(speed) >= FLICK) {
        onFlick(speed > 0 ? 1 : -1);
        return;
      }
      const i = nearestToPointer();
      if (i === selected) spinTo(spinFor(i, pointerAngle));
      else onSelect(i);
      return;
    }
    if (cancelled) return;
    const hit = (d.target as Element | null)?.closest?.("[data-dial]");
    const which = hit?.getAttribute("data-dial");
    if (which === "hub") {
      if (hubLabel) onSelect(-1);
    } else if (which != null) onSelect(Number(which));
  };

  const onKeyDown = (e: KeyboardEvent<SVGSVGElement>) => {
    const from = selected < 0 ? 0 : selected;
    let next: number | null = null;
    if (e.key === "ArrowRight" || e.key === "ArrowDown") next = (from + 1) % n;
    else if (e.key === "ArrowLeft" || e.key === "ArrowUp") next = (from - 1 + n) % n;
    else if (e.key === "Home") next = 0;
    else if (e.key === "End") next = n - 1;
    else if (e.key === "Enter" || e.key === " ") {
      const which = (e.target as Element).getAttribute?.("data-dial");
      if (which === "hub" && hubLabel) next = -1;
      else if (which != null && which !== "hub") next = Number(which);
    }
    if (next === null) return;
    e.preventDefault();
    onSelect(next);
  };

  const glyphSize = labelSize ?? Math.min(100, ((2 * Math.PI * R_LAB) / n) * 0.42);

  return (
    <svg
      ref={svgRef}
      viewBox={`${-VIEW / 2} ${-VIEW / 2} ${VIEW} ${VIEW}`}
      role="group"
      aria-label={ariaLabel}
      className="block w-full h-full overflow-visible select-none cursor-grab active:cursor-grabbing [touch-action:pan-y] [-webkit-tap-highlight-color:transparent]"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onKeyDown={onKeyDown}
    >
      <style>{DIAL_CSS}</style>
      <circle r={R_OUT + 34} className="fill-none stroke-gray-300 dark:stroke-[#4c566a]" strokeWidth={1.2} />
      <circle r={R_OUT + 44} className="fill-none stroke-gray-200 dark:stroke-[#434c5e]" strokeWidth={0.8} />

      <g ref={wheelRef} transform={`rotate(${initialSpin})`}>
        {items.map((it, i) => {
          const c = centre(i);
          const [lx, ly] = polar(R_LAB, c);
          const isSel = i === selected;
          const subLines = it.sub ? it.sub.split("\n") : [];
          const twoLines = subLines.length > 1;
          const subY = (k: number) => (twoLines ? 30 + k * ((it.subSize ?? 27) + 6) : 53);
          const markY = subLines.length ? subY(subLines.length - 1) + (it.subSize ?? 27) / 2 + 11 : glyphSize / 2 + 11;
          return (
            <g key={it.key} ref={(el) => void (liftRefs.current[i] = el)}>
              <g className="dial-unfold" style={{ animationDelay: `${i * 40}ms` }}>
              {it.progress !== undefined && (
                <g className="pointer-events-none" fill="none" strokeLinecap="round">
                  <path d={arcPath(R_OUT + 17, c + step / 2 - 2, c - step / 2 + 2)} strokeWidth={4} className="stroke-gray-200 dark:stroke-[#434c5e]" />
                  {it.progress > 0.01 && (
                    <path
                      d={arcPath(R_OUT + 17, c + step / 2 - 2, c + step / 2 - 2 - (step - 4) * Math.min(1, it.progress))}
                      strokeWidth={5}
                      className={it.progress >= 0.8 ? "stroke-green-500 dark:stroke-[#a3be8c]" : "stroke-indigo-500 dark:stroke-[#88c0d0]"}
                    />
                  )}
                </g>
              )}
              <g
                ref={(el) => void (sectorRefs.current[i] = el)}
                data-dial={i}
                role="button"
                tabIndex={isSel || (selected < 0 && i === 0) ? 0 : -1}
                aria-label={it.ariaLabel}
                aria-pressed={isSel}
                className="outline-none cursor-pointer [&:focus-visible>path:last-of-type]:stroke-indigo-500 dark:[&:focus-visible>path:last-of-type]:stroke-[#88c0d0] [&:focus-visible>path:last-of-type]:opacity-100"
                onPointerEnter={(e) => {
                  if (e.pointerType !== "mouse") return;
                  motion.current.hover = i;
                  kick();
                }}
                onPointerLeave={() => {
                  if (motion.current.hover !== i) return;
                  motion.current.hover = -1;
                  kick();
                }}
              >
                <path
                  d={sectorPath(c + step / 2, c - step / 2)}
                  strokeWidth={6}
                  style={it.fill ? { fill: it.fill } : undefined}
                  className={`stroke-gray-50 dark:stroke-[#2e3440] transition-colors duration-300 ${isSel ? it.selectedClass : it.sectorClass}`}
                />
                <path
                  d={sectorPath(c + step / 2 - 0.6, c - step / 2 + 0.6)}
                  fill="none"
                  strokeWidth={3}
                  className={`stroke-gray-800 dark:stroke-[#eceff4] transition-opacity duration-300 ${isSel ? "opacity-70" : "opacity-0"}`}
                />
              </g>
              <g transform={`translate(${r1(lx)} ${r1(ly)})`} className="pointer-events-none">
                <g ref={(el) => void (uprightRefs.current[i] = el)} transform={`rotate(${-initialSpin})`}>
                  <text
                    y={twoLines ? -34 : it.sub ? -17 : 0}
                    textAnchor="middle"
                    dominantBaseline="central"
                    fontSize={glyphSize}
                    style={labelFont ? { fontFamily: labelFont } : undefined}
                    className={it.labelClass ?? "fill-gray-900 dark:fill-[#eceff4]"}
                    lang="ja"
                  >
                    {it.label}
                  </text>
                  {subLines.map((line, k) => (
                    <text
                      key={k}
                      y={subY(k)}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fontSize={it.subSize ?? 27}
                      letterSpacing={2}
                      className={it.subClass}
                      lang="ja"
                    >
                      {line}
                    </text>
                  ))}
                  {it.mark && <circle cy={r1(markY)} r={6} fill="currentColor" className={it.mark} aria-hidden="true" />}
                </g>
              </g>
              </g>
            </g>
          );
        })}
      </g>

      <g
        data-dial="hub"
        role={hubLabel ? "button" : undefined}
        tabIndex={hubLabel ? (selected < 0 ? 0 : -1) : undefined}
        aria-label={hubLabel}
        aria-pressed={hubLabel ? selected < 0 : undefined}
        className={`outline-none ${hubLabel ? "cursor-pointer" : ""} [&:focus-visible>circle]:stroke-indigo-500 dark:[&:focus-visible>circle]:stroke-[#88c0d0]`}
      >
        <circle r={R_IN - 14} strokeWidth={3} className={`stroke-transparent transition-colors ${selected < 0 ? "fill-white dark:fill-[#3b4252]" : "fill-gray-50 dark:fill-[#2e3440]"}`} />
        <path d={ENSO} className="fill-gray-300/80 dark:fill-[#4c566a]" />
        {hub}
      </g>

      <g transform={`rotate(${-pointerAngle}) translate(${R_OUT + 58} 0)`} className="pointer-events-none">
        <path d="M-10 0L8 -11L8 11Z" className="fill-indigo-600 dark:fill-[#88c0d0]" />
      </g>
    </svg>
  );
});

export default Dial;
