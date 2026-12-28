// Build + validate the Mix-ups registry (docs/CONFUSABLES_PLAN.md §4-5).
//
//   npx tsx scripts/confusables/build-mixups.mts          write generated files
//   npx tsx scripts/confusables/build-mixups.mts --check  validate only (CI: npm run validate:mixups)
//   npx tsx scripts/confusables/build-mixups.mts --sheet out.html   stroke-diff contact sheet for review
//   npx tsx scripts/confusables/build-mixups.mts --list-sentences out.json   sentences for
//       scripts/confusables/generate-mixup-audio.py (gTTS)
//
// Everything a learner reads that can be looked up is looked up here, never
// hand-typed: example kana/gloss/audio (Tanos corpus), kanji readings
// (kanjidic), levels ("when the trap opens"), KanjiVG strokes and the
// differing-stroke indices behind the diff overlay. Word families (音 訓 読)
// add Kanjium pitch, and every furigana reading in their sentences must be
// confirmed by Kanjium, the corpus or kanjidic - ichiran is not required.

import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { MIXUP_IMAGES } from "../../src/data/mixups/images";
import { KANJI_MIXUPS } from "../../src/data/mixups/kanji";
import { SOUND_MIXUPS } from "../../src/data/mixups/sound";
import { bareKanji, kanaOf, rubyRuns, stripRuby, surfaceSpan } from "../../src/features/mixups/ruby";
import type { MixupGenerated, MixupGroup, MixupLevel, MixupWord } from "../../src/data/mixups/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const CORPUS_DIR = path.resolve(FRONTEND, "..", "backend", "express", "json_data");
const KVG_DIR = path.resolve(FRONTEND, "..", "backend", "dictionary", "kvg-kanji");
const KANJIDIC = path.join(FRONTEND, "src", "data", "kanjiDataComplete.json");
const OUT_GENERATED = path.join(FRONTEND, "src", "data", "mixups", "generated.json");
const OUT_STROKES = path.join(FRONTEND, "src", "data", "mixups", "strokes.json");
const OUT_PAIRS = path.join(FRONTEND, "src", "data", "mixups", "pairs.json");
const ACCENTS = path.resolve(FRONTEND, "..", "backend", "dictionary", "pitch", "accents.txt");
const AUDIO_DIR = path.join(FRONTEND, "public", "audio", "mixups");
const PITCH_GATE = path.join(FRONTEND, "src", "data", "mixups", "pitch-gate.json");

const LEVELS: MixupLevel[] = ["N5", "N4", "N3", "N2", "N1"];
const rank = (l: MixupLevel) => LEVELS.indexOf(l);
const KANJI_RE = /[一-龯㐀-䶿々]/;

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const sheetIdx = args.indexOf("--sheet");
const SHEET = sheetIdx >= 0 ? args[sheetIdx + 1] : null;
//   --tells out.html [slug,slug]   every tap-the-stroke question (or those groups'): target with its telling strokes, then who it rules out
const tellsIdx = args.indexOf("--tells");
const TELLS_SHEET = tellsIdx >= 0 ? args[tellsIdx + 1] : null;
const TELLS_ONLY = tellsIdx >= 0 && args[tellsIdx + 2] && !args[tellsIdx + 2].startsWith("--") ? new Set(args[tellsIdx + 2].split(",")) : null;
const listIdx = args.indexOf("--list-sentences");
const LIST_SENTENCES = listIdx >= 0 ? args[listIdx + 1] : null;

const errors: string[] = [];
const fail = (msg: string) => errors.push(msg);

const GROUPS: MixupGroup[] = [...KANJI_MIXUPS, ...SOUND_MIXUPS];
const WORD_FAMILIES = new Set(["homophone", "dojikun", "dokei", "minimal", "tadoushi"]);

/** Katakana → hiragana (ー kept), so ちず and チーズ compare as ちず / ちーず. */
const toHiragana = (kana: string) => kana.replace(/[\u30a1-\u30f6]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Character edit distance - listening pairs must differ by exactly one sound. */
function editDistance(a: string, b: string): number {
  const A = [...toHiragana(a)];
  const B = [...toHiragana(b)];
  const d = Array.from({ length: A.length + 1 }, (_, i) => [i, ...new Array<number>(B.length).fill(0)]);
  for (let j = 1; j <= B.length; j++) d[0][j] = j;
  for (let i = 1; i <= A.length; i++)
    for (let j = 1; j <= B.length; j++)
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (A[i - 1] === B[j - 1] ? 0 : 1));
  return d[A.length][B.length];
}
const moraCount = (kana: string) => [...kana].filter((c) => !"ゃゅょャュョぁぃぅぇぉァィゥェォ".includes(c)).length;

// ---- Corpus ------------------------------------------------------------------

interface RawWord {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio?: string;
}

