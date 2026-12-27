// The Japanese motifs, each cut from paper. Scene pieces take a Paper (the
// seeded scissors) and return SVG path data grouped by paper stock, so the
// engine can colour each stock and swap it for night.

import type { Paper, Pt } from "./paper";

/* ---------- Mount Fuji ---------- */

// Steep near the summit, a long flaring skirt (drop ~ d^0.62) and a shallow
// notched crater on top. Keeps sinking gently past its base so the far hills
// always hide the bottom edge.
export function fujiFn(fx: number, peakY: number, h: number, halfW: number) {
  const top = 0.07;
  return (x: number) => {
    const d = Math.abs(x - fx) / halfW;
    if (d < top) return peakY + h * 0.012 * (1 - Math.cos((d / top) * Math.PI * 2));
    if (d <= 1) return peakY + h * Math.pow((d - top) / (1 - top), 0.62);
    return peakY + h + (d - 1) * h * 0.25;
  };
}

// The snow cap: follows the summit, then a zigzag hem of streaks running
// down the gullies - deeper in the middle, shallow at the shoulders.
export function fujiSnow(P: Paper, fn: (x: number) => number, fx: number, peakY: number, h: number, halfW: number) {
  const k = 0.34;
  const dS = 0.07 + 0.93 * Math.pow(k, 1 / 0.62);
  const x0 = fx - dS * halfW;
  const x1 = fx + dS * halfW;
  const snowY = peakY + h * k;
  const p: Pt[] = [];
  const step = Math.max(3, (x1 - x0) / 40);
  for (let x = x0; x < x1; x += step) p.push([x, fn(x) - 0.6]);
  p.push([x1, fn(x1)]);
  const teeth = 9;
  for (let i = 1; i < teeth * 2; i++) {
    const u = 1 - i / (teeth * 2);
    const x = x0 + (x1 - x0) * u;
    const mid = 1 - Math.abs(u - 0.5) * 2;
    const y = i % 2 ? snowY + h * P.rr(0.07, 0.19) * (0.35 + 0.65 * mid) : snowY - h * P.rr(0, 0.04);
    p.push([x, Math.max(fn(x) + 1, y)]);
  }
  return P.cut(p, 0.5, 5);
}

/* ---------- trees ---------- */

// Sugi (Japanese cedar): stacked, drooping tiers on a short trunk.
export function conifer(P: Paper, cx: number, by: number, h: number, w: number) {
  const n = h > 300 ? 8 : h > 120 ? 6 : h > 50 ? 5 : 4;
  const trunkH = h * 0.08;
  const tip = by - h;
  const st = (h - trunkH) / (n + 0.4);
  const j = Math.max(0.4, h / 500);
  const step = Math.max(4, h / 60);
  let d = "";
  for (let i = 0; i < n; i++) {
    const top = tip + i * st;
    const bot = tip + (i + 1.5) * st;
    const half = w * 0.5 * (0.3 + 0.7 * Math.pow((i + 1) / n, 0.85));
    const hl = half * P.rr(0.9, 1.1);
    const hr = half * P.rr(0.9, 1.1);
    d += P.cut(
      [
        [cx, top],
        [cx + hr, bot],
        [cx + hr * 0.4, bot - st * 0.3],
        [cx, bot - st * 0.15],
        [cx - hl * 0.4, bot - st * 0.3],
        [cx - hl, bot],
      ],
      j,
      step,
    );
  }
  const tw = Math.max(1.2, w * 0.06);
  d += P.cut([[cx - tw, by + 4], [cx - tw * 0.7, by - trunkH - st * 0.6], [cx + tw * 0.7, by - trunkH - st * 0.6], [cx + tw, by + 4]], 0.3, 8);
  return d;
}

