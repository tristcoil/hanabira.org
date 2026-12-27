#!/usr/bin/env node
// hanabira PDF resource generator - renders branded, printable study PDFs
// from the repo's own data files into public/downloads/pdf/.
//
// Usage: node generate.js [id ...]   (no args = all documents)
// See README.md for the playwright-core/chromium requirements.

const { withBrowser, renderPdf } = require("./lib");

const modules = ["./kana", "./kanji", "./vocab", "./grammar-poster", "./verbs", "./conversations"];

async function main() {
  const wanted = process.argv.slice(2);
  const docs = [];
  for (const m of modules) {
    try {
      docs.push(...require(m).docs);
    } catch (e) {
      if (e.code === "MODULE_NOT_FOUND" && e.message.includes(m)) continue; // builder not written yet
      throw e;
    }
  }
  const selected = wanted.length
    ? docs.filter((d) => wanted.some((w) => d.id === w || d.id.startsWith(w)))
    : docs;
  if (!selected.length) {
    console.error(`No documents matched [${wanted}]. Available: ${docs.map((d) => d.id).join(", ")}`);
    process.exit(1);
  }
  await withBrowser(async (browser) => {
    for (const doc of selected) {
      console.log(`Generating ${doc.id}…`);
      await renderPdf(browser, {
        html: doc.html(),
        outFile: doc.outFile,
        license: doc.license,
        pdfOptions: doc.pdfOptions,
      });
    }
  });
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