const corpus = new Map<string, MixupWord>();
/** "word|kana" → earliest level, for every corpus entry (not just the best one per word) */
const corpusReading = new Map<string, MixupLevel>();
/** kana → earliest level of any corpus word read that way (for kana-only members: おばさん is filed as 叔母さん) */
const corpusKana = new Map<string, MixupLevel>();
const firstLevelOfKanji = new Map<string, MixupLevel>();
// Entries like "けいけん・する" or "かねもち/おかねもち" are the corpus's
// verb/variant notations - a clean entry for the same word wins over them.
const cleanKana = (k: string) => !/[・/()（）\s]/.test(k);
for (const level of LEVELS) {
  const file = path.join(CORPUS_DIR, `wordsTanos_openai_JLPT_${level}_tanos_vocab_list.json`);
  for (const w of JSON.parse(fs.readFileSync(file, "utf8")) as RawWord[]) {
    const word = w.vocabulary_original;
    const rk = `${word}|${w.vocabulary_simplified}`;
    if (!corpusReading.has(rk)) corpusReading.set(rk, level);
    if (!corpusKana.has(w.vocabulary_simplified)) corpusKana.set(w.vocabulary_simplified, level);
    for (const ch of word) {
      if (KANJI_RE.test(ch) && !firstLevelOfKanji.has(ch)) firstLevelOfKanji.set(ch, level);
    }
    const prev = corpus.get(word);
    const audioPath = w.vocabulary_audio && fs.existsSync(path.join(FRONTEND, "public", w.vocabulary_audio))
      ? w.vocabulary_audio
      : undefined;
    const entry: MixupWord = {
      word,
      kana: w.vocabulary_simplified,
      english: w.vocabulary_english.replace(/\s+/g, " ").trim(),
      ...(audioPath ? { audio: audioPath } : {}),
      level,
    };
    if (!prev || (!cleanKana(prev.kana) && cleanKana(entry.kana))) corpus.set(word, entry);
  }
}

// ---- kanjidic ----------------------------------------------------------------

interface RawKanji {
  literal: string;
  readings: { type: string; value: string }[];
  jlptLevelTanos: string;
}
const kanjidic = new Map<string, RawKanji>();
for (const k of JSON.parse(fs.readFileSync(KANJIDIC, "utf8")) as RawKanji[]) kanjidic.set(k.literal, k);

function kanjiLevel(ch: string): MixupLevel | null {
  const dic = kanjidic.get(ch)?.jlptLevelTanos as MixupLevel | undefined;
  const fromWords = firstLevelOfKanji.get(ch);
  const cands = [dic, fromWords].filter((l): l is MixupLevel => !!l && LEVELS.includes(l));
  if (!cands.length) return null;
  return cands.reduce((a, b) => (rank(a) <= rank(b) ? a : b));
}

function readingsOf(ch: string) {
  const r = kanjidic.get(ch)?.readings ?? [];
  const uniq = (xs: string[]) => [...new Set(xs)];
  return {
    on: uniq(r.filter((x) => x.type === "ja_on").map((x) => x.value)).slice(0, 3),
    kun: uniq(
      r
        .filter((x) => x.type === "ja_kun" && !x.value.startsWith("-"))
        // kanjidic marks okurigana with a dot: "ま.だ" → "ま(だ)"
        .map((x) => x.value.replace(/-/g, "").replace(/\.(.+)$/, "($1)"))
    ).slice(0, 3),
  };
}

// ---- Readings: Kanjium + kanjidic, for word members and furigana ---------------

const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));

/** Kanjium: word → kana → accent string ("2", "0,2", "(副)1,(形動)0") */
const accents = new Map<string, Map<string, string>>();
for (const line of fs.readFileSync(ACCENTS, "utf8").split("\n")) {
  const [word, kana, acc] = line.split("\t");
  if (!word || !acc) continue;
  const k = kana || word;
  if (!accents.has(word)) accents.set(word, new Map());
  accents.get(word)!.set(k, acc.trim());
}

/** Every reading Kanjium knows - kana-only words (おばさん) are filed under a kanji headword (伯母さん). */
const allKanjiumReadings = new Set<string>();
for (const readings of accents.values()) for (const k of readings.keys()) allKanjiumReadings.add(k);

const knownReading = (word: string, kana: string) =>
  accents.get(word)?.has(kana) ||
  corpusReading.has(`${word}|${kana}`) ||
  (word === kana && allKanjiumReadings.has(kana));

// Full KANJIDIC2 (13k kanji) - the bundled src/data subset trims readings
// (it has no わ for 分), so furigana checks use the complete dictionary.
const KANJIDIC_FULL = path.resolve(FRONTEND, "..", "backend", "dictionary", "kanjidic", "kanjidic2.json");
type RawReading = { "@r_type": string; "#text": string };
const fullReadings = new Map<string, RawReading[]>();
{
  const asList = <T,>(x: T | T[] | undefined): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
  const doc = JSON.parse(fs.readFileSync(KANJIDIC_FULL, "utf8")) as {
    kanjidic2: { character: { literal: string; reading_meaning?: { rmgroup?: unknown } }[] };
  };
  for (const c of doc.kanjidic2.character) {
    const groups = asList(c.reading_meaning?.rmgroup as { reading?: RawReading | RawReading[] } | undefined);
    fullReadings.set(c.literal, groups.flatMap((g) => asList(g.reading)));
  }
}

/** One kanji's readings in hiragana: on, full kun, and kun stems before okurigana. */
function kanjiReadings(ch: string): Set<string> {
  const out = new Set<string>();
  const add = (type: string, value: string) => {
    if (type === "ja_on") out.add(toHira(value));
    if (type === "ja_kun") {
      const v = value.replace(/-/g, "");
      out.add(v.replace(".", ""));
      out.add(v.split(".")[0]);
    }
  };
  for (const r of kanjidic.get(ch)?.readings ?? []) add(r.type, r.value);
  for (const r of fullReadings.get(ch) ?? []) add(r["@r_type"], r["#text"]);
  return out;
}

/**
 * Okurigana evidence: 分[わ] is right when Kanjium lists a word 分+kana read
 * わ+the same kana (分かる/わかる) - the dictionary spells out the stem.
 */
