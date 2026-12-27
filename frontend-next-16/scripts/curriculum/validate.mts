#!/usr/bin/env tsx
/**
 * Invariant checks for the guided path (npm run validate:curriculum).
 *
 * The curriculum is ~105 hand-authored lesson files. Every rule that keeps it
 * coherent for a beginner used to live in prose (see lessons/types.ts) or in
 * someone's head, which is why each audit kept finding the same classes of
 * defect: words drilled before they were taught, vocabulary that doesn't exist
 * in the corpus, sentences a learner cannot read. This encodes those rules so
 * they fail at authoring time instead of in front of a beginner.
 *
 * Run it after ANY curriculum edit. Exits non-zero on failure.
 *
 * Checks that need a running service (ichiran for Japanese word segmentation)
 * are skipped with a warning when it is unreachable; pass --strict to make a
 * skipped check a failure (use that in CI).
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CURRICULUM, allUnitsFor, langOfUnit, type PathLang } from "../../src/content/curriculum/registry";
import type { Stage, Unit } from "../../src/content/curriculum/ja";
import {
  ALL_LESSONS,
  JA_LESSONS,
  getLessonContent,
} from "../../src/content/curriculum/lessons";
import { LESSON_LANGS } from "../../src/features/lesson-engine/langs";
import type { LessonUnitContent } from "../../src/content/curriculum/lessons/types";
import { SENTENCE_FURIGANA } from "../../src/content/curriculum/lessons/furigana";
import { sentenceBudget, sentenceUnits } from "../../src/features/lesson-engine/complexity";
import { SENTENCE_AUDIO } from "../../src/content/curriculum/lessons/sentence-audio";
import { speakablePattern } from "../../src/features/lesson-engine/patterns";

const here = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(here, "../..");
const PUBLIC = path.join(ROOT, "public");
const CORPUS = path.resolve(ROOT, "../backend/express/seeding_scripts/json_data");
const ICHIRAN = "http://localhost:5900/i-api/v1/ichiran";
const ALL_LANGS = Object.keys(CURRICULUM) as PathLang[];
const STRICT = process.argv.includes("--strict");

const HAS_KANJI = /[一-龯々]/;
const KANA_ONLY = /^[ぁ-んァ-ヶー]+$/;

const errors: string[] = [];
const warnings: string[] = [];
const skipped: string[] = [];
const fail = (unit: string, msg: string) => errors.push(`${unit}: ${msg}`);
const warn = (unit: string, msg: string) => warnings.push(`${unit}: ${msg}`);

// ---------------------------------------------------------------- corpus
/** word → s_tag, from the JSON the DB is seeded from. */
function loadCorpus(): { ja: Map<string, string> } {
  const ja = new Map<string, string>();
  for (const lvl of ["N5", "N4", "N3"]) {
    const f = path.join(CORPUS, `wordsTanos_${lvl}.json`);
    if (!fs.existsSync(f)) continue;
    for (const row of JSON.parse(fs.readFileSync(f, "utf8"))) {
      // Lesson files store the tanos batch tag ×100 ("7" → "700"), and a corpus
      // row may list several written forms ("見る 観る", "堅/硬/固い").
      for (const form of String(row.vocabulary_original).split(/[\s/]+/).filter(Boolean)) {
        if (!ja.has(form)) ja.set(form, `${row.s_tag}00`);
      }
    }
  }
  return { ja };
}

// ------------------------------------------------------- teaching order
/** Units in the order a learner meets them, with their lesson payload. */
function teachingOrder(lang: PathLang): { unit: Unit; lesson?: LessonUnitContent }[] {
  return allUnitsFor(lang).map((unit) => ({ unit, lesson: getLessonContent(unit.id) }));
}

/** Every sentence a learner reads while practising a unit. */
function sentencesOf(lesson: LessonUnitContent): { text: string; where: string }[] {
  const out: { text: string; where: string }[] = [];
  for (const c of lesson.cloze) {
    out.push({ text: c.sentence.replace("＿＿＿", c.answer), where: "cloze" });
  }
  for (const s of lesson.scramble) {
    // Each chip is rendered on its own, so each piece is what must be readable.
    for (const piece of s.pieces) out.push({ text: piece, where: "scramble piece" });
  }
  for (const g of lesson.inlineGrammar ?? []) {
    for (const e of g.examples) out.push({ text: e.text, where: `card "${g.title}"` });
  }
  for (const [title, rows] of Object.entries(lesson.beginnerExamples ?? {})) {
    for (const e of rows) out.push({ text: e.text, where: `beginner example "${title}"` });
  }
  for (const line of lesson.story?.lines ?? []) {
    out.push({ text: line.text, where: `story "${lesson.story!.title}"` });
  }
  return out;
}

