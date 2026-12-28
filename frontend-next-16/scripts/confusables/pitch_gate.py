#!/usr/bin/env python3
"""F0 gate for Mix-ups pitch-listening clips (docs/CONFUSABLES_PLAN.md §8).

A "箸 or 橋 - which did you hear?" question is only honest if the AI-generated
clip actually carries the right pitch. For every `pitch:` clip in the sentence
list this script:
  1. decodes it with ffmpeg (16 kHz mono),
  2. tracks F0 by normalised autocorrelation (numpy only), median-filtered
     against octave jumps,
  3. splits the spoken span into equal mora slots (word morae + が for nouns),
  4. checks every rise/fall the Kanjium pattern predicts (橋が L-H-L,
     箸が H-L-L, 端が L-H-H) against the measured slot medians.
Clips that fail are recorded as failed and never shipped.

Usage:
    npx tsx scripts/confusables/build-mixups.mts --list-sentences /tmp/mixup-sentences.json
    python3 scripts/confusables/generate-mixup-audio.py /tmp/mixup-sentences.json
    python3 scripts/confusables/pitch_gate.py /tmp/mixup-sentences.json
    npx tsx scripts/confusables/build-mixups.mts        # ships the clips that passed

Equal mora slots are crude (mora durations vary), so the gate is deliberately
strict: a wrong verdict costs a clip, never a wrong lesson.
"""
import json
import os
import re
import subprocess
import sys

import numpy as np

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
PUBLIC = os.path.join(ROOT, "public")
GENERATED = os.path.join(ROOT, "src", "data", "mixups", "generated.json")
OUT = os.path.join(ROOT, "src", "data", "mixups", "pitch-gate.json")

SR = 16000
SMALL = set("ゃゅょぁぃぅぇぉャュョァィゥェォ")
MIN_STEP = 0.6  # semitones a predicted rise/fall must show
MAX_SAG = 2.0  # semitones a predicted high-high step may fall (natural declination) -
#               without this, 端が (L-H-H) passed while falling 6 st on が, which is 橋's shape


def morae(kana):
    return sum(1 for c in kana if c not in SMALL)


def decode(path):
    raw = subprocess.run(
        ["ffmpeg", "-v", "error", "-i", path, "-ac", "1", "-ar", str(SR), "-f", "s16le", "-"],
        capture_output=True,
        check=True,
    ).stdout
    return np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0


def f0_track(x, win=0.04, hop=0.01, fmin=75.0, fmax=450.0):
    n, h = int(win * SR), int(hop * SR)
    window = np.hanning(n)
    lag_lo, lag_hi = int(SR / fmax), int(SR / fmin)
    rms, f0 = [], []
    for i in range(0, len(x) - n, h):
        seg = x[i : i + n] * window
        rms.append(float(np.sqrt(np.mean(seg**2))))
        spec = np.fft.rfft(seg, 2 * n)
        ac = np.fft.irfft(np.abs(spec) ** 2)[:n]
        if ac[0] <= 0:
            f0.append(np.nan)
            continue
        ac = ac / ac[0]
        lag = lag_lo + int(np.argmax(ac[lag_lo:lag_hi]))
        clarity = ac[lag]
        if 0 < lag < n - 1:  # parabolic interpolation around the peak
            a, b, c = ac[lag - 1], ac[lag], ac[lag + 1]
            den = a - 2 * b + c
            shift = 0.5 * (a - c) / den if den else 0.0
        else:
            shift = 0.0
        f0.append(SR / (lag + shift) if clarity > 0.6 else np.nan)
    rms, f0 = np.array(rms), np.array(f0)
    f0[rms < 0.12 * rms.max()] = np.nan
    # Median filter (5 frames) against octave jumps.
    smooth = f0.copy()
    for i in range(len(f0)):
        w = f0[max(0, i - 2) : i + 3]
        w = w[~np.isnan(w)]
        smooth[i] = np.median(w) if len(w) and not np.isnan(f0[i]) else np.nan
    return rms, smooth


def expected(drop, word_morae, slots):
    """H/L per slot for a Kanjium downstep: 0 heiban, 1 atamadaka, n nakadaka/odaka."""
    out = []
    for i in range(slots):
        if i >= word_morae:  # the particle が
            out.append(drop == 0)
        elif i == 0:
            out.append(drop == 1)
        else:
            out.append(drop == 0 or i < drop)
    return out


def check(path, reading, raw_accent, noun):
    x = decode(path)
    rms, f0 = f0_track(x)
    speech = np.where(rms > 0.1 * rms.max())[0]
    if len(speech) < 10:
        return False, "no speech found"
    start, end = speech[0], speech[-1] + 1
    m = morae(reading)
    slots = m + (1 if noun else 0)
    edges = np.linspace(start, end, slots + 1)
    st = []
    for k in range(slots):
        a, b = int(edges[k]), int(edges[k + 1])
        pad = int((b - a) * 0.15)
        seg = f0[a + pad : max(a + pad + 1, b - pad)]
        seg = seg[~np.isnan(seg)]
        if len(seg) < 2:
            return False, f"slot {k + 1}/{slots} unvoiced"
        st.append(12 * np.log2(np.median(seg) / 100.0))
    drops = [int(d) for d in re.findall(r"\d+", re.sub(r"\([^)]*\)", "", raw_accent))]
    measured = " ".join(f"{v:.1f}" for v in st)
    for drop in drops:
        exp = expected(drop, m, slots)
        ok = True
        for k in range(slots - 1):
            step = st[k + 1] - st[k]
            if exp[k] and exp[k + 1]:
                bad = step < -MAX_SAG  # a high stretch must stay high
            elif not exp[k] and not exp[k + 1]:
                bad = step > MIN_STEP  # a low stretch must not rise
            elif exp[k + 1]:
                bad = step < MIN_STEP  # predicted rise
            else:
                bad = step > -MIN_STEP  # predicted fall
            if bad:
                ok = False
                break
        if ok:
            pattern = "".join("H" if e else "L" for e in exp)
            return True, f"[{drop}] {pattern} matched ({measured} st)"
    return False, f"expected {raw_accent}, measured {measured} st"


def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return 2
    rows = [r for r in json.load(open(sys.argv[1], encoding="utf-8")) if r["text"].startswith("pitch:")]
    pitch = json.load(open(GENERATED, encoding="utf-8"))["pitch"]
    result = {}
    passed = 0
    for row in rows:
        key = row["text"][len("pitch:") :]
        text, reading = key.split("|")
        raw = pitch.get(key)
        path = os.path.join(PUBLIC, row["path"].lstrip("/"))
        if not raw or not os.path.exists(path):
            result[key] = {"path": row["path"], "pass": False, "detail": "missing clip or pitch"}
            continue
        ok, detail = check(path, reading, raw, noun=row["speak"] != text)
        result[key] = {"path": row["path"], "pass": ok, "detail": detail}
        passed += ok
        print(f"{'PASS' if ok else 'fail'}  {row['speak']:<8} {detail}")
    with open(OUT, "w", encoding="utf-8") as fh:
        json.dump(dict(sorted(result.items())), fh, ensure_ascii=False, indent=1)
        fh.write("\n")
    print(f"{passed}/{len(rows)} clips passed → {OUT}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