// Sakura: a short forked trunk under a cloud of blossom, with a few lighter
// highlights where the sun catches the crown.
export function sakura(P: Paper, cx: number, by: number, h: number, w: number) {
  let bark = "";
  let bloom = "";
  let light = "";
  const lean = P.rr(-0.12, 0.12) * w;
  const forkY = by - h * P.rr(0.36, 0.46);
  const tw = Math.max(2, w * 0.075);
  bark += P.limb([cx, by + 4], [cx + lean * 0.3, (by + forkY) / 2], [cx + lean, forkY], tw, tw * 0.62, 8);
  const crownY = by - h * 0.68;
  const nb = 2 + Math.floor(P.R() * 2);
  for (let i = 0; i < nb; i++) {
    const s = i / (nb - 1) - 0.5;
    const ex = cx + lean + s * w * 0.62;
    const ey = crownY + P.rr(-0.06, 0.06) * h;
    bark += P.limb([cx + lean, forkY + tw], [cx + lean + s * w * 0.15, (forkY + ey) / 2], [ex, ey], tw * 0.55, tw * 0.2, 7);
  }
  const n = 9 + Math.floor(P.R() * 5);
  for (let i = 0; i < n; i++) {
    const a = P.rr(0, Math.PI * 2);
    const rad = Math.sqrt(P.R());
    const x = cx + lean + Math.cos(a) * rad * w * 0.36;
    const y = crownY - h * 0.02 + Math.sin(a) * rad * h * 0.2;
    bloom += P.cut(P.circ(x, y, w * P.rr(0.16, 0.24), 14), 0.8, 4);
  }
  for (let i = 0; i < 4; i++) {
    const x = cx + lean + P.rr(-0.3, 0.12) * w;
    const y = crownY - h * P.rr(0.08, 0.2);
    light += P.cut(P.circ(x, y, w * P.rr(0.07, 0.12), 12), 0.6, 3);
  }
  return { bark, bloom, light };
}

// A fan of pine needles: a serrated half-disc, flat underneath.
function needleFan(cx: number, cy: number, r: number): Pt[] {
  const p: Pt[] = [];
  const m = 18;
  for (let i = 0; i <= m; i++) {
    const a = -(i / m) * Math.PI;
    const rad = i % 2 ? r : r * 0.8;
    p.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad * 0.62]);
  }
  p.push([cx - r * 0.9, cy + r * 0.12], [cx + r * 0.9, cy + r * 0.12]);
  return p;
}

// A cloud-pad of foliage, the signature silhouette of a pruned black pine.
function pinePad(P: Paper, cx: number, cy: number, rx: number) {
  let d = P.cut(P.ellipse(cx, cy + rx * 0.02, rx, rx * 0.16, 20), 0.5, 5);
  const n = Math.max(3, Math.min(6, Math.round(rx / 26)));
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const x = cx + (u - 0.5) * rx * 1.3;
    const r = rx * P.rr(0.32, 0.46) * (1 - Math.abs(u - 0.5) * 0.6);
    d += P.cut(needleFan(x, cy, r), 0.35, 4);
  }
  return d;
}

// Kuromatsu (black pine): an S-curved trunk throwing long horizontal
// branches toward `dir`, each ending in a needle pad. Every third branch
// reaches back out for balance.
export function matsu(P: Paper, bx: number, by: number, h: number, dir: 1 | -1, reach: number) {
  let bark = "";
  let needles = "";
  const sway = h * P.rr(0.05, 0.08);
  const C = (t: number): Pt => [bx + dir * (h * 0.16 * t * t + Math.sin(t * Math.PI * 1.4) * sway), by - h * t];
  bark += P.strip(C, (t) => h * (0.05 - 0.036 * t), 24, 0.6, 8);
  const levels = [0.4, 0.52, 0.63, 0.73, 0.83, 0.92];
  levels.forEach((t, i) => {
    const [x, y] = C(t);
    const side = i % 3 === 2 ? -dir : dir;
    const len = reach * (side === dir ? P.rr(0.65, 1) : P.rr(0.25, 0.4)) * (1 - t * 0.35);
    const ex = x + side * len;
    const ey = y - len * P.rr(0.02, 0.14);
    bark += P.limb([x, y], [x + side * len * 0.5, y - len * 0.14], [ex, ey], h * 0.018, h * 0.008, 8);
    needles += pinePad(P, ex - side * len * 0.12, ey - h * 0.01, len * P.rr(0.36, 0.48));
  });
  const [tx, ty] = C(1);
  needles += pinePad(P, tx, ty + h * 0.02, reach * 0.28);
  return { bark, needles };
}

