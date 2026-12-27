// Opening, persisting and shelving volumes.
//
// The rules this file keeps, each learned from a silent bug:
// - A volume is identified by its file names AND its contents. Names are not
//   identity (every volume of a series can hold p01.jpg); contents are, so a
//   renamed or re-zipped copy adopts the record it already has instead of
//   running OCR again.
// - OCR restores from the page-level store (keyed by image hash) first, so it
//   follows the image rather than the file set.
// - Every IndexedDB writer goes through patchVolume (read-modify-write): whole-
//   record puts from two writers erased each other's fields.
// - A title the reader typed is never overwritten by a re-import.
// - Pages never leave the device. The only bytes kept are covers and, on an
//   explicit "keep on this device", the reader's own copy in their browser.

import {
  deleteVolume,
  findVolumeByContentKey,
  getAllVolumes,
  getPageOcrMany,
  getVolume,
  getVolumeBlobs,
  deleteVolumeBlobs,
  patchVolume,
  putPageOcrMany,
  putVolumeBlobs,
  storageHeadroom,
  volumeFingerprint,
  type MangaVolumeRecord,
} from "../db";
import { contentKeyFromHashes, hashPageFiles } from "../pageHash";
import { deriveVolumeTitle, makeCover } from "../cover";
import { buildMokuroExport, buildMokuroImports, fileStem, formatBytes, mimeForImage, naturalCompare } from "../mokuro";
import {
  ARCHIVE_FILE_RE,
  IMAGE_FILE_RE,
  MOKURO_FILE_RE,
  groupIntoVolumes,
  readDroppedItems,
  type PickedFile,
} from "../grouping";
import { ensureReadPermission, pickLinkedDirectory, readVolumeFromHandle, supportsDirectoryPicker } from "../fsAccess";
import { isSampleFileSet, loadSampleFiles, SAMPLE_TITLE } from "../sampleManga";
import { isVocabularyWord } from "../vocabTokenize";
import { VOCAB_VERSION, type RawVocabEntry } from "../volumeVocab";
import { clearThumbnails } from "../thumbnails";
import type { OcrCache, PageEntry } from "../types";
import { notify } from "./notify";
import { useReader, volumeReset, type VolumeMeta } from "./store";
import { setVocabPages } from "./vocabPages";

// ── Hooks other modules attach to ───────────────────────────────────────────

export interface LoadedVolume {
  epoch: number;
  id: string;
  record: MangaVolumeRecord | undefined;
  /** Files of the volume, by page index (for resuming an OCR upload). */
  files: Map<number, File>;
}

const loadedHooks = new Set<(v: LoadedVolume) => void>();
const closingHooks = new Set<() => void>();

/** Called after a volume is in the store (seeding stats, sync, OCR resume). */
export function onVolumeLoaded(fn: (v: LoadedVolume) => void): () => void {
  loadedHooks.add(fn);
  return () => loadedHooks.delete(fn);
}

/** Called before a volume leaves the store (final flushes). */
export function onVolumeClosing(fn: () => void): () => void {
  closingHooks.add(fn);
  return () => closingHooks.delete(fn);
}

// ── Tab-local state ─────────────────────────────────────────────────────────

/** Files of every volume opened in this tab (handles, not bytes): switching is free. */
const sessionVolumes = new Map<string, { title: string; files: File[]; series?: string; dirHandle?: FileSystemDirectoryHandle }>();
/** The shelf card being reopened by a file pick, to catch "those are other files". */
let relinkTarget: MangaVolumeRecord | null = null;
/** Opens the hidden file input (registered by the library screen / reader). */
let filePicker: (() => void) | null = null;
let folderPicker: (() => void) | null = null;

export function registerPickers(files: (() => void) | null, folder: (() => void) | null): void {
  filePicker = files;
  folderPicker = folder;
}

function refreshSessionList(): void {
  useReader.getState().set({
    sessionList: Array.from(sessionVolumes, ([id, v]) => ({ id, title: v.title })).sort((a, b) =>
      naturalCompare(a.title, b.title)
    ),
  });
}

export async function refreshLibrary(): Promise<void> {
  try {
    useReader.getState().set({ library: await getAllVolumes() });
  } catch {
    /* private mode: no shelf */
  }
}

