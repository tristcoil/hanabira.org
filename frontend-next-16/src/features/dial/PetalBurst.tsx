"use client";

// A small burst of petals from a point on the screen - the reward for a right
// answer. Runs only while petals are alive, never ambiently, and not at all
// for people who ask for reduced motion.

import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef } from "react";

export interface PetalBurstHandle {
  burst: (x: number, y: number, color: string, count?: number) => void;
}

interface Petal {
  x: number;
  y: number;
  vx: number;
  vy: number;
  rot: number;
  vr: number;
  flip: number;
  size: number;
  life: number;
  color: string;
}

function drawPetal(g: CanvasRenderingContext2D, p: Petal) {
  const k = Math.cos(p.flip);
  g.save();
  g.translate(p.x, p.y);
  g.rotate(p.rot);
  g.scale(p.size, p.size * (0.35 + 0.65 * Math.abs(k)));
  g.beginPath();
  g.moveTo(0, 1);
  g.bezierCurveTo(0.9, 0.4, 0.7, -0.8, 0.14, -1);
  g.lineTo(0, -0.75);
  g.lineTo(-0.14, -1);
  g.bezierCurveTo(-0.7, -0.8, -0.9, 0.4, 0, 1);
  g.fillStyle = p.color;
  g.globalAlpha = Math.max(0, Math.min(1, p.life * 1.6));
  g.fill();
  g.restore();
}

const PetalBurst = forwardRef<PetalBurstHandle>(function PetalBurst(_, ref) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const petals = useRef<Petal[]>([]);
  const running = useRef(false);
  const last = useRef(0);

  const frame = useCallback((now: number) => {
    const c = canvas.current;
    const g = c?.getContext("2d");
    if (!c || !g) return;
    const dt = Math.min(0.05, last.current ? (now - last.current) / 1000 : 0.016);
    last.current = now;
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    petals.current = petals.current.filter((p) => {
      p.vy += 260 * dt;
      p.vx *= 0.985;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.rot += p.vr * dt;
      p.flip += 5 * dt;
      p.life -= dt * 0.8;
      if (p.life > 0) drawPetal(g, p);
      return p.life > 0;
    });
    if (petals.current.length) requestAnimationFrame(frame);
    else {
      running.current = false;
      last.current = 0;
      g.clearRect(0, 0, c.width, c.height);
    }
  }, []);

  useEffect(() => {
    const size = () => {
      const c = canvas.current;
      if (!c) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1);
      c.width = Math.round(window.innerWidth * dpr);
      c.height = Math.round(window.innerHeight * dpr);
    };
    size();
    window.addEventListener("resize", size);
    return () => window.removeEventListener("resize", size);
  }, []);

  useImperativeHandle(ref, () => ({
    burst(x, y, color, count = 18) {
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      for (let i = 0; i < count; i++) {
        const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
        const v = 140 + Math.random() * 220;
        petals.current.push({
          x,
          y,
          vx: Math.cos(a) * v,
          vy: Math.sin(a) * v,
          rot: Math.random() * 6.28,
          vr: (Math.random() - 0.5) * 8,
          flip: Math.random() * 6.28,
          size: 4 + Math.random() * 4,
          life: 0.8 + Math.random() * 0.5,
          color,
        });
      }
      if (!running.current) {
        running.current = true;
        requestAnimationFrame(frame);
      }
    },
  }));

  return <canvas ref={canvas} aria-hidden="true" className="pointer-events-none fixed inset-0 z-50 w-screen h-screen" />;
});

export default PetalBurst;
