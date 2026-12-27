// Small page thumbnails for the scrubber.
//
// The old thumbnail strip drew every page's full-size image at 56 px tall. A
// browser decodes the whole image regardless, so a 200-page volume could hold
// hundreds of megabytes of decoded pixels just to draw a strip - the kind of
// thing iOS Safari answers by reloading the tab. These are decoded once, drawn
// at thumbnail size and kept as small JPEG blobs.

const WIDTH = 96;
const QUALITY = 0.7;
const CONCURRENCY = 2;

const cache = new Map<string, string>();
const pending = new Map<string, Promise<string | null>>();
let running = 0;
const queue: (() => void)[] = [];

function slot(): Promise<void> {
  if (running < CONCURRENCY) {
    running++;
    return Promise.resolve();
  }
  return new Promise((resolve) => queue.push(() => { running++; resolve(); }));
}

function release(): void {
  running--;
  queue.shift()?.();
}

async function draw(file: Blob): Promise<string | null> {
  let source: ImageBitmap | HTMLImageElement;
  let width: number;
  let height: number;
  if (typeof createImageBitmap === "function") {
    try {
      source = await createImageBitmap(file, { resizeWidth: WIDTH, resizeQuality: "medium" });
      width = source.width;
      height = source.height;
    } catch {
      source = await createImageBitmap(file);
      width = WIDTH;
      height = Math.round((source.height / source.width) * WIDTH);
    }
  } else {
    const url = URL.createObjectURL(file);
    try {
      source = await new Promise<HTMLImageElement>((resolve, reject) => {
        const img = new Image();
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = url;
      });
    } finally {
      URL.revokeObjectURL(url);
    }
    width = WIDTH;
    height = Math.round((source.naturalHeight / source.naturalWidth) * WIDTH);
  }
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  canvas.getContext("2d")?.drawImage(source, 0, 0, width, height);
  if ("close" in source) source.close();
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", QUALITY));
  return blob ? URL.createObjectURL(blob) : null;
}

/** A small thumbnail URL for a page, keyed by its object URL. */
export function thumbnailFor(key: string, file: Blob): Promise<string | null> {
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const inflight = pending.get(key);
  if (inflight) return inflight;
  const job = (async () => {
    await slot();
    try {
      const url = await draw(file);
      if (url) cache.set(key, url);
      return url;
    } catch {
      return null;
    } finally {
      release();
      pending.delete(key);
    }
  })();
  pending.set(key, job);
  return job;
}

export function cachedThumbnail(key: string): string | undefined {
  return cache.get(key);
}

/** Forget every thumbnail - called when a volume closes. */
export function clearThumbnails(): void {
  for (const url of cache.values()) URL.revokeObjectURL(url);
  cache.clear();
}
