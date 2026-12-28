#!/usr/bin/env tsx
// Grammar cards left with no on-level example - the authoring worklist.
import { JA_LESSONS } from "../../src/content/curriculum/lessons";
import { grammarDetailsEndpoint } from "../../src/features/lesson-engine/questionGen";
import { splitByBudget, sentenceUnits } from "../../src/features/lesson-engine/complexity";

for (const [label, lessons, lang] of [["JAPANESE", JA_LESSONS, "ja"]] as const) {
  const empty: { unit: string; title: string; shortest: string; n: number }[] = [];
  let cards = 0;
  for (const lesson of lessons) {
    for (const title of lesson.grammar) {
      cards++;
      try {
        const r = await fetch(`http://localhost:8000${grammarDetailsEndpoint(lang)}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }),
        });
        const d = await r.json();
        const g = d.grammar ?? d;
        const authored = (lesson.beginnerExamples?.[title] ?? []).map((e) => ({ jp: e.text, en: e.en }));
        const examples = [...authored, ...(g.examples ?? []).map((e: any) => ({ ...e, jp: e.jp ?? e.kr ?? "" }))];
        const { short, long } = splitByBudget(examples, (e: any) => e.jp, lesson.id, lang);
        if (!short.length)
          empty.push({ unit: lesson.id, title, shortest: long[0]?.jp ?? "(none)", n: long[0] ? sentenceUnits(long[0].jp, lang) : 0 });
      } catch {}
    }
  }
  console.log(`\n=== ${label}: ${empty.length} of ${cards} grammar cards have no on-level example ===`);
  for (const e of empty.slice(0, 40))
    console.log(`  ${e.unit.padEnd(6)} ${e.title.slice(0, 42).padEnd(44)} shortest=${e.n} ${e.shortest.slice(0, 44)}`);
  if (empty.length > 40) console.log(`  … ${empty.length - 40} more`);
}
