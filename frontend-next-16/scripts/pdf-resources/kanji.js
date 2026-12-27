// Kanji writing practice sheets per JLPT level: stroke-by-stroke KanjiVG
// diagrams, readings/meanings from KANJIDIC2, and tracing/practice squares.

const fs = require("fs");
const path = require("path");
const { REPO_ROOT, esc, link, docHeader, coverPage, CREDITS, creditsBlock, htmlShell } = require("./lib");

const KVG_DIR = path.join(REPO_ROOT, "prod", "backend", "dictionary", "kvg-kanji");
const kanjiData = require(path.join(
  REPO_ROOT,
  "prod",
  "frontend-next",
  "src",
  "data",
  "kanjiDataComplete.json"
));

// One decimal place is visually lossless at print size and roughly halves
// the path bytes - with per-stroke step diagrams the data is duplicated
// O(strokes²/2) times, so this matters for file size.
function roundPath(d) {
  return d.replace(/-?\d+\.\d+/g, (n) => String(Math.round(parseFloat(n) * 10) / 10));
}

// Stroke paths appear in stroke order inside the StrokePaths group; the
// StrokeNumbers group that follows holds the stroke-number label positions.
function loadKvg(unicodeHex) {
  const file = path.join(KVG_DIR, `${parseInt(unicodeHex, 16).toString(16).padStart(5, "0")}.svg`);
  const svg = fs.readFileSync(file, "utf8");
  const [strokesSection, numbersSection = ""] = svg.split(/id="kvg:StrokeNumbers_/);
  const paths = [];
  let m;
  const pathRe = /<path [^>]*\bd="([^"]+)"/g;
  while ((m = pathRe.exec(strokesSection))) paths.push(roundPath(m[1]));
  const numbers = [];
  const numRe = /<text transform="matrix\(1 0 0 1 ([\d.-]+) ([\d.-]+)\)">(\d+)<\/text>/g;
  while ((m = numRe.exec(numbersSection))) {
    numbers.push({ x: parseFloat(m[1]), y: parseFloat(m[2]), n: m[3] });
  }
  return { paths, numbers };
}

const GRID = `<line x1="54.5" y1="4" x2="54.5" y2="105" stroke="#f3f4f6" stroke-width="1.5" stroke-dasharray="4 4"/>
  <line x1="4" y1="54.5" x2="105" y2="54.5" stroke="#f3f4f6" stroke-width="1.5" stroke-dasharray="4 4"/>`;

function stepSvg(paths, upto) {
  const done = paths
    .slice(0, upto)
    .map((d) => `<path d="${d}" stroke="#d1d5db" stroke-width="2.5"/>`)
    .join("");
  const current = `<path d="${paths[upto]}" stroke="#4338ca" stroke-width="3.2"/>`;
  return `<svg class="step" viewBox="0 0 109 109">${GRID}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">${done}${current}</g></svg>`;
}

// Single diagram with numbered strokes - used for N3–N1, where per-stroke
// step diagrams would make the PDFs unreasonably large.
function numberedSvg({ paths, numbers }) {
  const strokes = paths.map((d) => `<path d="${d}" stroke="#374151" stroke-width="2.8"/>`).join("");
  const labels = numbers
    .map((t) => `<text x="${t.x}" y="${t.y}" font-size="8" fill="#dc2626">${t.n}</text>`)
    .join("");
  return `<svg class="numbered" viewBox="0 0 109 109">${GRID}
    <g fill="none" stroke-linecap="round" stroke-linejoin="round">${strokes}</g>${labels}</svg>`;
}