// ── Loading ─────────────────────────────────────────────────────────────────

/** Cover of the open volume, kept for the debounced save. */
let shelfCover: string | undefined;
/** The page last written as the position, so posAt moves only when it does. */
let persistedPage: { epoch: number; page: number } = { epoch: -1, page: -1 };


async function expandArchives(all: File[]): Promise<{ images: File[]; mokuro: File[]; archives: File[] }> {
  const images = all.filter((f) => f.type.startsWith("image/") || IMAGE_FILE_RE.test(f.name));
  const archives = all.filter((f) => ARCHIVE_FILE_RE.test(f.name));
  const mokuro = all.filter((f) => !f.type.startsWith("image/") && MOKURO_FILE_RE.test(f.name));
  for (const arch of archives) {
    try {
      const JSZip = (await import("jszip")).default;
      const zip = await JSZip.loadAsync(arch);
      for (const entry of Object.values(zip.files)) {
        if (entry.dir) continue;
        const base = entry.name.split("/").pop()!;
        if (base.startsWith(".")) continue; // macOS resource forks
        if (IMAGE_FILE_RE.test(base)) {
          images.push(new File([await entry.async("blob")], base, { type: mimeForImage(base) }));
        } else if (MOKURO_FILE_RE.test(base)) {
          mokuro.push(new File([await entry.async("string")], base, { type: "application/json" }));
        }
      }
    } catch {
      notify({ type: "error", message: `Could not open ${arch.name}`, description: "The archive appears to be corrupt or unsupported.", duration: 6000 });
    }
  }
  return { images, mokuro, archives };
}

async function decodeSizes(images: File[]): Promise<PageEntry[]> {
  const entries: PageEntry[] = images.map((file) => ({
    file,
    objectUrl: URL.createObjectURL(file),
    naturalWidth: 0,
    naturalHeight: 0,
  }));
  await Promise.all(
    entries.map(
      (entry) =>
        new Promise<void>((resolve) => {
          const img = new window.Image();
          img.onload = () => {
            entry.naturalWidth = img.naturalWidth;
            entry.naturalHeight = img.naturalHeight;
            resolve();
          };
          img.onerror = () => resolve();
          img.src = entry.objectUrl;
        })
    )
  );
  return entries;
}

/** A stored word list is usable only if built by the current rules - checked, not trusted. */
function freshVocab(record: MangaVolumeRecord | undefined): { vocab: RawVocabEntry[]; pages: number[] } {
  const stored = (record?.vocab ?? []) as RawVocabEntry[];
  const usable = stored.filter((e) => isVocabularyWord(e.w)).length;
  const fresh = record?.vocabV === VOCAB_VERSION && (!stored.length || usable / stored.length > 0.8);
  return fresh ? { vocab: stored, pages: record?.vocabPages ?? [] } : { vocab: [], pages: [] };
}

/**
 * Open a set of files as one volume: images, .cbz/.zip archives (expanded here)
 * and .mokuro / per-page OCR JSON, which fill the text layer without OCR.
 */
