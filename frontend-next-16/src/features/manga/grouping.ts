// Turning a dropped folder (or a directory pick) into volumes.
//
// A reader's manga lives in folders: one folder per series, one sub-folder per
// volume, or one flat folder whose file names carry "v03". Before this, picking
// files meant hand-selecting exactly one volume's images; anything more arrived
// as a single 2,000-page blob. Here the picked set is split back into the
// volumes it obviously is, and the reader opens the first while the rest go on
// the shelf.

import { deriveVolumeTitle } from "./cover";

export const IMAGE_FILE_RE = /\.(jpe?g|png|webp|gif|bmp|avif|svg)$/i;
export const ARCHIVE_FILE_RE = /\.(zip|cbz)$/i;
export const MOKURO_FILE_RE = /\.(mokuro|json)$/i;

/** Ceiling on a single drop, so a stray home-directory drag cannot hang the tab. */
const MAX_PICKED_FILES = 3000;
/** Directory recursion depth - series/volume/chapter is three. */
const MAX_DEPTH = 6;

/** "v03", "vol_2", "chapter 12", "第3巻" inside a file or folder name. */
const VOLUME_MARKER_RE = /(?:^|[^a-z0-9])(?:v|vol|volume|c|ch|chap|chapter)[\s_.\-]?(\d{1,3})(?![0-9])/i;
const JP_VOLUME_RE = /第\s*(\d{1,3})\s*[巻話章]/;

export interface PickedFile {
  file: File;
  /** Path relative to what the user picked ("Yotsuba/vol 3/001.jpg"). */
  path: string;
}

export interface GroupedVolume {
  title: string;
  /** Images (natural order) plus any OCR file that belongs with them. */
  files: File[];
  /** Folder this volume came from, relative to what was picked. */
  dir: string;
  /** Series it belongs to, when the import makes that obvious. */
  series?: string;
}

function isImage(name: string): boolean {
  return IMAGE_FILE_RE.test(name);
}

function dirOf(path: string): string {
  const i = path.lastIndexOf("/");
  return i < 0 ? "" : path.slice(0, i);
}

function baseOf(path: string): string {
  return path.split("/").pop() ?? path;
}

function tidyTitle(raw: string): string {
  return raw.replace(/[_.]+/g, " ").replace(/\s+/g, " ").trim();
}

/** Volume number a name carries, if any ("yotsuba_v03_001" → 3). */
function volumeMarker(name: string): number | null {
  const jp = JP_VOLUME_RE.exec(name);
  if (jp) return Number(jp[1]);
  const m = VOLUME_MARKER_RE.exec(name);
  return m ? Number(m[1]) : null;
}

/** A folder name that only says "3" or "vol 3" needs its parent to make sense. */
function looksLikeBareNumber(segment: string): boolean {
  return /^(?:v|vol|volume|c|ch|chap|chapter)?[\s_.\-]*\d{1,3}$/i.test(segment);
}

function titleForDir(dir: string, imageNames: string[]): string {
  const segments = dir.split("/").filter(Boolean);
  if (!segments.length) return deriveVolumeTitle({ imageNames });
  const last = segments[segments.length - 1];
  if (segments.length > 1 && looksLikeBareNumber(last)) {
    return tidyTitle(`${segments[segments.length - 2]} ${last}`);
  }
  return tidyTitle(last);
}

/** Drop the "_v03" / "vol" tail a shared prefix leaves when splitting by marker. */
function stripVolumeTail(raw: string): string {
  return tidyTitle(
    raw.replace(/[\s_.\-]*(?:v|vol|volume|c|ch|chap|chapter)?[\s_.\-]*\d*$/i, "")
  );
}

function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/**
 * Split picked files into volumes: one per archive, one per folder that holds
 * images, and - for a flat folder whose names carry volume markers - one per
 * marker. Files that resist grouping stay together as a single volume, which is
 * exactly the old behaviour.
 */
