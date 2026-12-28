// Shared design system for the hanabira PDF resource generator.
// Renders HTML to PDF via playwright-core + the locally cached chromium.
// See README.md in this directory for how to run.
//
// Typography: IBM Plex Serif for display, IBM Plex Sans for body/labels,
// Noto Serif CJK JP (Mincho) for Japanese specimen glyphs, Noto Sans CJK JP
// for Japanese running text. All installed system fonts - no webfonts.

const fs = require("fs");
const os = require("os");
const path = require("path");

const REPO_ROOT = path.resolve(__dirname, "..", "..", "..", "..");
const OUT_DIR = path.join(REPO_ROOT, "prod", "frontend-next", "public", "downloads", "pdf");

function resolveChromium() {
  if (process.env.CHROME_BIN) return process.env.CHROME_BIN;
  const cache = path.join(os.homedir(), ".cache", "ms-playwright");
  try {
    for (const dir of fs.readdirSync(cache).sort().reverse()) {
      if (!dir.startsWith("chromium-")) continue;
      for (const sub of ["chrome-linux64/chrome", "chrome-linux/chrome"]) {
        const bin = path.join(cache, dir, sub);
        if (fs.existsSync(bin)) return bin;
      }
    }
  } catch {}
  for (const bin of ["/usr/bin/chromium", "/usr/bin/chromium-browser", "/usr/bin/google-chrome"]) {
    if (fs.existsSync(bin)) return bin;
  }
  throw new Error("No chromium found. Set CHROME_BIN or install playwright chromium.");
}

