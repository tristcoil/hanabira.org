// The browser half of the OCR queue (flask modules/ocr_queue.py).
//
// A batch reserves its pages up front and the server refunds every page that
// does not come back as text, so what this client owes the reader is:
//
// - **Nothing is lost to a reload.** The job (id, pages, how far the upload got,
//   which results were already read) is kept in localStorage, and every result
//   is written to the page-OCR store by the page's content hash the moment it
//   arrives - so a volume that is not even open still gets its text. On the
//   next load the client re-attaches, reads what it missed, and - if the
//   volume is open again - finishes uploading.
// - **Stop means stop.** It cancels on the server, which drops the queued pages
//   and refunds them, instead of just walking away from a job that kept
//   spending quota.
// - **Only what is new.** Status is read with a cursor, not re-downloaded whole
//   every 2.5 seconds.

import { makeAuthenticatedRequest } from "@/utils/api";
import { putPageOcrMany } from "./db";
import { parseMokuroResult } from "./mokuro";
import type { OcrBlock } from "./types";

export interface QueuePage {
  index: number;
  hash: string;
  width: number;
  height: number;
  file: File;
}

export interface OcrJobView {
  volumeId: string;
  phase: "uploading" | "processing" | "done" | "cancelled" | "failed";
  total: number;
  uploaded: number;
  completed: number;
  succeeded: number;
  failed: number;
  /** Other readers served before this job's next page (round-robin). */
  tasksAhead: number;
  /** Pages handed back to the day's quota once the job settled. */
  refunded: number | null;
  error?: string;
}

interface PersistedJob {
  jobId: string;
  volumeId: string;
  total: number;
  uploaded: number;
  cursor: number;
  pages: { i: number; h: string; w: number; hh: number }[];
  at: number;
}

export interface QueueHooks {
  getToken: () => string;
  /** Freshly read pages (already stored by hash). */
  onPages: (volumeId: string, pages: { index: number; hash: string; blocks: OcrBlock[] }[]) => void;
  onView: (view: OcrJobView | null) => void;
  /** The job settled - done, cancelled or failed. */
  onFinish?: (view: OcrJobView) => void;
}

const STORE_KEY = "mangaOcrJob.v1";
const POLL_MS = 2500;
/** mokuro reads a page fine at this size, and the upload stays small. */
const MAX_UPLOAD_EDGE = 1800;
const UPLOAD_RETRIES = 3;

/** A page, downscaled to MAX_UPLOAD_EDGE and JPEG-encoded, as base64. */
export async function encodePageForOcr(file: File): Promise<string> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("Could not decode the page image"));
      el.src = url;
    });
    let w = img.naturalWidth;
    let h = img.naturalHeight;
    if (w > MAX_UPLOAD_EDGE || h > MAX_UPLOAD_EDGE) {
      const scale = MAX_UPLOAD_EDGE / Math.max(w, h);
      w = Math.round(w * scale);
      h = Math.round(h * scale);
    }
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")!.drawImage(img, 0, 0, w, h);
    return canvas.toDataURL("image/jpeg", 0.75).split(",")[1];
  } finally {
    URL.revokeObjectURL(url);
  }
}

function loadPersisted(): PersistedJob | null {
  try {
    const raw = localStorage.getItem(STORE_KEY);
    const job = raw ? (JSON.parse(raw) as PersistedJob) : null;
    return job && job.volumeId && Array.isArray(job.pages) ? job : null;
  } catch {
    return null;
  }
}

function persist(job: PersistedJob | null): void {
  try {
    if (job) localStorage.setItem(STORE_KEY, JSON.stringify(job));
    else localStorage.removeItem(STORE_KEY);
  } catch {
    // private mode: the batch still runs, it just cannot be picked up after a reload
  }
}

type ApiError = Error & { statusCode?: number; responseData?: Record<string, unknown> };

class OcrQueueClient {
  private hooks: QueueHooks | null = null;
  private job: PersistedJob | null = null;
  private files = new Map<number, File>();
  private view: OcrJobView | null = null;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private uploading = false;
  private polling = false;
  private stopped = false;

  attach(hooks: QueueHooks): void {
    this.hooks = hooks;
    hooks.onView(this.view);
  }

  current(): OcrJobView | null {
    return this.view;
  }

  /** Volume a job is working on, if any (running here or saved from a reload). */
  pendingVolume(): string | null {
    return this.job?.volumeId ?? loadPersisted()?.volumeId ?? null;
  }

