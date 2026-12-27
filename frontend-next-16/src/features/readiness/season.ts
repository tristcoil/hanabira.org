/**
 * A season of episodes -> one coverage readout and one study plan
 * (docs/WATCH_READINESS.md).
 *
 * The per-item gap plan (features/coverage/gap.ts) answers "what closes the
 * gap in this one video" and stops at 25 words, because past that it is a
 * syllabus. For a whole show the syllabus is the question - "what do I need to
 * know to watch this?" - so this plans further, reports milestones along the
 * way (25 words -> 88%, 50 -> 91%), and values a word by how many episodes it
 * recurs in: a word in 9 of 12 episodes pays off nine times, while a word one
 * episode repeats 30 times (the dish in the cooking episode) pays off once.
 *
 * Pure: the caller fetches known words and corpus reach.
 */
import { computeCoverage } from "@/features/coverage/coverage";
import type { KnownWords } from "@/features/coverage/knownWords";
import {
  RARITY_DOC_THRESHOLD,
  RARITY_PENALTY,
  REACH_WEIGHT,
  WARMTH_WEIGHT,
  type WordReach,
} from "@/features/coverage/gap";
import { isStudyWorthy } from "@/features/parser/studyWorthy";
import type { StudyLang } from "@/lib/studyLang";

export interface MeasuredEpisode {
  name: string;
  label: string;
  episode: number | null;
  words: [string, number][];
  totalTokens: number;
}

export interface SeasonWord {
  word: string;
  /** Occurrences across the season. */
  count: number;
  /** Episodes the word appears in. */
  episodes: number;
}

export interface Season {
  episodes: MeasuredEpisode[];
  /** Every word in the season, most frequent first. */
  words: SeasonWord[];
  totalTokens: number;
}

/** The longest plan offered - a syllabus, never a flood. */
export const SEASON_PLAN_MAX = 100;
/** Words go to reviews in batches this size. */
export const SEASON_BATCH = 25;
/** Candidates sent for corpus reach (the endpoint's cap). */
export const REACH_POOL = 200;

export function buildSeason(episodes: MeasuredEpisode[]): Season {
  const byWord = new Map<string, SeasonWord>();
  let totalTokens = 0;
  for (const ep of episodes) {
    totalTokens += ep.totalTokens;
    for (const [word, count] of ep.words) {
      const entry = byWord.get(word);
      if (entry) {
        entry.count += count;
        entry.episodes += 1;
      } else {
        byWord.set(word, { word, count, episodes: 1 });
      }
    }
  }
  const words = Array.from(byWord.values()).sort((a, b) => b.count - a.count);
  return { episodes, words, totalTokens };
}

export const seasonPairs = (season: Season): [string, number][] =>
  season.words.map((w) => [w.word, w.count]);

/**
 * Hiragana subsidiary verbs - 〜てみる, 〜てしまう, 〜ておく, 〜てくれる -
 * are grammar patterns, and a dictionary glosses them as their rarest main-verb
 * sense (みる -> "to examine (medically)"). Kept out of the plan; 見る, 上げる
 * and the other kanji forms stay eligible. They still count toward coverage.
 */
const SUBSIDIARY_VERBS_JA = new Set(["みる", "しまう", "おく", "くれる", "あげる", "もらう", "ちゃう", "じゃう", "やる", "くださる", "いただく"]);

/** Recurring across episodes is worth up to 2x a word one episode repeats. */
function spreadBoost(word: SeasonWord, episodeCount: number): number {
  return episodeCount > 1 ? 0.5 + 0.5 * (word.episodes / episodeCount) : 1;
}

/** Unknown, study-worthy words by local value alone - the pool reach is
 *  fetched for, and the order the plan falls back to without it. */
export function planCandidates(season: Season, kw: KnownWords, lang: StudyLang): SeasonWord[] {
  const n = season.episodes.length;
  return season.words
    .filter(
      (w) =>
        !kw.known.has(w.word) &&
        !kw.learning.has(w.word) &&
        isStudyWorthy(w.word, lang) &&
        !(lang === "ja" && SUBSIDIARY_VERBS_JA.has(w.word))
    )
    .map((w) => ({ w, score: w.count * spreadBoost(w, n) }))
    .sort((a, b) => b.score - a.score)
    .slice(0, REACH_POOL)
    .map(({ w }) => w);
}

export interface SeasonPlanWord extends SeasonWord {
  /** Season coverage once this word and every word before it are known. */
  cumulativePct: number;
  /** Library items containing the word, when reach data was available. */
  reachDocs?: number;
  /** 1-9 flip heat when the learner is already warming the word up. */
  heat?: number;
}

export interface SeasonPlan {
  currentPct: number;
  /** Share already warming up from Quick Vocab flips. */
  seenPct: number;
  targetPct: number;
  words: SeasonPlanWord[];
  /** How many plan words reach the target; null when the plan cannot. */
  wordsToTarget: number | null;
}

/**
 * The season syllabus: up to SEASON_PLAN_MAX words in learning order, each
 * with the coverage it brings the season to. Scoring follows gap.ts (local
 * payoff, lifted by corpus reach, cut for words the library has never seen -
 * character names - and lifted for words already warming up) with the
 * episode-spread boost on top.
 */