const stemsByKanjiRun = new Map<string, Set<string>>();
for (const [word, readings] of accents) {
  const m = word.match(/^([一-龯㐀-䶿々]+)([ぁ-ゖ]+)$/);
  if (!m) continue;
  for (const kana of readings.keys()) {
    if (kana.endsWith(m[2]) && kana.length > m[2].length) {
      const stem = kana.slice(0, kana.length - m[2].length);
      if (!stemsByKanjiRun.has(m[1])) stemsByKanjiRun.set(m[1], new Set());
      stemsByKanjiRun.get(m[1])!.add(stem);
    }
  }
}

const VOICE: Record<string, string> = Object.fromEntries(
  [..."かきくけこさしすせそたちつてとはひふへほ"].map((c, i) => [c, "がぎぐげござじずぜぞだぢづでどばびぶべぼ"[i]])
);
const SEMI: Record<string, string> = Object.fromEntries([..."はひふへほ"].map((c, i) => [c, "ぱぴぷぺぽ"[i]]));

/** Sound-change variants inside compounds: rendaku (か→が, は→ぱ) and a closing っ (がく→がっ). */
function variants(r: string): string[] {
  const out = [r];
  if (VOICE[r[0]]) out.push(VOICE[r[0]] + r.slice(1));
  if (SEMI[r[0]]) out.push(SEMI[r[0]] + r.slice(1));
  if (r.length >= 2) {
    for (const v of [...out]) out.push(v.slice(0, -1) + "っ");
  }
  return out;
}

/**
 * Is `reading` right for this kanji run? Accepted when Kanjium or the corpus
 * knows the pair, or when it splits into per-kanji kanjidic readings (with
 * rendaku / っ), so ordinary compounds pass and typos do not.
 */
function verifyRun(run: string, reading: string): boolean {
  if (knownReading(run, reading)) return true;
  if (stemsByKanjiRun.get(run)?.has(reading)) return true;
  const chars = [...run];
  const opts = chars.map((ch, i) =>
    ch === "々" && i > 0 ? [...kanjiReadings(chars[i - 1])].flatMap(variants) : [...kanjiReadings(ch)].flatMap(variants)
  );
  const memo = new Map<string, boolean>();
  const go = (i: number, rest: string): boolean => {
    if (i === chars.length) return rest === "";
    const key = `${i}|${rest}`;
    if (memo.has(key)) return memo.get(key)!;
    const ok = opts[i].some((r) => r && rest.startsWith(r) && go(i + 1, rest.slice(r.length)));
    memo.set(key, ok);
    return ok;
  };
  return go(0, reading);
}

const accentNumbers = (raw: string) => new Set(raw.split(",").map((p) => Number(p.replace(/\([^)]*\)/g, "").trim())).filter((n) => !Number.isNaN(n)));

const clipName = (plain: string) => crypto.createHash("sha1").update(plain, "utf8").digest("hex").slice(0, 16) + ".mp3";

// ---- KanjiVG -----------------------------------------------------------------

interface Stroke {
  d: string;
  pts: [number, number][];
  elements: Set<string>;
}

const TOKEN = /[MmCcSsLlZz]|-?\d*\.?\d+(?:e-?\d+)?/g;

function pathPoints(d: string): [number, number][] {
  const toks = d.match(TOKEN) ?? [];
  let i = 0;
  let cx = 0;
  let cy = 0;
  let lastCtrl: [number, number] | null = null;
  let cmd = "M";
  const out: [number, number][] = [];
  const num = () => parseFloat(toks[i++]);
  while (i < toks.length) {
    if (/[a-zA-Z]/.test(toks[i])) {
      cmd = toks[i++];
      continue;
    }
    const rel = cmd === cmd.toLowerCase();
    const c = cmd.toUpperCase();
    if (c === "M" || c === "L") {
      let x = num();
      let y = num();
      if (rel) {
        x += cx;
        y += cy;
      }
      if (c === "L") for (let s = 1; s <= 8; s++) out.push([cx + ((x - cx) * s) / 8, cy + ((y - cy) * s) / 8]);
      cx = x;
      cy = y;
      out.push([cx, cy]);
      lastCtrl = null;
      if (c === "M") cmd = rel ? "l" : "L";
    } else if (c === "C" || c === "S") {
      let x1: number;
      let y1: number;
      if (c === "C") {
        x1 = num();
        y1 = num();
        if (rel) {
          x1 += cx;
          y1 += cy;
        }
      } else {
        [x1, y1] = lastCtrl ? [2 * cx - lastCtrl[0], 2 * cy - lastCtrl[1]] : [cx, cy];
      }
      let x2 = num();
      let y2 = num();
      let x = num();
      let y = num();
      if (rel) {
        x2 += cx;
        y2 += cy;
        x += cx;
        y += cy;
      }
      for (let s = 1; s <= 12; s++) {
        const u = s / 12;
        const a = (1 - u) ** 3;
        const b = 3 * (1 - u) ** 2 * u;
        const cc = 3 * (1 - u) * u * u;
        const dd = u ** 3;
        out.push([a * cx + b * x1 + cc * x2 + dd * x, a * cy + b * y1 + cc * y2 + dd * y]);
      }
      lastCtrl = [x2, y2];
      cx = x;
      cy = y;
    } else {
      i++;
    }
  }
  return out;
}

