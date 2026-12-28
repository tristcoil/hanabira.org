// Kirie 切り絵 - a paper-cut diorama. Ten sheets of cut washi stacked in
// depth, hung things on threads above them, a fox on the shrine ground.
// Everything is procedural from one seed; the engine is plain DOM + SVG
// driven by a single rAF loop, mounted into markup rendered by Kirie.tsx.

import { FOX } from "./fox";
import * as Mo from "./motifs";
import { clamp, createPaper, mulberry32, q, type Paper, type Pt } from "./paper";
import { WORDS, isWordId, type WordId } from "./words";

type Fn = (x: number) => number;

const NIGHT_KEY = "kirie-night";

// Where the fox can be sent by a story.
export type Spot = "center" | "torii" | "lantern" | "bush" | "away";

// What the story layer (StoryMode.tsx) may do to the scene.
export interface DioramaApi {
  setStory(on: boolean): void;
  setNight(on: boolean): void;
  isNight(): boolean;
  setRain(on: boolean): void;
  foxTo(spot: Spot, instant?: boolean): void;
  // A soft ring around a tagged piece: a data-cue or data-w key.
  cue(key: string): void;
  // While set, taps on the scene report the tapped piece's key instead of
  // opening a word slip.
  onTap(fn: ((key: string) => void) | null): void;
}

