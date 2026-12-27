"use client";

// Keeping the shelf in step across a reader's devices (features/manga/librarySync).
//
// - The shelf pulls the account's library and merges it in: newer positions
//   and titles win, volumes read elsewhere appear as cards that open as soon
//   as their files are picked here, removals propagate.
// - Opening a volume adopts what the account knows about it - the page it was
//   left on, its word list, and the text of any page already read on another
//   device - and sends up what this device has.
// - Changes go up after a short pause, and on the way out.
//
// Text and counters only. The sample manga is everyone's and is never synced.

import { useEffect } from "react";
import { deleteVolume, getAllVolumes, getVolume, patchVolume, type MangaVolumeRecord } from "../db";
import {
  deviceId,
  deleteRemoteVolume,
  lookupRemoteOcr,
  pullLibrary,
  pullVolume,
  pushPageOcr,
  pushVolumes,
  toPush,
} from "../librarySync";
import { VOCAB_VERSION } from "../volumeVocab";
import type { OcrBlock } from "../types";
import { notify } from "./notify";
import { useReader } from "./store";
import { onVolumeClosing, onVolumeLoaded, onVolumeRemoved, persistNow, refreshLibrary, storePageText } from "./volume";
import { onPageTextRead } from "./ocr";
import { setVocabPages } from "./vocabPages";

const get = () => useReader.getState();
const PUSH_DELAY_MS = 5000;

function enabled(): boolean {
  const s = get();
  return s.auth.loggedIn && Boolean(s.auth.idToken) && s.settings.sync;
}

/** Merge the account's shelf into this browser's. */
export async function syncLibrary(): Promise<void> {
  if (!enabled()) return;
  const token = get().auth.idToken;
  let remote: Awaited<ReturnType<typeof pullLibrary>>;
  try {
    remote = await pullLibrary(token);
  } catch {
    return; // offline or signed out - the local shelf is still whole
  }
  const local = await getAllVolumes();
  const byKey = new Map(local.filter((v) => v.contentKey).map((v) => [v.contentKey!, v]));

  for (const t of remote.tombstones) {
    const rec = byKey.get(t.key);
    if (rec && !rec.isSample && (rec.updatedAt ?? 0) <= t.deletedAt) {
      await deleteVolume(rec.id).catch(() => {});
      byKey.delete(t.key);
    }
  }
  for (const r of remote.volumes) {
    const rec = byKey.get(r.key);
    if (!rec) {
      await patchVolume(`r:${r.key}`, {
        title: r.title || "Untitled volume",
        titleLocked: r.titleLocked,
        titleAt: r.titleAt,
        ...(r.seriesTitle ? { seriesTitle: r.seriesTitle } : {}),
        pageCount: r.pageCount,
        lastPage: r.lastPage,
        posAt: r.posAt,
        contentKey: r.key,
        remoteTotals: r.totals,
        remoteOnly: true,
        updatedAt: r.updatedAt,
      }).catch(() => {});
      continue;
    }
    const patch: Partial<MangaVolumeRecord> = { remoteTotals: r.totals };
    if (r.posAt > (rec.posAt ?? 0) && r.lastPage < Math.max(rec.pageCount, 1)) {
      patch.lastPage = r.lastPage;
      patch.posAt = r.posAt;
    }
    if (r.title && r.titleAt > (rec.titleAt ?? 0)) {
      patch.title = r.title;
      patch.titleLocked = r.titleLocked;
      patch.titleAt = r.titleAt;
    }
    if (r.seriesTitle && !rec.seriesTitle) patch.seriesTitle = r.seriesTitle;
    await patchVolume(rec.id, { ...patch, updatedAt: Math.max(rec.updatedAt ?? 0, r.updatedAt ?? 0) }).catch(() => {});
  }

  const remoteByKey = new Map(remote.volumes.map((r) => [r.key, r]));
  const outgoing = (await getAllVolumes()).filter((v) => {
    if (!v.contentKey || v.remoteOnly || v.isSample) return false;
    const r = remoteByKey.get(v.contentKey);
    return !r || (v.updatedAt ?? 0) > (r.updatedAt ?? 0);
  });
  if (outgoing.length) await pushVolumes(token, outgoing).catch(() => {});
  await refreshLibrary();
}

// ── The open volume ─────────────────────────────────────────────────────────

let pushTimer: ReturnType<typeof setTimeout> | null = null;

async function pushOpenVolume(keepalive = false): Promise<void> {
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = null;
  const s = get();
  if (!enabled() || !s.volume || s.volume.isSample) return;
  await persistNow();
  const record = await getVolume(s.volume.id).catch(() => undefined);
  if (!record) return;
  if (keepalive) {
    const payload = toPush(record);
    if (!payload) return;
    void fetch("/f-api/v1/manga/library", {
      method: "POST",
      keepalive: true,
      headers: { Authorization: `Bearer ${s.auth.idToken}`, "Content-Type": "application/json" },
      body: JSON.stringify({ volumes: [payload] }),
    }).catch(() => {});
    return;
  }
  const [view] = await pushVolumes(s.auth.idToken, [record]).catch(() => []);
  if (view && get().volume?.id === record.id) {
    patchVolume(record.id, { remoteTotals: view.totals, updatedAt: record.updatedAt }).catch(() => {});
  }
}

export function schedulePush(): void {
  if (!enabled()) return;
  if (pushTimer) clearTimeout(pushTimer);
  pushTimer = setTimeout(() => { void pushOpenVolume(); }, PUSH_DELAY_MS);
}

