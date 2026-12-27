// Handwriting stroke matching against KanjiVG stroke templates.
//
// Templates and user input are compared in KVG "template space" (0..viewSize,
// viewSize = 109 for KanjiVG). The caller maps canvas pixels into template
// space before calling matchStroke.

export interface Point {
  x: number;
  y: number;
}

export type StrokeVerdict = "correct" | "wrong-direction" | "wrong-stroke" | "no-match";

export interface MatchResult {
  verdict: StrokeVerdict;
  /** 0..1 similarity to the expected stroke (only meaningful for "correct") */
  score: number;
  /** For "wrong-stroke": index of the template stroke the drawing resembles */
  matchedIndex?: number;
}

export const KVG_VIEW_SIZE = 109;

/** Number of points each stroke (template and user) is resampled to. */
const SAMPLES = 24;

/** Base acceptance threshold: mean point distance as a fraction of viewSize. */
const ACCEPT_THRESHOLD = 0.14;

export function polylineLength(points: Point[]): number {
  let len = 0;
  for (let i = 1; i < points.length; i++) {
    len += Math.hypot(points[i].x - points[i - 1].x, points[i].y - points[i - 1].y);
  }
  return len;
}

/** Resample a polyline to n points spaced uniformly by arc length. */
export function resample(points: Point[], n: number): Point[] {
  if (points.length === 0) return [];
  if (points.length === 1) return Array(n).fill(points[0]);

  const total = polylineLength(points);
  if (total === 0) return Array(n).fill(points[0]);

  const step = total / (n - 1);
  const out: Point[] = [points[0]];
  let distSoFar = 0;
  let i = 1;
  let prev = points[0];

  while (out.length < n - 1 && i < points.length) {
    const seg = Math.hypot(points[i].x - prev.x, points[i].y - prev.y);
    if (distSoFar + seg >= step * out.length) {
      const t = (step * out.length - distSoFar) / seg;
      const p = {
        x: prev.x + t * (points[i].x - prev.x),
        y: prev.y + t * (points[i].y - prev.y),
      };
      out.push(p);
      // Continue from the interpolated point without consuming points[i]
      prev = p;
      distSoFar = step * (out.length - 1);
    } else {
      distSoFar += seg;
      prev = points[i];
      i++;
    }
  }
  while (out.length < n) out.push(points[points.length - 1]);
  return out;
}

export interface TemplateStroke {
  points: Point[];
  /** True SVG path length (in template units) - used for dash animations. */
  length: number;
}

/**
 * Sample template points from KVG path strings. Requires DOM (creates a
 * hidden SVG); results should be cached per character by the caller.
 */
export function sampleTemplateStrokes(
  pathData: string[],
  viewSize: number = KVG_VIEW_SIZE,
  samples: number = SAMPLES,
): TemplateStroke[] {
  const svgns = "http://www.w3.org/2000/svg";
  const svg = document.createElementNS(svgns, "svg");
  svg.setAttribute("width", String(viewSize));
  svg.setAttribute("height", String(viewSize));
  svg.setAttribute("viewBox", `0 0 ${viewSize} ${viewSize}`);
  svg.style.position = "absolute";
  svg.style.left = "-9999px";
  svg.style.visibility = "hidden";
  document.body.appendChild(svg);

  const paths = pathData.map((d) => {
    const p = document.createElementNS(svgns, "path");
    p.setAttribute("d", d);
    p.setAttribute("fill", "none");
    svg.appendChild(p);
    return p;
  });

  // Force one layout pass, then read all lengths/points in batch
  svg.getBoundingClientRect();

  const result: TemplateStroke[] = paths.map((p) => {
    let len = 0;
    try {
      len = p.getTotalLength();
    } catch {
      /* ignore */
    }
    if (!len || !isFinite(len)) return { points: [], length: 0 };
    const pts: Point[] = [];
    for (let i = 0; i < samples; i++) {
      const pt = p.getPointAtLength((len * i) / (samples - 1));
      pts.push({ x: pt.x, y: pt.y });
    }
    return { points: pts, length: len };
  });

  document.body.removeChild(svg);
  return result;
}

function meanDistance(a: Point[], b: Point[]): number {
  const n = Math.min(a.length, b.length);
  if (n === 0) return Infinity;
  let sum = 0;
  for (let i = 0; i < n; i++) {
    sum += Math.hypot(a[i].x - b[i].x, a[i].y - b[i].y);
  }
  return sum / n;
}

function reversed(points: Point[]): Point[] {
  return [...points].reverse();
}

/** Distance (normalized by viewSize) between a user stroke and one template. */
function strokeDistance(user: Point[], template: Point[], viewSize: number) {
  const fwd = meanDistance(user, template) / viewSize;
  const rev = meanDistance(user, reversed(template)) / viewSize;
  return { fwd, rev };
}

/**
 * Match a user-drawn stroke against the expected template stroke.
 *
 * @param userPoints raw user polyline in template space
 * @param templates  sampled template strokes (from sampleTemplateStrokes)
 * @param expectedIndex index of the stroke the user should draw next
 * @param remainingIndices template indices not yet drawn (for wrong-order detection)
 * @param tolerance  1 = normal (pen/mouse); >1 = more lenient (finger)
 */
export function matchStroke(
  userPoints: Point[],
  templates: Point[][],
  expectedIndex: number,
  remainingIndices: number[],
  viewSize: number = KVG_VIEW_SIZE,
  tolerance: number = 1,
): MatchResult {
  const expected = templates[expectedIndex];
  if (!expected || expected.length === 0 || userPoints.length < 2) {
    return { verdict: "no-match", score: 0 };
  }

  const user = resample(userPoints, expected.length);
  const accept = ACCEPT_THRESHOLD * tolerance;

  // Length sanity: a dot for a long stroke (or vice versa) is never a match
  const userLen = polylineLength(userPoints);
  const tmplLen = polylineLength(expected);
  const lengthRatio = tmplLen > 0 ? userLen / tmplLen : 0;

  const { fwd, rev } = strokeDistance(user, expected, viewSize);

  // Drawn backwards: shape fits far better when the template is reversed
  if (rev <= accept && rev < fwd * 0.7) {
    return { verdict: "wrong-direction", score: 0 };
  }

  if (fwd <= accept && lengthRatio > 0.4 && lengthRatio < 2.4) {
    return { verdict: "correct", score: Math.max(0, Math.min(1, 1 - fwd / accept)) };
  }

  // Check whether the drawing matches a *different* remaining stroke better
  let bestIdx = -1;
  let bestDist = Infinity;
  for (const idx of remainingIndices) {
    if (idx === expectedIndex) continue;
    const tmpl = templates[idx];
    if (!tmpl || tmpl.length === 0) continue;
    const u = resample(userPoints, tmpl.length);
    const { fwd: d } = strokeDistance(u, tmpl, viewSize);
    if (d < bestDist) {
      bestDist = d;
      bestIdx = idx;
    }
  }
  if (bestIdx >= 0 && bestDist <= accept && bestDist < fwd * 0.75) {
    return { verdict: "wrong-stroke", score: 0, matchedIndex: bestIdx };
  }

  return { verdict: "no-match", score: 0 };
}
