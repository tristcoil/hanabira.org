#!/usr/bin/env tsx
// Cloze items lacking a why, in authorable form.
import { ALL_LESSONS } from "../../src/content/curriculum/lessons";
const want = new RegExp(process.argv[2] ?? ".");
for (const l of ALL_LESSONS) {
  if (!want.test(l.id)) continue;
  const missing = l.cloze.filter((c) => !c.why);
  if (!missing.length) continue;
  console.log(`\n## ${l.id} — ${l.title}  [grammar: ${[...l.grammar, ...(l.inlineGrammar ?? []).map((g) => g.title)].map((t) => t.split(" [")[0].split(" (")[0]).join(" · ")}]`);
  for (const c of missing)
    console.log(`  S:${c.sentence}  A:${c.answer}  D:${c.distractors.join("/")}  E:${c.en}`);
}
