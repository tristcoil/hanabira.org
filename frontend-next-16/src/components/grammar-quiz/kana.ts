// Kana-tolerant answer comparison for typing mode. Typed answers and correct
// answers are both converted to hiragana via d-api (kuroshiro) so a learner
// who types おくれないように instead of 遅れないように is still correct.
// Falls back to exact comparison when the conversion fails.

import { normalizeAnswer } from "./logic";

const hiraganaCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

async function toHiragana(text: string): Promise<string> {
  const key = normalizeAnswer(text);
  if (!key) return key;
  const cached = hiraganaCache.get(key);
  if (cached !== undefined) return cached;
  const pending = inflight.get(key);
  if (pending) return pending;
  const request = fetch("/d-api/v1/convert/hiragana", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: key }),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error("hiragana conversion failed");
      const data = await res.json();
      const converted = normalizeAnswer(data.hiragana || key);
      hiraganaCache.set(key, converted);
      inflight.delete(key);
      return converted;
    })
    .catch(() => {
      inflight.delete(key);
      return key; // fall back to the original text
    });
  inflight.set(key, request);
  return request;
}

export async function answersMatch(typed: string, correct: string): Promise<boolean> {
  const typedNorm = normalizeAnswer(typed);
  const correctNorm = normalizeAnswer(correct);
  if (!typedNorm) return false;
  if (typedNorm === correctNorm) return true;
  const [typedKana, correctKana] = await Promise.all([
    toHiragana(typedNorm),
    toHiragana(correctNorm),
  ]);
  return typedKana === correctKana;
}
