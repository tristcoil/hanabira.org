#!/usr/bin/env tsx
import { CURRICULUM, allUnitsFor, type PathLang } from "../../src/content/curriculum/registry";
import { getLessonContent, ALL_LESSONS } from "../../src/content/curriculum/lessons";

// 1. duplicate practice sentences across units
const seenSentence = new Map<string, string>();
for (const l of ALL_LESSONS) {
  const all = [
    ...l.cloze.map((c) => c.sentence.replace("＿＿＿", c.answer)),
    ...l.scramble.map((s) => s.pieces.join("")),
    ...Object.values(l.beginnerExamples ?? {}).flat().map((e) => e.text),
  ];
  for (const t of all) {
    const prev = seenSentence.get(t);
    if (prev && prev !== l.id) console.log(`  DUP sentence: "${t}" in ${prev} and ${l.id}`);
    else seenSentence.set(t, l.id);
  }
}

// 2. stage goals that quote a number should match the content
for (const lang of ["ja"] as PathLang[]) {
  for (const stage of CURRICULUM[lang]) {
    const words = stage.units.reduce((n, u) => n + (getLessonContent(u.id)?.vocab.length ?? 0), 0);
    const glyphs = stage.units.reduce((n, u) => n + (getLessonContent(u.id)?.kanji?.length ?? 0), 0);
    for (const m of (stage.goal ?? "").matchAll(/~?(\d+)\s*(words|kanji|grammar)/g)) {
      const claimed = Number(m[1]);
      const actual = m[2] === "words" ? words : m[2] === "kanji" ? glyphs : null;
      if (actual !== null && Math.abs(actual - claimed) > Math.max(5, claimed * 0.15))
        console.log(`  COUNT ${stage.id}: goal claims ${claimed} ${m[2]}, content has ${actual}`);
    }
  }
}

// 3. a unit's minutes should be in the same world as its content
for (const lang of ["ja"] as PathLang[]) {
  for (const u of allUnitsFor(lang)) {
    const c = getLessonContent(u.id);
    if (!c) continue;
    const items = c.vocab.length + (c.kanji?.length ?? 0) + c.cloze.length + c.scramble.length;
    const estimate = Math.round(items * 0.55 + 4); // ~33s/item + teach screen
    if (u.minutes < estimate - 6 || u.minutes > estimate + 10)
      console.log(`  MINUTES ${u.id}: claims ${u.minutes}m, content suggests ~${estimate}m (${items} items)`);
  }
}

// 4. stages with lessons but no way to skip ahead
const TEST_OUT = new Set(["s0", "s1", "s2", "s4"]);
for (const lang of ["ja"] as PathLang[])
  for (const stage of CURRICULUM[lang]) {
    const hasLessons = stage.units.some((u) => getLessonContent(u.id));
    if (hasLessons && !TEST_OUT.has(stage.id)) console.log(`  NO TEST-OUT: ${stage.id} - ${stage.title}`);
  }
console.log("logic check complete");