export function mountDiorama(root: HTMLElement): { destroy: () => void; api: DioramaApi } {
  const pick = <T extends Element = HTMLElement>(k: string) => root.querySelector(`[data-k="${k}"]`) as T;
  const stage = pick("stage");
  const layerEls = Array.from(stage.querySelectorAll<HTMLElement>(".kr-layer"));
  const svgOf = (k: string) => pick(k).querySelector("svg") as SVGSVGElement;
  const foxBtn = pick<HTMLButtonElement>("foxBtn");
  const live = pick("live");
  const say = (s: string) => {
    live.textContent = s;
  };

  // Every listener shares one signal, so unmounting (and React's dev-mode
  // double mount) removes them all at once.
  const ac = new AbortController();
  const sig = { signal: ac.signal };

  const reduceMQ = matchMedia("(prefers-reduced-motion: reduce)");
  let reduce = reduceMQ.matches;
  let disposed = false;

  let seed = 1847;
  let W = 0;
  let H = 0;
  let Mg = 0; // bleed margin around the stage so parallax never shows an edge
  let U = 0;
  let S = 0;
  let portrait = false;
  let groundAt: Fn = () => 0;
  let farAt: Fn = () => 0;
  const spotX: Record<Spot, number> = { center: 0, torii: 0, lantern: 0, bush: 0, away: 0 };
  let foxSpot: Spot | null = null;
  let storyMode = false;
  let tapHandler: ((key: string) => void) | null = null;

  /* ---------- helpers that depend on the current size ---------- */

  function sizeLayers() {
    const lw = W + 2 * Mg;
    const lh = H + 2 * Mg;
    layerEls.forEach((el, i) => {
      el.style.left = -Mg + "px";
      el.style.top = -Mg + "px";
      el.style.width = lw + "px";
      el.style.height = lh + "px";
      el.style.setProperty("--d", (i * 0.09).toFixed(2) + "s");
      const s = el.querySelector(":scope>svg");
      if (s) {
        s.setAttribute("viewBox", `${-Mg} ${-Mg} ${lw} ${lh}`);
        s.setAttribute("width", String(lw));
        s.setAttribute("height", String(lh));
      }
    });
  }

  // A river bank: level at xa, sinking out of view toward xb.
  const bankFn = (xa: number, xb: number, yEdge: number, wob: Fn): Fn => (x) => {
    const s = clamp((x - xa) / (xb - xa), 0, 1);
    return yEdge + wob(x) + Math.pow(s, 3) * (H + Mg - yEdge) * 1.02;
  };
  function bankPath(P: Paper, fn: Fn, x0: number, x1: number) {
    const p: Pt[] = [];
    const st = x1 > x0 ? 9 : -9;
    for (let x = x0; st > 0 ? x <= x1 : x >= x1; x += st) p.push([x, Math.min(H + Mg, fn(x)) + (P.R() - 0.5) * 1.6]);
    p.push([x1, H + Mg], [x0, H + Mg]);
    return P.poly(p);
  }
  const glow = (c: Pt, r: number, cls: string) => `<circle class="${cls}" cx="${q(c[0])}" cy="${q(c[1])}" r="${q(r)}" fill="url(#kr-glow)"/>`;
  const tagged = (cls: string, word: WordId | null, d: string) => (d ? `<path class="${cls}"${word ? ` data-w="${word}"` : ""} d="${d}"/>` : "");

  /* ---------- the ten sheets ---------- */

  function build() {
    const P = createPaper(mulberry32(seed));
    W = Math.max(320, stage.clientWidth);
    H = Math.max(360, stage.clientHeight);
    portrait = H > W * 1.08;
    U = Math.sqrt(W * H) / 100;
    S = Math.min(W, H) * 0.042;
    Mg = Math.ceil(S * 1.35 + 14);
    sizeLayers();
    const L = <T>(land: T, port: T) => (portrait ? port : land);
    const x0 = -Mg;
    const x1 = W + Mg;
    const bottom = H + Mg;

    /* sheet 0 - Mount Fuji, far behind everything */
    const fujiH = H * L(0.21, 0.17);
    const fx = W * L(0.34, 0.42);
    const peakY = H * L(0.2, 0.24);
    const halfW = fujiH * 1.75;
    const fj = Mo.fujiFn(fx, peakY, fujiH, halfW);
    const fp: Pt[] = [];
    for (let x = x0; x <= x1 + 6; x += 6) fp.push([x, fj(x) + (P.R() - 0.5) * 1.2]);
    fp.push([x1 + 6, bottom], [x0, bottom]);
    const d0 = P.poly(fp);
    const snow = Mo.fujiSnow(P, fj, fx, peakY, fujiH, halfW);
    svgOf("L0").innerHTML = tagged("c-fuji", "fuji", d0) + tagged("c-snow", "fuji", snow) + `<path class="grain" d="${d0}"/>`;

    /* sheet 1 - far hills; at night a lantern procession walks the ridge */
    const far = P.wave(H * L(0.395, 0.43), [H * 0.03, H * 0.014, H * 0.006], [W * 1.15, W * 0.43, W * 0.16]);
    farAt = far;
    const d1 = P.ridge(far, x0, x1, bottom);
    let lamps = "";
    for (let i = 0; i < PROCESSION; i++) lamps += `<g><circle r="${q(U * 1.3)}" fill="url(#kr-glow)"/><circle class="lamp-core" r="${q(Math.max(1.1, U * 0.2))}"/></g>`;
    svgOf("L1").innerHTML = tagged("c-far", "yama", d1) + `<path class="grain" d="${d1}"/><g class="procession" data-k="procession">${lamps}</g>`;
    procession = Array.from(pick("procession").children) as SVGGElement[];
    resetProcession();

    /* sheet 2 - rolling hill: small cedars, two farmhouses, the pagoda */
    const hill = P.wave(H * L(0.47, 0.5), [H * 0.034, H * 0.013, H * 0.006], [W * 0.9, W * 0.34, W * 0.13]);
    const d2 = P.ridge(hill, x0, x1, bottom);
    const pgx = W * L(0.79, 0.8);
    const pgH = H * L(0.15, 0.11);
    let trees2 = "";
    const ph = P.R() * 6;
    for (let x = x0; x < x1; x += P.rr(5, 15)) {
      if (Math.abs(x - pgx) < pgH * 0.3) continue;
      if (Math.sin((x / W) * 8.5 + ph) + Math.sin((x / W) * 21 + ph * 2) * 0.5 > 0.4) {
        const h = P.rr(2, 4) * U;
        trees2 += Mo.conifer(P, x, hill(x) + 3, h, h * 0.42);
      }
    }
    const pg = Mo.pagoda(P, pgx, hill(pgx) + U * 0.4, pgH);
    let walls = "";
    let roofs = "";
    let wins = "";
    let glows = "";
    for (const hx of L([0.44, 0.53], [0.3, 0.5])) {
      const cx = W * hx;
      const s = Math.max(12, U * 2.2);
      const m = Mo.minka(P, cx, hill(cx) + s * 0.22, s);
      walls += m.walls;
      roofs += m.roof;
      wins += m.win;
      glows += glow(m.glow, s * 1.6, "winglow");
    }
    svgOf("L2").innerHTML =
      tagged("c-hill", null, d2) +
      tagged("c-hill", "sugi", trees2) +
      tagged("c-hill", "house", walls) +
      tagged("c-roof", "house", roofs) +
      tagged("c-hill", "pagoda", pg.body) +
      tagged("c-roof", "pagoda", pg.roofs) +
      `<path class="grain" d="${d2}${trees2}${roofs}${pg.roofs}"/>${glows}` +
      tagged("c-win", "house", wins);

    /* sheet 3 - a ridge of sugi */
    const rg = P.wave(H * L(0.545, 0.565), [H * 0.014, H * 0.007], [W * 0.7, W * 0.23]);
    const d3 = P.ridge(rg, x0, x1, bottom);
    let trees3 = "";
    for (let x = x0; x < x1; ) {
      const h = P.rr(3.6, 7.4) * U * L(1, 1.15);
      const w = h * P.rr(0.34, 0.44);
      trees3 += Mo.conifer(P, x, rg(x) + 4, h, w);
      x += w * P.rr(0.45, 0.85);
    }
    svgOf("L3").innerHTML = tagged("c-ridge", null, d3) + tagged("c-ridge", "sugi", trees3) + `<path class="grain" d="${d3}${trees3}"/>`;

    /* sheet 4 - meadow, the winding river, the vermilion drum bridge */
    const md = P.wave(H * L(0.6, 0.615), [H * 0.008, H * 0.004], [W * 0.8, W * 0.25]);
    const d4 = P.ridge(md, x0, x1, bottom, 10, 0.6);
    const yBot = H * L(0.86, 0.84);
    const N = 40;
    const amp = W * L(0.12, 0.2);
    const rph = P.R() * 0.7 - 0.2;
    const cl: [number, number, number][] = [];
    const Lb: Pt[] = [];
    const Rb: Pt[] = [];
    const y0 = md(W * 0.5) + 5;
    for (let i = 0; i <= N; i++) {
      const t = i / N;
      const y = y0 + (yBot - y0) * Math.pow(t, 1.3);
      const x = W * 0.52 + amp * Math.sin(t * Math.PI * 1.9 + rph) * Math.pow(t, 0.65) + W * 0.03 * Math.sin(t * 9 + rph);
      const w = W * 0.006 + W * L(0.25, 0.4) * Math.pow(t, 1.75);
      cl.push([x, y, w]);
      Lb.push([x - w / 2 + (P.R() - 0.5) * 1.4, y]);
      Rb.push([x + w / 2 + (P.R() - 0.5) * 1.4, y]);
    }
    const dr = P.poly(Lb.concat(Rb.slice().reverse()));
    let rip = "";
    let gl = "";
    for (let i = 0; i < 22; i++) {
      const [x, y, w] = cl[Math.floor(P.rr(0.18, 1) * N)];
      const cx = x + (P.R() - 0.5) * w * 0.55;
      const len = w * P.rr(0.12, 0.32);
      const th = Math.max(1, w * 0.022);
      rip += P.poly([[cx - len / 2, y], [cx, y - th], [cx + len / 2, y], [cx, y + th * 0.6]]);
    }
    for (let i = 0; i < 16; i++) {
      const [x, y, w] = cl[Math.floor(P.rr(0.1, 0.95) * N)];
      const cx = x + (P.R() - 0.5) * w * 0.35;
      const len = Math.max(3, w * P.rr(0.05, 0.14));
      const th = Math.max(0.8, w * 0.012);
      gl += `<path class="glint" style="animation-delay:${(P.R() * 3).toFixed(2)}s" d="${P.poly([[cx - len / 2, y], [cx, y - th], [cx + len / 2, y], [cx, y + th]])}"/>`;
    }
    const [bx, by, bw] = cl[Math.round(N * 0.42)];
    const br = Mo.bridge(P, bx, by + 1, bw * 1.7 + U * 3);
    svgOf("L4").innerHTML =
      tagged("c-meadow", null, d4) +
      tagged("c-river", "river", dr) +
      tagged("c-ripple", "river", rip) +
      `<path class="grain" d="${d4}"/>${gl}` +
      tagged("c-shu", "bridge", br.red) +
      tagged("c-sumi", "bridge", br.dark) +
      `<path class="grain" d="${br.red}"/>`;

    /* sheet 5 - the banks, lined with cherry trees in bloom */
    const w5 = P.wave(0, [H * 0.012, H * 0.006], [W * 0.5, W * 0.17]);
    const xL5 = W * L(0.4, 0.44);
    const xR5 = W * L(0.61, 0.56);
    const y5 = H * L(0.675, 0.69);
    const bL5 = bankFn(-Mg, xL5, y5, w5);
    const bR5 = bankFn(W + Mg, xR5, y5 * 1.005, w5);
    const d5 = bankPath(P, bL5, -Mg, xL5) + bankPath(P, bR5, W + Mg, xR5);
    let bark5 = "";
    let bloom5 = "";
    let light5 = "";
    const treesAlong = (fn: Fn, xa: number, xb: number, fromEdge: Fn) => {
      for (let x = xa; x < xb; ) {
        const s = fromEdge(x);
        const h = P.rr(H * L(0.17, 0.15), H * L(0.28, 0.24)) * (1 - s * 0.45);
        const w = Math.min(h * P.rr(0.85, 1.05), W * L(0.16, 0.26));
        if (fn(x) < H * 0.95) {
          const t = Mo.sakura(P, x, fn(x) + 5, h, w);
          bark5 += t.bark;
          bloom5 += t.bloom;
          light5 += t.light;
        }
        x += w * P.rr(0.45, 0.75);
      }
    };
    treesAlong(bL5, -Mg * 0.6, xL5 * 0.74, (x) => clamp((x + Mg) / (xL5 + Mg), 0, 1));
    treesAlong(bR5, xR5 + (W - xR5) * 0.26, W + Mg * 0.6, (x) => clamp((W + Mg - x) / (W + Mg - xR5), 0, 1));
    svgOf("L5").innerHTML =
      tagged("c-bank", null, d5) +
      tagged("c-bark", "sakura", bark5) +
      tagged("c-sakura", "sakura", bloom5) +
      tagged("c-sakura2", "sakura", light5) +
      `<path class="grain" d="${d5}${bloom5}"/>`;

    /* sheet 6 - black pines leaning in to frame the view (asymmetric, as a
       Japanese garden would have it) */
    const w6 = P.wave(0, [H * 0.01, H * 0.005], [W * 0.4, W * 0.15]);
    const xL6 = W * L(0.26, 0.34);
    const xR6 = W * L(0.74, 0.66);
    const y6 = H * L(0.82, 0.83);
    const bL6 = bankFn(-Mg, xL6, y6, w6);
    const bR6 = bankFn(W + Mg, xR6, y6, w6);
    const d6 = bankPath(P, bL6, -Mg, xL6) + bankPath(P, bR6, W + Mg, xR6);
    let bark6 = "";
    let needles6 = "";
    const giants: [number, number, 1 | -1, number][] = L(
      [
        [0.03, 1.0, 1, 0.3],
        [0.14, 0.5, 1, 0.12],
        [0.965, 0.8, -1, 0.2],
      ],
      [
        [-0.03, 0.9, 1, 0.45],
        [1.03, 0.7, -1, 0.32],
      ],
    );
    for (const [gx, gh, dir, reach] of giants) {
      const x = W * gx;
      const m = Mo.matsu(P, x, (gx < 0.5 ? bL6 : bR6)(x) + 8, H * gh, dir, W * reach);
      bark6 += m.bark;
      needles6 += m.needles;
    }
    svgOf("L6").innerHTML =
      tagged("c-pine", null, d6) + tagged("c-trunk", "matsu", bark6) + tagged("c-pine", "matsu", needles6) + `<path class="grain" d="${d6}${needles6}"/>`;

    /* sheet 7 - the shrine ground: torii, lanterns, stepping stones,
       azaleas, fallen petals, and the fox */
    const g7w = P.wave(H * L(0.785, 0.8), [H * 0.011, H * 0.006], [W * 0.95, W * 0.3]);
    const toriiX = W * L(0.22, 0.25);
    const g7 = (x: number) => g7w(x) - H * 0.02 * Math.exp(-Math.pow((x - toriiX) / (W * L(0.1, 0.18)), 2));
    groundAt = g7;
    const d7 = P.ridge(g7, x0, x1, bottom, 8, 0.7);
    let tufts = "";
    for (let x = x0; x < x1; x += P.rr(18, 60)) {
      const y = g7(x) + 2;
      const n = 3 + Math.floor(P.R() * 3);
      for (let k = 0; k < n; k++) tufts += P.blade(x + k * 2.2, y + 2, P.rr(0.9, 2.1) * U, P.rr(-0.6, 0.6) * U, P.rr(2, 3.4));
    }
    for (let i = 0; i < Math.round(W / 90); i++) {
      const x = P.rr(0, 1) * W;
      const y = g7(x) + P.rr(0.24, 0.8) * (H * 0.95 - g7(x));
      for (let k = 0; k < 3; k++) tufts += P.blade(x + k * 2.4, y, P.rr(0.6, 1.4) * U, P.rr(-0.5, 0.5) * U, P.rr(2, 3));
    }
    const tor = Mo.torii(P, toriiX, g7(toriiX) + U * 0.5, H * L(0.22, 0.16));
    // stepping stones from the gate toward the viewer, growing as they near
    let stones = "";
    const sEnd: Pt = [W * L(0.33, 0.42), H * 0.975];
    const sStart: Pt = [toriiX, g7(toriiX) + U * 1.4];
    for (let i = 0; i < 6; i++) {
      const t = i / 5;
      const x = sStart[0] + (sEnd[0] - sStart[0]) * t + Math.sin(t * 5 + seed) * U * 1.5;
      const y = sStart[1] + (sEnd[1] - sStart[1]) * Math.pow(t, 1.15);
      const r = U * (0.9 + t * 1.6);
      stones += P.cut(P.ellipse(x, y, r, r * 0.42, 14, P.rr(-0.15, 0.15)), 0.3, 3);
    }
    let lStone = "";
    let lWin = "";
    let lGlow = "";
    const lanternU = H * L(0.09, 0.07);
    const lanternXs = L([0.36, 0.8], [0.46, 0.9]).map((f) => W * f);
    for (const x of lanternXs) {
      const lt = Mo.lantern(P, x, g7(x) + U * 0.4, lanternU);
      lStone += lt.stone;
      lWin += lt.win;
      lGlow += glow(lt.glow, H * 0.05, "winglow");
    }
    let azLeaf = "";
    let azFlower = "";
    for (const [af, k] of L(
      [
        [0.07, 1.1],
        [0.92, 1.2],
      ],
      [[0.07, 1]],
    )) {
      const x = W * af;
      const a = Mo.azalea(P, x, g7(x) + U * 0.8, U * 2.6 * k * L(1, 1.2));
      azLeaf += a.leaf;
      azFlower += a.flower;
    }
    // The big clipped bush the fox hides behind: drawn after the fox, so it
    // really stands in front of it.
    const fs = foxScale();
    const hideX = W * L(0.66, 0.74);
    const hide = Mo.azalea(P, hideX, g7(hideX) + U * 0.8, 72 * fs);
    spotX.center = W * L(0.5, 0.42);
    spotX.torii = toriiX;
    spotX.lantern = Math.min(W * 0.9, lanternXs[0] + lanternU * 0.34 + 80 * fs);
    spotX.bush = hideX;
    spotX.away = W + 170 * fs;
    let pet1 = "";
    let pet2 = "";
    for (let i = 0; i < Math.round(W / 40); i++) {
      const x = P.rr(-0.02, 1.02) * W;
      const top = g7(x) + U * 2;
      const y = top + Math.pow(P.R(), 1.3) * (H * 0.965 - top);
      const sz = P.rr(0.35, 0.7) * U;
      const e = P.cut(P.ellipse(x, y, sz, sz * 0.55, 8, P.rr(0, Math.PI)), 0.15, 3);
      if (P.R() < 0.6) pet1 += e;
      else pet2 += e;
    }
    svgOf("L7").innerHTML =
      tagged("c-ground", null, d7) +
      tagged("c-petal", "petals", pet1) +
      tagged("c-petal2", "petals", pet2) +
      tagged("c-tuft", null, tufts) +
      tagged("c-stone", "stones", stones) +
      tagged("c-azleaf", "azalea", azLeaf) +
      tagged("c-azflower", "azalea", azFlower) +
      tagged("c-stone", "lantern", lStone) +
      lGlow +
      tagged("c-lwin", "lantern", lWin) +
      tagged("c-shu", "torii", tor.red) +
      tagged("c-sumi", "torii", tor.dark) +
      `<path class="grain" d="${d7}${stones}${lStone}${tor.red}"/><g data-k="puffs"></g><g data-k="foxG" data-w="fox">${FOX}</g>` +
      `<path class="c-azleaf" data-w="azalea" data-cue="bush" d="${hide.leaf}"/><path class="c-azflower" data-w="azalea" data-cue="bush" d="${hide.flower}"/>`;
    if (reduce) {
      try {
        svgOf("L7").pauseAnimations();
      } catch {
        /* SMIL unsupported */
      }
    }
    let ph2 = "";
    for (let i = 0; i < 8; i++) ph2 += `<ellipse class="puff" rx="2.2" ry="1.3"/>`;
    pick("puffs").innerHTML = ph2;

    /* sheet 8 - foreground: grass, bamboo at the edges, nanohana */
    const g8 = P.wave(H * L(0.945, 0.955), [H * 0.008, H * 0.005], [W * 0.6, W * 0.2]);
    let d8 = P.ridge(g8, x0, x1, bottom, 9, 0.8);
    let fg2 = "";
    for (let x = x0; x < x1; x += P.rr(3.5, 9)) {
      const s = Math.abs(x - W / 2) / (W / 2);
      const hm = H * (0.018 + L(0.2, 0.17) * Math.pow(clamp(s, 0, 1.2), 2.4));
      const h = hm * P.rr(0.35, 1);
      const b = P.blade(x, g8(x) + 6, h, P.rr(-0.38, 0.38) * h, P.rr(4, 9) * (U / 11 + 0.4));
      if (P.R() < 0.3) fg2 += b;
      else d8 += b;
    }
    let culms = "";
    let nodes = "";
    let bLeaves = "";
    for (const [cx, k] of L(
      [
        [0.018, 0.9],
        [0.056, 1.25],
        [0.975, 0.85],
      ],
      [
        [0.03, 0.9],
        [0.97, 0.8],
      ],
    )) {
      const b = Mo.bamboo(P, W * cx, bottom, -Mg, U * 1.5 * k, W * P.rr(-0.015, 0.025) * (cx < 0.5 ? 1 : -1));
      culms += b.culm;
      nodes += b.nodes;
      bLeaves += b.leaves;
    }
    let nStems = "";
    let nFlowers = "";
    for (const [nx, nh] of L(
      [
        [0.15, 0.13],
        [0.185, 0.1],
        [0.8, 0.12],
        [0.84, 0.16],
      ],
      [
        [0.2, 0.1],
        [0.78, 0.11],
      ],
    )) {
      const x = W * nx;
      const n = Mo.nanohana(P, x, g8(x) + 6, H * nh, P.rr(-0.1, 0.1) * H * nh);
      nStems += n.stem;
      nFlowers += n.flowers;
    }
    svgOf("L8").innerHTML =
      tagged("c-fg2", null, fg2) +
      tagged("c-fg", null, d8) +
      tagged("c-fg2", "nanohana", nStems) +
      tagged("c-nano", "nanohana", nFlowers) +
      tagged("c-culm", "bamboo", culms) +
      tagged("c-node", "bamboo", nodes) +
      tagged("c-bleaf", "bamboo", bLeaves) +
      `<path class="grain" d="${d8}${fg2}${culms}${bLeaves}"/>`;

    /* sheet 9 - the box: a deckle-edged washi mat inside a sumi frame,
       stamped with the Hanabira seal */
    const e = Math.max(10, Math.min(W, H) * 0.024);
    const rad = e * 3;
    const outer: Pt[] = [
      [-Mg - 4, -Mg - 4],
      [W + Mg + 4, -Mg - 4],
      [W + Mg + 4, H + Mg + 4],
      [-Mg - 4, H + Mg + 4],
    ];
    const rrect = (ins: number, wob: number) => {
      const p: Pt[] = [];
      const [ax, ay, bx2, by2] = [ins, ins, W - ins, H - ins];
      const seg = (sx: number, sy: number, ex: number, ey: number) => {
        const k = Math.max(1, Math.round(Math.hypot(ex - sx, ey - sy) / 11));
        for (let t = 0; t < k; t++) p.push([sx + ((ex - sx) * t) / k + (P.R() - 0.5) * wob, sy + ((ey - sy) * t) / k + (P.R() - 0.5) * wob]);
      };
      const corner = (cx: number, cy: number, a0: number) => {
        for (let i = 0; i < 6; i++) {
          const a = a0 + (i / 6) * (Math.PI / 2);
          p.push([cx + Math.cos(a) * rad, cy + Math.sin(a) * rad]);
        }
      };
      seg(ax + rad, ay, bx2 - rad, ay);
      corner(bx2 - rad, ay + rad, -Math.PI / 2);
      seg(bx2, ay + rad, bx2, by2 - rad);
      corner(bx2 - rad, by2 - rad, 0);
      seg(bx2 - rad, by2, ax + rad, by2);
      corner(ax + rad, by2 - rad, Math.PI / 2);
      seg(ax, by2 - rad, ax, ay + rad);
      corner(ax + rad, ay + rad, Math.PI);
      return p;
    };
    const mat = P.cut(outer, 0, 4000) + P.hole(rrect(e, 2.4), 0.5, 6);
    const frame = P.cut(outer, 0, 4000) + P.hole(rrect(e * 0.55, 1.2), 0.3, 8);
    const sr = Math.max(11, e * 0.95);
    const sx = W - e - sr * 1.25;
    const sy = e + sr * 1.25;
    svgOf("L9").innerHTML =
      `<path class="c-mat" d="${mat}"/><path class="c-frame" d="${frame}"/><path class="grain" d="${frame}"/>` +
      `<g class="hanko" data-w="hanko" transform="translate(${q(sx)} ${q(sy)}) rotate(-7)"><circle r="${q(sr)}"/><text y="${q(sr * 0.36)}" font-size="${q(sr * 1.05)}">花</text></g>`;

    buildHangers(P);
    buildPins(P);
    if (fox.hop) {
      fox.hop = null;
      fox.sx = fox.sy = 1;
    }
    placeFox(foxSpot ? spotX[foxSpot] : fox.fx * W);
    sizeFlies();
  }

  /* ---------- hung on threads: sun, gold clouds, cranes / moon, stars, lanterns ---------- */

  function buildHangers(P: Paper) {
    const hang = pick("hang");
    const m = Math.min(W, H);
    const sunD = clamp(m * 0.15, 72, 156);
    // Portrait: pines close in on both sides, so the sky is the top-right.
    const sunX = W * (portrait ? 0.78 : 0.7);
    const sunY = H * (portrait ? 0.17 : 0.2);
    type Item = { cls: "day" | "nite"; x: number; y: number; h: number; html: string; delay: number };
    const items: Item[] = [];
    const sun = `<svg viewBox="-50 -50 100 100" width="${q(sunD)}" height="${q(sunD)}" data-w="sun"><path fill="#d24d34" d="${P.cut(P.circ(0, 0, 44, 44), 0.5, 5)}"/><path fill="#dc6147" d="${P.cut(P.circ(-5, -6, 30, 32), 0.4, 5)}"/><path fill="url(#kr-grain)" d="${P.cut(P.circ(0, 0, 44, 40), 0.1, 50)}"/></svg>`;
    items.push({ cls: "day", x: sunX, y: sunY, h: sunD, html: sun, delay: 0.1 });

    const moonD = sunD * 0.92;
    const mo = Mo.moon(P);
    const moonSvg = `<span class="halo"></span><svg viewBox="-50 -50 100 100" width="${q(moonD)}" height="${q(moonD)}" style="position:relative" data-w="moon"><path fill="#f6edd6" d="${mo.disc}"/><path fill="#e3d2ae" d="${mo.rabbit}"/><path fill="#fbf7ec" d="${mo.mochi}"/><path fill="url(#kr-grain)" d="${P.cut(P.circ(0, 0, 44, 40), 0.1, 50)}"/></svg>`;
    items.push({ cls: "nite", x: sunX - m * 0.02, y: sunY - m * 0.02, h: moonD, html: moonSvg, delay: 0.55 });

    const clouds: [number, number, number][] = portrait
      ? [[0.6, 0.28, 0.7]]
      : [
          [0.47, 0.13, 1],
          [0.6, 0.31, 0.62],
        ];
    clouds.forEach(([cx, cy, sc], i) => {
      const cw = m * 0.21 * sc;
      const k = Mo.kasumi(P);
      items.push({
        cls: "day",
        x: W * cx,
        y: H * cy,
        h: cw * 0.4,
        html: `<svg viewBox="-54 -18 108 38" width="${q(cw)}" height="${q(cw * 0.35)}" data-w="cloud"><path fill="#e6c983" d="${k.gold}"/><path fill="#f4e4b8" d="${k.sheen}"/></svg>`,
        delay: 0.2 + i * 0.12,
      });
    });

    // Hung things sit behind every sheet, so they only go where sky is open.
    const cranes: [number, number, string, string, string][] = portrait
      ? [[0.58, 0.07, "#d8563f", "#b8432f", "#e9765d"]]
      : [[0.56, 0.215, "#d8563f", "#b8432f", "#e9765d"]];
    cranes.forEach(([cx, cy, body, far, near], i) => {
      const cw = m * 0.1;
      const c = Mo.crane(P);
      items.push({
        cls: "day",
        x: W * cx,
        y: H * cy,
        h: cw * 0.7,
        html: `<svg viewBox="-38 -38 76 52" width="${q(cw)}" height="${q(cw * 0.68)}" data-w="crane"><path fill="${far}" d="${c.farWing}"/><path fill="${body}" d="${c.body}"/><path fill="${near}" d="${c.nearWing}"/></svg>`,
        delay: 0.3 + i * 0.15,
      });
    });

    const stars: [number, number][] = portrait
      ? [
          [0.45, 0.05],
          [0.66, 0.25],
          [0.93, 0.06],
          [0.63, 0.03],
        ]
      : [
          [0.4, 0.1],
          [0.52, 0.27],
          [0.6, 0.07],
          [0.86, 0.34],
          [0.94, 0.12],
          [0.35, 0.06],
        ];
    stars.forEach(([sx, sy], i) => {
      const ss = m * P.rr(0.024, 0.036);
      items.push({
        cls: "nite",
        x: W * sx,
        y: H * sy,
        h: ss,
        html: `<svg viewBox="-12 -12 24 24" width="${q(ss)}" height="${q(ss)}" data-w="star"><path fill="#e8c46f" d="${Mo.star(P, 11, 4.6)}"/></svg>`,
        delay: 0.7 + i * 0.08,
      });
    });

    const lanterns: [number, number][] = portrait ? [[0.55, 0.12]] : [[0.46, 0.2]];
    lanterns.forEach(([lx, ly], i) => {
      const lw = m * 0.055;
      const c = Mo.chochin(P);
      items.push({
        cls: "nite",
        x: W * lx,
        y: H * ly,
        h: lw * 1.6,
        html: `<span class="halo lamp"></span><svg viewBox="-16 -24 32 48" width="${q(lw)}" height="${q(lw * 1.5)}" style="position:relative" data-w="chochin"><path fill="#cf4a32" d="${c.body}"/><path fill="#9f3121" opacity=".55" d="${c.ribs}"/><path fill="#2a2220" d="${c.caps}"/><text y="5" class="chochin-ji">祭</text></svg>`,
        delay: 0.6 + i * 0.12,
      });
    });

    hang.innerHTML = items
      .map((it) => {
        const len = it.y + Mg;
        const up = len + it.h * 1.6 + 40;
        return `<div class="hang ${it.cls}" style="left:${q(it.x + Mg)}px;--len:${q(len)}px;--up:${q(up)};--hd:${it.delay}s"><div class="swing" style="--sd:${(4 + P.R() * 3).toFixed(2)}s;--sdl:-${(P.R() * 4).toFixed(2)}s"><span class="string"></span><div class="obj">${it.html}</div></div></div>`;
      })
      .join("");
  }

  function buildPins(P: Paper) {
    const pins = pick<SVGSVGElement>("pins");
    pins.setAttribute("viewBox", `0 0 ${W} ${H}`);
    let s = "";
    const n = Math.round((W * H) / 9000);
    for (let i = 0; i < n; i++) {
      const x = P.R() * W;
      const y = Math.pow(P.R(), 1.4) * H * 0.5;
      s += `<circle${P.R() < 0.35 ? ' class="tw"' : ""} style="animation-delay:-${(P.R() * 3).toFixed(2)}s" cx="${q(x)}" cy="${q(y)}" r="${q(0.5 + P.R())}"/>`;
    }
    pins.innerHTML = s;
  }

  /* ---------- 狐の嫁入り: lanterns walking the far ridge at night ---------- */

  const PROCESSION = 9;
  let procession: SVGGElement[] = [];
  let procX = 0;
  const procGap: number[] = [];
  function resetProcession() {
    procX = W * 0.9;
    procGap.length = 0;
    let acc = 0;
    for (let i = 0; i < PROCESSION; i++) {
      procGap.push(acc);
      acc += U * (1.6 + ((i * 7) % 5) * 0.35);
    }
  }
  function stepProcession(dt: number, t: number) {
    if (nightAmt < 0.02 || !procession.length) return;
    procX -= dt * U * (reduce ? 0.6 : 1.6);
    const span = procGap[procGap.length - 1];
    if (procX + span < -W * 0.1) procX = W * 1.08;
    procession.forEach((g, i) => {
      const x = procX + procGap[i];
      const bob = Math.sin(t * 3 + i * 1.7) * U * 0.12;
      const fade = clamp(Math.min(x + W * 0.05, W * 1.05 - x) / (W * 0.1), 0, 1);
      g.setAttribute("transform", `translate(${q(x)} ${q(farAt(x) - U * 0.9 + bob)})`);
      g.style.opacity = (fade * (0.75 + 0.25 * Math.sin(t * 5 + i * 2.3))).toFixed(2);
    });
  }

  /* ---------- the fox ---------- */

  const fox = { fx: 0.5, x: 0, y: 0, dir: 1, s: 1, sx: 1, sy: 1, hop: null as null | { t: number; x0: number; x1: number; dur: number; hgt: number; landed?: boolean } };
  const foxScale = () => clamp(U * (portrait ? 0.78 : 0.72), 5, 11.5) / 8;
  function placeFox(x: number) {
    fox.x = x;
    fox.y = groundAt(x);
    fox.s = foxScale();
    renderFox(0);
  }
  function renderFox(lift: number) {
    const g = pick("foxG");
    if (!g) return;
    const sx = fox.sx * fox.s * fox.dir;
    const sy = fox.sy * fox.s;
    g.setAttribute("transform", `translate(${q(fox.x)} ${q(fox.y - lift)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)})`);
    const bw = 150 * fox.s;
    const bh = 96 * fox.s;
    foxBtn.style.width = q(bw) + "px";
    foxBtn.style.height = q(bh) + "px";
    foxBtn.style.transform = `translate(${q(fox.x + Mg - bw / 2 + fox.dir * 4 * fox.s)}px,${q(fox.y - lift + Mg - bh)}px)`;
  }
  function hop() {
    if (fox.hop) return;
    const minX = W * 0.12;
    const maxX = W * 0.88;
    let tx = fox.x;
    for (let k = 0; k < 12; k++) {
      tx = minX + Math.random() * (maxX - minX);
      if (Math.abs(tx - fox.x) > W * 0.14 && Math.abs(tx - fox.x) < W * 0.5) break;
    }
    hopTo(tx);
  }
  // A new hop starts from wherever the fox is, even mid-air.
  function hopTo(tx: number) {
    if (Math.abs(tx - fox.x) < 2) return;
    const dist = Math.abs(tx - fox.x);
    fox.hop = { t: 0, x0: fox.x, x1: tx, dur: reduce ? 0.35 : 0.55 + (dist / W) * 0.6, hgt: clamp(dist * 0.32, 30 * fox.s, H * 0.15) };
    fox.dir = tx > fox.x ? 1 : -1;
  }
  type Puff = { el: SVGElement; x: number; y: number; vx: number; vy: number; r: number; t: number };
  const puffs: Puff[] = [];
  function landPuff() {
    const els = Array.from(pick("puffs")?.children ?? []) as SVGElement[];
    els.forEach((el, i) => {
      const a = Math.PI + (i / (els.length - 1)) * Math.PI;
      puffs[i] = { el, x: fox.x, y: fox.y - 2, vx: Math.cos(a) * (40 + Math.random() * 50) * fox.s, vy: Math.sin(a) * (30 + Math.random() * 40) * fox.s, r: Math.random() * 6, t: 0 };
    });
  }
  function stepFox(dt: number) {
    const h = fox.hop;
    if (h) {
      h.t += dt / h.dur;
      const t = Math.min(1, h.t);
      let lift = 0;
      if (t < 0.16) {
        const u = t / 0.16;
        fox.sy = 1 - 0.2 * Math.sin((u * Math.PI) / 2);
        fox.sx = 1 + 0.12 * Math.sin((u * Math.PI) / 2);
      } else if (t < 0.86) {
        const u = (t - 0.16) / 0.7;
        const e = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
        fox.x = h.x0 + (h.x1 - h.x0) * e;
        fox.y = groundAt(fox.x);
        lift = Math.sin(u * Math.PI) * h.hgt;
        fox.sy = 1 + 0.14 * Math.cos(u * Math.PI);
        fox.sx = 1 - 0.08 * Math.cos(u * Math.PI);
      } else {
        const u = (t - 0.86) / 0.14;
        if (!h.landed) {
          h.landed = true;
          fox.x = h.x1;
          fox.y = groundAt(fox.x);
          landPuff();
        }
        fox.sy = 1 - 0.18 * Math.sin(u * Math.PI);
        fox.sx = 1 + 0.1 * Math.sin(u * Math.PI);
      }
      renderFox(lift);
      if (t >= 1) {
        fox.hop = null;
        fox.sx = fox.sy = 1;
        fox.fx = fox.x / W;
        renderFox(0);
      }
    }
    for (const p of puffs) {
      if (!p || p.t >= 1) continue;
      p.t += dt * 1.8;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 160 * dt;
      p.r += dt * 8;
      p.el.setAttribute("transform", `translate(${q(p.x)} ${q(p.y)}) rotate(${q(p.r * 40)}) scale(${(fox.s * 1.4).toFixed(2)})`);
      p.el.style.opacity = (1 - p.t).toFixed(2);
    }
  }

  /* ---------- falling sakura petals ---------- */

  const PETAL = "M0 -9C4.5 -8.5 6.5 -2 4.2 3.5C3 6.5 1.5 8.6 0 6.8C-1.5 8.6 -3 6.5 -4.2 3.5C-6.5 -2 -4.5 -8.5 0 -9Z";
  const petalCls = ["pt-a", "pt-b", "pt-c"];
  const petalsEl = pick("petals");
  type Petal = { el: HTMLElement; on: boolean; x: number; y: number; vx: number; vy: number; rot: number; vr: number; ph: number; sz: number; ambient: boolean };
  const petals: Petal[] = [];
  const rnd = (a: number, b: number) => a + (b - a) * Math.random();
  function makePetals() {
    let html = "";
    for (let i = 0; i < 22; i++) html += `<div class="petal"><svg viewBox="-10 -10 20 20" width="16" height="16"><path class="${petalCls[i % 3]}" d="${PETAL}"/></svg></div>`;
    petalsEl.innerHTML = html;
    Array.from(petalsEl.children).forEach((el, i) =>
      petals.push({ el: el as HTMLElement, on: false, x: 0, y: 0, vx: 0, vy: 0, rot: 0, vr: 0, ph: Math.random() * 6, sz: 1, ambient: i < (W < 640 ? 6 : 10) }),
    );
    petals.forEach((p) => {
      if (p.ambient) spawnPetal(p, Math.random() * W, Math.random() * H * 0.9);
      else p.el.style.opacity = "0";
    });
  }
  function spawnPetal(p: Petal, x: number, y: number, burst = false) {
    p.on = true;
    p.x = x;
    p.y = y;
    p.vx = burst ? rnd(-80, 80) : rnd(8, 26);
    p.vy = burst ? rnd(-70, -20) : rnd(16, 30);
    p.rot = Math.random() * 360;
    p.vr = rnd(-90, 90);
    p.sz = rnd(0.7, 1.3) * clamp(U / 9, 0.7, 1.4);
    p.el.style.opacity = "1";
  }
  function stepPetals(dt: number, t: number) {
    const slow = reduce ? 0.35 : 1;
    for (const p of petals) {
      if (!p.on) continue;
      p.vy += (26 - p.vy) * dt * 1.4;
      p.vx += (14 - p.vx) * dt * 0.8;
      p.x += (p.vx + Math.sin(t * 1.3 + p.ph) * 30) * dt * slow;
      p.y += p.vy * dt * slow;
      p.rot += p.vr * dt * slow;
      const flip = Math.sin(t * 2.1 + p.ph) * 62;
      p.el.style.transform = `translate3d(${q(p.x + Mg)}px,${q(p.y + Mg)}px,0) rotate(${q(p.rot)}deg) rotateY(${q(flip)}deg) scale(${p.sz.toFixed(2)})`;
      if (p.y > H + 30 || p.x > W + 40) {
        if (p.ambient) spawnPetal(p, rnd(-0.1, 0.9) * W, -30);
        else {
          p.on = false;
          p.el.style.opacity = "0";
        }
      }
    }
  }
  function petalBurst(cx: number, cy: number) {
    let n = 0;
    for (const p of petals) {
      if (!p.on && !p.ambient) {
        spawnPetal(p, cx, cy, true);
        if (++n >= 5) break;
      }
    }
  }

  /* ---------- kitsunebi (foxfire) at night, drifting motes by day ---------- */

  const fc = pick<HTMLCanvasElement>("flies");
  const fctx = fc.getContext("2d")!;
  let dpr = 1;
  type Fly = { x: number; y: number; a: number; sp: number; ph: number; bl: number; z: number };
  let flies: Fly[] = [];
  let nightAmt = 0;
  // Rain for the story's sun shower: straight streaks, drawn on the same canvas.
  type Drop = { x: number; y: number; v: number; l: number };
  let drops: Drop[] = [];
  let rainOn = false;
  let rainAmt = 0;
  let sprite: HTMLCanvasElement | null = null;
  function sizeFlies() {
    dpr = Math.min(2, window.devicePixelRatio || 1);
    fc.width = Math.round((W + 2 * Mg) * dpr);
    fc.height = Math.round((H + 2 * Mg) * dpr);
    fc.style.width = W + 2 * Mg + "px";
    fc.style.height = H + 2 * Mg + "px";
    const n = W < 640 ? 12 : 20;
    flies = [];
    drops = [];
    for (let i = 0; i < (W < 640 ? 70 : 140); i++) drops.push({ x: Math.random() * W * 1.2 - W * 0.1, y: Math.random() * H, v: rnd(520, 820), l: rnd(9, 17) * clamp(U / 10, 0.7, 1.3) });
    for (let i = 0; i < n; i++) flies.push({ x: Math.random() * W, y: H * (0.45 + Math.random() * 0.5), a: Math.random() * 6.28, sp: rnd(10, 22), ph: Math.random() * 6.28, bl: rnd(0.5, 1.2), z: rnd(0.6, 1.2) });
    if (!sprite) {
      sprite = document.createElement("canvas");
      sprite.width = sprite.height = 64;
      const g = sprite.getContext("2d")!;
      const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gr.addColorStop(0, "rgba(240,252,255,1)");
      gr.addColorStop(0.15, "rgba(176,226,255,.9)");
      gr.addColorStop(0.42, "rgba(118,176,255,.26)");
      gr.addColorStop(1, "rgba(100,150,255,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, 64, 64);
    }
  }
  const ptr = { x: -9999, y: -9999, t: 0 };
  function stepFlies(dt: number, t: number) {
    fctx.setTransform(dpr, 0, 0, dpr, Mg * dpr, Mg * dpr);
    fctx.clearRect(-Mg, -Mg, W + 2 * Mg, H + 2 * Mg);
    const na = nightAmt;
    for (const f of flies) {
      f.a += Math.sin(t * 0.7 + f.ph) * 1.6 * dt;
      let vx = Math.cos(f.a) * f.sp;
      let vy = Math.sin(f.a) * f.sp * 0.6;
      if (na > 0.5 && performance.now() - ptr.t < 2500) {
        const dx = ptr.x - f.x;
        const dy = ptr.y - f.y;
        const d = Math.hypot(dx, dy);
        if (d < W * 0.3 && d > 20) {
          vx += (dx / d) * 20;
          vy += (dy / d) * 20;
        }
      }
      const sp = reduce ? 0.4 : 1;
      f.x += vx * dt * sp;
      f.y += vy * dt * sp;
      if (f.x < -20) f.x = W + 20;
      if (f.x > W + 20) f.x = -20;
      if (f.y < H * 0.42) f.a = Math.PI / 2;
      if (f.y > H * 0.97) f.a = -Math.PI / 2;
      if (na > 0.02 && sprite) {
        const b = Math.max(0, Math.sin(t * f.bl * 1.6 + f.ph)) * 0.75 + 0.25;
        const s = (12 + b * 14) * f.z * clamp(U / 10, 0.7, 1.3);
        fctx.globalAlpha = na * b;
        fctx.drawImage(sprite, f.x - s, f.y - s, s * 2, s * 2);
      }
      if (na < 0.98) {
        fctx.globalAlpha = (1 - na) * 0.5;
        fctx.fillStyle = "#fff8e6";
        fctx.beginPath();
        fctx.arc(f.x, f.y, 1.2 * f.z, 0, 6.283);
        fctx.fill();
      }
    }
    if (rainAmt > 0.01) {
      const sp = reduce ? 0.3 : 1;
      fctx.globalAlpha = rainAmt;
      fctx.strokeStyle = nightAmt > 0.5 ? "rgba(200,210,255,.6)" : "rgba(96,118,140,.6)";
      fctx.lineWidth = 1.3;
      fctx.beginPath();
      for (const d of drops) {
        d.y += d.v * dt * sp;
        d.x += d.v * 0.16 * dt * sp;
        if (d.y > H + 20) {
          d.y = -20 - Math.random() * 40;
          d.x = Math.random() * W * 1.2 - W * 0.1;
        }
        fctx.moveTo(d.x, d.y);
        fctx.lineTo(d.x - d.l * 0.16, d.y - d.l);
      }
      fctx.stroke();
    }
    fctx.globalAlpha = 1;
  }

  /* ---------- parallax ---------- */

  let px = 0;
  let py = 0;
  let tx = 0;
  let ty = 0;
  let lastInput = -1e9;
  let drag: null | { x: number; y: number; tx: number; ty: number } = null;
  const depths = layerEls.map((el) => parseFloat(el.dataset.depth || "0"));
  function applyParallax() {
    for (let i = 0; i < layerEls.length; i++) {
      const f = Math.pow(depths[i] / 8, 1.15) * S;
      layerEls[i].style.transform = `translate3d(${q(-px * f)}px,${q(-py * f * 0.55)}px,0)`;
    }
  }
  function stepParallax(dt: number, t: number) {
    if (!reduce && performance.now() - lastInput > 3500 && !drag) {
      tx = Math.sin(t * 0.19) * 0.42;
      ty = Math.sin(t * 0.13 + 1) * 0.18;
    }
    const k = 1 - Math.exp(-dt * (reduce ? 9 : 3.4));
    px += (tx - px) * k;
    py += (ty - py) * k;
    applyParallax();
  }
  // Stage point -> the coordinates of a layer at `depth` (undo its parallax shift).
  const toLayer = (x: number, y: number, depth: number) => {
    const f = Math.pow(depth / 8, 1.15) * S;
    return [x + px * f, y + py * f * 0.55] as Pt;
  };

  /* ---------- word slips ---------- */

  const slip = pick("slip");
  let slipTimer = 0;
  let slipWord: WordId | null = null;
  let audio: HTMLAudioElement | null = null;
  function showWord(id: WordId, x: number, y: number) {
    const w = WORDS[id];
    slipWord = id;
    pick("slipJa").innerHTML = `<ruby>${w.ja}<rt>${w.ja === w.kana ? "" : w.kana}</rt></ruby>`;
    pick("slipRomaji").textContent = w.romaji;
    pick("slipEn").textContent = w.en;
    pick("slipNote").textContent = w.note;
    slip.dataset.tone = String(Object.keys(WORDS).indexOf(id) % 5);
    slip.classList.remove("on");
    slip.style.visibility = "hidden";
    slip.style.display = "flex";
    const sw = slip.offsetWidth;
    const sh = slip.offsetHeight;
    const left = clamp(x - sw / 2, 12, W - sw - 12);
    const top = y - sh - 22 < 12 ? clamp(y + 22, 12, H - sh - 12) : y - sh - 22;
    slip.style.left = q(left) + "px";
    slip.style.top = q(top) + "px";
    slip.style.visibility = "";
    void slip.offsetWidth;
    slip.classList.add("on");
    say(`${w.ja}, ${w.kana}, ${w.romaji}: ${w.en}. ${w.note}`);
    armSlipTimer();
  }
  function armSlipTimer() {
    clearTimeout(slipTimer);
    slipTimer = window.setTimeout(() => slip.classList.remove("on"), 5200);
  }
  slip.addEventListener("pointerenter", () => clearTimeout(slipTimer), sig);
  slip.addEventListener("pointerleave", armSlipTimer, sig);
  const onPlay = (e: Event) => {
    e.stopPropagation();
    if (!slipWord) return;
    audio?.pause();
    audio = new Audio(`/audio/japanese/kirie/${slipWord}.mp3`);
    audio.play().catch(() => {});
    armSlipTimer();
  };
  pick("slipPlay").addEventListener("click", onPlay, sig);
  slip.addEventListener("click", (e) => e.stopPropagation(), sig);
  slip.addEventListener("pointerdown", (e) => e.stopPropagation(), sig);

  /* ---------- the frame loop ---------- */

  let raf = 0;
  let last = performance.now();
  let clock = 0;
  function frame(now: number) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.05, (now - last) / 1000);
    last = now;
    clock += dt;
    const target = root.classList.contains("is-night") ? 1 : 0;
    nightAmt += (target - nightAmt) * (1 - Math.exp(-dt * 1.6));
    rainAmt += ((rainOn ? 1 : 0) - rainAmt) * (1 - Math.exp(-dt * 2.2));
    stepParallax(dt, clock);
    stepPetals(dt, clock);
    stepFox(dt);
    stepFlies(dt, clock);
    stepProcession(dt, clock);
  }
  const start = () => {
    if (!raf && !disposed) {
      last = performance.now();
      raf = requestAnimationFrame(frame);
    }
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    raf = 0;
  };
  const onVisibility = () => (document.hidden ? stop() : start());
  document.addEventListener("visibilitychange", onVisibility, sig);

  /* ---------- input ---------- */

  const local = (e: { clientX: number; clientY: number }) => {
    const r = stage.getBoundingClientRect();
    return [e.clientX - r.left, e.clientY - r.top] as Pt;
  };
  stage.addEventListener("pointermove", (e) => {
    const now = performance.now();
    const [x, y] = local(e);
    if (e.pointerType === "mouse" && !drag) {
      tx = clamp((x / W - 0.5) * 2, -1, 1);
      ty = clamp((y / H - 0.5) * 2, -1, 1);
    } else if (drag) {
      tx = clamp(drag.tx + (drag.x - e.clientX) / (W * 0.35), -1, 1);
      ty = clamp(drag.ty + (drag.y - e.clientY) / (H * 0.35), -1, 1);
    }
    lastInput = now;
    const [lx, ly] = toLayer(x, y, 7.4);
    ptr.x = lx;
    ptr.y = ly;
    ptr.t = now;
  }, sig);
  stage.addEventListener("pointerdown", (e) => {
    lastInput = performance.now();
    if (e.pointerType !== "mouse") drag = { x: e.clientX, y: e.clientY, tx, ty };
  }, sig);
  const endDrag = () => {
    drag = null;
  };
  stage.addEventListener("pointerup", endDrag, sig);
  stage.addEventListener("pointercancel", endDrag, sig);
  stage.addEventListener("click", (e) => {
    if (e.target === foxBtn) return;
    const [x, y] = local(e);
    const [lx, ly] = toLayer(x, y, 7.7);
    petalBurst(lx, ly);
    const t = e.target as Element;
    const w = t.closest?.("[data-w]")?.getAttribute("data-w");
    if (tapHandler) {
      tapHandler(t.closest?.("[data-cue]")?.getAttribute("data-cue") ?? w ?? "");
      hideHint();
      return;
    }
    if (isWordId(w)) {
      if (w === "fox") hop();
      showWord(w, x, y);
    }
    hideHint();
  }, sig);
  foxBtn.addEventListener("click", (e) => {
    e.stopPropagation();
    if (tapHandler) return tapHandler("fox");
    // In a story the fox stands where the narration put it.
    if (!storyMode) hop();
    const [x, y] = local(e);
    showWord("fox", x || fox.x, y || fox.y - 60 * fox.s);
    hideHint();
  }, sig);

  const toggle = pick<HTMLButtonElement>("toggle");
  const toggleLabel = pick("toggleLabel");
  function setNight(on: boolean, announce = true, persist = true) {
    root.classList.toggle("is-night", on);
    toggle.setAttribute("aria-pressed", String(on));
    toggle.setAttribute("aria-label", on ? "Switch to day" : "Switch to night");
    toggleLabel.innerHTML = on ? '<span lang="ja">夜</span> Night' : '<span lang="ja">昼</span> Day';
    if (announce)
      say(on ? "Night falls. Lanterns glow, foxfire drifts, and on the far hills a line of lights walks: a fox's wedding, 狐の嫁入り." : "Morning returns to the shrine.");
    if (!persist) return;
    try {
      localStorage.setItem(NIGHT_KEY, on ? "1" : "0");
    } catch {
      /* storage blocked */
    }
  }
  toggle.addEventListener("click", () => {
    setNight(!root.classList.contains("is-night"));
  }, sig);

  pick("recut").addEventListener("click", () => {
    seed = (Math.random() * 1e9) | 0;
    build();
    if (!reduce) {
      layerEls.forEach((el) => {
        if (el.classList.contains("place")) {
          el.classList.remove("place");
          void el.offsetWidth;
          el.classList.add("place");
        }
      });
    }
    slip.classList.remove("on");
    say("The scene has been recut.");
  }, sig);

  const onKey = (e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (t.closest?.("input,textarea,select,[contenteditable]")) return;
    if (t.closest?.("button") && (e.key === " " || e.key === "Enter")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // A story owns the time of day, the fox and the arrow keys (card to card).
    if (storyMode && /^([nNfF]|ArrowLeft|ArrowRight)$/.test(e.key)) return;
    lastInput = performance.now();
    switch (e.key) {
      case "ArrowLeft":
        tx = clamp(tx - 0.25, -1, 1);
        break;
      case "ArrowRight":
        tx = clamp(tx + 0.25, -1, 1);
        break;
      case "ArrowUp":
        ty = clamp(ty - 0.25, -1, 1);
        break;
      case "ArrowDown":
        ty = clamp(ty + 0.25, -1, 1);
        break;
      case "n":
      case "N":
        setNight(!root.classList.contains("is-night"));
        break;
      case "f":
      case "F":
        hop();
        break;
      default:
        return;
    }
    e.preventDefault();
  };
  window.addEventListener("keydown", onKey, sig);

  const hint = pick("hint");
  let hintTimer = 0;
  function hideHint() {
    clearTimeout(hintTimer);
    hintTimer = window.setTimeout(() => hint.classList.add("gone"), 2600);
  }
  if (matchMedia("(hover: none)").matches) pick("hintText").innerHTML = "Drag to look around · <b>tap anything</b> for its Japanese name";

  const onReduce = (e: MediaQueryListEvent) => {
    reduce = e.matches;
  };
  reduceMQ.addEventListener("change", onReduce, sig);

  let rT = 0;
  let lastSize = "";
  const ro = new ResizeObserver(() => {
    const size = `${stage.clientWidth}x${stage.clientHeight}`;
    if (size === lastSize) return;
    const first = lastSize === "";
    lastSize = size;
    if (first) return;
    clearTimeout(rT);
    rT = window.setTimeout(() => {
      build();
      applyParallax();
    }, 120);
  });

  /* ---------- paper grain, made once from noise ---------- */

  function makeGrain() {
    const c = document.createElement("canvas");
    c.width = c.height = 160;
    const g = c.getContext("2d")!;
    const id = g.createImageData(160, 160);
    const d = id.data;
    for (let i = 0; i < d.length; i += 4) {
      const n = Math.random();
      if (n < 0.5) {
        d[i] = 74;
        d[i + 1] = 52;
        d[i + 2] = 30;
        d[i + 3] = (0.5 - n) * 46;
      } else {
        d[i] = 255;
        d[i + 1] = 251;
        d[i + 2] = 240;
        d[i + 3] = (n - 0.5) * 40;
      }
    }
    g.putImageData(id, 0, 0);
    // washi fibres: long, curling strands
    for (let k = 0; k < 110; k++) {
      g.strokeStyle = k % 3 ? "rgba(255,252,242,.22)" : "rgba(96,66,36,.12)";
      g.lineWidth = 0.6;
      g.beginPath();
      const x = Math.random() * 160;
      const y = Math.random() * 160;
      const a = Math.random() * 6.28;
      const l = 6 + Math.random() * 18;
      g.moveTo(x, y);
      g.quadraticCurveTo(x + Math.cos(a + 0.7) * l * 0.5, y + Math.sin(a + 0.7) * l * 0.5, x + Math.cos(a) * l, y + Math.sin(a) * l);
      g.stroke();
    }
    return c.toDataURL();
  }
  try {
    pick("grainImg").setAttribute("href", makeGrain());
  } catch {
    /* canvas blocked */
  }

  /* ---------- go ---------- */

  let startNight: boolean | null = null;
  try {
    const v = localStorage.getItem(NIGHT_KEY);
    if (v !== null) startNight = v === "1";
  } catch {
    /* storage blocked */
  }
  // First visit follows the site theme: dark mode opens on the night scene.
  if (startNight === null) startNight = !!root.closest(".dark");
  setNight(startNight, false);
  nightAmt = startNight ? 1 : 0;
  build();
  makePetals();
  applyParallax();
  lastSize = `${stage.clientWidth}x${stage.clientHeight}`;
  ro.observe(stage);
  start();

  /* ---------- the story interface ---------- */

  const cueEl = document.createElement("div");
  cueEl.className = "kr-cue";
  cueEl.setAttribute("aria-hidden", "true");
  stage.appendChild(cueEl);
  function cue(key: string) {
    let els = Array.from(stage.querySelectorAll(`[data-cue="${key}"]`));
    if (!els.length) els = Array.from(stage.querySelectorAll(`[data-w="${key}"]`));
    const sr = stage.getBoundingClientRect();
    let x0 = Infinity;
    let y0 = Infinity;
    let x1 = -Infinity;
    let y1 = -Infinity;
    for (const el of els) {
      const r = el.getBoundingClientRect();
      if (!r.width || r.bottom < sr.top || r.top > sr.bottom) continue;
      x0 = Math.min(x0, r.left);
      y0 = Math.min(y0, r.top);
      x1 = Math.max(x1, r.right);
      y1 = Math.max(y1, r.bottom);
    }
    if (x0 === Infinity) return;
    const d = clamp(Math.max(x1 - x0, y1 - y0) * 1.15, 48, Math.min(W, H) * 0.5);
    cueEl.style.width = cueEl.style.height = q(d) + "px";
    cueEl.style.left = q((x0 + x1) / 2 - sr.left - d / 2) + "px";
    cueEl.style.top = q((y0 + y1) / 2 - sr.top - d / 2) + "px";
    cueEl.classList.remove("on");
    void cueEl.offsetWidth;
    cueEl.classList.add("on");
  }

  const api: DioramaApi = {
    setStory(on) {
      storyMode = on;
      slip.classList.remove("on");
      if (on) return;
      tapHandler = null;
      rainOn = false;
      cueEl.classList.remove("on");
      if (foxSpot === "away") hopTo(spotX.center);
      foxSpot = null;
    },
    setNight: (on) => setNight(on, false, false),
    isNight: () => root.classList.contains("is-night"),
    setRain(on) {
      rainOn = on;
    },
    foxTo(spot, instant = false) {
      foxSpot = spot;
      if (instant) {
        fox.hop = null;
        fox.sx = fox.sy = 1;
        placeFox(spotX[spot]);
        fox.fx = fox.x / W;
      } else hopTo(spotX[spot]);
    },
    cue,
    onTap(fn) {
      tapHandler = fn;
      if (fn) slip.classList.remove("on");
    },
  };

  const destroy = () => {
    disposed = true;
    stop();
    ro.disconnect();
    clearTimeout(rT);
    clearTimeout(hintTimer);
    clearTimeout(slipTimer);
    audio?.pause();
    ac.abort();
    cueEl.remove();
  };
  return { destroy, api };
}
