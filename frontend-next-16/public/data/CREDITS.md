# Data files - sources and licenses

- `vocab-meta/JLPT_N*.json` - part of speech, frequency rank and pitch accent
  for the quick-vocab lists; each file names its sources in `sources`:
  JMdict (EDRDG, CC BY-SA 4.0), hermitdave/FrequencyWords 2016
  ja_50k (CC BY-SA 4.0), and Kanjium pitch-accent data (CC BY-SA 4.0,
  see `prod/backend/dictionary/pitch/CREDITS.md`). Shared under CC BY-SA 4.0.
- `vocabulary/` - cached word entries: Tanos JLPT word lists
  (https://www.tanos.co.uk/jlpt/, CC BY), JMdict (EDRDG, CC BY-SA 4.0), and
  Hanabira's own example sentences.
