"use client";

/**
 * Export one of the learner's decks to Anki (.apkg with pictures + audio),
 * built server-side by f-api GET /anki-export (flask modules/anki_export.py)
 * from the caller's own cards only.
 *
 * Used by the quiet "Anki" action on every flashcards-page tile and by
 * Dashboard > Account > Your data > Export to Anki.
 */

import { useCallback, useRef, useState } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import type { SrsTagStat } from "@/hooks/useSrsDue";
import { getMiningSource } from "./miningSources";
import { orderMiningDecks, deckSummary, MINING_DECKS_BY_LANG, type MiningLang } from "./MiningDeckGrid";
import type { MiningDeckSummary } from "./useMiningSummary";

export interface AnkiExportSpec {
  /** Mongo collection: vocabulary (mined) | kanji | words | grammars. */
  collection: "vocabulary" | "kanji" | "words" | "grammars";
  /** Mined decks: their language. Static decks take it from p_tag. */
  lang?: MiningLang;
  /** Static decks: the level (JLPT_N5, essential_600_verbs). */
  p_tag?: string;
  /** One tag, a comma list (merged Text Parser deck) or "all". */
  s_tag: string;
  /** Anki deck name under Hanabira::<Language>:: ("Manga", "Kanji JLPT N5 · Part 1"). */
  deck: string;
}

export function ankiSpecKey(spec: AnkiExportSpec): string {
  return [spec.collection, spec.lang ?? "", spec.p_tag ?? "", spec.s_tag].join("|");
}

class AnkiExportError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

function fileNameFrom(disposition: string | null, fallback: string): string {
  if (!disposition) return fallback;
  const star = /filename\*=UTF-8''([^;]+)/i.exec(disposition);
  if (star) {
    try {
      return decodeURIComponent(star[1]);
    } catch {
      /* fall through */
    }
  }
  const plain = /filename="?([^";]+)"?/i.exec(disposition);
  return plain ? plain[1] : fallback;
}

async function downloadAnkiDeck(spec: AnkiExportSpec): Promise<{ fileName: string; notes: number; mediaSkipped: number }> {
  const token = pickBestToken(await fetchTokensCached());
  if (!token) throw new AnkiExportError(401, "Not signed in");
  const params = new URLSearchParams({ collection: spec.collection, s_tag: spec.s_tag, deck: spec.deck });
  if (spec.lang) params.set("lang", spec.lang);
  if (spec.p_tag) params.set("p_tag", spec.p_tag);
  const res = await fetch(`/f-api/v1/anki-export?${params}`, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) {
    let message = "";
    try {
      message = (await res.json())?.error ?? "";
    } catch {
      /* not JSON */
    }
    throw new AnkiExportError(res.status, message);
  }
  const blob = await res.blob();
  const fileName = fileNameFrom(res.headers.get("Content-Disposition"), "hanabira-deck.apkg");
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  link.remove();
  // some browsers read the blob after click() returns
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return {
    fileName,
    notes: Number(res.headers.get("X-Anki-Notes")) || 0,
    mediaSkipped: Number(res.headers.get("X-Anki-Media-Skipped")) || 0,
  };
}

/** Export with toasts; `busyKey` is the deck being prepared (one at a time - the server allows one). */
export function useAnkiExport() {
  const { showToast } = useToast();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const running = useRef(false);

  const exportDeck = useCallback(
    async (spec: AnkiExportSpec) => {
      if (running.current) return;
      running.current = true;
      setBusyKey(ankiSpecKey(spec));
      try {
        const { fileName, notes, mediaSkipped } = await downloadAnkiDeck(spec);
        showToast({
          type: "success",
          message: `${notes.toLocaleString()} ${notes === 1 ? "card" : "cards"} ready for Anki`,
          description:
            `Open ${fileName} to add it to Anki, AnkiDroid or AnkiMobile. Export again any time - Anki updates these cards instead of duplicating them.` +
            (mediaSkipped > 0 ? ` ${mediaSkipped} picture or audio ${mediaSkipped === 1 ? "file" : "files"} could not be included.` : ""),
          duration: 10000,
        });
      } catch (error) {
        const status = error instanceof AnkiExportError ? error.status : 0;
        showToast({
          type: status === 404 ? "info" : "error",
          message: status === 404 ? "Nothing to export yet" : "Couldn't prepare your Anki deck",
          description:
            status === 404
              ? "This deck has no cards yet."
              : status === 429
                ? "Another export is being prepared, or you reached 30 exports this hour. Please try again shortly."
                : status === 401
                  ? "Please try again."
                  : "Please try again in a moment.",
          duration: 10000,
        });
      } finally {
        running.current = false;
        setBusyKey(null);
      }
    },
    [showToast]
  );

  return { exportDeck, busyKey };
}

