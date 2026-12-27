#!/usr/bin/env python3
"""Make the speech clips small enough to ship inside the Docker images.

    shrink_audio.py SRC DST             write a smaller copy of the folder
    shrink_audio.py SRC --pack FILE.db  write all clips into one SQLite file

Runs during `docker compose build`; the original files are never changed.

- Clips above 32 kbit/s become 32 kbit/s mono MP3, without the silence at
  both ends.
- Clips already at 32 kbit/s or less are not encoded again: only whole MP3
  frames of silence are cut off the end, which costs no quality.
- A packed file holds identical clips once. One file also installs much
  faster than hundreds of thousands of tiny ones.
"""

import hashlib
import os
import re
import sqlite3
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor

TARGET_KBPS = 32
SILENCE = "-50dB"
KEEP_START = 0.04  # seconds of silence left before the first sound
KEEP_END = 0.12  # and after the last one

# MPEG-1 / MPEG-2 Layer III bitrates by header index
KBPS_V1 = (0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320)
KBPS_V2 = (0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160)
RATES = {3: (44100, 48000, 32000), 2: (22050, 24000, 16000), 0: (11025, 12000, 8000)}


def frames(data):
    """(start, length, seconds, kbps) of every MP3 frame; [] if not a clean MP3."""
    pos = 0
    if data[:3] == b"ID3" and len(data) > 10:
        size = 0
        for b in data[6:10]:
            size = size << 7 | b & 0x7F
        pos = 10 + size
    out = []
    while pos + 4 <= len(data):
        b1, b2 = data[pos + 1], data[pos + 2]
        version, layer = b1 >> 3 & 3, b1 >> 1 & 3
        rate_i, kbps_i = b2 >> 2 & 3, b2 >> 4
        if data[pos] != 0xFF or b1 >> 5 != 7 or layer != 1 or version == 1 or rate_i == 3 or kbps_i in (0, 15):
            break
        rate = RATES[version][rate_i]
        kbps = (KBPS_V1 if version == 3 else KBPS_V2)[kbps_i]
        samples = 1152 if version == 3 else 576
        length = samples // 8 * kbps * 1000 // rate + (b2 >> 1 & 1)
        out.append((pos, length, samples / rate, kbps))
        pos += length
    return out


def ffmpeg(args, data):
    return subprocess.run(["ffmpeg", "-hide_banner", "-nostdin", "-threads", "1", "-f", "mp3", "-i", "pipe:0", *args],
                          input=data, capture_output=True)


def encode(data):
    trim = f"silenceremove=start_periods=1:start_threshold={SILENCE}:start_silence="
    run = ffmpeg(["-af", f"{trim}{KEEP_START},areverse,{trim}{KEEP_END},areverse",
                  "-c:a", "libmp3lame", "-b:a", f"{TARGET_KBPS}k", "-ac", "1", "-ar", "24000",
                  "-map_metadata", "-1", "-write_xing", "0", "-id3v2_version", "0", "-f", "mp3", "pipe:1"], data)
    return run.stdout if run.returncode == 0 else b""


def cut_end(data, fr):
    total = sum(f[2] for f in fr)
    log = ffmpeg(["-af", f"silencedetect=noise={SILENCE}:d=0.05", "-f", "null", "-"], data).stderr.decode("utf8", "replace")
    starts = [float(x) for x in re.findall(r"silence_start: (-?[\d.]+)", log)]
    ends = [float(x) for x in re.findall(r"silence_end: (-?[\d.]+)", log)]
    # silence up to the end of the clip: the last one started and never really ended
    if not starts or starts[-1] <= 0 or (len(ends) == len(starts) and ends[-1] < total - 0.1):
        return data
    keep, t = len(fr), 0.0
    for i, f in enumerate(fr):
        t += f[2]
        if t >= starts[-1] + KEEP_END + 0.05:  # 0.05: decoder delay
            keep = i + 1
            break
    last = fr[keep - 1]
    return data[: last[0] + last[1]]


def shrink(data):
    fr = frames(data)
    if len(fr) < 5:
        return data
    new = encode(data) if max(f[3] for f in fr) > TARGET_KBPS else cut_end(data, fr)
    return new if 5 <= len(frames(new)) and len(new) < len(data) else data


def read(path):
    with open(path, "rb") as f:
        return f.read()


def clips(src):
    """Paths below src, sorted, so that every build gives the same result."""
    found = []
    for folder, _, names in os.walk(src):
        found += [os.path.relpath(os.path.join(folder, n), src) for n in names if n.endswith(".mp3")]
    return sorted(found)


def to_folder(src, dst, pool):
    def one(rel):
        data = read(os.path.join(src, rel))
        new = shrink(data)
        out = os.path.join(dst, rel)
        os.makedirs(os.path.dirname(out), exist_ok=True)
        with open(out, "wb") as f:
            f.write(new)
        return len(data), len(new)

    return list(pool.map(one, clips(src)))


def to_pack(src, db_file, pool):
    first, names = {}, []  # content hash -> (id, path), one entry per distinct clip
    for rel in clips(src):
        data = read(os.path.join(src, rel))
        if data:
            clip_id, _ = first.setdefault(hashlib.sha256(data).digest(), (len(first) + 1, rel))
            names.append((rel, clip_id, len(data)))
    db = sqlite3.connect(db_file)
    db.execute("PRAGMA page_size = 65536")  # small clips share a page, so little space is wasted
    db.execute("CREATE TABLE clip (id INTEGER PRIMARY KEY, mp3 BLOB NOT NULL)")
    db.execute("CREATE TABLE name (name TEXT PRIMARY KEY, clip INTEGER NOT NULL) WITHOUT ROWID")
    sizes = {}
    todo = list(first.values())
    for i in range(0, len(todo), 2000):
        batch = todo[i : i + 2000]
        for (clip_id, _), new in zip(batch, pool.map(lambda c: shrink(read(os.path.join(src, c[1]))), batch)):
            sizes[clip_id] = len(new)
            db.execute("INSERT INTO clip VALUES (?, ?)", (clip_id, new))
        print(f"  {min(i + 2000, len(todo))}/{len(todo)}", flush=True)
    db.executemany("INSERT INTO name VALUES (?, ?)", ((n, c) for n, c, _ in names))
    db.commit()
    db.close()
    return [(size, 0) for _, _, size in names] + [(0, s) for s in sizes.values()]


def main():
    src = sys.argv[1]
    with ThreadPoolExecutor(os.cpu_count()) as pool:
        if sys.argv[2] == "--pack":
            sizes = to_pack(src, sys.argv[3], pool)
        else:
            os.makedirs(sys.argv[2], exist_ok=True)
            sizes = to_folder(src, sys.argv[2], pool)
    old, new = (sum(s[i] for s in sizes) / 1e6 for i in (0, 1))
    print(f"{src}: {old:.0f} MB -> {new:.0f} MB")


if __name__ == "__main__":
    main()
