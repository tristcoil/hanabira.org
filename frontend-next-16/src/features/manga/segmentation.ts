// A bubble's words, from ichiran (POST /i-api/v1/ichiran, no auth).

import type { SegToken } from "./types";

/* eslint-disable @typescript-eslint/no-explicit-any */

/** ichiran's `full` response → one token per word, compounds kept whole. */
export function parseIchiranResponse(data: any[]): SegToken[] {
  const tokens: SegToken[] = [];
  for (const seg of data ?? []) {
    if (typeof seg === "string" || !Array.isArray(seg)) continue;
    const [wordList] = seg[0] ?? [];
    for (const entry of wordList ?? []) {
      const [romaji, info] = entry ?? [];
      if (!info) continue;
      const meanings: string[] = [];
      const pos: string[] = [];
      const take = (glosses: any[] | undefined) => {
        for (const g of glosses ?? []) {
          if (g?.gloss) meanings.push(g.gloss);
          if (g?.pos) pos.push(g.pos);
        }
      };
      if (info.compound && info.components) {
        for (const c of info.components) take(c.gloss);
      } else {
        take(info.gloss);
      }
      if (meanings.length === 0 && info.conj) {
        for (const c of info.conj) take(c.gloss);
      }
      // Conjugated tokens carry the dictionary form in conj[0].reading as
      // "食べる 【たべる】" - keep the part before the reading brackets.
      const conjReading = info.conj?.[0]?.reading ? String(info.conj[0].reading) : "";
      const dictionary = conjReading ? conjReading.split("【")[0].trim() : info.text ?? "";
      const dictionaryReading = /【([^】]+)】/.exec(conjReading)?.[1] ?? info.kana ?? "";
      tokens.push({ text: info.text ?? "", reading: info.kana ?? "", romaji: romaji ?? "", meanings, pos, dictionary, dictionaryReading });
    }
  }
  return tokens;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** Content words only - particles and bare auxiliaries make no useful chip. */
export function isChipWorthy(tok: SegToken): boolean {
  if (!tok.text) return false;
  if (tok.pos.some((p) => p === "[prt]")) return false;
  if (tok.pos.length > 0 && tok.pos.every((p) => p === "[aux-v]" || p === "[cop-da]" || p === "[cop]")) return false;
  if (tok.text.length === 1 && /^[はをにがでもとやのへかよわ]$/.test(tok.text)) return false;
  if (tok.text === "ん" || tok.text === "んだ") return false;
  if (/^[\s、。！？!?…「」『』・ー〜～]+$/.test(tok.text)) return false;
  return true;
}

const cache = new Map<string, Promise<SegToken[]>>();

/** Segment one bubble (cached per text; a failure is not cached). */
export function segmentText(text: string): Promise<SegToken[]> {
  const key = text.trim();
  if (!key) return Promise.resolve([]);
  const hit = cache.get(key);
  if (hit) return hit;
  const request = fetch("/i-api/v1/ichiran", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: key, format: "full" }),
  })
    .then(async (res) => {
      if (!res.ok) throw new Error(`The word splitter answered ${res.status}`);
      const body = await res.json();
      if (!Array.isArray(body?.data)) throw new Error("Unexpected word splitter reply");
      return parseIchiranResponse(body.data);
    })
    .catch((err) => {
      cache.delete(key);
      throw err;
    });
  cache.set(key, request);
  if (cache.size > 300) cache.delete(cache.keys().next().value as string);
  return request;
}
