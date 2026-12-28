/**
 * "Close the gap" planning (BEST_ON_MARKET_INSIGHTS §2).
 *
 * Coverage was a readout - "you know 78% of this" - and never an action. This
 * is the missing half: the smallest set of words that lifts this one piece of
 * content to the level the user actually reads fastest at.
 *
 * Three things make this better than a plain frequency list (which is what
 * every competitor's pre-study deck is):
 *
 *   1. **Portfolio value.** A word's worth is not its count in this one video,
 *      it is how much Japanese it unlocks. 猫 appearing 20 times in one video
 *      but nowhere else is a worse card than 場合 appearing 8 times here and in
 *      400 other videos. Candidates are scored by local payoff *lifted* by
 *      corpus reach, so a plan that closes this gap also generalises.
 *
 *   2. **Proper nouns are dropped.** Names of people and places inflate every
 *      unknown-word list and are near-worthless as flashcards - you learn them
 *      from context in seconds and they transfer to nothing.
 *
 *   3. **Warmth counts.** A word the learner has already flipped 40 times in
 *      Quick Vocab is most of the way to known; turning it into a real card is
 *      the cheapest coverage available, and it honours work they already did
 *      rather than treating every unknown word as equally cold.
 *
 * Local frequency stays the dominant term, so the plan still closes *this*
 * gap efficiently - reach, rarity and warmth reorder within that.
 *
 * Pure math except for the optional reach lookup, which the caller supplies.
 */
import type { Coverage } from "./coverage";

/** Never propose a wall of cards - beyond this it is a syllabus, not pre-study. */
export const MAX_PLAN_WORDS = 25;

/**
 * How strongly corpus reach lifts a word's score. At 1.0 a word appearing in
 * every item in the library scores double its local value; a word appearing
 * nowhere else scores exactly its local value. Deliberately bounded so the
 * plan can never drift away from closing the gap in front of the user.
 */
export const REACH_WEIGHT = 1.0;

/**
 * Bonus for words the learner has already been flipping in Quick Vocab.
 *
 * A word seen 40 times is most of the way to known - converting it into a real
 * card is the cheapest coverage on the board, and it rewards the flipping the
 * learner already did instead of ignoring it. Scaled by heat (1-9) so a barely
 * seen word gets almost nothing and a well-worn one gets the full bonus.
 */
export const WARMTH_WEIGHT = 0.6;

/** Corpus reach for a word: how much of the library it unlocks. */
export interface WordReach {
  docs: number;
  tokens: number;
}

export interface PlanWord {
  word: string;
  /** Occurrences in this piece of content. */
  count: number;
  /** Library items containing this word, when reach data was available. */
  reachDocs?: number;
  /** 1-9 flip heat when the learner has already been warming this word up. */
  heat?: number;
}

export interface GapPlan {
  /** Words to learn, highest total value first. */
  words: PlanWord[];
  /** Coverage before studying anything. */
  currentPct: number;
  /** Share of tokens already warming up from Quick Vocab flips. */
  seenPct: number;
  /** Coverage after learning every word in `words`. */
  projectedPct: number;
  /** The personal ideal we aimed at. */
  targetPct: number;
  /**
   * False when the target is out of reach within MAX_PLAN_WORDS (or within the
   * unknown words we have). The panel then offers the best available lift
   * instead of pretending the target is one click away.
   */
  reachesTarget: boolean;
  /** True when corpus reach informed the ranking. */
  reachAware: boolean;
}

/**
 * Tokenizer noise - never worth a flashcard under any circumstances.
 *
 * Note what this deliberately does NOT try to do: spot proper nouns by shape.
 * A length-or-katakana rule cannot separate レストラン (real vocabulary) from
 * マイケル (a name) - they are the same shape and similar length. Proper nouns
 * are handled by RARITY_PENALTY below instead, using corpus evidence rather
 * than a guess about spelling.
 */
export function isPoorCardCandidate(word: string): boolean {
  if (!word) return true;
  // Lone punctuation, digits or ASCII that slipped through tokenization.
  return !/[ぁ-ゖァ-ヺー々〆一-鿿]/.test(word);
}

