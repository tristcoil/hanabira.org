// Static data for the /japanese/kana page: gojūon-structured kana tables,
// mnemonics, lookalike groups, common words and reading challenges.

export interface KanaCell {
  h: string; // hiragana
  k: string; // katakana
  romaji: string;
}

export interface KanaGridRow {
  label: string; // consonant row label ("–" for the vowel row)
  cells: (KanaCell | null)[]; // one per vowel column; null = gap in the gojūon
}

export const VOWEL_HEADERS = ["a", "i", "u", "e", "o"];
export const YOON_HEADERS = ["ya", "yu", "yo"];

const c = (h: string, k: string, romaji: string): KanaCell => ({ h, k, romaji });

export const basicRows: KanaGridRow[] = [
  { label: "–", cells: [c("あ", "ア", "a"), c("い", "イ", "i"), c("う", "ウ", "u"), c("え", "エ", "e"), c("お", "オ", "o")] },
  { label: "k", cells: [c("か", "カ", "ka"), c("き", "キ", "ki"), c("く", "ク", "ku"), c("け", "ケ", "ke"), c("こ", "コ", "ko")] },
  { label: "s", cells: [c("さ", "サ", "sa"), c("し", "シ", "shi"), c("す", "ス", "su"), c("せ", "セ", "se"), c("そ", "ソ", "so")] },
  { label: "t", cells: [c("た", "タ", "ta"), c("ち", "チ", "chi"), c("つ", "ツ", "tsu"), c("て", "テ", "te"), c("と", "ト", "to")] },
  { label: "n", cells: [c("な", "ナ", "na"), c("に", "ニ", "ni"), c("ぬ", "ヌ", "nu"), c("ね", "ネ", "ne"), c("の", "ノ", "no")] },
  { label: "h", cells: [c("は", "ハ", "ha"), c("ひ", "ヒ", "hi"), c("ふ", "フ", "fu"), c("へ", "ヘ", "he"), c("ほ", "ホ", "ho")] },
  { label: "m", cells: [c("ま", "マ", "ma"), c("み", "ミ", "mi"), c("む", "ム", "mu"), c("め", "メ", "me"), c("も", "モ", "mo")] },
  { label: "y", cells: [c("や", "ヤ", "ya"), null, c("ゆ", "ユ", "yu"), null, c("よ", "ヨ", "yo")] },
  { label: "r", cells: [c("ら", "ラ", "ra"), c("り", "リ", "ri"), c("る", "ル", "ru"), c("れ", "レ", "re"), c("ろ", "ロ", "ro")] },
  { label: "w", cells: [c("わ", "ワ", "wa"), null, null, null, c("を", "ヲ", "wo")] },
  { label: "n", cells: [c("ん", "ン", "n"), null, null, null, null] },
];

export const dakutenRows: KanaGridRow[] = [
  { label: "g", cells: [c("が", "ガ", "ga"), c("ぎ", "ギ", "gi"), c("ぐ", "グ", "gu"), c("げ", "ゲ", "ge"), c("ご", "ゴ", "go")] },
  { label: "z", cells: [c("ざ", "ザ", "za"), c("じ", "ジ", "ji"), c("ず", "ズ", "zu"), c("ぜ", "ゼ", "ze"), c("ぞ", "ゾ", "zo")] },
  { label: "d", cells: [c("だ", "ダ", "da"), c("ぢ", "ヂ", "ji"), c("づ", "ヅ", "zu"), c("で", "デ", "de"), c("ど", "ド", "do")] },
  { label: "b", cells: [c("ば", "バ", "ba"), c("び", "ビ", "bi"), c("ぶ", "ブ", "bu"), c("べ", "ベ", "be"), c("ぼ", "ボ", "bo")] },
  { label: "p", cells: [c("ぱ", "パ", "pa"), c("ぴ", "ピ", "pi"), c("ぷ", "プ", "pu"), c("ぺ", "ペ", "pe"), c("ぽ", "ポ", "po")] },
];