  /** Start a batch. A saved job for another volume is cancelled (and refunded) first. */
  async start(volumeId: string, pages: QueuePage[]): Promise<void> {
    if (!pages.length) return;
    if (this.job) {
      if (this.job.volumeId === volumeId && this.view && (this.view.phase === "uploading" || this.view.phase === "processing")) return;
      await this.cancel();
    } else if (loadPersisted()) {
      this.job = loadPersisted();
      await this.cancel();
    }
    this.stopped = false;
    this.files = new Map(pages.map((p) => [p.index, p.file]));
    this.job = {
      jobId: "",
      volumeId,
      total: pages.length,
      uploaded: 0,
      cursor: 0,
      pages: pages.map((p) => ({ i: p.index, h: p.hash, w: p.width, hh: p.height })),
      at: Date.now(),
    };
    persist(this.job);
    this.setView({
      volumeId, phase: "uploading", total: pages.length, uploaded: 0, completed: 0,
      succeeded: 0, failed: 0, tasksAhead: 0, refunded: null,
    });
    void this.upload();
  }

  /**
   * Pick up a job saved by an earlier page load: read back whatever it
   * produced, and - when that volume's files are here - finish the upload.
   */
  resume(files?: { volumeId: string; byIndex: Map<number, File> }): void {
    if (!this.job) {
      const saved = loadPersisted();
      if (!saved) return;
      // A job older than the server keeps results for has nothing left to read.
      if (Date.now() - saved.at > 2 * 3600_000) {
        persist(null);
        return;
      }
      this.job = saved;
      this.stopped = false;
      this.setView({
        volumeId: saved.volumeId,
        phase: saved.uploaded < saved.total ? "uploading" : "processing",
        total: saved.total, uploaded: saved.uploaded, completed: 0, succeeded: 0,
        failed: 0, tasksAhead: 0, refunded: null,
      });
      this.schedulePoll(0);
    }
    if (files && this.job.volumeId === files.volumeId && this.job.uploaded < this.job.total) {
      for (const [i, f] of files.byIndex) this.files.set(i, f);
      void this.upload();
    }
  }

  /** Stop the batch: the server drops what is queued and refunds every page not read. */
  async cancel(): Promise<void> {
    const job = this.job;
    if (!job) return;
    this.stopped = true;
    let refunded: number | null = null;
    if (job.jobId) {
      try {
        const res = (await makeAuthenticatedRequest("POST", `/f-api/v1/mokuro-queue/cancel/${job.jobId}`, this.token())) as { refunded?: number | null };
        refunded = typeof res?.refunded === "number" ? res.refunded : null;
        // A page mid-read when Stop was pressed still arrives - keep it.
        await this.drain(job);
      } catch {
        // gone already: nothing left to refund or read
      }
    } else {
      refunded = 0;
    }
    this.finish("cancelled", { refunded });
  }

  private token(): string {
    return this.hooks?.getToken() ?? "";
  }

  private setView(view: OcrJobView | null): void {
    this.view = view;
    this.hooks?.onView(view);
  }

  private patchView(patch: Partial<OcrJobView>): void {
    if (this.view) this.setView({ ...this.view, ...patch });
  }

