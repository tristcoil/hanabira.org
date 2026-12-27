// Build the kanji sound-family registry (形声 phonetic series) for
// /kanji/sound-families.
//
//   npx tsx scripts/kanji/build-sound-families.mts            write src/data/soundFamilies.json
//   npx tsx scripts/kanji/build-sound-families.mts --check    validate only
//   npx tsx scripts/kanji/build-sound-families.mts --review   print every family for hand review
//
// Nothing a learner reads is typed by hand. The sound component comes from
// KanjiVG's kvg:phon tags (CC BY-SA 3.0, self-hosted in d-api), readings and
// meanings from KANJIDIC2 (jōyō kanji only), example words from the
// Tanos JLPT corpus (common JMdict words when a kanji has too few there). The hand-made part is CURATION below: which families
// stay out, which KanjiVG tags are wrong, and how a composite component is
// drawn.

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { JlptLevel, SoundFamily, SoundFit, SoundMember, SoundPart, SoundWord } from "../../src/features/sound-families/types";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND = path.resolve(HERE, "..", "..");
const KVG_DIR = path.resolve(FRONTEND, "..", "backend", "dictionary", "kvg-kanji");
const CORPUS_DIR = path.resolve(FRONTEND, "..", "backend", "express", "json_data");
const KANJIDIC2 = path.resolve(FRONTEND, "..", "backend", "dictionary", "kanjidic", "kanjidic2.json");
const KANJI_LEVELS = path.join(FRONTEND, "src", "data", "kanjiDataComplete.json");
const JMDICT_DIR = path.resolve(FRONTEND, "..", "backend", "dictionary", "jmdict_json_data_simplified");
const JMDICT_TAGS_DIR = path.resolve(FRONTEND, "..", "backend", "dictionary", "jmdict_json_data");
const OUT = path.join(FRONTEND, "src", "data", "soundFamilies.json");

const args = process.argv.slice(2);
const CHECK = args.includes("--check");
const REVIEW = args.includes("--review");

const LEVELS: JlptLevel[] = ["N5", "N4", "N3", "N2", "N1"];
const KANJI_RE = /[一-龯㐀-䶿々]/;

// ---- Curation ----------------------------------------------------------------

/** KanjiVG phon keys (after normalisation) that are shape descriptions, not a
 *  component with a name - mapped to the character that is the component. */
const COMPOSITE_GLYPH: Record<string, string> = {
  "品+木": "喿",
  "立口/否": "咅",
};

/** Keys that are the same sound family written another way. 𢦏 (裁 載 栽)
 *  is itself 才 + 戈 and has no BMP code point. */
const MERGE: Record<string, string> = { 土戈: "才" };

/** Families left out entirely, with the reason. */
const EXCLUDE_FAMILY: Record<string, string> = {
  之: "寺 and 志 no longer show 之 in their modern shapes",
  止: "市 no longer shows 止; two members left",
  章: "商 no longer shows 章; two members left",
  垂: "華 no longer shows 垂; two members left",
  重: "童 no longer shows 重; one member keeps the sound",
  畾: "雷 and 累 show one 田, 塁 shows three - no single shape to learn",
  今: "金 is the component itself and 琴 has no separable meaning part",
  "𤇾": "the component has no BMP code point",
};

/** Members left out of a family: KanjiVG tags the historical component, but
 *  the modern shape no longer shows it (or the tag is simply wrong). */
const EXCLUDE_MEMBER: Record<string, string> = {
  "者:書": "modern 書 ends in 曰, not 者",
  "者:着": "着 is a variant of 著; 者 is not visible",
  "尚:当": "modern 当 keeps only ⺌ of 尚",
  "丁:成": "丁 is not visible in modern 成",
  "韋:囲": "modern 囲 has 井, not 韋",
  "直:徳": "modern 徳 does not show 直",
  "里:菓": "菓 is 艹 + 果; KanjiVG tag is wrong",
  "監:塩": "modern 塩 does not show 監",
  "奇:賀": "賀 is 加 + 貝; KanjiVG tags 加 as 奇",
  "余:舎": "余 is not visible in modern 舎",
  "余:茶": "余 is not visible in modern 茶",
  "干:幹": "the meaning side 𠦝 has no BMP code point",
  "司:嗣": "rare, and its meaning side 冊 + 口 is not one part",
};

