// Every verb-wheel clip, one per spoken kana form (the file is named after it).
// Usage (from prod/frontend-next-16):
//   npx tsx scripts/verb-wheel/list-audio.mts > scripts/verb-wheel/audio.json
//   ../../.env/bin/python3 scripts/verb-wheel/generate-audio.py
import { clipRows } from "../../src/features/verb-wheel/clips";

console.log(JSON.stringify(clipRows(), null, 1));
