// Turning a page of OCR'd manga into *vocabulary*, not tokens.
//
// Two things have to happen here, and both were learned the hard way.
//
// 1. The coverage engine tokenizes with `/d-api/v1/parse`, which returns one
//    field of every token - particles and auxiliaries included. That is right
//    for a coverage percentage (は really is 5% of what you read) and useless
//    for a study list, which first shipped offering は x61, だ x44, が x39.
//
// 2. MeCab's feature layout depends on the dictionary, and this service runs
//    **mecab-jumandic**, not IPADIC:
//
//      IPADIC   surface, 品詞, 細分類1..3, 活用型, 活用形, 原形, 読み, 発音
//      JUMAN    surface, 品詞, 品詞細分類, 活用型, 活用形, 原形, 読み, 意味情報
//
//    Index 7 is the dictionary form in one and a semantic blob in the other
//    ("代表表記:父/ちち 漢字読み:訓 カテゴリ:人"), which is how the list came to
//    be full of 代表表記 strings. Nothing below assumes a layout: fields are
//    inspected and a word is recognised by its shape.

const SURFACE = 0;
const POS = 1;
const SUB1 = 2;
const SUB2 = 3;

/** JUMAN's canonical form: "代表表記:父/ちち …" carries base AND reading. */
const CANONICAL_RE = /代表表記:([^\s/]+)\/([^\s]+)/;

/**
 * Bare tags JUMAN writes in 意味情報 with no colon to give them away: 連語
 * (collocation), 準内容語, 数量修飾 … They pass every "does this look like a
 * word" test, and reading one as a dictionary form produced 連語 x564 on a real
 * volume - one entry standing in for every compound in the book.
 */
const JUMAN_TAGS = new Set([
  "連語", "準内容語", "内容語", "機能語", "数量修飾", "外来語", "カテゴリ", "ドメイン",
  "組織名", "人名", "地名", "固有名詞", "自動獲得", "読み不明", "多義", "曖昧",
]);

/** Must contain some Japanese to be a Japanese word at all. */
const HAS_JAPANESE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;
/** Kana-only single characters are particles or fragments, never vocabulary. */
const SINGLE_KANA = /^[ぁ-ゖァ-ヺー]$/;
const KANA_ONLY = /^[ぁ-ゖァ-ヺー]+$/;

/**
 * Parts of speech that are grammar or noise, listed for both dictionaries.
 * JUMAN's 判定詞 is the copula, 特殊 is punctuation, 指示詞 is これ/その.
 * Interjections are deliberately absent: that class holds ありがとう, こんにちは,
 * ごめん and あかん, so the noisy ones are named in the stoplist instead.
 */
const FUNCTION_POS = new Set([
  // IPADIC
  "助詞", "助動詞", "記号", "フィラー", "その他", "接続詞", "接頭詞",
  // JUMAN
  "特殊", "判定詞", "指示詞", "接尾辞", "接頭辞",
]);

/** Sub-classes that are grammatical scaffolding, again in both tag sets. */
const FUNCTION_SUB = new Set([
  // IPADIC
  "非自立", "代名詞", "数", "接尾", "特殊", "副詞可能",
  // JUMAN
  "形式名詞", "副詞的名詞", "数詞", "名詞接頭辞", "動詞性接尾辞",
  "名詞性名詞接尾辞", "名詞性名詞助数辞", "名詞性特殊接尾辞", "形容詞性述語接尾辞",
  "形容詞性名詞接尾辞", "動詞接頭辞", "副詞形態指示詞", "連体詞形態指示詞",
  "名詞形態指示詞",
]);

/** Character names repeat more than any real word; place names are worth knowing. */
const PERSON_NAME_SUB = new Set(["人名"]);

/**
 * Words that are grammar in practice, whatever MeCab calls them. Single kana are
 * handled separately; these are the multi-character ones, and they are the
 * difference between a study list and a grammar textbook index.
 *
 * Deliberately NOT here: 言う, 見る, 人, 時, また. They are common, but they are
 * vocabulary - the rarity weighting pushes them down on its own.
 */