export const compoundRows: KanaGridRow[] = [
  { label: "ky", cells: [c("きゃ", "キャ", "kya"), c("きゅ", "キュ", "kyu"), c("きょ", "キョ", "kyo")] },
  { label: "sh", cells: [c("しゃ", "シャ", "sha"), c("しゅ", "シュ", "shu"), c("しょ", "ショ", "sho")] },
  { label: "ch", cells: [c("ちゃ", "チャ", "cha"), c("ちゅ", "チュ", "chu"), c("ちょ", "チョ", "cho")] },
  { label: "ny", cells: [c("にゃ", "ニャ", "nya"), c("にゅ", "ニュ", "nyu"), c("にょ", "ニョ", "nyo")] },
  { label: "hy", cells: [c("ひゃ", "ヒャ", "hya"), c("ひゅ", "ヒュ", "hyu"), c("ひょ", "ヒョ", "hyo")] },
  { label: "my", cells: [c("みゃ", "ミャ", "mya"), c("みゅ", "ミュ", "myu"), c("みょ", "ミョ", "myo")] },
  { label: "ry", cells: [c("りゃ", "リャ", "rya"), c("りゅ", "リュ", "ryu"), c("りょ", "リョ", "ryo")] },
  { label: "gy", cells: [c("ぎゃ", "ギャ", "gya"), c("ぎゅ", "ギュ", "gyu"), c("ぎょ", "ギョ", "gyo")] },
  { label: "j", cells: [c("じゃ", "ジャ", "ja"), c("じゅ", "ジュ", "ju"), c("じょ", "ジョ", "jo")] },
  { label: "by", cells: [c("びゃ", "ビャ", "bya"), c("びゅ", "ビュ", "byu"), c("びょ", "ビョ", "byo")] },
  { label: "py", cells: [c("ぴゃ", "ピャ", "pya"), c("ぴゅ", "ピュ", "pyu"), c("ぴょ", "ピョ", "pyo")] },
];

export interface SmallKana {
  h: string;
  k: string;
  romaji: string;
  note: string;
  audioChar: string; // small kana have no isolated sound: play the full-size kana / an example word
}

export const smallKana: SmallKana[] = [
  { h: "ぁ", k: "ァ", romaji: "a", note: "small a", audioChar: "あ" },
  { h: "ぃ", k: "ィ", romaji: "i", note: "small i", audioChar: "い" },
  { h: "ぅ", k: "ゥ", romaji: "u", note: "small u", audioChar: "う" },
  { h: "ぇ", k: "ェ", romaji: "e", note: "small e", audioChar: "え" },
  { h: "ぉ", k: "ォ", romaji: "o", note: "small o", audioChar: "お" },
  { h: "っ", k: "ッ", romaji: "(pause)", note: "sokuon - doubles the next consonant", audioChar: "がっこう" },
  { h: "ゃ", k: "ャ", romaji: "ya", note: "small ya", audioChar: "や" },
  { h: "ゅ", k: "ュ", romaji: "yu", note: "small yu", audioChar: "ゆ" },
  { h: "ょ", k: "ョ", romaji: "yo", note: "small yo", audioChar: "よ" },
];

export interface ForeignCombo {
  k: string;
  romaji: string;
  comp: string;
}

export const foreignCombos: ForeignCombo[] = [
  { k: "ファ", romaji: "fa", comp: "フ + ァ" },
  { k: "フィ", romaji: "fi", comp: "フ + ィ" },
  { k: "フェ", romaji: "fe", comp: "フ + ェ" },
  { k: "フォ", romaji: "fo", comp: "フ + ォ" },
  { k: "ヴァ", romaji: "va", comp: "ヴ + ァ" },
  { k: "ヴィ", romaji: "vi", comp: "ヴ + ィ" },
  { k: "ヴ", romaji: "vu", comp: "ウ + ゛" },
  { k: "ヴェ", romaji: "ve", comp: "ヴ + ェ" },
  { k: "ヴォ", romaji: "vo", comp: "ヴ + ォ" },
  { k: "ウィ", romaji: "wi", comp: "ウ + ィ" },
  { k: "ウェ", romaji: "we", comp: "ウ + ェ" },
  { k: "ウォ", romaji: "wo", comp: "ウ + ォ" },
  { k: "シェ", romaji: "she", comp: "シ + ェ" },
  { k: "ジェ", romaji: "je", comp: "ジ + ェ" },
  { k: "チェ", romaji: "che", comp: "チ + ェ" },
  { k: "ティ", romaji: "ti", comp: "テ + ィ" },
  { k: "トゥ", romaji: "tu", comp: "ト + ゥ" },
  { k: "ディ", romaji: "di", comp: "デ + ィ" },
  { k: "ドゥ", romaji: "du", comp: "ド + ゥ" },
];