export async function loadFiles(
  all: File[],
  opts: { suggestedTitle?: string; series?: string; dirHandle?: FileSystemDirectoryHandle } = {}
): Promise<boolean> {
  const { images, mokuro, archives } = await expandArchives(all);
  if (!images.length) {
    if (mokuro.length || archives.length) {
      notify({ type: "error", message: "No images found", description: "Load the manga page images together with the .mokuro file.", duration: 8000 });
    }
    return false;
  }
  const isSample = isSampleFileSet(images.map((f) => f.name));
  images.sort((a, b) => naturalCompare(a.name, b.name));
  const entries = await decodeSizes(images);

  const fingerprint = volumeFingerprint(entries.map((e) => ({ name: e.file.name, size: e.file.size })));
  const pageHashes = await hashPageFiles(images);
  const contentKey = contentKeyFromHashes(pageHashes);

  let saved: MangaVolumeRecord | undefined;
  let persistId = fingerprint;
  try {
    const atFingerprint = await getVolume(fingerprint);
    const fingerprintMatches =
      atFingerprint &&
      (atFingerprint.contentKey ? atFingerprint.contentKey === contentKey : atFingerprint.pageCount === entries.length);
    if (fingerprintMatches) {
      saved = atFingerprint;
    } else {
      const byContent = await findVolumeByContentKey(contentKey);
      if (byContent) {
        saved = byContent;
        persistId = byContent.id;
      } else if (atFingerprint) {
        persistId = `v1c:${contentKey}`;
      }
    }
  } catch {
    // IndexedDB unavailable (private mode): the reader works, without persistence
  }

  // Page-level OCR first: keyed by image, it stays right after renames.
  let ocr: OcrCache = {};
  try {
    const stored = await getPageOcrMany(pageHashes);
    pageHashes.forEach((hash, i) => {
      const blocks = stored.get(hash);
      if (blocks) ocr[i] = blocks;
    });
  } catch {
    // older DB - the record below still has a copy
  }
  if (saved?.ocr) {
    const savedOcr = saved.ocr as OcrCache;
    if (saved.pageHashes?.length) {
      const byHash = new Map<string, OcrCache[number]>();
      saved.pageHashes.forEach((hash, i) => {
        if (savedOcr[i]) byHash.set(hash, savedOcr[i]);
      });
      pageHashes.forEach((hash, i) => {
        const blocks = byHash.get(hash);
        if (blocks) ocr[i] = blocks;
      });
    } else if (saved.pageCount === entries.length) {
      ocr = { ...ocr, ...savedOcr };
    }
  }
  const restoredCount = Object.keys(ocr).length;

  // Explicit mokuro files win over anything stored.
  let importedCount = 0;
  if (mokuro.length) {
    const imports: { raw: unknown; nameStem: string }[] = [];
    for (const mf of mokuro) {
      try {
        imports.push({ raw: JSON.parse(await mf.text()), nameStem: fileStem(mf.name) });
      } catch {
        notify({ type: "error", message: `Could not parse ${mf.name}`, description: "Not a valid mokuro/JSON OCR file.", duration: 6000 });
      }
    }
    const imported = buildMokuroImports(
      imports,
      entries.map((e) => ({ name: e.file.name, naturalWidth: e.naturalWidth, naturalHeight: e.naturalHeight }))
    );
    importedCount = Object.keys(imported).length;
    ocr = { ...ocr, ...imported };
  }

  const explicitName = archives[0]?.name ?? mokuro[0]?.name;
  const derivedTitle = deriveVolumeTitle({
    archiveName: archives[0]?.name,
    mokuroName: mokuro[0]?.name,
    imageNames: images.map((f) => f.name),
  });
  const titleLocked = saved?.titleLocked ?? false;
  const savedTitle = saved?.title ?? "";
  const title = titleLocked && savedTitle
    ? savedTitle
    : isSample
      ? SAMPLE_TITLE
      : explicitName
        ? derivedTitle
        : savedTitle || opts.suggestedTitle || derivedTitle;
  const coverPage = Math.max(0, Math.min(saved?.coverPage ?? 0, entries.length - 1));
  const lastPage = saved && saved.lastPage > 0 && saved.lastPage < entries.length ? saved.lastPage : 0;

  const volume: VolumeMeta = {
    id: persistId,
    title,
    titleLocked,
    series: opts.series ?? saved?.seriesTitle,
    contentKey,
    coverPage,
    fileNames: images.map((f) => f.name),
    totalBytes: images.reduce((sum, f) => sum + f.size, 0),
    dirHandle: opts.dirHandle ?? saved?.dirHandle,
    cached: Boolean(saved?.cached),
    isSample,
  };

  sessionVolumes.set(persistId, { title, files: all, series: volume.series, dirHandle: volume.dirHandle });
  refreshSessionList();

  if (relinkTarget && relinkTarget.id !== persistId && relinkTarget.contentKey !== contentKey) {
    notify({
      type: "info",
      message: "Different files",
      description: `These are not the files of "${relinkTarget.title}", so they open as a new volume. Its saved text stays on the shelf.`,
      duration: 8000,
    });
  }
  relinkTarget = null;

  // Swap the volume in - after the one being left has had its last word.
  const prev = useReader.getState();
  if (prev.volume) {
    for (const hook of closingHooks) hook();
    await persistNow();
  }
  prev.pages.forEach((p) => URL.revokeObjectURL(p.objectUrl));
  clearThumbnails();
  const { vocab, pages: vocabPages } = freshVocab(saved);
  const epoch = useReader.getState().epoch + 1;
  useReader.getState().set({
    ...volumeReset(),
    pages: entries,
    volume,
    epoch,
    current: lastPage,
    ocr,
    pageHashes,
    vocab,
    vocabPagesCount: vocabPages.length,
    vocabNotes: saved?.vocabNotes ?? {},
    mined: saved?.mined ?? [],
    volumeChars: saved?.charsRead ?? 0,
    volumeMs: saved?.activeMs ?? 0,
    volumePagesRead: saved?.pagesRead ?? 0,
    chrome: true,
  });
  setVocabPages(epoch, new Set(vocabPages));
  persistedPage = { epoch, page: lastPage };

  // The shelf gets the record right away (title, cover, position), not on the
  // first debounced save.
  const now = Date.now();
  const cover = await makeCover(entries[coverPage].objectUrl).catch(() => undefined);
  if (useReader.getState().epoch !== epoch) return true;
  shelfCover = cover;
  await patchVolume(persistId, {
    title,
    titleLocked,
    ...(saved?.titleAt ? {} : { titleAt: now }),
    pageCount: entries.length,
    lastPage,
    ocr,
    ...(cover ? { cover } : {}),
    fileNames: volume.fileNames,
    totalBytes: volume.totalBytes,
    coverPage,
    contentKey,
    pageHashes,
    ...(volume.series ? { seriesTitle: volume.series } : {}),
    ...(volume.dirHandle ? { dirHandle: volume.dirHandle } : {}),
    ...(isSample ? { isSample: true } : {}),
    remoteOnly: false,
  }).catch(() => {});

  if (importedCount > 0 && !isSample) {
    notify({ type: "success", message: "Text layer imported", description: `${importedCount} page${importedCount !== 1 ? "s" : ""} from the mokuro file - no quota used.`, duration: 5000 });
  } else if (restoredCount > 0 && !isSample) {
    notify({
      type: "success",
      message: "Welcome back",
      description: `${restoredCount} page${restoredCount !== 1 ? "s" : ""} of text restored${lastPage > 0 ? ` - resuming at page ${lastPage + 1}` : ""}.`,
      duration: 5000,
    });
  }

  const files = new Map(images.map((f, i) => [i, f] as const));
  for (const hook of loadedHooks) hook({ epoch, id: persistId, record: saved, files });
  void refreshLibrary();
  return true;
}

