#!/usr/bin/env tsx
// What content enhancement is missing where: milestone units without a story,
// clozes without an authored why.
import { ALL_LESSONS } from "../../src/content/curriculum/lessons";
import { sentenceBudget } from "../../src/features/lesson-engine/complexity";

const milestones = ALL_LESSONS.filter((l) => l.review || l.exam);
console.log("=== milestone units (review/exam) ===");
for (const l of milestones) {
  const lang = "ja";
  console.log(
    `  ${l.id.padEnd(6)} ${l.exam ? "EXAM " : "rev  "} budget=${sentenceBudget(l.id, lang)}  story=${l.story ? "yes" : "NO"}  ${l.title}`
  );
}
const noStory = milestones.filter((l) => !l.story);
console.log(`  → ${noStory.length} milestones lack a story`);

let byStage: Record<string, { total: number; missing: number }> = {};
for (const l of ALL_LESSONS) {
  const stage = l.id.split(".")[0];
  byStage[stage] ??= { total: 0, missing: 0 };
  for (const c of l.cloze) {
    byStage[stage].total++;
    if (!c.why) byStage[stage].missing++;
  }
}
console.log("\n=== cloze 'why' coverage by stage ===");
for (const [st, v] of Object.entries(byStage))
  console.log(`  stage ${st.padEnd(4)} ${String(v.total - v.missing).padStart(3)}/${v.total} authored${v.missing ? `  (${v.missing} missing)` : ""}`);
