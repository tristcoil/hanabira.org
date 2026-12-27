// Japanese counters on a dial: the numbers sit in fixed positions, so the
// sound changes line up across counters - 1, 6, 8 and 10 take a small っ
// (いっぽん, ろっぽん, はっぽん, じゅっぽん), 3 voices (さんぼん), and 4, 7, 9
// have fixed special readings with some counters (よじ, しちじ, くじ).
//
// Readings are written by hand and checked against the standard forms
// (NHK 日本語発音アクセント新辞典 conventions); the category of every change is
// computed by classify() from the readings, never typed, and tested in
// counters.test.ts. Clips: scripts/counters/generate-audio.py (gTTS, kana in,
// so nothing is misread). All audio is AI-generated.

export type Change = "plain" | "sokuon" | "p" | "voiced" | "special";

export interface CountCell {
  n: number;
  /** written form: 三本, 四時, 十 (とお) */
  kanji: string;
  kana: string;
  /** other accepted readings: はちほん, じっぽん */
  alt?: string[];
  change: Change;
  /** why a special reading is special */
  why?: string;
}

export interface Counter {
  /** URL slug */
  id: string;
  glyph: string;
  /** the counter on its own: ほん */
  kana: string;
  romaji: string;
  gloss: string;
  examples: string;
  question: { kanji: string; kana: string; alt?: string[]; change: Change };
  /** つ: the whole ring is the native Japanese number set */
  native?: boolean;
  /** "Now" jumps here: the current hour, month or weekday */
  now?: "hour" | "month" | "weekday";
  note?: string;
  cells: CountCell[];
}

// ---- Numbers -------------------------------------------------------------

const ONES_KANA = ["", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"];
const ONES_KANJI = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];

/** Plain Sino-Japanese reading as used in front of counters, 1-99: 4 = よん, 7 = なな. */
export function numKana(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new RangeError(`numKana(${n})`);
  const tens = Math.floor(n / 10);
  return (tens ? (tens > 1 ? ONES_KANA[tens] : "") + "じゅう" : "") + ONES_KANA[n % 10];
}

export function numKanji(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99) throw new RangeError(`numKanji(${n})`);
  const tens = Math.floor(n / 10);
  return (tens ? (tens > 1 ? ONES_KANJI[tens] : "") + "十" : "") + ONES_KANJI[n % 10];
}

// ---- Sound changes -----------------------------------------------------------

const H_TO_P: Record<string, string> = { は: "ぱ", ひ: "ぴ", ふ: "ぷ", へ: "ぺ", ほ: "ぽ" };
const VOICE: Record<string, string> = Object.fromEntries(
  [..."かきくけこさしすせそたちつてとはひふへほ"].map((c, i) => [c, [..."がぎぐげござじずぜぞだぢづでどばびぶべぼ"][i]])
);
const withFirst = (s: string, map: Record<string, string>) => (map[s[0]] ? map[s[0]] + s.slice(1) : null);

/** いち → いっ, ろく → ろっ, はち → はっ, じゅう → じゅっ (and じっ). */
function sokuonForms(num: string): string[] {
  for (const [end, short] of [["いち", "いっ"], ["ろく", "ろっ"], ["はち", "はっ"]] as const) {
    if (num.endsWith(end)) return [num.slice(0, -end.length) + short];
  }
  if (num.endsWith("じゅう")) return [num.slice(0, -3) + "じゅっ", num.slice(0, -3) + "じっ"];
  return [];
}

/** How `kana` differs from plain number + counter. `num` defaults to the
 *  number's plain reading; the question form passes なん. */
export function classify(num: string, counter: string, kana: string): Change {
  if (kana === num + counter) return "plain";
  if (kana === num + withFirst(counter, VOICE)) return "voiced";
  if (kana === num + withFirst(counter, H_TO_P)) return "p";
  for (const s of sokuonForms(num)) {
    if (kana === s + counter) return "sokuon";
    if (kana === s + withFirst(counter, H_TO_P)) return "p";
  }
  return "special";
}