/** Close the open volume and go back to the shelf. */
export function closeVolume(): void {
  const s = useReader.getState();
  if (!s.pages.length) return;
  for (const hook of closingHooks) hook();
  persistNow();
  s.pages.forEach((p) => URL.revokeObjectURL(p.objectUrl));
  clearThumbnails();
  s.set({ ...volumeReset(), pages: [], volume: null, epoch: s.epoch + 1, current: 0, ocr: {}, pageHashes: [] });
  void refreshLibrary();
}

/** Write the open volume's position, text and totals now. */
export function persistNow(extra: Partial<MangaVolumeRecord> = {}): Promise<void> {
  const s = useReader.getState();
  const v = s.volume;
  if (!v || !s.pages.length) return Promise.resolve();
  const moved = persistedPage.epoch === s.epoch && persistedPage.page !== s.current;
  persistedPage = { epoch: s.epoch, page: s.current };
  return patchVolume(v.id, {
    title: v.title,
    pageCount: s.pages.length,
    ocr: s.ocr,
    lastPage: s.current,
    ...(moved ? { posAt: Date.now() } : {}),
    charsRead: s.volumeChars,
    pagesRead: s.volumePagesRead,
    activeMs: s.volumeMs,
    ...(shelfCover ? { cover: shelfCover } : {}),
    fileNames: v.fileNames,
    totalBytes: v.totalBytes,
    coverPage: v.coverPage,
    titleLocked: v.titleLocked,
    contentKey: v.contentKey,
    ...(v.series ? { seriesTitle: v.series } : {}),
    ...(v.dirHandle ? { dirHandle: v.dirHandle } : {}),
    ...(s.pageHashes.length ? { pageHashes: s.pageHashes } : {}),
    ...extra,
  }).catch(() => {});
}