const STOPLIST = new Set([
  // particles of more than one character
  "から", "まで", "など", "とか", "ので", "のに", "ながら", "たり", "けど", "けれど",
  "けれども", "しか", "だけ", "ほど", "ぐらい", "くらい", "ばかり", "ずつ", "より",
  "こそ", "さえ", "でも", "って", "という", "のだ", "んだ", "だの", "なり",
  // copula and polite endings
  "だ", "です", "ます", "ました", "ません", "でしょう", "だろう", "である", "じゃ",
  // auxiliaries
  "ない", "れる", "られる", "せる", "させる", "たい", "そう", "よう", "らしい",
  "みたい", "ようだ", "べき", "かもしれない", "なきゃ", "ちゃう",
  // formal nouns - grammar wearing a noun's clothes
  "こと", "もの", "ため", "ところ", "わけ", "はず", "つもり", "まま", "うち", "ほう",
  "とおり", "ながら",
  // demonstratives and interrogatives
  "これ", "それ", "あれ", "どれ", "ここ", "そこ", "あそこ", "どこ", "こちら", "そちら",
  "あちら", "どちら", "こう", "そう", "ああ", "どう", "この", "その", "あの", "どの",
  "こんな", "そんな", "あんな", "どんな", "なに", "なん", "だれ", "いつ", "なぜ",
  // existence verbs: in every first lesson, never worth a manga flashcard
  "ある", "いる", "おる", "いく", "くる",
  // remaining particles and connectives
  "ながらも", "つつ", "とも", "すら", "きり", "のみ", "やら", "だって", "なんて",
  "なんか", "くせに", "ものの", "ところが", "および", "そして",
  "しかし", "だから", "ですから", "それで", "つまり", "ただし", "もしくは",
  // interjections MeCab often files as nouns
  "あっ", "ええ", "おい", "こら", "うわ", "ふん", "へえ", "あら", "おや", "やあ",
  "はい", "いいえ", "うん", "ううん", "さあ", "ほら", "まあ", "ねえ", "あの",
  // honorific suffixes when they arrive detached
  "さん", "ちゃん", "くん", "さま", "様", "氏",
  // punctuation that survives an odd parse
  "、", "。", "・", "…", "ー", "～",
]);

export { STOPLIST };

/** Katakana to hiragana, so a MeCab reading can be handed to the dictionary. */
export function toHiragana(katakana: string): string {
  return katakana.replace(/[ァ-ヶ]/g, (ch) =>
    String.fromCharCode(ch.charCodeAt(0) - 0x60)
  );
}

/** A MeCab feature that is a word, rather than a tag, a blob or a placeholder. */
function looksLikeWord(value: string): boolean {
  if (!value || value === "*" || value === "NIL") return false;
  if (value.length > 16) return false;
  if (/[:：/\s,]/.test(value)) return false;
  return HAS_JAPANESE.test(value);
}

/**
 * A mora repeated: ピカピカ, ドキドキ, ゴロゴロ, ゴゴゴゴ. Manga writes these on
 * the art, and they are the single largest source of junk in a volume's word
 * list - but the same shape covers いろいろ and だんだん, which are ordinary
 * vocabulary, so the decision of what to do about it lives in isSoundEffect.
 */
export function isMimeticRepetition(word: string): boolean {
  const w = word.replace(/[ー・～〜っッ]/g, "");
  if (w.length < 2 || !/^[ぁ-ゖァ-ヺ]+$/.test(w)) return false;
  if (/^(.)\1+$/.test(w)) return true; // ゴゴゴ, ンンン
  if (w.length % 2 !== 0) return false;
  return w.slice(0, w.length / 2) === w.slice(w.length / 2);
}

/**
 * Manga's sound layer, and the rule for when a repetition is NOT it.
 *
 * Katakana reduplication is a sound effect however it is tagged: the JLPT
 * lookup mis-hits short kana strings often enough (it labelled 「は」 N1 on a
 * real volume) to be no defence at all. Hiragana reduplication is kept when a
 * JLPT list teaches the word - いろいろ, だんだん are vocabulary, ぷるぷる is not.
 */
export function isSoundEffect(word: string, jlpt?: string | null): boolean {
  if (!isMimeticRepetition(word)) return false;
  if (/^[ァ-ヺーヽヾ・]+$/.test(word)) return true;
  return !jlpt;
}

export function isVocabularyWord(base: string, pos = "", sub = "", sub2 = ""): boolean {
  if (!base || base === "*" || base === "EOS" || base === "NIL") return false;
  // A feature string is not a word: 代表表記:父/ちち, カテゴリ:人工物-衣類,
  // 自動獲得:Wikipedia. This is the gate that would have caught the JUMAN
  // layout mismatch on its own.
  if (!looksLikeWord(base)) return false;
  if (SINGLE_KANA.test(base)) return false;
  if (STOPLIST.has(base)) return false;
  if (JUMAN_TAGS.has(base)) return false;
  if (pos && FUNCTION_POS.has(pos)) return false;
  if (sub && FUNCTION_SUB.has(sub)) return false;
  // JUMAN files 人名 in 品詞細分類; IPADIC nests it under 固有名詞.
  if (PERSON_NAME_SUB.has(sub)) return false;
  if (sub === "固有名詞" && PERSON_NAME_SUB.has(sub2)) return false;
  return true;
}

export interface PageWord {
  /** Dictionary form. */
  base: string;
  count: number;
  /** Hiragana reading MeCab produced, when it had one. */
  reading?: string;
  /** How the word was written on the page (守ら for 守る), so mining can find
   *  the bubble it came from - the dictionary form is rarely in the text. */
  surfaces?: string[];
}

