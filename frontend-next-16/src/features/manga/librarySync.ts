// The shelf on every device (flask modules/manga_library.py).
//
// What travels: a volume's title and series, reading position, reading totals
// (as this device's own counters - the server adds devices up), word list,
// explainer notes and mined words, plus the OCR text of each page keyed by the
// page's content hash. What never travels: page images, covers, file handles.
// A phone that opens the same files finds the record by their content key, and
// the pages' text by their hashes - so OCR paid for on the desktop is free here.
//
// Only for signed-in readers with sync on (the reader's Learning settings).

import { makeAuthenticatedRequest } from "@/utils/api";
import type { MangaVolumeRecord, StoredOcrBlock } from "./db";
import type { RawVocabEntry, VocabNotes } from "./volumeVocab";

const DEVICE_KEY = "mangaDeviceId.v1";
const LOOKUP_CHUNK = 500;
const PUSH_CHUNK = 40;

export interface MinedWord {
  w: string;
  r?: string;
  g?: string;
  /** The sentence it was mined from. */
  s?: string;
  p?: number;
  at: number;
}

export interface RemoteTotals {
  chars: number;
  pages: number;
  ms: number;
}

export interface RemoteVolume {
  key: string;
  title: string;
  titleLocked: boolean;
  titleAt: number;
  seriesTitle: string;
  pageCount: number;
  ocrPages: number;
  lastPage: number;
  posAt: number;
  totals: RemoteTotals;
  vocabCount: number;
  vocabAt: number;
  minedCount: number;
  updatedAt: number;
}

export interface RemoteVolumeFull extends RemoteVolume {
  vocab: RawVocabEntry[];
  vocabPages: number[];
  vocabV: number;
  notes: VocabNotes;
  mined: MinedWord[];
}

/** A stable id for this browser, so its reading counters add to the others'. */
export function deviceId(): string {
  try {
    let id = localStorage.getItem(DEVICE_KEY);
    if (!id) {
      id = `d-${Math.random().toString(36).slice(2, 10)}${Date.now().toString(36)}`;
      localStorage.setItem(DEVICE_KEY, id);
    }
    return id;
  } catch {
    return "d-private-mode";
  }
}

/** A local record as the server wants it - text and counters only. */
export function toPush(record: MangaVolumeRecord): Record<string, unknown> | null {
  if (!record.contentKey || !/^c1:/.test(record.contentKey)) return null;
  const at = record.updatedAt || Date.now();
  return {
    key: record.contentKey,
    title: record.title,
    titleLocked: Boolean(record.titleLocked),
    titleAt: record.titleAt ?? at,
    ...(record.seriesTitle ? { seriesTitle: record.seriesTitle } : {}),
    lastPage: record.lastPage,
    posAt: record.posAt ?? at,
    pageCount: record.pageCount,
    ocrPages: Object.keys(record.ocr ?? {}).length,
    device: deviceId(),
    stats: { c: record.charsRead ?? 0, p: record.pagesRead ?? 0, m: Math.round(record.activeMs ?? 0) },
    ...(record.vocab?.length && record.vocabAt
      ? { vocab: record.vocab, vocabAt: record.vocabAt, vocabPages: record.vocabPages ?? [], vocabV: record.vocabV ?? 0 }
      : {}),
    ...(record.vocabNotes && Object.keys(record.vocabNotes).length ? { notes: record.vocabNotes } : {}),
    ...(record.mined?.length ? { mined: record.mined } : {}),
  };
}

export async function pullLibrary(
  idToken: string
): Promise<{ volumes: RemoteVolume[]; tombstones: { key: string; deletedAt: number }[] }> {
  const res = (await makeAuthenticatedRequest("GET", "/f-api/v1/manga/library", idToken)) as {
    volumes?: RemoteVolume[];
    tombstones?: { key: string; deletedAt: number }[];
  };
  return { volumes: res?.volumes ?? [], tombstones: res?.tombstones ?? [] };
}

export async function pullVolume(idToken: string, key: string): Promise<RemoteVolumeFull | null> {
  try {
    const res = (await makeAuthenticatedRequest(
      "GET",
      `/f-api/v1/manga/library/${encodeURIComponent(key)}`,
      idToken
    )) as { volume?: RemoteVolumeFull };
    return res?.volume ?? null;
  } catch {
    return null; // 404 = not synced yet
  }
}

export async function pushVolumes(idToken: string, records: MangaVolumeRecord[]): Promise<RemoteVolume[]> {
  const payloads = records.map(toPush).filter((p): p is Record<string, unknown> => Boolean(p));
  const out: RemoteVolume[] = [];
  for (let i = 0; i < payloads.length; i += 20) {
    const res = (await makeAuthenticatedRequest("POST", "/f-api/v1/manga/library", idToken, {
      volumes: payloads.slice(i, i + 20),
    })) as { volumes?: RemoteVolume[] };
    out.push(...(res?.volumes ?? []));
  }
  return out;
}

export async function deleteRemoteVolume(idToken: string, key: string): Promise<void> {
  await makeAuthenticatedRequest("DELETE", `/f-api/v1/manga/library/${encodeURIComponent(key)}`, idToken);
}

/** Page text the account already holds, by content hash. */
export async function lookupRemoteOcr(
  idToken: string,
  hashes: string[]
): Promise<Record<string, StoredOcrBlock[]>> {
  const wanted = hashes.filter((h) => h.startsWith("p1:"));
  const found: Record<string, StoredOcrBlock[]> = {};
  for (let i = 0; i < wanted.length; i += LOOKUP_CHUNK) {
    const res = (await makeAuthenticatedRequest("POST", "/f-api/v1/manga/page-ocr/lookup", idToken, {
      hashes: wanted.slice(i, i + LOOKUP_CHUNK),
    })) as { pages?: Record<string, StoredOcrBlock[]> };
    Object.assign(found, res?.pages ?? {});
  }
  return found;
}

export async function pushPageOcr(
  idToken: string,
  pages: { hash: string; blocks: StoredOcrBlock[] }[]
): Promise<number> {
  const rows = pages.filter((p) => p.hash.startsWith("p1:") && p.blocks.length);
  let stored = 0;
  for (let i = 0; i < rows.length; i += PUSH_CHUNK) {
    const res = (await makeAuthenticatedRequest("POST", "/f-api/v1/manga/page-ocr", idToken, {
      pages: rows.slice(i, i + PUSH_CHUNK),
    })) as { stored?: number };
    stored += res?.stored ?? 0;
  }
  return stored;
}