// ---- Counters ----------------------------------------------------------------

type Special = Record<number, string>;
interface Spec {
  id: string;
  glyph: string;
  kana: string;
  romaji: string;
  gloss: string;
  examples: string;
  question: string;
  questionAlt?: string[];
  readings: string;
  numbers?: number[];
  alt?: Record<number, string[]>;
  why?: Special;
  native?: boolean;
  now?: Counter["now"];
  note?: string;
  /** written form of cell n when it is not number + glyph */
  kanji?: Record<number, string>;
}

const TEN = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];
const TWELVE = [...TEN, 11, 12];

function build(s: Spec): Counter {
  const numbers = s.numbers ?? TEN;
  const readings = s.readings.split(/\s+/);
  if (readings.length !== numbers.length) throw new Error(`${s.id}: ${readings.length} readings for ${numbers.length} numbers`);
  const q = s.question;
  return {
    id: s.id,
    glyph: s.glyph,
    kana: s.kana,
    romaji: s.romaji,
    gloss: s.gloss,
    examples: s.examples,
    question: {
      kanji: s.native ? "いくつ" : `何${s.glyph}`,
      kana: q,
      ...(s.questionAlt ? { alt: s.questionAlt } : {}),
      change: s.native ? "special" : classify("なん", s.kana, q),
    },
    ...(s.native ? { native: true } : {}),
    ...(s.now ? { now: s.now } : {}),
    ...(s.note ? { note: s.note } : {}),
    cells: numbers.map((n, i) => ({
      n,
      kanji: s.kanji?.[n] ?? numKanji(n) + s.glyph,
      kana: readings[i],
      ...(s.alt?.[n] ? { alt: s.alt[n] } : {}),
      change: s.native ? "special" : classify(numKana(n), s.kana, readings[i]),
      ...(s.why?.[n] ? { why: s.why[n] } : {}),
    })),
  };
}

const FOUR_YO = "4 is よ here, not よん.";
const SEVEN_SHICHI = "7 is しち here, not なな.";
const NINE_KU = "9 is く here, not きゅう.";