/** Resample a polyline to n points evenly spaced by arc length. */
function resample(pts: [number, number][], n = 16): [number, number][] {
  if (pts.length < 2) return Array.from({ length: n }, () => pts[0] ?? [0, 0]);
  const seg: number[] = [0];
  for (let i = 1; i < pts.length; i++) {
    seg.push(seg[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
  }
  const total = seg[seg.length - 1] || 1;
  const out: [number, number][] = [];
  let j = 1;
  for (let k = 0; k < n; k++) {
    const t = (total * k) / (n - 1);
    while (j < seg.length - 1 && seg[j] < t) j++;
    const span = seg[j] - seg[j - 1] || 1;
    const u = Math.min(1, Math.max(0, (t - seg[j - 1]) / span));
    out.push([pts[j - 1][0] + (pts[j][0] - pts[j - 1][0]) * u, pts[j - 1][1] + (pts[j][1] - pts[j - 1][1]) * u]);
  }
  return out;
}

const kvgCache = new Map<string, Stroke[] | null>();
function loadKvg(ch: string): Stroke[] | null {
  if (kvgCache.has(ch)) return kvgCache.get(ch)!;
  const file = path.join(KVG_DIR, `${ch.codePointAt(0)!.toString(16).padStart(5, "0")}.svg`);
  if (!fs.existsSync(file)) {
    kvgCache.set(ch, null);
    return null;
  }
  const svg = fs.readFileSync(file, "utf8");
  const strokes: Stroke[] = [];
  const stack: (string | null)[] = [];
  for (const tag of svg.match(/<g\b[^>]*>|<\/g>|<path\b[^>]*>/g) ?? []) {
    if (tag === "</g>") stack.pop();
    else if (tag.startsWith("<g")) stack.push(tag.match(/kvg:element="([^"]+)"/)?.[1] ?? null);
    else {
      const d = tag.match(/\sd="([^"]+)"/)?.[1];
      if (!d) continue;
      strokes.push({
        d,
        pts: resample(pathPoints(d)),
        elements: new Set(stack.filter((e): e is string => !!e && e !== ch)),
      });
    }
  }
  const result = strokes.length ? strokes : null;
  kvgCache.set(ch, result);
  return result;
}

// ---- Stroke diff -------------------------------------------------------------

const MATCH_T = 4.5; // mean point distance (KanjiVG units, 109 box) under which strokes count as the same
const GAP = 22;
const CAP = 40;

function strokeDist(a: Stroke, b: Stroke) {
  let s = 0;
  for (let i = 0; i < a.pts.length; i++) s += Math.hypot(a.pts[i][0] - b.pts[i][0], a.pts[i][1] - b.pts[i][1]);
  return s / a.pts.length;
}

/** Sequence-align two stroke lists; returns per-stroke match distance for A (Infinity = unmatched) and total cost. */
function align(A: Stroke[], B: Stroke[]) {
  const n = A.length;
  const mm = B.length;
  const D = Array.from({ length: n + 1 }, () => new Array<number>(mm + 1).fill(0));
  const P = Array.from({ length: n + 1 }, () => new Array<number>(mm + 1).fill(0));
  for (let i = 1; i <= n; i++) {
    D[i][0] = i * GAP;
    P[i][0] = 1;
  }
  for (let j = 1; j <= mm; j++) {
    D[0][j] = j * GAP;
    P[0][j] = 2;
  }
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= mm; j++) {
      const diag = D[i - 1][j - 1] + Math.min(CAP, strokeDist(A[i - 1], B[j - 1]));
      const up = D[i - 1][j] + GAP;
      const left = D[i][j - 1] + GAP;
      if (diag <= up && diag <= left) {
        D[i][j] = diag;
        P[i][j] = 0;
      } else if (up <= left) {
        D[i][j] = up;
        P[i][j] = 1;
      } else {
        D[i][j] = left;
        P[i][j] = 2;
      }
    }
  }
  const dist = new Array<number>(n).fill(Infinity);
  let i = n;
  let j = mm;
  while (i > 0 || j > 0) {
    const p = i > 0 && j > 0 ? P[i][j] : i > 0 ? 1 : 2;
    if (p === 0) {
      dist[i - 1] = strokeDist(A[i - 1], B[j - 1]);
      i--;
      j--;
    } else if (p === 1) i--;
    else j--;
  }
  return { dist, cost: D[n][mm] / Math.max(n, mm) };
}

const hasElement = (ch: string, strokes: Stroke[], el: string) =>
  ch === el || strokes.some((s) => s.elements.has(el));

/**
 * Differing strokes per member, plus the members each member's diff rules
 * out: all the others when the diff is what's left after a shared component
 * (彳 in 待 vs 寺-mates), only the aligned neighbour for a geometric diff.
 */
function computeDiff(group: MixupGroup): { diff: Record<string, number[]>; vs: Record<string, string[]> } | null {
  const members = group.members.map((mem) => ({ ch: mem.text, strokes: loadKvg(mem.text) }));
  if (members.some((x) => !x.strokes || [...x.ch].length !== 1)) return null;
  const ms = members as { ch: string; strokes: Stroke[] }[];

  // Component method: parts every member has ("same right side 寺").
  const candidates = new Set<string>();
  for (const x of ms) {
    candidates.add(x.ch);
    for (const s of x.strokes) for (const e of s.elements) candidates.add(e);
  }
  const shared = [...candidates].filter((e) => ms.every((x) => hasElement(x.ch, x.strokes, e)));
  const inShared = (x: { ch: string }, s: Stroke) => shared.includes(x.ch) || shared.some((e) => s.elements.has(e));
  const coverOk =
    shared.length > 0 &&
    ms.every((x) => x.strokes.filter((s) => inShared(x, s)).length / x.strokes.length >= 0.3);
  if (coverOk) {
    const out: Record<string, number[]> = {};
    const vs: Record<string, string[]> = {};
    for (const x of ms) {
      out[x.ch] = x.strokes.flatMap((s, i) => (inShared(x, s) ? [] : [i]));
      vs[x.ch] = ms.filter((y) => y !== x).map((y) => y.ch);
    }
    return { diff: out, vs };
  }

  // Geometric method: align with the closest other member, light what differs.
  const out: Record<string, number[]> = {};
  const vs: Record<string, string[]> = {};
  for (const x of ms) {
    let best: ReturnType<typeof align> | null = null;
    let nearest = "";
    for (const y of ms) {
      if (y === x) continue;
      const a = align(x.strokes, y.strokes);
      if (!best || a.cost < best.cost) {
        best = a;
        nearest = y.ch;
      }
    }
    out[x.ch] = best!.dist.flatMap((d, i) => (d > MATCH_T ? [i] : []));
    vs[x.ch] = [nearest];
  }
  return { diff: out, vs };
}

