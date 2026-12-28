// Question generation for guided-lesson drills (/learn/lesson/[unitId]).
// Beginner-appropriate types only - no monolingual definitions (those live in
// the JLPT vocab quiz). Questions render through the shared <QuizEngine />.

import { QuizQuestion } from "@/components/quiz/types";
import { withinBudget } from "./complexity";
import { LESSON_LANGS, type LessonLang } from "./langs";
import {
  feedbackReading,
  promptReading,
  sentenceClip,
  wordChoiceRuby,
  wordFeedbackReading,
  wordPromptReading,
} from "./reading";
import type {
  LessonCloze,
  LessonKanji,
  LessonUnitContent,
  LessonVocab,
} from "@/content/curriculum/lessons/types";

export type { LessonLang } from "./langs";

export interface GrammarExample {
  jp: string;
  romaji?: string;
  en: string;
  grammar_audio?: string;
}

export interface GrammarDetail {
  title: string;
  /** Authored in the lesson file - no reference page to link to. */
  inline?: boolean;
  short_explanation?: string;
  long_explanation?: string;
  formation?: string;
  examples: GrammarExample[];
  /** Inline cards only: a tool that drills the pattern. */
  practice?: { href: string; label: string };
  /** Card heading when the title is not the pattern itself. */
  heading?: string;
  /** The pattern as spoken on the card; null = nothing speakable. Unset = derived from the title. */
  speak?: string | null;
}

/** Vocabulary audio, served statically (see LESSON_LANGS). */
export const vocabAudioSrc = (word: string, lang: LessonLang = "ja") => LESSON_LANGS[lang].vocabAudio(word);

/** Glyph-entry audio (kanji course entries). */
export const kanjiAudioSrc = (k: LessonKanji, lang: LessonLang = "ja") => LESSON_LANGS[lang].glyphAudio(k);

export const grammarHref = (title: string, lang: LessonLang = "ja") => LESSON_LANGS[lang].grammarHref(title);

/** New words are introduced (and drilled) this many at a time. */
export const VOCAB_BATCH = 5;

/**
 * Example sentences come from the grammar reference DB, which is written for
 * reference pages - not for lesson one. Unfiltered, a beginner meeting は
 * could be shown two clauses, three unknown words and a politeness style
 * three stages away. This scores how far an example is
 * beyond a learner who knows `taught`; lower is gentler.
 */
export function exampleDifficulty(
  text: string,
  taught: Set<string>,
  lang: LessonLang
): number {
  const body = text.replace(/[。.！!？?\s]+$/, "");
  const clauses = (body.match(/[、,，。.]/g) ?? []).length;
  let unknown = 0;
  // Japanese is unspaced - count characters the learner has never met.
    for (const ch of body) {
      if (!/[一-龯々]/.test(ch)) continue;
      if (![...taught].some((w) => w.includes(ch))) unknown++;
    }
  return unknown * 10 + clauses * 8 + Math.max(0, body.length - 12);
}

/** Above this, an example teaches nothing - better to ask no question at all. */
const MAX_EXAMPLE_DIFFICULTY = 25;

/**
 * The gentlest usable examples for a grammar point, easiest first.
 * Length is a hard gate, not part of the score: a long sentence is where a
 * beginner stops reading, however familiar its words are.
 */
export function rankExamples(
  examples: GrammarExample[],
  taught: Set<string>,
  lang: LessonLang,
  unitId: string
): GrammarExample[] {
  return examples
    .filter((e) => e.jp && e.en && withinBudget(e.jp, unitId, lang))
    .map((e) => ({ e, d: exampleDifficulty(e.jp, taught, lang) }))
    .sort((a, b) => a.d - b.d)
    .filter(({ d }) => d <= MAX_EXAMPLE_DIFFICULTY)
    .map(({ e }) => e);
}

const shuffle = <T,>(arr: T[]): T[] => {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
};

const toChoices = (
  labels: string[],
  correctLabel: string,
  lang: LessonLang | "en",
  rubyOf?: (label: string) => string | undefined
) => {
  const choices = shuffle(labels).map((label, i) => ({
    id: `c${i}`,
    label,
    lang,
    ...(rubyOf?.(label) ? { ruby: rubyOf(label) } : {}),
  }));
  return { choices, correctId: choices.find((c) => c.label === correctLabel)!.id };
};

/** Furigana over each Japanese word choice - looked up from the vocab rows on offer. */
const wordRubyOf = (rows: LessonVocab[], lang: LessonLang) => (label: string) => {
  const row = rows.find((r) => r.word === label);
  return row ? wordChoiceRuby(row, lang) : undefined;
};

