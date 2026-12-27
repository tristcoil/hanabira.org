// The verb index behind "look up any verb" on the verb wheels: every common
// JMdict verb with its exact conjugation class, so the wheel can place verbs a
// learner meets in the wild - including the る-verbs that look ichidan but are
// godan (帰る, 入る, 知る) and the special classes (行く, 問う, いらっしゃる).
//
//   npx tsx scripts/verb-wheel/build-verb-index.mts     writes public/data/verbs/verb-index.json
//
// Source: JMdict (EDRDG, CC BY-SA 4.0) as local yomitan term banks. Kept:
// verbs JMdict marks as common (priority score) or that appear in the Tanos
// JLPT vocabulary. Row: [written, kana, class, gloss, usuallyKana, jlpt] with
// jlpt 5 = N5 … 1 = N1, 0 = not in the Tanos lists.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const DICT = path.resolve(FRONTEND, "..", "backend", "dictionary");
const TAGS_DIR = path.join(DICT, "jmdict_json_data");
const SIMPLE_DIR = path.join(DICT, "jmdict_json_data_simplified");
const CORPUS_DIR = path.resolve(FRONTEND, "..", "backend", "express", "json_data");
const OUT = path.join(FRONTEND, "public", "data", "verbs", "verb-index.json");

/** JMdict verb classes the wheel handles. vs-s (愛する) and vz (論ずる) are left out. */
const CLASSES = ["v1", "v5u", "v5k", "v5g", "v5s", "v5t", "v5n", "v5b", "v5m", "v5r", "v5k-s", "v5u-s", "v5r-i", "v5aru", "vk", "vs-i"];

const tanos = new Map<string, number>();
for (const [i, level] of ["N5", "N4", "N3", "N2", "N1"].entries()) {
  for (const w of JSON.parse(fs.readFileSync(path.join(CORPUS_DIR, `wordsTanos_openai_JLPT_${level}_tanos_vocab_list.json`), "utf8")) as { vocabulary_original: string }[]) {
    if (!tanos.has(w.vocabulary_original)) tanos.set(w.vocabulary_original, 5 - i);
  }
}

const gloss = new Map<string, string>();
for (const file of fs.readdirSync(SIMPLE_DIR).filter((f) => f.endsWith(".json"))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(SIMPLE_DIR, file), "utf8")) as { expression: string; reading: string; meanings: string[] }[]) {
    const key = `${e.expression}|${e.reading}`;
    if (!gloss.has(key) && e.meanings.length) gloss.set(key, e.meanings.slice(0, 2).join("; "));
  }
}

type Row = [string, string, string, string, 0 | 1, number];
const rows = new Map<string, { row: Row; score: number }>();
for (const file of fs.readdirSync(TAGS_DIR).filter((f) => f.startsWith("term_bank_"))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(TAGS_DIR, file), "utf8")) as unknown[][]) {
    const [term, reading, defTags, , score] = e as [string, string, string, string, number];
    const tags = String(defTags).split(" ");
    const cls = CLASSES.find((c) => tags.includes(c));
    if (!cls) continue;
    const key = `${term}|${reading || term}`;
    if (rows.has(key)) continue; // first sense decides
    const common = score >= 989000 || tanos.has(term);
    if (!common) continue;
    const kana = reading || term;
    if (!/^[ぁ-ゖー]+$/.test(kana)) continue;
    const g = (gloss.get(key) ?? "").replace(/\s+/g, " ").slice(0, 70);
    rows.set(key, { row: [term, kana, cls, g, tags.includes("uk") ? 1 : 0, tanos.get(term) ?? 0], score });
  }
}

const out = [...rows.values()].sort((a, b) => b.score - a.score).map((x) => x.row);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify(out));
const byClass = out.reduce<Record<string, number>>((m, r) => ((m[r[2]] = (m[r[2]] ?? 0) + 1), m), {});
console.log(`wrote ${out.length} verbs (${(fs.statSync(OUT).size / 1024).toFixed(0)} KB) → ${path.relative(FRONTEND, OUT)}`, byClass);