/** Distinct surfaces kept per word: enough to find a bubble, not a concordance. */
export const MAX_SURFACES = 4;

/**
 * Dictionary form and reading for one row, whichever dictionary produced it.
 * JUMAN's 代表表記 wins when present - it is the canonical form and carries the
 * reading - then any field that still looks like a word, then the surface.
 */
export function readRow(row: unknown[]): {
  base: string;
  reading?: string;
  pos: string;
  sub: string;
  sub2: string;
} {
  const at = (i: number) => (typeof row[i] === "string" ? (row[i] as string) : "");
  const surface = at(SURFACE);
  const pos = at(POS);
  const sub = at(SUB1);
  const sub2 = at(SUB2);

  for (let i = 1; i < row.length; i++) {
    const canonical = CANONICAL_RE.exec(at(i));
    if (canonical) {
      return { base: canonical[1], reading: toHiragana(canonical[2]), pos, sub, sub2 };
    }
  }

  // 原形 is index 5 in JUMAN and 7 in IPADIC, and the row's own length says
  // which dictionary produced it: JUMAN writes 7 features, IPADIC 9. Guessing
  // by shape instead - "the first field that looks like a word" - is what read
  // JUMAN's 意味情報 as vocabulary.
  const order = row.length >= 9 ? [7, 5] : [5, 7];
  let base = "";
  for (const i of order) {
    const value = at(i);
    if (looksLikeWord(value) && !JUMAN_TAGS.has(value)) {
      base = value;
      break;
    }
  }
  if (!base) base = surface;

  // The reading belongs to the surface form; only keep it for an unconjugated
  // token, where surface and dictionary form agree.
  let reading: string | undefined;
  if (surface === base) {
    for (const i of [6, 8]) {
      const value = at(i);
      if (value && KANA_ONLY.test(value)) {
        reading = toHiragana(value);
        break;
      }
    }
  }
  return { base, reading, pos, sub, sub2 };
}

/** The vocabulary in one MeCab result, keyed by dictionary form. */
export function countVocabRows(rows: unknown): PageWord[] {
  if (!Array.isArray(rows)) return [];
  const freq = new Map<string, PageWord>();
  for (const row of rows) {
    if (!Array.isArray(row)) continue;
    const { base, reading, pos, sub, sub2 } = readRow(row);
    if (!isVocabularyWord(base, pos, sub, sub2)) continue;
    const surface = typeof row[0] === "string" ? row[0] : "";
    // A lone hiragana on the page is a particle or a dialect ending, whatever
    // kanji the dictionary dressed it in: Kyoto's sentence-final え came back
    // as 柄 "handle", five times in a five-page sample.
    if (/^[ぁ-ゖ]$/.test(surface)) continue;
    // A stoplisted word stays stoplisted when the dictionary rewrites it in
    // kanji (the Kansai "I", うち, came back as 内 "inside").
    if (surface !== base && STOPLIST.has(surface)) continue;
    const existing = freq.get(base);
    if (existing) {
      existing.count += 1;
      if (!existing.reading && reading) existing.reading = reading;
      if (surface && surface !== base && !existing.surfaces?.includes(surface) && (existing.surfaces?.length ?? 0) < MAX_SURFACES) {
        existing.surfaces = [...(existing.surfaces ?? []), surface];
      }
      continue;
    }
    freq.set(base, { base, count: 1, reading, ...(surface && surface !== base ? { surfaces: [surface] } : {}) });
  }
  return Array.from(freq.values());
}

/** Fallback for the plain `/parse` shape: base forms with no POS to judge by. */
export function countBaseForms(words: unknown): PageWord[] {
  if (!Array.isArray(words)) return [];
  const freq = new Map<string, PageWord>();
  for (const word of words) {
    if (typeof word !== "string") continue;
    if (!isVocabularyWord(word)) continue;
    const existing = freq.get(word);
    if (existing) existing.count += 1;
    else freq.set(word, { base: word, count: 1 });
  }
  return Array.from(freq.values());
}

/**
 * Vocabulary of one page. Prefers the POS-carrying endpoint; falls back to the
 * plain one (filtered by stoplist and shape alone) if it is unavailable,
 * because a slightly noisier list beats no list.
 */
export async function tokenizePageVocabulary(text: string): Promise<PageWord[]> {
  if (!text.trim()) return [];
  const res = await fetch("/d-api/v1/parse-json", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  }).catch(() => null);

  if (res?.ok) {
    const rows = await res.json().catch(() => null);
    // An empty result is legitimate (a page of pure sound effects); only fall
    // through when the shape itself was unusable.
    if (Array.isArray(rows)) return countVocabRows(rows);
  }

  const plain = await fetch("/d-api/v1/parse", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text }),
  });
  if (!plain.ok) throw new Error(`parse failed: ${plain.status}`);
  return countBaseForms(await plain.json());
}
