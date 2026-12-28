"use client";

import React, { useCallback, useEffect, useId, useRef, useState } from "react";
import axios from "axios";
import Link from "next/link";
import { useUser } from "@/lib/localUser";
import { fetchTokenForPrincipal } from "@/utils/api";
import { useOptionalDashboardSession } from "@/features/dashboard/shared/session";
import { writeWordStatus } from "@/features/familiarity/statusWrites";
import { useToast } from "@/components/ui/ToastProvider";
import { htmlLang, parseStudyLang } from "@/lib/studyLang";
import {
  ArrowUpTrayIcon,
  CheckCircleIcon,
  DocumentArrowUpIcon,
  XMarkIcon,
} from "@heroicons/react/24/outline";

interface ParsedWord {
  word: string;
  reading: string | null;
  current: "known" | "seen" | "unknown" | null;
  inSrs: boolean;
  jlpt: string | null;
}

interface ParseResult {
  fileType: string;
  noteCount: number;
  words: ParsedWord[];
  counts: { total: number; new: number; alreadyKnown: number; alreadyTracked: number };
  jlptBreakdown: Record<string, number>;
  truncated: boolean;
}

interface AnkiImportModalProps {
  open: boolean;
  onClose: () => void;
  /** Called after a successful import so the parent can refetch its data. */
  onImported?: () => void;
  defaultLang?: "jp";
}

type Step = "upload" | "preview" | "importing" | "done";

const COMMIT_CHUNK = 2000;

