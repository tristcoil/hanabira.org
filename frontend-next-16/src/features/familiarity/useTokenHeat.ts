"use client";

/**
 * Token-heat source for immersion surfaces: which words sit in the
 * flip-exposed "seen" tier and how warm each one is (1-9 bucket).
 *
 * Gated by the localStorage pref "familiarityHeat" (off | subtle | normal |
 * vivid, default subtle - the strength feeds the shared tint ramp). Data
 * comes from the cached known-words union when logged in, else from the
 * shared anonymous fallback. Auth is passive (fetchTokensCached) - this
 * hook never triggers token churn.
 */
import { useEffect, useState } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getKnownWords, type KnownWordsLang } from "@/features/coverage/knownWords";
import { localKnownWords } from "./localFamiliarity";

export const FAMILIARITY_HEAT_KEY = "familiarityHeat";

export interface TokenHeat {
  seen: Set<string>;
  heat: Record<string, number>;
  /** Strength for the tint ramp (the pref value; never "off" here). */
  strength: string;
  /** The user's quick_vocab palette - one visual language everywhere. */
  palette: string;
}

export function getHeatPref(): string {
  if (typeof window === "undefined") return "subtle";
  return window.localStorage.getItem(FAMILIARITY_HEAT_KEY) || "subtle";
}

// Anonymous fallback memo - the epub reader mounts one parser instance per
// text block, and each would otherwise re-parse the whole flip blob.
const LOCAL_TTL_MS = 60 * 1000;
const localCache: Partial<
  Record<KnownWordsLang, { at: number; value: ReturnType<typeof localKnownWords> }>
> = {};

function localKnownWordsCached(lang: KnownWordsLang) {
  const now = Date.now();
  const cached = localCache[lang];
  if (!cached || now - cached.at > LOCAL_TTL_MS) {
    localCache[lang] = { at: now, value: localKnownWords(lang) };
  }
  return localCache[lang]!.value;
}

export function setHeatPref(value: string): void {
  window.localStorage.setItem(FAMILIARITY_HEAT_KEY, value);
}

export function useTokenHeat(
  strength: string,
  lang: KnownWordsLang = "jp"
): TokenHeat | null {
  const [data, setData] = useState<TokenHeat | null>(null);

  useEffect(() => {
    if (strength === "off") {
      setData(null);
      return;
    }
    let cancelled = false;
    (async () => {
      let token = "";
      try {
        token = pickBestToken(await fetchTokensCached());
      } catch {
        /* anonymous - local fallback below */
      }
      let seen: Set<string>;
      let heat: Record<string, number>;
      if (token) {
        try {
          const kw = await getKnownWords(token, lang);
          seen = kw.seen;
          heat = kw.heat;
        } catch {
          return; // fetch failed - tokens simply render untinted
        }
      } else {
        const local = localKnownWordsCached(lang);
        if (!local) return;
        seen = local.seen;
        heat = local.heat;
      }
      if (cancelled || seen.size === 0) return;
      const palette =
        window.localStorage.getItem("quickVocabHeatPalette") || "spectrum";
      setData({ seen, heat, strength, palette });
    })();
    return () => {
      cancelled = true;
    };
  }, [strength, lang]);

  return data;
}