// =====================================================================
// 1. Manifest ↔ lesson files line up
// =====================================================================
function checkWiring() {
  const manifestIds = new Set<string>();
  for (const lang of ALL_LANGS) {
    for (const stage of CURRICULUM[lang]) {
      for (const unit of stage.units) {
        if (manifestIds.has(unit.id)) fail(unit.id, "duplicate unit id in the manifest");
        manifestIds.add(unit.id);
        const needsLesson = unit.steps.some((s) => s.kind === "session");
        const lesson = getLessonContent(unit.id);
        if (needsLesson && !lesson) fail(unit.id, "has a session step but no lesson content");
        if (lesson && lesson.id !== unit.id) fail(unit.id, `lesson declares id "${lesson.id}"`);
        if (!unit.minutes) fail(unit.id, "no minutes estimate");
      }
    }
  }
  for (const lesson of ALL_LESSONS) {
    if (!manifestIds.has(lesson.id)) fail(lesson.id, "lesson file is not in any manifest");
  }
}

// =====================================================================
// 2. A word is taught in exactly one unit
// =====================================================================
function checkNoDuplicateVocab() {
  for (const [label, lessons] of [["ja", JA_LESSONS]] as const) {
    const seen = new Map<string, string>();
    for (const lesson of lessons) {
      for (const v of lesson.vocab) {
        const prev = seen.get(v.word);
        if (prev) fail(lesson.id, `re-teaches "${v.word}" (already taught in ${prev}) [${label}]`);
        else seen.set(v.word, lesson.id);
      }
    }
  }
}

// =====================================================================
// 3. Vocabulary exists in the corpus the SRS writes to
// =====================================================================
function checkCorpus(corpus: ReturnType<typeof loadCorpus>) {
  if (!corpus.ja.size) {
    skipped.push("corpus check (tanos JSON not found)");
    return;
  }
  for (const lesson of ALL_LESSONS) {
    for (const v of lesson.vocab) {
      const expected = corpus.ja.get(v.word);
      if (expected === undefined) {
        fail(lesson.id, `"${v.word}" is not in the tanos corpus - SRS writes and audio will not resolve`);
      } else if (expected !== v.sTag) {
        fail(lesson.id, `"${v.word}" has sTag "${v.sTag}", corpus says "${expected}"`);
      }
    }
  }
}

// =====================================================================
// 4. Drill hygiene - the shapes the quiz engine assumes
// =====================================================================
function checkDrillShapes() {
  for (const lesson of ALL_LESSONS) {
    for (const c of lesson.cloze) {
      const blanks = c.sentence.split("＿＿＿").length - 1;
      if (blanks !== 1) fail(lesson.id, `cloze needs exactly one blank: "${c.sentence}"`);
      if (c.distractors.length !== 3) fail(lesson.id, `cloze needs 3 distractors: "${c.sentence}"`);
      if (new Set(c.distractors).size !== c.distractors.length)
        fail(lesson.id, `duplicate distractors: "${c.sentence}"`);
      if (c.distractors.includes(c.answer))
        fail(lesson.id, `answer is also a distractor: "${c.sentence}"`);
      if (!c.en) fail(lesson.id, `cloze has no translation: "${c.sentence}"`);
    }
    for (const s of lesson.scramble) {
      if (s.pieces.length < 3 || s.pieces.length > 5)
        fail(lesson.id, `scramble needs 3–5 pieces: "${s.pieces.join("/")}"`);
      if (new Set(s.pieces).size !== s.pieces.length)
        fail(lesson.id, `duplicate scramble pieces: "${s.pieces.join("/")}"`);
      if (!s.en) fail(lesson.id, `scramble has no translation: "${s.pieces.join("/")}"`);
    }
    // A unit with drills but nothing to teach them from is an authoring slip.
    const teaches =
      lesson.vocab.length || (lesson.kanji?.length ?? 0) || lesson.grammar.length ||
      (lesson.inlineGrammar?.length ?? 0);
    if (!teaches) fail(lesson.id, "teaches nothing (no vocab, glyphs or grammar)");
  }
}

