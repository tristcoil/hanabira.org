// Kana chart cheat sheet (hiragana + katakana), built from src/data/kana.ts.

const fs = require("fs");
const path = require("path");
const { REPO_ROOT, esc, link, docHeader, CREDITS, creditsBlock, htmlShell } = require("./lib");

// kana.ts is TypeScript, so extract the table literals with a small parser
// instead of importing it. Rows look like:
//   { label: "k", cells: [c("か", "カ", "ka"), null, ...] },
function parseKanaTs() {
  const src = fs.readFileSync(
    path.join(REPO_ROOT, "prod", "frontend-next", "src", "data", "kana.ts"),
    "utf8"
  );
  const section = (name) => {
    const m = src.match(new RegExp(`export const ${name}[^=]*= \\[([\\s\\S]*?)\\n\\];`));
    if (!m) throw new Error(`kana.ts parse failure: ${name}`);
    return m[1];
  };
  const parseRows = (body) => {
    const rows = [];
    for (const line of body.split("\n")) {
      const row = line.match(/\{ label: "([^"]*)", cells: \[(.*)\] \}/);
      if (!row) continue;
      const cells = [];
      // tokens are either c("h", "k", "romaji") or null, in order
      const re = /c\("([^"]*)", "([^"]*)", "([^"]*)"\)|null/g;
      let t;
      while ((t = re.exec(row[2]))) {
        cells.push(t[1] === undefined ? null : { h: t[1], k: t[2], romaji: t[3] });
      }
      rows.push({ label: row[1], cells });
    }
    return rows;
  };
  const parseSmall = () => {
    const out = [];
    const re = /\{ h: "([^"]*)", k: "([^"]*)", romaji: "([^"]*)", note: "([^"]*)"/g;
    let t;
    while ((t = re.exec(section("smallKana")))) {
      out.push({ h: t[1], k: t[2], romaji: t[3], note: t[4] });
    }
    return out;
  };
  return {
    basic: parseRows(section("basicRows")),
    dakuten: parseRows(section("dakutenRows")),
    compound: parseRows(section("compoundRows")),
    small: parseSmall(),
  };
}

const CSS = `
  table.kana { border-collapse: collapse; width: 100%; table-layout: fixed; }
  table.kana td, table.kana th {
    border: 0.6pt solid #e4e5ef; text-align: center; vertical-align: middle; padding: 4px 0 3px;
  }
  table.kana th {
    background: #eef0fe; color: #3730a3; font-size: 7.5pt; padding: 4px;
    font-family: "IBM Plex Mono", monospace; letter-spacing: 1px;
  }
  table.kana tr:nth-child(odd) td { background: #fbfbfd; }
  td.rowlabel {
    background: #f6f7fb !important; color: #8b90a0; font-size: 7.5pt; width: 24px;
    font-family: "IBM Plex Mono", monospace;
  }
  .cell-h { font-size: 16pt; color: #1c2130; }
  .cell-k { font-size: 11.5pt; color: #4f46e5; margin-left: 6px; }
  .cell-r { font-size: 6.5pt; color: #a3a7b5; font-family: "IBM Plex Mono", monospace; margin-top: 1px; }
  td.empty { background: #f6f7fb !important; }
  .two-col { display: flex; gap: 16px; }
  .two-col > div { flex: 1; }
  .note-box {
    background: #fdf9ee; border: 0.6pt solid #f0e3bc; border-left: 3px solid #e5c56b;
    border-radius: 6px; padding: 9px 12px; font-size: 8pt; color: #6b5d33; margin-top: 12px; line-height: 1.65;
  }
  .note-box b { color: #574a24; }
  .small-kana-row { display: flex; justify-content: space-between; align-items: center; border-bottom: 0.6pt solid #eef0f5; padding: 4px 2px; font-size: 8pt; color: #5b6172; }
  .legend { margin-left: 8px; }
  .page-break { break-before: page; }
`;

function kanaTable(rows, headers) {
  const head = `<tr><th></th>${headers.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>`;
  const body = rows
    .map((row) => {
      const cells = row.cells
        .map((c) =>
          c
            ? `<td><span class="jps"><span class="cell-h">${esc(c.h)}</span><span class="cell-k">${esc(c.k)}</span></span><div class="cell-r">${esc(c.romaji)}</div></td>`
            : `<td class="empty"></td>`
        )
        .join("");
      return `<tr><td class="rowlabel">${esc(row.label)}</td>${cells}</tr>`;
    })
    .join("");
  return `<table class="kana">${head}${body}</table>`;
}

function build() {
  const kana = parseKanaTs();
  const { LOGO_SVG } = require("./lib");
  const legend = `<span class="legend"><span class="chip chip-gray">hiragana · <span style="color:#4f46e5">katakana</span> · romaji</span></span>`;
  const body = `
    ${docHeader("Kana Chart - Hiragana & Katakana", "Every Japanese syllable on two pages: gojūon, dakuten, and combination kana, with romaji.")}
    <div class="section-title">${LOGO_SVG(11)} Gojūon - the basic syllabary ${legend}</div>
    ${kanaTable(kana.basic, ["a", "i", "u", "e", "o"])}
    <div class="section-title">${LOGO_SVG(11)} Dakuten ゛ &amp; handakuten ゜ - voiced sounds</div>
    ${kanaTable(kana.dakuten, ["a", "i", "u", "e", "o"])}
    <div class="page-break"></div>
    ${docHeader("Kana Chart - Combinations", "Yōon: an i-column kana + small ゃ/ゅ/ょ read as one syllable.")}
    <div class="two-col">
      <div>
        <div class="section-title" style="margin-top:0">${LOGO_SVG(11)} Combination kana (yōon)</div>
        ${kanaTable(kana.compound, ["ya", "yu", "yo"])}
      </div>
      <div>
        <div class="section-title" style="margin-top:0">${LOGO_SVG(11)} Small kana</div>
        ${kana.small
          .map(
            (s) =>
              `<div class="small-kana-row"><span class="jps" style="font-size:13pt; color:#1c2130">${esc(s.h)}<span style="color:#4f46e5; font-size:10.5pt; margin-left:4px">${esc(s.k)}</span></span><span>${esc(s.romaji)} - ${esc(s.note)}</span></div>`
          )
          .join("")}
        <div class="note-box">
          <b>Reading tips</b><br/>
          ・ Long vowels: extend the vowel (おう → ō, katakana uses ー).<br/>
          ・ Small っ/ッ doubles the following consonant: がっこう = gakkō.<br/>
          ・ は as a topic particle is read <i>wa</i>; へ as a direction particle is read <i>e</i>.<br/>
          ・ Practice with quizzes, stroke order &amp; audio: ${link("/japanese/kana")}
        </div>
      </div>
    </div>
    ${creditsBlock([CREDITS.hanabira, CREDITS.ccBy])}
  `;
  return htmlShell({ title: "Hanabira Kana Chart", css: CSS, body });
}

module.exports = {
  docs: [
    {
      id: "kana",
      outFile: "hanabira_kana_chart.pdf",
      license: "CC BY 4.0",
      html: build,
    },
  ],
};