// Bamboo culm with nodes, and sprays of drooping leaves on some upper nodes.
export function bamboo(P: Paper, x: number, bottom: number, top: number, w: number, lean: number) {
  let leaves = "";
  let nodes = "";
  const f = (t: number): Pt => [x + lean * t * t, bottom + (top - bottom) * t];
  const culm = P.strip(f, (t) => w * (1 - t * 0.25), 16, 0.3, 10);
  const len = bottom - top;
  const seg = w * P.rr(5.5, 7);
  for (let yv = bottom - seg * P.rr(0.3, 1); yv > top; yv -= seg * P.rr(0.9, 1.1)) {
    const t = (bottom - yv) / len;
    const [nx, ny] = f(t);
    const hw = (w * (1 - t * 0.25)) / 2;
    nodes += P.cut(P.rect(nx - hw * 1.18, ny - w * 0.08, nx + hw * 1.18, ny + w * 0.08), 0.15, 4);
    if (t > 0.3 && P.R() < 0.5) {
      const side = P.R() < 0.5 ? -1 : 1;
      const nL = 2 + Math.floor(P.R() * 3);
      for (let k = 0; k < nL; k++) leaves += bambooLeaf(P, nx + side * hw * 0.6, ny, w * P.rr(5, 8), side, P.rr(-0.35, 0.2) + k * 0.28);
    }
  }
  return { culm, nodes, leaves };
}

function bambooLeaf(P: Paper, x: number, y: number, len: number, side: number, angle: number) {
  const ca = Math.cos(angle);
  const sa = Math.sin(angle);
  const f = (t: number): Pt => [x + side * ca * len * t, y + sa * len * t + len * 0.22 * t * t];
  return P.strip(f, (t) => len * 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, t * 0.92 + 0.04)), 0.7), 10, 0.2, 4);
}

// Nanohana: a thin stalk, two basal leaves and a dome of small yellow flowers.
export function nanohana(P: Paper, bx: number, by: number, h: number, lean: number) {
  let stem = P.blade(bx, by, h, lean, Math.max(2.4, h * 0.03));
  for (const s of [-1, 1]) stem += P.blade(bx, by, h * 0.3, s * h * 0.2, Math.max(3, h * 0.07));
  let flowers = "";
  const tx = bx + lean;
  const ty = by - h;
  const n = 12;
  for (let i = 0; i < n; i++) {
    const a = P.rr(Math.PI, Math.PI * 2);
    const r = Math.sqrt(P.R()) * h * 0.12;
    flowers += P.cut(P.circ(tx + Math.cos(a) * r, ty + Math.sin(a) * r * 0.9 + h * 0.03, h * P.rr(0.025, 0.04), 7), 0.15, 3);
  }
  return { stem, flowers };
}

// Tsutsuji: a low rounded bush dotted with blossom.
export function azalea(P: Paper, cx: number, by: number, s: number) {
  let leaf = "";
  let flower = "";
  const n = 5 + Math.floor(P.R() * 3);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1) - 0.5;
    const x = cx + u * s * 1.5;
    const r = s * P.rr(0.32, 0.48) * (1 - Math.abs(u) * 0.5);
    leaf += P.cut(P.ellipse(x, by - r * 0.55, r, r * 0.8, 14), 0.6, 4);
  }
  leaf += P.cut(P.rect(cx - s * 0.9, by + 3, cx + s * 0.9, by - s * 0.2), 0.4, 6);
  const nf = 9 + Math.floor(P.R() * 7);
  for (let i = 0; i < nf; i++) {
    const x = cx + P.rr(-0.8, 0.8) * s;
    const y = by - s * P.rr(0.15, 0.55) * (1 - (Math.abs(x - cx) / s) * 0.5);
    flower += P.cut(P.circ(x, y, s * P.rr(0.06, 0.1), 7), 0.2, 3);
  }
  return { leaf, flower };
}

/* ---------- buildings ---------- */