/** Meaning parts set by hand where KanjiVG's grouping gives the wrong answer. */
const MEMBER_PARTS: Record<string, { c: string; m: string }[]> = {
  "羊:様": [{ c: "木", m: "tree" }],
  "尚:党": [{ c: "儿", m: "legs" }],
  "斉:斎": [{ c: "示", m: "altar" }],
  "丬:将": [{ c: "寸", m: "hand" }],
  "甫:舗": [{ c: "舎", m: "cottage" }],
  "其:旗": [{ c: "方", m: "fluttering flag" }],
  "也:施": [{ c: "方", m: "fluttering flag" }],
  "亡:忙": [{ c: "忄", m: "heart" }],
  "丰:峰": [{ c: "山", m: "mountain" }],
  "丰:蜂": [{ c: "虫", m: "insect" }],
  "亡:望": [{ c: "月", m: "moon" }],
  "丁:亭": [{ c: "高", m: "tall (the top of 高)" }],
};

/** Radical forms that are not kanji in their own right, and kanji whose
 *  kanjidic gloss is the wrong one for their role as a meaning part. */
const PART_MEANING: Record<string, string> = {
  氵: "water", 水: "water", 扌: "hand", 手: "hand", 忄: "heart", 心: "heart", 亻: "person", 人: "person",
  日: "sun", 月: "moon, flesh", 肉: "flesh", 言: "words", 糸: "thread", 木: "tree", 金: "metal", 土: "earth",
  火: "fire", 灬: "fire", 石: "stone", 貝: "shell, money", 車: "vehicle", 目: "eye", 口: "mouth", 女: "woman",
  田: "rice field", 竹: "bamboo", 米: "rice", 艹: "grass, plants", 宀: "roof", 广: "building", 疒: "sickness",
  辶: "road, moving", 彳: "going", 攵: "strike, action", 頁: "head", 禾: "grain", 食: "food", 飠: "food",
  衤: "clothing", 衣: "clothing", 礻: "altar, spirit", 示: "altar", 刂: "knife", 刀: "knife", 力: "power",
  "⻖": "hill", "⻏": "town", 巾: "cloth", 尸: "body", 歹: "bones, death", 彡: "ornament", 戈: "halberd",
  廴: "long stride", 冖: "cover", 亠: "lid", 厂: "cliff", 囗: "enclosure", 罒: "net", 聿: "brush",
  敕: "bind and strike", 冫: "ice", 雨: "rain", 門: "gate", 馬: "horse", 犭: "animal", 犬: "dog", 走: "run",
  足: "foot", 龰: "foot", 酉: "wine jar", 欠: "yawn, lack", 虍: "tiger", 业: "hill", 釆: "sort out", 寸: "hand",
  王: "jewel", 玉: "jewel", 耂: "old", 見: "see", 牛: "cow", 舟: "boat", 山: "mountain", 皿: "dish",
  片: "slab", 戸: "door", 立: "stand", 穴: "hole", 革: "leather", 羽: "feather", 歯: "teeth", 鬼: "demon",
  光: "light", 思: "think", 男: "man", 兄: "elder brother", 耳: "ear", 虫: "insect", 弓: "bow", 士: "warrior",
  斗: "dipper", 又: "hand", 大: "big", 工: "craft", 争: "contend", 行: "going", 骨: "bone", 里: "village",
};

/** Radical-supplement code points fonts often lack, drawn as their common form. */
const DISPLAY_PART: Record<string, string> = {
  "⻌": "辶", "⻖": "阝", "⻏": "阝", "⺨": "犭", "⺗": "心", "⺮": "竹", "⺡": "氵", "⺘": "扌", "⺖": "忄", "⺅": "亻",
};

// ---- Sources -----------------------------------------------------------------

