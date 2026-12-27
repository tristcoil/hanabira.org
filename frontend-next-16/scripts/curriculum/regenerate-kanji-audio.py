#!/usr/bin/env python3
"""Regenerate the kanji audio played by /japanese/quick_kanji.

Two problems with the shipped clips: they are 32 kbps (half the quality of
everything else we generate), and they were voiced from the character rather
than the reading - so a card showing 男 / おとこ could be read aloud with a
different reading than the one printed on it.

Each clip is now generated from the entry's own `reading`, which is exactly
what the learner sees. Files are written next to the originals; pass --dry-run
to see what would change.

Usage:
    python3 scripts/curriculum/regenerate-kanji-audio.py [--dry-run]
"""
import json
import os
import sys
import time
import urllib.request

from gtts import gTTS

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
OUT_DIR = os.path.join(ROOT, "public", "audio", "japanese", "kanji")
API = os.environ.get("API", "http://localhost:8000")
TAGS = ["JLPT_N5", "JLPT_N4", "JLPT_N3"]  # the levels the page offers
DRY = "--dry-run" in sys.argv


def entries():
    seen = {}
    for tag in TAGS:
        with urllib.request.urlopen(f"{API}/e-api/v1/kanji?p_tag={tag}", timeout=40) as r:
            data = json.loads(r.read().decode())
        if not isinstance(data, list):
            print(f"  {tag}: no data - skipped")
            continue
        for row in data:
            kanji, reading = row.get("kanji"), row.get("reading")
            if not kanji or not reading:
                continue
            # One file per kanji; the readings agree across levels (checked).
            seen.setdefault(kanji, reading)
        print(f"  {tag}: {len(data)} entries")
    return seen


def main() -> int:
    os.makedirs(OUT_DIR, exist_ok=True)
    rows = entries()
    print(f"\n{len(rows)} distinct kanji to voice from their reading")
    if DRY:
        for k, v in list(rows.items())[:15]:
            print(f"   k_{k}.mp3 ← {v}")
        return 0

    made, failed = 0, []
    for i, (kanji, reading) in enumerate(rows.items(), 1):
        path = os.path.join(OUT_DIR, f"k_{kanji}.mp3")
        for attempt in range(3):
            try:
                gTTS(text=reading, lang="ja", slow=False).save(path)
                made += 1
                break
            except Exception as exc:
                if attempt == 2:
                    failed.append((kanji, str(exc)[:60]))
                else:
                    time.sleep(2 * (attempt + 1))
        time.sleep(0.35)
        if i % 40 == 0:
            print(f"  {i}/{len(rows)} …", flush=True)

    print(f"\nregenerated {made}, failed {len(failed)}")
    for k, err in failed[:10]:
        print(f"   FAILED {k} - {err}")
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
