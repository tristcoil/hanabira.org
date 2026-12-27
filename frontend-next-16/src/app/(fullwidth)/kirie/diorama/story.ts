// 狐の嫁入り as a kamishibai: ten picture cards read over the diorama, with
// listen-and-tap questions between them. Beginner level (JLPT N5 grammar,
// spaced like a children's picture book), every line and option hearable.
//
// Text markup: {漢字|かな} renders as ruby. `say` is the kana fed to the TTS,
// with particles written as spoken (は -> わ, へ -> え).
// Audio: public/audio/japanese/kirie/<id>.mp3 via scripts/kirie/generate-audio.py.

import type { Spot } from "./engine";

export interface Scene {
  night: boolean;
  rain: boolean;
  fox: Spot;
}

export type Question =
  | { kind: "tap"; ja: string; say: string; en: string; answer: string[]; cue: string }
  | { kind: "choice"; ja: string; say: string; en: string; options: { ja: string; say: string; en: string }[] };

export interface Card {
  ja: string;
  say: string;
  en: string;
  note: string;
  scene: Scene;
  q?: Question; // for "choice", options[0] is the right answer (shuffled on screen)
}

export const STORY_TITLE = "{狐|きつね}の{嫁入|よめい}り";

export const CARDS: Card[] = [
  {
    ja: "{雨|あめ}が {降|ふ}って います。でも、{晴|は}れて います。",
    say: "あめが ふって います。でも、はれて います。",
    en: "It is raining. But the sun is out.",
    note: "A sun shower has a name in Japan: 狐の嫁入り, \"the fox's wedding\".",
    scene: { night: false, rain: true, fox: "away" },
  },
  {
    ja: "{白|しろ}い {狐|きつね}が います。",
    say: "しろい きつねが います。",
    en: "There is a white fox.",
    note: "います means \"there is\" for living things.",
    scene: { night: false, rain: false, fox: "center" },
    q: { kind: "tap", ja: "{狐|きつね}は どこですか？", say: "きつねわ どこですか？", en: "Where is the fox? Tap it.", answer: ["fox"], cue: "fox" },
  },
  {
    ja: "{赤|あか}い {鳥居|とりい}も あります。",
    say: "あかい とりいも あります。",
    en: "There is a red torii, too.",
    note: "あります means \"there is\" for things. も means \"too\".",
    scene: { night: false, rain: false, fox: "center" },
    q: { kind: "tap", ja: "{鳥居|とりい}は どれですか？", say: "とりいわ どれですか？", en: "Which one is the torii? Tap it.", answer: ["torii"], cue: "torii" },
  },
  {
    ja: "{狐|きつね}は {鳥居|とりい}の {前|まえ}に います。",
    say: "きつねわ とりいの まえに います。",
    en: "The fox is in front of the torii.",
    note: "A の 前 (mae) means \"in front of A\".",
    scene: { night: false, rain: false, fox: "torii" },
  },
  {
    ja: "{狐|きつね}は {灯籠|とうろう}の {横|よこ}に {行|い}きます。",
    say: "きつねわ とうろうの よこに いきます。",
    en: "The fox goes over beside the stone lantern.",
    note: "横 (yoko) means \"beside\".",
    scene: { night: false, rain: false, fox: "lantern" },
    q: {
      kind: "choice",
      ja: "{狐|きつね}は どこに いますか？",
      say: "きつねわ どこに いますか？",
      en: "Where is the fox now?",
      options: [
        { ja: "{灯籠|とうろう}の {横|よこ}", say: "とうろうの よこ", en: "beside the lantern" },
        { ja: "{鳥居|とりい}の {上|うえ}", say: "とりいの うえ", en: "on top of the torii" },
        { ja: "{橋|はし}の {上|うえ}", say: "はしの うえ", en: "on the bridge" },
      ],
    },
  },
  {
    ja: "{狐|きつね}は つつじの {後|うし}ろに {隠|かく}れます。",
    say: "きつねわ つつじの うしろに かくれます。",
    en: "The fox hides behind the azaleas.",
    note: "後ろ (ushiro) means \"behind\". Can you still see its ears?",
    scene: { night: false, rain: false, fox: "bush" },
    q: { kind: "tap", ja: "{狐|きつね}は どこですか？", say: "きつねわ どこですか？", en: "Where is the fox hiding? Tap it.", answer: ["bush", "fox"], cue: "bush" },
  },
  {
    ja: "{夜|よる}に なりました。{月|つき}が {出|で}て います。",
    say: "よるに なりました。つきが でて います。",
    en: "Night has come. The moon is out.",
    note: "〜に なりました means \"it has become ~\".",
    scene: { night: true, rain: false, fox: "bush" },
    q: { kind: "tap", ja: "{月|つき}は どれですか？", say: "つきわ どれですか？", en: "Which one is the moon? Tap it.", answer: ["moon"], cue: "moon" },
  },
  {
    ja: "{山|やま}の {上|うえ}に {明|あ}かりが {並|なら}んで います。",
    say: "やまの うえに あかりが ならんで います。",
    en: "On the mountain, lights stand in a row.",
    note: "A line of lights in the dark hills: people said foxes were carrying lanterns to a wedding.",
    scene: { night: true, rain: false, fox: "bush" },
    q: {
      kind: "choice",
      ja: "{明|あ}かりは どこに ありますか？",
      say: "あかりわ どこに ありますか？",
      en: "Where are the lights?",
      options: [
        { ja: "{山|やま}の {上|うえ}", say: "やまの うえ", en: "on the mountain" },
        { ja: "{川|かわ}の {中|なか}", say: "かわの なか", en: "in the river" },
        { ja: "{橋|はし}の {下|した}", say: "はしの した", en: "under the bridge" },
      ],
    },
  },
  {
    ja: "{狐|きつね}が {出|で}て きました。{白|しろ}い {狐|きつね}は お{嫁|よめ}さんです！",
    say: "きつねが でて きました。しろい きつねわ およめさんです！",
    en: "The fox has come out. The white fox is the bride!",
    note: "お嫁さん (oyomesan) means \"bride\".",
    scene: { night: true, rain: false, fox: "center" },
  },
  {
    ja: "{狐|きつね}は {山|やま}へ {帰|かえ}ります。おしまい。",
    say: "きつねわ やまえ かえります。おしまい。",
    en: "The fox goes home to the mountain. The end.",
    note: "へ, said \"e\", points the way. おしまい is how stories end.",
    scene: { night: true, rain: false, fox: "away" },
  },
];