// Full KANJIDIC2 (d-api copy): the site's kanjiDataComplete.json lacks some
// everyday kanji (分, 可, 里), so it only contributes Tanos JLPT levels here.
type OneOrMany<T> = T | T[] | undefined;
const many = <T,>(x: OneOrMany<T>): T[] => (x === undefined ? [] : Array.isArray(x) ? x : [x]);
interface Kd2Char {
  literal: string;
  codepoint: { cp_value: OneOrMany<{ "@cp_type": string }> };
  misc: { grade?: string };
  reading_meaning?: {
    rmgroup: OneOrMany<{
      reading?: OneOrMany<{ "@r_type": string; "#text": string }>;
      meaning?: OneOrMany<string | { "@m_lang": string }>;
    }>;
  };
}
interface KanjiInfo {
  on: string[];
  kun: string[];
  meanings: string[];
  /** 常用漢字: kanjidic grade 1-6 (教育) or 8 (other jōyō) */
  joyo: boolean;
  /** in JIS X 0208, i.e. every Japanese system font draws it */
  jis208: boolean;
}
const kanjidic = new Map<string, KanjiInfo>();
for (const c of (JSON.parse(fs.readFileSync(KANJIDIC2, "utf8")) as { kanjidic2: { character: Kd2Char[] } }).kanjidic2.character) {
  const groups = many(c.reading_meaning?.rmgroup);
  const readings = groups.flatMap((g) => many(g.reading));
  const grade = Number(c.misc.grade ?? 0);
  kanjidic.set(c.literal, {
    // ヂ/ヅ spellings (住 ヂュウ) are historical kana usage, not readings to learn
    on: [...new Set(readings.filter((r) => r["@r_type"] === "ja_on" && !/[ヂヅ]/.test(r["#text"])).map((r) => r["#text"]))],
    kun: [...new Set(readings.filter((r) => r["@r_type"] === "ja_kun").map((r) => r["#text"]))],
    meanings: groups.flatMap((g) => many(g.meaning)).filter((m): m is string => typeof m === "string"),
    joyo: (grade >= 1 && grade <= 6) || grade === 8,
    jis208: many(c.codepoint.cp_value).some((v) => v["@cp_type"] === "jis208"),
  });
}
const tanosLevel = new Map<string, JlptLevel>();
for (const k of JSON.parse(fs.readFileSync(KANJI_LEVELS, "utf8")) as { literal: string; jlptLevelTanos: string }[]) {
  if (LEVELS.includes(k.jlptLevelTanos as JlptLevel)) tanosLevel.set(k.literal, k.jlptLevelTanos as JlptLevel);
}

const onOf = (ch: string) => kanjidic.get(ch)?.on ?? [];
const kunOf = (ch: string) => kanjidic.get(ch)?.kun ?? [];
const gloss = (ch: string | undefined) => (ch ? kanjidic.get(ch)?.meanings[0] : undefined);
const isJoyo = (ch: string) => kanjidic.get(ch)?.joyo ?? false;
/** Tanos level, or the level of the first corpus word that uses the kanji. */
const levelOf = (ch: string): JlptLevel | null => {
  const cands = [tanosLevel.get(ch), firstLevelOfKanji.get(ch)].filter((l): l is JlptLevel => !!l);
  return cands.length ? cands.reduce((a, b) => (LEVELS.indexOf(a) <= LEVELS.indexOf(b) ? a : b)) : null;
};

interface KvgNode {
  attrs: Record<string, string>;
  children: KvgNode[];
  paths: string[];
  parent: KvgNode | null;
}

