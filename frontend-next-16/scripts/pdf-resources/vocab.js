// JLPT vocabulary list PDFs. N5–N3 are enriched with hanabira's in-house
// definitions and example sentences; N2/N1 (no definitions yet) are compact
// two-column word lists. Entries are grouped into gojūon-row sections.

const fs = require("fs");
const path = require("path");
const { REPO_ROOT, esc, link, docHeader, coverPage, CREDITS, creditsBlock, htmlShell } = require("./lib");

const DATA_DIR = path.join(REPO_ROOT, "prod", "backend", "express", "seeding_scripts", "json_data");

function loadJson(name) {
  try {
    return JSON.parse(fs.readFileSync(path.join(DATA_DIR, `${name}.json`), "utf8"));
  } catch {
    return [];
  }
}

function loadLevel(level) {
  const byWord = new Map();
  for (const w of loadJson(`wordsTanos_${level}`)) {
    if (!byWord.has(w.vocabulary_original)) {
      byWord.set(w.vocabulary_original, {
        word: w.vocabulary_original,
        reading: w.vocabulary_simplified,
        gloss: w.vocabulary_english,
      });
    }
  }
  for (const d of loadJson(`definitions_JLPT_${level}`)) {
    const e = byWord.get(d.vocabulary_original);
    if (e) e.definition = d.definition_en;
  }
  for (const x of loadJson(`examples_JLPT_${level}`)) {
    const e = byWord.get(x.vocabulary_original);
    if (e) {
      e.exampleJp = x.example_jp;
      e.exampleEn = x.example_en;
    }
  }
  return [...byWord.values()].sort((a, b) => a.reading.localeCompare(b.reading, "ja"));
}

// Gojūon rows for section dividers, keyed by the first mora of the reading.
const GOJUON_ROWS = [
  { kana: "あ", romaji: "a", chars: "あいうえおぁぃぅぇぉ" },
  { kana: "か", romaji: "ka", chars: "かきくけこがぎぐげごゕゖ" },
  { kana: "さ", romaji: "sa", chars: "さしすせそざじずぜぞ" },
  { kana: "た", romaji: "ta", chars: "たちつてとだぢづでどっ" },
  { kana: "な", romaji: "na", chars: "なにぬねの" },
  { kana: "は", romaji: "ha", chars: "はひふへほばびぶべぼぱぴぷぺぽ" },
  { kana: "ま", romaji: "ma", chars: "まみむめも" },
  { kana: "や", romaji: "ya", chars: "やゆよゃゅょ" },
  { kana: "ら", romaji: "ra", chars: "らりるれろ" },
  { kana: "わ", romaji: "wa", chars: "わゐゑをん" },
];

function gojuonRow(reading) {
  let c = (reading || "")[0] || "";
  const code = c.charCodeAt(0);
  if (code >= 0x30a1 && code <= 0x30f6) c = String.fromCharCode(code - 0x60); // katakana → hiragana
  return GOJUON_ROWS.find((r) => r.chars.includes(c)) || null;
}

const SECTION_TINTS = [
  ["#eef0fe", "#3730a3"],
  ["#f0fdf4", "#15803d"],
  ["#fff7ed", "#c2410c"],
  ["#faf5ff", "#7e22ce"],
  ["#fdf2f7", "#be5c8a"],
  ["#eff6ff", "#1d4ed8"],
];

const CSS = `
  .entry { break-inside: avoid; padding: 6px 0 7px; border-bottom: 0.6pt solid #eef0f5; position: relative; }
  .e-num {
    position: absolute; top: 7px; right: 0; font-family: "IBM Plex Mono", monospace;
    font-size: 6pt; color: #c9ccd6;
  }
  .e-head { font-size: 10.5pt; }
  .e-word { font-weight: 700; color: #1c2130; }
  .e-reading { color: #8b90a0; font-size: 8.5pt; }
  .e-gloss { color: #3d4354; }
  .e-def { font-size: 8pt; color: #7b8194; margin-top: 1.5px; line-height: 1.45; }
  .e-ex { font-size: 9pt; margin-top: 2.5px; padding-left: 9px; border-left: 2px solid #d9dcf8; color: #2b3040; }
  .e-ex-en { font-size: 7.5pt; color: #a3a7b5; font-style: italic; padding-left: 9px; margin-top: 1px; }
  .intro { font-size: 8.5pt; color: #6b7280; margin: -4px 0 4px; line-height: 1.55; }
  .intro b { color: #3d4354; }
  .sec {
    break-inside: avoid; break-after: avoid; display: flex; align-items: center; gap: 8px;
    margin: 12px 0 4px; padding: 5px 10px; border-radius: 7px;
  }
  .sec .sec-kana { font-size: 14pt; line-height: 1; }
  .sec .sec-label { font-family: "IBM Plex Mono", monospace; font-size: 7.5pt; letter-spacing: 1.5px; text-transform: uppercase; }
  .sec .sec-count { margin-left: auto; font-family: "IBM Plex Mono", monospace; font-size: 7pt; opacity: 0.7; }
  .compact-list { columns: 2; column-gap: 9mm; }
  .c-entry { break-inside: avoid; font-size: 8.5pt; padding: 3px 14px 3px 0; border-bottom: 0.6pt solid #f1f2f6; position: relative; }
  .c-entry .e-num { top: 4px; }
  .c-entry .e-reading { font-size: 7.5pt; }
  .c-entry .e-gloss { font-size: 7.5pt; color: #7b8194; display: block; margin-top: 0.5px; }
`;