// =====================================================================
// 5. Every Japanese sentence is readable - full furigana coverage
// =====================================================================
function checkFurigana() {
  for (const lesson of JA_LESSONS) {
    for (const { text, where } of sentencesOf(lesson)) {
      if (!HAS_KANJI.test(text)) continue;
      const ruby = SENTENCE_FURIGANA[text];
      if (!ruby) {
        fail(lesson.id, `${where} sentence has no furigana entry: "${text}"`);
        continue;
      }
      for (const m of ruby.matchAll(/\[([^\]]*)\]/g)) {
        if (!KANA_ONLY.test(m[1])) fail(lesson.id, `furigana reading is not kana: "${m[0]}" in "${text}"`);
      }
      const bare = ruby.replace(/[一-龯々]+\[[^\]]+\]/g, "");
      for (const ch of bare) {
        if (HAS_KANJI.test(ch)) {
          fail(lesson.id, `kanji "${ch}" has no reading in "${text}"`);
          break;
        }
      }
    }
    // Cloze prompts are shown blanked - the halves must resolve too.
    for (const c of lesson.cloze) {
      for (const part of c.sentence.split("＿＿＿")) {
        if (HAS_KANJI.test(part) && !SENTENCE_FURIGANA[part])
          fail(lesson.id, `blanked cloze fragment has no furigana: "${part}"`);
      }
    }
  }
}

// =====================================================================
// 6. Nothing is drilled before it is taught
// =====================================================================
/** Japanese needs a segmenter - ichiran, when it is up. */
async function jaTokens(text: string): Promise<{ forms: string[] }[] | null> {
  let json: any;
  try {
    const res = await fetch(ICHIRAN, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text, format: "full" }),
    });
    if (!res.ok) return null;
    json = await res.json();
  } catch {
    return null;
  }
  const out: { forms: string[] }[] = [];
  const walk = (n: any) => {
    if (!Array.isArray(n)) return;
    if (typeof n[0] === "string" && n[1] && typeof n[1] === "object" && !Array.isArray(n[1])) {
      const t = n[1];
      if (!t.text) return;
      const forms = new Set<string>([t.text, String(t.reading || "").split(" ")[0]]);
      for (const c of t.conj || []) {
        const r = String(c.reading || "").split(" ")[0];
        if (r) forms.add(r);
      }
      for (const comp of t.components || []) {
        if (comp.text) forms.add(comp.text);
        for (const c of comp.conj || []) {
          const r = String(c.reading || "").split(" ")[0];
          if (r) forms.add(r);
        }
      }
      out.push({ forms: [...forms].filter(Boolean) });
      return;
    }
    n.forEach(walk);
  };
  walk(json?.data);
  return out;
}

const JA_FUNCTION_WORDS = new Set([
  "は","が","を","に","で","と","も","の","へ","から","まで","か","ね","よ","です","ます","ました",
  "ません","でした","ある","いる","する","この","その","あの","どの","ここ","そこ","あそこ","どこ",
  "これ","それ","あれ","どれ","私","僕","あなた","さん","ちゃん","くん","ない","なる","くらい",
  "ぐらい","だけ","など","もう","まだ","ちょっと","とても","すぐ","そして","でも","じゃ","ば",
  "たい","ましょう","ください","そう","よう","こと","もの","ため","とき","ながら","たら","なら",
  "田","中","田中","山田","富士山","日本語",
]);