export const COUNTERS: Counter[] = [
  build({
    id: "tsu", glyph: "つ", kana: "つ", romaji: "tsu", native: true,
    gloss: "things in general, up to ten", examples: "apples, ideas, boxes - when no special counter comes to mind",
    question: "いくつ",
    readings: "ひとつ ふたつ みっつ よっつ いつつ むっつ ななつ やっつ ここのつ とお",
    kanji: { 1: "一つ", 2: "二つ", 3: "三つ", 4: "四つ", 5: "五つ", 6: "六つ", 7: "七つ", 8: "八つ", 9: "九つ", 10: "十" },
    note: "These are the native Japanese numbers, a separate set from いち, に, さん. They stop at ten: after that, use 11個 じゅういっこ.",
  }),
  build({
    id: "nin", glyph: "人", kana: "にん", romaji: "nin",
    gloss: "people", examples: "friends, students, customers",
    question: "なんにん",
    readings: "ひとり ふたり さんにん よにん ごにん ろくにん ななにん はちにん きゅうにん じゅうにん",
    alt: { 7: ["しちにん"] },
    why: { 1: "ひとり is a native word, not いち + にん.", 2: "ふたり is native too.", 4: FOUR_YO },
  }),
  build({
    id: "hon", glyph: "本", kana: "ほん", romaji: "hon",
    gloss: "long, thin things", examples: "pens, bottles, trees, umbrellas, films",
    question: "なんぼん",
    readings: "いっぽん にほん さんぼん よんほん ごほん ろっぽん ななほん はっぽん きゅうほん じゅっぽん",
    alt: { 8: ["はちほん"], 10: ["じっぽん"] },
  }),
  build({
    id: "mai", glyph: "枚", kana: "まい", romaji: "mai",
    gloss: "flat, thin things", examples: "paper, tickets, shirts, plates, photos",
    question: "なんまい",
    readings: "いちまい にまい さんまい よんまい ごまい ろくまい ななまい はちまい きゅうまい じゅうまい",
    note: "No sound changes at all: m does not shift. Compare it with 本 to see which positions move.",
  }),
  build({
    id: "hiki", glyph: "匹", kana: "ひき", romaji: "hiki",
    gloss: "small animals", examples: "cats, dogs, fish, insects",
    question: "なんびき",
    readings: "いっぴき にひき さんびき よんひき ごひき ろっぴき ななひき はっぴき きゅうひき じゅっぴき",
    alt: { 8: ["はちひき"], 10: ["じっぴき"] },
  }),
  build({
    id: "ko", glyph: "個", kana: "こ", romaji: "ko",
    gloss: "small, compact objects", examples: "apples, eggs, erasers, boxes",
    question: "なんこ",
    readings: "いっこ にこ さんこ よんこ ごこ ろっこ ななこ はっこ きゅうこ じゅっこ",
    alt: { 8: ["はちこ"], 10: ["じっこ"] },
  }),
  build({
    id: "satsu", glyph: "冊", kana: "さつ", romaji: "satsu",
    gloss: "books and notebooks", examples: "books, magazines, notebooks",
    question: "なんさつ",
    readings: "いっさつ にさつ さんさつ よんさつ ごさつ ろくさつ ななさつ はっさつ きゅうさつ じゅっさつ",
    alt: { 10: ["じっさつ"] },
    note: "6 stays ろくさつ - the small っ skips it here.",
  }),
  build({
    id: "hai", glyph: "杯", kana: "はい", romaji: "hai",
    gloss: "cups, glasses and bowlfuls", examples: "coffee, beer, rice, water",
    question: "なんばい",
    readings: "いっぱい にはい さんばい よんはい ごはい ろっぱい ななはい はっぱい きゅうはい じゅっぱい",
    alt: { 8: ["はちはい"], 10: ["じっぱい"] },
  }),
  build({
    id: "kai", glyph: "回", kana: "かい", romaji: "kai",
    gloss: "times, occurrences", examples: "visits, tries, rounds",
    question: "なんかい",
    readings: "いっかい にかい さんかい よんかい ごかい ろっかい ななかい はっかい きゅうかい じゅっかい",
    alt: { 8: ["はちかい"], 10: ["じっかい"] },
    note: "Sounds like 階 (floors) except at 3: さんかい here, さんがい for floors.",
  }),
  build({
    id: "kai-floors", glyph: "階", kana: "かい", romaji: "kai",
    gloss: "floors of a building", examples: "floors, storeys",
    question: "なんがい", questionAlt: ["なんかい"],
    readings: "いっかい にかい さんがい よんかい ごかい ろっかい ななかい はっかい きゅうかい じゅっかい",
    alt: { 3: ["さんかい"], 8: ["はちかい"], 10: ["じっかい"] },
  }),
  build({
    id: "sai", glyph: "歳", kana: "さい", romaji: "sai",
    gloss: "years of age", examples: "how old someone is",
    question: "なんさい",
    readings: "いっさい にさい さんさい よんさい ごさい ろくさい ななさい はっさい きゅうさい じゅっさい",
    alt: { 10: ["じっさい"] },
    note: "20 has its own word: 二十歳 はたち. Politely, ask おいくつですか.",
  }),
  build({
    id: "en", glyph: "円", kana: "えん", romaji: "en",
    gloss: "yen", examples: "prices, money",
    question: "なんえん",
    readings: "いちえん にえん さんえん よえん ごえん ろくえん ななえん はちえん きゅうえん じゅうえん",
    why: { 4: FOUR_YO },
    note: "To ask a price, いくらですか is more natural than 何円.",
  }),
  build({
    id: "fun", glyph: "分", kana: "ふん", romaji: "fun",
    gloss: "minutes", examples: "telling the time, durations",
    question: "なんぷん",
    readings: "いっぷん にふん さんぷん よんぷん ごふん ろっぷん ななふん はっぷん きゅうふん じゅっぷん",
    alt: { 8: ["はちふん"], 10: ["じっぷん"] },
    note: "Half past is 半 はん: 九時半 くじはん. 20 and 30 minutes follow 10: にじゅっぷん, さんじゅっぷん.",
  }),
  build({
    id: "ji", glyph: "時", kana: "じ", romaji: "ji", now: "hour",
    gloss: "o'clock", examples: "telling the time",
    question: "なんじ",
    numbers: TWELVE,
    readings: "いちじ にじ さんじ よじ ごじ ろくじ しちじ はちじ くじ じゅうじ じゅういちじ じゅうにじ",
    alt: { 7: ["ななじ"] },
    why: { 4: FOUR_YO, 7: SEVEN_SHICHI, 9: NINE_KU },
    note: "午前 ごぜん is a.m., 午後 ごご is p.m.: 午後三時 ごごさんじ. 時間 じかん counts hours of duration: 三時間.",
  }),
  build({
    id: "nichi", glyph: "日", kana: "にち", romaji: "nichi",
    gloss: "days of the month", examples: "dates, and how many days",
    question: "なんにち",
    numbers: [...TEN, 14, 20, 24],
    readings: "ついたち ふつか みっか よっか いつか むいか なのか ようか ここのか とおか じゅうよっか はつか にじゅうよっか",
    why: {
      1: "ついたち comes from 月立ち つきたち, the new month rising. As a length of time, one day is いちにち.",
      2: "The first ten days use native Japanese words.", 3: "Native, like ふつか.", 4: "Native, like ふつか.",
      5: "Native, like ふつか.", 6: "Native, like ふつか.", 7: "Native, like ふつか.", 8: "Native, like ふつか.",
      9: "Native, like ふつか.", 10: "Native, like ふつか.", 14: "Ends in よっか, like the 4th.",
      20: "はつか has its own word.", 24: "Ends in よっか, like the 4th.",
    },
    note: "Every other date is number + にち (十一日 じゅういちにち), but 17, 19, 27 and 29 use しち and く: じゅうしちにち, じゅうくにち.",
  }),
  build({
    id: "gatsu", glyph: "月", kana: "がつ", romaji: "gatsu", now: "month",
    gloss: "months of the year", examples: "January is 一月, December 十二月",
    question: "なんがつ",
    numbers: TWELVE,
    readings: "いちがつ にがつ さんがつ しがつ ごがつ ろくがつ しちがつ はちがつ くがつ じゅうがつ じゅういちがつ じゅうにがつ",
    why: { 4: "4 is し here, not よん.", 7: SEVEN_SHICHI, 9: NINE_KU },
    note: "For a number of months use か月: 一か月 いっかげつ.",
  }),
  build({
    id: "nen", glyph: "年", kana: "ねん", romaji: "nen",
    gloss: "years", examples: "durations, years of a date, school years",
    question: "なんねん",
    readings: "いちねん にねん さんねん よねん ごねん ろくねん ななねん はちねん きゅうねん じゅうねん",
    alt: { 7: ["しちねん"] },
    why: { 4: FOUR_YO },
  }),
];