// Gojū-no-tō: five tiers, each with upturned eaves, crowned by the sōrin spire.
export function pagoda(P: Paper, cx: number, by: number, h: number) {
  let body = "";
  let roofs = "";
  const baseW = h * 0.26;
  const plinthH = h * 0.03;
  body += P.cut(P.rect(cx - baseW * 0.8, by + 3, cx + baseW * 0.8, by - plinthH), 0.3, 5);
  let y = by - plinthH;
  const spireH = h * 0.25;
  const tierH = (h - plinthH - spireH) / 5;
  for (let i = 0; i < 5; i++) {
    const bw = baseW * (1 - i * 0.09);
    const wallH = tierH * (i === 0 ? 0.62 : 0.5);
    body += P.cut(P.rect(cx - bw / 2, y + 1, cx + bw / 2, y - wallH), 0.25, 4);
    const ey = y - wallH;
    const rw = bw * (0.95 - i * 0.02);
    const rh = tierH * 0.46;
    roofs += P.cut(
      [
        [cx - rw, ey - rh * 0.42],
        [cx - rw * 0.86, ey + rh * 0.08],
        [cx + rw * 0.86, ey + rh * 0.08],
        [cx + rw, ey - rh * 0.42],
        [cx + bw * 0.36, ey - rh],
        [cx - bw * 0.36, ey - rh],
      ],
      0.3,
      4,
    );
    y = ey - rh * 0.92;
  }
  const sw = Math.max(1.2, baseW * 0.05);
  body += P.cut(P.rect(cx - sw / 2, y + 1, cx + sw / 2, y - spireH * 0.86), 0.15, 5);
  for (let k = 0; k < 5; k++) body += P.cut(P.ellipse(cx, y - spireH * (0.16 + k * 0.1), sw * 2.1, sw * 0.5, 10), 0.1, 3);
  body += P.cut(P.circ(cx, y - spireH * 0.9, sw * 1.2, 10), 0.1, 3);
  return { body, roofs };
}

// Minka: a farmhouse under a tall thatched roof, one shoji window.
export function minka(P: Paper, cx: number, by: number, s: number) {
  const walls =
    P.cut(P.rect(cx - s * 0.5, by + 2, cx + s * 0.5, by - s * 0.44), 0.35, 5) +
    P.cut(P.rect(cx - s * 0.32, by - s * 0.99, cx + s * 0.32, by - s * 1.1), 0.2, 4);
  const roof = P.cut([[cx - s * 0.7, by - s * 0.34], [cx - s * 0.28, by - s * 1.04], [cx + s * 0.28, by - s * 1.04], [cx + s * 0.7, by - s * 0.34]], 0.45, 4);
  const win = P.poly(P.rect(cx + s * 0.08, by - s * 0.3, cx + s * 0.34, by - s * 0.12));
  return { walls, roof, win, glow: [cx + s * 0.21, by - s * 0.21] as Pt };
}

// Taiko-bashi: a vermilion drum bridge, its hand-rail riding above the arch,
// onion-topped giboshi on the end posts, two piers in the water.
export function bridge(P: Paper, cx: number, cy: number, span: number) {
  const archH = span * 0.24;
  const th = Math.max(2, span * 0.055);
  const railH = span * 0.11;
  const rt = Math.max(1.2, span * 0.024);
  const N = 26;
  const X = (u: number) => cx - span / 2 + span * u;
  const arc = (u: number) => cy - archH * Math.sin(Math.PI * u);
  const top: Pt[] = [];
  const bot: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    top.push([X(u), arc(u)]);
    bot.push([X(u), arc(u) + th * (1.1 - 0.3 * Math.sin(Math.PI * u))]);
  }
  let red = P.cut(top.concat(bot.reverse()), 0.3, 4);
  const rTop: Pt[] = [];
  const rBot: Pt[] = [];
  for (let i = 0; i <= N; i++) {
    const u = 0.03 + 0.94 * (i / N);
    rTop.push([X(u), arc(u) - railH]);
    rBot.push([X(u), arc(u) - railH + rt]);
  }
  red += P.cut(rTop.concat(rBot.reverse()), 0.2, 4);
  for (const u of [0.03, 0.26, 0.5, 0.74, 0.97]) {
    red += P.cut(P.rect(X(u) - rt * 0.7, arc(u) + 1, X(u) + rt * 0.7, arc(u) - railH - rt * 0.4), 0.15, 4);
  }
  for (const u of [0.3, 0.7]) {
    red += P.cut(P.rect(X(u) - rt * 0.8, arc(u) + th, X(u) + rt * 0.8, cy + th * 1.6), 0.15, 4);
  }
  let dark = "";
  for (const u of [0.03, 0.97]) {
    const x = X(u);
    const y = arc(u) - railH - rt * 0.4;
    dark += P.cut(P.circ(x, y - rt * 1.1, rt * 1.1, 10), 0.1, 3);
    dark += P.cut([[x - rt * 0.4, y - rt * 1.9], [x, y - rt * 3.2], [x + rt * 0.4, y - rt * 1.9]], 0.05, 3);
  }
  return { red, dark };
}

