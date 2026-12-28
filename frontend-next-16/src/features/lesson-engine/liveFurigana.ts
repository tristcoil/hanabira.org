// Furigana for sentences the pre-built map does not cover.
//
// SENTENCE_FURIGANA holds the authored lesson sentences, but a grammar card's
// examples come from the reference DB (e-api) at runtime - and that DB is
// written for reference pages, not for this course, so its sentences are not
// in the map. Without this, a learner switching furigana on saw nothing above
// those sentences. d-api's MeCab converter fills the gap: good enough to read
// along, and strictly better than bare kanji. The map still wins where it has
// an entry.

import { hasRuby, rememberRuby, wordRuby } from "./furigana";

const KANJI = /[一-龯々]/;
const ENDPOINT = "/d-api/v1/convert/furigana";
const RUBY_HTML = /<ruby>(.*?)<rp>\(<\/rp><rt>(.*?)<\/rt><rp>\)<\/rp><\/ruby>/g;
const inFlight = new Map<string, Promise<void>>();

/**
 * d-api's `<ruby>` HTML as bracket ruby (<Furi>'s format). The converter reads
 * 日本 as にっぽん; this course says にほん everywhere. A base that is not pure
 * kanji is re-split so okurigana stays bare, or dropped when it will not split.
 */
export function htmlToBracketRuby(html: string): string {
  return html
    .replace(RUBY_HTML, (_m, base: string, reading: string) => {
      const kana = base === "日本" && reading === "にっぽん" ? "にほん" : reading;
      if (/^[一-龯々]+$/.test(base)) return `${base}[${kana}]`;
      return wordRuby(base, kana) ?? base;
    })
    .replace(/<[^>]+>/g, "");
}

async function fetchOne(text: string): Promise<void> {
  try {
    const res = await fetch(ENDPOINT, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) return;
    const data = (await res.json()) as { furigana?: string };
    if (!data.furigana) return;
    const ruby = htmlToBracketRuby(data.furigana);
    // Keep it only if it round-trips to the same text - never show a mangled sentence.
    if (ruby.replace(/\[[^\]]*\]/g, "") === text) rememberRuby(text, ruby);
  } catch {
    // Offline or d-api down: the sentence simply shows without readings.
  }
}

/** Fetch readings for every kanji sentence we have none for; resolves when all settle. */
export async function prefetchRuby(texts: string[]): Promise<void> {
  const todo = [...new Set(texts)].filter((t) => KANJI.test(t) && !hasRuby(t));
  await Promise.all(
    todo.map((t) => {
      let p = inFlight.get(t);
      if (!p) {
        p = fetchOne(t).finally(() => inFlight.delete(t));
        inFlight.set(t, p);
      }
      return p;
    })
  );
}