export function groupIntoVolumes(picked: PickedFile[]): GroupedVolume[] {
  const images = picked.filter((p) => isImage(p.path));
  const archives = picked.filter((p) => ARCHIVE_FILE_RE.test(p.path));
  const ocrFiles = picked.filter(
    (p) => !isImage(p.path) && !ARCHIVE_FILE_RE.test(p.path) && MOKURO_FILE_RE.test(p.path)
  );

  const groups: { title: string; dir: string; series?: string; picked: PickedFile[] }[] = [];

  // Each archive is a volume of its own - loadFiles unpacks it.
  for (const archive of archives) {
    groups.push({
      title: tidyTitle(baseOf(archive.path).replace(/\.[^.]+$/, "")),
      dir: dirOf(archive.path),
      picked: [archive],
    });
  }

  // Images bucket by the folder they sit in.
  const buckets = new Map<string, PickedFile[]>();
  for (const img of images) {
    const dir = dirOf(img.path);
    const bucket = buckets.get(dir);
    if (bucket) bucket.push(img);
    else buckets.set(dir, [img]);
  }

  for (const [dir, bucket] of buckets) {
    const markers = bucket.map((p) => volumeMarker(baseOf(p.path)));
    const distinct = new Set(markers.filter((m): m is number => m !== null));
    const everyPageMarked = markers.every((m) => m !== null);

    // A flat folder holding several volumes ("yotsuba_v03_001.jpg", …). Guarded
    // so a page-numbering scheme that merely looks like a marker cannot shatter
    // one volume into dozens of two-page "volumes".
    const plausibleSplit =
      distinct.size > 1 &&
      everyPageMarked &&
      distinct.size <= Math.max(2, Math.floor(bucket.length / 4));
    if (plausibleSplit) {
      const base = stripVolumeTail(
        deriveVolumeTitle({ imageNames: bucket.map((p) => baseOf(p.path)) })
      );
      const byMarker = new Map<number, PickedFile[]>();
      bucket.forEach((p, i) => {
        const marker = markers[i] as number;
        const list = byMarker.get(marker);
        if (list) list.push(p);
        else byMarker.set(marker, [p]);
      });
      for (const [marker, files] of Array.from(byMarker).sort((a, b) => a[0] - b[0])) {
        const dirTitle = dir ? titleForDir(dir, files.map((p) => baseOf(p.path))) : "";
        const name = base || dirTitle || "Volume";
        groups.push({
          title: `${name} vol ${marker}`.trim(),
          dir,
          series: name || undefined,
          picked: files,
        });
      }
      continue;
    }

    groups.push({
      title: titleForDir(dir, bucket.map((p) => baseOf(p.path))),
      dir,
      picked: bucket,
    });
  }

  // Attach OCR files: same folder wins, otherwise a stem that names the volume.
  for (const ocr of ocrFiles) {
    const stem = baseOf(ocr.path).replace(/\.[^.]+$/, "").toLowerCase();
    const sameDir = groups.filter((g) => g.dir === dirOf(ocr.path));
    const target =
      (sameDir.length === 1 ? sameDir[0] : undefined) ??
      groups.find((g) => g.title.toLowerCase() === stem) ??
      groups.find((g) => baseOf(g.dir).toLowerCase() === stem) ??
      (groups.length === 1 ? groups[0] : undefined);
    if (target) target.picked.push(ocr);
  }

  // Volumes that sit side by side in one folder are a series. One volume alone
  // in a folder is not - "Yotsuba/*.jpg" is a volume, not a series of one.
  const siblings = new Map<string, number>();
  for (const group of groups) {
    if (group.series || !group.dir.includes("/")) continue;
    const parent = dirOf(group.dir);
    siblings.set(parent, (siblings.get(parent) ?? 0) + 1);
  }
  for (const group of groups) {
    if (group.series || !group.dir.includes("/")) continue;
    const parent = dirOf(group.dir);
    if ((siblings.get(parent) ?? 0) >= 2) group.series = titleForDir(parent, []);
  }

  return groups
    .filter((g) => g.picked.length > 0)
    .sort((a, b) => naturalCompare(a.title, b.title))
    .map((g) => ({
      title: g.title || "Untitled volume",
      dir: g.dir,
      ...(g.series ? { series: g.series } : {}),
      files: g.picked
        .slice()
        .sort((a, b) => naturalCompare(a.path, b.path))
        .map((p) => p.file),
    }));
}

/** Files chosen through an <input>, keeping the folder path when there is one. */
export function filesFromInput(list: FileList | null): PickedFile[] {
  return Array.from(list ?? []).map((file) => ({
    file,
    path: (file as File & { webkitRelativePath?: string }).webkitRelativePath || file.name,
  }));
}

type FsEntry = {
  name: string;
  isFile: boolean;
  isDirectory: boolean;
  file: (cb: (f: File) => void, err: () => void) => void;
  createReader: () => { readEntries: (cb: (e: FsEntry[]) => void, err: () => void) => void };
};

async function walkEntry(
  entry: FsEntry | null,
  prefix: string,
  out: PickedFile[],
  depth: number
): Promise<void> {
  if (!entry || out.length >= MAX_PICKED_FILES || depth > MAX_DEPTH) return;
  if (entry.name.startsWith(".") || entry.name === "__MACOSX") return;
  const path = prefix ? `${prefix}/${entry.name}` : entry.name;

  if (entry.isFile) {
    const file = await new Promise<File | null>((resolve) =>
      entry.file(
        (f) => resolve(f),
        () => resolve(null)
      )
    );
    if (file) out.push({ file, path });
    return;
  }
  if (!entry.isDirectory) return;

  const reader = entry.createReader();
  // readEntries hands back at most ~100 children per call and signals the end
  // with an empty batch - a single call silently truncates a real volume.
  for (;;) {
    const batch = await new Promise<FsEntry[]>((resolve) =>
      reader.readEntries(
        (e) => resolve(e),
        () => resolve([])
      )
    );
    if (!batch.length) break;
    for (const child of batch) await walkEntry(child, path, out, depth + 1);
    if (out.length >= MAX_PICKED_FILES) break;
  }
}

/**
 * Files from a drop, folders included. `webkitGetAsEntry` must be called before
 * the handler yields - the DataTransfer is emptied after that - so the entries
 * are taken synchronously here, then walked.
 */
export async function readDroppedItems(dt: DataTransfer): Promise<PickedFile[]> {
  const entries = Array.from(dt.items ?? [])
    .map((item) =>
      typeof item.webkitGetAsEntry === "function"
        ? (item.webkitGetAsEntry() as unknown as FsEntry | null)
        : null
    )
    .filter((e): e is FsEntry => Boolean(e));

  if (!entries.length) {
    return Array.from(dt.files ?? []).map((file) => ({ file, path: file.name }));
  }
  const out: PickedFile[] = [];
  for (const entry of entries) await walkEntry(entry, "", out, 0);
  return out;
}
