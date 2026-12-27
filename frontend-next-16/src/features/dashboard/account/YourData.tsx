"use client";

/**
 * Account > Your data (#data): bring words in from Anki, send any deck to
 * Anki (AnkiExport), take everything out as one file (with an accurate "What's included"), clear the video
 * history list, and see or forget the reading history (the words Hanabira
 * met with you in videos and books, lexeme encounters). Every action is
 * secondary: nothing here should pull the eye from studying.
 */

import { useId, useState } from "react";
import { ArchiveBoxXMarkIcon, ArrowDownTrayIcon, BookOpenIcon, ChevronDownIcon, CircleStackIcon, DocumentArrowUpIcon } from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";
import { notifyWordStatusWritten } from "@/features/familiarity/statusWrites";
import { useDashboardModals } from "../shell/DashboardModals";
import Row from "../shared/Row";
import { invalidateCached, useCached } from "../shared/cachedRequest";
import { useDashboardSession } from "../shared/session";
import { card, focusRing, hashTarget, muted, primaryText, secondaryBtn, secondaryText, sectionHeaderCompact, sectionTitle } from "../shared/ui";
import AnkiExport from "./AnkiExport";
import ConfirmDialog from "./ConfirmDialog";
import { EXPORT_GROUPS, EXPORT_LEFT_OUT, LOCAL_EXPORT_SUMMARY } from "./exportContents";
import { serverReason } from "./requestErrors";
import type { DataExport } from "./useDataExport";

/** Readers of the history list, refetched after a clear (Progress > Videos, Recent activity). */
const clearsHistory = (endpoint: string) =>
  endpoint.startsWith("/f-api/v1/subtitle-stats/history") || endpoint.includes("recent-activity");

const ENCOUNTER_SUMMARY = "/f-api/v1/lexeme-encounters/summary";

interface EncounterSummary {
  words: number;
  contents: number;
}

/** {words, contents} from the encounter summary, or null for any other body. */
export function parseEncounterSummary(raw: unknown): EncounterSummary | null {
  const r = raw as Partial<EncounterSummary> | null;
  if (!r || typeof r !== "object" || typeof r.words !== "number" || typeof r.contents !== "number") return null;
  return { words: Math.max(0, r.words), contents: Math.max(0, r.contents) };
}

/** "Hanabira has met 12,431 words with you across 84 videos and books". */
export function encounterSummaryLine(summary: EncounterSummary): string {
  if (summary.words === 0) return "No reading history yet";
  const words = `${summary.words.toLocaleString()} ${summary.words === 1 ? "word" : "words"}`;
  if (summary.contents === 0) return `Hanabira has met ${words} with you`;
  return `Hanabira has met ${words} with you across ${summary.contents.toLocaleString()} videos and books`;
}

