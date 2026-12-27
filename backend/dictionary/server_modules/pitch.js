// Japanese pitch accent lookup - Kanjium accents.txt (CC BY-SA 4.0, see pitch/CREDITS.md).
//
// Each line is "expression<TAB>reading<TAB>accents". The reading is empty when
// the expression is already kana. Accents are downstep positions: 0 = heiban
// (no drop), n = the pitch drops after the n-th mora. A few words carry one per
// part of speech: "(副)1,(形動)0".
//
// Only answers when it is sure. A wrong pitch is worse than none, so a word
// with several readings needs the caller's reading to pick one.

const fs = require("fs");
const path = require("path");

const DEFAULT_FILE = path.join(__dirname, "..", "pitch", "accents.txt");
const SMALL_KANA = new Set("ゃゅょぁぃぅぇぉゎャュョァィゥェォヮ");

let byExpression = null; // expression -> [{ reading, key, accents }]

function kataToHira(s) {
  return s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
}

/** Morae of a kana reading: small ゃ/ゅ/ょ/ぁ… join the previous kana; っ, ん and ー count on their own. */
function splitMorae(reading) {
  const morae = [];
  for (const ch of reading) {
    if (SMALL_KANA.has(ch) && morae.length) morae[morae.length - 1] += ch;
    else morae.push(ch);
  }
  return morae;
}

/** "(副)1,(形動)0" or "0,2" -> [{ drop, pos? }], or null if unreadable. */
function parseAccents(raw) {
  const out = [];
  let pos = null;
  for (const part of raw.split(",")) {
    const m = part.trim().match(/^(?:\(([^)]+)\))?(\d+)$/);
    if (!m) return null;
    if (m[1]) pos = m[1];
    const entry = { drop: Number(m[2]) };
    if (pos) entry.pos = pos;
    out.push(entry);
  }
  return out.length ? out : null;
}

/** Heiban / atamadaka / nakadaka / odaka for one downstep position. */
function patternName(drop, moraCount) {
  if (drop === 0) return "heiban";
  if (drop === 1) return "atamadaka";
  if (drop >= moraCount) return "odaka";
  return "nakadaka";
}

function load(file = DEFAULT_FILE) {
  const map = new Map();
  for (const line of fs.readFileSync(file, "utf8").split("\n")) {
    const [expression, reading, raw] = line.split("\t");
    if (!expression || !raw) continue;
    const accents = parseAccents(raw.trim());
    if (!accents) continue;
    let rows = map.get(expression);
    if (!rows) map.set(expression, (rows = []));
    // `reading` keeps the source kana for display (コーヒー); `key` is the
    // hiragana form used to match a caller's reading.
    const kana = reading || expression;
    rows.push({ reading: kana, key: kataToHira(kana), accents });
  }
  byExpression = map;
  return map.size;
}

function describe(row) {
  const morae = splitMorae(row.reading);
  return {
    reading: row.reading,
    morae,
    accents: row.accents.map((a) => ({ ...a, pattern: patternName(a.drop, morae.length) })),
  };
}

/**
 * All entries for an expression, narrowed by reading when given.
 * Returns [] rather than guessing when the reading does not match.
 */
function lookupAll(expression, reading) {
  if (!byExpression) load();
  const rows = byExpression.get(expression) || [];
  const want = reading ? kataToHira(reading) : null;
  return rows.filter((r) => !want || r.key === want).map(describe);
}

/** The one entry for expression+reading, or null when it is missing or ambiguous. */
function lookup(expression, reading) {
  const matches = lookupAll(expression, reading);
  return matches.length === 1 ? matches[0] : null;
}

module.exports = { load, lookup, lookupAll, splitMorae, parseAccents, patternName, kataToHira };