// ── The sample ──────────────────────────────────────────────────────────────

export async function loadSample(): Promise<void> {
  try {
    await loadFiles(await loadSampleFiles());
  } catch {
    notify({ type: "error", message: "Could not load the sample manga", description: "Please try again.", duration: 5000 });
  }
}

// ── Importing ───────────────────────────────────────────────────────────────

async function registerVolumes(
  groups: { id: string; title: string; files: File[]; series?: string; dirHandle?: FileSystemDirectoryHandle }[]
): Promise<void> {
  for (const group of groups) {
    const images = group.files.filter((f) => f.type.startsWith("image/") || IMAGE_FILE_RE.test(f.name)).sort((a, b) => naturalCompare(a.name, b.name));
    if (!images.length) continue;
    try {
      const existing = await getVolume(group.id);
      let cover = existing?.cover;
      if (!cover) {
        const url = URL.createObjectURL(images[Math.min(existing?.coverPage ?? 0, images.length - 1)]);
        cover = await makeCover(url);
        URL.revokeObjectURL(url);
      }
      await patchVolume(group.id, {
        title: existing?.titleLocked && existing.title ? existing.title : existing?.title || group.title,
        pageCount: images.length,
        ...(cover ? { cover } : {}),
        fileNames: images.map((f) => f.name),
        totalBytes: images.reduce((sum, f) => sum + f.size, 0),
        ...(group.series ? { seriesTitle: group.series } : {}),
        ...(group.dirHandle ? { dirHandle: group.dirHandle } : {}),
      });
    } catch {
      // one unreadable volume must not abort the import
    }
  }
  await refreshLibrary();
}

function sessionIdFor(files: File[]): string {
  const images = files.filter((f) => f.type.startsWith("image/") || IMAGE_FILE_RE.test(f.name)).sort((a, b) => naturalCompare(a.name, b.name));
  return images.length ? volumeFingerprint(images.map((f) => ({ name: f.name, size: f.size }))) : "";
}

/** Everything picked or dropped, split into volumes: the first opens, the rest go on the shelf. */
export async function importPicked(
  picked: PickedFile[],
  ctx: { handles?: Map<string, FileSystemDirectoryHandle> } = {}
): Promise<void> {
  if (!picked.length) return;
  const groups = groupIntoVolumes(picked).map((g) => ({ ...g, id: sessionIdFor(g.files), dirHandle: ctx.handles?.get(g.dir) }));
  if (!groups.length) {
    notify({ type: "error", message: "Nothing to open", description: "No manga images, .cbz/.zip archives or .mokuro files were found in there.", duration: 7000 });
    return;
  }
  const [first] = groups;
  const openable = groups.filter((g) => g.id);
  for (const group of openable) {
    if (group.id !== first.id && !sessionVolumes.has(group.id)) {
      sessionVolumes.set(group.id, { title: group.title, files: group.files, series: group.series, dirHandle: group.dirHandle });
    }
  }
  await loadFiles(first.files, { suggestedTitle: first.title, series: first.series, dirHandle: first.dirHandle });
  if (groups.length > 1) {
    void registerVolumes(openable.filter((g) => g.id !== first.id));
    notify({
      type: "success",
      message: `${groups.length} volumes found`,
      description: `Opened "${first.title}". The rest are on your shelf and switch instantly from the title menu.`,
      duration: 9000,
    });
  }
}

export function handleDrop(dt: DataTransfer): void {
  // The DataTransfer empties once the handler yields: take the entries now.
  const picked = readDroppedItems(dt);
  void picked
    .then((files) => files.length ? importPicked(files) : undefined)
    .catch(() => notify({ type: "error", message: "Could not read what you dropped", duration: 6000 }));
}