const dbgIdx = args.indexOf("--debug");
if (dbgIdx >= 0) {
  const [a, b] = [...args[dbgIdx + 1]];
  const A = loadKvg(a)!;
  const B = loadKvg(b)!;
  for (const [i, sa] of A.entries()) {
    console.log(a, i, sa.pts.slice(0, 3).map((p) => p.map((v) => v.toFixed(0)).join(",")).join(" "), B.map((sb) => strokeDist(sa, sb).toFixed(1)).join("  "));
  }
  console.log(align(A, B));
  process.exit(0);
}

// ---- Build -------------------------------------------------------------------

const generated: MixupGenerated = {
  levels: {},
  words: {},
  readings: {},
  diff: {},
  strokeVs: {},
  pitch: {},
  pitchDisambiguates: {},
  audio: {},
  wordAudio: {},
  pitchAudio: {},
};
/** pitch_gate.py verdicts: "text|reading" → { path, pass, detail } */
const pitchGate: Record<string, { path: string; pass: boolean; detail: string }> = fs.existsSync(PITCH_GATE)
  ? JSON.parse(fs.readFileSync(PITCH_GATE, "utf8"))
  : {};
const clipSeconds = (webPath: string): number => {
  const out = execFileSync("ffprobe", ["-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", path.join(FRONTEND, "public", webPath)]);
  return parseFloat(out.toString().trim());
};
const sentenceList: { text: string; speak: string; path: string }[] = [];
let missingAudio = 0;
const strokesOut: Record<string, string[]> = {};
const slugs = new Set<string>();