/** The kanji's own group from its KanjiVG file (stroke numbers skipped). */
function parseKvg(ch: string): KvgNode | null {
  const hex = ch.codePointAt(0)!.toString(16).padStart(5, "0");
  const file = path.join(KVG_DIR, `${hex}.svg`);
  if (!fs.existsSync(file)) return null;
  const svg = fs.readFileSync(file, "utf8");
  const top: KvgNode = { attrs: {}, children: [], paths: [], parent: null };
  let cur = top;
  const attrsOf = (s: string) => Object.fromEntries([...s.matchAll(/([\w:]+)="([^"]*)"/g)].map((a) => [a[1], a[2]]));
  for (const m of svg.matchAll(/<g\b([^>]*?)(\/?)>|<\/g>|<path\b([^>]*?)\/?>/g)) {
    if (m[0] === "</g>") cur = cur.parent ?? top;
    else if (m[3] !== undefined) cur.paths.push(attrsOf(m[3]).d ?? "");
    else {
      const node: KvgNode = { attrs: attrsOf(m[1]), children: [], paths: [], parent: cur };
      cur.children.push(node);
      if (!m[2]) cur = node;
    }
  }
  return [...walk(top)].find((n) => n.attrs.id === `kvg:${hex}`) ?? null;
}

function* walk(n: KvgNode): Generator<KvgNode> {
  yield n;
  for (const c of n.children) yield* walk(c);
}

/** "庶1T" → "庶", "僉V" → "僉", "戋/戔V" → "戋/戔". Part numbers and the
 *  V (variant form) / T (traditional form) markers are KanjiVG notation. */
const normPhon = (p: string) => p.replace(/\d+/g, "").replace(/(?<=[^\x00-\x7f])[VT]/g, "").trim();
const glyphOf = (key: string) => COMPOSITE_GLYPH[key] ?? [...key.split("/")[0]][0];

// ---- Corpus ------------------------------------------------------------------

interface RawWord {
  vocabulary_original: string;
  vocabulary_simplified: string;
  vocabulary_english: string;
  vocabulary_audio?: string;
}
const cleanKana = (k: string) => /^[ぁ-ゖー]+$/.test(k);
/** First senses only, cut at a comma so a card never shows half a gloss. */
const shortGloss = (en: string) => {
  const parts = en.replace(/\s+/g, " ").trim().split(/\s*[,;]\s*(?![^(]*\))/);
  let out = parts[0];
  for (const p of parts.slice(1)) {
    if (out.length + p.length > 26) break;
    out += `, ${p}`;
  }
  return out;
};
const wordsByKanji = new Map<string, SoundWord[]>();
const firstLevelOfKanji = new Map<string, JlptLevel>();
const seenWord = new Set<string>();
for (const level of LEVELS) {
  const file = path.join(CORPUS_DIR, `wordsTanos_openai_JLPT_${level}_tanos_vocab_list.json`);
  for (const r of JSON.parse(fs.readFileSync(file, "utf8")) as RawWord[]) {
    const w = r.vocabulary_original;
    const kana = r.vocabulary_simplified;
    if (seenWord.has(w) || !cleanKana(kana) || !KANJI_RE.test(w)) continue;
    seenWord.add(w);
    const audio = r.vocabulary_audio && fs.existsSync(path.join(FRONTEND, "public", r.vocabulary_audio)) ? r.vocabulary_audio : undefined;
    const entry: SoundWord = { w, kana, en: shortGloss(r.vocabulary_english), level, ...(audio ? { audio } : {}) };
    for (const ch of new Set(w)) {
      if (!KANJI_RE.test(ch)) continue;
      if (!firstLevelOfKanji.has(ch)) firstLevelOfKanji.set(ch, level);
      const list = wordsByKanji.get(ch) ?? [];
      list.push(entry);
      wordsByKanji.set(ch, list);
    }
  }
}

// Common JMdict words for kanji the JLPT corpus barely uses: only words with
// a newspaper-frequency tag (news1k … news24k), most frequent first. They
// carry no JLPT level.
const newsRank = new Map<string, number>();
for (const file of fs.readdirSync(JMDICT_TAGS_DIR).filter((n) => n.startsWith("term_bank_"))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(JMDICT_TAGS_DIR, file), "utf8")) as unknown[][]) {
    const rank = /news(\d+)k/.exec(String(e[7] ?? ""));
    if (rank) newsRank.set(`${e[0]}|${e[1]}`, Number(rank[1]));
  }
}
const commonByKanji = new Map<string, (SoundWord & { rank: number })[]>();
for (const file of fs.readdirSync(JMDICT_DIR).filter((n) => n.endsWith(".json"))) {
  for (const e of JSON.parse(fs.readFileSync(path.join(JMDICT_DIR, file), "utf8")) as { expression: string; reading: string; meanings: string[] }[]) {
    const w = e.expression;
    const rank = newsRank.get(`${w}|${e.reading}`);
    if (rank === undefined || !e.meanings.length || seenWord.has(w) || [...w].length < 2 || [...w].length > 4 || !cleanKana(e.reading)) continue;
    seenWord.add(w);
    for (const ch of new Set(w)) {
      if (!KANJI_RE.test(ch)) continue;
      const list = commonByKanji.get(ch) ?? [];
      list.push({ w, kana: e.reading, en: shortGloss(e.meanings.join(", ")), rank });
      commonByKanji.set(ch, list);
    }
  }
}

// ---- Readings ----------------------------------------------------------------

const hira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
const VOICED = [..."がぎぐげござじずぜぞだぢづでどばびぶべぼぱぴぷぺぽ"];
const PLAIN = [..."かきくけこさしすせそたちつてとはひふへほはひふへほ"];
const UNVOICE: Record<string, string> = Object.fromEntries(VOICED.map((c, i) => [c, PLAIN[i]]));
/** Voicing-blind key: ボウ and ホウ, ジ and シ are one sound for this purpose. */
const soundKey = (on: string) => [...hira(on)].map((c) => UNVOICE[c] ?? c).join("");

