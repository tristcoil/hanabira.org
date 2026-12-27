"use client";

/**
 * Account deletion, from the user's side (GDPR right to erasure).
 *
 * The card is deliberately quiet at rest - one line and one muted link - because
 * a permanent, irreversible action does not belong in the same visual weight
 * class as the study features around it. Everything that matters happens in the
 * dialog, and only after the user asks for it:
 *
 *   1. the server says exactly what it will erase, counted, before anything runs
 *   2. an offer to download the data first, since erasure has no undo
 *   3. loud warnings for things deletion silently costs (the server lists them)
 *   4. a typed confirmation phrase - a checkbox is too easy to click through
 *
 * On success the browser's own copy goes too: this device holds study data in
 * localStorage and IndexedDB that no server call would ever reach.
 */

import { useCallback, useEffect, useState } from "react";
import {
  ArrowDownTrayIcon,
  ExclamationTriangleIcon,
  TrashIcon,
} from "@heroicons/react/24/outline";
import { makeAuthenticatedRequest } from "@/utils/api";
import { useToast } from "@/components/ui/ToastProvider";

/** IndexedDB databases this app creates on the user's device. Any other
 *  "hanabira-*" database the browser lists is removed too (wipeLocalData). */
const LOCAL_DATABASES = [
  "hanabira-epub",
  "hanabira-books",
  "hanabira-manga",
  "hanabira-manhua",
  "hanabira-webtoon",
  "hanabira-readiness",
  "hanabira-knowledge",
  "hanabira-coverage",
];

/** Human labels for the areas the deletion preview reports. */
const AREA_LABELS: Record<string, string> = {
  profile: "Profile & settings",
  streak: "Streaks & login history",
  vocabulary: "Vocabulary & knowledge map",
  flashcards: "SRS flashcards",
  library: "Library, videos & reading history",
  games: "Games & quiz progress",
  quotas: "Usage quotas",
  membership: "Membership & rewards",
  notifications: "Notification settings",
  forum: "Forum posts & reactions",
  classroom: "Classes & homework",
  analytics: "Product analytics",
};

interface DeletionPreview {
  areas: Record<string, number>;
  totalRecords: number;
  warnings: string[];
  deletesLoginIdentity: boolean;
  confirmationPhrase: string;
}

/** Shape guard: a malformed summary must not reach the dialog (and never blanks the tab). */
function parsePreview(raw: unknown): DeletionPreview | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (typeof r.totalRecords !== "number" || !r.areas || typeof r.areas !== "object") return null;
  const areas: Record<string, number> = {};
  for (const [area, count] of Object.entries(r.areas as Record<string, unknown>)) {
    if (typeof count === "number" && Number.isFinite(count)) areas[area] = count;
  }
  return {
    areas,
    totalRecords: r.totalRecords,
    warnings: Array.isArray(r.warnings) ? r.warnings.filter((w): w is string => typeof w === "string") : [],
    deletesLoginIdentity: r.deletesLoginIdentity === true,
    confirmationPhrase:
      typeof r.confirmationPhrase === "string" && r.confirmationPhrase ? r.confirmationPhrase : "DELETE MY ACCOUNT",
  };
}

