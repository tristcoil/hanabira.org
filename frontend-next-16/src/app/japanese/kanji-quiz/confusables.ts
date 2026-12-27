// Visual-similarity ranking between kanji. Primary source: the KanjiVG
// neighbour table (src/data/kanjiSimilarity.json, built by
// scripts/confusables/kanji_similarity.py - stroke-bitmap overlap, stroke-type
// sequence, shared components). Fallback for kanji the table can't fill from
// the pool: the kanjidic heuristic below (shared classical radical,
// stroke-count proximity, shared on'yomi).
// Deterministic scoring is memoized per (pool, target): the JLPT-drills 表記
// generator ranks EVERY word of a level against all ~2,200 kanji, and the
// un-cached version blocked the main thread for 10+ seconds at N3.

import { KanjiInfo, kataToHira, visualNeighboursOf } from "./kanjiData";

// Short glosses ("sun", "day", "end", "un-") matter for overlap detection, but
// pure function words do not.
const MEANING_STOPWORDS = new Set([
  "the", "of", "a", "an", "and", "to", "in", "on", "at", "or", "be", "is",
  "no", "not", "for", "out", "off", "up", "by", "as", "so", "eg", "ie",
]);

const tokenCache = new WeakMap<KanjiInfo, Set<string>>();
function meaningTokens(k: KanjiInfo): Set<string> {
  let t = tokenCache.get(k);
  if (!t) {
    t = new Set(
      k.meanings
        .flatMap((m) => m.toLowerCase().split(/[^a-z]+/))
        .filter((tok) => tok.length >= 2 && !MEANING_STOPWORDS.has(tok))
    );
    tokenCache.set(k, t);
  }
  return t;
}

const onCache = new WeakMap<KanjiInfo, Set<string>>();
function onSet(k: KanjiInfo): Set<string> {
  let t = onCache.get(k);
  if (!t) {
    t = new Set(k.onReadings.map(kataToHira));
    onCache.set(k, t);
  }
  return t;
}

function similarity(target: KanjiInfo, cand: KanjiInfo): number {
  let score = 0;
  if (cand.radicals.some((r) => target.radicals.includes(r))) score += 3;
  if (target.strokeCount != null && cand.strokeCount != null) {
    const diff = Math.abs(target.strokeCount - cand.strokeCount);
    if (diff === 0) score += 2;
    else if (diff === 1) score += 1.5;
    else if (diff === 2) score += 1;
    else if (diff <= 4) score += 0.5;
  }
  const targetOn = onSet(target);
  for (const r of onSet(cand)) {
    if (targetOn.has(r)) {
      score += 1.5;
      break;
    }
  }
  if (target.grade && cand.grade === target.grade) score += 0.25;
  return score;
}

/** True when two kanji share an English meaning (would make both choices right). */
export function meaningsOverlap(a: KanjiInfo, b: KanjiInfo): boolean {
  const ta = meaningTokens(a);
  for (const t of meaningTokens(b)) if (ta.has(t)) return true;
  return false;
}

// Deterministic shortlist memo: keyed by pool identity, then target literal.
const shortlistCache = new WeakMap<KanjiInfo[], Map<string, KanjiInfo[]>>();

const poolIndexCache = new WeakMap<KanjiInfo[], Map<string, KanjiInfo>>();
function poolIndex(pool: KanjiInfo[]): Map<string, KanjiInfo> {
  let idx = poolIndexCache.get(pool);
  if (!idx) {
    idx = new Map(pool.map((k) => [k.literal, k]));
    poolIndexCache.set(pool, idx);
  }
  return idx;
}

function shortlistFor(target: KanjiInfo, pool: KanjiInfo[]): KanjiInfo[] {
  let byLiteral = shortlistCache.get(pool);
  if (!byLiteral) {
    byLiteral = new Map();
    shortlistCache.set(pool, byLiteral);
  }
  const hit = byLiteral.get(target.literal);
  if (hit) return hit;
  const top: KanjiInfo[] = [];
  const idx = poolIndex(pool);
  for (const ch of visualNeighboursOf(target.literal)) {
    const cand = idx.get(ch);
    if (cand && cand.literal !== target.literal && !meaningsOverlap(target, cand)) top.push(cand);
  }
  const scored: { k: KanjiInfo; score: number }[] = [];
  for (const cand of pool) {
    if (cand.literal === target.literal || top.includes(cand)) continue;
    if (meaningsOverlap(target, cand)) continue;
    const score = similarity(target, cand);
    if (score > 0) scored.push({ k: cand, score });
  }
  scored.sort((a, b) => b.score - a.score);
  for (const s of scored) {
    if (top.length >= 16) break;
    top.push(s.k);
  }
  byLiteral.set(target.literal, top);
  return top;
}

/**
 * Top visually-confusable kanji for `target`, excluding meaning overlaps.
 * Picks randomly among the best-ranked candidates for round-to-round variety;
 * the window stays tight so visual neighbours aren't diluted by the fallback.
 */
export function confusablesFor(
  target: KanjiInfo,
  pool: KanjiInfo[],
  n: number
): KanjiInfo[] {
  const top = shortlistFor(target, pool).slice(0, Math.max(n + 3, 6));
  // Fisher–Yates on the shortlist, then take n.
  for (let i = top.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [top[i], top[j]] = [top[j], top[i]];
  }
  return top.slice(0, n);
}
