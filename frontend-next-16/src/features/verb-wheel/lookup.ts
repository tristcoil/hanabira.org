// "Look up any verb": the JMdict verb index (public/data/verbs/verb-index.json,
// built by scripts/verb-wheel/build-verb-index.mts), turned into engine verbs
// with JMdict's special classes mapped onto the engine's exceptions.

import { toHiragana, type Verb } from "@/app/japanese/conjugation-practice/conjugation";

/** [written, kana, JMdict class, gloss, usually written in kana, JLPT 5=N5…1=N1, 0 none] */
export type IndexRow = [string, string, string, string, 0 | 1, number];

let index: Promise<IndexRow[]> | null = null;
export const loadVerbIndex = () =>
  (index ??= fetch("/data/verbs/verb-index.json")
    .then((r) => (r.ok ? (r.json() as Promise<IndexRow[]>) : []))
    .catch(() => []));

export const CLASS_LABEL: Record<string, string> = {
  v1: "ichidan",
  vk: "irregular 来る",
  "vs-i": "irregular する",
  "v5k-s": "godan, special te-form",
  "v5u-s": "godan, classical te-form",
  "v5r-i": "godan, irregular negative",
  v5aru: "godan, honorific",
};
export const classLabel = (c: string) => CLASS_LABEL[c] ?? "godan";

export function rowToVerb([written, kana, cls, gloss, uk]: IndexRow): Verb {
  const shown = uk ? kana : written;
  const stemK = shown.slice(0, -1);
  const stemR = kana.slice(0, -1);
  const base = { kanji: shown, kana, meaning: gloss, level: "N3" as const };
  if (cls === "v1") return { ...base, type: "ichidan" };
  if (cls === "vk") return { ...base, type: "kuru" };
  if (cls === "vs-i") return { ...base, type: "suru" };
  const v: Verb = { ...base, type: "godan" };
  if (cls === "v5k-s") v.except = { te: { kanji: `${stemK}って`, kana: `${stemR}って` }, ta: { kanji: `${stemK}った`, kana: `${stemR}った` } };
  if (cls === "v5u-s") v.except = { te: { kanji: `${shown}て`, kana: `${kana}て` }, ta: { kanji: `${shown}た`, kana: `${kana}た` } };
  if (cls === "v5r-i") v.except = { nai: { kanji: "ない", kana: "ない" }, nakatta: { kanji: "なかった", kana: "なかった" } };
  if (cls === "v5aru")
    v.except = { masu: { kanji: `${stemK}います`, kana: `${stemR}います` }, imperative: { kanji: `${stemK}い`, kana: `${stemR}い` } };
  return v;
}

/** Kanji, kana, romaji ("nomu") or English ("drink") - best matches first. */
export function searchVerbs(rows: IndexRow[], query: string, limit = 8): IndexRow[] {
  const q = query.trim();
  if (!q) return [];
  const kana = toHiragana(q.toLowerCase());
  const isKana = /^[ぁ-ゖー]+$/.test(kana);
  const eng = /^[a-z][a-z\s'-]*$/i.test(q) ? q.toLowerCase().replace(/^to\s+/, "") : null;
  const engRe = eng ? new RegExp(`(^|[;,]\\s*)to ${eng.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\b`, "i") : null;
  const scored: { row: IndexRow; s: number; i: number }[] = [];
  rows.forEach((row, i) => {
    const [w, k, , g] = row;
    let s = -1;
    if (w === q || (isKana && k === kana)) s = 0;
    else if (w.startsWith(q) || (isKana && kana.length >= 2 && k.startsWith(kana))) s = 1;
    else if (engRe?.test(g)) s = 2 + (g.search(engRe) > 0 ? 1 : 0);
    if (s >= 0) scored.push({ row, s, i });
  });
  return scored.sort((a, b) => a.s - b.s || a.i - b.i).slice(0, limit).map((x) => x.row);
}

/** One kanji plus okurigana (帰る, 飲む) - the everyday core, not compounds like 振り切る. */
const SIMPLE = /^[一-龯][ぁ-ゖ]+$/;

const I_OR_E = new Set([..."いきしちにひみりぎじぢびぴえけせてねへめれげぜでべぺ"]);
/** JLPT verbs first (N5 before N1), then the rest; one row per written form. */
function learnerOrder(rows: IndexRow[]): IndexRow[] {
  const seen = new Set<string>();
  return [...rows]
    .map((r, i) => ({ r, i }))
    .sort((a, b) => (b.r[5] || -1) - (a.r[5] || -1) || a.i - b.i)
    .map((x) => x.r)
    .filter((r) => !seen.has(r[0]) && seen.add(r[0]));
}

/** る-verbs that look ichidan (i or e before る): the godan ones are the trap.
 *  Learner verbs only; a written form listed under both classes is skipped. */
export function ruTrapPool(rows: IndexRow[], perSide = 40): IndexRow[] {
  const classes = new Map<string, Set<string>>();
  for (const [w, , c] of rows) classes.set(w, (classes.get(w) ?? new Set()).add(c));
  const pick = (cls: string) =>
    learnerOrder(rows)
      .filter(([w, k, c, , , lvl]) => c === cls && lvl >= 2 && k.endsWith("る") && k.length <= 4 && I_OR_E.has(k.at(-2)!) && SIMPLE.test(w) && classes.get(w)!.size === 1)
      .slice(0, perSide);
  return [...pick("v5r"), ...pick("v1")];
}

/** Everyday godan verbs with the given ending, for sprint variety. */
export function godanWithEnding(rows: IndexRow[], ending: string, n = 40): IndexRow[] {
  return learnerOrder(rows).filter(([w, k, c]) => /^v5[a-z]$/.test(c) && k.endsWith(ending) && SIMPLE.test(w)).slice(0, n);
}