const CSS = `
  .kanji-block { break-inside: avoid; padding: 9px 0 11px; border-bottom: 0.6pt solid #e4e5ef; position: relative; }
  .kb-index {
    position: absolute; top: 10px; right: 0; font-family: "IBM Plex Mono", monospace;
    font-size: 6.5pt; color: #c3c6d1; letter-spacing: 0.5px;
  }
  .kb-head { display: flex; gap: 11px; align-items: flex-start; }
  .kb-glyph {
    width: 17mm; height: 17mm; flex: none; background: #f8f8fc; border: 0.6pt solid #ececf4;
    border-radius: 8px; display: flex; align-items: center; justify-content: center;
    font-size: 12.5mm; line-height: 1; color: #1c2130;
  }
  .kb-info { flex: 1; min-width: 0; padding-top: 0.5mm; }
  .kb-meanings { font-size: 10.5pt; font-weight: 600; margin-bottom: 3px; letter-spacing: 0.1px; }
  .kb-reading { font-size: 8.5pt; margin-bottom: 2px; display: flex; align-items: baseline; gap: 5px; }
  .kb-reading .lbl {
    flex: none; width: 14px; height: 14px; border-radius: 4px; text-align: center;
    font-size: 7.5pt; line-height: 14px; font-family: "Noto Sans CJK JP";
  }
  .on  .lbl { background: #fff1e6; color: #c2410c; }
  .kun .lbl { background: #eaf7ee; color: #15803d; }
  .kb-reading .rd { color: #4b5163; }
  .kb-chips { flex: none; text-align: right; padding-top: 4.5mm; }
  .kb-chips .chip { margin-left: 3px; }
  .kb-steps { margin-top: 2.2mm; display: flex; flex-wrap: wrap; gap: 1mm; }
  .step { width: 9mm; height: 9mm; border: 0.5pt solid #e8e9f1; border-radius: 3px; background: #fdfdfe; }
  .numbered { width: 17mm; height: 17mm; flex: none; border: 0.6pt solid #ececf4; border-radius: 8px; background: #fdfdfe; }
  .kb-practice { margin-top: 1.8mm; display: flex; gap: 1mm; }
  /* guide crosses use dashed borders, not gradients - chromium prints
     gradients as thousands of tiny raster XObjects, which bloats the PDF */
  .psq { width: 12mm; height: 12mm; border: 0.6pt solid #d7dae3; border-radius: 3px; position: relative; }
  .psq::before { content: ""; position: absolute; left: 1mm; right: 1mm; top: 50%; border-top: 0.5pt dashed #e8e9f1; }
  .psq::after { content: ""; position: absolute; top: 1mm; bottom: 1mm; left: 50%; border-left: 0.5pt dashed #e8e9f1; }
  .psq.trace { display: flex; align-items: center; justify-content: center; font-size: 9.5mm; color: #d3d6e0; line-height: 1; }
  .intro { font-size: 8.5pt; color: #6b7280; margin: -4px 0 6px; line-height: 1.55; }
  .intro b { color: #3d4354; }
`;

function kanjiBlock(k, progressive, index) {
  const on = k.readings.filter((r) => r.type === "ja_on").map((r) => r.value);
  const kun = k.readings.filter((r) => r.type === "ja_kun").map((r) => r.value);
  const kvg = loadKvg(k.unicode);
  const practice = Array.from(
    { length: 13 },
    (_, i) => `<div class="psq${i < 2 ? " trace jp" : ""}">${i < 2 ? esc(k.literal) : ""}</div>`
  ).join("");
  return `<div class="kanji-block">
    <div class="kb-index">${String(index).padStart(3, "0")}</div>
    <div class="kb-head">
      <div class="kb-glyph jps">${esc(k.literal)}</div>
      ${progressive ? "" : numberedSvg(kvg)}
      <div class="kb-info">
        <div class="kb-meanings">${esc(k.meanings.slice(0, 4).join(" · "))}</div>
        ${on.length ? `<div class="kb-reading on"><span class="lbl">音</span><span class="rd jp">${esc(on.slice(0, 4).join("、"))}</span></div>` : ""}
        ${kun.length ? `<div class="kb-reading kun"><span class="lbl">訓</span><span class="rd jp">${esc(kun.slice(0, 4).join("、"))}</span></div>` : ""}
      </div>
      <div class="kb-chips">
        <span class="chip chip-indigo">${esc(k.jlptLevelTanos)}</span>
        <span class="chip chip-gray">${esc(String(k.strokeCount).split(",")[0])} stroke${String(k.strokeCount).split(",")[0] === "1" ? "" : "s"}</span>
      </div>
    </div>
    ${progressive ? `<div class="kb-steps">${kvg.paths.map((_, i) => stepSvg(kvg.paths, i)).join("")}</div>` : ""}
    <div class="kb-practice">${practice}</div>
  </div>`;
}