export interface Weekday {
  kanji: string;
  kana: string;
  element: string;
  planet: string;
}

/** Monday first; each day is named after an element and its planet. */
export const WEEKDAYS: Weekday[] = [
  { kanji: "月曜日", kana: "げつようび", element: "moon", planet: "月 the moon" },
  { kanji: "火曜日", kana: "かようび", element: "fire", planet: "火星 Mars" },
  { kanji: "水曜日", kana: "すいようび", element: "water", planet: "水星 Mercury" },
  { kanji: "木曜日", kana: "もくようび", element: "wood", planet: "木星 Jupiter" },
  { kanji: "金曜日", kana: "きんようび", element: "gold, metal", planet: "金星 Venus" },
  { kanji: "土曜日", kana: "どようび", element: "earth", planet: "土星 Saturn" },
  { kanji: "日曜日", kana: "にちようび", element: "sun", planet: "日 the sun" },
];

export const WEEKDAY_COUNTER: Counter = {
  id: "youbi",
  glyph: "曜",
  kana: "ようび",
  romaji: "yōbi",
  gloss: "days of the week",
  examples: "each named after an element and its planet",
  question: { kanji: "何曜日", kana: "なんようび", change: "plain" },
  now: "weekday",
  cells: WEEKDAYS.map((d, i) => ({ n: i + 1, kanji: d.kanji, kana: d.kana, change: "plain", why: `${d.kanji[0]} ${d.element} - ${d.planet}.` })),
};