/** Link a folder (Chrome/Edge) so its volumes reopen from the shelf; elsewhere read it once. */
export async function openFolder(): Promise<void> {
  if (!supportsDirectoryPicker()) {
    folderPicker?.();
    return;
  }
  try {
    const linked = await pickLinkedDirectory();
    if (!linked?.picked.length) return;
    await importPicked(linked.picked, { handles: linked.handles });
  } catch {
    notify({ type: "error", message: "Could not read that folder", description: "Try picking it again, or use Browse files.", duration: 6000 });
  }
}

export function pickFiles(): void {
  relinkTarget = null;
  filePicker?.();
}

export function openSessionVolume(id: string): boolean {
  const entry = sessionVolumes.get(id);
  if (!entry) return false;
  relinkTarget = null;
  void loadFiles(entry.files, { suggestedTitle: entry.title, series: entry.series, dirHandle: entry.dirHandle });
  return true;
}

export function isInSession(id: string): boolean {
  return sessionVolumes.has(id);
}

/** Open a shelf card: sample, this tab's files, kept pages, linked folder - else ask for the files. */
export async function openFromShelf(record: MangaVolumeRecord): Promise<void> {
  if (record.isSample) {
    await loadSample();
    return;
  }
  if (openSessionVolume(record.id)) return;
  if (record.cached) {
    const kept = await getVolumeBlobs(record.id);
    if (kept.length) {
      relinkTarget = null;
      await loadFiles(kept, { suggestedTitle: record.title, series: record.seriesTitle, dirHandle: record.dirHandle });
      return;
    }
    patchVolume(record.id, { cached: false, cachedBytes: 0 }).catch(() => {});
    notify({
      type: "info",
      message: "This browser cleared the saved pages",
      description: `"${record.title}" needs its files again. Your text and reading position are untouched.`,
      duration: 9000,
    });
    void refreshLibrary();
  }
  if (record.dirHandle && (await ensureReadPermission(record.dirHandle))) {
    try {
      const files = await readVolumeFromHandle(record.dirHandle, record.fileNames ?? []);
      const wanted = new Set(record.fileNames ?? []);
      const found = files.filter((f) => wanted.has(f.name)).length;
      if (found > 0) {
        relinkTarget = null;
        if (wanted.size && found < wanted.size) {
          notify({ type: "info", message: "Some pages are missing", description: `${wanted.size - found} of ${wanted.size} pages are no longer in that folder - opening the rest.`, duration: 8000 });
        }
        await loadFiles(files, { suggestedTitle: record.title, series: record.seriesTitle, dirHandle: record.dirHandle });
        return;
      }
    } catch {
      // folder moved or deleted - fall through to the pick
    }
    notify({ type: "info", message: "That folder moved", description: `Pick the files of "${record.title}" once and it links again.`, duration: 8000 });
  }
  if (record.remoteOnly) {
    notify({
      type: "info",
      message: `Open the files of "${record.title}"`,
      description: "It was read on another device. Pick the same files here and it continues where you left off, with its text.",
      duration: 9000,
    });
  }
  relinkTarget = record;
  filePicker?.();
}

export async function removeFromShelf(id: string): Promise<void> {
  sessionVolumes.delete(id);
  refreshSessionList();
  const record = useReader.getState().library.find((v) => v.id === id);
  useReader.getState().set({ library: useReader.getState().library.filter((v) => v.id !== id) });
  await deleteVolume(id).catch(() => {});
  if (record) for (const hook of removedHooks) hook(record);
}

const removedHooks = new Set<(record: MangaVolumeRecord) => void>();
/** Called when a volume leaves the shelf (sync sends the removal to other devices). */
export function onVolumeRemoved(fn: (record: MangaVolumeRecord) => void): () => void {
  removedHooks.add(fn);
  return () => removedHooks.delete(fn);
}

// ── Curation ────────────────────────────────────────────────────────────────

export function renameVolume(id: string, raw: string): void {
  const title = raw.trim().slice(0, 120);
  if (!title) return;
  const s = useReader.getState();
  const now = Date.now();
  s.set({ library: s.library.map((v) => v.id === id ? { ...v, title, titleLocked: true, titleAt: now } : v) });
  if (s.volume?.id === id) s.set({ volume: { ...s.volume, title, titleLocked: true } });
  const session = sessionVolumes.get(id);
  if (session) {
    session.title = title;
    refreshSessionList();
  }
  patchVolume(id, { title, titleLocked: true, titleAt: now }).catch(() => {});
}

