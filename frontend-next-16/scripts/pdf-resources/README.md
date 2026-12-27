# PDF resource generator

Renders the branded, printable study PDFs served at `/resources` (files in
`public/downloads/pdf/`) from the repo's own data:

| id | output | data source | license |
|---|---|---|---|
| `kana` | `hanabira_kana_chart.pdf` | `src/data/kana.ts` | CC BY 4.0 |
| `kanji-n5` … `kanji-n1` | `hanabira_jlpt_nX_kanji_writing.pdf` | `src/data/kanjiDataComplete.json` (KANJIDIC2) + `prod/backend/dictionary/kvg-kanji/` (KanjiVG) | CC BY-SA 4.0 |
| `vocab-n5` … `vocab-n1` | `hanabira_jlpt_nX_vocabulary.pdf` | `prod/backend/express/seeding_scripts/json_data/` (Tanos lists + in-house definitions/examples) | CC BY 4.0 |
| `grammar-poster` | `hanabira_japanese_grammar_poster_a2.pdf` | `prod/backend/flask/data/grammar_semantic_categories.json` | CC BY 4.0 |
| `verbs` | `hanabira_verb_conjugation_cheat_sheet.pdf` | authored in `verbs.js` | CC BY 4.0 |

N5/N4 kanji sheets show step-by-step stroke diagrams; N3–N1 use a single
numbered diagram (step diagrams grow O(strokes²) per kanji and made those
files enormous). Practice-square guide crosses must stay dashed borders, not
CSS gradients - chromium prints gradients as thousands of tiny raster
XObjects (a 56 MB N1 PDF taught us this).

## Run

Requires `playwright-core` resolvable and a chromium binary (auto-detected
from `~/.cache/ms-playwright`, or set `CHROME_BIN`):

```bash
npm i -D playwright-core   # or point NODE_PATH at a dir that has it
node generate.js           # all documents
node generate.js kana kanji-n5   # by id (prefix match works: "kanji")
```

Regenerate after editing any source data above. Each PDF embeds the
attribution its sources require (EDRDG/KANJIDIC2, KanjiVG, Tanos) - keep the
credits blocks intact when changing layouts.
