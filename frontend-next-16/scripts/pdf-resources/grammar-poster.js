// A2 wall poster: every grammar point on the site, grouped into the 34
// hand-curated semantic categories from flask/data/grammar_semantic_categories.json.

const fs = require("fs");
const path = require("path");
const { REPO_ROOT, esc, link, LOGO_SVG, brandLockup, htmlShell } = require("./lib");

function loadCategories() {
  const raw = JSON.parse(
    fs.readFileSync(
      path.join(REPO_ROOT, "prod", "backend", "flask", "data", "grammar_semantic_categories.json"),
      "utf8"
    )
  );
  const groups = new Map();
  for (const [title, cats] of Object.entries(raw.categories)) {
    const primary = cats[0] || "Other";
    if (!groups.has(primary)) groups.set(primary, []);
    groups.get(primary).push(title);
  }
  for (const points of groups.values()) points.sort((a, b) => a.localeCompare(b, "ja"));
  // Largest families first - reads better on a poster.
  return [...groups.entries()].sort((a, b) => b[1].length - a[1].length);
}

const TINTS = [
  { bg: "#eef2ff", fg: "#4338ca" }, // indigo
  { bg: "#f0fdf4", fg: "#15803d" }, // green
  { bg: "#fff7ed", fg: "#c2410c" }, // orange
  { bg: "#faf5ff", fg: "#7e22ce" }, // purple
  { bg: "#fefce8", fg: "#a16207" }, // yellow
  { bg: "#eff6ff", fg: "#1d4ed8" }, // blue
];

const CSS = `
  @page { margin: 0; }
  body { width: 420mm; height: 594mm; padding: 10mm 12mm; display: flex; flex-direction: column; }
  .poster-header { display: flex; justify-content: space-between; align-items: center; padding-bottom: 4mm; margin-bottom: 5mm; position: relative; }
  .poster-rule { position: relative; height: 1.4mm; margin-bottom: 5mm; }
  .poster-rule .a { position: absolute; left: 0; top: 0; width: 120mm; height: 1.4mm; background: #4f46e5; border-radius: 1mm; }
  .poster-rule .b { position: absolute; left: 122mm; top: 0; width: 18mm; height: 1.4mm; background: #ec8fb0; border-radius: 1mm; }
  .poster-rule .c { position: absolute; left: 0; top: 0.5mm; right: 0; height: 0.4mm; background: #e4e5ef; z-index: -1; }
  .poster-header h1 { font-family: "IBM Plex Serif"; font-size: 36pt; font-weight: 600; color: #1c2130; letter-spacing: -0.5pt; }
  .poster-header .sub { font-size: 12pt; color: #6b7280; margin-top: 2.5mm; }
  
  .columns { columns: 7; column-gap: 4mm; column-fill: auto; flex: 1; overflow: hidden; }
  .cat { break-inside: avoid; margin-bottom: 3mm; border: 0.4pt solid #e4e5ef; border-radius: 2mm; overflow: hidden; }
  .cat-head { padding: 1.3mm 2mm; font-size: 8pt; font-weight: 600; display: flex; justify-content: space-between; letter-spacing: 0.2px; }
  .cat-head .n { font-weight: 400; opacity: 0.75; }
  .cat-points { padding: 1mm 2mm 1.5mm; }
  .pt { font-size: 5.6pt; line-height: 1.45; color: #3d4354; }
  .poster-footer { border-top: 0.4pt solid #e4e5ef; margin-top: 3mm; padding-top: 2.5mm; display: flex; justify-content: space-between; align-items: center; font-size: 8.5pt; color: #6b7280; }
  .poster-footer b { color: #4f46e5; }
  .poster-footer a { font-size: 8.5pt; }
`;

function build() {
  const groups = loadCategories();
  const total = groups.reduce((n, [, pts]) => n + pts.length, 0);
  const cards = groups
    .map(([cat, points], i) => {
      const tint = TINTS[i % TINTS.length];
      return `<div class="cat">
        <div class="cat-head" style="background:${tint.bg};color:${tint.fg}">
          <span>${esc(cat)}</span><span class="n">${points.length}</span>
        </div>
        <div class="cat-points">${points.map((p) => `<div class="pt jp">${esc(p)}</div>`).join("")}</div>
      </div>`;
    })
    .join("");
  const body = `
    <div class="poster-header">
      <div>
        <h1>The Japanese Grammar Landscape</h1>
        <div class="sub">All ${total} grammar points from JLPT N5 to N1, organized into ${groups.length} semantic families</div>
      </div>
      ${brandLockup("lg")}
    </div>
    <div class="poster-rule"><span class="c"></span><span class="a"></span><span class="b"></span></div>
    <div class="columns">${cards}</div>
    <div class="poster-footer">
      <span>Free lessons for every point - meanings, formation, examples with furigana: ${link("/japanese/grammarlist")}</span>
      <span>© hanabira.org · CC BY 4.0 - print &amp; share freely</span>
    </div>
  `;
  return htmlShell({ title: "The Japanese Grammar Landscape - hanabira.org", css: CSS, body });
}

module.exports = {
  docs: [
    {
      id: "grammar-poster",
      outFile: "hanabira_japanese_grammar_poster_a2.pdf",
      license: "CC BY 4.0",
      html: build,
      pdfOptions: {
        format: undefined,
        width: "420mm",
        height: "594mm",
        margin: { top: 0, bottom: 0, left: 0, right: 0 },
        displayHeaderFooter: false,
        pageRanges: "1",
      },
    },
  ],
};
