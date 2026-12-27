// Contrast drill for Mix-ups: every choice is a member of the same group, so
// the only way to answer is to tell the look-alikes apart. Groups are
// interleaved (never two questions from one group back to back when the round
// has more than one group) - interleaving similar categories is what trains
// discrimination (Kornell & Bjork 2008; Birnbaum et al. 2013).

import type { QuizChoice, QuizFeedback, QuizQuestion } from "@/components/quiz/types";
import type { MixupGroup, MixupMember } from "@/data/mixups/types";
import { GENERATED, imageOf, mixupKey, readingsOf, wordClipOf, wordFacts } from "./data";
import { replaceSpan, stripRuby, surfaceSpan } from "./ruby";

export type MixupQuestionType =
  | "which"
  | "blank"
  | "meaning"
  | "context"
  | "reading"
  | "hear"
  | "listen"
  | "particle"
  | "stroke"
  | "picture";

/** KanjiVG stroke paths by kanji (from strokes.json) - passed in, never imported, to keep it out of client bundles. */
export type StrokeMap = Record<string, string[]>;

const TYPE_LABEL: Record<MixupQuestionType, string> = {
  which: "Which one",
  blank: "Fill the word",
  meaning: "Meaning",
  context: "In context",
  reading: "Reading",
  hear: "Pitch",
  listen: "Listening",
  particle: "が or を",
  stroke: "Tap the stroke",
  picture: "Picture",
};

const isWordFamily = (g: MixupGroup) => g.family !== "kanji";
/** What the learner picks between: the spelling, or the reading (同形異音, and the ear pairs - the kana IS the difference). */
const answerOf = (g: MixupGroup, m: MixupMember) =>
  g.family === "dokei" || g.family === "minimal"
    ? m.reading ?? m.text
    : // 自他: 開く is also read ひらく (transitive), so the reading pins the verb meant.
      g.family === "tadoushi"
      ? `${m.text}（${m.reading}）`
      : m.text;
const KANJI_CHAR = /[一-龯㐀-䶿々]/;

type Rng = () => number;