export interface KanaWord {
  word: string;
  romaji: string;
  meaning: string;
}

export const commonHiraganaWords: KanaWord[] = [
  { word: "こんにちは", romaji: "konnichiwa", meaning: "Hello" },
  { word: "ありがとう", romaji: "arigatō", meaning: "Thank you" },
  { word: "さようなら", romaji: "sayōnara", meaning: "Goodbye" },
  { word: "はい", romaji: "hai", meaning: "Yes" },
  { word: "いいえ", romaji: "iie", meaning: "No" },
  { word: "おはよう", romaji: "ohayō", meaning: "Good morning" },
  { word: "おやすみ", romaji: "oyasumi", meaning: "Good night" },
  { word: "すみません", romaji: "sumimasen", meaning: "Excuse me / Sorry" },
  { word: "いただきます", romaji: "itadakimasu", meaning: "Let's eat" },
  { word: "ごちそうさま", romaji: "gochisōsama", meaning: "Thanks for the meal" },
];

export const commonKatakanaWords: KanaWord[] = [
  { word: "コーヒー", romaji: "kōhī", meaning: "Coffee" },
  { word: "コンピューター", romaji: "konpyūtā", meaning: "Computer" },
  { word: "スマートフォン", romaji: "sumātofon", meaning: "Smartphone" },
  { word: "テレビ", romaji: "terebi", meaning: "Television" },
  { word: "カメラ", romaji: "kamera", meaning: "Camera" },
  { word: "アイスクリーム", romaji: "aisukurīmu", meaning: "Ice cream" },
  { word: "ホテル", romaji: "hoteru", meaning: "Hotel" },
  { word: "レストラン", romaji: "resutoran", meaning: "Restaurant" },
  { word: "パーティー", romaji: "pātī", meaning: "Party" },
  { word: "バス", romaji: "basu", meaning: "Bus" },
];