for (const group of GROUPS) {
  const where = `[${group.slug}]`;
  if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(group.slug)) fail(`${where} slug must be kebab-case ascii`);
  if (slugs.has(group.slug)) fail(`${where} duplicate slug`);
  slugs.add(group.slug);
  if (group.members.length < 2 || group.members.length > 4) fail(`${where} needs 2-4 members, has ${group.members.length}`);
  const texts = group.members.map((mem) => mem.text);
  const isWord = WORD_FAMILIES.has(group.family);
  const readingsOfGroup = group.members.map((mem) => mem.reading ?? "");
  if (group.family === "dokei") {
    // Same spelling, different readings.
    if (new Set(texts).size !== 1) fail(`${where} 読 members must share one spelling`);
    if (new Set(readingsOfGroup).size !== readingsOfGroup.length) fail(`${where} 読 members need distinct readings`);
  } else if (new Set(texts).size !== texts.length) fail(`${where} duplicate member`);
  if (group.family === "minimal" || group.family === "tadoushi") {
    if (new Set(texts).size !== texts.length) fail(`${where} duplicate member`);
    if (new Set(readingsOfGroup).size !== readingsOfGroup.length) fail(`${where} members need distinct readings`);
  }
  if (group.family === "minimal") {
    // A listening pair differs by exactly one sound: a long vowel, っ, a dakuten, a small ゃゅょ.
    for (let i = 0; i < readingsOfGroup.length; i++)
      for (let j = i + 1; j < readingsOfGroup.length; j++)
        if (editDistance(readingsOfGroup[i], readingsOfGroup[j]) !== 1)
          fail(`${where} ${readingsOfGroup[i]} / ${readingsOfGroup[j]} is not a one-sound difference`);
  }
  if (group.family === "homophone" || group.family === "dojikun") {
    // Same sound, different spelling.
    if (new Set(readingsOfGroup).size !== 1) fail(`${where} ${group.family} members must share one reading, got ${readingsOfGroup.join("/")}`);
  }
  if (isWord && group.unambiguousReviewed !== true) fail(`${where} word groups need unambiguousReviewed: true`);

  const texty = [group.tell, ...(group.note !== undefined ? [group.note] : []), ...group.members.flatMap((mem) => [mem.meaning, mem.hook])];
  for (const t of texty) {
    if (t.includes("\u2014")) fail(`${where} em dash in "${t}"`);
    if (!t.trim()) fail(`${where} empty text field`);
  }
  for (const mem of group.members) {
    const named = group.family === "dokei" ? mem.reading ?? "" : mem.text;
    if (!named || !group.tell.includes(named)) fail(`${where} tell never names ${named || mem.text}`);
  }

  let groupLevel: MixupLevel | null = null;
  for (const mem of group.members) {
    if (group.family === "kanji") {
      if ([...mem.text].length !== 1 || !KANJI_RE.test(mem.text)) fail(`${where} kanji member "${mem.text}" is not a single kanji`);
      if (!loadKvg(mem.text)) fail(`${where} no KanjiVG strokes for ${mem.text}`);
      const lvl = kanjiLevel(mem.text);
      if (!lvl) fail(`${where} no level for ${mem.text}`);
      else if (!groupLevel || rank(lvl) > rank(groupLevel)) groupLevel = lvl;
      generated.readings[mem.text] = readingsOf(mem.text);
      const strokes = loadKvg(mem.text);
      if (strokes) strokesOut[mem.text] = strokes.map((s) => s.d);
    }
    if (isWord) {
      const r = mem.reading;
      if (!r || !/^[ぁ-ゖァ-ヺー]+$/.test(r)) fail(`${where} ${mem.text} needs a kana reading`);
      else {
        if (!knownReading(mem.text, r)) fail(`${where} ${mem.text}【${r}】 is unknown to Kanjium and the corpus`);
        // Level ("when the trap opens"): 音/訓 need both words known, so the
        // latest member decides; a reading no JLPT list teaches counts as N1.
        // 読 is the reverse - the trap is set as soon as you know ONE reading
        // (you will misread 人気がない as にんき), so the earliest member decides.
        const kanaOnly = !KANJI_RE.test(mem.text);
        const lvl = corpusReading.get(`${mem.text}|${r}`) ?? (kanaOnly ? corpusKana.get(r) : undefined) ?? "N1";
        if (group.family === "dokei") {
          if (!groupLevel || rank(lvl) < rank(groupLevel)) groupLevel = lvl;
        } else if (!groupLevel || rank(lvl) > rank(groupLevel)) groupLevel = lvl;
        const acc = accents.get(mem.text)?.get(r);
        if (acc) generated.pitch[`${mem.text}|${r}`] = acc;
        const sentences = mem.sentences ?? [];
        if (!sentences.length) fail(`${where} ${mem.text}【${r}】 has no sentence`);
        for (const snt of sentences) {
          const plain = stripRuby(snt.jp);
          if (snt.jp.includes("\u2014") || snt.en.includes("\u2014")) fail(`${where} em dash in a sentence`);
          if (!snt.en.trim()) fail(`${where} sentence without English: ${plain}`);
          const span = surfaceSpan(mem.text, r, snt.surface ?? mem.text);
          if (!span) fail(`${where} surface "${snt.surface ?? mem.text}" does not fit ${mem.text}【${r}】`);
          else if (!snt.jp.includes(span.ruby)) fail(`${where} sentence must contain ${span.ruby}: ${snt.jp}`);
          const bare = bareKanji(snt.jp);
          if (bare.length) fail(`${where} kanji without furigana (${bare.join("")}): ${snt.jp}`);
          for (const run of rubyRuns(snt.jp)) {
            if (!/^[ぁ-ゖー]+$/.test(run.reading)) fail(`${where} furigana must be hiragana: ${run.kanji}[${run.reading}]`);
            else if (!verifyRun(run.kanji, run.reading)) fail(`${where} unverified reading ${run.kanji}[${run.reading}] in ${plain}`);
          }
          // 読 members share a spelling, so TTS must be handed the reading -
          // together with any annotated run glued to it (一日[いちにち]中[じゅう]
          // → いちにちじゅう), or TTS guesses the stranded kanji on its own.
          let speak = plain;
          if (group.family === "dokei" && span && snt.jp.includes(span.ruby)) {
            const at = snt.jp.indexOf(span.ruby);
            const glued = snt.jp.slice(at + span.ruby.length).match(/^(?:[一-龯㐀-䶿々]+\[[^\]]+\])+/)?.[0] ?? "";
            speak = stripRuby(snt.jp.slice(0, at)) + span.kana + kanaOf(glued) + stripRuby(snt.jp.slice(at + span.ruby.length + glued.length));
          }
          const clip = `/audio/mixups/${clipName(plain)}`;
          sentenceList.push({ text: plain, speak, path: clip });
          if (fs.existsSync(path.join(AUDIO_DIR, clipName(plain)))) generated.audio[plain] = clip;
          else missingAudio++;
        }
      }
    } else if (mem.examples.length === 0) fail(`${where} ${mem.text} has no examples`);
    for (const ex of mem.examples) {
      const w = corpus.get(ex);
      if (!w) fail(`${where} example ${ex} is not in the Tanos corpus`);
      else if (!w.word.includes(mem.text)) fail(`${where} example ${ex} doesn't contain ${mem.text}`);
      else generated.words[ex] = w;
    }
  }
  if (groupLevel) generated.levels[group.slug] = groupLevel;

  if (group.family === "minimal") {
    // Isolated word clips for "which did you hear?". Spoken from kana so TTS
    // cannot pick another reading; the longer word's clip must be audibly longer.
    for (const mem of group.members) {
      const key = `${mem.text}|${mem.reading}`;
      const clip = `/audio/mixups/${clipName(`word:${key}`)}`;
      sentenceList.push({ text: `word:${key}`, speak: mem.reading ?? mem.text, path: clip });
      if (fs.existsSync(path.join(FRONTEND, "public", clip))) generated.wordAudio[key] = clip;
      else missingAudio++;
    }
    const [x, y] = group.members;
    const [kx, ky] = [`${x.text}|${x.reading}`, `${y.text}|${y.reading}`];
    if (generated.wordAudio[kx] && generated.wordAudio[ky] && moraCount(x.reading!) !== moraCount(y.reading!)) {
      const [longK, shortK] = moraCount(x.reading!) > moraCount(y.reading!) ? [kx, ky] : [ky, kx];
      const ratio = clipSeconds(generated.wordAudio[longK]) / clipSeconds(generated.wordAudio[shortK]);
      if (ratio < 1.05) fail(`${where} TTS flattened the length contrast (${longK} only ${ratio.toFixed(2)}x as long as ${shortK})`);
    }
  }

  if (group.family === "homophone" || group.family === "dojikun") {
    // Pitch separates the words only when no member shares a pattern with another.
    const sets = group.members.map((mem) => generated.pitch[`${mem.text}|${mem.reading}`]).map((raw) => (raw ? accentNumbers(raw) : null));
    const disjoint =
      sets.every((x) => x && x.size > 0) &&
      sets.every((a, i) => sets.every((b, j) => i === j || [...a!].every((n) => !b!.has(n))));
    generated.pitchDisambiguates[group.slug] = disjoint;
    if (disjoint && group.family === "homophone") {
      // Pitch-listening clips: nouns carry が (橋が / 端が differ only there),
      // verbs are said alone. Shipped only when pitch_gate.py confirms the shape.
      for (const mem of group.members) {
        const key = `${mem.text}|${mem.reading}`;
        const noun = !/[ぁ-ゖ]$/.test(mem.text);
        const clip = `/audio/mixups/${clipName(`pitch:${key}`)}`;
        sentenceList.push({ text: `pitch:${key}`, speak: noun ? `${mem.text}が` : mem.text, path: clip });
        if (!fs.existsSync(path.join(FRONTEND, "public", clip))) missingAudio++;
        else if (pitchGate[key]?.path === clip && pitchGate[key].pass) generated.pitchAudio[key] = clip;
      }
    }
  }

  if (group.family === "kanji") {
    const computed = computeDiff(group);
    const diff = { ...(computed?.diff ?? {}), ...(group.diff ?? {}) };
    for (const ch of Object.keys(group.diff ?? {})) {
      if (!texts.includes(ch)) fail(`${where} diff override names ${ch}, which is not a member`);
    }
    for (const [ch, idx] of Object.entries(diff)) {
      const n = strokesOut[ch]?.length ?? 0;
      if (idx.some((i) => i < 0 || i >= n)) fail(`${where} diff index out of range for ${ch}`);
    }
    if (Object.values(diff).every((idx) => idx.length === 0)) fail(`${where} stroke diff found no difference - add a diff override`);
    generated.diff[group.slug] = diff;

    // Who each member's telling strokes rule out - the tap-the-stroke prompt
    // names exactly these ("makes it 白, not 日 or 目"). A computed diff knows
    // its reference; a hand-set one is safe against the other half of a pair,
    // and in bigger groups only where tellVs says so.
    const vs: Record<string, string[]> = {};
    for (const [ch, list] of Object.entries(group.tellVs ?? {})) {
      if (!texts.includes(ch) || list.some((o) => o === ch || !texts.includes(o))) fail(`${where} tellVs for ${ch} names a non-member`);
      if (!(diff[ch]?.length)) fail(`${where} tellVs for ${ch}, which has no telling strokes`);
    }
    for (const ch of texts) {
      if (!diff[ch]?.length) continue;
      const list = group.tellVs?.[ch] ?? (group.diff?.[ch] ? (texts.length === 2 ? texts.filter((t) => t !== ch) : null) : computed?.vs[ch]);
      if (list?.length) vs[ch] = list;
    }
    if (Object.keys(vs).length) generated.strokeVs[group.slug] = vs;
  }
}

