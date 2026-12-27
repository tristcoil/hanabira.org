"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import {
  AcademicCapIcon,
  ArrowPathIcon,
  ChatBubbleBottomCenterTextIcon,
  CheckCircleIcon,
  EyeIcon,
  MagnifyingGlassIcon,
  PencilSquareIcon,
  SpeakerWaveIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";
import { fetchTokensCached, pickBestToken } from "@/utils/api";
import type { LexemeProfile } from "@/features/knowledge/lexemeStates";
import { LEX_STATE_META, LEECH_CHIP, TIER_META } from "@/features/knowledge/stateStyles";
import { useLexemeStates } from "@/features/knowledge/useLexemeStates";
import {
  encounterHref,
  getLexemeEncounters,
  topEncounters,
  type LexemeEncounterRow,
} from "@/features/knowledge/lexemeEncounters";
import { writeWordStatus, type DeclaredStatus } from "@/features/familiarity/statusWrites";
import { useLexemeProfile } from "@/components/knowledge/WordHistoryLine";
import { API_LANG, htmlLang, type StudyLang } from "@/lib/studyLang";

/**
 * Word-knowledge dossier card ("why does Hanabira think I know this?",
 * blueprint §4.4). Self-contained: reads the session-memoised profile. One
 * chip at rest; the evidence lines below it; where the word was met one tap
 * away; Known / Learning / Reset in a muted footer. Signed out it shows the
 * local tier and a one-line sign-in hint, with no request. Open it through
 * useDossier().open(word, lang); the parent positions it.
 */
interface LexemeDossierProps {
  word: string;
  lang?: StudyLang;
  onClose: () => void;
  /** Width / height classes; the default suits an inline popover. */
  className?: string;
}

/** The headword in its own script. */
const HEADWORD: Record<StudyLang, (word: string) => ReactNode> = {
  ja: (word) => <span lang="ja">{word}</span>,
};

/** Any evidence worth listing (srs, flips, encounters, mining, production, quiz, lookups). */
export function hasProfileEvidence(profile: LexemeProfile | null): boolean {
  const e = profile?.evidence;
  if (!e) return false;
  return Boolean(
    e.srs ||
      e.flips > 0 ||
      (e.encounters?.total ?? 0) > 0 ||
      e.mined ||
      e.production ||
      (e.quiz && e.quiz.correct + e.quiz.wrong > 0) ||
      (e.lookups ?? 0) > 0
  );
}

const lineClass = "flex items-start gap-2 text-sm text-gray-700 dark:text-[#d8dee9]";
const iconClass = "w-4 h-4 mt-0.5 shrink-0 text-gray-400 dark:text-[#81a1c1]";

function accuracy(label: string, r: { correct: number; wrong: number }): string {
  const n = r.correct + r.wrong;
  return `${label}: ${r.correct}/${n} ${n === 1 ? "answer" : "answers"} right`;
}

