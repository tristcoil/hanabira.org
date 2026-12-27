// Dumps every spoken Japanese line from the conversation scenarios into a
// JSON manifest for the batch script (generate-audio.py). Narration
// nodes are English-only stage direction and are skipped. Survival-toolkit
// phrases are exported too, under the pseudo-register "toolkit". Japanese
// lines carry their speaker's edge-tts voice (toolkit: the learner's).
//
// Usage: npx tsx scripts/conversations/export-audio-manifest.ts [out.json]

import fs from "fs";
import { conversationScenarios } from "../../src/data/conversations";
import { stripFurigana, RegisterLevel } from "../../src/data/conversations/types";

interface ManifestEntry {
  slug: string;
  register: string; // RegisterLevel | "toolkit"
  nodeId: string;
  text: string;
  /** edge-tts voice; entries without one are voiced by gTTS. */
  voice?: string;
}

// Google's Japanese TTS voice mangles Latin brand names (reads them as
// English words or letter soup), so substitute katakana readings before
// synthesis. Display text is unaffected - this is TTS-only.
const TTS_READINGS: [RegExp, string][] = [
  [/Welcome Suica/g, "ウェルカムスイカ"],
  [/ICOCA/g, "イコカ"],
  [/PASMO/g, "パスモ"],
  [/Suica/g, "スイカ"],
  [/Ponta/g, "ポンタ"],
  [/JR/g, "ジェイアール"],
  [/[OＯ][KＫ]/g, "オーケー"],
  // 刃文 is misread as はぶん, and a kana はもん after a comma is voiced as the particle わ
  [/刃文/g, "ハモン"],
  // 額 (picture frame) is voiced as ひたい, forehead
  [/額に入れ/g, "がくに入れ"],
];

// Kanji the neural voices read the wrong way for the scene (heard back with
// whisper): 温め as ぬくめ, 何時 as いつ, 鶏 as にわとり, 柄 as え. These are voiced from
// the line's own [reading] instead. Display text is unaffected. Compounds that
// contain a listed kanji (初摺, 手摺…) must be listed whole, or the bare kanji
// would swallow the compound's reading.
const VOICE_FROM_READING = ["温", "何時", "何線", "鶏", "敬語", "居合刀", "柄", "初摺", "後摺", "手摺", "摺師", "彫師", "摺", "褪"];
const READING_RUN = new RegExp(`(${VOICE_FROM_READING.join("|")})\\[([^\\]]+)\\]`, "g");

function ttsText(jp: string): string {
  let text = stripFurigana(jp.replace(READING_RUN, "$2"));
  for (const [pattern, reading] of TTS_READINGS) text = text.replace(pattern, reading);
  return text;
}

// Toolkit phrases use 〜 as a slot marker; voice it the way teachers read it
// aloud (なになに), and turn the ／ alternative separator into a pause.
function toolkitTtsText(jp: string): string {
  return ttsText(jp).replace(/〜/g, "なになに").replace(/／/g, "。");
}

const entries: ManifestEntry[] = [];

const missingVoices: string[] = [];
for (const scenario of conversationScenarios) {
  const voiceOf = new Map(scenario.characters.map((c) => [c.id, c.voice]));
  const learnerVoice = scenario.characters.find((c) => c.isLearner)?.voice;
  for (const c of scenario.characters)
    if (!c.voice) missingVoices.push(`${scenario.slug}: no voice for ${c.id}`);
  for (const register of Object.keys(scenario.variants) as RegisterLevel[]) {
    for (const node of scenario.variants[register].nodes) {
      if (node.kind === "line") {
        entries.push({
          slug: scenario.slug,
          register,
          nodeId: node.id,
          text: ttsText(node.jp),
          voice: voiceOf.get(node.speaker),
        });
      }
    }
  }
  scenario.survivalToolkit.forEach((phrase, i) => {
    entries.push({
      slug: scenario.slug,
      register: "toolkit",
      nodeId: `tk${i}`,
      text: toolkitTtsText(phrase.jp),
      voice: learnerVoice,
    });
  });
}
if (missingVoices.length) {
  console.error(missingVoices.join("\n"));
  process.exit(1);
}

const out = process.argv[2] || "conversation-audio-manifest.json";
fs.writeFileSync(out, JSON.stringify(entries, null, 1));
console.log(`${entries.length} lines -> ${out}`);