/** 3 distractor vocab with distinct meanings, unit words first. */
function vocabDistractors(target: LessonVocab, pool: LessonVocab[]): LessonVocab[] {
  const seen = new Set([target.meaning, target.word]);
  const picked: LessonVocab[] = [];
  for (const it of shuffle(pool)) {
    if (picked.length >= 3) break;
    if (seen.has(it.word) || seen.has(it.meaning)) continue;
    seen.add(it.word);
    seen.add(it.meaning);
    picked.push(it);
  }
  return picked;
}

const vocabFeedback = (v: LessonVocab, lang: LessonLang) => ({
  title: v.word,
  ...wordFeedbackReading(v, lang),
  meaning: v.meaning,
  audioSrc: vocabAudioSrc(v.word, lang),
});

function genWordMeaning(target: LessonVocab, pool: LessonVocab[], lang: LessonLang): QuizQuestion | null {
  const d = vocabDistractors(target, pool);
  if (d.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.meaning, ...d.map((x) => x.meaning)],
    target.meaning,
    "en"
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: "Meaning",
    prompt: {
      main: target.word,
      mainLang: lang,
      ...wordPromptReading(target, lang),
      playable: vocabAudioSrc(target.word, lang),
    },
    choices,
    correctId,
    feedback: vocabFeedback(target, lang),
  };
}

function genMeaningWord(target: LessonVocab, pool: LessonVocab[], lang: LessonLang): QuizQuestion | null {
  const d = vocabDistractors(target, pool);
  if (d.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.word, ...d.map((x) => x.word)],
    target.word,
    lang,
    wordRubyOf([target, ...d], lang)
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: "Word",
    prompt: { main: target.meaning, mainLang: "en" },
    choices,
    correctId,
    feedback: vocabFeedback(target, lang),
  };
}

function genListening(target: LessonVocab, pool: LessonVocab[], lang: LessonLang): QuizQuestion | null {
  // Homophones (他 / 她, both tā) sound identical - never offer one as the other's distractor.
  const d = vocabDistractors(target, pool.filter((v) => v.word === target.word || v.kana !== target.kana));
  if (d.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.word, ...d.map((x) => x.word)],
    target.word,
    lang,
    wordRubyOf([target, ...d], lang)
  );
  return {
    id: "",
    itemKey: `word:${target.word}`,
    modeLabel: "Listening",
    prompt: {
      main: target.word, // never rendered - audio prompt replaces it
      mainLang: lang,
      audioSrc: vocabAudioSrc(target.word, lang),
      hint: target.meaning,
    },
    choices,
    correctId,
    feedback: vocabFeedback(target, lang),
  };
}

/** Native half of a DB grammar title - "Noun は～ (Noun wa〜)" → "Noun は～". */
const nativeGrammarTitle = (title: string): string =>
  title
    .replace(/\s*\[[^\]]*\]\s*/g, " ")
    .replace(/\s*[（(][^）)]*[）)]\s*$/, "")
    .trim() || title;

/**
 * The rule behind a cloze answer: the authored line when there is one, else
 * the explanation of whichever grammar point the answer belongs to.
 */
function clozeNote(item: LessonCloze, details: GrammarDetail[]): string | undefined {
  if (item.why) return item.why;
  const match =
    details.find((d) => nativeGrammarTitle(d.title).includes(item.answer)) ?? details[0];
  const text = match?.short_explanation?.trim();
  return text && text.length <= 200 ? text : undefined;
}

function genCloze(
  item: LessonCloze,
  lang: LessonLang,
  details: GrammarDetail[] = [],
  pool: LessonVocab[] = []
): QuizQuestion {
  const { choices, correctId } = toChoices(
    [item.answer, ...item.distractors],
    item.answer,
    lang,
    wordRubyOf(pool, lang)
  );
  return {
    id: "",
    itemKey: `cloze:${item.sentence}`,
    modeLabel: "Fill the blank",
    // en shown under the sentence - adverb/connector blanks are only
    // unambiguous with the meaning visible (particles don't leak through it).
    prompt: {
      main: item.sentence,
      mainLang: lang,
      ...promptReading(item.sentence, lang, "cloze"),
      sub: item.en,
    },
    choices,
    correctId,
    feedback: {
      title: item.sentence.replace("＿＿＿", item.answer),
      lang,
      audioSrc: sentenceClip(item.sentence.replace("＿＿＿", item.answer), lang),
      ...feedbackReading(item.sentence.replace("＿＿＿", item.answer), lang),
      meaning: item.en,
      note: clozeNote(item, details),
    },
  };
}

const kanjiFeedback = (k: LessonKanji, lang: LessonLang) => ({
  title: k.entry,
  titleSub: k.reading,
  meaning: `${k.exampleWord}（${k.exampleReading}）- ${k.meaning}`,
  audioSrc: kanjiAudioSrc(k, lang),
  // Stroke panels are KanjiVG-backed - Japanese only.
  strokeChar: lang === "ja" ? k.entry[0] : undefined,
});