// Shape-based mnemonics for every basic kana, keyed by character.
export const kanaMnemonics: Record<string, string> = {
  // hiragana
  あ: "An Apple with a leafy antenna on top - “a” is for apple.",
  い: "Two eels (ii) swimming side by side.",
  う: "A punch to the gut makes you go “ugh”.",
  え: "An Energetic ninja mid-stride - “eh!”",
  お: "A UFO taking off with a whoosh - “oh!”",
  か: "A Kite with a little ribbon fluttering beside it.",
  き: "A Key with two teeth.",
  く: "A cuckoo bird’s open beak - “ku, ku”.",
  け: "A Keg standing next to a wall.",
  こ: "Two Koi fish resting one above the other.",
  さ: "A fishing hook with bait, ready to catch a Salmon.",
  し: "A fishing line hanging into the Sea - “shi”.",
  す: "A Swing looping around its bar - “suuu”.",
  せ: "A mouth with a tooth showing, saying “say”.",
  そ: "A zigzag Sewing stitch - “so” it goes.",
  た: "Looks like “ta” written in Latin letters: t + a.",
  ち: "A Cheerleader’s ribbon in mid-twirl - “chi!”",
  つ: "A Tsunami wave curling over.",
  て: "An outstretched hand - て (te) means “hand” in Japanese.",
  と: "A Toe with a splinter stuck in it.",
  な: "A knot tied beneath a cross - “na”.",
  に: "A Needle lying beside two threads.",
  ぬ: "Noodles twirled around chopsticks, ending in a loop.",
  ね: "A cat (Neko) sitting with a curled tail.",
  の: "The slash of a “NO smoking” sign.",
  は: "An “H” holding a balloon - “ha ha!”",
  ひ: "A big grinning smile - “hee hee!”",
  ふ: "Mount Fuji with steam drifting off the summit.",
  へ: "A little hill you Head over - “he”.",
  ほ: "は’s twin wearing a hat - “ho ho ho!”",
  ま: "A Magician’s wand ending in a loop - “ma”.",
  み: "The number 21 tangled up - 21 Mistakes, “mi”!",
  む: "A cow’s face saying “MOO”.",
  め: "An eye with a lash across it - め (me) means “eye”.",
  も: "A fishhook that caught More worms - “mo(re)”.",
  や: "A Yak’s head with one horn.",
  ゆ: "A Unique fish swimming through a hoop - “yu”.",
  よ: "A Yo-yo dangling from a finger.",
  ら: "A Rapper holding a microphone - “ra!”",
  り: "A River flowing between two banks.",
  る: "A winding Route that ends in a cul-de-sac loop - “ru”.",
  れ: "A Runner kneeling at the starting line - “re(ady)!”",
  ろ: "The same Road as る but with no loop - a dead end, “ro”.",
  わ: "A sWan gliding on the Water - “wa”.",
  を: "Someone tripping and yelling “whoa!”",
  ん: "Looks exactly like the Latin letter “n”.",
  // katakana
  ア: "An Axe blade biting into wood - “a”.",
  イ: "An Eagle perched on a cliff edge - “i”.",
  ウ: "A window set into a roof - “ooh”, nice view.",
  エ: "An Elevator between two floors - “eh”.",
  オ: "An Opera singer flinging an arm out - “oh!”",
  カ: "Hiragana か without its ribbon - the same Kite.",
  キ: "A Key - the top half of hiragana き.",
  ク: "A Cook’s hat tilted to one side.",
  ケ: "A letter K missing one leg - “ke”.",
  コ: "The Corner of a box.",
  サ: "Two skewers over a Saw blade - “sa”.",
  シ: "A Smiling face splashed by water - strokes lie flat like a smile (vs ツ).",
  ス: "A Skater mid-glide - “su”.",
  セ: "Same shape as hiragana せ - a mouth saying “say”.",
  ソ: "One drop falling vertically - “so” (vs ン, which lies flat).",
  タ: "A Tadpole with a tail.",
  チ: "A cheerleader’s baton - “chi”, same twirl as ち.",
  ツ: "A Tsunami - strokes stand upright like a rising wave (vs シ).",
  テ: "A Telephone pole.",
  ト: "A Totem pole with a single branch.",
  ナ: "A kNife slicing on a diagonal - “na”.",
  ニ: "The number two, as two lines - に (ni) means “two”!",
  ヌ: "Chopsticks picking up Noodles.",
  ネ: "A Necktie knotted on a pole.",
  ノ: "A long Nose sliding downhill - “no”.",
  ハ: "Two hands apart in a High-five - “ha!”",
  ヒ: "A Heel mid-kick - “hi”.",
  フ: "A Flag waving from its pole - “fu”.",
  ヘ: "Identical to hiragana へ - the same little hill.",
  ホ: "A Holy cross with support beams - “ho”.",
  マ: "A Mask with a strap hanging down - “ma”.",
  ミ: "Three Missiles streaking past - “mi”.",
  ム: "A Muzzle drawn as a triangle - “mu”.",
  メ: "An X Marking a Mistake - “me”.",
  モ: "A Mower that cut three lines of grass - “mo”.",
  ヤ: "Same as hiragana や - the Yak’s horn.",
  ユ: "A U-turn sign - “yu”.",
  ヨ: "A comb with three teeth pointing left - “yo”.",
  ラ: "A Rack with a shelf on top - “ra”.",
  リ: "Same River as hiragana り - two banks.",
  ル: "A Route that splits at the end - “ru”.",
  レ: "A Ledge jutting out - “re”.",
  ロ: "A ROck-solid square - “ro”.",
  ワ: "A Wine glass seen from the side - “wa”.",
  ヲ: "A tilted fork - “whoa!”",
  ン: "One drop lying flat with an upward flick - “n” (vs ソ, which stands upright).",
};

export interface LookalikeGroup {
  chars: string[];
  tip: string;
}

