// Tiny WebAudio feedback chimes (no assets). Ported from the kanji-quiz prototype.

let _audioCtx: AudioContext | null = null;
const getAudioCtx = (): AudioContext | null => {
  if (typeof window === "undefined") return null;
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    _audioCtx = _audioCtx || new Ctx();
    // suspended when the learner last left a game (features/game-time/gameSound.ts)
    if (_audioCtx.state === "suspended") void _audioCtx.resume();
    return _audioCtx;
  } catch {
    return null;
  }
};

const tone = (
  freq: number,
  dur: number,
  type: OscillatorType = "sine",
  delay = 0,
  gain = 0.06
) => {
  const ctx = getAudioCtx();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const g = ctx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(g);
  g.connect(ctx.destination);
  const t = ctx.currentTime + delay;
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.start(t);
  osc.stop(t + dur);
};

export const sfx = {
  correct: () => {
    tone(659, 0.12, "sine", 0);
    tone(988, 0.16, "sine", 0.09);
  },
  wrong: () => tone(160, 0.28, "sawtooth", 0, 0.05),
  complete: () =>
    [523, 659, 784, 1047].forEach((f, i) =>
      tone(f, 0.32, "triangle", i * 0.12, 0.07)
    ),
  // A seal pressed onto paper: a low, short thud.
  stamp: () => {
    tone(95, 0.14, "sine", 0, 0.16);
    tone(62, 0.2, "triangle", 0.005, 0.09);
  },
};

