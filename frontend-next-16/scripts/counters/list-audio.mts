// Every counters clip: each cell, each question form, and every date 1-31
// (the "today" line). Speaks kana only, so TTS never guesses a reading.
// Usage (from prod/frontend-next-16):
//   npx tsx scripts/counters/list-audio.mts > scripts/counters/audio.json
//   ../../.env/bin/python3 scripts/counters/generate-audio.py
import { ALL_COUNTERS, clipId, dayClip, dayKana } from "../../src/features/counters/counters";

const rows = [
  ...ALL_COUNTERS.flatMap((c) => [
    ...c.cells.map((x) => ({ id: clipId(c.id, x.n), text: x.kana })),
    { id: clipId(c.id, "q"), text: c.question.kana },
  ]),
  ...Array.from({ length: 31 }, (_, i) => ({ id: dayClip(i + 1), text: dayKana(i + 1) })),
];
console.log(JSON.stringify(rows, null, 1));
