// Pre-generate furigana for every authored Japanese sentence in the guided path.
//
// Source of readings: ichiran (running locally) — a real segmenter, so readings
// are context-aware (あの人 → あのひと, not あのじん). Output is a static map so
// the drill never waits on a network call and the readings can be hand-checked.
//
// Format: bracket ruby — "日本人[にほんじん]は" — compact and reviewable.
// Safety: every generated string is stripped back to plain text and compared to
// the input; any mismatch is dropped rather than shipped.

import fs from "node:fs";
import path from "node:path";

import { fileURLToPath } from "node:url";
const here = path.dirname(fileURLToPath(import.meta.url));
const LESSONS = path.resolve(here, "../../src/content/curriculum/lessons");
const OUT = path.join(LESSONS, "furigana.ts");
const ICHIRAN = "http://localhost:5900/i-api/v1/ichiran";
const HAS_KANJI = /[一-龯々]/;

/** Collect every Japanese string the learner reads during practice. */
function collectSentences() {
  const out = new Set();
  for (const f of fs.readdirSync(LESSONS).filter((f) => /^u\d/.test(f))) {
    const src = fs.readFileSync(path.join(LESSONS, f), "utf8");

    // cloze: the blanked sentence is shown as the prompt (split around the
    // blank), the filled sentence as the feedback title.
    for (const m of src.matchAll(/sentence:\s*"([^"]+)"[\s\S]{0,80}?answer:\s*"([^"]+)"/g)) {
      const [, sentence, answer] = m;
      for (const part of sentence.split("＿＿＿")) if (part.trim()) out.add(part);
      out.add(sentence.replace("＿＿＿", answer));
    }
    // inlineGrammar cards: their example sentences are read on the teach screen.
    const inline = src.match(/inlineGrammar:\s*\[[\s\S]*?\n  \],/);
    if (inline) {
      for (const m of inline[0].matchAll(/text:\s*"([^"]+)"/g)) out.add(m[1]);
    }
    // beginnerExamples: authored examples that lead a DB grammar card.
    const beginner = src.match(/beginnerExamples:\s*\{[\s\S]*?\n  \},/);
    if (beginner) {
      for (const m of beginner[0].matchAll(/text:\s*"([^"]+)"/g)) out.add(m[1]);
    }
    // micro-stories: read on the wrap screen after passing.
    const story = src.match(/story:\s*\{[\s\S]*?\n  \},/);
    if (story) {
      for (const m of story[0].matchAll(/text:\s*"([^"]+)"/g)) out.add(m[1]);
    }
    // scramble: each chip is rendered on its own.
    for (const m of src.matchAll(/pieces:\s*\[([^\]]+)\]/g)) {
      for (const p of m[1].matchAll(/"([^"]+)"/g)) out.add(p[1]);
    }
  }
  return [...out].filter((s) => HAS_KANJI.test(s));
}

/** Walk ichiran's nested response, yielding tokens/plain strings in order. */
function* walk(node) {
  if (typeof node === "string") {
    yield { text: node, kana: null };
    return;
  }
  if (!Array.isArray(node)) return;
  // token triple: [romaji, info, alternatives]
  if (typeof node[0] === "string" && node[1] && typeof node[1] === "object" && !Array.isArray(node[1])) {
    const info = node[1];
    if (info.text) yield { text: info.text, kana: info.kana || null };
    return;
  }
  for (const child of node) yield* walk(child);
}

/**
 * Ruby per kanji run, using the kana between them as anchors:
 * 見に行く/みにいく → 見[み]に行[い]く (not 見に行[みにい]く).
 * Falls back to the whole-word peel, then to plain text.
 */
function rubyFor(surface, reading) {
  if (!reading || !HAS_KANJI.test(surface)) return surface;
  const runs = surface.match(/[一-龯々]+|[^一-龯々]+/g) || [];
  if (runs.length > 1) {
    let rest = reading;
    let out = "";
    let ok = true;
    for (let i = 0; i < runs.length && ok; i++) {
      const run = runs[i];
      if (!HAS_KANJI.test(run)) {
        if (rest.startsWith(run)) {
          out += run;
          rest = rest.slice(run.length);
        } else ok = false;
        continue;
      }
      const next = runs[i + 1];
      if (next === undefined) {
        if (rest) out += `${run}[${rest}]`;
        else ok = false;
        rest = "";
      } else {
        const at = rest.indexOf(next, 1);
        if (at <= 0) ok = false;
        else {
          out += `${run}[${rest.slice(0, at)}]`;
          rest = rest.slice(at);
        }
      }
    }
    if (ok && !rest) return out;
  }
  let s = surface, r = reading, suffix = "", prefix = "";
  while (s && r && s.at(-1) === r.at(-1) && !HAS_KANJI.test(s.at(-1))) {
    suffix = s.at(-1) + suffix;
    s = s.slice(0, -1);
    r = r.slice(0, -1);
  }
  while (s && r && s[0] === r[0] && !HAS_KANJI.test(s[0])) {
    prefix += s[0];
    s = s.slice(1);
    r = r.slice(1);
  }
  if (!s || !r || s === r) return surface;
  return `${prefix}${s}[${r}]${suffix}`;
}