/** Glyph → reading. */
function genKanjiReading(target: LessonKanji, pool: LessonKanji[], lang: LessonLang): QuizQuestion | null {
  const d = shuffle(pool.filter((k) => k.reading !== target.reading && k.entry !== target.entry)).slice(0, 3);
  if (d.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.reading, ...d.map((k) => k.reading)],
    target.reading,
    "en"
  );
  return {
    id: "",
    itemKey: `kanji:${target.entry}`,
    modeLabel: "Reading",
    prompt: { main: target.entry, mainLang: lang, hint: target.meaning },
    choices,
    correctId,
    feedback: kanjiFeedback(target, lang),
  };
}

/** Meaning + reading → glyph (2×2 big-glyph choices). */
function genKanjiGlyph(target: LessonKanji, pool: LessonKanji[], lang: LessonLang): QuizQuestion | null {
  const d = shuffle(pool.filter((k) => k.entry !== target.entry && k.meaning !== target.meaning)).slice(0, 3);
  if (d.length < 3) return null;
  const { choices, correctId } = toChoices(
    [target.entry, ...d.map((k) => k.entry)],
    target.entry,
    lang
  );
  return {
    id: "",
    itemKey: `kanji:${target.entry}`,
    modeLabel: "Which kanji?",
    prompt: { main: target.meaning, mainLang: "en", sub: target.exampleReading },
    choices,
    correctId,
    glyphChoices: true,
    feedback: kanjiFeedback(target, lang),
  };
}

/**
 * Sentence listening - the drill closest to real immersion: hear a whole
 * sentence (no text shown) and pick what it means. Built from the voiced
 * example sentences that ship with every grammar point.
 */
function genSentenceListening(
  detail: GrammarDetail,
  example: GrammarExample,
  distractorPool: GrammarExample[],
  lang: LessonLang
): QuizQuestion | null {
  if (!example.grammar_audio) return null;
  const others = shuffle(
    distractorPool.filter((e) => e.jp !== example.jp && e.en !== example.en)
  ).slice(0, 3);
  if (others.length < 3) return null;
  const { choices, correctId } = toChoices(
    [example.en, ...others.map((e) => e.en)],
    example.en,
    "en"
  );
  return {
    id: "",
    itemKey: `listen:${example.jp}`,
    modeLabel: "Listening",
    prompt: {
      main: example.jp, // hidden - the audio button replaces it
      mainLang: lang,
      audioSrc: example.grammar_audio,
      hint: example.romaji, // on-demand scaffold; revealing costs the combo
    },
    choices,
    correctId,
    feedback: {
      title: example.jp,
      lang,
      ...feedbackReading(example.jp, lang),
      meaning: example.en,
      audioSrc: example.grammar_audio,
      ...(detail.inline
        ? {}
        : { link: { href: grammarHref(detail.title, lang), label: "Full grammar lesson →" } }),
    },
  };
}

function genTranslation(
  detail: GrammarDetail,
  example: GrammarExample,
  distractorPool: GrammarExample[],
  lang: LessonLang
): QuizQuestion | null {
  const others = shuffle(
    distractorPool.filter((e) => e.jp !== example.jp && e.en !== example.en)
  ).slice(0, 3);
  if (others.length < 3) return null;
  const { choices, correctId } = toChoices(
    [example.en, ...others.map((e) => e.en)],
    example.en,
    "en"
  );
  return {
    id: "",
    itemKey: `grammar:${detail.title}`,
    modeLabel: "Translate",
    prompt: {
      main: example.jp,
      mainLang: lang,
      ...promptReading(example.jp, lang, "plain"),
      hint: example.romaji,
      // The answer is the English meaning, so hearing it gives nothing away.
      playable: example.grammar_audio || sentenceClip(example.jp, lang),
    },
    choices,
    correctId,
    feedback: {
      title: example.jp,
      lang,
      ...feedbackReading(example.jp, lang),
      meaning: example.en,
      audioSrc: example.grammar_audio || undefined,
      ...(detail.inline
        ? {}
        : { link: { href: grammarHref(detail.title, lang), label: "Full grammar lesson →" } }),
    },
  };
}

/** Interleave typed question groups so consecutive questions vary. */
function weave(groups: QuizQuestion[][]): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  const queues = groups.map((g) => [...g]);
  while (queues.some((q) => q.length > 0)) {
    for (const q of queues) {
      const item = q.shift();
      if (item) out.push(item);
    }
  }
  return out;
}

export interface LessonQuestionSet {
  questions: QuizQuestion[];
  /** Listening questions carry audio that may be unavailable (dev without
   *  d-api, missing clip) - the player preflights these and drops failures. */
  audioPreflight: string[];
}