export default function AnkiImportModal({
  open,
  onClose,
  onImported,
  defaultLang = "jp",
}: AnkiImportModalProps) {
  const { user } = useUser();
  const userId = user?.sub || "";
  const { showToast } = useToast();
  // The dashboard's verified session when it belongs to this account; elsewhere this account's own token.
  const session = useOptionalDashboardSession();
  const sessionToken = session && session.sub === userId ? session.idToken : "";
  const [ownToken, setOwnToken] = useState("");
  const idToken = sessionToken || ownToken;
  const titleId = useId();
  const dropZoneRef = useRef<HTMLButtonElement>(null);

  const [step, setStep] = useState<Step>("upload");
  const [lang, setLang] = useState<"jp">(defaultLang);
  const [parsing, setParsing] = useState(false);
  const [parseError, setParseError] = useState<string | null>(null);
  const [result, setResult] = useState<ParseResult | null>(null);
  const [fileName, setFileName] = useState("");
  const [importStatus, setImportStatus] = useState<"known" | "seen">("known");
  const [skipKnown, setSkipKnown] = useState(true);
  const [progress, setProgress] = useState(0);
  const [importedCount, setImportedCount] = useState(0);
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setOwnToken("");
    if (!userId || sessionToken) return;
    let cancelled = false;
    fetchTokenForPrincipal(userId)
      .then((token) => {
        if (!cancelled) setOwnToken(token);
      })
      .catch(() => {
        /* no usable token: handleFile says "Login required" */
      });
    return () => {
      cancelled = true;
    };
  }, [userId, sessionToken]);

  useEffect(() => {
    if (open) {
      setStep("upload");
      setParseError(null);
      setResult(null);
      setFileName("");
      setProgress(0);
      setImportedCount(0);
      setLang(defaultLang);
    }
  }, [open, defaultLang]);

  // Keyboard: focus starts on the file picker, Escape closes (not mid-import).
  const closeRef = useRef(onClose);
  closeRef.current = onClose;
  useEffect(() => {
    if (open && step === "upload") dropZoneRef.current?.focus();
  }, [open, step]);
  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && step !== "importing") closeRef.current();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [open, step]);

  const handleFile = useCallback(
    async (file: File) => {
      if (!idToken) {
        showToast({ type: "error", message: "Not ready yet", description: "Please try again in a moment." });
        return;
      }
      setParsing(true);
      setParseError(null);
      setFileName(file.name);
      try {
        const form = new FormData();
        form.append("file", file);
        form.append("lang", lang);
        const res = await axios.post("/f-api/v1/anki-import/parse", form, {
          headers: { Authorization: `Bearer ${idToken}` },
        });
        setResult(res.data);
        setStep("preview");
      } catch (err: unknown) {
        const msg = axios.isAxiosError(err)
          ? err.response?.data?.error || "Failed to parse the file"
          : "Failed to parse the file";
        setParseError(msg);
      } finally {
        setParsing(false);
      }
    },
    [idToken, lang, showToast]
  );

  const wordsToImport = React.useMemo(() => {
    if (!result) return [];
    return skipKnown
      ? result.words.filter((w) => w.current !== "known")
      : result.words;
  }, [result, skipKnown]);

  const handleImport = useCallback(async () => {
    if (!idToken || wordsToImport.length === 0) return;
    setStep("importing");
    setProgress(0);
    const words = wordsToImport.map((w) => w.word);
    let done = 0;
    try {
      for (let i = 0; i < words.length; i += COMMIT_CHUNK) {
        const chunk = words.slice(i, i + COMMIT_CHUNK);
        // The gateway invalidates the familiarity caches per committed chunk,
        // so partially-failed imports still recolor other surfaces.
        await writeWordStatus({
          idToken,
          words: chunk,
          status: importStatus,
          lang,
          source: "anki_import",
        });
        done += chunk.length;
        setProgress(Math.round((done / words.length) * 100));
      }
      setImportedCount(done);
      setStep("done");
      showToast({
        type: "success",
        message: "Anki deck imported",
        description: `${done.toLocaleString()} words marked as ${importStatus === "known" ? "known" : "seen"}.`,
      });
      onImported?.();
    } catch {
      showToast({
        type: "error",
        message: "Import failed",
        description: done > 0 ? `${done.toLocaleString()} words were imported before the error. You can retry safely.` : "Please try again.",
      });
      setStep("preview");
    }
  }, [idToken, wordsToImport, importStatus, lang, showToast, onImported]);

  if (!open) return null;

  const sampleWords = result?.words.slice(0, 50) || [];

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto" role="dialog" aria-modal="true" aria-labelledby={titleId}>
      <div
        className="fixed inset-0 bg-gray-500 dark:bg-black bg-opacity-75 dark:bg-opacity-80 transition-opacity"
        onClick={step === "importing" ? undefined : onClose}
        aria-hidden="true"
      />
      <div className="flex min-h-full items-center justify-center p-4">
        <div className="relative bg-white dark:bg-[#3b4252] shadow-xl dark:shadow-lg rounded-lg overflow-hidden sm:max-w-2xl w-full">
          {/* Header */}
          <div className="px-4 py-5 sm:px-6 border-b border-gray-200 dark:border-[#4c566a] flex justify-between items-center">
            <h3 id={titleId} className="text-lg font-medium text-gray-900 dark:text-[#eceff4] flex items-center">
              <DocumentArrowUpIcon className="w-5 h-5 mr-2" />
              Import from Anki
            </h3>
            <button
              type="button"
              onClick={onClose}
              disabled={step === "importing"}
              aria-label="Close"
              className="text-gray-400 dark:text-[#81a1c1] hover:text-gray-600 dark:hover:text-[#88c0d0] transition-colors"
            >
              <XMarkIcon className="w-5 h-5" />
            </button>
          </div>

          {/* Body */}
          <div className="px-4 py-5 sm:p-6">
            {step === "upload" && (
              <div>
                {/* A real button: keyboard and switch users open the picker with Enter or Space. */}
                <button
                  ref={dropZoneRef}
                  type="button"
                  onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
                  onDragLeave={() => setDragOver(false)}
                  onDrop={(e) => {
                    e.preventDefault();
                    setDragOver(false);
                    const f = e.dataTransfer.files?.[0];
                    if (f) handleFile(f);
                  }}
                  onClick={() => fileInputRef.current?.click()}
                  className={`block w-full cursor-pointer rounded-lg border-2 border-dashed p-8 text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 dark:focus-visible:ring-[#88c0d0] ${
                    dragOver
                      ? "border-blue-400 dark:border-[#5e81ac] bg-blue-50 dark:bg-[#5e81ac]/20"
                      : "border-gray-300 dark:border-[#4c566a] hover:border-blue-400 dark:hover:border-[#5e81ac] hover:bg-blue-50 dark:hover:bg-[#434c5e]"
                  }`}
                >
                  <ArrowUpTrayIcon className="w-8 h-8 mx-auto mb-3 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
                  {parsing ? (
                    <span className="block text-sm text-blue-500 dark:text-[#88c0d0]">
                      Reading {fileName}…
                    </span>
                  ) : (
                    <>
                      <span className="block text-sm font-medium text-gray-700 dark:text-[#eceff4]">
                        Drop your Anki deck here, or choose a file
                      </span>
                      <span className="mt-1 block text-xs text-gray-500 dark:text-[#81a1c1]">
                        .apkg deck exports and plain-text exports (.txt / .csv / .tsv) are supported
                      </span>
                    </>
                  )}
                </button>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".apkg,.colpkg,.txt,.csv,.tsv"
                  className="hidden"
                  tabIndex={-1}
                  aria-hidden="true"
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) handleFile(f);
                    e.target.value = "";
                  }}
                />
                {parseError && (
                  <div className="mt-3 rounded-md p-3 bg-red-50 dark:bg-[#bf616a]/20 text-sm text-red-600 dark:text-[#bf616a]">
                    {parseError}
                  </div>
                )}
                <p className="mt-4 text-xs text-gray-500 dark:text-[#81a1c1]">
                  We only read the words on your cards to mark them as already known -
                  your deck, review history and media are not stored. In Anki:
                  File → Export → Anki Deck Package (.apkg).
                </p>
              </div>
            )}

            {step === "preview" && result && (
              <div>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs mb-4">
                  <div className="bg-blue-50 dark:bg-[#5e81ac]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Words found:</span>{" "}
                    <span className="text-gray-700 dark:text-[#d8dee9]">{result.counts.total.toLocaleString()}</span>
                  </div>
                  <div className="bg-green-50 dark:bg-[#a3be8c]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">New:</span>{" "}
                    <span className="text-gray-700 dark:text-[#d8dee9]">{result.counts.new.toLocaleString()}</span>
                  </div>
                  <div className="bg-yellow-50 dark:bg-[#ebcb8b]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Already known:</span>{" "}
                    <span className="text-gray-700 dark:text-[#d8dee9]">{result.counts.alreadyKnown.toLocaleString()}</span>
                  </div>
                  <div className="bg-purple-50 dark:bg-[#b48ead]/30 p-2 rounded">
                    <span className="font-semibold text-gray-900 dark:text-[#eceff4]">Notes read:</span>{" "}
                    <span className="text-gray-700 dark:text-[#d8dee9]">{result.noteCount.toLocaleString()}</span>
                  </div>
                </div>

                {Object.keys(result.jlptBreakdown).length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mb-4">
                    {["N5", "N4", "N3", "N2", "N1"]
                      .filter((l) => result.jlptBreakdown[l])
                      .map((l) => (
                        <span
                          key={l}
                          className="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-green-50 dark:bg-[#a3be8c]/30 text-gray-700 dark:text-[#d8dee9]"
                        >
                          JLPT {l}: {result.jlptBreakdown[l].toLocaleString()}
                        </span>
                      ))}
                  </div>
                )}

                <div className="rounded-md p-3 bg-gray-50 dark:bg-[#2e3440] max-h-40 overflow-y-auto mb-4">
                  <div className="flex flex-wrap gap-1.5">
                    {sampleWords.map((w) => (
                      <span
                        key={w.word}
                        className={`inline-flex items-center px-2 py-0.5 rounded text-xs ${
                          w.current === "known"
                            ? "bg-green-50 dark:bg-[#a3be8c]/30 text-gray-500 dark:text-[#a3be8c] line-through"
                            : "bg-white dark:bg-[#434c5e] text-gray-800 dark:text-[#eceff4]"
                        }`}
                        title={w.reading || undefined}
                        lang={htmlLang(parseStudyLang(lang) ?? "ja")}
                      >
                        {w.word}
                      </span>
                    ))}
                    {result.words.length > sampleWords.length && (
                      <span className="text-xs text-gray-500 dark:text-[#81a1c1] self-center">
                        +{(result.words.length - sampleWords.length).toLocaleString()} more
                      </span>
                    )}
                  </div>
                </div>

                <div className="space-y-3">
                  <div className="flex flex-wrap items-center gap-3">
                    <span className="text-sm text-gray-700 dark:text-[#d8dee9]">Mark words as:</span>
                    <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-[#d8dee9] cursor-pointer">
                      <input
                        type="radio"
                        name="import-status"
                        checked={importStatus === "known"}
                        onChange={() => setImportStatus("known")}
                        className="text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                      />
                      Known <span className="text-xs text-gray-400 dark:text-[#81a1c1]">(recommended)</span>
                    </label>
                    <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-[#d8dee9] cursor-pointer">
                      <input
                        type="radio"
                        name="import-status"
                        checked={importStatus === "seen"}
                        onChange={() => setImportStatus("seen")}
                        className="text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                      />
                      Seen <span className="text-xs text-gray-400 dark:text-[#81a1c1]">(still learning)</span>
                    </label>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-sm text-gray-700 dark:text-[#d8dee9] cursor-pointer">
                    <input
                      type="checkbox"
                      checked={skipKnown}
                      onChange={(e) => setSkipKnown(e.target.checked)}
                      className="rounded text-indigo-600 focus:ring-indigo-500 dark:focus:ring-[#88c0d0]"
                    />
                    Skip the {result.counts.alreadyKnown.toLocaleString()} words already marked known
                  </label>
                  {result.truncated && (
                    <p className="text-xs text-yellow-700 dark:text-[#ebcb8b]">
                      This deck is very large - only the first 20,000 words were read.
                    </p>
                  )}
                </div>
              </div>
            )}

            {step === "importing" && (
              <div className="py-6 text-center">
                <p className="text-sm text-gray-700 dark:text-[#d8dee9] mb-3">
                  Importing {wordsToImport.length.toLocaleString()} words…
                </p>
                <div className="w-full bg-gray-200 dark:bg-[#4c566a] rounded-full h-2 overflow-hidden">
                  <div
                    className="bg-indigo-600 dark:bg-[#5e81ac] h-2 transition-all"
                    style={{ width: `${progress}%` }}
                  />
                </div>
                <p className="mt-2 text-xs text-gray-500 dark:text-[#81a1c1]">{progress}%</p>
              </div>
            )}

            {step === "done" && (
              <div className="py-4 text-center">
                <CheckCircleIcon className="w-10 h-10 mx-auto mb-2 text-green-500 dark:text-[#a3be8c]" />
                <p className="text-lg font-medium text-gray-900 dark:text-[#eceff4]">
                  {importedCount.toLocaleString()} words imported
                </p>
                <p className="mt-1 text-sm text-gray-600 dark:text-[#d8dee9]">
                  Hanabira now knows what you already {importStatus === "known" ? "know" : "have seen"} -
                  the text parser, videos and your knowledge map use this immediately.
                </p>
                <div className="mt-4 flex justify-center gap-4 text-sm">
                  <Link href="/user-dashboard?tab=words" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                    Browse your words →
                  </Link>
                  <Link href="/knowledge-map" className="text-indigo-600 dark:text-[#88c0d0] hover:text-indigo-800 dark:hover:text-[#5e81ac]">
                    View knowledge map →
                  </Link>
                </div>
              </div>
            )}
          </div>

          {/* Footer */}
          <div className="bg-gray-50 dark:bg-[#2e3440] px-4 py-3 sm:px-6 sm:flex sm:flex-row-reverse gap-2">
            {step === "preview" && (
              <>
                <button
                  type="button"
                  onClick={handleImport}
                  disabled={wordsToImport.length === 0}
                  className={`w-full sm:w-auto inline-flex items-center justify-center px-4 py-2 text-sm font-medium rounded shadow-sm focus:outline-none focus:ring-2 focus:ring-offset-2 focus:ring-indigo-500 dark:focus:ring-[#88c0d0] ${
                    wordsToImport.length === 0
                      ? "bg-gray-100 dark:bg-[#434c5e] text-gray-400 dark:text-[#81a1c1] cursor-not-allowed"
                      : "text-white bg-indigo-600 dark:bg-[#5e81ac] hover:bg-indigo-700 dark:hover:bg-[#81a1c1]"
                  }`}
                >
                  Import {wordsToImport.length.toLocaleString()} words
                </button>
                <button
                  type="button"
                  onClick={() => { setStep("upload"); setResult(null); }}
                  className="mt-2 sm:mt-0 w-full sm:w-auto inline-flex items-center justify-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
                >
                  Choose another file
                </button>
              </>
            )}
            {(step === "upload" || step === "done") && (
              <button
                type="button"
                onClick={onClose}
                className="w-full sm:w-auto inline-flex items-center justify-center px-3 py-1.5 border border-gray-300 dark:border-[#4c566a] rounded-md text-sm text-gray-700 dark:text-[#eceff4] bg-white dark:bg-[#434c5e] hover:bg-gray-50 dark:hover:bg-[#4c566a]"
              >
                {step === "done" ? "Done" : "Cancel"}
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
