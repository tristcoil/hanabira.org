'use client';

import { useEffect, useRef, useState } from 'react';

// Remembered across sessions and across every StrokeOrder on the site.
const AUTOPLAY_STORAGE_KEY = 'strokeOrderAutoplay';

function readAutoplay(): boolean {
  try {
    return localStorage.getItem(AUTOPLAY_STORAGE_KEY) !== '0';
  } catch {
    return true;
  }
}

interface StrokeOrderProps {
  character: string;
  size?: number;
}

// Animated KanjiVG stroke-order diagram (SVG from our own d-api service).
export default function StrokeOrder({ character, size = 160 }: StrokeOrderProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const timeoutsRef = useRef<number[]>([]);
  const [svgText, setSvgText] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [showNumbers, setShowNumbers] = useState(false);
  // State drives the button label (set after mount to stay hydration-safe);
  // the injection effect reads storage directly so the first paint is right.
  const [autoplay, setAutoplay] = useState(true);

  useEffect(() => {
    setAutoplay(readAutoplay());
  }, []);

  const toggleAutoplay = () => {
    const next = !autoplay;
    setAutoplay(next);
    try {
      localStorage.setItem(AUTOPLAY_STORAGE_KEY, next ? '1' : '0');
    } catch {}
    if (next) animate();
  };

  useEffect(() => {
    let cancelled = false;
    setSvgText(null);
    setFailed(false);
    fetch(`/d-api/v1/kvg/${encodeURIComponent(character)}`)
      .then((r) => (r.ok ? r.text() : Promise.reject(new Error(String(r.status)))))
      .then((text) => {
        if (cancelled) return;
        // KanjiVG files open with an XML prolog and a DOCTYPE carrying an
        // internal DTD subset. The HTML parser behind innerHTML ends the
        // DOCTYPE at the first ">", leaking the rest (visible as "]>").
        // Keep only the <svg> element. Theme-aware strokes; numbers muted.
        const svgStart = text.indexOf('<svg');
        const cleaned = (svgStart >= 0 ? text.slice(svgStart) : text)
          .replace(/stroke:#000000/g, 'stroke:currentColor')
          .replace(/fill:#808080/g, 'fill:#81a1c1');
        setSvgText(cleaned);
      })
      .catch(() => !cancelled && setFailed(true));
    return () => {
      cancelled = true;
    };
  }, [character]);

  const clearTimers = () => {
    timeoutsRef.current.forEach((t) => window.clearTimeout(t));
    timeoutsRef.current = [];
  };

  const animate = () => {
    const container = containerRef.current;
    if (!container) return;
    clearTimers();
    const paths = Array.from(container.querySelectorAll<SVGPathElement>('svg path'));
    let delay = 150;
    paths.forEach((path) => {
      const len = path.getTotalLength();
      path.style.transition = 'none';
      path.style.strokeDasharray = `${len} ${len}`;
      path.style.strokeDashoffset = `${len}`;
      const duration = Math.max(250, Math.min(900, len * 12));
      const t = window.setTimeout(() => {
        path.style.transition = `stroke-dashoffset ${duration}ms ease-in-out`;
        path.style.strokeDashoffset = '0';
      }, delay);
      timeoutsRef.current.push(t);
      delay += duration + 120;
    });
  };

  // Inject + animate whenever the SVG arrives
  useEffect(() => {
    const container = containerRef.current;
    if (!container || !svgText) return;
    container.innerHTML = svgText;
    const svg = container.querySelector('svg');
    if (svg) {
      svg.setAttribute('width', String(size));
      svg.setAttribute('height', String(size));
    }
    const numbers = container.querySelector<SVGGElement>('g[id*="StrokeNumbers"]');
    if (numbers) numbers.style.display = showNumbers ? '' : 'none';
    if (readAutoplay()) animate();
    return clearTimers;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [svgText, size]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;
    const numbers = container.querySelector<SVGGElement>('g[id*="StrokeNumbers"]');
    if (numbers) numbers.style.display = showNumbers ? '' : 'none';
  }, [showNumbers]);

  if (failed) {
    return (
      <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
        No stroke-order diagram available.
      </p>
    );
  }

  return (
    <div className="flex flex-col items-center gap-2">
      <div
        ref={containerRef}
        className="text-gray-900 dark:text-[#eceff4] bg-gray-50 dark:bg-[#2e3440] rounded-lg p-2"
        style={{ width: size + 16, height: size + 16 }}
        aria-label={`Stroke order for ${character}`}
      />
      <div className="flex gap-2">
        <button
          onClick={animate}
          className="px-3 py-1 text-xs rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
        >
          ▶ Replay
        </button>
        <button
          onClick={() => setShowNumbers((v) => !v)}
          className="px-3 py-1 text-xs rounded-md border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-700 dark:text-[#eceff4] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
        >
          {showNumbers ? 'Hide numbers' : 'Show numbers'}
        </button>
        <button
          onClick={toggleAutoplay}
          aria-pressed={autoplay}
          title={autoplay ? 'Stop animating stroke order automatically' : 'Animate stroke order automatically'}
          className={`px-3 py-1 text-xs rounded-md border transition-colors ${
            autoplay
              ? 'border-blue-400 dark:border-[#5e81ac] bg-blue-50 dark:bg-[#5e81ac]/30 text-blue-700 dark:text-[#88c0d0]'
              : 'border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-500 dark:text-[#81a1c1] hover:bg-gray-50 dark:hover:bg-[#4c566a]'
          }`}
        >
          Autoplay {autoplay ? 'on' : 'off'}
        </button>
      </div>
    </div>
  );
}