export const ALL_COUNTERS: Counter[] = [...COUNTERS, WEEKDAY_COUNTER];
export const getCounter = (id: string) => ALL_COUNTERS.find((c) => c.id === id);
export const DEFAULT_COUNTER = "hon";

/** Day of the month as said: every date 1-31 (the dial shows the special ones). */
export function dayKana(d: number): string {
  const special = COUNTERS.find((c) => c.id === "nichi")!.cells.find((c) => c.n === d);
  if (special) return special.kana;
  if (d % 10 === 7) return numKana(d).replace(/なな$/, "しち") + "にち";
  if (d % 10 === 9) return numKana(d).replace(/きゅう$/, "く") + "にち";
  return numKana(d) + "にち";
}

/** Why a cell reads the way it does, in one line. */
export function rule(c: Counter, cell: CountCell): string {
  if (cell.why) return cell.why;
  if (c.native) return c.note ?? "";
  const first = c.kana[0];
  switch (cell.change) {
    case "plain":
      return `${numKana(cell.n)} + ${c.kana}, said just as written.`;
    case "sokuon":
      return "いち, ろく, はち and じゅう shrink to a small っ in front of k, s, t and h sounds.";
    case "p":
      return cell.kana.startsWith(numKana(cell.n))
        ? `After ん, ${first} becomes a p-sound: ${c.kana} → ${cell.kana.slice(numKana(cell.n).length)}.`
        : `The number shrinks to a small っ, and ${first} becomes a p-sound.`;
    case "voiced":
      return `After さん, ${c.glyph} voices its first sound: ${first} → ${cell.kana[numKana(cell.n).length]}. Not every counter does - learn it with the counter.`;
    default:
      return "A fixed reading: learn it as a word.";
  }
}

export const AUDIO_DIR = "/audio/japanese/counters";
export const clipId = (counterId: string, n: number | "q") => `${counterId}-${n}`;
export const dayClip = (d: number) => `day-${d}`;

// ---- Any number ----------------------------------------------------------------

const DIGIT = ["", "いち", "に", "さん", "よん", "ご", "ろく", "なな", "はち", "きゅう"];
const HUNDRED: Record<number, string> = { 1: "ひゃく", 3: "さんびゃく", 6: "ろっぴゃく", 8: "はっぴゃく" };
const THOUSAND: Record<number, string> = { 1: "せん", 3: "さんぜん", 8: "はっせん" };

function under10000(x: number, leadingSen = "せん"): string {
  const th = Math.floor(x / 1000);
  const h = Math.floor(x / 100) % 10;
  const t = Math.floor(x / 10) % 10;
  const o = x % 10;
  return (
    (th ? (th === 1 ? leadingSen : THOUSAND[th] ?? DIGIT[th] + "せん") : "") +
    (h ? HUNDRED[h] ?? DIGIT[h] + "ひゃく" : "") +
    (t ? (t === 1 ? "" : DIGIT[t]) + "じゅう" : "") +
    DIGIT[o]
  );
}

/** A number said aloud, 1 - 99,999,999, with the 百/千 sound changes:
 *  さんびゃく, ろっぴゃく, はっぴゃく, さんぜん, はっせん, いっせんまん. */