// Photos: each names a real member, sits on disk, and is credited in CREDITS.md
// under the same photographer as the registry says.
{
  const creditsFile = path.join(FRONTEND, "public", "img", "mixups", "CREDITS.md");
  const credited = fs.existsSync(creditsFile) ? fs.readFileSync(creditsFile, "utf8") : "";
  for (const [slug, byText] of Object.entries(MIXUP_IMAGES)) {
    const grp = GROUPS.find((g) => g.slug === slug);
    if (!grp) {
      fail(`images: unknown group ${slug}`);
      continue;
    }
    for (const [text, im] of Object.entries(byText)) {
      if (!grp.members.some((mem) => mem.text === text)) fail(`images: ${slug} has no member ${text}`);
      if (!fs.existsSync(path.join(FRONTEND, "public", im.src))) fail(`images: ${im.src} is not on disk`);
      const file = path.basename(im.src);
      if (!credited.includes(`- ${file} - Photo by ${im.credit} on Unsplash (${im.creditUrl})`)) fail(`images: ${file} is not credited in CREDITS.md`);
    }
  }
}

const sortKeys = <T,>(o: Record<string, T>) =>
  Object.fromEntries(Object.entries(o).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)));
const genText = JSON.stringify(
  {
    levels: sortKeys(generated.levels),
    words: sortKeys(generated.words),
    readings: sortKeys(generated.readings),
    diff: sortKeys(generated.diff),
    strokeVs: sortKeys(generated.strokeVs),
    pitch: sortKeys(generated.pitch),
    pitchDisambiguates: sortKeys(generated.pitchDisambiguates),
    audio: sortKeys(generated.audio),
    wordAudio: sortKeys(generated.wordAudio),
    pitchAudio: sortKeys(generated.pitchAudio),
  },
  null,
  1
) + "\n";
const strokesText = JSON.stringify(sortKeys(strokesOut)) + "\n";
// Tiny member-pair index ("未|末" → group) for quizzes and the personal
// mix-ups card, so they never load the full registry. A pair shared by two
// groups keeps the smaller (more specific) group.
const pairs: Record<string, { slug: string; title: string; size: number }> = {};
for (const group of GROUPS) {
  const texts = group.members.map((mem) => mem.text);
  for (let i = 0; i < texts.length; i++) {
    for (let j = i + 1; j < texts.length; j++) {
      if (texts[i] === texts[j]) continue; // 読: one spelling, nothing to pick between
      const key = [texts[i], texts[j]].sort().join("|");
      if (!pairs[key] || pairs[key].size > texts.length) {
        pairs[key] = { slug: group.slug, title: texts.join(" vs "), size: texts.length };
      }
    }
  }
}
const pairsText =
  JSON.stringify(sortKeys(Object.fromEntries(Object.entries(pairs).map(([k, v]) => [k, { slug: v.slug, title: v.title }])))) + "\n";