export const kanaLookalikes: LookalikeGroup[] = [
  { chars: ["シ", "ツ"], tip: "シ (shi): strokes lie flat and the long stroke sweeps up from the bottom. ツ (tsu): strokes stand upright and the long stroke falls from the top." },
  { chars: ["ソ", "ン"], tip: "ソ (so): the short stroke is vertical, the long stroke falls from the top. ン (n): the short stroke is horizontal, the long stroke sweeps up." },
  { chars: ["は", "ほ", "ま"], tip: "は has one crossbar, ほ has two, ま has no left post - just the loop." },
  { chars: ["ぬ", "め"], tip: "ぬ (nu) ends in a loop - noodles are loopy. め (me) has no loop." },
  { chars: ["わ", "れ", "ね"], tip: "All share the left post. わ curves in, れ kicks out, ね (neko) curls into a cat-tail loop." },
  { chars: ["る", "ろ"], tip: "る (ru) ends in a loop, ろ (ro) is the same road with no loop." },
  { chars: ["き", "さ"], tip: "き (ki) has two crossbars, さ (sa) only one." },
  { chars: ["ク", "タ"], tip: "ク (ku) is the bare cook’s hat; タ (ta) is ク with an extra stroke - the tadpole’s tail." },
  { chars: ["ワ", "フ", "ウ"], tip: "フ is the bare flag. ワ adds a left post. ウ adds a stem on top." },
  { chars: ["チ", "テ"], tip: "チ (chi) has a slanted top stroke; テ (te) has two horizontal bars." },
];

export interface ReadingChallengeItem {
  text: string;
  romaji: string;
  meaning: string;
  audioKey?: string; // /audio/japanese/kana/v_<key>.mp3 - omit if no audio file
}

export interface ReadingChallengeLevel {
  title: string;
  items: ReadingChallengeItem[];
}

export const kanaReadingChallenges: ReadingChallengeLevel[] = [
  {
    title: "Level 1 - First words",
    items: [
      { text: "ねこ", romaji: "neko", meaning: "cat", audioKey: "ねこ" },
      { text: "みず", romaji: "mizu", meaning: "water", audioKey: "みず" },
      { text: "すし", romaji: "sushi", meaning: "sushi", audioKey: "すし" },
      { text: "やま", romaji: "yama", meaning: "mountain", audioKey: "やま" },
      { text: "さかな", romaji: "sakana", meaning: "fish", audioKey: "さかな" },
    ],
  },
  {
    title: "Level 2 - Longer words",
    items: [
      { text: "かわいい", romaji: "kawaii", meaning: "cute", audioKey: "かわいい" },
      { text: "おいしい", romaji: "oishii", meaning: "delicious", audioKey: "おいしい" },
      { text: "たのしい", romaji: "tanoshii", meaning: "fun", audioKey: "たのしい" },
      { text: "がっこう", romaji: "gakkō", meaning: "school (note the small っ!)", audioKey: "がっこう" },
    ],
  },
  {
    title: "Level 3 - Katakana",
    items: [
      { text: "アニメ", romaji: "anime", meaning: "anime", audioKey: "アニメ" },
      { text: "ラーメン", romaji: "rāmen", meaning: "ramen", audioKey: "ラーメン" },
      { text: "バナナ", romaji: "banana", meaning: "banana", audioKey: "バナナ" },
      { text: "ピアノ", romaji: "piano", meaning: "piano", audioKey: "ピアノ" },
    ],
  },
  {
    title: "Level 4 - Full sentences!",
    items: [
      { text: "これはねこです。", romaji: "kore wa neko desu.", meaning: "This is a cat.", audioKey: "これはねこです" },
      { text: "すしがすきです。", romaji: "sushi ga suki desu.", meaning: "I like sushi.", audioKey: "すしがすきです" },
    ],
  },
];

// Audio: basic kana have per-character files; small kana map to their full-size sound.
export function kanaAudioUrl(char: string): string {
  const small = smallKana.find((s) => s.h === char || s.k === char);
  const key = small ? small.audioChar : char;
  return `/audio/japanese/kana/v_${encodeURIComponent(key)}.mp3`;
}

// ---- Romaji → kana converter ----------------------------------------------