async function checkForwardReferences() {
  for (const lang of ["ja"] as PathLang[]) {
    const taught = new Set<string>();
    let ichiranDown = false;
    for (const { unit, lesson } of teachingOrder(lang)) {
      if (!lesson) continue;
      // A unit teaches its own material before drilling it.
      lesson.vocab.forEach((v) => taught.add(v.word));
      (lesson.kanji ?? []).forEach((k) => taught.add(k.entry));
      for (const g of [...lesson.grammar, ...(lesson.inlineGrammar ?? []).map((x) => x.title)]) {
        for (const m of g.matchAll(/[一-龯々ぁ-んァ-ヶー]+/g)) taught.add(m[0]);
      }
      // Words an authored card introduces count as taught too.
      for (const g of lesson.inlineGrammar ?? []) {
        for (const chunk of [g.meaning, g.formation ?? "", ...g.examples.map((e) => e.text)]) {
          for (const m of chunk.matchAll(/[一-龯々]+/g)) {
            taught.add(m[0]);
            if (m[0].length > 1) [...m[0]].forEach((ch) => taught.add(ch));
          }
        }
      }

      for (const { text, where } of sentencesOf(lesson)) {
        {
          if (ichiranDown) continue;
          const toks = await jaTokens(text);
          if (!toks) {
            ichiranDown = true;
            continue;
          }
          const unknown: string[] = [];
          for (const t of toks) {
            const surface = t.forms[0];
            if (!HAS_KANJI.test(surface) && !/[ァ-ヶー]/.test(surface)) continue;
            if (JA_FUNCTION_WORDS.has(surface)) continue;
            if (t.forms.some((f) => taught.has(f))) continue;
            // a compound built only from taught pieces is not a new word
            if ([...surface].every((ch) => !HAS_KANJI.test(ch) || [...taught].some((w) => w.includes(ch))))
              continue;
            unknown.push(surface);
          }
          if (unknown.length)
            fail(unit.id, `${where} uses untaught ${unknown.join(", ")} - "${text}"`);
        }
      }
    }
    if (ichiranDown) {
      skipped.push("Japanese forward-reference check (ichiran unreachable on :5900)");
    }
  }
}

// =====================================================================
// 7. Assets referenced actually exist
// =====================================================================
function checkAssets() {
  for (const lesson of ALL_LESSONS) {
    const img = lesson.image;
    if (!img) continue;
    if (!fs.existsSync(path.join(PUBLIC, img.src)))
      fail(lesson.id, `image not on disk: ${img.src}`);
    if (!img.alt) fail(lesson.id, "image has no alt text");
    if (!img.credit || !img.creditUrl) fail(lesson.id, `image missing credit: ${img.src}`);
  }
  for (const lang of ALL_LANGS) {
    for (const stage of CURRICULUM[lang]) {
      for (const unit of stage.units) {
        for (const step of unit.steps) {
          if (step.kind === "video" && !("videoId" in step && step.videoId))
            fail(unit.id, "video step without a videoId");
        }
      }
    }
  }
}

// =====================================================================
// 8. Beginner-facing copy exists where the learner needs it
// =====================================================================
function checkTeachingCopy() {
  for (const lesson of ALL_LESSONS) {
    if (!lesson.canDo) fail(lesson.id, "no can-do line - the learner is told nothing up front");
    if (!lesson.title) fail(lesson.id, "no title");
    // Every cloze states its rule (full coverage authored 2026-07-30).
    for (const c of lesson.cloze) {
      if (!c.why) warn(lesson.id, `cloze without a "why": "${c.sentence}"`);
    }
    // Milestones end on a payoff: review/exam units carry a micro-story
    // (alphabet stages excepted - no sentence grammar exists yet there).
    if ((lesson.review || lesson.exam) && !lesson.story && !/^k?0\./.test(lesson.id.replace(/^k/, "k"))) {
      const stageNo = lesson.id.replace(/^k/, "").split(".")[0];
      if (stageNo !== "0") warn(lesson.id, "milestone unit without a story");
    }
  }
}

// =====================================================================
// 9b. Authored beginner examples stay inside the unit's sentence budget
// =====================================================================
function checkBeginnerExamples() {
  for (const lesson of ALL_LESSONS) {
    const lang = langOfUnit(lesson.id);
    const budget = sentenceBudget(lesson.id, lang);
    for (const [title, rows] of Object.entries(lesson.beginnerExamples ?? {})) {
      if (!lesson.grammar.includes(title))
        fail(lesson.id, `beginnerExamples key is not one of this unit's grammar points: "${title}"`);
      for (const r of rows) {
        const n = sentenceUnits(r.text, lang);
        if (n > budget)
          fail(lesson.id, `beginner example is ${n} over budget ${budget}: "${r.text}"`);
        if (!r.en) fail(lesson.id, `beginner example has no translation: "${r.text}"`);
      }
    }
    // Authored cloze and scramble are what a learner drills - hold them too.
    for (const c of lesson.cloze) {
      const text = c.sentence.replace("＿＿＿", c.answer);
      const n = sentenceUnits(text, lang);
      if (n > budget) warn(lesson.id, `cloze is ${n} vs budget ${budget}: "${text}"`);
    }
    for (const sc of lesson.scramble) {
      const text = sc.pieces.join(LESSON_LANGS[lang].joiner);
      const n = sentenceUnits(text, lang);
      if (n > budget) warn(lesson.id, `scramble is ${n} vs budget ${budget}: "${text}"`);
    }
    // Inline-card examples and the payoff story are read too.
    for (const g of lesson.inlineGrammar ?? []) {
      for (const e of g.examples) {
        const n = sentenceUnits(e.text, lang);
        if (n > budget) warn(lesson.id, `card example is ${n} over budget ${budget}: "${e.text}"`);
      }
    }
    for (const l of lesson.story?.lines ?? []) {
      const n = sentenceUnits(l.text, lang);
      if (n > budget) warn(lesson.id, `story line is ${n} over budget ${budget}: "${l.text}"`);
    }
  }
}

