"use client";

// Tap-the-stroke answer surface: a KanjiVG kanji whose strokes are the
// choices. A stroke is ~4 units wide in a 109-unit box - far too thin to hit
// with a finger - so a tap picks the NEAREST stroke (distance to points
// sampled along each path) within reach, and on pointer devices the stroke
// that would be picked lights up first. Strokes are also focusable, in
// stroke order, for keyboard use. After the answer: the strokes that tell
// the kanji apart turn green, a wrong pick red, the rest recede.

import { useEffect, useRef, useState } from "react";

interface Props {
  paths: string[];
  correct: number[];
  /** The picked stroke once answered, else null. */
  picked: number | null;
  onPick: (stroke: number) => void;
  label: string;
}

/** Max distance (viewBox units) from a stroke that still counts as tapping it. */
const REACH = 12;

export default function StrokePick({ paths, correct, picked, onPick, label }: Props) {
  const svgRef = useRef<SVGSVGElement>(null);
  const pathRefs = useRef<(SVGPathElement | null)[]>([]);
  const samples = useRef<{ x: number; y: number }[][]>([]);
  const [hover, setHover] = useState<number | null>(null);
  const answered = picked !== null;

  useEffect(() => {
    samples.current = pathRefs.current.map((el) => {
      if (!el) return [];
      const len = el.getTotalLength();
      const n = Math.max(6, Math.ceil(len / 1.5));
      return Array.from({ length: n + 1 }, (_, k) => {
        const p = el.getPointAtLength((len * k) / n);
        return { x: p.x, y: p.y };
      });
    });
    setHover(null);
  }, [paths]);

  const nearest = (clientX: number, clientY: number): number | null => {
    const svg = svgRef.current;
    const ctm = svg?.getScreenCTM();
    if (!svg || !ctm) return null;
    const p = new DOMPoint(clientX, clientY).matrixTransform(ctm.inverse());
    let best: number | null = null;
    let bestD = REACH * REACH;
    samples.current.forEach((pts, i) => {
      for (const q of pts) {
        const d = (q.x - p.x) ** 2 + (q.y - p.y) ** 2;
        if (d < bestD) {
          bestD = d;
          best = i;
        }
      }
    });
    return best;
  };

  const hot = new Set(correct);
  const colour = (i: number) => {
    if (answered) {
      if (hot.has(i)) return "stroke-emerald-500 dark:stroke-[#a3be8c]";
      if (i === picked) return "stroke-red-500 dark:stroke-[#bf616a]";
      return "stroke-gray-300 dark:stroke-[#4c566a]";
    }
    return i === hover ? "stroke-indigo-600 dark:stroke-[#88c0d0]" : "stroke-gray-900 dark:stroke-[#eceff4]";
  };

  return (
    <svg
      ref={svgRef}
      viewBox="0 0 109 109"
      className={`mx-auto w-56 h-56 sm:w-64 sm:h-64 touch-manipulation select-none ${answered ? "" : "cursor-pointer"}`}
      fill="none"
      strokeLinecap="round"
      strokeLinejoin="round"
      role="group"
      aria-label={label}
      onPointerMove={(e) => !answered && e.pointerType === "mouse" && setHover(nearest(e.clientX, e.clientY))}
      onPointerLeave={() => setHover(null)}
      onPointerUp={(e) => {
        if (answered) return;
        const i = nearest(e.clientX, e.clientY);
        if (i !== null) onPick(i);
      }}
    >
      {paths.map((d, i) => (
        <path
          key={i}
          ref={(el) => {
            pathRefs.current[i] = el;
          }}
          d={d}
          strokeWidth={(answered && (hot.has(i) || i === picked)) || i === hover ? 5.5 : 4}
          className={`transition-colors duration-150 outline-none focus-visible:stroke-indigo-600 dark:focus-visible:stroke-[#88c0d0] ${colour(i)}`}
          tabIndex={answered ? -1 : 0}
          role="button"
          aria-label={`Stroke ${i + 1} of ${paths.length}`}
          onKeyDown={(e) => {
            if (!answered && (e.key === "Enter" || e.key === " ")) {
              e.preventDefault();
              onPick(i);
            }
          }}
        />
      ))}
    </svg>
  );
}