/** Page text waiting to go up, batched. */
let pendingPages: { hash: string; blocks: OcrBlock[] }[] = [];
let pagesTimer: ReturnType<typeof setTimeout> | null = null;

function queuePageText(pages: { hash: string; blocks: OcrBlock[] }[]): void {
  if (!enabled()) return;
  pendingPages.push(...pages.filter((p) => p.hash?.startsWith("p1:") && p.blocks.length));
  if (pagesTimer) clearTimeout(pagesTimer);
  pagesTimer = setTimeout(() => {
    const batch = pendingPages;
    pendingPages = [];
    if (batch.length) void pushPageOcr(get().auth.idToken, batch).catch(() => {});
  }, 2000);
}

async function adopt(epoch: number, id: string, record: MangaVolumeRecord | undefined): Promise<void> {
  const s = get();
  const key = s.volume?.contentKey;
  if (!enabled() || !key || s.volume?.isSample) return;
  const token = s.auth.idToken;

  const remote = await pullVolume(token, key);
  if (get().epoch !== epoch) return;
  if (remote) {
    if (remote.posAt > (record?.posAt ?? 0) && remote.lastPage !== get().current && remote.lastPage < get().pages.length) {
      get().goTo(remote.lastPage);
      notify({ type: "info", message: `Continued at page ${remote.lastPage + 1}`, description: "Where you stopped on your other device.", duration: 5000 });
    }
    const patch: Partial<MangaVolumeRecord> = { remoteTotals: remote.totals };
    if (remote.vocab?.length && remote.vocabV === VOCAB_VERSION && (!get().vocab.length || remote.vocabAt > (record?.vocabAt ?? 0))) {
      setVocabPages(epoch, new Set(remote.vocabPages));
      get().set({ vocab: remote.vocab, vocabPagesCount: remote.vocabPages.length });
      Object.assign(patch, { vocab: remote.vocab, vocabPages: remote.vocabPages, vocabAt: remote.vocabAt, vocabV: remote.vocabV });
    }
    if (Object.keys(remote.notes ?? {}).length) {
      const notes = { ...remote.notes, ...get().vocabNotes };
      get().set({ vocabNotes: notes });
      patch.vocabNotes = notes;
    }
    if (remote.mined?.length) {
      const byWord = new Map(remote.mined.map((m) => [m.w, m]));
      for (const m of get().mined) if (!byWord.has(m.w) || m.at > byWord.get(m.w)!.at) byWord.set(m.w, m);
      const mined = Array.from(byWord.values()).sort((a, b) => a.at - b.at);
      get().set({ mined });
      patch.mined = mined;
    }
    patchVolume(id, patch).catch(() => {});
  }

  // Page text: take what the account has, send what it lacks.
  const hashes = get().pageHashes;
  let found: Record<string, OcrBlock[]> = {};
  try {
    found = await lookupRemoteOcr(token, hashes);
  } catch {
    return;
  }
  if (get().epoch !== epoch) return;
  const arriving = hashes
    .map((hash, index) => ({ hash, index }))
    .filter(({ hash, index }) => found[hash]?.length && get().ocr[index] === undefined)
    .map(({ hash, index }) => ({ index, hash, blocks: found[hash] }));
  if (arriving.length) {
    storePageText(arriving);
    notify({
      type: "success",
      message: `Text for ${arriving.length} page${arriving.length === 1 ? "" : "s"} from your account`,
      description: "Read on another device.",
      duration: 5000,
    });
  }
  const ocr = get().ocr;
  const outgoing = hashes
    .map((hash, index) => ({ hash, blocks: ocr[index] }))
    .filter((p): p is { hash: string; blocks: OcrBlock[] } => Boolean(p.blocks?.length) && !found[p.hash]);
  if (outgoing.length) void pushPageOcr(token, outgoing).catch(() => {});
  schedulePush();
}

let wired = false;

export function wireSync(): void {
  if (wired) return;
  wired = true;
  void deviceId();
  onVolumeLoaded(({ epoch, id, record }) => { void adopt(epoch, id, record); });
  onVolumeClosing(() => { if (enabled()) void pushOpenVolume(); });
  onVolumeRemoved((record) => {
    if (enabled() && record.contentKey && !record.isSample) void deleteRemoteVolume(get().auth.idToken, record.contentKey).catch(() => {});
  });
  onPageTextRead((pages) => queuePageText(pages));
}

/** Push after changes to position, title, word list, notes, mined words or totals. */
export function useSyncEffects(): void {
  const idToken = useReader((s) => s.auth.idToken);
  const sync = useReader((s) => s.settings.sync);
  const hasVolume = useReader((s) => Boolean(s.volume));
  const current = useReader((s) => s.current);
  const title = useReader((s) => s.volume?.title);
  const vocab = useReader((s) => s.vocab);
  const notes = useReader((s) => s.vocabNotes);
  const mined = useReader((s) => s.mined);
  const pagesRead = useReader((s) => s.volumePagesRead);

  useEffect(() => {
    if (idToken && sync && !hasVolume) void syncLibrary();
  }, [idToken, sync, hasVolume]);

  useEffect(() => {
    if (hasVolume) schedulePush();
  }, [hasVolume, current, title, vocab, notes, mined, pagesRead]);

  useEffect(() => {
    const onHide = () => { if (get().volume) void pushOpenVolume(true); };
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
  }, []);
}
