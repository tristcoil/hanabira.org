/**
 * Kana course data - sequenced units for the Stage 0 beginner path.
 * Audio follows the existing convention: /audio/japanese/kana/v_<char>.mp3
 * (same files the /japanese/kana reference page uses).
 */

export interface KanaChar {
  char: string;
  romaji: string;
}

export interface ApplyWord {
  word: string;
  romaji: string;
  meaning: string;
}

export interface KanaUnit {
  id: string; // matches curriculum unit id, e.g. "0.1"
  title: string;
  script: "hiragana" | "katakana" | "mixed";
  intro: string;
  chars: KanaChar[];
  /** Real words readable with the kana learned so far (cumulative) */
  applyWords: ApplyWord[];
}

const k = (char: string, romaji: string): KanaChar => ({ char, romaji });

export const KANA_UNITS: KanaUnit[] = [
  {
    id: "0.1",
    title: "Hiragana: vowels, K & S rows",
    script: "hiragana",
    intro:
      "Japanese has 5 vowel sounds - every other kana is a consonant + one of these vowels. Tap each character to hear it.",
    chars: [
      k("あ", "a"), k("い", "i"), k("う", "u"), k("え", "e"), k("お", "o"),
      k("か", "ka"), k("き", "ki"), k("く", "ku"), k("け", "ke"), k("こ", "ko"),
      k("さ", "sa"), k("し", "shi"), k("す", "su"), k("せ", "se"), k("そ", "so"),
    ],
    applyWords: [
      { word: "あお", romaji: "ao", meaning: "blue" },
      { word: "いす", romaji: "isu", meaning: "chair" },
      { word: "すし", romaji: "sushi", meaning: "sushi" },
      { word: "かさ", romaji: "kasa", meaning: "umbrella" },
    ],
  },
  {
    id: "0.2",
    title: "Hiragana: T, N & H rows",
    script: "hiragana",
    intro:
      "Three more rows. Watch the irregulars: ち (chi), つ (tsu), ふ (fu) - they don't follow the pattern exactly.",
    chars: [
      k("た", "ta"), k("ち", "chi"), k("つ", "tsu"), k("て", "te"), k("と", "to"),
      k("な", "na"), k("に", "ni"), k("ぬ", "nu"), k("ね", "ne"), k("の", "no"),
      k("は", "ha"), k("ひ", "hi"), k("ふ", "fu"), k("へ", "he"), k("ほ", "ho"),
    ],
    applyWords: [
      { word: "ねこ", romaji: "neko", meaning: "cat" },
      { word: "はな", romaji: "hana", meaning: "flower" },
      { word: "ふね", romaji: "fune", meaning: "boat" },
      { word: "ひと", romaji: "hito", meaning: "person" },
    ],
  },
  {
    id: "0.3",
    title: "Hiragana: M, Y, R, W rows & ん",
    script: "hiragana",
    intro:
      "The last plain rows. ん is the only kana that is a consonant on its own - it ends words like にほん (Japan).",
    chars: [
      k("ま", "ma"), k("み", "mi"), k("む", "mu"), k("め", "me"), k("も", "mo"),
      k("や", "ya"), k("ゆ", "yu"), k("よ", "yo"),
      k("ら", "ra"), k("り", "ri"), k("る", "ru"), k("れ", "re"), k("ろ", "ro"),
      k("わ", "wa"), k("を", "wo"), k("ん", "n"),
    ],
    applyWords: [
      { word: "やま", romaji: "yama", meaning: "mountain" },
      { word: "よる", romaji: "yoru", meaning: "night" },
      { word: "みみ", romaji: "mimi", meaning: "ear" },
      { word: "にほん", romaji: "nihon", meaning: "Japan" },
    ],
  },
  {
    id: "0.4",
    title: "Hiragana: dakuten & handakuten",
    script: "hiragana",
    intro:
      "Two small marks unlock 25 more sounds: ゛ voices a consonant (か→が), ゜ turns H into P (は→ぱ). No new shapes to learn!",
    chars: [
      k("が", "ga"), k("ぎ", "gi"), k("ぐ", "gu"), k("げ", "ge"), k("ご", "go"),
      k("ざ", "za"), k("じ", "ji"), k("ず", "zu"), k("ぜ", "ze"), k("ぞ", "zo"),
      k("だ", "da"), k("ぢ", "ji"), k("づ", "zu"), k("で", "de"), k("ど", "do"),
      k("ば", "ba"), k("び", "bi"), k("ぶ", "bu"), k("べ", "be"), k("ぼ", "bo"),
      k("ぱ", "pa"), k("ぴ", "pi"), k("ぷ", "pu"), k("ぺ", "pe"), k("ぽ", "po"),
    ],
    applyWords: [
      { word: "かばん", romaji: "kaban", meaning: "bag" },
      { word: "てがみ", romaji: "tegami", meaning: "letter" },
      { word: "たべもの", romaji: "tabemono", meaning: "food" },
      { word: "でんわ", romaji: "denwa", meaning: "telephone" },
    ],
  },
  {
    id: "0.5",
    title: "Hiragana: combination sounds",
    script: "hiragana",
    intro:
      "A small ゃ・ゅ・ょ after an い-column kana blends into one syllable: き + ゃ = きゃ (kya). This completes hiragana!",
    chars: [
      k("きゃ", "kya"), k("きゅ", "kyu"), k("きょ", "kyo"),
      k("しゃ", "sha"), k("しゅ", "shu"), k("しょ", "sho"),
      k("ちゃ", "cha"), k("ちゅ", "chu"), k("ちょ", "cho"),
      k("にゃ", "nya"), k("にゅ", "nyu"), k("にょ", "nyo"),
      k("ひゃ", "hya"), k("ひゅ", "hyu"), k("ひょ", "hyo"),
      k("みゃ", "mya"), k("みゅ", "myu"), k("みょ", "myo"),
      k("りゃ", "rya"), k("りゅ", "ryu"), k("りょ", "ryo"),
      k("ぎゃ", "gya"), k("ぎゅ", "gyu"), k("ぎょ", "gyo"),
      k("じゃ", "ja"), k("じゅ", "ju"), k("じょ", "jo"),
      k("びゃ", "bya"), k("びゅ", "byu"), k("びょ", "byo"),
      k("ぴゃ", "pya"), k("ぴゅ", "pyu"), k("ぴょ", "pyo"),
    ],
    applyWords: [
      { word: "きょう", romaji: "kyou", meaning: "today" },
      { word: "おちゃ", romaji: "ocha", meaning: "tea" },
      { word: "しゃしん", romaji: "shashin", meaning: "photo" },
      { word: "じてんしゃ", romaji: "jitensha", meaning: "bicycle" },
    ],
  },
  {
    id: "0.6",
    title: "Katakana: vowels, K & S rows",
    script: "katakana",
    intro:
      "Katakana writes loanwords and foreign names - same sounds as hiragana, sharper shapes. The long-vowel dash ー stretches the sound: ケーキ (kēki).",
    chars: [
      k("ア", "a"), k("イ", "i"), k("ウ", "u"), k("エ", "e"), k("オ", "o"),
      k("カ", "ka"), k("キ", "ki"), k("ク", "ku"), k("ケ", "ke"), k("コ", "ko"),
      k("サ", "sa"), k("シ", "shi"), k("ス", "su"), k("セ", "se"), k("ソ", "so"),
    ],
    applyWords: [
      { word: "アイス", romaji: "aisu", meaning: "ice cream" },
      { word: "ケーキ", romaji: "kēki", meaning: "cake" },
      { word: "キス", romaji: "kisu", meaning: "kiss" },
      { word: "コース", romaji: "kōsu", meaning: "course" },
    ],
  },
  {
    id: "0.7",
    title: "Katakana: T, N & H rows",
    script: "katakana",
    intro:
      "Careful with the classic look-alikes: シ (shi) vs ツ (tsu), ソ (so) vs ン (n, next unit). The small ッ doubles the following consonant: チケット (chiketto).",
    chars: [
      k("タ", "ta"), k("チ", "chi"), k("ツ", "tsu"), k("テ", "te"), k("ト", "to"),
      k("ナ", "na"), k("ニ", "ni"), k("ヌ", "nu"), k("ネ", "ne"), k("ノ", "no"),
      k("ハ", "ha"), k("ヒ", "hi"), k("フ", "fu"), k("ヘ", "he"), k("ホ", "ho"),
    ],
    applyWords: [
      { word: "テスト", romaji: "tesuto", meaning: "test" },
      { word: "ナイフ", romaji: "naifu", meaning: "knife" },
      { word: "タクシー", romaji: "takushī", meaning: "taxi" },
      { word: "チケット", romaji: "chiketto", meaning: "ticket" },
    ],
  },
  {
    id: "0.8",
    title: "Katakana: M–ン & dakuten",
    script: "katakana",
    intro:
      "The rest of plain katakana plus the voiced marks - they work exactly like in hiragana (カ→ガ, ハ→バ/パ).",
    chars: [
      k("マ", "ma"), k("ミ", "mi"), k("ム", "mu"), k("メ", "me"), k("モ", "mo"),
      k("ヤ", "ya"), k("ユ", "yu"), k("ヨ", "yo"),
      k("ラ", "ra"), k("リ", "ri"), k("ル", "ru"), k("レ", "re"), k("ロ", "ro"),
      k("ワ", "wa"), k("ヲ", "wo"), k("ン", "n"),
      k("ガ", "ga"), k("ギ", "gi"), k("グ", "gu"), k("ゲ", "ge"), k("ゴ", "go"),
      k("ザ", "za"), k("ジ", "ji"), k("ズ", "zu"), k("ゼ", "ze"), k("ゾ", "zo"),
      k("ダ", "da"), k("デ", "de"), k("ド", "do"),
      k("バ", "ba"), k("ビ", "bi"), k("ブ", "bu"), k("ベ", "be"), k("ボ", "bo"),
      k("パ", "pa"), k("ピ", "pi"), k("プ", "pu"), k("ペ", "pe"), k("ポ", "po"),
    ],
    applyWords: [
      { word: "レモン", romaji: "remon", meaning: "lemon" },
      { word: "ラーメン", romaji: "rāmen", meaning: "ramen" },
      { word: "テレビ", romaji: "terebi", meaning: "TV" },
      { word: "パン", romaji: "pan", meaning: "bread" },
    ],
  },
  {
    id: "0.9",
    title: "Katakana: combination sounds",
    script: "katakana",
    intro:
      "Same blending rule as hiragana: small ャ・ュ・ョ. You can now read any katakana word on a Japanese menu.",
    chars: [
      k("キャ", "kya"), k("キュ", "kyu"), k("キョ", "kyo"),
      k("シャ", "sha"), k("シュ", "shu"), k("ショ", "sho"),
      k("チャ", "cha"), k("チュ", "chu"), k("チョ", "cho"),
      k("ニャ", "nya"), k("ニュ", "nyu"), k("ニョ", "nyo"),
      k("ヒャ", "hya"), k("ヒュ", "hyu"), k("ヒョ", "hyo"),
      k("ミャ", "mya"), k("ミュ", "myu"), k("ミョ", "myo"),
      k("リャ", "rya"), k("リュ", "ryu"), k("リョ", "ryo"),
      k("ギャ", "gya"), k("ギュ", "gyu"), k("ギョ", "gyo"),
      k("ジャ", "ja"), k("ジュ", "ju"), k("ジョ", "jo"),
      k("ビャ", "bya"), k("ビュ", "byu"), k("ビョ", "byo"),
      k("ピャ", "pya"), k("ピュ", "pyu"), k("ピョ", "pyo"),
    ],
    applyWords: [
      { word: "シャワー", romaji: "shawā", meaning: "shower" },
      { word: "ジュース", romaji: "jūsu", meaning: "juice" },
      { word: "チョコ", romaji: "choko", meaning: "chocolate" },
      { word: "ニュース", romaji: "nyūsu", meaning: "news" },
    ],
  },
  {
    id: "0.10",
    title: "Mixed review: all kana",
    script: "mixed",
    intro:
      "Everything together - hiragana and katakana side by side. Pass this and you can read Japanese. Time to learn words!",
    chars: [], // review unit - quiz draws from all previous units
    applyWords: [
      { word: "コーヒー", romaji: "kōhī", meaning: "coffee" },
      { word: "おちゃ", romaji: "ocha", meaning: "tea" },
      { word: "レストラン", romaji: "resutoran", meaning: "restaurant" },
      { word: "たべもの", romaji: "tabemono", meaning: "food" },
    ],
  },
];

export function getKanaUnit(id: string): KanaUnit | undefined {
  return KANA_UNITS.find((u) => u.id === id);
}

/** All chars up to and including the given unit (for cumulative review quizzes) */
export function charsThroughUnit(id: string): KanaChar[] {
  const idx = KANA_UNITS.findIndex((u) => u.id === id);
  if (idx === -1) return [];
  return KANA_UNITS.slice(0, idx + 1).flatMap((u) => u.chars);
}

export const kanaAudioSrc = (char: string) =>
  `/audio/japanese/kana/v_${encodeURIComponent(char)}.mp3`;