function esc(s) {
  return String(s ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

const SITE = "https://hanabira.org";

// Clickable link - chromium print-to-PDF turns <a href> into real PDF link
// annotations (body content only; header/footer templates stay non-clickable).
function link(pathOrUrl, label) {
  const url = pathOrUrl.startsWith("http") ? pathOrUrl : SITE + pathOrUrl;
  return `<a href="${url}">${esc(label || url.replace("https://", ""))}</a>`;
}

// Brand palette - solid colors only: chromium prints CSS gradients as
// thousands of tiny raster XObjects (see README).
const INK = "#1c2130";
const INDIGO = "#4f46e5";       // functional accent (matches the site design system)
const INDIGO_DEEP = "#3730a3";
const BRAND_BLUE = "#3B52A4";   // logo kanji blue
const BRAND_SOFT = "#A3B1D6";   // logo circle border
const BRAND_TINT = "#eef1f9";

// Official hanabira mark - 花 kanji in a circle, kept verbatim-faithful to
// public/hanabira-icon.svg (same geometry, colors, and weight), inlined as
// vector so it stays crisp in print at any size.
const LOGO_SVG = (size = 14) => `<svg width="${size}" height="${size}" viewBox="0 0 512 512" style="vertical-align:-${Math.round(size * 0.16)}px">
  <circle cx="256" cy="256" r="240" fill="${BRAND_SOFT}"/>
  <circle cx="256" cy="256" r="222" fill="white"/>
  <text x="256" y="268" text-anchor="middle" dominant-baseline="central"
    font-family="'Noto Sans CJK JP','Noto Sans JP',sans-serif" font-weight="700"
    font-size="260" fill="${BRAND_BLUE}">花</text>
</svg>`;

// Single drifting petal, used as a decorative accent on covers - tinted with
// the logo's periwinkle so decoration stays inside the brand palette.
const PETAL_SVG = (size, rotate = 0, opacity = 1) =>
  `<svg width="${size}" height="${size}" viewBox="0 0 24 24" style="opacity:${opacity}">
    <ellipse cx="12" cy="12" rx="4.2" ry="7.5" fill="${BRAND_SOFT}" transform="rotate(${rotate} 12 12)"/>
  </svg>`;

// Brand lockup: mark + wordmark + Japanese name.
function brandLockup(size = "md") {
  const dims = size === "lg" ? { fl: 26, word: "15pt", jp: "8.5pt" } : { fl: 17, word: "10.5pt", jp: "6.5pt" };
  return `<a href="${SITE}" style="display:flex; align-items:center; gap:${size === "lg" ? 8 : 6}px; white-space:nowrap; text-decoration:none;">
    ${LOGO_SVG(dims.fl)}
    <div style="line-height:1.15;">
      <div style="font-family:'IBM Plex Sans'; font-weight:600; font-size:${dims.word}; color:${BRAND_BLUE}; letter-spacing:0.2px;">hanabira<span style="color:${BRAND_SOFT}">.org</span></div>
      <div class="jp" style="font-size:${dims.jp}; color:#8b90a0; letter-spacing:2px; font-weight:400;">花びら · 日本語学習</div>
    </div>
  </a>`;
}

// Signature divider: indigo rule with a petal-pink cap on the left.
const TWIN_RULE = (mt = 8, mb = 14) => `<div style="position:relative; margin:${mt}px 0 ${mb}px; height:3px;">
  <div style="position:absolute; inset:0; top:1px; height:1px; background:#e4e5ef;"></div>
  <div style="position:absolute; left:0; top:0; width:34mm; height:3px; background:${BRAND_BLUE}; border-radius:2px;"></div>
  <div style="position:absolute; left:35mm; top:0; width:7mm; height:3px; background:${BRAND_SOFT}; border-radius:2px;"></div>
</div>`;

const BASE_CSS = `
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    font-family: "IBM Plex Sans", "Noto Sans", "Noto Sans CJK JP", sans-serif;
    color: ${INK};
    font-size: 10pt;
    -webkit-print-color-adjust: exact;
  }
  a { color: ${BRAND_BLUE}; text-decoration: none; font-weight: 600; }
  .jp  { font-family: "Noto Sans CJK JP", sans-serif; }
  .jps { font-family: "Noto Serif CJK JP", serif; }
  .display { font-family: "IBM Plex Serif", "Noto Serif CJK JP", serif; }
  .mono { font-family: "IBM Plex Mono", monospace; }

  .doc-header { display: flex; justify-content: space-between; align-items: flex-end; }
  .doc-header h1 { font-family: "IBM Plex Serif"; font-weight: 600; font-size: 19pt; color: ${INK}; letter-spacing: -0.2px; }
  .doc-header .subtitle { font-size: 8.5pt; color: #6b7280; margin-top: 3px; max-width: 128mm; line-height: 1.45; }

  .credits {
    break-inside: avoid; margin-top: 18px; padding: 10px 14px;
    background: #fafafc; border: 0.6pt solid #e4e5ef; border-left: 3px solid ${BRAND_SOFT};
    border-radius: 6px; font-size: 7pt; color: #7b8194; line-height: 1.55;
  }
  .credits b { color: #4b5163; font-weight: 600; }

  .chip {
    display: inline-block; padding: 1.5px 8px; border-radius: 999px;
    font-size: 7pt; font-weight: 600; letter-spacing: 0.3px;
  }
  .chip-indigo { background: #eef0fe; color: ${INDIGO_DEEP}; }
  .chip-blue   { background: #eff6ff; color: #1d4ed8; }
  .chip-green  { background: #f0fdf4; color: #15803d; }
  .chip-orange { background: #fff7ed; color: #c2410c; }
  .chip-purple { background: #faf5ff; color: #7e22ce; }
  .chip-yellow { background: #fefce8; color: #a16207; }
  .chip-brand  { background: ${BRAND_TINT}; color: ${BRAND_BLUE}; }
  .chip-gray   { background: #f2f3f7; color: #5b6172; }

  .section-title {
    font-family: "IBM Plex Serif"; font-weight: 600; font-size: 12.5pt; color: ${INK};
    display: flex; align-items: center; gap: 6px; margin: 14px 0 6px;
  }
`;

function docHeader(title, subtitle) {
  return `<div class="doc-header">
    <div>
      <h1>${esc(title)}</h1>
      ${subtitle ? `<div class="subtitle">${esc(subtitle)}</div>` : ""}
    </div>
    ${brandLockup()}
  </div>${TWIN_RULE()}`;
}

// Full-page cover for the multi-page study books. Ends with a page break.
function coverPage({ seriesLabel, titleEn, titleJp, subtitle, chips = [], blurb }) {
  const chipHtml = chips
    .map(
      ([label, value]) => `<div style="text-align:center; padding: 8px 16px; border: 0.6pt solid #e4e5ef; border-radius: 10px; background:#fbfbfd; min-width: 26mm;">
        <div style="font-family:'IBM Plex Serif'; font-weight:600; font-size:14pt; color:${BRAND_BLUE};">${esc(value)}</div>
        <div style="font-size:7pt; color:#8b90a0; letter-spacing:1.2px; text-transform:uppercase; margin-top:2px;">${esc(label)}</div>
      </div>`
    )
    .join("");
  return `<div style="height: 262mm; display:flex; flex-direction:column; page-break-after: always;">
    <div style="display:flex; justify-content:space-between; align-items:center;">
      ${brandLockup()}
      <span class="chip chip-brand">${esc(seriesLabel)}</span>
    </div>
    ${TWIN_RULE(10, 0)}
    <div style="flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center;">
      <div style="position:relative; margin-bottom: 10mm;">
        ${LOGO_SVG(96)}
        <div style="position:absolute; left:-17mm; top:4mm;">${PETAL_SVG(26, -35, 0.45)}</div>
        <div style="position:absolute; right:-19mm; top:12mm;">${PETAL_SVG(20, 40, 0.3)}</div>
        <div style="position:absolute; right:-13mm; bottom:-6mm;">${PETAL_SVG(15, 75, 0.5)}</div>
      </div>
      ${titleJp ? `<div class="jps" style="font-size:15pt; color:#8b90a0; letter-spacing:6px; margin-bottom: 5mm;">${esc(titleJp)}</div>` : ""}
      <h1 style="font-family:'IBM Plex Serif'; font-weight:600; font-size:34pt; color:${INK}; letter-spacing:-0.5px; line-height:1.15; max-width: 150mm;">${esc(titleEn)}</h1>
      <div style="font-size:10.5pt; color:#6b7280; margin-top: 6mm; max-width: 120mm; line-height:1.6;">${esc(subtitle)}</div>
      <div style="display:flex; gap: 5mm; margin-top: 12mm; justify-content:center;">${chipHtml}</div>
    </div>
    <div>
      ${TWIN_RULE(0, 10)}
      <div style="display:flex; justify-content:space-between; align-items:flex-end;">
        <div style="font-size:8pt; color:#7b8194; line-height:1.6; max-width: 120mm;">${blurb}</div>
        <div style="text-align:right; font-size:8pt; color:#7b8194; line-height:1.6;">
          <a href="${SITE}" style="font-family:'IBM Plex Sans'; font-weight:600; color:${BRAND_BLUE}; font-size:9pt;">hanabira.org</a><br/>
          free &amp; open-source Japanese learning
        </div>
      </div>
    </div>
  </div>`;
}

// Attribution blocks. Every generated PDF embeds the credits that its data
// sources require - do not remove lines when adding new documents.
const CREDITS = {
  hanabira:
    `Made with ${LOGO_SVG(9)} by ${link("/", "hanabira.org")} - free &amp; open-source Japanese learning: ` +
    `structured lessons, SRS flashcards, YouTube immersion, kanji &amp; grammar tools. Teachers and learners: print and share freely.`,
  ccBy: `License: <b>CC BY 4.0</b> - share and adapt with attribution to hanabira.org.`,
  ccBySa: `License: <b>CC BY-SA 4.0</b> - share and adapt with attribution to hanabira.org, under the same license.`,
  kanjidic:
    `Kanji readings and meanings from <b>KANJIDIC2</b>, © Electronic Dictionary Research and Development Group (EDRDG), ` +
    `used in conformance with the Group's licence (CC BY-SA 4.0) - edrdg.org.`,
  kanjivg:
    `Stroke order diagrams from <b>KanjiVG</b>, © Ulrich Apel, CC BY-SA 3.0 - kanjivg.tagaini.net.`,
  tanos: `JLPT level lists based on <b>Jonathan Waller's JLPT Resources</b> (tanos.co.uk), CC BY.`,
  inHouse: `Definitions and example sentences are original hanabira.org content.`,
};

function creditsBlock(lines) {
  return `<div class="credits">${lines.join("<br/>")}</div>`;
}

function footerTemplate(licenseLabel) {
  return `<div style="width:100%; font-size:6.5pt; color:#a3a7b5; padding:0 12mm; display:flex; justify-content:space-between; align-items:center; font-family:'IBM Plex Sans', sans-serif;">
    <span>${LOGO_SVG(8)}&nbsp; <span style="color:#6d7386; font-weight:600;">hanabira.org</span>&nbsp; · free &amp; open-source Japanese learning · ${licenseLabel}</span>
    <span style="font-family:'IBM Plex Mono', monospace;"><span class="pageNumber"></span> / <span class="totalPages"></span></span>
  </div>`;
}

function htmlShell({ title, css = "", body }) {
  return `<!DOCTYPE html><html><head><meta charset="utf-8"><title>${esc(title)}</title>
    <style>${BASE_CSS}${css}</style></head><body>${body}</body></html>`;
}

async function withBrowser(fn) {
  const { chromium } = require("playwright-core");
  const browser = await chromium.launch({ executablePath: resolveChromium(), headless: true });
  try {
    return await fn(browser);
  } finally {
    await browser.close();
  }
}

async function renderPdf(browser, { html, outFile, license = "CC BY 4.0", pdfOptions = {} }) {
  const page = await browser.newPage();
  try {
    await page.setContent(html, { waitUntil: "networkidle" });
    fs.mkdirSync(OUT_DIR, { recursive: true });
    const outPath = path.join(OUT_DIR, outFile);
    await page.pdf({
      path: outPath,
      format: "A4",
      printBackground: true,
      displayHeaderFooter: true,
      headerTemplate: "<span></span>",
      footerTemplate: footerTemplate(license),
      margin: { top: "12mm", bottom: "16mm", left: "12mm", right: "12mm" },
      ...pdfOptions,
    });
    const kb = Math.round(fs.statSync(outPath).size / 1024);
    console.log(`  ✓ ${outFile} (${kb} KB)`);
    return outPath;
  } finally {
    await page.close();
  }
}

module.exports = {
  REPO_ROOT,
  OUT_DIR,
  INK,
  INDIGO,
  INDIGO_DEEP,
  BRAND_BLUE,
  BRAND_SOFT,
  BRAND_TINT,
  esc,
  link,
  LOGO_SVG,
  PETAL_SVG,
  brandLockup,
  TWIN_RULE,
  docHeader,
  coverPage,
  CREDITS,
  creditsBlock,
  htmlShell,
  withBrowser,
  renderPdf,
};
