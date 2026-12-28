/**
 * Subtitle files -> dialogue text, for the season checker
 * (docs/WATCH_READINESS.md).
 *
 * Learners bring whatever their files are: SRT and WebVTT from streaming
 * exports, ASS/SSA from anime releases, TTML/DFXP, plain text, or one zip of a
 * whole season. Everything is read in the browser; only the extracted dialogue
 * goes on to the tokenizer.
 *
 * Pure apart from File reading, so the parsers are unit-tested
 * (subtitleFiles.test.ts).
 */
import type { StudyLang } from "@/lib/studyLang";

export const SUBTITLE_EXTENSIONS = ["srt", "vtt", "ass", "ssa", "ttml", "dfxp", "xml", "txt"] as const;
/** A season, or a few - beyond this it is a library import, not a check. */
export const MAX_EPISODES = 60;
/** Per-file ceiling; a two-hour film is ~100 KB of SRT. */
const MAX_FILE_BYTES = 4 * 1024 * 1024;

export interface EpisodeText {
  /** File name, as the learner knows it. */
  name: string;
  /** Short label for chips: "E3", "S2 E3", or a trimmed file name. */
  label: string;
  /** Episode number when the name carries one - drives ordering. */
  episode: number | null;
  /** Dialogue lines, cue metadata and markup removed. */
  lines: string[];
}

const extensionOf = (name: string) => name.toLowerCase().split(".").pop() ?? "";

export function isSubtitleFile(name: string): boolean {
  const base = name.split("/").pop() ?? name;
  if (!base || base.startsWith(".") || name.includes("__MACOSX/")) return false;
  return (SUBTITLE_EXTENSIONS as readonly string[]).includes(extensionOf(base));
}

// ── text cleanup ──────────────────────────────────────────────────────────

const KANJI_READING_RE = /([一-鿿々〆㐀-䶿]+)[（(]([ぁ-ゖァ-ヺー]+)[）)]/g;
// Sound effects and speaker labels in captions: （ドアの開く音） [音楽] 【笑】
const BRACKETED_RE = /（[^）]*）|\([^)]*\)|［[^］]*］|\[[^\]]*\]|【[^】]*】|〔[^〕]*〕/g;

/**
 * One cue's text, made safe to count: no markup, no ruby readings (the
 * reading of 漢字 is not a second word), no caption annotations.
 */
export function cleanCueText(raw: string): string {
  return raw
    .replace(/<rt>[\s\S]*?<\/rt>/gi, "")
    .replace(/<rp>[\s\S]*?<\/rp>/gi, "")
    .replace(/<[^>]+>/g, "")
    .replace(/\{[^}]*\}/g, "")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(KANJI_READING_RE, "$1")
    .replace(BRACKETED_RE, "")
    .replace(/[♪♫]/g, "")
    .trim();
}

const TIMECODE_RE = /^\s*(\d{1,2}:)?\d{1,2}:\d{2}[.,]\d{1,3}\s*-->/;

/** SRT and WebVTT share a shape: blocks of [id] / timecode / text lines. */
export function parseSrtOrVtt(content: string): string[] {
  const out: string[] = [];
  let skippingBlock = false;
  let inCue = false;
  for (const rawLine of content.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line) {
      skippingBlock = false;
      inCue = false;
      continue;
    }
    if (skippingBlock) continue;
    if (/^(WEBVTT|NOTE|STYLE|REGION)\b/.test(line)) {
      skippingBlock = true;
      continue;
    }
    if (TIMECODE_RE.test(line)) {
      inCue = true;
      continue;
    }
    // Cue numbers / identifiers precede the timecode; text follows it.
    if (!inCue) continue;
    const text = cleanCueText(line);
    if (text) out.push(text);
  }
  return out;
}