function sectionDivider(row, count, tintIndex) {
  const [bg, fg] = SECTION_TINTS[tintIndex % SECTION_TINTS.length];
  return `<div class="sec" style="background:${bg}; color:${fg};">
    <span class="sec-kana jps">${esc(row.kana)}</span>
    <span class="sec-label">${esc(row.romaji)}–row</span>
    <span class="sec-count">${count} words</span>
  </div>`;
}

function richEntry(e, n) {
  return `<div class="entry">
    <div class="e-num">${String(n).padStart(4, "0")}</div>
    <div class="e-head"><span class="e-word jp">${esc(e.word)}</span>
      ${e.reading && e.reading !== e.word ? `<span class="e-reading jp">【${esc(e.reading)}】</span>` : ""}
      <span style="color:#c9ccd6"> - </span><span class="e-gloss">${esc(e.gloss)}</span></div>
    ${e.definition ? `<div class="e-def">${esc(e.definition)}</div>` : ""}
    ${e.exampleJp ? `<div class="e-ex jp">${esc(e.exampleJp)}</div><div class="e-ex-en">${esc(e.exampleEn || "")}</div>` : ""}
  </div>`;
}

function compactEntry(e, n) {
  return `<div class="c-entry">
    <div class="e-num">${String(n).padStart(4, "0")}</div>
    <span class="e-word jp">${esc(e.word)}</span>
    ${e.reading && e.reading !== e.word ? `<span class="e-reading jp">【${esc(e.reading)}】</span>` : ""}
    <span class="e-gloss">${esc(e.gloss)}</span></div>`;
}

function build(level, rich) {
  const entries = loadLevel(level);
  // group into gojūon-row sections, preserving kana order
  const sections = [];
  for (const e of entries) {
    const row = gojuonRow(e.reading) || { kana: "他", romaji: "other", chars: "" };
    const last = sections[sections.length - 1];
    if (!last || last.row.kana !== row.kana) sections.push({ row, items: [] });
    sections[sections.length - 1].items.push(e);
  }
  let n = 0;
  const sectionsHtml = sections
    .map((s, i) => {
      const items = s.items.map((e) => (rich ? richEntry(e, ++n) : compactEntry(e, ++n))).join("");
      return `${sectionDivider(s.row, s.items.length, i)}${rich ? items : `<div class="compact-list">${items}</div>`}`;
    })
    .join("");

  const levelNames = { N5: "Beginner", N4: "Elementary", N3: "Intermediate", N2: "Upper-intermediate", N1: "Advanced" };
  const body = `
    ${coverPage({
      seriesLabel: "Free study series · vocabulary",
      titleJp: `日本語能力試験 ${level} 単語`,
      titleEn: `JLPT ${level} Vocabulary`,
      subtitle: rich
        ? `Every JLPT ${level} word in kana order - with a plain-English definition and a natural example sentence for each entry.`
        : `Every JLPT ${level} word in kana order - a compact reference list with readings and English glosses.`,
      chips: [
        ["words", entries.length.toLocaleString("en-US")],
        ["level", `${level} · ${levelNames[level]}`],
        [rich ? "per word" : "format", rich ? "definition + example" : "compact list"],
      ],
      blurb:
        `Print freely for personal and classroom use. Study the same words with audio, ` +
        `quizzes and SRS flashcards at ${link("/japanese/vocab-quiz", "hanabira.org")}.`,
    })}
    ${docHeader(
      `JLPT ${level} Vocabulary List`,
      `${entries.length} words in kana order, grouped by gojūon row` +
        (rich ? ", with plain-English definitions and example sentences." : ".")
    )}
    <div class="intro">
      ${
        rich
          ? "Each entry: word 【reading】 - gloss, a plain-English definition, and an example sentence."
          : "Compact reference list: word 【reading】 and English gloss."
      }
      Study these words with free SRS flashcards, audio &amp; quizzes: ${link("/japanese/vocab-quiz", "hanabira.org")}
    </div>
    ${sectionsHtml}
    ${creditsBlock([
      CREDITS.hanabira,
      CREDITS.tanos,
      ...(rich ? [CREDITS.inHouse] : []),
      CREDITS.ccBy,
    ])}
  `;
  return htmlShell({ title: `Hanabira JLPT ${level} Vocabulary List`, css: CSS, body });
}

module.exports = {
  docs: ["N5", "N4", "N3", "N2", "N1"].map((level) => {
    const rich = ["N5", "N4", "N3"].includes(level);
    return {
      id: `vocab-${level.toLowerCase()}`,
      outFile: `hanabira_jlpt_${level.toLowerCase()}_vocabulary.pdf`,
      license: "CC BY 4.0",
      html: () => build(level, rich),
    };
  }),
};
