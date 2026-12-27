#!/usr/bin/env tsx
// What a learner sees by default per unit, after the sentence budget.
import { JA_LESSONS, earlierVocab } from "../../src/content/curriculum/lessons";
import { grammarDetailsEndpoint, rankExamples } from "../../src/features/lesson-engine/questionGen";
import { sentenceBudget, sentenceUnits, splitByBudget } from "../../src/features/lesson-engine/complexity";

for (const [label, lessons, lang] of [["JAPANESE", JA_LESSONS, "ja"]] as const) {
  let shown = 0, deferred = 0, worstShown = 0, worstText = "";
  const perStage: Record<string, { shown: number; deferred: number }> = {};
  for (const lesson of lessons) {
    const stage = lesson.id.replace(/^k/, "").split(".")[0];
    perStage[stage] ??= { shown: 0, deferred: 0 };
    const taught = new Set([...lesson.vocab, ...earlierVocab(lesson.id)].map((v) => v.word));
    for (const title of lesson.grammar) {
      try {
        const r = await fetch(`http://localhost:8000${grammarDetailsEndpoint(lang)}`, {
          method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ title }),
        });
        const d = await r.json();
        const g = d.grammar ?? d;
        const authored = (lesson.beginnerExamples?.[title] ?? []).map((e) => ({ jp: e.text, en: e.en }));
        const examples = [...authored, ...(g.examples ?? []).map((e: any) => ({ ...e, jp: e.jp ?? e.kr ?? "" }))];
        const { short, long } = splitByBudget(examples, (e: any) => e.jp, lesson.id, lang);
        const ranked = rankExamples(short as any, taught, lang, lesson.id);
        const visible = (ranked.length ? ranked : short).slice(0, 2) as any[];
        shown += visible.length;
        deferred += examples.length - visible.length;
        perStage[stage].shown += visible.length;
        perStage[stage].deferred += examples.length - visible.length;
        for (const v of visible) {
          const n = sentenceUnits(v.jp, lang);
          if (n > worstShown) { worstShown = n; worstText = `${lesson.id}: ${v.jp}`; }
        }
      } catch {}
    }
  }
  console.log(`\n=== ${label} ===`);
  console.log(`shown by default: ${shown} · behind "Longer examples": ${deferred}`);
  for (const [st, v] of Object.entries(perStage).sort())
    console.log(`   stage ${st}: budget ${sentenceBudget(`${st}.1`, lang)} - ${v.shown} shown, ${v.deferred} deferred`);
  console.log(`   longest still shown: ${worstShown} chars - ${worstText}`);
}