/**
 * Words the library has essentially never seen are names (マイケル, 田中,
 * place names) or one-off rarities. Both are poor cards: you absorb a name from
 * context in seconds, and it transfers to nothing.
 *
 * Demote rather than drop - if a piece of content genuinely has nothing else to
 * offer, a rare word is still better than an empty plan. Only applied when
 * reach data is present, so a corpus outage cannot silently distort the plan.
 */
export const RARITY_PENALTY = 0.35;
export const RARITY_DOC_THRESHOLD = 1;

/**
 * Plan the smallest word set that lifts `coverage` to `targetPct`.
 *
 * `reach` is optional: without it the plan falls back to pure local frequency
 * (still correct, just not portfolio-aware), so a corpus outage degrades the
 * feature rather than breaking it.
 *
 * Returns null when there is nothing useful to do.
 */
export function planGap(
  coverage: Coverage,
  totalTokens: number,
  targetPct: number,
  reach?: Record<string, WordReach>,
  corpusDocs?: number,
  /** 1-9 flip heat per word, from the known-words payload. */
  heat?: Record<string, number>
): GapPlan | null {
  const currentPct = coverage.tokenPct;
  if (totalTokens <= 0) return null;
  if (currentPct >= targetPct) return null;

  const candidates = coverage.topUnknown.filter(
    ([word]) => !isPoorCardCandidate(word)
  );
  if (candidates.length === 0) return null;

  const reachAware = !!reach && !!corpusDocs && corpusDocs > 0;

  // Score = local payoff, lifted by how much of the library the word unlocks
  // and cut for words the library has essentially never seen (names, one-offs).
  const scored = candidates.map(([word, count]) => {
    const docs = reach?.[word]?.docs ?? 0;
    const share = reachAware ? Math.min(1, docs / (corpusDocs as number)) : 0;
    const rarity =
      reachAware && docs <= RARITY_DOC_THRESHOLD ? RARITY_PENALTY : 1;
    // Already warming up = already half-learned = cheapest to convert.
    const warmth = heat?.[word] ?? 0;
    const warmthBoost = 1 + WARMTH_WEIGHT * (warmth / 9);
    return {
      word,
      count,
      reachDocs: reachAware ? docs : undefined,
      heat: warmth > 0 ? warmth : undefined,
      score: count * (1 + REACH_WEIGHT * share) * rarity * warmthBoost,
    };
  });
  scored.sort((a, b) => b.score - a.score);

  const needTokens = ((targetPct - currentPct) / 100) * totalTokens;

  const words: PlanWord[] = [];
  let gained = 0;
  for (const entry of scored) {
    if (gained >= needTokens || words.length >= MAX_PLAN_WORDS) break;
    words.push({
      word: entry.word,
      count: entry.count,
      reachDocs: entry.reachDocs,
      heat: entry.heat,
    });
    // Coverage is earned by real occurrences, never by the boosted score -
    // the projected percentage has to stay honest.
    gained += entry.count;
  }

  if (words.length === 0) return null;

  return {
    words,
    currentPct,
    seenPct: coverage.seenPct,
    projectedPct: Math.min(100, currentPct + (gained / totalTokens) * 100),
    targetPct,
    reachesTarget: gained >= needTokens,
    reachAware,
  };
}

/** Fetch corpus reach for candidate words. Never throws - returns null.
 *  `lang` is the f-api spelling ("jp"); Japanese by default. */
export async function fetchReach(
  words: string[],
  lang?: "jp"
): Promise<{ reach: Record<string, WordReach>; corpusDocs: number } | null> {
  if (words.length === 0) return null;
  try {
    const res = await fetch("/f-api/v1/corpus-reach", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ words: words.slice(0, 200), ...(lang ? { lang } : {}) }),
    });
    if (!res.ok) return null;
    const json = await res.json();
    if (!json?.reach) return null;
    return { reach: json.reach, corpusDocs: json.corpusDocs ?? 0 };
  } catch {
    return null;
  }
}
