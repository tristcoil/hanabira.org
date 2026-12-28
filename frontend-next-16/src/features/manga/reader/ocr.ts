// Reading the text of a page (mokuro OCR, server-side).
//
// Two paths: one page at a time (the page in front of the reader), and a batch
// through the queue for everything still without text. A batch starts at the
// page in hand and wraps round.

import { makeAuthenticatedRequest } from "@/utils/api";
import { encodePageForOcr, ocrQueue, type OcrJobView, type QueuePage } from "../ocrQueue";
import { parseMokuroResult } from "../mokuro";
import type { OcrBlock } from "../types";
import { notify } from "./notify";
import { currentVisible, useReader } from "./store";
import { onVolumeLoaded, storePageText } from "./volume";

/** Pages per batch job - the server's cap. */
export const MAX_BATCH = 200;

const get = () => useReader.getState();


/** Listeners for freshly read text (library sync pushes it to the account). */
const textHooks = new Set<(pages: { index: number; hash: string; blocks: OcrBlock[] }[]) => void>();
export function onPageTextRead(fn: (pages: { index: number; hash: string; blocks: OcrBlock[] }[]) => void): () => void {
  textHooks.add(fn);
  return () => textHooks.delete(fn);
}

/**
 * Read the visible pages that have no text (or, forced, re-read the page in
 * hand).
 */
export async function readVisiblePages(opts: { force?: boolean } = {}): Promise<void> {
  const s = get();
  if (!s.pages.length || s.singleOcr) return;
  const targets = opts.force
    ? [s.selection?.page ?? s.current]
    : currentVisible(s).filter((i) => s.ocr[i] === undefined);
  if (!targets.length) return;
  s.set({ singleOcr: targets, ocrNotice: "" });
  const epoch = s.epoch;
  try {
    for (const index of targets) {
      const page = get().pages[index];
      if (!page) continue;
      const image_b64 = await encodePageForOcr(page.file);
      const res = (await makeAuthenticatedRequest("POST", "/f-api/v1/mokuro-ocr", get().auth.idToken, { image_b64 })) as Record<string, unknown>;
      if (get().epoch !== epoch) return;
      const blocks = parseMokuroResult(res, page.naturalWidth, page.naturalHeight);
      const hash = get().pageHashes[index];
      storePageText([{ index, hash, blocks }]);
      for (const hook of textHooks) hook([{ index, hash, blocks }]);
      if (!blocks.length) get().set({ ocrNotice: "No text found on this page - it may be all artwork." });
    }
  } catch (err) {
    const e = err as Error;
    if (get().epoch !== epoch) return;
    get().set({ ocrNotice: `Could not read this page: ${e.message || "the text service did not answer"}` });
  } finally {
    if (get().epoch === epoch) get().set({ singleOcr: null });
  }
}

/**
 * Correct a bubble's text by hand (OCR slips on stylised lettering). The fix is
 * kept like any other page text - by the page's hash, and synced - and the
 * bubble stays selected.
 */
export function replaceBlockText(page: number, block: OcrBlock, text: string): void {
  const clean = text.trim();
  if (!clean || clean === block.text) return;
  const s = get();
  const blocks = s.ocr[page];
  if (!blocks) return;
  const edited: OcrBlock = { ...block, text: clean, lines: clean.split(/\n+/) };
  const next = blocks.map((b) => b === block ? edited : b);
  const hash = s.pageHashes[page];
  storePageText([{ index: page, hash, blocks: next }]);
  if (hash) for (const hook of textHooks) hook([{ index: page, hash, blocks: next }]);
  get().select(page, edited);
}

/** Pages still without text, from the page in hand to the end, then the ones before it. */
export function pagesWithoutText(): number[] {
  const s = get();
  const n = s.pages.length;
  const order: number[] = [];
  for (let k = 0; k < n; k++) {
    const i = (s.current + k) % n;
    if (s.ocr[i] === undefined) order.push(i);
  }
  return order;
}

/** Queue the pages without text. */
export async function readRemainingPages(): Promise<void> {
  const s = get();
  if (!s.volume) return;
  const batch = pagesWithoutText().slice(0, MAX_BATCH);
  if (!batch.length) return;
  const pages: QueuePage[] = batch.map((i) => ({
    index: i,
    hash: s.pageHashes[i],
    width: s.pages[i].naturalWidth,
    height: s.pages[i].naturalHeight,
    file: s.pages[i].file,
  }));
  s.set({ ocrNotice: "" });
  await ocrQueue.start(s.volume.id, pages);
}

export function stopBatch(): void {
  void ocrQueue.cancel();
}

/** Finished-batch listeners (the word list rebuilds itself from new text). */
const finishHooks = new Set<(view: OcrJobView) => void>();
export function onBatchFinished(fn: (view: OcrJobView) => void): () => void {
  finishHooks.add(fn);
  return () => finishHooks.delete(fn);
}

let attached = false;

/** Connect the tab's queue client to the store (once per page load). */
export function attachOcrQueue(): void {
  if (attached) return;
  attached = true;
  ocrQueue.attach({
    getToken: () => get().auth.idToken,
    onPages: (volumeId, pages) => {
      // Already stored by hash by the client; this only updates the open volume.
      if (get().volume?.id === volumeId) get().setPageOcr(pages);
      for (const hook of textHooks) hook(pages);
    },
    onView: (view) => get().set({ job: view }),
    onFinish: (view) => {
      if (view.phase === "done") {
        notify({
          type: view.failed ? "info" : "success",
          message: `${view.succeeded} page${view.succeeded === 1 ? "" : "s"} read`,
          description: view.failed
            ? `${view.failed} could not be read${view.error ? ` (${view.error})` : ""}.`
            : "Tap any bubble to read it.",
          duration: 7000,
        });
      } else if (view.phase === "cancelled") {
        notify({
          type: "info",
          message: "Stopped",
          description: "Nothing more will be read.",
          duration: 6000,
        });
      } else if (view.phase === "failed" && view.error) {
        get().set({ ocrNotice: view.error });
      }
      // The pill lingers a moment, then clears.
      setTimeout(() => {
        const job = get().job;
        if (job && job.phase !== "uploading" && job.phase !== "processing") get().set({ job: null });
      }, 4000);
      for (const hook of finishHooks) hook(view);
    },
  });
  onVolumeLoaded(({ id, files }) => ocrQueue.resume({ volumeId: id, byIndex: files }));
  ocrQueue.resume();
}
