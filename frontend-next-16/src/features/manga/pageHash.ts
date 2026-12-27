// Content addressing for manga pages.
//
// The OCR cache used to be keyed by the *volume* fingerprint (every file name
// plus size). That made paid mokuro results evaporate whenever the same pages
// arrived in a different wrapper - re-zipped archive, renamed files, a folder
// split into volumes differently - and the user read the same pages again for pages we
// already held. Hashing each page's bytes makes the cache follow the image, so
// regrouping, renaming and duplicate pages across volumes all hit it.

/** Bytes sampled from each end of a page. A manga page differs from every
 *  other page well inside the first 64 KB, and sampling keeps a 200-page
 *  volume's hashing under a second instead of reading a few hundred MB. */
const SAMPLE_BYTES = 64 * 1024;

/** How many pages to hash concurrently. */
const HASH_CONCURRENCY = 16;

/** djb2 - stable, tiny, dependency-free. Shared with the volume fingerprint. */
export function djb2(str: string): string {
  let h = 5381;
  for (let i = 0; i < str.length; i++) {
    h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
  }
  return h.toString(36);
}

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Stable id for one page image: SHA-256 over its size plus the first and last
 * 64 KB. Falls back to a name+size hash where WebCrypto is unavailable (an
 * insecure origin), which simply means the cache behaves as it did before.
 */
export async function hashPageFile(file: File): Promise<string> {
  try {
    const subtle = globalThis.crypto?.subtle;
    if (!subtle) throw new Error("no webcrypto");
    const parts: ArrayBuffer[] =
      file.size <= SAMPLE_BYTES * 2
        ? [await file.arrayBuffer()]
        : [
            await file.slice(0, SAMPLE_BYTES).arrayBuffer(),
            await file.slice(file.size - SAMPLE_BYTES).arrayBuffer(),
          ];
    const header = new TextEncoder().encode(`${file.size}:`);
    const total = parts.reduce((n, p) => n + p.byteLength, header.byteLength);
    const merged = new Uint8Array(total);
    merged.set(header, 0);
    let at = header.byteLength;
    for (const p of parts) {
      merged.set(new Uint8Array(p), at);
      at += p.byteLength;
    }
    const digest = await subtle.digest("SHA-256", merged);
    return `p1:${toHex(digest).slice(0, 32)}`;
  } catch {
    return `n1:${djb2(`${file.name}:${file.size}`)}`;
  }
}

/** Hash every page, in order, with bounded concurrency. */
export async function hashPageFiles(files: File[]): Promise<string[]> {
  const out = new Array<string>(files.length);
  let next = 0;
  const workers = Array.from({ length: Math.min(HASH_CONCURRENCY, files.length) }, async () => {
    for (;;) {
      const i = next++;
      if (i >= files.length) return;
      out[i] = await hashPageFile(files[i]);
    }
  });
  await Promise.all(workers);
  return out;
}

/**
 * Identity of a volume by its contents rather than its file names, so a
 * re-zipped or renamed volume resumes the shelf entry it already had. Sorted,
 * so page order does not change it.
 */
export function contentKeyFromHashes(hashes: string[]): string {
  if (!hashes.length) return "";
  return `c1:${hashes.length}:${djb2([...hashes].sort().join("|"))}`;
}
