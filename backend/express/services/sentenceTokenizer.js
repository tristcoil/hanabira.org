/**
 * Tokenize the sentence bank on startup, so `words[]` survives every deploy.
 *
 * The seed wrapper reseeds zenRelationshipsAutomated on every boot, which
 * wipes the dictionary forms flask/scripts/tokenize_sentence_bank.py writes.
 * Everything that reads GET /e-api/v1/sentence-bank (the i+1 engine, Flow)
 * was then silently empty until someone remembered to re-run the script.
 * Derived static content belongs to the image that owns the static content,
 * so this is that script, ported, run in-process after the DB connects.
 *
 * Idempotent: only documents without `words` are touched, and an empty
 * result is never written (words: [] would read as "tokenized, nothing in
 * it"). Same token contract as the Python script: dictionary forms from
 * /d-api/v1/parse-json, Japanese-only, ordered, unique.
 */

const { Sentence } = require("../models/sentence");
const { VocabExample } = require("../models/vocabExample");

const PRIMARY_DICTIONARY = process.env.DICTIONARY_SERVICE_URL || "http://dictionary-db:5200";
// Under compose `dictionary-db` resolves; on a dev host without compose it does not.
const DEV_FALLBACK_DICTIONARY = "http://localhost:5200";
const CONCURRENCY = Number(process.env.TOKENIZE_CONCURRENCY || 6);
const BULK_BATCH = 500;
const PARSE_TIMEOUT_MS = 15000;
//: Give the dictionary service time to come up before the first attempt.
const START_DELAY_MS = Number(process.env.TOKENIZE_START_DELAY_MS || 45000);

// Keep a token only if it contains kana/kanji - same range as the Python script.
const JP_TOKEN_RE = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]/;

let running = false;

/** Dictionary form from one parse-json token array (ipadic: base at 7; juman: 5). */
function baseForm(entry) {
  if (!Array.isArray(entry) || entry.length === 0) return null;
  const surface = entry[0];
  const idx = entry.length >= 9 ? 7 : 5;
  const base = entry.length > idx ? entry[idx] : null;
  return typeof base === "string" && base && base !== "*" ? base : surface;
}

async function parseJson(base, text) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), PARSE_TIMEOUT_MS);
  try {
    const res = await fetch(`${base}/d-api/v1/parse-json`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
      signal: ctrl.signal,
    });
    if (!res.ok) throw new Error(`parse-json ${res.status}`);
    const tokens = await res.json();
    if (!Array.isArray(tokens)) throw new Error("parse-json: unexpected shape");
    const words = [];
    const seen = new Set();
    for (const entry of tokens) {
      const b = baseForm(entry);
      if (b && !seen.has(b) && JP_TOKEN_RE.test(b)) {
        seen.add(b);
        words.push(b);
      }
    }
    return words;
  } finally {
    clearTimeout(timer);
  }
}

async function resolveDictionary() {
  for (const base of [PRIMARY_DICTIONARY, DEV_FALLBACK_DICTIONARY]) {
    try {
      const words = await parseJson(base, "猫");
      if (words.length) return base;
    } catch {
      /* try the next */
    }
  }
  return null;
}

async function processCollection(Model, textField, base) {
  const todo = await Model.find({ words: { $exists: false } }, { _id: 1, [textField]: 1 }).lean();
  const stats = { total: todo.length, written: 0, empty: 0, errors: 0 };
  if (todo.length === 0) return stats;

  let updates = [];
  let cursor = 0;
  const flush = async () => {
    if (!updates.length) return;
    await Model.bulkWrite(updates, { ordered: false });
    stats.written += updates.length;
    updates = [];
  };

  const worker = async () => {
    while (cursor < todo.length) {
      const doc = todo[cursor++];
      const text = doc[textField];
      if (!text) { stats.empty += 1; continue; }
      try {
        const words = await parseJson(base, text);
        if (words.length === 0) { stats.empty += 1; continue; }
        updates.push({ updateOne: { filter: { _id: doc._id }, update: { $set: { words } } } });
        if (updates.length >= BULK_BATCH) await flush();
      } catch (e) {
        stats.errors += 1;
        if (stats.errors <= 3) console.warn(`[SentenceTokenizer] ${Model.modelName} ${doc._id}: ${e.message}`);
      }
    }
  };
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  await flush();
  return stats;
}

/** Tokenize whatever is missing `words`. Safe to call repeatedly. */
async function tokenizeSentenceBank() {
  if (running) return;
  running = true;
  try {
    const base = await resolveDictionary();
    if (!base) {
      console.warn("[SentenceTokenizer] dictionary service unreachable - will retry on the next run");
      return;
    }
    const started = Date.now();
    const s = await processCollection(Sentence, "sentence_original", base);
    const v = await processCollection(VocabExample, "example_jp", base);
    if (s.total || v.total) {
      console.log(
        `[SentenceTokenizer] sentences ${JSON.stringify(s)} examples ${JSON.stringify(v)} in ${Math.round((Date.now() - started) / 1000)}s via ${base}`
      );
    }
  } catch (e) {
    console.error("[SentenceTokenizer] failed:", e.message);
  } finally {
    running = false;
  }
}

/** Start after the DB connects: one delayed run, then a daily sweep so a
 *  dictionary that was down at boot still gets its turn. */
function scheduleSentenceTokenizer() {
  setTimeout(tokenizeSentenceBank, START_DELAY_MS);
  setInterval(tokenizeSentenceBank, 24 * 60 * 60 * 1000);
}

module.exports = { tokenizeSentenceBank, scheduleSentenceTokenizer };
