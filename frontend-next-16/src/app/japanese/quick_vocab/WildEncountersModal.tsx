"use client";

/**
 * "Seen in your media" - where this card's word has actually met the user.
 *
 * Reads the ULP evidence dossier (GET /f-api/v1/lexeme-profile/<word>):
 * encounter totals from the immersion exposure log, plus the pregenerated
 * example bank as an always-available fallback. Anonymous users (no token)
 * get the example + an invitation into immersion. Uses the quick_vocab
 * CSS-var theme tokens so it fits all 27 page themes.
 */

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { makeAuthenticatedRequest } from "@/utils/api";
import { getBankExample, type BankExample } from "./helpers";

interface WildEncounters {
  total: number;
  sources: number;
  lastAt: string | null;
}

interface Props {
  word: string;
  isOpen: boolean;
  idToken: string;
  /** ULP lang for the lexeme-profile lookup ("jp"). */
  lang?: "jp";
  onClose: () => void;
}

const WildEncountersModal: React.FC<Props> = ({ word, isOpen, idToken, lang = "jp", onClose }) => {
  const [loading, setLoading] = useState(false);
  const [encounters, setEncounters] = useState<WildEncounters | null>(null);
  const [example, setExample] = useState<BankExample | undefined>(undefined);

  useEffect(() => {
    if (!isOpen || !word) return;
    setExample(getBankExample(word));
    setEncounters(null);
    if (!idToken) return; // anonymous - example + invitation only
    let cancelled = false;
    setLoading(true);
    makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/lexeme-profile/${encodeURIComponent(word)}?lang=${lang}`,
      idToken
    )
      .then((res) => {
        if (cancelled) return;
        const enc = res?.evidence?.encounters;
        if (enc && typeof enc.total === "number" && enc.total > 0) {
          setEncounters({ total: enc.total, sources: enc.sources ?? 1, lastAt: enc.lastAt ?? null });
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, word, idToken, lang]);

  if (!isOpen) return null;

  const lastSeen = encounters?.lastAt ? new Date(encounters.lastAt) : null;

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-label={`Where you've seen ${word}`}>
      <div className="fixed inset-0 bg-black/50 dark:bg-black/70 transition-opacity" onClick={onClose} aria-hidden="true" />
      <div className="relative min-h-full flex items-center justify-center p-4">
        <div className="relative w-full max-w-sm rounded-xl border border-[var(--border-color)] bg-[var(--bg-card,var(--bg-secondary))] shadow-xl p-5">
          <button
            onClick={onClose}
            aria-label="Close"
            className="absolute top-3 right-3 px-1 text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            ×
          </button>
          <h3 className="text-lg font-medium text-[var(--text-primary)] mb-1">
            {word} <span className="text-sm text-[var(--text-muted)]">in the wild</span>
          </h3>

          {loading ? (
            <p className="text-sm text-[var(--text-muted)]">Checking your immersion history…</p>
          ) : encounters ? (
            <p className="text-sm text-[var(--text-secondary)]">
              You’ve met this word{" "}
              <span className="font-semibold text-[var(--text-primary)]">{encounters.total}×</span> across{" "}
              {encounters.sources} source{encounters.sources !== 1 ? "s" : ""} in your videos and reading
              {lastSeen ? <> - last on {lastSeen.toLocaleDateString()}</> : null}.
            </p>
          ) : (
            <p className="text-sm text-[var(--text-muted)]">
              No sightings in your immersion yet - it’s waiting for you out there.
            </p>
          )}

          {example && (
            <blockquote className="mt-3 border-l-2 border-[var(--border-color)] pl-3">
              <p className="text-sm text-[var(--text-primary)] subtitle-cjk">{example.jp}</p>
              {example.en && <p className="text-xs italic text-[var(--text-muted)] mt-0.5">{example.en}</p>}
            </blockquote>
          )}

          <Link
            href="/text-parser?type=youtube"
            className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-primary)] hover:text-[var(--accent-secondary)] transition-colors"
          >
            Meet it in real Japanese →
          </Link>
        </div>
      </div>
    </div>
  );
};

export default WildEncountersModal;
