// Word-segmentation utilities for the interactive reading experience.
//
// - slimIchiranParagraph: shrinks a full ichiran response into the few fields
//   the tap-to-lookup popover needs, so precomputed segmentation embedded in
//   the server-rendered page stays small.
// - filterRubyHtml: shows/hides furigana readings in d-api ruby HTML based on
//   the learner's JLPT level (smart furigana).
// - alignTokensWithRuby: merges ichiran tokens with d-api ruby HTML so each
//   tappable word keeps its per-kanji furigana. Returns null when the two
//   segmentations cannot be reconciled; callers fall back to plain furigana.

export interface SegGloss {
  pos: string;
  gloss: string;
}

export interface SegToken {
  text: string;
  // Fields below are absent for punctuation/plain-text gaps.
  kana?: string;
  reading?: string; // e.g. "若い 【わかい】"
  gloss?: SegGloss[];
  // Dictionary base form for conjugated words (e.g. 食べた → 食べる), used for
  // audio lookup and vocabulary saving.
  dict?: string;
  // Human-readable conjugation hint, e.g. "Past of 食べる".
  conjText?: string;
  compound?: string[];
}

// ---------------------------------------------------------------------------
// Slimming (server-side)
// ---------------------------------------------------------------------------

interface RawGloss {
  gloss?: string;
  pos?: string;
}

interface RawConj {
  gloss?: RawGloss[];
  prop?: Array<{ pos?: string; type?: string }>;
  reading?: string;
  via?: RawConj[];
}

interface RawWord {
  text?: string;
  reading?: string;
  kana?: string;
  gloss?: RawGloss[];
  conj?: RawConj[];
  compound?: string[];
  components?: RawWord[];
  suffix?: string;
  alternative?: RawWord[];
}

// First gloss list within a conjugation chain (multi-step conjugations carry
// the gloss under `via`).
const conjGlosses = (conjs?: RawConj[]): RawGloss[] | undefined => {
  for (const c of conjs ?? []) {
    if (c.gloss?.length) return c.gloss;
    const via = conjGlosses(c.via);
    if (via) return via;
  }
  return undefined;
};

// First conjugation entry that has a base reading (descending `via` chains).
const conjBase = (conjs?: RawConj[]): RawConj | undefined => {
  for (const c of conjs ?? []) {
    if (c.reading) return c;
    const via = conjBase(c.via);
    if (via) return via;
  }
  return undefined;
};

// "若い 【わかい】" → "若い"
const readingToDict = (reading?: string): string | undefined =>
  reading?.split(" ")[0]?.trim() || undefined;

const slimWord = (raw: RawWord): SegToken | null => {
  // Ambiguous slots wrap candidates in `alternative`; use the best one.
  const w = raw.alternative?.length ? raw.alternative[0] : raw;
  if (!w.text) return null;

  const glosses: RawGloss[] | undefined =
    w.gloss?.length
      ? w.gloss
      : conjGlosses(w.conj) ??
        conjGlosses(w.components?.[0]?.conj) ??
        (w.components?.[0]?.gloss?.length ? w.components[0].gloss : undefined);

  const token: SegToken = {
    text: w.text,
    kana: w.kana,
    reading: w.reading,
    gloss: glosses
      ?.slice(0, 3)
      .map((g) => ({ pos: g.pos ?? "", gloss: g.gloss ?? "" }))
      .filter((g) => g.gloss),
  };

  const base = conjBase(w.conj) ?? conjBase(w.components?.[0]?.conj);
  if (base?.reading) {
    token.dict = readingToDict(base.reading);
    const type = base.prop?.[0]?.type;
    token.conjText = type
      ? `${type} of ${base.reading}`
      : `From ${base.reading}`;
  }
  if (w.compound?.length) token.compound = w.compound;
  return token;
};

// Full ichiran response ({ data: [...] }) → flat token list for one paragraph.
// Punctuation passes through as plain-text tokens. Returns null when the
// response carries no usable segmentation.
export function slimIchiranParagraph(response: {
  data?: unknown[];
}): SegToken[] | null {
  if (!Array.isArray(response?.data)) return null;
  const tokens: SegToken[] = [];

  for (const item of response.data) {
    if (typeof item === "string") {
      if (item) tokens.push({ text: item });
      continue;
    }
    // item = [[segments, score], ...alternative segmentations] - use the first.
    const segments = (item as unknown[][])?.[0]?.[0];
    if (!Array.isArray(segments)) continue;
    for (const segment of segments) {
      // segment = [romaji, wordInfo, alternatives]
      if (Array.isArray(segment) && segment.length >= 2 && segment[1]) {
        const token = slimWord(segment[1] as RawWord);
        if (token) tokens.push(token);
      }
    }
  }

  return tokens.some((t) => t.gloss?.length || t.kana) ? tokens : null;
}

// ---------------------------------------------------------------------------
// Ruby HTML handling (client-side)
// ---------------------------------------------------------------------------

const KANJI_RE = /[一-龯㐀-䶿]/;

// d-api furigana format: <ruby>感<rp>(</rp><rt>かん</rt><rp>)</rp></ruby>
const RUBY_RE = /<ruby>(.*?)<rp>\(<\/rp><rt>(.*?)<\/rt><rp>\)<\/rp><\/ruby>/g;

export type FuriganaMode = "all" | "above-level" | "known" | "none";