export function numberWord(n: number): string {
  if (!Number.isInteger(n) || n < 1 || n > 99_999_999) throw new RangeError(`numberWord(${n})`);
  const man = Math.floor(n / 10_000);
  const rest = n % 10_000;
  return (man ? (man === 1 ? "いち" : under10000(man, "いっせん")) + "まん" : "") + (rest ? under10000(rest) : "");
}

/** Kanji numerals: 三百, 二千二十六, 一万. */
export function numberKanji(n: number): string {
  const K = ["", "一", "二", "三", "四", "五", "六", "七", "八", "九"];
  const part = (x: number) => {
    const th = Math.floor(x / 1000);
    const h = Math.floor(x / 100) % 10;
    const t = Math.floor(x / 10) % 10;
    const o = x % 10;
    return (th ? (th === 1 ? "" : K[th]) + "千" : "") + (h ? (h === 1 ? "" : K[h]) + "百" : "") + (t ? (t === 1 ? "" : K[t]) + "十" : "") + K[o];
  };
  const man = Math.floor(n / 10_000);
  return (man ? part(man) + "万" : "") + part(n % 10_000);
}

export interface Reading {
  kana: string;
  /** [start, end) of the part that changed at the join, as on the wheel */
  span: [number, number] | null;
  /** which slice of the wheel the number behaves like */
  like: number | null;
  rule: string;
}

/** Readings that only hold for the bare number: ひとり, ふたり, はたち. */
const STANDALONE: Record<string, Record<number, string>> = {
  nin: { 1: "ひとり", 2: "ふたり" },
  sai: { 20: "はたち" },
};

export const countRange = (c: Counter): [number, number] =>
  c.native ? [1, 10] : c.id === "nichi" ? [1, 31] : c.id === "gatsu" ? [1, 12] : c.id === "ji" ? [1, 24] : c.id === "fun" ? [1, 59] : c.id === "youbi" ? [1, 7] : [1, 99_999_999];

/** How n is said with this counter - the wheel's rule applied to any number.
 *  The last number word decides: 1-9 use their own slice (21本 = にじゅう +
 *  いっぽん), 十 uses the 10 slice, 百 behaves like 6 (ひゃっぽん), and 千 or
 *  万 end in ん and behave like 3 (せんぼん). */