// =====================================================================
// 9c. Everything the learner can hear actually exists on disk
// =====================================================================
function checkAudio() {
  const onDisk = (p: string) => fs.existsSync(path.join(PUBLIC, p));
  for (const lesson of ALL_LESSONS) {
    for (const v of lesson.vocab) {
      // Japanese vocab audio is served by d-api from the same corpus that
      // ships in public/audio/vocab.
      const p = `/audio/vocab/v_${v.word}.mp3`;
      if (!onDisk(p)) fail(lesson.id, `no audio for "${v.word}" (${p})`);
    }
    for (const k of lesson.kanji ?? []) {
      const p = `/audio/japanese/kanji/k_${k.entry}.mp3`;
      if (!onDisk(p)) fail(lesson.id, `no audio for glyph "${k.entry}" (${p})`);
    }
    // Everything the learner reads on a card or in a drill needs a clip:
    // the sentence, each piece they assemble, and the pattern being taught.
    const patterns = [...lesson.grammar, ...(lesson.inlineGrammar ?? []).map((g) => g.title)]
      .map(speakablePattern)
      .filter((p): p is string => Boolean(p));
    const sentences = [
      ...lesson.cloze.map((c) => c.sentence.replace("＿＿＿", c.answer)),
      ...lesson.scramble.map((s) => s.pieces.join("")),
      ...lesson.scramble.flatMap((s) => s.pieces),
      ...Object.values(lesson.beginnerExamples ?? {}).flat().map((e) => e.text),
      ...(lesson.inlineGrammar ?? []).flatMap((g) => g.examples.map((e) => e.text)),
      ...(lesson.story?.lines ?? []).map((l) => l.text),
      ...patterns,
    ];
    for (const text of sentences) {
      if (/[=+]/.test(text)) continue; // alphabet composition cards, not speech
      const clip = SENTENCE_AUDIO[text.trim()];
      if (!clip) fail(lesson.id, `no audio: "${text}"`);
      else if (!onDisk(clip)) fail(lesson.id, `audio missing on disk: ${clip}`);
    }
  }
}

// =====================================================================
// 10. Beginner load - how much lands in one sitting
// =====================================================================
const MAX_NEW_WORDS = 10;
function checkLoad() {
  for (const lesson of ALL_LESSONS) {
    if (lesson.vocab.length > MAX_NEW_WORDS)
      warn(lesson.id, `${lesson.vocab.length} new words in one lesson (limit ${MAX_NEW_WORDS})`);
  }
}

// =====================================================================
const corpus = loadCorpus();
checkWiring();
checkNoDuplicateVocab();
checkCorpus(corpus);
checkDrillShapes();
checkFurigana();
checkAssets();
checkTeachingCopy();
checkBeginnerExamples();
checkAudio();
checkLoad();
await checkForwardReferences();

const units = ALL_LANGS.reduce((n, l) => n + allUnitsFor(l).length, 0);
const words = ALL_LESSONS.reduce((n, l) => n + l.vocab.length, 0);
console.log(
  `curriculum: ${units} units · ${ALL_LESSONS.length} lessons · ${words} words · ${Object.keys(SENTENCE_FURIGANA).length} furigana entries`
);

if (warnings.length) {
  console.log(`\n${warnings.length} warning(s):`);
  for (const w of warnings.slice(0, 40)) console.log("  ~", w);
  if (warnings.length > 40) console.log(`  … ${warnings.length - 40} more`);
}
for (const s of skipped) console.log(`\n! skipped: ${s}`);

if (errors.length) {
  console.error(`\n${errors.length} error(s):`);
  for (const e of errors) console.error("  ✗", e);
  process.exit(1);
}
if (STRICT && skipped.length) {
  console.error("\n--strict: a check was skipped");
  process.exit(1);
}
console.log("\nall curriculum invariants hold ✓");
