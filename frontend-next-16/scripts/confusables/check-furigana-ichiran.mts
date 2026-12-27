// Cross-check authored Mix-ups furigana against ichiran (needs ichiran on :5900).
//
//   npx tsx scripts/confusables/check-furigana-ichiran.mts
//
// build-mixups.mts proves every annotated reading EXISTS for its kanji
// (Kanjium / corpus / KANJIDIC2); it cannot prove the reading is the right one
// in context (花[か] would pass). ichiran segments the whole sentence and
// reads it in context, so any sentence whose kana differs from ours is listed
// for a human decision - ichiran has its own misreads, so a difference is a
// question, not a verdict.

import { SOUND_MIXUPS } from "../../src/data/mixups/sound";
import { kanaOf, stripRuby } from "../../src/features/mixups/ruby";

const ICHIRAN = "http://localhost:5900/i-api/v1/ichiran";
const toHira = (s: string) => s.replace(/[ァ-ヶ]/g, (c) => String.fromCharCode(c.charCodeAt(0) - 0x60));
// Compare sounds only: punctuation, spaces and the は/わ, へ/え particle spellings aside.
const norm = (s: string) => toHira(s).replace(/[\u200b-\u200d、。！？「」（）\s,.!?・ー]/g, ""); // ichiran marks particles with a zero-width non-joiner

type Info = { kana?: string | string[]; text?: string; alternative?: Info[] };

function tokenKana(info: Info): string {
  if (info.alternative?.length) return tokenKana(info.alternative[0]);
  const k = Array.isArray(info.kana) ? info.kana[0] : info.kana;
  return k ?? info.text ?? "";
}

async function ichiranKana(text: string): Promise<string> {
  const res = await fetch(ICHIRAN, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ text, format: "full" }),
  });
  if (!res.ok) throw new Error(`ichiran HTTP ${res.status}`);
  const json = (await res.json()) as { data: unknown[] };
  let out = "";
  for (const part of json.data) {
    if (typeof part === "string") {
      out += part;
      continue;
    }
    // [[ [ [romaji, info, alts], ... ], score ]]
    const best = (part as [[[string, Info, unknown][], number]])[0];
    for (const tok of best[0]) out += tokenKana(tok[1]);
  }
  return out;
}

const sentences = SOUND_MIXUPS.flatMap((g) =>
  g.members.flatMap((m) => (m.sentences ?? []).map((s) => ({ slug: g.slug, jp: s.jp })))
).filter((s) => /\[/.test(s.jp));

let diffs = 0;
const queue = [...sentences];
async function worker() {
  for (let s = queue.shift(); s; s = queue.shift()) {
    const plain = stripRuby(s.jp);
    const ours = kanaOf(s.jp);
    let theirs: string;
    try {
      theirs = await ichiranKana(plain);
    } catch (e) {
      console.log(`?  [${s.slug}] ${plain}: ${(e as Error).message}`);
      continue;
    }
    // は/へ as particles: ichiran spells them as written, so compare with both folded.
    const fold = (x: string) => norm(x).replace(/は/g, "わ").replace(/へ/g, "え");
    if (fold(ours) !== fold(theirs)) {
      diffs++;
      console.log(`≠  [${s.slug}] ${plain}\n     ours:    ${norm(ours)}\n     ichiran: ${norm(theirs)}`);
    }
  }
}
await Promise.all(Array.from({ length: 4 }, worker));
console.log(`${sentences.length} sentences checked, ${diffs} differ`);
