#!/usr/bin/env python3
"""Batch-generate conversation line audio.

Reads the manifest produced by export-audio-manifest.ts and writes
public/audio/japanese/conversations/<slug>/<register>/<nodeId>.mp3.

Entries with a "voice" (each character's edge-tts voice, AI-generated) are
voiced by edge-tts and tracked in audio-state.json next to this script, so a
re-run re-voices exactly the lines whose text or voice changed. Entries without
one are voiced by gTTS and skipped when the file already exists.

Needs edge-tts >= 7.3.1 (7.2.8 gets HTTP 403 since Oct 2026); gtts only for
entries without a voice.

Usage:
  npx tsx scripts/conversations/export-audio-manifest.ts /tmp/manifest.json
  <python with edge-tts> scripts/conversations/generate-audio.py /tmp/manifest.json
"""

import asyncio
import json
import os
import sys
import time

HERE = os.path.dirname(os.path.abspath(__file__))
STATE_PATH = os.path.join(HERE, "audio-state.json")
PUBLIC_AUDIO = os.path.join(os.path.dirname(os.path.dirname(HERE)), "public", "audio")
out_root_for = lambda lang: os.path.join(PUBLIC_AUDIO, "japanese", "conversations")


async def edge_voice(text, path, voice):
    import edge_tts

    tmp = path + ".part"
    await edge_tts.Communicate(text, voice).save(tmp)
    if os.path.getsize(tmp) < 1000:
        os.remove(tmp)
        raise RuntimeError("edge-tts returned an empty clip")
    os.replace(tmp, path)


def main():
    with open(sys.argv[1], encoding="utf-8") as f:
        entries = json.load(f)
    state = json.load(open(STATE_PATH, encoding="utf-8")) if os.path.exists(STATE_PATH) else {}

    made, skipped, failed = 0, 0, []
    for i, e in enumerate(entries):
        out_dir = os.path.join(out_root_for(e.get("lang")), e["slug"], e["register"])
        os.makedirs(out_dir, exist_ok=True)
        out_path = os.path.join(out_dir, f"{e['nodeId']}.mp3")
        rel = os.path.relpath(out_path, PUBLIC_AUDIO)
        voice = e.get("voice")
        try:
            if voice:
                wanted = {"text": e["text"], "voice": voice}
                if os.path.exists(out_path) and state.get(rel) == wanted:
                    skipped += 1
                    continue
                for attempt in range(3):
                    try:
                        asyncio.run(edge_voice(e["text"], out_path, voice))
                        break
                    except Exception:  # noqa: BLE001
                        if attempt == 2:
                            raise
                        time.sleep(2)
                state[rel] = wanted
            else:
                if os.path.exists(out_path):
                    skipped += 1
                    continue
                from gtts import gTTS

                gTTS(e["text"], lang="ja").save(out_path)
                time.sleep(0.4)  # be gentle with the endpoint
            made += 1
        except Exception as exc:  # noqa: BLE001
            failed.append((e["slug"], e["register"], e["nodeId"], str(exc)))
        if (i + 1) % 20 == 0:
            print(f"{i + 1}/{len(entries)}…", flush=True)
            json.dump(dict(sorted(state.items())), open(STATE_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)

    json.dump(dict(sorted(state.items())), open(STATE_PATH, "w", encoding="utf-8"), ensure_ascii=False, indent=1)
    print(f"done: {made} generated, {skipped} skipped, {len(failed)} failed")
    for f_ in failed:
        print("FAILED:", *f_)


if __name__ == "__main__":
    main()
