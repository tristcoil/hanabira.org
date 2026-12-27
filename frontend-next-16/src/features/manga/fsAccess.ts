// Linked folders (File System Access API).
//
// Layer 2 of docs/MANGA_LIBRARY_PLAN.md: a directory handle is itself
// structured-cloneable, so it can live in IndexedDB. That turns a shelf card
// from "re-pick these files" into "open" - one permission click per session -
// while copying nothing and leaving the pages on the user's own disk, which is
// the whole legal posture of this feature. Chrome, Edge and Opera only;
// everywhere else the shelf keeps its file-picker path.

import type { PickedFile } from "./grouping";

const MAX_PICKED_FILES = 3000;
const MAX_DEPTH = 6;

/** Entries iteration is not in every TS lib version; the runtime check is real. */
type DirHandleWithValues = FileSystemDirectoryHandle & {
  values: () => AsyncIterableIterator<FileSystemHandle>;
};

/** Chromium-only, so not in the TS DOM lib. */
const pickerWindow = () =>
  window as Window & { showDirectoryPicker?: (opts: { mode: "read" }) => Promise<FileSystemDirectoryHandle> };

export function supportsDirectoryPicker(): boolean {
  return typeof window !== "undefined" && typeof pickerWindow().showDirectoryPicker === "function";
}

export interface LinkedPick {
  picked: PickedFile[];
  /** Directory path (as it appears in PickedFile.path) → its handle. */
  handles: Map<string, FileSystemDirectoryHandle>;
}

async function walkDirectory(
  dir: FileSystemDirectoryHandle,
  prefix: string,
  out: PickedFile[],
  handles: Map<string, FileSystemDirectoryHandle>,
  depth: number
): Promise<void> {
  if (out.length >= MAX_PICKED_FILES || depth > MAX_DEPTH) return;
  handles.set(prefix, dir);
  for await (const entry of (dir as DirHandleWithValues).values()) {
    if (out.length >= MAX_PICKED_FILES) return;
    if (entry.name.startsWith(".") || entry.name === "__MACOSX") continue;
    const path = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.kind === "file") {
      try {
        out.push({ file: await (entry as FileSystemFileHandle).getFile(), path });
      } catch {
        // a file that vanished mid-walk is simply skipped
      }
    } else {
      await walkDirectory(entry as FileSystemDirectoryHandle, path, out, handles, depth + 1);
    }
  }
}

/**
 * Ask for a folder and read it, keeping a handle per directory so each volume
 * can be relinked later without another pick. Returns null if the user cancels.
 */
export async function pickLinkedDirectory(): Promise<LinkedPick | null> {
  if (!supportsDirectoryPicker()) return null;
  let root: FileSystemDirectoryHandle;
  try {
    root = await pickerWindow().showDirectoryPicker!({ mode: "read" });
  } catch {
    return null; // cancelled
  }
  const picked: PickedFile[] = [];
  const handles = new Map<string, FileSystemDirectoryHandle>();
  await walkDirectory(root, root.name, picked, handles, 0);
  return { picked, handles };
}

type PermissionCapable = FileSystemDirectoryHandle & {
  queryPermission?: (d: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
  requestPermission?: (d: { mode: "read" | "readwrite" }) => Promise<PermissionState>;
};

/**
 * Read permission for a stored handle. Chrome drops it between sessions, so the
 * first open of a linked volume prompts once - which is why this must be called
 * from a click handler.
 */
export async function ensureReadPermission(handle: FileSystemDirectoryHandle): Promise<boolean> {
  const h = handle as PermissionCapable;
  try {
    if (typeof h.queryPermission === "function") {
      if ((await h.queryPermission({ mode: "read" })) === "granted") return true;
    }
    if (typeof h.requestPermission === "function") {
      return (await h.requestPermission({ mode: "read" })) === "granted";
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Rebuild a volume's files from its linked folder. Matching by the stored file
 * names keeps this correct for a folder that holds several volumes (a flat
 * "v01…v02" folder), and any OCR file sitting beside them comes along.
 */
export async function readVolumeFromHandle(
  handle: FileSystemDirectoryHandle,
  fileNames: string[]
): Promise<File[]> {
  const wanted = new Set(fileNames);
  const files: File[] = [];
  for await (const entry of (handle as DirHandleWithValues).values()) {
    if (entry.kind !== "file") continue;
    const isOcrFile = /\.(mokuro|json)$/i.test(entry.name);
    if (!wanted.has(entry.name) && !isOcrFile) continue;
    try {
      files.push(await (entry as FileSystemFileHandle).getFile());
    } catch {
      // unreadable file - the caller reports the shortfall
    }
  }
  return files.sort((a, b) =>
    a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: "base" })
  );
}