// Myōjin torii: black kasagi sweeping up at the tips over the red shimaki,
// the nuki tie-beam, a centre strut holding the name plaque, black bases.
export function torii(P: Paper, cx: number, by: number, h: number) {
  let red = "";
  let dark = "";
  const pw = h * 0.07;
  const half = h * 0.34;
  const topY = by - h;
  const kh = h * 0.07;
  const lift = (u: number) => Math.pow(Math.abs(u), 2.4) * h * 0.07;
  const beam = (hw: number, y0: number, depth: number, tipLift: number) => {
    const t: Pt[] = [];
    const b: Pt[] = [];
    for (let i = 0; i <= 16; i++) {
      const u = (i / 16) * 2 - 1;
      t.push([cx + u * hw, y0 - lift(u) * tipLift]);
      b.push([cx + u * hw * 0.985, y0 + depth - lift(u) * tipLift * 0.8]);
    }
    return P.cut(t.concat(b.reverse()), 0.35, 5);
  };
  dark += beam(h * 0.6, topY, kh, 1);
  red += beam(h * 0.53, topY + kh * 0.95, kh * 0.8, 0.85);
  const nukiY = topY + h * 0.27;
  red += P.cut(P.rect(cx - half - pw * 1.9, nukiY, cx + half + pw * 1.9, nukiY + kh * 0.75), 0.3, 5);
  red += P.cut(P.rect(cx - pw * 0.35, topY + kh * 1.6, cx + pw * 0.35, nukiY + 1), 0.2, 4);
  dark += P.cut(P.rect(cx - pw * 0.72, topY + h * 0.1, cx + pw * 0.72, topY + h * 0.21), 0.2, 4);
  for (const s of [-1, 1]) {
    const xb = cx + s * half;
    const xt = cx + s * half * 0.95;
    red += P.cut([[xb - pw / 2, by + 3], [xb + pw / 2, by + 3], [xt + pw * 0.42, topY + kh * 1.6], [xt - pw * 0.42, topY + kh * 1.6]], 0.35, 6);
    dark += P.cut([[xb - pw * 0.78, by + 3], [xb + pw * 0.78, by + 3], [xb + pw * 0.62, by - h * 0.06], [xb - pw * 0.62, by - h * 0.06]], 0.2, 4);
  }
  return { red, dark };
}

// Kasuga stone lantern: base, pole, platform, light box, flicked-up roof, jewel.
export function lantern(P: Paper, cx: number, by: number, u: number) {
  const X = (f: number) => cx + f * u;
  const Y = (f: number) => by - f * u;
  let stone = "";
  stone += P.cut([[X(-0.26), by + 3], [X(0.26), by + 3], [X(0.2), Y(0.09)], [X(-0.2), Y(0.09)]], 0.3, 4);
  stone += P.cut(P.rect(X(-0.075), Y(0.08), X(0.075), Y(0.46)), 0.25, 4);
  stone += P.cut(P.ellipse(cx, Y(0.27), u * 0.1, u * 0.025, 10), 0.1, 3);
  stone += P.cut([[X(-0.16), Y(0.44)], [X(0.16), Y(0.44)], [X(0.23), Y(0.52)], [X(-0.23), Y(0.52)]], 0.25, 4);
  stone += P.cut(P.rect(X(-0.16), Y(0.51), X(0.16), Y(0.72)), 0.25, 4);
  stone += P.cut(
    [
      [X(-0.34), Y(0.76)],
      [X(-0.24), Y(0.71)],
      [X(0.24), Y(0.71)],
      [X(0.34), Y(0.76)],
      [X(0.2), Y(0.78)],
      [X(0.07), Y(0.85)],
      [X(-0.07), Y(0.85)],
      [X(-0.2), Y(0.78)],
    ],
    0.3,
    4,
  );
  stone += P.cut(P.circ(cx, Y(0.88), u * 0.045, 10), 0.1, 3);
  stone += P.cut([[X(-0.02), Y(0.9)], [cx, Y(0.96)], [X(0.02), Y(0.9)]], 0.05, 3);
  const win = P.poly(P.rect(X(-0.075), Y(0.56), X(0.075), Y(0.67)));
  return { stone, win, glow: [cx, Y(0.615)] as Pt };
}