export default function LexemeDossier({ word, lang = "ja", onClose, className = "w-72" }: LexemeDossierProps) {
  const { profile, status } = useLexemeProfile(word, lang);
  const { get } = useLexemeStates([word], lang);
  const tier = get(word)?.tier ?? null;
  const [places, setPlaces] = useState<LexemeEncounterRow[] | null>(null);
  const [placesOpen, setPlacesOpen] = useState(false);
  const [writing, setWriting] = useState<DeclaredStatus | null>(null);
  const [writeFailed, setWriteFailed] = useState(false);

  // The profile's 6-state level when there is one; else the union tier
  // (signed out, or a language the profile endpoint does not answer yet).
  const meta = profile ? LEX_STATE_META[profile.state] : tier && tier !== "new" ? TIER_META[tier] : null;
  const srs = profile?.evidence.srs ?? null;
  const flips = profile?.evidence.flips ?? 0;
  const encounters = profile?.evidence.encounters ?? null;
  const mined = profile?.evidence.mined ?? null;
  const production = profile?.evidence.production ?? null;
  const quiz = profile?.evidence.quiz && profile.evidence.quiz.correct + profile.evidence.quiz.wrong > 0 ? profile.evidence.quiz : null;
  const lookups = profile?.evidence.lookups ?? 0;
  const hasEvidence = hasProfileEvidence(profile);
  const audio = profile?.enrichment.audio ?? null;

  const playAudio = () => {
    if (audio) new Audio(audio).play().catch(() => {});
  };

  const togglePlaces = async () => {
    setPlacesOpen((v) => !v);
    if (places) return;
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) return;
      setPlaces(topEncounters(await getLexemeEncounters(word, token, lang)));
    } catch {
      setPlaces([]);
    }
  };

  const declare = async (next: DeclaredStatus) => {
    if (writing) return;
    setWriting(next);
    setWriteFailed(false);
    try {
      const token = pickBestToken(await fetchTokensCached());
      if (!token) throw new Error("signed out");
      // The profile refetches on the word-status channel this write posts on.
      await writeWordStatus({ idToken: token, words: [word], status: next, lang: API_LANG[lang], source: "manage" });
    } catch {
      setWriteFailed(true);
    } finally {
      setWriting(null);
    }
  };

  const footerButton = (next: DeclaredStatus, label: string, title: string, Icon: typeof EyeIcon | null) => (
    <button
      type="button"
      onClick={() => declare(next)}
      disabled={writing !== null}
      title={title}
      className="inline-flex items-center gap-1 px-2 py-1 rounded-md text-xs text-gray-500 dark:text-[#81a1c1] hover:text-indigo-600 dark:hover:text-[#88c0d0] hover:bg-gray-100 dark:hover:bg-[#434c5e] transition-colors disabled:opacity-60"
    >
      {Icon && <Icon className="w-3.5 h-3.5" aria-hidden="true" />}
      {writing === next ? "Saving…" : label}
    </button>
  );

  return (
    <div className={`bg-white dark:bg-[#3b4252] rounded-xl shadow-lg border border-gray-200 dark:border-[#4c566a] overflow-hidden ${className}`}>
      <div className="px-4 py-3 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-start">
        <div className="flex items-center flex-wrap gap-2 min-w-0">
          <span className="text-2xl font-bold text-gray-900 dark:text-[#eceff4]">{HEADWORD[lang](word)}</span>
          {meta && (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${meta.chip}`}>
              {meta.label}
            </span>
          )}
          {profile?.leech && (
            <span className={`inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium ${LEECH_CHIP}`}>
              Leech
            </span>
          )}
          {profile?.enrichment.jlpt && (
            <span className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]">
              JLPT {profile.enrichment.jlpt}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1 ml-2 shrink-0">
          {audio && (
            <button
              type="button"
              onClick={playAudio}
              aria-label="Play audio"
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <SpeakerWaveIcon className="w-5 h-5" />
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
          >
            <XMarkIcon className="w-5 h-5" />
          </button>
        </div>
      </div>

      <div className="px-4 py-3">
        {status === "loading" && <p className="text-sm text-blue-500 dark:text-[#88c0d0]">Loading…</p>}
        {status === "guest" && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            Could not load this word&apos;s history.
          </p>
        )}
        {status === "ready" && !hasEvidence && (
          <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
            No history yet - Hanabira is still learning about this word.
          </p>
        )}
        {status === "ready" && hasEvidence && (
          <ul className="space-y-2">
            {srs && (
              <li className={lineClass}>
                <AcademicCapIcon className={iconClass} />
                <span>
                  {srs.deck ?? "Flashcards"} · stage {srs.stage ?? 0}
                  {profile?.due
                    ? " · due now"
                    : srs.nextReview && ` · next review ${new Date(srs.nextReview).toLocaleDateString()}`}
                  {srs.lapses > 0 && ` · ${srs.lapses} lapses`}
                </span>
              </li>
            )}
            {encounters && encounters.total > 0 && (
              <li className={lineClass}>
                <EyeIcon className={iconClass} />
                <span className="min-w-0">
                  <button
                    type="button"
                    onClick={togglePlaces}
                    aria-expanded={placesOpen}
                    className="text-left hover:text-indigo-600 dark:hover:text-[#88c0d0] transition-colors"
                  >
                    Met {encounters.total}× in {encounters.sources} {encounters.sources === 1 ? "source" : "sources"}
                  </button>
                  {placesOpen && (
                    <span className="block mt-1 space-y-0.5 text-xs text-gray-500 dark:text-[#81a1c1]">
                      {!places && <span className="block">Loading…</span>}
                      {places?.length === 0 && <span className="block italic">No places to show.</span>}
                      {places?.map((p, i) => {
                        const href = encounterHref(p, lang);
                        const label = `${p.contentTitle || p.source} · ${p.count}×`;
                        return href ? (
                          <Link
                            key={i}
                            href={href}
                            onClick={onClose}
                            className="block truncate text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]"
                          >
                            {label}
                          </Link>
                        ) : (
                          <span key={i} className="block truncate">
                            {label}
                          </span>
                        );
                      })}
                    </span>
                  )}
                </span>
              </li>
            )}
            {flips > 0 && (
              <li className={lineClass}>
                <ArrowPathIcon className={iconClass} />
                <span>
                  Practiced on {flips} {flips === 1 ? "day" : "days"}
                </span>
              </li>
            )}
            {(production || quiz) && (
              <li className={lineClass}>
                <PencilSquareIcon className={iconClass} />
                <span>
                  {[production && accuracy("Recall", production), quiz && accuracy("Quizzes", quiz)]
                    .filter(Boolean)
                    .join(" · ")}
                </span>
              </li>
            )}
            {lookups > 0 && (
              <li className={lineClass}>
                <MagnifyingGlassIcon className={iconClass} />
                <span>
                  Looked up {lookups === 1 ? "once" : `${lookups}×`}
                </span>
              </li>
            )}
            {mined && (
              <li className={lineClass}>
                <ChatBubbleBottomCenterTextIcon className={iconClass} />
                <span className="min-w-0">
                  Mined {mined.count === 1 ? "once" : `${mined.count}×`}
                  {mined.sentence && (
                    <span
                      lang={htmlLang(lang)}
                      className="block mt-1 border-l-2 border-gray-300 dark:border-[#4c566a] pl-3 line-clamp-2 text-gray-600 dark:text-[#81a1c1]"
                    >
                      {mined.sentence}
                    </span>
                  )}
                </span>
              </li>
            )}
          </ul>
        )}
      </div>

      {status === "ready" && (
        <div className="px-3 py-2 border-t border-gray-100 dark:border-[#4c566a] flex items-center justify-end gap-1">
          {writeFailed && <span className="mr-auto text-xs text-red-600 dark:text-[#bf616a]">Couldn&apos;t save</span>}
          {footerButton("known", "Known", "Mark as known", CheckCircleIcon)}
          {/* A declared "seen" counts as learning everywhere, so it says so. */}
          {footerButton("seen", "Learning", "Mark as learning", EyeIcon)}
          {profile?.userDeclared && footerButton("clear", "Reset", "Clear your mark on this word", null)}
        </div>
      )}
    </div>
  );
}