const ROMAJI_TO_HIRAGANA: Record<string, string> = {
  kya: "きゃ", kyu: "きゅ", kyo: "きょ", sha: "しゃ", shu: "しゅ", sho: "しょ",
  cha: "ちゃ", chu: "ちゅ", cho: "ちょ", nya: "にゃ", nyu: "にゅ", nyo: "にょ",
  hya: "ひゃ", hyu: "ひゅ", hyo: "ひょ", mya: "みゃ", myu: "みゅ", myo: "みょ",
  rya: "りゃ", ryu: "りゅ", ryo: "りょ", gya: "ぎゃ", gyu: "ぎゅ", gyo: "ぎょ",
  ja: "じゃ", ju: "じゅ", jo: "じょ", ji: "じ", bya: "びゃ", byu: "びゅ", byo: "びょ",
  pya: "ぴゃ", pyu: "ぴゅ", pyo: "ぴょ", shi: "し", chi: "ち", tsu: "つ", fu: "ふ",
  ka: "か", ki: "き", ku: "く", ke: "け", ko: "こ",
  sa: "さ", su: "す", se: "せ", so: "そ",
  ta: "た", te: "て", to: "と",
  na: "な", ni: "に", nu: "ぬ", ne: "ね", no: "の",
  ha: "は", hi: "ひ", he: "へ", ho: "ほ",
  ma: "ま", mi: "み", mu: "む", me: "め", mo: "も",
  ya: "や", yu: "ゆ", yo: "よ",
  ra: "ら", ri: "り", ru: "る", re: "れ", ro: "ろ",
  wa: "わ", wo: "を",
  ga: "が", gi: "ぎ", gu: "ぐ", ge: "げ", go: "ご",
  za: "ざ", zu: "ず", ze: "ぜ", zo: "ぞ",
  da: "だ", de: "で", do: "ど",
  ba: "ば", bi: "び", bu: "ぶ", be: "べ", bo: "ぼ",
  pa: "ぱ", pi: "ぴ", pu: "ぷ", pe: "ぺ", po: "ぽ",
  a: "あ", i: "い", u: "う", e: "え", o: "お", n: "ん",
};

const HIRA_TO_KATA_OFFSET = "ァ".charCodeAt(0) - "ぁ".charCodeAt(0);

export function hiraganaToKatakana(text: string): string {
  return text
    .split("")
    .map((ch) =>
      ch >= "ぁ" && ch <= "ゖ" ? String.fromCharCode(ch.charCodeAt(0) + HIRA_TO_KATA_OFFSET) : ch
    )
    .join("");
}

/**
 * Convert romaji to kana. Returns hiragana and katakana versions plus any
 * unconvertible leftovers. Handles digraphs, doubled consonants (small っ),
 * syllabic n, and - in katakana - long vowels as ー.
 */
export function romajiToKana(input: string): { hiragana: string; katakana: string; leftover: string } {
  const text = input.toLowerCase().replace(/[^a-z\-\s']/g, "");
  let hira = "";
  let kataLong = ""; // parallel build marking long vowels for katakana
  let leftover = "";
  let i = 0;
  let lastVowel = "";
  const vowels = "aiueo";

  while (i < text.length) {
    const chunk = text.slice(i, i + 4);
    if (chunk[0] === " " || chunk[0] === "'") {
      i += 1;
      lastVowel = "";
      continue;
    }
    if (chunk[0] === "-") {
      kataLong += "ー";
      hira += lastVowel ? ROMAJI_TO_HIRAGANA[lastVowel] : "ー";
      i += 1;
      continue;
    }
    // doubled consonant → sokuon (but not "nn")
    if (
      chunk.length >= 2 &&
      chunk[0] === chunk[1] &&
      !vowels.includes(chunk[0]) &&
      chunk[0] !== "n"
    ) {
      hira += "っ";
      kataLong += "っ";
      i += 1;
      continue;
    }
    // syllabic n before a consonant or at the end
    if (chunk[0] === "n" && (chunk.length === 1 || (!vowels.includes(chunk[1]) && chunk[1] !== "y"))) {
      hira += "ん";
      kataLong += "ん";
      i += 1;
      lastVowel = "";
      continue;
    }
    // repeated vowel → long vowel (ー in katakana)
    if (vowels.includes(chunk[0]) && chunk[0] === lastVowel) {
      hira += ROMAJI_TO_HIRAGANA[chunk[0]];
      kataLong += "ー";
      i += 1;
      continue;
    }
    let matched = false;
    for (const len of [3, 2, 1]) {
      const part = text.slice(i, i + len);
      const kana = ROMAJI_TO_HIRAGANA[part];
      if (kana) {
        hira += kana;
        kataLong += kana;
        i += len;
        lastVowel = vowels.includes(part[part.length - 1]) ? part[part.length - 1] : "";
        matched = true;
        break;
      }
    }
    if (!matched) {
      leftover += chunk[0];
      i += 1;
      lastVowel = "";
    }
  }

  return { hiragana: hira, katakana: hiraganaToKatakana(kataLong), leftover };
}