/* ---------- things hung on threads (local coordinates) ---------- */

// Suyari-gasumi: the stacked gold bands of mist on old folding screens.
export function kasumi(P: Paper) {
  let gold = "";
  let sheen = "";
  const bands: [number, number, number, number][] = [
    [-36, 34, -8, 12],
    [-50, 18, 2, 11],
    [-16, 50, 11, 10],
  ];
  for (const [x0, x1, y, h] of bands) {
    gold += P.cut(P.capsule(x0, x1, y, h), 0.5, 5);
    sheen += P.cut(P.capsule(x0 + h * 0.6, x1 - h * 1.4, y - h * 0.2, h * 0.3), 0.25, 5);
  }
  return { gold, sheen };
}

// Orizuru seen side-on: far wing, body with neck and tail, near wing.
export function crane(P: Paper) {
  const farWing = P.cut([[-4, 0], [15, -30], [12, 1]], 0.25, 4);
  const body =
    P.cut([[-12, 2], [0, -3], [12, 2], [0, 12]], 0.25, 4) +
    P.cut([[6, 1], [30, -23], [37, -18], [31, -19.5], [12, 4]], 0.2, 4) +
    P.cut([[-6, 1], [-33, -21], [-12, 4]], 0.2, 4);
  const nearWing = P.cut([[-9, 1], [-3, -36], [10, 1]], 0.25, 4);
  return { farWing, body, nearWing };
}

// The full moon, with the rabbit who pounds mochi there.
export function moon(P: Paper) {
  const disc = P.cut(P.circ(0, 0, 44, 44), 0.5, 5);
  let rabbit = "";
  rabbit += P.cut(P.ellipse(-12, 13, 12, 13, 18), 0.3, 3);
  rabbit += P.cut(P.circ(-7, -5, 7.5, 14), 0.3, 3);
  rabbit += P.cut(P.ellipse(-11, -19, 2.6, 9, 12, -0.25), 0.2, 3);
  rabbit += P.cut(P.ellipse(-4.5, -20, 2.6, 9, 12, 0.2), 0.2, 3);
  rabbit += P.cut(P.circ(-23, 20, 3.6, 9), 0.2, 3);
  rabbit += P.limb([-3, 6], [5, -2], [13, -11], 2.6, 2.2, 6, 0.1);
  rabbit += P.cut(P.ellipse(15, -13, 6.5, 3.4, 12, -0.8), 0.15, 3);
  rabbit += P.cut([[10, 17], [31, 17], [27, 31], [14, 31]], 0.25, 3);
  const mochi = P.cut(P.ellipse(20.5, 16, 8, 3.6, 14), 0.2, 3);
  return { disc, rabbit, mochi };
}

// Chōchin: a ribbed red paper lantern between black caps.
export function chochin(P: Paper) {
  const body = P.cut(P.ellipse(0, 0, 14, 18.5, 28), 0.35, 4);
  let ribs = "";
  for (const y of [-13, -7, -1, 5, 11]) {
    const hw = 14 * Math.sqrt(1 - (y / 18.5) ** 2);
    ribs += P.poly(P.rect(-hw, y - 0.4, hw, y + 0.4));
  }
  const caps = P.cut(P.rect(-8, -22, 8, -16.5), 0.15, 3) + P.cut(P.rect(-8, 16.5, 8, 22), 0.15, 3);
  return { body, ribs, caps };
}

export function star(P: Paper, r1: number, r2: number) {
  const p: Pt[] = [];
  for (let i = 0; i < 10; i++) {
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const r = i % 2 ? r2 : r1;
    p.push([Math.cos(a) * r, Math.sin(a) * r]);
  }
  return P.cut(p, 0.2, 3);
}
