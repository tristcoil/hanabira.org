// Paper geometry: every shape is a polygon whose edges are walked in short
// steps and nudged sideways, so the outline reads as cut by hand with
// scissors. All randomness comes from one seeded generator, so a "cut" can be
// repeated exactly and "Recut" is just a new seed.

export type Pt = [number, number];
export type Rand = () => number;

export const q = (n: number) => Math.round(n * 10) / 10;
export const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export function mulberry32(seed: number): Rand {
  let a = seed | 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function signedArea(p: Pt[]) {
  let s = 0;
  for (let i = 0; i < p.length; i++) {
    const a = p[i];
    const b = p[(i + 1) % p.length];
    s += a[0] * b[1] - b[0] * a[1];
  }
  return s;
}

// One winding direction for every solid piece; holes run the other way, so
// with the default nonzero fill rule pieces union and holes cut through.
const solid = (p: Pt[]) => (signedArea(p) < 0 ? p.slice().reverse() : p);

export function createPaper(R: Rand) {
  const rr = (a: number, b: number) => a + (b - a) * R();

  function scissor(p: Pt[], jitter: number, step: number) {
    let d = "";
    for (let i = 0; i < p.length; i++) {
      const a = p[i];
      const b = p[(i + 1) % p.length];
      const dx = b[0] - a[0];
      const dy = b[1] - a[1];
      const len = Math.hypot(dx, dy) || 1;
      const k = Math.max(1, Math.round(len / step));
      const nx = -dy / len;
      const ny = dx / len;
      for (let t = 0; t < k; t++) {
        let x = a[0] + (dx * t) / k;
        let y = a[1] + (dy * t) / k;
        if (t > 0) {
          const o = (R() - 0.5) * 2 * jitter;
          x += nx * o;
          y += ny * o;
        }
        d += (d ? "L" : "M") + q(x) + " " + q(y);
      }
    }
    return d + "Z";
  }

  const cut = (p: Pt[], jitter = 0.7, step = 7) => scissor(solid(p), jitter, step);
  const hole = (p: Pt[], jitter = 0.7, step = 7) => scissor(solid(p).slice().reverse(), jitter, step);

  function poly(p: Pt[]) {
    const s = solid(p);
    let d = "M" + q(s[0][0]) + " " + q(s[0][1]);
    for (let i = 1; i < s.length; i++) d += "L" + q(s[i][0]) + " " + q(s[i][1]);
    return d + "Z";
  }

  function ellipse(cx: number, cy: number, rx: number, ry: number, n?: number, rot = 0): Pt[] {
    const m = n ?? Math.max(8, Math.round(Math.max(rx, ry) * 1.4));
    const c = Math.cos(rot);
    const s = Math.sin(rot);
    const p: Pt[] = [];
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      const x = Math.cos(a) * rx;
      const y = Math.sin(a) * ry;
      p.push([cx + x * c - y * s, cy + x * s + y * c]);
    }
    return p;
  }
  const circ = (cx: number, cy: number, r: number, n?: number) => ellipse(cx, cy, r, r, n);

  const rect = (x0: number, y0: number, x1: number, y1: number): Pt[] => [
    [x0, y0],
    [x1, y0],
    [x1, y1],
    [x0, y1],
  ];

  // Rounded bar - the building block of gold kasumi clouds.
  function capsule(x0: number, x1: number, cy: number, h: number): Pt[] {
    const r = h / 2;
    const p: Pt[] = [];
    for (let i = 0; i <= 8; i++) {
      const a = -Math.PI / 2 + (i / 8) * Math.PI;
      p.push([x1 - r + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI / 2 + (i / 8) * Math.PI;
      p.push([x0 + r + Math.cos(a) * r, cy + Math.sin(a) * r]);
    }
    return p;
  }

  // A sum of sines with random phases: rolling hills.
  function wave(base: number, amps: number[], lens: number[]) {
    const ph = amps.map(() => R() * Math.PI * 2);
    return (x: number) => {
      let y = base;
      for (let i = 0; i < amps.length; i++) y += amps[i] * Math.sin((x / lens[i]) * Math.PI * 2 + ph[i]);
      return y;
    };
  }

  // A sheet whose top edge follows fn, filled down to `bottom`.
  function ridge(fn: (x: number) => number, x0: number, x1: number, bottom: number, step = 9, jitter = 0.9) {
    const p: Pt[] = [];
    for (let x = x0; x <= x1 + step; x += step) p.push([x, fn(x) + (R() - 0.5) * 2 * jitter]);
    p.push([x1 + step, bottom], [x0, bottom]);
    return poly(p);
  }

  // A tapered, curving grass blade.
  function blade(bx: number, by: number, h: number, lean: number, wb: number) {
    const L: Pt[] = [];
    const Rt: Pt[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const x = bx + lean * t * t;
      const y = by - h * t;
      const hw = wb * 0.5 * (1 - t) * (1 - t * 0.15);
      L.push([x - hw, y]);
      if (i < 6) Rt.push([x + hw, y]);
    }
    return poly(L.concat(Rt.reverse()));
  }

  // A band of width w(t) along any curve f(t), t in 0..1 (trunks, culms, leaves).
  function strip(f: (t: number) => Pt, w: (t: number) => number, n = 12, jitter = 0.4, step = 6) {
    const L: Pt[] = [];
    const Rt: Pt[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [x, y] = f(t);
      const [xa, ya] = f(Math.max(0, t - 0.002));
      const [xb, yb] = f(Math.min(1, t + 0.002));
      const tl = Math.hypot(xb - xa, yb - ya) || 1;
      const nx = -(yb - ya) / tl;
      const ny = (xb - xa) / tl;
      const hw = w(t) / 2;
      L.push([x + nx * hw, y + ny * hw]);
      Rt.push([x - nx * hw, y - ny * hw]);
    }
    return cut(L.concat(Rt.reverse()), jitter, step);
  }

  // A tapering strip along a quadratic curve a -> b bent toward c (branches).
  function limb(a: Pt, c: Pt, b: Pt, w0: number, w1: number, n = 10, jitter = 0.4) {
    const f = (t: number): Pt => [
      (1 - t) * (1 - t) * a[0] + 2 * (1 - t) * t * c[0] + t * t * b[0],
      (1 - t) * (1 - t) * a[1] + 2 * (1 - t) * t * c[1] + t * t * b[1],
    ];
    return strip(f, (t) => w0 + (w1 - w0) * t, n, jitter);
  }

  return { R, rr, cut, hole, poly, ellipse, circ, rect, capsule, wave, ridge, blade, strip, limb };
}

export type Paper = ReturnType<typeof createPaper>;