  private finish(phase: "done" | "cancelled" | "failed", patch: Partial<OcrJobView> = {}): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const view = this.view ? { ...this.view, ...patch, phase } : null;
    this.job = null;
    this.files = new Map();
    persist(null);
    this.setView(view);
    if (view) this.hooks?.onFinish?.(view);
  }

  private async upload(): Promise<void> {
    if (this.uploading) return;
    this.uploading = true;
    try {
      while (this.job && !this.stopped && this.job.uploaded < this.job.total) {
        const job = this.job;
        const page = job.pages[job.uploaded];
        const file = this.files.get(page.i);
        if (!file) return; // resumed without this volume's files: wait for it to open
        let attempt = 0;
        for (;;) {
          try {
            const image_b64 = await encodePageForOcr(file);
            if (this.job !== job || this.stopped) return;
            const res = (await makeAuthenticatedRequest("POST", "/f-api/v1/mokuro-queue/add-page", this.token(), {
              image_b64,
              job_id: job.jobId || null,
              page_index: page.i,
              total: job.total,
            })) as { job_id: string; queued?: number };
            if (!job.jobId) {
              job.jobId = res.job_id;
              this.schedulePoll();
            }
            // The server counts the pages it holds; a page re-sent after a
            // reload (its first answer lost) is acknowledged, not counted twice.
            job.uploaded = Math.min(job.total, Math.max(job.uploaded + 1, res.queued ?? 0));
            persist(job);
            this.patchView({ uploaded: job.uploaded, phase: job.uploaded >= job.total ? "processing" : "uploading" });
            break;
          } catch (err) {
            const e = err as ApiError;
            if (e.statusCode === 429) {
              this.finish("failed", { error: "The text service is busy - try again in a moment.", refunded: 0 });
              return;
            }
            if (e.statusCode === 409 || e.statusCode === 404) {
              // Closed or expired server-side (it settles and refunds on its own).
              this.stopped = true;
              this.patchView({ error: "The batch was closed before every page was sent - run it again for the rest." });
              return;
            }
            attempt += 1;
            if (attempt >= UPLOAD_RETRIES) {
              if (!job.jobId) {
                this.finish("failed", { error: e.message || "Could not send the pages" });
              } else {
                // What was sent is still being read; the server refunds the rest.
                this.stopped = true;
                void makeAuthenticatedRequest("POST", `/f-api/v1/mokuro-queue/cancel/${job.jobId}`, this.token()).catch(() => {});
                this.patchView({ error: "Some pages could not be sent - run it again for the rest." });
              }
              return;
            }
            await new Promise((r) => setTimeout(r, 1500 * attempt));
          }
        }
      }
    } finally {
      this.uploading = false;
    }
  }

  private schedulePoll(delay = POLL_MS): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => { void this.poll(); }, delay);
  }

  /** Read every result not seen yet. Returns the last status, or null. */
  private async drain(job: PersistedJob): Promise<Record<string, unknown> | null> {
    let status: Record<string, unknown> | null = null;
    for (let guard = 0; guard < 50; guard++) {
      status = (await makeAuthenticatedRequest(
        "GET",
        `/f-api/v1/mokuro-queue/status/${job.jobId}?since=${job.cursor}`,
        this.token()
      )) as Record<string, unknown>;
      const results = (status.results as Record<string, unknown>[] | undefined) ?? [];
      const pages: { index: number; hash: string; blocks: OcrBlock[] }[] = [];
      let failed = 0;
      let reason: string | undefined;
      for (const r of results) {
        if (r.error) {
          failed++;
          reason ??= typeof r.error_reason === "string" ? r.error_reason : undefined;
          continue;
        }
        const meta = job.pages.find((p) => p.i === r.page_index);
        if (!meta) continue;
        pages.push({ index: meta.i, hash: meta.h, blocks: parseMokuroResult(r, meta.w, meta.hh) });
      }
      if (pages.length) {
        await putPageOcrMany(pages.map((p) => ({ hash: p.hash, blocks: p.blocks }))).catch(() => {});
        this.hooks?.onPages(job.volumeId, pages);
      }
      job.cursor = typeof status.cursor === "number" ? status.cursor : job.cursor + results.length;
      if (this.job === job) persist(job);
      this.patchView({
        completed: Number(status.completed ?? 0),
        succeeded: Number(status.succeeded ?? 0),
        tasksAhead: Number(status.tasks_ahead ?? 0),
        failed: (this.view?.failed ?? 0) + failed,
        ...(reason ? { error: reason } : {}),
      });
      if (!(Number(status.results_total ?? 0) > job.cursor)) break;
    }
    return status;
  }

  private async poll(): Promise<void> {
    const job = this.job;
    if (!job || this.polling) return;
    if (!job.jobId) return; // the first upload schedules polling once the job exists
    this.polling = true;
    try {
      const status = await this.drain(job);
      if (this.job !== job) return;
      const state = String(status?.status ?? "");
      if (state === "done" || state === "cancelled" || state === "expired") {
        const refunded = typeof status?.refunded === "number" ? (status.refunded as number) : null;
        this.finish(state === "done" ? "done" : "cancelled", { refunded });
        return;
      }
    } catch (err) {
      const e = err as ApiError;
      if (e.statusCode === 404 && this.job === job) {
        this.finish("failed", { error: "This batch expired before its pages could be read back." });
        return;
      }
      // transient: try again on the next tick
    } finally {
      this.polling = false;
    }
    if (this.job === job) this.schedulePoll();
  }
}

/** One queue client per tab: a batch outlives the volume that started it. */
export const ocrQueue = new OcrQueueClient();
