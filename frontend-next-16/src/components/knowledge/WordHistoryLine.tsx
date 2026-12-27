"use client";

/**
 * One muted line of a word's history - "Learning · stage 3 · due tomorrow ·
 * met 14× · mined" - that opens the dossier when tapped (Knowledge
 * Everywhere P2). Its height is reserved, so the line arriving shifts
 * nothing. Also exports useLexemeProfile, the session-memoised profile the
 * dossier reads too (one request per word per session, dropped when a word
 * status is written).
 */
import { useEffect, useState } from "react";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import { getLexemeProfile, type LexemeProfile } from "@/features/knowledge/lexemeStates";
import { onWordStatusChanged, useLexemeStates } from "@/features/knowledge/useLexemeStates";
import { LEX_STATE_META, TIER_META, type WordTier } from "@/features/knowledge/stateStyles";
import { tokenSubject } from "@/features/today/tokenSubject";
import { useDossier } from "@/components/knowledge/DossierProvider";
import { API_LANG, type StudyLang } from "@/lib/studyLang";

// --- profile, memoised per account / language / word for the session -------

const profiles = new Map<string, Promise<LexemeProfile | null>>();

export type ProfileStatus = "loading" | "guest" | "ready";

async function loadProfile(word: string, lang: StudyLang): Promise<{ profile: LexemeProfile | null; guest: boolean }> {
  const token = pickBestToken(await fetchTokensCached());
  if (!token) return { profile: null, guest: true };
  const sub = tokenSubject(token);
  const key = `${sub}:${lang}:${word}`;
  let p = sub ? profiles.get(key) : undefined;
  if (!p) {
    // A language the server does not profile yet (zh answers 400 until its
    // branch ships) resolves to null: callers fall back to the tier.
    p = getLexemeProfile(word, token, API_LANG[lang])
      .then((r) => (r && r.evidence ? r : null))
      .catch(() => null);
    if (sub) profiles.set(key, p);
  }
  return { profile: await p, guest: false };
}

/** The word's lexeme profile; `guest` for a signed-out learner (no request). */
export function useLexemeProfile(
  word: string,
  lang: StudyLang
): { profile: LexemeProfile | null; status: ProfileStatus } {
  const [result, setResult] = useState<{ key: string; profile: LexemeProfile | null; status: ProfileStatus } | null>(null);
  const [epoch, setEpoch] = useState(0);
  const key = `${lang}:${word}`;

  useEffect(
    () =>
      onWordStatusChanged(() => {
        profiles.clear();
        setEpoch((n) => n + 1);
      }),
    []
  );

  useEffect(() => {
    if (!word) return;
    let cancelled = false;
    loadProfile(word, lang).then(({ profile, guest }) => {
      if (!cancelled) setResult({ key, profile, status: guest ? "guest" : "ready" });
    });
    return () => {
      cancelled = true;
    };
  }, [key, word, lang, epoch]);

  if (!result || result.key !== key) return { profile: null, status: "loading" };
  return { profile: result.profile, status: result.status };
}

// --- the line ---------------------------------------------------------------

const DAY_MS = 24 * 60 * 60 * 1000;

/** "due now" / "due today" / "due tomorrow" / "due in 5 days" (calendar days). */
export function dueText(nextReview: string | null | undefined, now: Date = new Date()): string | null {
  if (!nextReview) return null;
  const at = new Date(nextReview);
  if (Number.isNaN(at.getTime())) return null;
  if (at.getTime() <= now.getTime()) return "due now";
  const startOf = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const days = Math.round((startOf(at) - startOf(now)) / DAY_MS);
  if (days <= 0) return "due today";
  if (days === 1) return "due tomorrow";
  return `due in ${days} days`;
}

/** The line's parts: state label, SRS stage + due, encounters, mined. */
export function historyParts(profile: LexemeProfile | null, tier: WordTier | null, now: Date = new Date()): string[] {
  if (!profile) return tier && tier !== "new" ? [TIER_META[tier].label] : [];
  const parts = [LEX_STATE_META[profile.state]?.label ?? TIER_META[tier ?? "new"].label];
  const srs = profile.evidence.srs;
  if (srs) {
    if (srs.stage != null) parts.push(`stage ${srs.stage}`);
    const due = dueText(srs.nextReview, now);
    if (due) parts.push(due);
  }
  const met = profile.evidence.encounters?.total ?? 0;
  if (met > 0) parts.push(`met ${met}×`);
  if (profile.evidence.mined && profile.evidence.mined.count > 0) parts.push("mined");
  return parts;
}

export default function WordHistoryLine({
  word,
  lang,
  className = "",
}: {
  word: string;
  lang: StudyLang;
  className?: string;
}) {
  const { profile } = useLexemeProfile(word, lang);
  const { get } = useLexemeStates([word], lang);
  const { open } = useDossier();
  const parts = historyParts(profile, get(word)?.tier ?? null);
  const box = `min-h-[1rem] text-xs leading-4 ${className}`;
  if (parts.length === 0) return <span className={`block ${box}`} aria-hidden="true" />;
  const text = parts.join(" · ");
  return (
    <button
      type="button"
      onClick={() => open(word, lang)}
      title="Word details"
      className={`${box} inline-flex max-w-full items-center gap-1.5 text-left text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors focus:outline-none focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] rounded`}
    >
      {profile?.leech && (
        <span className="inline-block w-1.5 h-1.5 shrink-0 rounded-full bg-red-400 dark:bg-[#bf616a]" aria-label="Leech" role="img" />
      )}
      <span className="truncate">{text}</span>
    </button>
  );
}
