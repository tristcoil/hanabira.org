#!/usr/bin/env tsx
// Cumulative taught vocabulary at given units (authoring aid for stories etc.)
import { getLessonContent, earlierVocab } from "../../src/content/curriculum/lessons";
for (const unit of process.argv.slice(2)) {
  const c = getLessonContent(unit)!;
  const words = [...earlierVocab(unit), ...c.vocab].map((v) => v.word);
  console.log(`\n### ${unit} — ${c.title} (${words.length} words)`);
  console.log(words.join(" "));
}