// ---------------------------------------------------------------------------
// The exportable decks of one language, for the dashboard list
// ---------------------------------------------------------------------------

export interface AnkiDeckOption {
  spec: AnkiExportSpec;
  /** Group heading: "Sentence mining", "Grammar", "Kanji", "Vocabulary". */
  group: string;
  /** Row label under its group ("JLPT N5"); spec.deck keeps the full Anki deck name. */
  label: string;
  count: number;
}

const STUDY_LANG_PREFIXES: Record<MiningLang, { kanji: string[]; grammars: string[]; words: string[] }> = {
  jp: { kanji: ["JLPT_"], grammars: ["JLPT_"], words: ["essential_600_verbs", "suru_essential_600_verbs", "JLPT_"] },
};

function levelLabel(pTag: string): string {
  if (pTag === "essential_600_verbs") return "Essential Verbs";
  if (pTag === "suru_essential_600_verbs") return "Suru Verbs";
  return pTag.replace("_", " ");
}

/** Beginner levels first: JLPT N5 before N1. */
function byLevel(a: string, b: string): number {
  const jlpt = /^JLPT_N(\d)$/;
  const ja = jlpt.exec(a);
  const jb = jlpt.exec(b);
  if (ja && jb) return Number(jb[1]) - Number(ja[1]);
  return a.localeCompare(b, "en", { numeric: true });
}

const STATIC_GROUPS: Array<{ collection: "grammars" | "kanji" | "words"; group: string; prefix: string }> = [
  { collection: "grammars", group: "Grammar", prefix: "Grammar" },
  { collection: "kanji", group: "Kanji", prefix: "Kanji" },
  { collection: "words", group: "Vocabulary", prefix: "" },
];

/** Every non-empty deck of one language: mined decks (by source), then static levels. */
export function ankiDeckOptions(
  lang: MiningLang,
  mining: Record<string, MiningDeckSummary> | null,
  tags: SrsTagStat[] | undefined
): AnkiDeckOption[] {
  const out: AnkiDeckOption[] = [];
  for (const d of orderMiningDecks(MINING_DECKS_BY_LANG[lang], mining, lang)) {
    const count = deckSummary(mining, d.sTag)?.total ?? 0;
    if (count > 0) {
      out.push({
        spec: { collection: "vocabulary", lang, s_tag: d.sTag, deck: getMiningSource(d.key).label },
        group: "Sentence mining",
        label: getMiningSource(d.key).label,
        count,
      });
    }
  }
  const prefixes = STUDY_LANG_PREFIXES[lang];
  for (const { collection, group, prefix } of STATIC_GROUPS) {
    const totals = new Map<string, number>();
    for (const t of tags ?? []) {
      if (t.collection !== collection || t.total <= 0) continue;
      if (!prefixes[collection].some((p) => t.p_tag === p || (p.endsWith("_") && t.p_tag.startsWith(p)))) continue;
      totals.set(t.p_tag, (totals.get(t.p_tag) ?? 0) + t.total);
    }
    for (const [pTag, count] of Array.from(totals).sort(([a], [b]) => byLevel(a, b))) {
      const label = levelLabel(pTag);
      out.push({
        spec: { collection, p_tag: pTag, s_tag: "all", deck: prefix ? `${prefix} ${label}` : label },
        group,
        label,
        count,
      });
    }
  }
  return out;
}
