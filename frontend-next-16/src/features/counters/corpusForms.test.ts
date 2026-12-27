import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { ALL_COUNTERS } from "./counters";
import { CORPUS_FORMS, corpusWordOf } from "./CountersExplorer";

// The Tanos vocabulary the express seeder loads (backend/express/seeding_scripts/wordsTanos.js).
const CORPUS_DIR = path.resolve(process.cwd(), "../backend/express/json_data");

/** "spelling|reading" for every corpus word (multi-reading rows split). */
function corpusKeys(): Set<string> | null {
  if (!fs.existsSync(CORPUS_DIR)) return null;
  const keys = new Set<string>();
  for (const n of [5, 4, 3, 2, 1]) {
    const rows = JSON.parse(fs.readFileSync(path.join(CORPUS_DIR, `wordsTanos_openai_JLPT_N${n}_tanos_vocab_list.json`), "utf8"));
    for (const r of rows) for (const kana of String(r.vocabulary_simplified).split(/\s+/)) keys.add(`${r.vocabulary_original}|${kana}`);
  }
  return keys;
}

test("every listed counted form is a counter cell and a corpus word with that reading", (t) => {
  const corpus = corpusKeys();
  if (!corpus) return t.skip("corpus not checked out");
  const cells = new Set(ALL_COUNTERS.flatMap((c) => c.cells.map((x) => `${x.kanji}|${x.kana}`)));
  for (const form of CORPUS_FORMS) {
    assert.ok(cells.has(form), `${form} is a counter cell`);
    assert.ok(corpus.has(form), `${form} is in the corpus`);
  }
});

test("plain number + counter forms are not word evidence", () => {
  const hon = ALL_COUNTERS.find((c) => c.id === "hon")!;
  assert.ok(hon.cells.every((x) => corpusWordOf(x) === null));
  const tsu = ALL_COUNTERS.find((c) => c.id === "tsu")!;
  assert.equal(corpusWordOf(tsu.cells[0]), "一つ");
  const fun = ALL_COUNTERS.find((c) => c.id === "fun")!;
  assert.equal(corpusWordOf(fun.cells.find((x) => x.n === 10)!), null, "十分 じゅっぷん is not 十分 enough");
});