/** Where the kanji's on'yomi sits in a word's kana, if it can be placed
 *  safely: a word starting with the kanji must start with the reading (or its
 *  っ form), a word ending with it must end with the reading (or its voiced
 *  form). Anything in the middle is not highlighted. */
function placeReading(word: string, kana: string, ch: string, on: string): [number, number] | null {
  if (word.length < 2) return null;
  const h = hira(on);
  if (word.startsWith(ch)) {
    const forms = /[つくちき]$/.test(h) ? [h, h.slice(0, -1) + "っ"] : [h];
    for (const f of forms) if (kana.startsWith(f) && kana.length > f.length) return [0, f.length];
  }
  if (word.endsWith(ch)) {
    // rendaku voicing, and the p-sound the は-row takes after ん (先輩 せんぱい)
    const i = PLAIN.slice(0, 20).indexOf(h[0]);
    const forms = [h, ...(i >= 0 ? [VOICED[i] + h.slice(1)] : []), ...(i >= 15 ? [VOICED[i + 5] + h.slice(1)] : [])];
    for (const f of forms) if (kana.endsWith(f) && kana.length > f.length) return [kana.length - f.length, kana.length];
  }
  return null;
}

// ---- Build -------------------------------------------------------------------

const errors: string[] = [];
const fail = (m: string) => errors.push(m);
const used = new Set<string>();

/** family key → member kanji → { the raw key KanjiVG used in that kanji, its tree } */
const buckets = new Map<string, Map<string, { rawKey: string; root: KvgNode }>>();

for (const [ch, info] of kanjidic) {
  if (!info.joyo) continue;
  const root = parseKvg(ch);
  if (!root) continue;
  const seen = new Set<string>();
  for (const node of walk(root)) {
    const raw = node.attrs["kvg:phon"];
    if (!raw) continue;
    const rawKey = normPhon(raw);
    const key = MERGE[rawKey] ?? rawKey;
    if (!rawKey || glyphOf(key) === ch || seen.has(key)) continue;
    seen.add(key);
    if (EXCLUDE_MEMBER[`${glyphOf(key)}:${ch}`]) {
      used.add(`${glyphOf(key)}:${ch}`);
      continue;
    }
    const fam = buckets.get(key) ?? new Map();
    fam.set(ch, { rawKey, root });
    buckets.set(key, fam);
  }
}

const isPhon = (n: KvgNode, rawKey: string) =>
  (n.attrs["kvg:phon"] !== undefined && normPhon(n.attrs["kvg:phon"]) === rawKey) || n.attrs["kvg:element"] === glyphOf(rawKey);
const hasPhon = (n: KvgNode, rawKey: string) => [...walk(n)].some((x) => isPhon(x, rawKey));

/** Everything in the kanji that is not the sound component, as named parts.
 *  Descends into groups that mix both (勇 = 甬 + [田 of 甬 + 力]); a split
 *  element whose other half sits inside the sound component is looked into,
 *  not taken whole (常 = 尚 + 吊₂ → 巾). */
function meaningParts(root: KvgNode, rawKey: string): SoundPart[] {
  const inPhon = new Set<string>();
  for (const n of walk(root)) if (isPhon(n, rawKey)) for (const d of walk(n)) if (d.attrs["kvg:element"]) inPhon.add(d.attrs["kvg:element"]);
  const out: KvgNode[] = [];
  const rec = (n: KvgNode) => {
    for (const c of n.children) {
      if (isPhon(c, rawKey)) continue;
      const el = c.attrs["kvg:element"];
      if (hasPhon(c, rawKey) || !el || (c.attrs["kvg:part"] && inPhon.has(el))) rec(c);
      else out.push(c);
    }
  };
  rec(root);
  const parts: SoundPart[] = [];
  for (const n of out) {
    const el = n.attrs["kvg:element"];
    const orig = n.attrs["kvg:original"];
    const c = DISPLAY_PART[el] ?? el;
    if (parts.some((p) => p.c === c)) continue;
    const m = PART_MEANING[el] ?? PART_MEANING[c] ?? (orig ? PART_MEANING[orig] ?? gloss(orig) : undefined) ?? gloss(el.normalize("NFKC")) ?? "";
    parts.push({ c, m });
  }
  return parts;
}