const KANA_ONLY = /^[ぁ-んァ-ヶー]+$/;
const clean = (t) => t.replace(/[\u200b-\u200f\ufeff\s]/g, "");
const strip = (ruby) => ruby.replace(/\[[^\]]*\]/g, "");

/**
 * Hand corrections for readings ichiran gets wrong in these sentences.
 * Each was found by reviewing all distinct ruby spans; re-check this list if
 * new sentences are authored (e.g. 十分 is じゅっぷん "ten minutes" in the one
 * sentence that uses it — a future "enough" sentence would need splitting).
 */
const FIXUPS = [
  [/田\[た\]中/g, "田中[たなか]"],      // split as 田 + 中 — the course's default name
  [/十分\[じゅうぶん\]/g, "十分[じゅっぷん]"], // 駅まで十分くらい = ten minutes
  [/行\[ぎょう\]/g, "行[い]"],          // お寺に行った = いった
  [/作\[さく\]っ/g, "作[つく]っ"],       // 料理を作った = つくった
  [/朝起\[あさお\]/g, "朝[あさ]起[お]"], // split so each kanji shows its own reading
  [/話\[はなし\]せ/g, "話[はな]せ"],    // 話せる is はなせる, not はなしせる
  [/入\[いり\]/g, "入[はい]"],          // お風呂に入ります = はいります
  [/泊\[はく\]ま/g, "泊[と]ま"],       // 旅館に泊まる = とまる
];
const applyFixups = (ruby) => FIXUPS.reduce((s, [re, to]) => s.replace(re, to), ruby);

/**
 * Short cloze/scramble fragments ichiran can't read on their own (no sentence
 * context to disambiguate). Authored by hand from the parent sentence — e.g.
 * 何 is なに in 何を飲みますか, 家 is いえ (not うち) throughout this course.
 */
const MANUAL = {
  "開けて": "開[あ]けて",
  "本": "本[ほん]",
  "何": "何[なに]",
  "何をしますか。": "何[なに]をしますか。",
  "家で": "家[いえ]で",
  "家にいます。": "家[いえ]にいます。",
  "家を": "家[いえ]を",
  "店でパン": "店[みせ]でパン",
  "この本は": "この本[ほん]は",
  "この本はおもしろくないです。": "この本[ほん]はおもしろくないです。",
  "いつも本を": "いつも本[ほん]を",
  "本などがあります。": "本[ほん]などがあります。",
  "行き": "行[い]き",
  "行ったことが": "行[い]ったことが",
  "行ってみました": "行[い]ってみました",
  "空が": "空[そら]が",
  "ホテルの前": "ホテルの前[まえ]",
  "弾くことができます": "弾[ひ]くことができます",
  "弾ける": "弾[ひ]ける",
  "中に": "中[なか]に",
  "米を": "米[こめ]を",
  "出してくれました": "出[だ]してくれました",
  "高すぎますから、": "高[たか]すぎますから、",
  "早く": "早[はや]く",
  "入っては": "入[はい]っては",
  "片付け": "片付[かたづ]け",
};

async function furiganize(sentence, depth = 0) {
  if (MANUAL[sentence]) return MANUAL[sentence];
  const res = await fetch(ICHIRAN, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: sentence, format: "full" }),
  });
  if (!res.ok) return null;
  const json = await res.json();
  const alt = json?.data;
  if (!Array.isArray(alt)) return null;

  // Splice readings into the ORIGINAL string rather than concatenating
  // ichiran's output — it normalizes punctuation (。 → ". "), and anything
  // between tokens must survive byte-for-byte.
  const tokens = [];
  for (const seg of alt) {
    if (typeof seg === "string") continue;
    const first = Array.isArray(seg) ? seg[0] : seg;
    for (const tok of walk(first)) {
      if (!tok.kana || !HAS_KANJI.test(tok.text)) continue;
      const kana = clean(tok.kana);
      // ichiran sometimes echoes the kanji back as its own reading — useless
      if (!KANA_ONLY.test(kana)) continue;
      tokens.push({ ...tok, kana });
    }
  }
  let out = "";
  let cursor = 0;
  for (const tok of tokens) {
    const at = sentence.indexOf(tok.text, cursor);
    if (at < 0) continue; // token ichiran invented or reordered — skip it
    out += sentence.slice(cursor, at) + rubyFor(tok.text, tok.kana);
    cursor = at + tok.text.length;
  }
  out += sentence.slice(cursor);
  out = applyFixups(out);
  if (!validRuby(out, sentence)) return null; // belt and braces
  out = await patchUncovered(out, depth);
  if (strip(out) !== sentence) return null;
  return out;
}

