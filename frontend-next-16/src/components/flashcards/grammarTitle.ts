/**
 * Grammar titles carry their reading inline, e.g. "Noun だけ〜 (〜dake)",
 * "は (wa) - Topic marker". On a
 * flashcard the pattern is the answer and the romanization is a footnote, so
 * we split them and let the card style each on its own terms.
 *
 * The hard part is that some brackets belong to the pattern itself and must
 * stay inline: "Noun(である)", "限り(は)", "～（場所）に～があります".
 * Discriminator: a bracket group is an annotation iff its content contains an
 * ASCII letter - romaji and English glosses always do, Japanese pattern
 * fragments never do. Verified against all 828 JA (N5-N1) titles in the
 * corpus: 820 split cleanly, none lose their pattern.
 */

/** Bracket pairs, grouped so half- and full-width forms close each other -
 *  one corpus row really is written "Noun + ぬいて（~nuite)". */
const BRACKET_PAIRS: { open: string; close: string }[] = [
  { open: "(（", close: ")）" },
  { open: "[［", close: "]］" },
  { open: "【", close: "】" },
  { open: "「", close: "」" },
];

const HAS_LATIN = /[A-Za-z]/;

export interface GrammarTitleParts {
  /** The pattern itself - what the card teaches. */
  core: string;
  /** Romanizations / glosses that were bracketed off, in source order. */
  readings: string[];
}

export function splitGrammarTitle(title: string): GrammarTitleParts {
  const kept: string[] = [];
  const readings: string[] = [];
  let i = 0;

  while (i < title.length) {
    const pair = BRACKET_PAIRS.find((p) => p.open.includes(title[i]));
    if (pair) {
      // Scan for the matching close, tracking depth so "(kagiri (wa))" and
      // "[(eu)seyo]" resolve to the outer group.
      let depth = 0;
      let j = i;
      for (; j < title.length; j++) {
        if (pair.open.includes(title[j])) depth++;
        else if (pair.close.includes(title[j]) && --depth === 0) break;
      }
      if (j < title.length) {
        const inner = title.slice(i + 1, j);
        if (HAS_LATIN.test(inner)) {
          readings.push(inner.trim());
          i = j + 1;
          continue;
        }
      }
      // Unbalanced, or a pattern-internal group like "(である)" - keep the
      // bracket and carry on scanning its contents as ordinary characters.
    }
    kept.push(title[i]);
    i++;
  }

  const core = kept.join("").replace(/\s{2,}/g, " ").trim();
  // Nothing but readings (shouldn't happen in the corpus) → keep the original
  // rather than render an empty card title.
  return core ? { core, readings } : { core: title, readings: [] };
}