function build(level, progressive) {
  const list = kanjiData
    .filter((k) => k.jlptLevelTanos === level)
    .sort((a, b) => {
      const fa = parseInt(a.frequency, 10) || 99999;
      const fb = parseInt(b.frequency, 10) || 99999;
      return fa - fb || parseInt(a.strokeCount, 10) - parseInt(b.strokeCount, 10);
    });
  const levelNames = { N5: "Beginner", N4: "Elementary", N3: "Intermediate", N2: "Upper-intermediate", N1: "Advanced" };
  const totalStrokes = list.reduce((n, k) => n + (parseInt(k.strokeCount, 10) || 0), 0);
  const body = `
    ${coverPage({
      seriesLabel: "Free study series · kanji",
      titleJp: `日本語能力試験 ${level} 漢字`,
      titleEn: `JLPT ${level} Kanji Writing Practice`,
      subtitle: `All ${list.length} kanji of JLPT ${level} with ${progressive ? "step-by-step" : "numbered"} stroke order, readings, meanings, and practice squares - ordered by real-world frequency.`,
      chips: [
        ["kanji", String(list.length)],
        ["level", `${level} · ${levelNames[level]}`],
        ["strokes to master", totalStrokes.toLocaleString("en-US")],
      ],
      blurb:
        `Print as many copies as you like - this workbook is free for personal and classroom use. ` +
        `Pair it with animated stroke order, audio, quizzes and SRS flashcards at ${link("/kanji")}.`,
    })}
    ${docHeader(
      `JLPT ${level} Kanji Writing Practice`,
      `All ${list.length} JLPT ${level} kanji with ${progressive ? "step-by-step stroke order" : "numbered stroke order"}, readings, and practice squares - ordered by frequency.`
    )}
    <div class="intro">
      ${
        progressive
          ? `Follow the <b style="color:#4338ca">highlighted stroke</b> in each step, trace the gray kanji, then write it from memory.`
          : `Stroke order is numbered in <b style="color:#dc2626">red</b> at each stroke's starting point. Trace the gray kanji, then write from memory.`
      }
      <b>音</b> on'yomi readings are shown in katakana, <b>訓</b> kun'yomi readings in hiragana.
      Interactive version with animations, audio &amp; SRS: ${link("/kanji")}
    </div>
    ${list.map((k, i) => kanjiBlock(k, progressive, i + 1)).join("")}
    ${creditsBlock([CREDITS.hanabira, CREDITS.kanjidic, CREDITS.kanjivg, CREDITS.tanos, CREDITS.ccBySa])}
  `;
  return htmlShell({ title: `Hanabira JLPT ${level} Kanji Writing Practice`, css: CSS, body });
}

module.exports = {
  // N5/N4 get per-stroke step diagrams; N3–N1 use a single numbered diagram
  // to keep file sizes reasonable (step diagrams grow O(strokes²) per kanji).
  docs: ["N5", "N4", "N3", "N2", "N1"].map((level) => {
    const progressive = level === "N5" || level === "N4";
    return {
      id: `kanji-${level.toLowerCase()}`,
      outFile: `hanabira_jlpt_${level.toLowerCase()}_kanji_writing.pdf`,
      license: "CC BY-SA 4.0",
      html: () => build(level, progressive),
    };
  }),
};