export default function DeleteAccountCard({
  idToken,
  onExportData,
  isExporting,
}: {
  idToken: string;
  onExportData: () => void;
  isExporting: boolean;
}) {
  const { showToast } = useToast();
  const [open, setOpen] = useState(false);
  const [preview, setPreview] = useState<DeletionPreview | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [typed, setTyped] = useState("");
  const [deleting, setDeleting] = useState(false);

  const phrase = preview?.confirmationPhrase ?? "DELETE MY ACCOUNT";
  const phraseMatches = typed.trim().toUpperCase() === phrase.toUpperCase();

  const loadPreview = useCallback(async () => {
    if (!idToken) return;
    setLoadingPreview(true);
    try {
      const data = await makeAuthenticatedRequest(
        "GET",
        "/f-api/v1/account/deletion-preview",
        idToken
      );
      const parsed = parsePreview(data);
      if (!parsed) throw new Error("Unexpected deletion preview");
      setPreview(parsed);
    } catch {
      showToast({
        type: "error",
        message: "Could not load your account summary",
        description: "Please try again in a moment, or contact us on Discord.",
      });
      setOpen(false);
    } finally {
      setLoadingPreview(false);
    }
  }, [idToken, showToast]);

  useEffect(() => {
    if (open) loadPreview();
  }, [open, loadPreview]);

  /** Remove this device's copy of the study data - the server never sees it. */
  const wipeLocalData = async () => {
    try {
      localStorage.clear();
      sessionStorage.clear();
    } catch {
      /* storage may be blocked; the account is still deleted server-side */
    }
    const names = new Set(LOCAL_DATABASES);
    try {
      // where the browser can list them, every hanabira-* store goes, including ones added after this list
      for (const db of (await indexedDB.databases?.()) ?? []) {
        if (db.name?.startsWith("hanabira-")) names.add(db.name);
      }
    } catch {
      /* listing unsupported: the known names above still go */
    }
    try {
      for (const name of names) indexedDB.deleteDatabase(name);
    } catch {
      /* same */
    }
  };

  const handleDelete = async () => {
    if (!phraseMatches || deleting) return;
    setDeleting(true);
    try {
      const result = await makeAuthenticatedRequest(
        "POST",
        "/f-api/v1/account/delete",
        idToken,
        { confirm: typed.trim() }
      );
      await wipeLocalData();
      showToast({
        type: "success",
        message: "Your learning data has been deleted",
        description: "Everything has been erased. Reloading now.",
      });
      void result;
      // Full navigation, not a router push: every cached client store should die with the page.
      setTimeout(() => {
        window.location.href = "/";
      }, 2500);
    } catch {
      setDeleting(false);
      showToast({
        type: "error",
        message: "Deletion failed",
        description:
          "Nothing was changed. Please try again, or contact us on Discord so we can remove it manually.",
      });
    }
  };

  return (
    <>
      <div className="bg-white dark:bg-[#3b4252] rounded-lg shadow-sm border border-gray-200 dark:border-[#4c566a] p-5">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] mb-1">
              Delete account
            </h2>
            <p className="text-sm text-gray-600 dark:text-[#81a1c1]">
              Permanently erase your account and all associated data. This cannot be undone.
            </p>
          </div>
          <button
            onClick={() => {
              setTyped("");
              setOpen(true);
            }}
            disabled={!idToken}
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 rounded-lg text-sm font-medium border border-red-200 dark:border-[#bf616a]/40 text-red-600 dark:text-[#bf616a] bg-red-50 dark:bg-[#bf616a]/20 hover:bg-red-100 dark:hover:bg-[#bf616a]/30 disabled:opacity-50 disabled:cursor-not-allowed transition-colors"
          >
            <TrashIcon className="w-4 h-4" />
            <span>Delete account…</span>
          </button>
        </div>
      </div>

      {open && (
        <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true">
          <div
            className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
            onClick={() => !deleting && setOpen(false)}
            aria-hidden="true"
          />
          <div className="flex min-h-full items-center justify-center p-4">
            <div className="relative bg-white dark:bg-[#3b4252] rounded-lg shadow-xl sm:max-w-lg sm:w-full overflow-hidden">
              <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a]">
                <h3 className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
                  <ExclamationTriangleIcon className="w-5 h-5 mr-2 text-red-600 dark:text-[#bf616a]" />
                  Delete your account
                </h3>
              </div>

              <div className="px-4 py-5 sm:p-6 space-y-4">
                {loadingPreview && (
                  <p className="text-sm text-blue-500 dark:text-[#88c0d0]">
                    Checking what would be erased…
                  </p>
                )}

                {preview && (
                  <>
                    <div>
                      <p className="text-sm text-gray-700 dark:text-[#d8dee9] mb-2">
                        This will permanently erase{" "}
                        <span className="font-semibold">{preview.totalRecords.toLocaleString()}</span>{" "}
                        records:
                      </p>
                      {preview.totalRecords > 0 ? (
                        <ul className="grid grid-cols-1 sm:grid-cols-2 gap-1 text-xs text-gray-600 dark:text-[#81a1c1]">
                          {Object.entries(preview.areas).map(([area, count]) => (
                            <li key={area} className="flex items-center justify-between bg-gray-50 dark:bg-[#2e3440] rounded px-2 py-1">
                              <span>{AREA_LABELS[area] ?? area}</span>
                              <span className="font-semibold">{count.toLocaleString()}</span>
                            </li>
                          ))}
                        </ul>
                      ) : (
                        <p className="text-sm text-gray-500 dark:text-[#81a1c1] italic">
                          No stored data found for this account.
                        </p>
                      )}
                    </div>

                    {preview.warnings.length > 0 && (
                      <ul className="space-y-2">
                        {preview.warnings.map((w) => (
                          <li
                            key={w}
                            className="flex items-start gap-2 text-sm bg-yellow-50 dark:bg-[#ebcb8b]/30 rounded-md p-3 text-gray-700 dark:text-[#d8dee9]"
                          >
                            <ExclamationTriangleIcon className="w-4 h-4 mt-0.5 shrink-0 text-yellow-600 dark:text-[#ebcb8b]" />
                            <span>{w}</span>
                          </li>
                        ))}
                      </ul>
                    )}

                    <button
                      onClick={onExportData}
                      disabled={isExporting}
                      className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] disabled:cursor-not-allowed transition-colors"
                    >
                      <ArrowDownTrayIcon className="w-4 h-4" />
                      <span>{isExporting ? "Preparing download…" : "Download my data first"}</span>
                    </button>

                    <div>
                      <label
                        htmlFor="delete-confirm"
                        className="block text-sm text-gray-700 dark:text-[#d8dee9] mb-1"
                      >
                        Type <span className="font-semibold">{phrase}</span> to confirm:
                      </label>
                      <input
                        id="delete-confirm"
                        type="text"
                        value={typed}
                        onChange={(e) => setTyped(e.target.value)}
                        autoComplete="off"
                        placeholder={phrase}
                        // `border` (not just border-gray-300): this project has no
                        // @tailwindcss/forms, so a colour alone renders a zero-width
                        // border - and the last gate before an irreversible action
                        // must unmistakably look like a field you have to fill in.
                        className="block w-full rounded-md py-2 px-3 border border-gray-300 dark:border-[#4c566a] bg-white dark:bg-[#434c5e] text-gray-900 dark:text-[#eceff4] placeholder-gray-400 dark:placeholder-[#81a1c1] focus:ring-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] focus:border-indigo-500 dark:focus:border-[#88c0d0]"
                      />
                    </div>
                  </>
                )}
              </div>

              <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
                <button
                  onClick={handleDelete}
                  disabled={!phraseMatches || deleting}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-sm font-medium transition-colors ${
                    phraseMatches && !deleting
                      ? "bg-red-600 dark:bg-[#bf616a] text-white hover:bg-red-700 dark:hover:bg-[#bf616a]/80"
                      : "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                  }`}
                >
                  <TrashIcon className="w-4 h-4" />
                  <span>{deleting ? "Deleting…" : "Delete my account permanently"}</span>
                </button>
                <button
                  onClick={() => setOpen(false)}
                  disabled={deleting}
                  className="mt-2 sm:mt-0 w-full sm:w-auto px-4 py-2 border border-gray-300 dark:border-[#4c566a] rounded-lg text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a] transition-colors"
                >
                  Cancel
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