export function readCount(c: Counter, n: number): Reading | null {
  const [lo, hi] = countRange(c);
  if (!Number.isInteger(n) || n < lo || n > hi || c.id === "youbi") return null;
  const cell = (k: number) => c.cells.find((x) => x.n === k);
  const special = STANDALONE[c.id]?.[n];
  if (special) return { kana: special, span: [0, special.length], like: null, rule: `${special} is a word of its own - only for exactly ${n}.` };
  if (c.native || c.id === "nichi" || n <= 10 || (c.id === "gatsu" && n <= 12) || (c.id === "ji" && n <= 12)) {
    const x = c.id === "nichi" ? { kana: dayKana(n), change: (cell(n)?.change ?? "plain") as Change, why: cell(n)?.why } : cell(n);
    if (!x) return null;
    const plain = numKana(n) + c.kana;
    const same = x.kana === plain;
    return {
      kana: x.kana,
      span: same ? null : [0, x.kana.endsWith(c.kana) ? x.kana.length - c.kana.length : x.kana.length],
      like: cell(n) ? n : null,
      rule: same ? "Number + counter, said as written." : (x as CountCell).why ?? "The same reading as on the wheel.",
    };
  }
  const o = n % 10;
  if (o) {
    const prefix = numberWord(n - o);
    const x = STANDALONE[c.id]?.[o] ? { kana: DIGIT[o] + c.kana } : cell(o)!;
    const sp = changedJoin(x.kana, DIGIT[o], c.kana);
    return {
      kana: prefix + x.kana,
      span: sp ? [prefix.length + sp[0], prefix.length + sp[1]] : null,
      like: o,
      rule: STANDALONE[c.id]?.[o] ? `Ends in ${o}: inside a bigger number it is regular, ${DIGIT[o]}${c.kana}.` : `Ends in ${o}, so it takes the ${o} slice: ${x.kana}.`,
    };
  }
  if (n % 100) {
    const t = Math.floor(n / 10) % 10;
    const prefix = (n - t * 10 ? numberWord(n - t * 10) : "") + (t === 1 ? "" : DIGIT[t]);
    const x = cell(10)!;
    const sp = changedJoin(x.kana, "じゅう", c.kana);
    return { kana: prefix + x.kana, span: sp ? [prefix.length + sp[0], prefix.length + sp[1]] : null, like: 10, rule: `Ends in 十, so it takes the 10 slice: ${x.kana}.` };
  }
  const word = numberWord(n);
  if (n % 1000) {
    // ends in ひゃく: behaves like ろく (6)
    const six = cell(6)!.kana;
    const geminates = six.startsWith("ろっ");
    const tail = six.slice(2);
    const kana = geminates ? word.slice(0, -1) + "っ" + tail : word + tail;
    const at = word.length - 1;
    return { kana, span: geminates ? [at, at + 1 + (tail !== c.kana ? 1 : 0)] : null, like: 6, rule: `Ends in ひゃく, which behaves like ろく (6): ${six} → ${kana.slice(word.length - 3)}.` };
  }
  // ends in せん or まん: behaves like さん (3)
  const three = cell(3)!.kana;
  const tail = three.slice(2);
  return {
    kana: word + tail,
    span: tail !== c.kana ? [word.length, word.length + 1] : null,
    like: 3,
    rule: `Ends in ${word.endsWith("まん") ? "まん" : "せん"} - an ん, like さん (3): ${three}.`,
  };
}

/** Where a reading departs from plain digit + counter: い[っぽ]ん. */
function changedJoin(kana: string, digit: string, counter: string): [number, number] | null {
  const plain = digit + counter;
  if (kana === plain) return null;
  let a = 0;
  while (a < kana.length && kana[a] === plain[a]) a++;
  let b = 0;
  while (b < kana.length - a && kana[kana.length - 1 - b] === plain[plain.length - 1 - b]) b++;
  return a < kana.length - b ? [a, kana.length - b] : [a, a];
}

/** Wrong answers for the test: the other sound changes a learner might try,
 *  never the answer or an accepted alternative. Empty for cells nothing
 *  plausible competes with (にまい) - those stay visible and untested. */
export function distractors(c: Counter, x: CountCell): string[] {
  if (c.native || c.id === "youbi") return [];
  const num = numKana(x.n);
  const out = new Set<string>();
  const add = (s: string) => s !== x.kana && !x.alt?.includes(s) && out.add(s);
  const voiced = withFirst(c.kana, VOICE);
  const p = withFirst(c.kana, H_TO_P);
  // a small っ only doubles k, s, t and h/p sounds
  const canDouble = /^[かきくけこさしすせそたちつてとはひふへほぱぴぷぺぽ]/.test(c.kana);
  add(num + c.kana);
  if (voiced) add(num + voiced);
  if (p) add(num + p);
  if (canDouble) {
    for (const so of sokuonForms(num).slice(0, 1)) {
      add(so + c.kana);
      if (p) add(so + p);
    }
  }
  if (x.n === 4) ["よ", "し"].forEach((d) => add(d + c.kana));
  if (x.n === 7) add("しち" + c.kana);
  if (x.n === 9) add("く" + c.kana);
  return [...out].slice(0, 4);
}

/** What gets counted, drawn as a row of objects in the detail panel. */
export const COUNT_EMOJI: Record<string, string> = {
  tsu: "🍙", nin: "🧑", hon: "✏️", mai: "📄", hiki: "🐟", ko: "🍎", satsu: "📘", hai: "☕", kai: "🔁", "kai-floors": "🏢", sai: "🎂", en: "🪙", nen: "🎍",
};