if (LIST_SENTENCES) {
  fs.writeFileSync(LIST_SENTENCES, JSON.stringify(sentenceList, null, 1));
  console.log(`sentences: ${sentenceList.length} → ${LIST_SENTENCES}`);
}
if (missingAudio) {
  const msg = `${missingAudio} sentence clip(s) missing - run --list-sentences, then scripts/confusables/generate-mixup-audio.py`;
  if (CHECK) fail(msg);
  else console.warn(`! ${msg}`);
}

if (CHECK) {
  const onDisk = (f: string) => (fs.existsSync(f) ? fs.readFileSync(f, "utf8") : "");
  if (onDisk(OUT_GENERATED) !== genText) fail("generated.json is stale - run npx tsx scripts/confusables/build-mixups.mts");
  if (onDisk(OUT_STROKES) !== strokesText) fail("strokes.json is stale - run npx tsx scripts/confusables/build-mixups.mts");
  if (onDisk(OUT_PAIRS) !== pairsText) fail("pairs.json is stale - run npx tsx scripts/confusables/build-mixups.mts");
} else if (!errors.length) {
  fs.writeFileSync(OUT_GENERATED, genText);
  fs.writeFileSync(OUT_STROKES, strokesText);
  fs.writeFileSync(OUT_PAIRS, pairsText);
}

if (SHEET) {
  const cell = (slug: string, ch: string) => {
    const hot = new Set(generated.diff[slug]?.[ch] ?? []);
    const paths = (strokesOut[ch] ?? [])
      .map((d, i) => {
        const [x, y] = d.match(/-?\d*\.?\d+/g)!.slice(0, 2).map(Number);
        return `<path d="${d}" stroke="${hot.has(i) ? "#d9480f" : "#c8ccd4"}" stroke-width="3"/><text x="${x - 4}" y="${y - 1}" font-size="7" fill="#5e81ac" stroke="none">${i}</text>`;
      })
      .join("");
    return `<svg viewBox="0 0 109 109" width="150" height="150" fill="none" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
  };
  const rows = GROUPS.map(
    (grp) =>
      `<div class="g"><div class="h">${generated.levels[grp.slug] ?? "?"} ${grp.slug}</div>${grp.members
        .map((mem) => cell(grp.slug, mem.text))
        .join("")}</div>`
  ).join("");
  fs.writeFileSync(
    SHEET,
    `<!doctype html><meta charset="utf-8"><style>body{font:12px sans-serif;display:flex;flex-wrap:wrap;gap:8px;background:#fff}.g{border:1px solid #ddd;padding:4px}.h{color:#555}</style>${rows}`
  );
  console.log(`contact sheet: ${SHEET}`);
}

if (TELLS_SHEET) {
  const svg = (ch: string, hot: Set<number>) =>
    `<svg viewBox="0 0 109 109" width="110" height="110" fill="none" stroke-linecap="round" stroke-linejoin="round">${(strokesOut[ch] ?? [])
      .map((d, i) => `<path d="${d}" stroke="${hot.has(i) ? "#d9480f" : "#2e3440"}" stroke-width="${hot.has(i) ? 5 : 3}"/>`)
      .join("")}</svg>`;
  const rows: string[] = [];
  for (const grp of GROUPS) {
    if (TELLS_ONLY && !TELLS_ONLY.has(grp.slug)) continue;
    for (const [ch, list] of Object.entries(generated.strokeVs[grp.slug] ?? {})) {
      const hot = generated.diff[grp.slug][ch];
      const n = strokesOut[ch]?.length ?? 0;
      if (hot.length * 2 > n) continue; // the question builder skips these too
      rows.push(
        `<div class="g"><div class="h">${grp.slug} · ${ch} not ${list.join(" ")}</div>${svg(ch, new Set(hot))}<span class="vs">not</span>${list.map((o) => svg(o, new Set())).join("")}</div>`
      );
    }
  }
  fs.writeFileSync(
    TELLS_SHEET,
    `<!doctype html><meta charset="utf-8"><style>body{font:11px sans-serif;display:flex;flex-wrap:wrap;gap:6px;background:#fff;margin:6px}.g{border:1px solid #ddd;padding:3px;display:flex;flex-wrap:wrap;align-items:center;width:470px}.h{width:100%;color:#555}.vs{color:#999;margin:0 4px}</style>${rows.join("")}`
  );
  console.log(`tap-the-stroke sheet: ${rows.length} questions → ${TELLS_SHEET}`);
}

const byLevel = LEVELS.map((l) => `${l}:${Object.values(generated.levels).filter((x) => x === l).length}`).join(" ");
if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n  ${errors.join("\n  ")}`);
  process.exit(1);
}
console.log(
  `✓ ${GROUPS.length} groups (${byLevel}), ${Object.keys(generated.words).length} example words, ${Object.keys(strokesOut).length} kanji, ${sentenceList.length} sentences${CHECK ? " - generated files are current" : " - written"}`
);
