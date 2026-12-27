#!/usr/bin/env tsx
// What a learner actually faces in one lesson, per unit.
import { getLessonContent, earlierVocab, earlierCloze } from "../../src/content/curriculum/lessons";
import { buildLessonQuestions, grammarDetailsEndpoint } from "../../src/features/lesson-engine/questionGen";
import type { GrammarDetail } from "../../src/features/lesson-engine/questionGen";

for (const unit of process.argv.slice(2)) {
  const content = getLessonContent(unit)!;
  const details: GrammarDetail[] = [];
  for (const title of content.grammar) {
    try {
      const r = await fetch(`http://localhost:8000${grammarDetailsEndpoint("ja")}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title }),
      });
      const d = await r.json();
      if (d.grammar ?? d.title) details.push(d.grammar ?? d);
    } catch {}
  }
  for (const g of content.inlineGrammar ?? [])
    details.push({ title: g.title, inline: true, short_explanation: g.meaning, formation: g.formation, examples: g.examples.map((e) => ({ jp: e.text, en: e.en })) });

  const set = buildLessonQuestions(content, details, earlierVocab(unit), earlierCloze(unit), "ja");
  const byMode: Record<string, number> = {};
  for (const q of set.questions) byMode[q.modeLabel] = (byMode[q.modeLabel] ?? 0) + 1;
  const perWord: Record<string, number> = {};
  for (const q of set.questions) if (q.itemKey.startsWith("word:")) perWord[q.itemKey] = (perWord[q.itemKey] ?? 0) + 1;
  const exposures = Object.values(perWord);
  console.log(
    `${unit}: ${content.vocab.length} new words · ${set.questions.length} questions ` +
    `(${Object.entries(byMode).map(([m, n]) => `${m} ${n}`).join(", ")}) · ` +
    `each word drilled ${exposures.length ? Math.min(...exposures) : 0}–${exposures.length ? Math.max(...exposures) : 0}× · ` +
    `${content.scramble.length} scrambles`
  );
}
