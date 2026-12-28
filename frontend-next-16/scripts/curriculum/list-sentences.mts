#!/usr/bin/env tsx
// Everything in the guided path a learner can hear: sentences, the pieces they
// assemble, and the grammar pattern on each card.
import { ALL_LESSONS } from "../../src/content/curriculum/lessons";

/**
 * Spoken in isolation, TTS reads these as their letter name - but as particles
 * they are pronounced differently, and a course must not teach "ha" for は.
 */
const PARTICLE_SPEECH: Record<string, string> = { "は": "わ", "を": "お", "へ": "え" };

/** The speakable half of a grammar title: "Noun は～ (Noun wa〜)" → "は". */
export function speakablePattern(title: string): string | null {
  const native = title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/\s*[（(][^）)]*[）)]\s*$/, "")
    .replace(/[A-Za-z]+/g, " ")
    .replace(/[~\u301c\uff5e\-:：.→]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!native) return null;
  const first = native.split("/")[0].trim();
  if (!first || !/[ぁ-んァ-ヶ一-龯]/.test(first)) return null;
  // "い-Adjective: Negative Polite Form" leaves a bare い - not a pattern.
  if (first.length === 1 && /-(Adjective|Verb|Noun)/i.test(title)) return null;
  return first;
}

const out: { text: string; speak: string; lang: "ja" }[] = [];
const seen = new Set<string>();
const add = (text: string, lang: "ja") => {
  const t = text.trim();
  if (!t || seen.has(t)) return;
  // Alphabet cards illustrate letter composition, not speech.
  if (/[=+]/.test(t)) return;
  seen.add(t);
  out.push({ text: t, speak: PARTICLE_SPEECH[t] ?? t, lang });
};

for (const lesson of ALL_LESSONS) {
  const lang = "ja";
  for (const c of lesson.cloze) add(c.sentence.replace("＿＿＿", c.answer), lang);
  for (const s of lesson.scramble) add(s.pieces.join(""), lang);
  for (const rows of Object.values(lesson.beginnerExamples ?? {})) for (const r of rows) add(r.text, lang);
  for (const g of lesson.inlineGrammar ?? []) for (const e of g.examples) add(e.text, lang);
  for (const line of lesson.story?.lines ?? []) add(line.text, lang);
  // Card-level text: the pieces a learner assembles and the pattern being taught.
  for (const s of lesson.scramble) for (const piece of s.pieces) add(piece, lang);
  for (const title of [...lesson.grammar, ...(lesson.inlineGrammar ?? []).map((g) => g.title)]) {
    const pattern = speakablePattern(title);
    if (pattern) add(pattern, lang);
  }
}
console.log(JSON.stringify(out));
