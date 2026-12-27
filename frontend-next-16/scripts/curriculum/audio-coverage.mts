#!/usr/bin/env tsx
// Every audio file the guided path can request, checked against disk.
import fs from "node:fs";
import path from "node:path";
import { ALL_LESSONS, JA_LESSONS } from "../../src/content/curriculum/lessons";

const PUBLIC = path.resolve("public");
const has = (p: string) => fs.existsSync(path.join(PUBLIC, p));

const miss = { jaVocab: [] as string[], jaKanji: [] as string[] };
let jaVocab = 0, jaKanji = 0;

for (const lesson of JA_LESSONS) {
  for (const v of lesson.vocab) {
    jaVocab++;
    // d-api serves the same corpus that ships in public/audio/vocab
    if (!has(`/audio/vocab/v_${v.word}.mp3`)) miss.jaVocab.push(v.word);
  }
  for (const k of lesson.kanji ?? []) {
    jaKanji++;
    if (!has(`/audio/japanese/kanji/k_${k.entry}.mp3`)) miss.jaKanji.push(k.entry);
  }
}

const pct = (n: number, d: number) => (d ? Math.round(((d - n) / d) * 100) : 100);
console.log("word / glyph audio:");
console.log(`  JA vocab   ${jaVocab - miss.jaVocab.length}/${jaVocab} (${pct(miss.jaVocab.length, jaVocab)}%)`);
console.log(`  JA kanji   ${jaKanji - miss.jaKanji.length}/${jaKanji} (${pct(miss.jaKanji.length, jaKanji)}%)`);
for (const [k, v] of Object.entries(miss))
  if (v.length) console.log(`\n  missing ${k} (${v.length}): ${v.slice(0, 24).join(" ")}${v.length > 24 ? " …" : ""}`);

// authored sentences carry no audio at all today
let sentences = 0;
for (const l of ALL_LESSONS) {
  sentences += l.cloze.length + l.scramble.length;
  sentences += Object.values(l.beginnerExamples ?? {}).flat().length;
  sentences += (l.inlineGrammar ?? []).reduce((n, g) => n + g.examples.length, 0);
}
console.log(`\nauthored sentences that could carry audio: ${sentences}`);