/** ASS/SSA: the Text field of every Dialogue line in [Events]. */
export function parseAss(content: string): string[] {
  const out: string[] = [];
  let textIndex = 9;
  let inEvents = false;
  for (const rawLine of content.replace(/^﻿/, "").split(/\r?\n/)) {
    const line = rawLine.trim();
    if (/^\[.*\]$/.test(line)) {
      inEvents = line.toLowerCase() === "[events]";
      continue;
    }
    if (!inEvents) continue;
    if (line.toLowerCase().startsWith("format:")) {
      const fields = line.slice(7).split(",").map((f) => f.trim().toLowerCase());
      const idx = fields.indexOf("text");
      if (idx >= 0) textIndex = idx;
      continue;
    }
    if (!line.toLowerCase().startsWith("dialogue:")) continue;
    const fields = line.slice(9).split(",");
    // Text is the last field and may itself contain commas.
    const rawText = fields.slice(textIndex).join(",");
    // Vector drawings (\p1 ... m 0 0 l ...) are typesetting, not speech.
    if (/\\p[1-9]/.test(rawText)) continue;
    const text = cleanCueText(rawText.replace(/\\[Nn]/g, " ").replace(/\\h/g, " "));
    if (text) out.push(text);
  }
  return out;
}

/** TTML / DFXP: every <p>, with ruby annotation spans dropped. */
export function parseTtml(content: string): string[] {
  const doc = new DOMParser().parseFromString(content, "application/xml");
  if (doc.querySelector("parsererror")) return [];
  const out: string[] = [];
  for (const p of Array.from(doc.getElementsByTagName("p"))) {
    const copy = p.cloneNode(true) as Element;
    for (const el of Array.from(copy.getElementsByTagName("*"))) {
      const ruby = el.getAttribute("tts:ruby") ?? el.getAttribute("ruby");
      if (ruby === "text" || el.localName === "rt") el.remove();
    }
    for (const br of Array.from(copy.getElementsByTagName("br"))) br.replaceWith(" ");
    const text = cleanCueText(copy.textContent ?? "");
    if (text) out.push(text);
  }
  return out;
}

export function parseSubtitleContent(name: string, content: string): string[] {
  const ext = extensionOf(name);
  if (ext === "ass" || ext === "ssa") return parseAss(content);
  if (ext === "ttml" || ext === "dfxp" || ext === "xml") return parseTtml(content);
  if (ext === "txt") {
    return content.split(/\r?\n/).map(cleanCueText).filter(Boolean);
  }
  return parseSrtOrVtt(content);
}

// ── names -> episode labels ───────────────────────────────────────────────

/**
 * Episode number and a short label from a release-style file name:
 * "Show.S02E03.ja.srt", "[Group] Show - 07 [1080p].ass", "第3話.srt".
 */
export function episodeLabel(name: string): { label: string; episode: number | null } {
  const base = (name.split("/").pop() ?? name).replace(/\.[^.]+$/, "");
  const se = base.match(/S(\d{1,2})\s*E(\d{1,3})/i);
  if (se) {
    const season = Number(se[1]);
    const ep = Number(se[2]);
    return { label: `S${season} E${ep}`, episode: season * 1000 + ep };
  }
  const patterns = [
    // 第3話 / 第3回
    /第\s*(\d{1,3})\s*[話回]/,
    /(\d{1,3})\s*話/,
    /\b(?:EP?|Episode)\s*\.?\s*(\d{1,3})\b/i,
    /\s-\s(\d{1,3})(?:v\d)?(?:\s|$|\[|\()/,
    /\[(\d{1,3})(?:v\d)?\]/,
    /(?:^|[\s._])(\d{1,3})(?:$|[\s._])/,
  ];
  for (const re of patterns) {
    const m = base.match(re);
    if (m) {
      const ep = Number(m[1]);
      return { label: `E${ep}`, episode: ep };
    }
  }
  return { label: base.length > 18 ? `${base.slice(0, 17)}…` : base, episode: null };
}

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: "base" });

/** Episode order when every file carries a number, natural name order otherwise. */
export function sortEpisodes<T extends { name: string; episode: number | null }>(eps: T[]): T[] {
  const numbered = eps.every((e) => e.episode !== null);
  return [...eps].sort((a, b) =>
    numbered ? (a.episode as number) - (b.episode as number) : collator.compare(a.name, b.name)
  );
}

// ── bytes -> text ─────────────────────────────────────────────────────────

