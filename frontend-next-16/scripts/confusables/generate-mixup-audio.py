#!/usr/bin/env python3
"""Generate sentence audio for the Mix-ups word families (gTTS, AI audio).

Usage:
    npx tsx scripts/confusables/build-mixups.mts --list-sentences /tmp/mixup-sentences.json
    python3 scripts/confusables/generate-mixup-audio.py /tmp/mixup-sentences.json
    npx tsx scripts/confusables/build-mixups.mts      # records the clips in generated.json

Clips are content-addressed (the build names them from the sentence), so
editing a sentence simply produces a new clip; existing files are skipped.
`speak` differs from `text` only for 同形異音 groups, where the shared
spelling is handed to TTS as its reading (人気 → ひとけ) - otherwise TTS would
read every sentence with the same default reading.
"""
import json
import os
import sys
import time

from gtts import gTTS

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUBLIC = os.path.join(ROOT, "public")


def main() -> int:
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    rows = json.load(open(sys.argv[1], encoding="utf-8"))
    made, skipped, failed = 0, 0, []
    for row in rows:
        out = os.path.join(PUBLIC, row["path"].lstrip("/"))
        os.makedirs(os.path.dirname(out), exist_ok=True)
        if os.path.exists(out) and os.path.getsize(out) > 1000:
            skipped += 1
            continue
        for attempt in range(3):
            try:
                gTTS(text=row["speak"], lang="ja", slow=False).save(out)
                made += 1
                break
            except Exception as exc:  # network hiccup or rate limit
                if attempt == 2:
                    failed.append((row["text"], str(exc)[:60]))
                else:
                    time.sleep(2 * (attempt + 1))
    print(f"made {made}, skipped {skipped}, failed {len(failed)}")
    for text, err in failed:
        print(f"  ✗ {text}: {err}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
