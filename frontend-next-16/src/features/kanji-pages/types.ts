// Shape of src/data/kanjiPages.json - the per-kanji study content behind
// /kanji/[character], built by scripts/kanji/build-kanji-pages.mts. Keys are
// short because the file holds ~2,400 entries.

/** One reading as KANJIDIC2 writes it ("ゴ", "かた.る"), with how many of
 *  the listed words use it. */
export interface KpReading {
  v: string;
  t: "on" | "kun";
  n: number;
}

export interface KpWord {
  /** the word as written */
  w: string;
  /** its reading in hiragana */
  r: string;
  /** short English gloss */
  e: string;
  /** JLPT level when the word is in the Tanos lists */
  l?: string;
  /** audio clip path */
  a?: string;
  /** 1 when the word has its own /japanese/vocabulary page */
  p?: 1;
  /** index into the entry's readings; -1 = a special reading (今日 きょう) */
  ri: number;
  /** where the kanji's reading sits inside `r` */
  s: [number, number];
}

export interface KpPart {
  /** the component as drawn inside the kanji (氵 in 海) */
  c: string;
  /** the full form it stands for, when it differs (水 for 氵) */
  o?: string;
  /** short name: "water", "speech" */
  n?: string;
  /** the kanji's meaning part (radical) or sound part (phonetic) */
  role?: "meaning" | "sound";
  /** 1 when the component (or its full form) has a kanji page */
  k?: 1;
  /** KanjiVG strokes, only for components fonts may not draw */
  d?: string[];
  box?: [number, number, number, number];
  /** its own parts, one level down */
  sub?: KpPart[];
}

export interface KpSentence {
  /** bracket ruby, one bracket per kanji where the reading splits cleanly */
  f: string;
  en: string;
  a?: string;
}

export interface KpEntry {
  rd: KpReading[];
  w: KpWord[];
  /** Mnemonic: meaning story, reading story, curriculum level, and
   *  the named parts the meaning story is built from (語 = 言 speech + 口 mouth + 五 five) */
  mn?: { m: string; r: string; lv: number; p?: { c: string; n: string }[] };
  parts?: KpPart[];
  /** kanji that contain this one; `as` = the form it takes there */
  used?: { c: string; as?: string }[];
  /** how many kanji contain it in all (`used` is capped) */
  un?: number;
  ss?: KpSentence[];
  /** audio clip of the kanji's main reading */
  ka?: string;
}