/**
 * Build the drill queue for a unit: vocab MC (meaning/word/listening),
 * authored cloze, and grammar-example translation MC. Review units drill
 * extra vocab + cloze from earlier units in the stage; exams pull a bigger
 * review slice.
 */
export function buildLessonQuestions(
  content: LessonUnitContent,
  grammarDetails: GrammarDetail[],
  reviewPool: LessonVocab[],
  reviewCloze: LessonCloze[] = [],
  lang: LessonLang = "ja"
): LessonQuestionSet {
  const pool = [...content.vocab, ...reviewPool];
  const vocab = shuffle(content.vocab);

  // Every word is met twice - recognise it, then produce it - in batches of
  // five. A beginner sees five words, identifies them, recalls them, and only
  // then meets the next five. (Before this, words were partitioned one
  // question each and the tenth word was never drilled at all.)
  const batches: QuizQuestion[][] = [];
  for (let i = 0; i < vocab.length; i += VOCAB_BATCH) {
    const batch = vocab.slice(i, i + VOCAB_BATCH);
    const recognise = batch
      .map((v) => genWordMeaning(v, pool, lang))
      .filter(Boolean) as QuizQuestion[];
    // Recall is harder; a couple per batch become listening for variety.
    const recall = batch
      .map((v, j) =>
        j % 3 === 2 ? genListening(v, pool, lang) ?? genMeaningWord(v, pool, lang)
                    : genMeaningWord(v, pool, lang)
      )
      .filter(Boolean) as QuizQuestion[];
    batches.push([...recognise, ...recall]);
  }
  const listening = batches.flat().filter((q) => q.modeLabel === "Listening");

  // Review units re-drill earlier vocab + cloze alongside their own.
  const reviewVocabCount = content.exam ? 8 : content.review ? 4 : 0;
  const reviewClozeCount = content.exam ? 4 : content.review ? 3 : 0;
  const reviewExtra = shuffle(reviewPool)
    .slice(0, reviewVocabCount)
    .map((v) => genWordMeaning(v, pool, lang))
    .filter(Boolean) as QuizQuestion[];
  const reviewClozeQs = shuffle(reviewCloze)
    .slice(0, reviewClozeCount)
    .map((c) => genCloze(c, lang, grammarDetails, pool));

  const cloze = [
    ...content.cloze.map((c) => genCloze(c, lang, grammarDetails, pool)),
    ...reviewClozeQs,
  ];

  const translation: QuizQuestion[] = [];
  const sentenceListening: QuizQuestion[] = [];
  const distractorPool = grammarDetails.flatMap((d) => d.examples);
  // What the learner can already read - drives which examples are usable.
  const taughtWords = new Set(pool.map((v) => v.word));
  (content.kanji ?? []).forEach((k) => taughtWords.add(k.entry));
  // Cap at 5 - Stage 2 sessions group up to 8 light grammar points.
  for (const detail of shuffle(grammarDetails).slice(0, 5)) {
    const usable = rankExamples(detail.examples, taughtWords, lang, content.id);
    const example = usable[0];
    if (!example) continue; // every example is beyond this learner - skip it
    const q = genTranslation(detail, example, distractorPool, lang);
    if (q) translation.push(q);
    // A different example becomes an ear-training question (max 2/session).
    if (sentenceListening.length < 2) {
      const heard = usable.find((e) => e.grammar_audio && e.jp !== example.jp) ?? null;
      const ql = heard && genSentenceListening(detail, heard, distractorPool, lang);
      if (ql) sentenceListening.push(ql);
    }
  }

  // Kanji units (quick-kanji entries) drill readings + glyph recognition.
  const kanjiPool = content.kanji ?? [];
  const kanjiShuffled = shuffle(kanjiPool);
  const kanjiReadings = kanjiShuffled
    .slice(0, 7)
    .map((k) => genKanjiReading(k, kanjiPool, lang))
    .filter(Boolean) as QuizQuestion[];
  const kanjiGlyphs = kanjiShuffled
    .slice(7, 13)
    .map((k) => genKanjiGlyph(k, kanjiPool, lang))
    .filter(Boolean) as QuizQuestion[];

  // Difficulty ramp: meet the words, then use them. Sentences never arrive
  // before the words in them have been practised.
  const glyphs = weave([kanjiReadings, kanjiGlyphs]);
  const sentences = weave([cloze, translation, sentenceListening, reviewExtra]);
  const questions = [...glyphs, ...batches.flat(), ...sentences].map((q, i) => ({
    ...q,
    id: `L${i}-${q.itemKey}`,
  }));

  return {
    questions,
    audioPreflight: [...listening, ...sentenceListening]
      .map((q) => q.prompt.audioSrc)
      .filter(Boolean) as string[],
  };
}
