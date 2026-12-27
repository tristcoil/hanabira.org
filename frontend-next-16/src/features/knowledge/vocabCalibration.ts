/**
 * Vocabulary calibration math (BEST_ON_MARKET_INSIGHTS §7).
 *
 * The quiz samples ~35 words across log-spaced frequency-rank bands of our own
 * corpus; the learner answers know / don't know. We fit a one-variable
 * logistic curve p(known) = sigmoid(a - b * ln(rank)) - knowledge of a word
 * falls off with rarity, and log-rank is the scale on which that fall-off is
 * roughly linear (standard vocabulary-size estimation methodology).
 *
 * From the fitted curve we read the rank where p drops to 0.9: everything more
 * frequent than that is assumed known. The threshold is deliberately strict -
 * the cost of a false "known" (a hole the learner trips on later) is higher
 * than a false "unknown" (one redundant flashcard candidate).
 *
 * Pure math, no I/O - unit-tested standalone.
 */

export interface CalibrationAnswer {
  rank: number;
  known: boolean;
}

export interface CalibrationResult {
  /** Assume the top-N most frequent words are known. 0 = nothing safe. */
  recommendedTopN: number;
  /** Fitted curve parameters, for display/debugging. */
  a: number;
  b: number;
  /** Fraction of quiz words answered "known" - a sanity readout. */
  knownShare: number;
  /**
   * Confidence flags: a degenerate fit (all-known / all-unknown / too few
   * answers) still returns a usable recommendation, but the UI should say the
   * estimate is rough and invite adjustment.
   */
  degenerate: boolean;
}

/** p >= this at a rank => that rank is inside the assumed-known zone. */
export const KNOWN_PROBABILITY = 0.9;
export const MIN_ANSWERS = 10;
export const MIN_TOP_N = 200;

const sigmoid = (z: number) => 1 / (1 + Math.exp(-z));

/**
 * Fit sigmoid(a - b·ln(rank)) by gradient descent on cross-entropy, with
 * b clamped >= 0 (knowledge can only fall as words get rarer). Inputs are few
 * (~35) so a fixed small schedule converges comfortably.
 */
export function fitCalibration(
  answers: CalibrationAnswer[],
  maxRank: number
): CalibrationResult {
  const clean = answers.filter((s) => Number.isFinite(s.rank) && s.rank >= 1);
  const knownCount = clean.filter((s) => s.known).length;
  const knownShare = clean.length ? knownCount / clean.length : 0;

  // Degenerate inputs: no curve to fit, fall back to the honest extremes.
  if (clean.length < MIN_ANSWERS || knownCount === 0 || knownCount === clean.length) {
    const topN =
      knownCount === clean.length && clean.length > 0
        ? maxRank // knew everything sampled - assume the whole tested range
        : 0; // knew nothing (or too little data) - assume nothing
    return { recommendedTopN: topN, a: 0, b: 0, knownShare, degenerate: true };
  }

  const xs = clean.map((s) => Math.log(s.rank));
  const ys = clean.map((s) => (s.known ? 1 : 0));
  const xMean = xs.reduce((s, x) => s + x, 0) / xs.length;

  // Center x for conditioning; a is re-expressed against raw ln(rank) at the end.
  const xc = xs.map((x) => x - xMean);
  let a = 0;
  let b = 1;
  const lr = 0.5;
  for (let iter = 0; iter < 400; iter += 1) {
    let ga = 0;
    let gb = 0;
    for (let i = 0; i < xc.length; i += 1) {
      const err = sigmoid(a - b * xc[i]) - ys[i];
      ga += err;
      gb += -err * xc[i];
    }
    a -= (lr * ga) / xc.length;
    b -= (lr * gb) / xc.length;
    if (b < 0) b = 0;
  }

  // sigmoid(a - b(x - xMean)) ≥ 0.9  ⇔  x ≤ xMean + (a - ln 9) / b
  const logit90 = Math.log(KNOWN_PROBABILITY / (1 - KNOWN_PROBABILITY));
  let topN: number;
  let degenerate = false;
  if (b < 1e-6) {
    // Flat curve: rank carries no signal in this sample. Fall back to the
    // overall share - generous only if they knew nearly everything.
    topN = knownShare >= KNOWN_PROBABILITY ? maxRank : 0;
    degenerate = true;
  } else {
    topN = Math.round(Math.exp(xMean + (a - logit90) / b));
  }

  topN = Math.max(0, Math.min(maxRank, topN));
  if (topN > 0 && topN < MIN_TOP_N) topN = MIN_TOP_N;

  return { recommendedTopN: topN, a, b, knownShare, degenerate };
}