/** Any page can be the shelf cover - page 1 is often a logo or a blank. */
export async function setCoverFromPage(index: number): Promise<void> {
  const s = useReader.getState();
  const page = s.pages[index];
  if (!page || !s.volume) return;
  const cover = await makeCover(page.objectUrl);
  if (!cover) {
    notify({ type: "error", message: "Could not make a cover from this page", duration: 5000 });
    return;
  }
  shelfCover = cover;
  s.set({ volume: { ...s.volume, coverPage: index } });
  await patchVolume(s.volume.id, { cover, coverPage: index }).catch(() => {});
  void refreshLibrary();
  notify({ type: "success", message: "Cover updated", description: `Page ${index + 1} is now this volume's cover on your shelf.`, duration: 5000 });
}

/** Keep (or stop keeping) this volume's pages in this browser - never uploaded. */
export async function toggleKeepOnDevice(): Promise<void> {
  const s = useReader.getState();
  const v = s.volume;
  if (!v || !s.pages.length) return;
  if (v.cached) {
    s.set({ volume: { ...v, cached: false } });
    await deleteVolumeBlobs(v.id);
    await patchVolume(v.id, { cached: false, cachedBytes: 0 }).catch(() => {});
    notify({ type: "info", message: "Removed from this device", description: "The volume stays on your shelf with its text and your place - only the page images are gone.", duration: 6000 });
    void refreshLibrary();
    return;
  }
  const bytes = s.pages.reduce((sum, p) => sum + p.file.size, 0);
  const headroom = await storageHeadroom(bytes);
  if (headroom && !headroom.fits) {
    notify({
      type: "error",
      message: "Not enough room in this browser",
      description: `Keeping these ${s.pages.length} pages needs ${formatBytes(bytes)}, and about ${formatBytes(Math.max(0, headroom.quota - headroom.usage))} is free. Stop keeping another volume first.`,
      duration: 10000,
    });
    return;
  }
  try {
    await putVolumeBlobs(v.id, s.pages.map((p) => p.file));
    // iOS Safari evicts non-persisted origins after a few unused weeks.
    try { await navigator.storage?.persist?.(); } catch { /* best effort */ }
    await patchVolume(v.id, { cached: true, cachedBytes: bytes }).catch(() => {});
    useReader.getState().set({ volume: { ...v, cached: true } });
    notify({ type: "success", message: "Kept on this device", description: `${s.pages.length} pages (${formatBytes(bytes)}). This volume now opens straight from your shelf.`, duration: 8000 });
    void refreshLibrary();
  } catch {
    await deleteVolumeBlobs(v.id).catch(() => {});
    notify({ type: "error", message: "Could not keep this volume", description: "The browser refused the storage. Free some space, or keep a smaller volume.", duration: 9000 });
  }
}

/** The volume's text as a standard .mokuro file (re-importable anywhere). */
export function exportText(): void {
  const s = useReader.getState();
  if (!s.pages.length) return;
  const title = s.volume?.title || fileStem(s.pages[0].file.name) || "manga";
  const doc = buildMokuroExport(
    title,
    s.pages.map((p) => ({ name: p.file.name, naturalWidth: p.naturalWidth, naturalHeight: p.naturalHeight })),
    s.ocr
  );
  const url = URL.createObjectURL(new Blob([JSON.stringify(doc, null, 1)], { type: "application/json" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title}.mokuro`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Store freshly read page text (page store by hash + the in-memory cache). */
export function storePageText(entries: { index: number; hash?: string; blocks: OcrCache[number] }[]): void {
  const s = useReader.getState();
  s.setPageOcr(entries);
  const rows = entries
    .map((e) => ({ hash: e.hash ?? s.pageHashes[e.index], blocks: e.blocks }))
    .filter((r): r is { hash: string; blocks: OcrCache[number] } => Boolean(r.hash));
  if (rows.length) void putPageOcrMany(rows).catch(() => {});
}