/** Legacy encodings worth trying per language, after UTF-8 fails. */
const FALLBACK_ENCODINGS: Record<StudyLang, string[]> = {
  ja: ["shift_jis", "euc-jp"],
};

const strictDecode = (bytes: Uint8Array, encoding: string): string | null => {
  try {
    return new TextDecoder(encoding, { fatal: true }).decode(bytes);
  } catch {
    return null;
  }
};

/** Share of a text's CJK characters that match `script`. */
function scriptShare(text: string, script: RegExp): number {
  let cjk = 0;
  let hits = 0;
  for (const ch of text.slice(0, 5000)) {
    if (/[ぁ-ゖァ-ヺ가-힣一-鿿]/.test(ch)) {
      cjk += 1;
      if (script.test(ch)) hits += 1;
    }
  }
  return cjk ? hits / cjk : 0;
}

/**
 * Japanese subtitle archives are full of Shift-JIS. A BOM decides UTF-16;
 * then strict UTF-8; then legacy encodings, each strict so a wrong guess fails
 * rather than producing mojibake. Without a language hint, a legacy decode is
 * only accepted when it reads as Japanese - real Shift-JIS is full of kana.
 */
export function decodeSubtitleBytes(bytes: Uint8Array, lang: StudyLang | null): string {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder("utf-16le").decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder("utf-16be").decode(bytes);
  const utf8 = strictDecode(bytes, "utf-8");
  if (utf8 !== null) return utf8;
  if (lang) {
    for (const encoding of FALLBACK_ENCODINGS[lang]) {
      const text = strictDecode(bytes, encoding);
      if (text !== null) return text;
    }
  } else {
    const sjis = strictDecode(bytes, "shift_jis");
    if (sjis !== null && scriptShare(sjis, /[ぁ-ゖァ-ヺ]/) >= 0.1) return sjis;
    const eucjp = strictDecode(bytes, "euc-jp");
    if (eucjp !== null && scriptShare(eucjp, /[ぁ-ゖァ-ヺ]/) >= 0.1) return eucjp;
  }
  return new TextDecoder("utf-8").decode(bytes);
}

// ── files -> episodes ─────────────────────────────────────────────────────

interface NamedBytes {
  name: string;
  bytes: Uint8Array;
}

async function expand(files: File[]): Promise<NamedBytes[]> {
  const out: NamedBytes[] = [];
  for (const file of files) {
    if (extensionOf(file.name) === "zip") {
      const { default: JSZip } = await import("jszip");
      const zip = await JSZip.loadAsync(await file.arrayBuffer());
      const entries = Object.values(zip.files).filter((e) => !e.dir && isSubtitleFile(e.name));
      for (const entry of entries) {
        out.push({ name: entry.name.split("/").pop() ?? entry.name, bytes: await entry.async("uint8array") });
      }
    } else if (isSubtitleFile(file.name) && file.size <= MAX_FILE_BYTES) {
      out.push({ name: file.name, bytes: new Uint8Array(await file.arrayBuffer()) });
    }
  }
  return out;
}

/**
 * Dropped files (and zips) -> episodes in watching order. Files with no
 * dialogue are left out; the caller reports how many were skipped. `lang` is
 * a hint for legacy encodings - null lets the bytes decide.
 */
export async function readEpisodes(
  files: File[],
  lang: StudyLang | null
): Promise<{ episodes: EpisodeText[]; skipped: number }> {
  const raw = await expand(files);
  const episodes: EpisodeText[] = [];
  let skipped = 0;
  for (const { name, bytes } of raw) {
    if (bytes.byteLength > MAX_FILE_BYTES) {
      skipped += 1;
      continue;
    }
    const lines = parseSubtitleContent(name, decodeSubtitleBytes(bytes, lang));
    if (lines.length === 0) {
      skipped += 1;
      continue;
    }
    episodes.push({ name, lines, ...episodeLabel(name) });
  }
  const ordered = sortEpisodes(episodes);
  skipped += Math.max(0, ordered.length - MAX_EPISODES);
  return { episodes: ordered.slice(0, MAX_EPISODES), skipped };
}