// Should this ruby base keep its reading? `userLevel` is the JLPT level the
// learner knows kanji up to (5 = N5 … 1 = N1); in "above-level" mode a reading
// is kept only when at least one kanji is harder than that level (unknown
// kanji count as harder). In "known" mode the reading is kept only when some
// kanji is NOT in the user's personal known-kanji set (guru+ in
// flashcards, drawing) - an absent/empty set keeps every reading (safe
// fallback for anonymous users).
export function rubyNeeded(
  base: string,
  mode: FuriganaMode,
  userLevel: number,
  kanjiLevel: (ch: string) => number | null,
  knownKanji?: Set<string>
): boolean {
  if (mode === "all") return true;
  if (mode === "none") return false;
  if (mode === "known") {
    if (!knownKanji || knownKanji.size === 0) return true;
    return Array.from(base).some(
      (ch) => KANJI_RE.test(ch) && !knownKanji.has(ch)
    );
  }
  return Array.from(base).some((ch) => {
    if (!KANJI_RE.test(ch)) return false;
    const lvl = kanjiLevel(ch);
    return lvl === null || lvl < userLevel;
  });
}

// Hide readings the learner already knows in a d-api ruby HTML string.
export function filterRubyHtml(
  html: string,
  mode: FuriganaMode,
  userLevel: number,
  kanjiLevel: (ch: string) => number | null,
  knownKanji?: Set<string>
): string {
  if (mode === "all") return html;
  return html.replace(RUBY_RE, (match, base: string) =>
    rubyNeeded(base, mode, userLevel, kanjiLevel, knownKanji) ? match : base
  );
}

// A piece of rendered text: plain, or a base with a ruby reading.
export interface RubyPiece {
  text: string;
  rt?: string;
}

// A render segment: one tappable token (tokenIndex set) or plain text.
export interface AlignedSegment {
  tokenIndex: number | null;
  pieces: RubyPiece[];
}

interface CharInfo {
  ch: string;
  rubyId: number; // -1 for plain text
}

// Decode the handful of entities kuroshiro may emit into text nodes.
const decodeEntities = (s: string): string =>
  s
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'");

// Flatten ruby HTML into a per-character array (which ruby group each char
// belongs to) plus the reading for each ruby group.
function flattenRubyHtml(html: string): { chars: CharInfo[]; rts: string[] } {
  const chars: CharInfo[] = [];
  const rts: string[] = [];
  let lastIndex = 0;
  RUBY_RE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = RUBY_RE.exec(html)) !== null) {
    for (const ch of decodeEntities(html.slice(lastIndex, m.index))) {
      chars.push({ ch, rubyId: -1 });
    }
    const rubyId = rts.length;
    rts.push(m[2]);
    for (const ch of decodeEntities(m[1])) {
      chars.push({ ch, rubyId });
    }
    lastIndex = m.index + m[0].length;
  }
  for (const ch of decodeEntities(html.slice(lastIndex))) {
    chars.push({ ch, rubyId: -1 });
  }
  return { chars, rts };
}

// Slice chars[start..end) into ruby pieces, grouping consecutive chars that
// share a ruby group. Returns null if a ruby group straddles the slice
// boundary (reading can't be split reliably).
function slicePieces(
  chars: CharInfo[],
  rts: string[],
  start: number,
  end: number
): RubyPiece[] | null {
  const pieces: RubyPiece[] = [];
  let i = start;
  while (i < end) {
    const { rubyId } = chars[i];
    let j = i;
    while (j < end && chars[j].rubyId === rubyId) j++;
    if (rubyId !== -1) {
      // The whole ruby group must fall inside [start, end).
      if (
        (i > 0 && chars[i - 1].rubyId === rubyId && i === start) ||
        (j < chars.length && chars[j].rubyId === rubyId)
      ) {
        return null;
      }
      pieces.push({
        text: chars.slice(i, j).map((c) => c.ch).join(""),
        rt: rts[rubyId],
      });
    } else {
      pieces.push({ text: chars.slice(i, j).map((c) => c.ch).join("") });
    }
    i = j;
  }
  return pieces;
}

// Align ichiran tokens with ruby HTML for the same paragraph. Tokens are
// matched left-to-right against the ruby base text; unmatched gaps become
// plain segments. Returns null when alignment fails anywhere, so the caller
// can fall back to non-interactive furigana for the paragraph.
export function alignTokensWithRuby(
  rubyHtml: string,
  tokens: SegToken[]
): AlignedSegment[] | null {
  const { chars, rts } = flattenRubyHtml(rubyHtml);
  const plain = chars.map((c) => c.ch).join("");
  const segments: AlignedSegment[] = [];
  let pos = 0;

  for (let t = 0; t < tokens.length; t++) {
    const token = tokens[t];
    if (!token.text) continue;
    const idx = plain.indexOf(token.text, pos);
    if (idx === -1) {
      // Skippable filler: whitespace, or punctuation ichiran romanized
      // (、 arrives as ", ") - the original character is still in the ruby
      // text and is emitted by the gap handling. Only a missing word token
      // is a real misalignment.
      if (!token.gloss?.length && !token.kana) continue;
      return null;
    }
    if (idx > pos) {
      const gap = slicePieces(chars, rts, pos, idx);
      if (!gap) return null;
      segments.push({ tokenIndex: null, pieces: gap });
    }
    const pieces = slicePieces(chars, rts, idx, idx + token.text.length);
    if (!pieces) return null;
    // Punctuation/plain tokens are not tappable.
    const isWord = Boolean(token.gloss?.length || token.kana);
    segments.push({ tokenIndex: isWord ? t : null, pieces });
    pos = idx + token.text.length;
  }

  if (pos < chars.length) {
    const tail = slicePieces(chars, rts, pos, chars.length);
    if (!tail) return null;
    segments.push({ tokenIndex: null, pieces: tail });
  }

  return segments;
}
