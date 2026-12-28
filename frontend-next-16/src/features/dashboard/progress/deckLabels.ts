/**
 * Flashcard decks in words a learner says: "N3 kanji · set 1", "Essential
 * verbs · set 2", "Saved words · YouTube", never "JLPT_N3 / part_1". Built
 * from useSrsDue().data.tags (one row per collection, p_tag and s_tag), so
 * the Flashcards row costs no request of its own.
 */

export interface DeckTag {
  collection: string;
  p_tag: string;
  s_tag: string;
  total: number;
  due: number;
  new?: number;
  unknown: number;
  hard: number;
  medium: number;
  easy: number;
}

/** A source label for a saved-words s_tag ("youtube" -> "YouTube"), or undefined when unknown. */
export type MiningLabel = (sTag: string) => string | undefined;

const COLLECTION_NOUN: Record<string, string> = { kanji: "kanji", words: "words", grammars: "grammar" };

// The text parser's save-time buckets read as one deck (as on the flashcards page).
const TEXT_PARSER_TAGS = new Set(["japanese-vocab-1", "japanese-vocab-2", "japanese-verbs", "japanese-grammar"]);
// Where parser, OCR and reader saves land when no deck is chosen.
const DEFAULT_SAVE_TAGS = new Set(["verbs-1"]);

const WORD_SETS: Record<string, string> = { "i-adjective": "い-adjectives", "na-adjective": "な-adjectives" };

/** "JLPT_N3" -> "N3", "essential_600_verbs" -> "Essential verbs". */
function deckFamily(pTag: string): string {
  const m = /^JLPT_(N[1-5])$/.exec(pTag);
  if (m) return m[1];
  if (pTag === "essential_600_verbs") return "Essential verbs";
  if (pTag === "suru_essential_600_verbs") return "する verbs";
  const words = pTag.replace(/_/g, " ").trim();
  return words ? words.charAt(0).toUpperCase() + words.slice(1) : "Deck";
}

/** "part_3" -> "set 3"; "verbs-3" -> "verbs 3" ("set 3" in a verb deck); grammar "50" -> "points 26-50"; "all" -> "". */
function setLabel(collection: string, sTag: string, verbDeck: boolean): string {
  let m = /^part_(\d+)$/.exec(sTag);
  if (m) return `set ${m[1]}`;
  m = /^verbs-(\d+)$/.exec(sTag);
  if (m) return verbDeck ? `set ${m[1]}` : `verbs ${m[1]}`;
  m = /^(\d+)$/.exec(sTag);
  if (m && collection === "grammars") {
    const end = Number(m[1]);
    return `points ${Math.max(1, end - 24)}-${end}`;
  }
  if (!sTag || sTag === "all") return "";
  return WORD_SETS[sTag] ?? sTag.replace(/[-_]/g, " ");
}

export function deckLabel(tag: Pick<DeckTag, "collection" | "p_tag" | "s_tag">, miningLabel?: MiningLabel): string {
  if (tag.collection === "mining" || tag.p_tag === "sentence_mining") {
    if (TEXT_PARSER_TAGS.has(tag.s_tag)) return "Saved words · Text parser";
    if (DEFAULT_SAVE_TAGS.has(tag.s_tag)) return "Saved words";
    const source = miningLabel?.(tag.s_tag);
    return source ? `Saved words · ${source}` : "Saved words";
  }
  const family = deckFamily(tag.p_tag);
  const noun = COLLECTION_NOUN[tag.collection];
  // "Essential verbs" already names what the cards are
  const verbDeck = /verbs$/.test(family);
  const name = noun && !verbDeck ? `${family} ${noun}` : family;
  const set = setLabel(tag.collection, tag.s_tag, verbDeck);
  return set ? `${name} · ${set}` : name;
}

/** Cards by how well they are known, for the deck bars. */
export interface DeckSplit {
  known: number;
  learning: number;
  struggling: number;
  notStarted: number;
}

/**
 * known = rated easy; struggling = rated hard; not started = never studied
 * (`new`); learning = everything else (medium, and scheduled cards without a
 * rating). The four always add up to the deck's total.
 */
export function deckSplit(tag: Pick<DeckTag, "total" | "new" | "unknown" | "hard" | "medium" | "easy">): DeckSplit {
  const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0);
  const known = n(tag.easy);
  const struggling = n(tag.hard);
  const notStarted = Math.min(n(tag.new ?? tag.unknown), n(tag.unknown));
  const learning = Math.max(0, n(tag.total) - known - struggling - notStarted);
  return { known, learning, struggling, notStarted };
}

export interface DeckRow extends DeckSplit {
  label: string;
  total: number;
  due: number;
}

/**
 * One row per deck label (tags that read the same, like the four text-parser
 * buckets, are summed), busiest first: most due, then largest.
 */
export function deckRows(tags: readonly DeckTag[], miningLabel?: MiningLabel): DeckRow[] {
  const rows = new Map<string, DeckRow>();
  for (const tag of tags) {
    if (!tag || typeof tag.total !== "number" || tag.total <= 0) continue;
    const label = deckLabel(tag, miningLabel);
    const split = deckSplit(tag);
    const row = rows.get(label) ?? { label, total: 0, due: 0, known: 0, learning: 0, struggling: 0, notStarted: 0 };
    row.total += tag.total;
    row.due += typeof tag.due === "number" && tag.due > 0 ? tag.due : 0;
    row.known += split.known;
    row.learning += split.learning;
    row.struggling += split.struggling;
    row.notStarted += split.notStarted;
    rows.set(label, row);
  }
  return [...rows.values()].sort((a, b) => b.due - a.due || b.total - a.total || a.label.localeCompare(b.label));
}