/** The family's sound(s): readings grouped voicing-blind, one vote per member's
 *  main on'yomi plus one for the component's own. The top group always stands;
 *  others (up to three in all) stand when two voices share them - セイ/ショウ,
 *  the same sound borrowed in two eras. Labels prefer the component's own reading. */
function familySounds(glyph: string, chars: string[]): string[] {
  const own = onOf(glyph);
  const votes = [...chars.map((ch) => onOf(ch)[0]), own[0]].filter((v): v is string => !!v);
  const groups = new Map<string, string[]>();
  for (const v of votes) groups.set(soundKey(v), [...(groups.get(soundKey(v)) ?? []), v]);
  const ranked = [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
  return ranked
    .filter(([, vs], i) => i === 0 || vs.length >= 2)
    .slice(0, 3)
    .map(([key, vs]) => {
      const count = (f: string) => vs.filter((v) => v === f).length;
      const forms = [...new Set(vs)].sort((a, b) => count(b) - count(a) || +(hira(b) === key) - +(hira(a) === key));
      return forms.find((f) => own.includes(f)) ?? own.find((o) => soundKey(o) === key) ?? forms[0];
    });
}

function pickWords(ch: string, keys: Set<string>): SoundWord[] {
  const ons = onOf(ch);
  const corpus = wordsByKanji.get(ch) ?? [];
  const common = (commonByKanji.get(ch) ?? []).map(({ rank, ...w }) => ({ ...w, rank }));
  const pool: (SoundWord & { rank?: number })[] = corpus.length >= 2 ? corpus : [...corpus, ...common];
  const scored = pool.map((w) => {
    let hl: [number, number] | null = null;
    let family = false;
    for (const on of ons) {
      hl = placeReading(w.w, w.kana, ch, on);
      if (hl) {
        family = keys.has(soundKey(on));
        break;
      }
    }
    const score = (family ? 0 : hl ? 100 : 200) + (w.level ? LEVELS.indexOf(w.level) * 10 : 50 + (w.rank ?? 24) / 2) + Math.min(w.w.length, 6);
    return { w, hl, score };
  });
  scored.sort((a, b) => a.score - b.score);
  return scored.slice(0, 3).map(({ w: { rank: _rank, ...w }, hl }) => ({ ...w, ...(hl ? { hl } : {}) }));
}

function member(ch: string, parts: SoundPart[], keys: Set<string>): SoundMember {
  const on = onOf(ch);
  const fit: SoundFit = on.length && keys.has(soundKey(on[0])) ? "keeps" : on.some((o) => keys.has(soundKey(o))) ? "shifted" : "drifted";
  return {
    k: ch,
    meaning: (kanjidic.get(ch)?.meanings ?? []).slice(0, 3).join(", "),
    on,
    kun: kunOf(ch).slice(0, 3),
    level: levelOf(ch),
    parts,
    fit,
    words: pickWords(ch, keys),
  };
}

/** Rough bounding box of KanjiVG path data (control points included - fine
 *  for framing). Handles the commands KanjiVG uses: M m C c S s L l Z z. */
function pathBox(ds: string[]): [number, number, number, number] {
  let [x0, y0, x1, y1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (const d of ds) {
    let cx = 0;
    let cy = 0;
    for (const [, cmd, argStr] of d.matchAll(/([MmCcSsLlZz])([^MmCcSsLlZz]*)/g)) {
      const nums = (argStr.match(/-?\d*\.?\d+(?:e-?\d+)?/g) ?? []).map(Number);
      const rel = cmd === cmd.toLowerCase();
      const step = { m: 2, l: 2, c: 6, s: 4, z: 0 }[cmd.toLowerCase() as "m" | "l" | "c" | "s" | "z"];
      if (!step) continue;
      for (let i = 0; i + step <= nums.length; i += step) {
        const seg = nums.slice(i, i + step);
        for (let j = 0; j < seg.length; j += 2) {
          const px = (rel ? cx : 0) + seg[j];
          const py = (rel ? cy : 0) + seg[j + 1];
          [x0, y0, x1, y1] = [Math.min(x0, px), Math.min(y0, py), Math.max(x1, px), Math.max(y1, py)];
        }
        cx = (rel ? cx : 0) + seg[seg.length - 2];
        cy = (rel ? cy : 0) + seg[seg.length - 1];
      }
    }
  }
  return [x0, y0, x1, y1].map((v) => Math.round(v * 10) / 10) as [number, number, number, number];
}

const FIT_ORDER: Record<SoundFit, number> = { keeps: 0, shifted: 1, drifted: 2 };
const families: SoundFamily[] = [];
for (const [key, fam] of buckets) {
  const glyph = glyphOf(key);
  if (EXCLUDE_FAMILY[glyph]) {
    used.add(glyph);
    continue;
  }
  const chars = [...fam.keys()];
  if (chars.length < 3) continue;
  const sounds = familySounds(glyph, chars);
  const keys = new Set(sounds.map(soundKey));
  const members = chars.map((ch) => {
    const override = MEMBER_PARTS[`${glyph}:${ch}`];
    if (override) used.add(`${glyph}:${ch}`);
    const { rawKey, root } = fam.get(ch)!;
    return member(ch, override ?? meaningParts(root, rawKey), keys);
  });
  if (members.filter((m) => m.fit === "keeps").length < 2) continue;
  members.sort((a, b) => FIT_ORDER[a.fit] - FIT_ORDER[b.fit] || LEVELS.indexOf(a.level ?? "N1") - LEVELS.indexOf(b.level ?? "N1"));

  let strokes: SoundFamily["strokes"];
  if (!kanjidic.get(glyph)?.jis208) {
    const src = members.find((m) => m.fit === "keeps")!;
    const { rawKey, root } = fam.get(src.k)!;
    const phonNodes = [...walk(root)].filter((n) => isPhon(n, rawKey));
    const d = phonNodes.flatMap((n) => [...walk(n)].flatMap((x) => x.paths));
    if (!d.length) fail(`${glyph}: no KanjiVG strokes for the component in ${src.k}`);
    strokes = { d, box: pathBox(d) };
  }

  families.push({
    id: glyph,
    glyph,
    sounds,
    meaning: (kanjidic.get(glyph)?.meanings ?? []).slice(0, 2).join(", "),
    ...(strokes ? { strokes } : {}),
    head: isJoyo(glyph) ? member(glyph, [], keys) : null,
    members,
  });
}

// Easiest, most dependable families first: prev/next and the index follow this.
const weight = (f: SoundFamily) =>
  f.members.reduce((s, m) => s + (m.fit === "keeps" ? 2 : m.fit === "shifted" ? 1 : 0) * (5 - LEVELS.indexOf(m.level ?? "N1")), 0);
families.sort((a, b) => weight(b) - weight(a));

// ---- Validation --------------------------------------------------------------

const ids = new Set<string>();
for (const f of families) {
  if (ids.has(f.id)) fail(`duplicate family id ${f.id}`);
  ids.add(f.id);
  if (!/^[一-鿿㐀-䶿]$/u.test(f.glyph)) fail(`${f.id}: glyph is not a single BMP kanji`);
  for (const m of f.members) {
    if (!m.parts.length) fail(`${f.id}:${m.k} has no meaning part`);
    for (const p of m.parts) if (!p.m) fail(`${f.id}:${m.k} part ${p.c} has no meaning`);
    if (!m.on.length) fail(`${f.id}:${m.k} has no on'yomi`);
  }
}
for (const k of [...Object.keys(EXCLUDE_FAMILY), ...Object.keys(EXCLUDE_MEMBER), ...Object.keys(MEMBER_PARTS)]) {
  if (!used.has(k)) fail(`curation entry ${k} matched nothing - stale?`);
}

if (REVIEW) {
  const mark = { keeps: "", shifted: "~", drifted: "×" };
  for (const f of families) {
    const row = f.members.map((m) => `${m.k}${mark[m.fit]}(${m.on[0]}|${m.parts.map((p) => `${p.c}:${p.m}`).join("+")})`).join(" ");
    console.log(`${f.glyph}${f.strokes ? "*" : ""} ${f.sounds.join("/")}  ${row}`);
  }
  console.log(`\n${families.length} families, ${families.reduce((s, f) => s + f.members.length, 0)} members`);
}

if (errors.length) {
  console.error(errors.map((e) => `  ✗ ${e}`).join("\n"));
  process.exit(1);
}

if (!CHECK && !REVIEW) {
  fs.writeFileSync(OUT, JSON.stringify(families) + "\n");
  console.log(`wrote ${families.length} families, ${families.reduce((s, f) => s + f.members.length, 0)} members → ${path.relative(FRONTEND, OUT)}`);
}
