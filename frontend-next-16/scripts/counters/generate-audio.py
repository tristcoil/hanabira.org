#!/usr/bin/env python3
"""Generate audio for the Japanese counters dial (gTTS).

Usage (from prod/frontend-next-16; gTTS lives in the repo's .env virtualenv):
    npx tsx scripts/counters/list-audio.mts > scripts/counters/audio.json
    ../../.env/bin/python3 scripts/counters/generate-audio.py

Writes public/audio/japanese/counters/<id>.mp3 for every row of audio.json.
The text is always kana, so the clip says exactly the reading on screen.
Existing files are skipped; after changing a reading, delete its clip so it
is regenerated. All site audio is AI-generated (TTS).
"""
import json
import os
import sys
import time

from gtts import gTTS

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
OUT_DIR = os.path.join(ROOT, "public", "audio", "japanese", "counters")
SOURCE = os.path.join(HERE, "audio.json")


def main() -> int:
    rows = json.load(open(SOURCE, encoding="utf-8"))
    os.makedirs(OUT_DIR, exist_ok=True)
    made, skipped, failed = 0, 0, []
    for row in rows:
        path = os.path.join(OUT_DIR, f"{row['id']}.mp3")
        if os.path.exists(path) and os.path.getsize(path) > 1000:
            skipped += 1
            continue
        for attempt in range(3):
            try:
                gTTS(text=row["text"], lang="ja", slow=False).save(path)
                made += 1
                break
            except Exception as exc:  # network hiccup or rate limit
                if attempt == 2:
                    failed.append((row["id"], str(exc)[:60]))
                else:
                    time.sleep(2 * (attempt + 1))
        time.sleep(0.3)
    print(f"made {made}, skipped {skipped}, failed {len(failed)}")
    for f in failed:
        print("  FAILED", *f)
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