export default function YourData({ exporter }: { exporter: DataExport }) {
  const id = useId();
  const { idToken } = useDashboardSession();
  const { openAnkiImport } = useDashboardModals();
  const { showToast } = useToast();
  const [showContents, setShowContents] = useState(false);
  const [confirmClear, setConfirmClear] = useState(false);
  const [clearing, setClearing] = useState(false);
  const memory = useCached<EncounterSummary>(ENCOUNTER_SUMMARY, { parse: parseEncounterSummary });
  const [confirmForget, setConfirmForget] = useState(false);
  const [forgetting, setForgetting] = useState(false);

  // DELETE /lexeme-encounters removes only the caller's own rows (the server
  // keys the delete on the token's subject).
  const forgetHistory = async () => {
    setForgetting(true);
    try {
      const result = await makeAuthenticatedRequest("DELETE", "/f-api/v1/lexeme-encounters", idToken);
      const deleted = result && typeof result === "object" ? Number((result as { deleted?: unknown }).deleted) : NaN;
      setConfirmForget(false);
      invalidateCached((endpoint) => endpoint.startsWith("/f-api/v1/lexeme-encounters") || endpoint.startsWith("/f-api/v1/harvest-candidates"));
      // The dossier's "met 37x" and other evidence readers refetch.
      notifyWordStatusWritten();
      showToast({
        type: "success",
        message: "Reading history forgotten",
        description: Number.isFinite(deleted) && deleted > 0
          ? "Hanabira no longer remembers where you met your words. Your cards and known words stay."
          : "There was nothing to forget.",
        duration: 7000,
      });
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't forget your reading history",
        description: serverReason(error) ?? "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setForgetting(false);
    }
  };

  const clearHistory = async () => {
    setClearing(true);
    try {
      const result = await makeAuthenticatedRequest("DELETE", "/f-api/v1/subtitle-stats/history", idToken);
      const cleared = result && typeof result === "object" ? Number((result as { deletedCount?: unknown }).deletedCount) : NaN;
      setConfirmClear(false);
      invalidateCached(clearsHistory);
      showToast({
        type: "success",
        message: "Video history cleared",
        description: Number.isFinite(cleared)
          ? `${cleared.toLocaleString()} ${cleared === 1 ? "video" : "videos"} removed from your history list.`
          : "Your history list is empty.",
        duration: 7000,
      });
    } catch (error) {
      showToast({
        type: "error",
        message: "Couldn't clear your video history",
        description: serverReason(error) ?? "Please try again in a moment.",
        duration: 10000,
      });
    } finally {
      setClearing(false);
    }
  };

  return (
    <section id="data" aria-labelledby={`${id}-title`} className={`${card} ${hashTarget}`}>
      <div className={sectionHeaderCompact}>
        <h2 id={`${id}-title`} className={sectionTitle}>
          <CircleStackIcon className="h-5 w-5 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
          Your data
        </h2>
      </div>

      <div className="divide-y divide-gray-200 dark:divide-[#4c566a]">
        <Row
          icon={DocumentArrowUpIcon}
          title="Import from Anki"
          subtitle="Mark the words in your decks as known"
          className="sm:px-6"
          action={
            <button type="button" onClick={() => openAnkiImport()} aria-label="Import from Anki" className={secondaryBtn}>
              Import
            </button>
          }
        />

        <AnkiExport />

        <div>
          <Row
            icon={ArrowDownTrayIcon}
            title="Download my data"
            subtitle="One file with everything your account holds"
            className="sm:px-6"
            action={
              <button
                type="button"
                onClick={() => void exporter.download()}
                disabled={exporter.busy}
                aria-label={exporter.busy ? "Preparing your data" : "Download my data"}
                className={secondaryBtn}
              >
                {exporter.busy ? "Preparing…" : "Download"}
              </button>
            }
          />
          <div className="-mt-2 pb-2 pl-16 pr-4 sm:pl-[4.5rem] sm:pr-6">
            <button
              type="button"
              aria-expanded={showContents}
              aria-controls={`${id}-contents`}
              onClick={() => setShowContents((open) => !open)}
              className={`inline-flex min-h-10 items-center gap-1 rounded text-sm text-gray-500 hover:text-gray-700 dark:text-[#81a1c1] dark:hover:text-[#88c0d0] transition-colors ${focusRing}`}
            >
              What&apos;s included
              <ChevronDownIcon className={`h-4 w-4 transition-transform ${showContents ? "rotate-180" : ""}`} aria-hidden="true" />
            </button>
            {showContents && (
              <div id={`${id}-contents`} className="space-y-2 pb-2">
                <ul className="space-y-1">
                  {EXPORT_GROUPS.map((group) => (
                    <li key={group.title} className={`text-sm ${secondaryText}`}>
                      <span className={`font-medium ${primaryText}`}>{group.title}:</span> {group.detail}
                    </li>
                  ))}
                </ul>
                <p className={`text-sm ${secondaryText}`}>{LOCAL_EXPORT_SUMMARY}</p>
                <p className={`text-xs ${muted}`}>{EXPORT_LEFT_OUT}</p>
              </div>
            )}
          </div>
        </div>

        <Row
          icon={ArchiveBoxXMarkIcon}
          title="Clear video history"
          subtitle="Removes videos from your history list"
          className="sm:px-6"
          action={
            <button type="button" onClick={() => setConfirmClear(true)} aria-label="Clear video history" className={secondaryBtn}>
              Clear…
            </button>
          }
        />

        <Row
          icon={BookOpenIcon}
          title="Reading history"
          subtitle={memory.data ? encounterSummaryLine(memory.data) : memory.error ? "Words you meet in videos and books" : "\u00a0"}
          className="sm:px-6"
          action={
            <button
              type="button"
              onClick={() => setConfirmForget(true)}
              disabled={memory.data?.words === 0}
              aria-label="Forget my reading history"
              className={secondaryBtn}
            >
              Forget…
            </button>
          }
        />
      </div>

      {confirmClear && (
        <ConfirmDialog
          title="Clear your video history?"
          confirmLabel="Clear history"
          busyLabel="Clearing…"
          busy={clearing}
          onConfirm={() => void clearHistory()}
          onCancel={() => setConfirmClear(false)}
        >
          <p>Removes every video from your history list. Downloads you already made still count toward today&apos;s limit.</p>
        </ConfirmDialog>
      )}

      {confirmForget && (
        <ConfirmDialog
          title="Forget my reading history?"
          confirmLabel="Forget history"
          busyLabel="Forgetting…"
          busy={forgetting}
          onConfirm={() => void forgetHistory()}
          onCancel={() => setConfirmForget(false)}
        >
          <p>
            Hanabira forgets which words you met in videos, books and reading, on every device. Your flashcards, known
            words and progress stay.
          </p>
        </ConfirmDialog>
      )}
    </section>
  );
}
