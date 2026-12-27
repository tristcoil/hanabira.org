// Sanity-checks the conversation graphs: every `next` resolves, every
// referenced ending exists, both register variants expose identical node ids
// (required for live register switching), every ending is reachable, and
// every kanji in a Japanese line carries a kana-only [reading], and every
// Japanese grammar link with a title names a point in the JLPT grammar
// corpus (prod/backend/express/json_data/grammar_ja_JLPT_N*.json) and opens
// that point's page.
//
// Usage: npx tsx scripts/conversations/validate-graphs.ts

import fs from "fs";
import path from "path";
import { conversationScenarios } from "../../src/data/conversations";
import { RegisterLevel, jaGrammarPointHref } from "../../src/data/conversations/types";

let errors = 0;
const fail = (msg: string) => {
  errors++;
  console.error("FAIL:", msg);
};

// Bracket furigana: [reading] attaches to the kanji run right before it, so a
// kanji left outside a run (三ノ宮[さんのみや] skips 三) renders bare.
const KANJI = /[㐀-鿿々〇]/;
const KANJI_RUN = /([㐀-鿿々〇]+)\[([^\]]+)\]/g;
const KANA_ONLY = /^[ぁ-ゖァ-ヺー・]+$/;
function checkFurigana(where: string, jp: string) {
  for (const m of jp.matchAll(KANJI_RUN))
    if (!KANA_ONLY.test(m[2])) fail(`${where}: reading "${m[2]}" for ${m[1]} is not kana-only`);
  if (KANJI.test(jp.replace(KANJI_RUN, ""))) fail(`${where}: kanji without a [reading] in "${jp}"`);
}

// The Japanese grammar corpus the grammar-point pages are served from.
const GRAMMAR_DIR = path.join(__dirname, "../../../backend/express/json_data");
const JA_GRAMMAR_TITLES = new Set<string>();
for (const file of fs.readdirSync(GRAMMAR_DIR).filter((f) => /^grammar_ja_JLPT_N\d_\d+\.json$/.test(f))) {
  const rows = JSON.parse(fs.readFileSync(path.join(GRAMMAR_DIR, file), "utf8")) as { title?: string }[];
  for (const r of rows) if (r?.title) JA_GRAMMAR_TITLES.add(r.title);
}
if (JA_GRAMMAR_TITLES.size === 0) fail(`no Japanese grammar titles found in ${GRAMMAR_DIR}`);

for (const s of conversationScenarios) {
  for (const g of s.grammarLinks) {
    if (!g.title) continue;
    if (!JA_GRAMMAR_TITLES.has(g.title)) fail(`${s.slug}: grammar link "${g.label}" names "${g.title}", not in the grammar corpus`);
    else if (g.href !== jaGrammarPointHref(g.title)) fail(`${s.slug}: grammar link "${g.label}" does not open its grammar point page`);
  }
}

for (const s of conversationScenarios) {
  const registers = Object.keys(s.variants) as RegisterLevel[];
  const idSets = registers.map(
    (r) => new Set(s.variants[r].nodes.map((n) => n.id))
  );
  for (const id of idSets[0]) {
    if (!idSets.every((set) => set.has(id)))
      fail(`${s.slug}: node ${id} missing from some register variant`);
  }
  for (const set of idSets.slice(1)) {
    for (const id of set)
      if (!idSets[0].has(id))
        fail(`${s.slug}: node ${id} not present in all variants`);
  }

  const endingIds = new Set(s.endings.map((e) => e.id));
  for (const r of registers) {
    const g = s.variants[r];
    const byId = new Map(g.nodes.map((n) => [n.id, n]));
    if (!byId.has(g.start)) fail(`${s.slug}/${r}: start ${g.start} missing`);
    const seen = new Set(g.nodes.map((n) => n.id));
    if (seen.size !== g.nodes.length)
      fail(`${s.slug}/${r}: duplicate node ids`);

    const reachable = new Set<string>();
    const queue = [g.start];
    while (queue.length) {
      const id = queue.pop()!;
      if (reachable.has(id)) continue;
      reachable.add(id);
      const node = byId.get(id);
      if (!node) {
        fail(`${s.slug}/${r}: dangling reference to ${id}`);
        continue;
      }
      if (node.kind === "choice") queue.push(...node.options.map((o) => o.next));
      else if (node.kind !== "ending") queue.push(node.next);
      else if (!endingIds.has(node.endingId))
        fail(`${s.slug}/${r}: unknown endingId ${node.endingId}`);
    }
    for (const n of g.nodes)
      if (!reachable.has(n.id)) fail(`${s.slug}/${r}: unreachable node ${n.id}`);

    for (const n of g.nodes) {
      if (n.kind === "line") checkFurigana(`${s.slug}/${r}/${n.id}`, n.jp);
        if (n.kind === "choice") n.options.forEach((o, i) => checkFurigana(`${s.slug}/${r}/${n.id}[${i}]`, o.jp));
    }

    const reachedEndings = new Set(
      g.nodes
        .filter((n) => n.kind === "ending" && reachable.has(n.id))
        .map((n) => (n.kind === "ending" ? n.endingId : ""))
    );
    for (const e of s.endings) {
      if (e.type === "secret") continue; // awarded by upgrade, not a graph node
      if (!reachedEndings.has(e.id))
        fail(`${s.slug}/${r}: ending ${e.id} unreachable`);
    }
  }

  s.survivalToolkit.forEach((p, i) => checkFurigana(`${s.slug}/toolkit[${i}]`, p.jp));

  if (s.secretEnding) {
    if (!endingIds.has(s.secretEnding.endingId))
      fail(`${s.slug}: secretEnding ${s.secretEnding.endingId} not in endings`);
    if (!endingIds.has(s.secretEnding.upgradedFrom))
      fail(`${s.slug}: secretEnding upgradedFrom ${s.secretEnding.upgradedFrom} not in endings`);
  }
}

console.log(
  errors === 0
    ? `OK - ${conversationScenarios.length} scenarios validated`
    : `${errors} problems found`
);
process.exit(errors === 0 ? 0 : 1);
