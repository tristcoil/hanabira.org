"use client";

// The contextual text control. It appears only when there is something to say:
// this page has no text yet (and how to get it), a batch is reading pages (and
// how to stop it), or today's pages are used up (and what that costs to lift).
// Everything else about reading text lives in the ⋯ menu.

import { DocumentTextIcon, XMarkIcon } from "@heroicons/react/24/outline";
import { currentVisible, useReader } from "./store";
import { MAX_BATCH, pagesWithoutText, readRemainingPages, readVisiblePages, stopBatch } from "./ocr";

const PILL =
  "pointer-events-auto flex max-w-[calc(100vw-1.5rem)] flex-wrap items-center gap-x-3 gap-y-1 rounded-2xl border border-gray-200 bg-white/95 px-4 py-2 text-sm text-gray-700 shadow-lg backdrop-blur-sm dark:border-[#4c566a] dark:bg-[#3b4252]/95 dark:text-[#d8dee9]";
const LINK = "font-medium text-indigo-600 hover:text-indigo-800 dark:text-[#88c0d0] dark:hover:text-[#5e81ac]";

export default function OcrPill() {
  const resolved = useReader((s) => s.auth.resolved);
  const job = useReader((s) => s.job);
  const volumeId = useReader((s) => s.volume?.id);
  const notice = useReader((s) => s.ocrNotice);
  const singleOcr = useReader((s) => s.singleOcr);
  const autoOcr = useReader((s) => s.settings.autoOcr);
  const chrome = useReader((s) => s.chrome);
  const panelOpen = useReader((s) => s.panel.open);
  const touch = useReader((s) => s.viewport.touch);
  const missing = useReader((s) => currentVisible(s).filter((i) => s.ocr[i] === undefined).length);
  const set = useReader.getState().set;

  const running = job && (job.phase === "uploading" || job.phase === "processing");
  const bottom = touch ? (panelOpen ? "hidden" : chrome ? "bottom-28" : "bottom-5") : chrome ? "bottom-28" : "bottom-6";

  let body: React.ReactNode = null;
  if (notice) {
    body = <span>{notice}</span>;
  } else if (running && job) {
    const done = job.phase === "uploading" ? job.uploaded : job.completed;
    body = (
      <>
        <span className="tabular-nums">
          {job.phase === "uploading" ? "Sending pages" : "Reading pages"} {done} of {job.total}
          {job.volumeId !== volumeId ? " (another volume)" : ""}
        </span>
        <span className="h-1.5 w-24 overflow-hidden rounded-full bg-gray-200 dark:bg-[#2e3440]">
          <span className="block h-full rounded-full bg-indigo-500 transition-all dark:bg-[#88c0d0]" style={{ width: `${(done / Math.max(1, job.total)) * 100}%` }} />
        </span>
        {job.tasksAhead > 0 && <span className="text-xs text-gray-500 dark:text-[#81a1c1]">{job.tasksAhead} reader{job.tasksAhead === 1 ? "" : "s"} ahead</span>}
        <button type="button" onClick={stopBatch} className="text-xs font-medium text-red-600 hover:text-red-700 dark:text-[#bf616a]">
          Stop
        </button>
      </>
    );
  } else if (singleOcr) {
    body = <span>Reading the text of this page…</span>;
  } else if (missing > 0 && resolved && !autoOcr) {
    const remaining = pagesWithoutText().length;
    body = (
      <>
        <DocumentTextIcon className="h-4 w-4 text-gray-400 dark:text-[#81a1c1]" aria-hidden="true" />
        <span>No text on this page yet.</span>
        <button type="button" onClick={() => void readVisiblePages()} className={LINK}>
          Read it
        </button>
        {remaining > missing && (
          <button type="button" onClick={() => void readRemainingPages()} className={LINK}>
            Read {remaining > MAX_BATCH ? `the next ${MAX_BATCH}` : `all ${remaining}`}
          </button>
        )}
      </>
    );
  }

  if (!body) return null;
  const dismissable = Boolean(notice);
  return (
    <div className={`pointer-events-none absolute inset-x-0 z-20 flex justify-center px-3 transition-all duration-200 ${bottom}`}>
      <div className={PILL} role="status">
        {body}
        {dismissable && (
          <button type="button" onClick={() => set({ ocrNotice: "" })} aria-label="Dismiss" className="text-gray-400 hover:text-gray-600 dark:text-[#81a1c1] dark:hover:text-[#eceff4]">
            <XMarkIcon className="h-4 w-4" />
          </button>
        )}
      </div>
    </div>
  );
}