function shuffle<T>(xs: T[], rng: Rng): T[] {
  const a = [...xs];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function toChoices(labels: string[], correct: string, lang: "ja" | "en", rng: Rng) {
  const choices: QuizChoice[] = shuffle(labels, rng).map((label, i) => ({ id: `c${i}`, label, lang }));
  return { choices, correctId: choices.find((c) => c.label === correct)!.id };
}

function wordFeedback(group: MixupGroup, target: MixupMember): QuizFeedback {
  const examples = (target.sentences ?? []).map((snt) => {
    const plain = stripRuby(snt.jp);
    return { word: plain, reading: "", english: snt.en, audioSrc: GENERATED.audio[plain] };
  });
  return {
    title: target.text,
    ...(target.reading ? { titleSub: `【${target.reading}】` } : {}),
    meaning: target.meaning,
    note: group.tell,
    glyphNote: true,
    examples,
    audioSrc: wordClipOf(target) ?? examples[0]?.audioSrc,
    kanjiLinks: [...new Set([...target.text].filter((ch) => KANJI_CHAR.test(ch)))],
    link: { href: `/japanese/mix-ups/${group.slug}`, label: "See the difference →" },
    // Word and picture together - the photo is what makes 箸 stick apart from 橋.
    ...(imageOf(group, target) ? { image: { src: imageOf(group, target)!.src, alt: imageOf(group, target)!.alt } } : {}),
  };
}

export function feedbackFor(group: MixupGroup, target: MixupMember): QuizFeedback {
  if (isWordFamily(group)) return wordFeedback(group, target);
  const r = readingsOf(target.text);
  const examples = target.examples
    .map(wordFacts)
    .filter((w): w is NonNullable<typeof w> => !!w)
    .slice(0, 2)
    .map((w) => ({ word: w.word, reading: w.kana, english: w.english, audioSrc: w.audio }));
  return {
    title: target.text,
    meaning: target.meaning,
    note: group.tell,
    glyphNote: true,
    ...(r.on.length ? { onReadings: r.on } : {}),
    ...(r.kun.length ? { kunReadings: r.kun } : {}),
    examples,
    audioSrc: examples[0]?.audioSrc,
    kanjiLinks: group.members.map((m) => m.text),
    strokeChar: target.text,
    link: { href: `/japanese/mix-ups/${group.slug}`, label: "See the difference →" },
  };
}

/** One example of `target` whose blanked form only one member can fill. */
function blankableExample(group: MixupGroup, target: MixupMember, rng: Rng) {
  const others = group.members.filter((m) => m !== target);
  const usable = target.examples
    .map(wordFacts)
    .filter((w): w is NonNullable<typeof w> => !!w && w.word.includes(target.text))
    // A distractor that also spells a real example word with the same reading would make two answers right.
    .filter((w) => others.every((o) => wordFacts(w.word.replace(target.text, o.text))?.kana !== w.kana));
  return usable.length ? usable[Math.floor(rng() * usable.length)] : null;
}

/** Word families: sentence, which-word/reading, and meaning questions. */
function makeWordQuestion(
  group: MixupGroup,
  target: MixupMember,
  type: MixupQuestionType,
  rng: Rng
): QuizQuestion | null {
  const answers = group.members.map((m) => answerOf(group, m));
  if (new Set(answers).size !== answers.length) return null;
  const base = {
    id: `${group.slug}:${type}:${answerOf(group, target)}`,
    itemKey: mixupKey(group.slug),
    modeLabel: TYPE_LABEL[type],
    feedback: feedbackFor(group, target),
  };
  const dokei = group.family === "dokei";
  const key = `${target.text}|${target.reading}`;

  if (type === "hear") {
    // Pitch listening: only clips whose F0 shape passed pitch_gate.py exist here.
    const clip = group.family === "homophone" ? GENERATED.pitchAudio[key] : undefined;
    if (!clip) return null;
    return {
      ...base,
      prompt: {
        main: "Which word did you hear?",
        mainLang: "en",
        sub: `They all sound like ${target.reading} - listen to the pitch.`,
        audioSrc: clip,
      },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }
  if (type === "listen") {
    const clip = group.family === "minimal" ? GENERATED.wordAudio[key] : undefined;
    if (!clip) return null;
    return {
      ...base,
      prompt: { main: "Which did you hear?", mainLang: "en", sub: "Listen for the one sound that differs.", audioSrc: clip },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }
  if (type === "picture") {
    // The photo stands in for the English gloss: pick the word it shows.
    const photo = imageOf(group, target);
    if (!photo) return null;
    const shared = group.members.every((m) => m.reading === target.reading);
    return {
      ...base,
      prompt: {
        main: "Which word fits the picture?",
        mainLang: "en",
        sub: shared
          ? `${group.members.length === 2 ? "Both" : "They all"} read ${target.reading}.`
          : "They differ by one sound.",
        image: { src: photo.src, alt: photo.alt },
      },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }
  if (type === "particle") {
    // 自他: the verb is masked outright (its kana would give it away); the particle decides.
    if (group.family !== "tadoushi") return null;
    const pool = target.sentences ?? [];
    const snt = pool[Math.floor(rng() * pool.length)];
    if (!snt || !target.reading) return null;
    const span = surfaceSpan(target.text, target.reading, snt.surface ?? target.text);
    if (!span || !snt.jp.includes(span.ruby)) return null;
    const ruby = snt.jp.replace(span.ruby, "＿＿");
    return {
      ...base,
      prompt: { main: stripRuby(ruby), mainLang: "ja", ruby, sub: "Which verb fits? Look at the particle.", hint: snt.en },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }

  if (type === "context" || type === "reading") {
    if (group.family === "tadoushi" || group.family === "minimal") return null;
    if ((type === "reading") !== dokei) return null;
    const pool = target.sentences ?? [];
    const snt = pool[Math.floor(rng() * pool.length)];
    if (!snt || !target.reading) return null;
    const span = surfaceSpan(target.text, target.reading, snt.surface ?? target.text);
    if (!span) return null;
    // 音/訓: show the sound, ask for the spelling. 読: show the spelling, ask for the sound.
    const ruby = replaceSpan(snt.jp, span, dokei ? snt.surface ?? target.text : span.kana);
    if (!ruby) return null;
    const audio = GENERATED.audio[stripRuby(snt.jp)];
    return {
      ...base,
      prompt: {
        main: stripRuby(ruby),
        mainLang: "ja",
        ruby,
        sub: dokei ? "How is the bracketed word read here?" : "Which spelling fits the bracket?",
        hint: snt.en,
        // Hearing the sentence can't give a spelling away - but it IS the answer to a reading question.
        ...(!dokei && audio ? { playable: audio } : {}),
      },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }
  if (type === "which") {
    return {
      ...base,
      prompt: {
        main: target.meaning,
        mainLang: "en",
        sub: dokei
          ? `Which reading of ${target.text} means this?`
          : group.family === "minimal"
            ? "Which one means this?"
            : "Which word means this?",
      },
      ...toChoices(answers, answerOf(group, target), "ja", rng),
    };
  }
  if (type === "meaning") {
    const meanings = group.members.map((m) => m.meaning);
    if (new Set(meanings).size !== meanings.length) return null;
    return {
      ...base,
      prompt: {
        main: target.text,
        mainLang: "ja",
        sub: dokei || group.family === "minimal" ? `Read ${target.reading} - what does it mean?` : "What does it mean?",
      },
      ...toChoices(meanings, target.meaning, "en", rng),
    };
  }
  return null;
}

export function makeQuestion(
  group: MixupGroup,
  target: MixupMember,
  type: MixupQuestionType,
  rng: Rng = Math.random,
  strokes?: StrokeMap
): QuizQuestion | null {
  if (isWordFamily(group)) return makeWordQuestion(group, target, type, rng);
  if (type !== "which" && type !== "blank" && type !== "meaning" && type !== "stroke") return null;
  const glyphs = group.members.map((m) => m.text);
  const base = {
    id: `${group.slug}:${type}:${target.text}`,
    itemKey: mixupKey(group.slug),
    modeLabel: TYPE_LABEL[type],
    feedback: feedbackFor(group, target),
  };
  if (type === "which") {
    return {
      ...base,
      prompt: { main: target.meaning, mainLang: "en", sub: "Which kanji is it?" },
      ...toChoices(glyphs, target.text, "ja", rng),
      glyphChoices: true,
    };
  }
  if (type === "stroke") {
    // The learner is told which kanji it is and must find what sets it apart -
    // attention on the telling strokes, not recognition.
    const paths = strokes?.[target.text];
    const telling = GENERATED.diff[group.slug]?.[target.text] ?? [];
    // Only the look-alikes these strokes really rule out (the build checks it:
    // 白's tick tells it from 日, not from 自, which has one too).
    const ruledOut = (GENERATED.strokeVs[group.slug]?.[target.text] ?? [])
      .map((t) => group.members.find((m) => m.text === t))
      .filter((m): m is MixupMember => !!m);
    // No telling stroke (母's difference is 毎's hat), or so many that a random
    // tap is a fair bet: no question.
    if (!paths?.length || !ruledOut.length || !telling.length || telling.length * 2 > paths.length || telling.some((i) => i >= paths.length))
      return null;
    const quoted = (m: MixupMember) => `“${m.meaning.split(/[,;]/)[0].trim()}”`;
    const others = ruledOut.map(quoted);
    const not = others.length > 1 ? `${others.slice(0, -1).join(", ")} or ${others[others.length - 1]}` : others[0];
    return {
      ...base,
      prompt: { main: target.text, mainLang: "ja", sub: `Tap a stroke that makes it ${quoted(target)}, not ${not}.` },
      choices: [],
      correctId: `s${telling[0]}`,
      strokePick: { paths, correct: telling },
    };
  }
  if (type === "blank") {
    const ex = blankableExample(group, target, rng);
    if (!ex) return null;
    return {
      ...base,
      prompt: {
        main: ex.word.replace(target.text, "□"),
        mainLang: "ja",
        sub: `${ex.kana} · ${ex.english}`,
        ...(ex.audio ? { playable: ex.audio } : {}),
      },
      ...toChoices(glyphs, target.text, "ja", rng),
      glyphChoices: true,
    };
  }
  const meanings = group.members.map((m) => m.meaning);
  if (new Set(meanings).size !== meanings.length) return null;
  return {
    ...base,
    prompt: { main: target.text, mainLang: "ja", sub: "What does it mean?", big: true },
    ...toChoices(meanings, target.meaning, "en", rng),
  };
}

const TYPES_BY_FAMILY: Record<string, MixupQuestionType[]> = {
  kanji: ["which", "blank", "meaning", "stroke"],
  homophone: ["context", "hear", "which", "meaning", "picture"],
  dojikun: ["context", "which", "meaning", "picture"],
  dokei: ["reading", "which", "meaning"],
  minimal: ["listen", "which", "meaning", "picture"],
  tadoushi: ["particle", "which", "meaning"],
};

/**
 * `count` questions for one group. Every question type gets a turn before any
 * repeats, and a type falls back to another member when one can't carry it
 * (端 has no verified pitch clip, so "hear" plays 箸 or 橋 instead).
 */
function questionsForGroup(group: MixupGroup, count: number, rng: Rng, strokes?: StrokeMap): QuizQuestion[] {
  const out: QuizQuestion[] = [];
  const members = shuffle(group.members, rng);
  // Word families lead with the sentence question - context is the real skill.
  const pool = TYPES_BY_FAMILY[group.family] ?? TYPES_BY_FAMILY.kanji;
  const types = isWordFamily(group) ? [pool[0], ...shuffle(pool.slice(1), rng)] : shuffle(pool, rng);
  for (let round = 0; out.length < count && round < count; round++) {
    for (let t = 0; t < types.length && out.length < count; t++) {
      for (let k = 0; k < members.length; k++) {
        const q = makeQuestion(group, members[(round + t + k) % members.length], types[t], rng, strokes);
        if (q && !out.some((o) => o.id === q.id)) {
          out.push(q);
          break;
        }
      }
    }
  }
  return out;
}

/**
 * A drill round over `groups`. Weaker groups (fewer first-try corrects) come
 * first; questions are dealt round-robin across groups so neighbours differ.
 */
export function buildRound(
  groups: MixupGroup[],
  size: number,
  mastery: Record<string, { correct: number; attempts: number }> = {},
  rng: Rng = Math.random,
  strokes?: StrokeMap
): QuizQuestion[] {
  if (!groups.length) return [];
  const perGroup = groups.length === 1 ? size : 2;
  const ranked = shuffle(groups, rng).sort(
    (a, b) => (mastery[mixupKey(a.slug)]?.correct ?? 0) - (mastery[mixupKey(b.slug)]?.correct ?? 0)
  );
  const chosen = ranked.slice(0, Math.max(1, Math.ceil(size / perGroup)));
  const decks = chosen.map((g) => questionsForGroup(g, perGroup, rng, strokes));
  const round: QuizQuestion[] = [];
  for (let i = 0; round.length < size && decks.some((d) => i < d.length); i++) {
    for (const d of decks) if (i < d.length && round.length < size) round.push(d[i]);
  }
  return round.map((q, i) => ({ ...q, id: `${q.id}:${i}` }));
}