// The words of the story, in the order they appear; saved to SRS at the end.
export const STORY_WORDS: { id: string; ja: string; kana: string; en: string; card: number }[] = [
  { id: "ame", ja: "雨", kana: "あめ", en: "rain", card: 0 },
  { id: "hareru", ja: "晴れる", kana: "はれる", en: "to be sunny, to clear up", card: 0 },
  { id: "shiroi", ja: "白い", kana: "しろい", en: "white", card: 1 },
  { id: "kitsune", ja: "狐", kana: "きつね", en: "fox", card: 1 },
  { id: "akai", ja: "赤い", kana: "あかい", en: "red", card: 2 },
  { id: "torii", ja: "鳥居", kana: "とりい", en: "torii, shrine gate", card: 2 },
  { id: "mae", ja: "前", kana: "まえ", en: "front, in front of", card: 3 },
  { id: "toro", ja: "灯籠", kana: "とうろう", en: "stone lantern", card: 4 },
  { id: "yoko", ja: "横", kana: "よこ", en: "side, beside", card: 4 },
  { id: "ushiro", ja: "後ろ", kana: "うしろ", en: "back, behind", card: 5 },
  { id: "kakureru", ja: "隠れる", kana: "かくれる", en: "to hide", card: 5 },
  { id: "yoru", ja: "夜", kana: "よる", en: "night", card: 6 },
  { id: "tsuki", ja: "月", kana: "つき", en: "moon", card: 6 },
  { id: "akari", ja: "明かり", kana: "あかり", en: "light, lamp", card: 7 },
  { id: "narabu", ja: "並ぶ", kana: "ならぶ", en: "to line up, to stand in a row", card: 7 },
  { id: "oyomesan", ja: "お嫁さん", kana: "およめさん", en: "bride", card: 8 },
  { id: "kaeru", ja: "帰る", kana: "かえる", en: "to go home, to return", card: 9 },
];

/* ---------- ruby markup ---------- */

export type Seg = { t: string; r?: string };

export function segments(s: string): Seg[] {
  const out: Seg[] = [];
  const re = /\{([^|}]+)\|([^}]+)\}/g;
  let last = 0;
  for (let m = re.exec(s); m; m = re.exec(s)) {
    if (m.index > last) out.push({ t: s.slice(last, m.index) });
    out.push({ t: m[1], r: m[2] });
    last = m.index + m[0].length;
  }
  if (last < s.length) out.push({ t: s.slice(last) });
  return out;
}

// Plain Japanese without ruby or the beginner spacing (for SRS examples).
export const plain = (s: string) => segments(s).map((g) => g.t).join("").replace(/ /g, "");

/* ---------- audio ids ---------- */

const pad = (i: number) => String(i + 1).padStart(2, "0");
export const cardAudio = (i: number) => `story-${pad(i)}`;
export const questionAudio = (i: number) => `story-${pad(i)}-q`;
export const optionAudio = (i: number, k: number) => `story-${pad(i)}-${"abc"[k]}`;
export const wordAudio = (id: string) => `sw-${id}`;