/**
 * Re-furiganize any kanji the whole-sentence parse missed. Splitting on the
 * spans already annotated leaves the plain gaps; each kanji run in a gap is
 * looked up on its own and spliced back.
 */
/**
 * Readings for kanji runs the sentence parse leaves bare. Authored by hand:
 * asked in isolation ichiran returns the noun reading (話 → はなし) where the
 * sentence wants the verb stem (話せる → はな).
 */
const BARE_RUNS = {
  "店": "みせ", "間": "あいだ", "読": "よ", "撮": "と", "前": "まえ",
  "中": "なか", "家": "いえ", "上": "うえ", "日": "ひ", "何時": "なんじ",
  "暑": "あつ", "弾": "ひ", "登": "のぼ", "話": "はな",
  "空": "そら", "風": "かぜ",
};

/** A ruby string is only acceptable if every reading is bare kana. */
const validRuby = (ruby, source) =>
  strip(ruby) === source &&
  [...ruby.matchAll(/\[([^\]]*)\]/g)].every((m) => /^[ぁ-んァ-ヶー]+$/.test(m[1]));

/**
 * Re-furiganize kanji the whole-sentence parse missed. Each uncovered kanji run
 * is looked up on its own, growing the okurigana tail until ichiran returns
 * something that validates — a bare run is enough for nouns (家 → いえ), verbs
 * need their ending (開けて → 開[あ]けて).
 */
async function patchUncovered(ruby, depth = 0) {
  if (depth > 0) return ruby; // chunks must not recurse
  const parts = ruby.split(/([一-龯々]+\[[^\]]+\])/);
  let changed = false;
  for (let i = 0; i < parts.length; i += 2) {
    const gap = parts[i];
    if (!gap || !HAS_KANJI.test(gap)) continue;
    let rebuilt = "";
    let last = 0;
    for (const m of gap.matchAll(/([一-龯々]+)([ぁ-ん]*)/g)) {
      const [, run, tail] = m;
      if (!run) continue;
      rebuilt += gap.slice(last, m.index);
      last = m.index + run.length + tail.length;
      let done = BARE_RUNS[run] ? `${run}[${BARE_RUNS[run]}]${tail}` : null;
      for (const n of done ? [] : [0, 1, 2, 3, tail.length]) {
        if (n > tail.length) continue;
        const chunk = run + tail.slice(0, n);
        const ann = await furiganize(chunk, depth + 1);
        if (ann && ann !== chunk && validRuby(ann, chunk)) {
          done = ann + tail.slice(n);
          break;
        }
      }
      rebuilt += done ?? run + tail;
      if (done) changed = true;
    }
    parts[i] = rebuilt + gap.slice(last);
  }
  const out = changed ? parts.join("") : ruby;
  return validRuby(out, strip(ruby)) ? out : ruby;
}

const sentences = collectSentences();
console.log(`sentences with kanji: ${sentences.length}`);

const map = {};
let failed = 0;
for (const [i, s] of sentences.entries()) {
  try {
    const ruby = await furiganize(s);
    if (ruby && ruby !== s) map[s] = ruby;
    else failed++;
  } catch {
    failed++;
  }
  if (i % 40 === 0) process.stdout.write(`${i}…`);
}
console.log(`\nmapped: ${Object.keys(map).length} | unmapped: ${failed}`);

const body = Object.entries(map)
  .sort(([a], [b]) => a.localeCompare(b, "ja"))
  .map(([k, v]) => `  ${JSON.stringify(k)}: ${JSON.stringify(v)},`)
  .join("\n");

fs.writeFileSync(
  OUT,
  `/**
 * Furigana for every authored Japanese practice sentence.
 *
 * The guided path teaches 38 kanji but its practice sentences contain ~259 —
 * without readings, a learner fresh out of the kana course cannot read the
 * sentence they are being drilled on. Generated from ichiran (context-aware
 * segmentation, so あの人 → あのひと) and hand-checked; see
 * docs/GUIDED_PATH_PRODUCTION_PLAN.md §3.4.
 *
 * Format: bracket ruby — "日本人[にほんじん]は" — rendered by <Furi>.
 * Keys are the exact strings authored in the lesson files.
 */
export const SENTENCE_FURIGANA: Record<string, string> = {
${body}
};
`,
  "utf8"
);
console.log(`wrote ${OUT}`);
