"use client";

// The paper the wheels sit on: a faint kōzo-fibre washi texture drawn once on
// a canvas, and the hanko seal. The texture is the "concrete" of the page -
// present but never loud. The page frame itself is features/wheels/WheelsShell.

import { useEffect, useState } from "react";
import { MINCHO } from "@/features/sound-families/ComponentGlyph";

/** Deterministic pseudo-random numbers, so the paper looks the same every visit. */
function seeded(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function paper(): string | null {
  try {
    const S = 320;
    const c = document.createElement("canvas");
    c.width = c.height = S;
    const g = c.getContext("2d");
    if (!g) return null;
    const rnd = seeded(7);
    // long wandering fibres, drawn three times so the tile repeats seamlessly
    for (let i = 0; i < 150; i++) {
      const x = rnd() * S;
      const y = rnd() * S;
      let a = rnd() * Math.PI * 2;
      const len = 40 + rnd() * 120;
      const alpha = 0.04 + rnd() * 0.07;
      const width = 0.35 + rnd() * 0.55;
      for (const ox of [-S, 0, S]) {
        for (const oy of [-S, 0, S]) {
          let px = x + ox;
          let py = y + oy;
          g.beginPath();
          g.moveTo(px, py);
          let aa = a;
          for (let k = 0; k < 7; k++) {
            aa += (rnd() - 0.5) * 0.45;
            px += (Math.cos(aa) * len) / 7;
            py += (Math.sin(aa) * len) / 7;
            g.lineTo(px, py);
          }
          g.strokeStyle = `rgba(140,126,98,${alpha.toFixed(3)})`;
          g.lineWidth = width;
          g.stroke();
        }
      }
      a += 1;
    }
    // flecks of bark
    for (let i = 0; i < 220; i++) {
      g.fillStyle = `rgba(130,114,88,${(0.03 + rnd() * 0.07).toFixed(3)})`;
      g.fillRect(rnd() * S, rnd() * S, 0.8 + rnd() * 1.4, 0.6 + rnd());
    }
    return c.toDataURL();
  } catch {
    return null; // plain background
  }
}

/** Drawn once per visit: moving between wheel pages must not fade the paper in again. */
let drawn: string | null = null;

export function Washi() {
  const [url, setUrl] = useState<string | null>(drawn);
  useEffect(() => setUrl((drawn ??= paper())), []);
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10 opacity-70 mix-blend-multiply dark:opacity-[0.14] dark:mix-blend-screen transition-opacity duration-700"
      style={url ? { backgroundImage: `url(${url})`, backgroundSize: "320px 320px" } : { opacity: 0 }}
    />
  );
}

export function Seal({ text, className = "" }: { text: string; className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`inline-grid place-items-center rounded-[3px] bg-red-700 dark:bg-[#bf616a] text-[#fbefe4] leading-none -rotate-3 shadow-[inset_0_0_0_2px_rgba(251,239,228,.55)] ${className}`}
      style={{ fontFamily: MINCHO }}
      lang="ja"
    >
      <span className="[writing-mode:vertical-rl] tracking-[0.05em]">{text}</span>
    </span>
  );
}