export function planSeason(
  season: Season,
  kw: KnownWords,
  lang: StudyLang,
  targetPct: number,
  reach?: Record<string, WordReach>,
  corpusDocs?: number
): SeasonPlan | null {
  if (season.totalTokens <= 0) return null;
  const coverage = computeCoverage(seasonPairs(season), season.totalTokens, kw);
  const n = season.episodes.length;
  const reachAware = !!reach && !!corpusDocs && corpusDocs > 0;

  const scored = planCandidates(season, kw, lang)
    .map((w) => {
      const docs = reach?.[w.word]?.docs ?? 0;
      const share = reachAware ? Math.min(1, docs / (corpusDocs as number)) : 0;
      const rarity = reachAware && docs <= RARITY_DOC_THRESHOLD ? RARITY_PENALTY : 1;
      const warmth = kw.heat?.[w.word] ?? 0;
      return {
        ...w,
        reachDocs: reachAware ? docs : undefined,
        heat: warmth > 0 ? warmth : undefined,
        score:
          w.count *
          spreadBoost(w, n) *
          (1 + REACH_WEIGHT * share) *
          rarity *
          (1 + WARMTH_WEIGHT * (warmth / 9)),
      };
    })
    .sort((a, b) => b.score - a.score)
    .slice(0, SEASON_PLAN_MAX);

  let gained = 0;
  let wordsToTarget: number | null = coverage.tokenPct >= targetPct ? 0 : null;
  const words: SeasonPlanWord[] = scored.map((s, i) => {
    // Coverage is earned by real occurrences, never by the boosted score.
    gained += s.count;
    const cumulativePct = Math.min(100, coverage.tokenPct + (gained / season.totalTokens) * 100);
    if (wordsToTarget === null && cumulativePct >= targetPct) wordsToTarget = i + 1;
    return {
      word: s.word,
      count: s.count,
      episodes: s.episodes,
      reachDocs: s.reachDocs,
      heat: s.heat,
      cumulativePct,
    };
  });

  return {
    currentPct: coverage.tokenPct,
    seenPct: coverage.seenPct,
    targetPct,
    words,
    wordsToTarget,
  };
}

/** Coverage of one episode, for the episode strip. */
export function episodeCoverage(ep: MeasuredEpisode, kw: KnownWords): number {
  return computeCoverage(ep.words, ep.totalTokens, kw).tokenPct;
}

// ── naming and examples ───────────────────────────────────────────────────

/**
 * A show name from release-style file names: "[Group] Show Name - 01
 * [1080p].ass" -> "Show Name", "Show.Name.S01E02.ja.srt" -> "Show Name".
 */
export function showNameFrom(fileName: string): string {
  const name = (fileName.split("/").pop() ?? fileName)
    .replace(/\.[^.]+$/, "")
    .replace(/\[[^\]]*\]|\([^)]*\)|【[^】]*】/g, " ")
    .replace(/S\d{1,2}\s*E\d{1,3}.*$/i, " ")
    .replace(/\s-\s\d{1,3}(v\d)?\b.*$/, " ")
    .replace(/第\s*\d{1,3}\s*[話回].*$/, " ")
    .replace(/\b(?:EP?|Episode)\s*\.?\s*\d{1,3}\b.*$/i, " ")
    .replace(/[._]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    // A trailing language tag ("Show ja"), never one inside a title.
    .replace(/\s(?:ja|jpn|jp|ko|kor|kr|zh|chs|cht|zho|chi)$/i, "")
    .trim();
  return name || "Untitled show";
}

/** Forms of a dictionary word likely to appear verbatim in dialogue. */
function searchForms(word: string, lang: StudyLang): string[] {
  const forms = [word];
  if (lang === "ja" && word.length >= 2 && /[ぁ-ゖ]$/.test(word)) {
    // 食べる -> 食べ, 楽しい -> 楽し: the stem survives conjugation.
    const stem = word.slice(0, -1);
    if (/[一-鿿々]/.test(stem) || stem.length >= 2) forms.push(stem);
  }
  return forms;
}

/** The first line, across episodes in order, that uses `word`. */
export function findExample(word: string, episodesLines: string[][], lang: StudyLang): string | undefined {
  for (const form of searchForms(word, lang)) {
    for (const lines of episodesLines) {
      const hit = lines.find((line) => line.includes(form));
      if (hit) return hit.length > 140 ? `${hit.slice(0, 139)}…` : hit;
    }
  }
  return undefined;
}

/** Japanese if a text is mostly Japanese script, else null. */
export function detectLang(text: string): StudyLang | null {
  let kana = 0;
  let other = 0;
  for (const ch of text.slice(0, 20000)) {
    if (/[ぁ-ゖァ-ヺ]/.test(ch)) kana += 1;
    else if (/[가-힣一-鿿㐀-䶿]/.test(ch)) other += 1;
  }
  const cjk = kana + other;
  if (cjk < 20) return null;
  // Japanese always carries kana.
  return kana / cjk >= 0.1 ? "ja" : null;
}
