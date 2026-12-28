// The .mokuro format in and out: mokuro OCR results (from the service, a
// .mokuro volume file or per-page JSON) become OcrBlocks in natural-image
// pixels, and the OCR the reader holds can be written back out as a standard
// .mokuro file that other mokuro readers open.

import type { OcrBlock, OcrCache } from "./types";

/** "vol1/p_003.jpg" → "p_003". */
export function fileStem(name: string): string {
  return (name.split("/").pop() ?? name).replace(/\.[^.]+$/, "");
}

export function mimeForImage(name: string): string {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "svg") return "image/svg+xml";
  if (ext === "jpg" || ext === "jpeg") return "image/jpeg";
  return `image/${ext || "png"}`;
}

/** page-01.jpg < page-02.jpg < page-10.jpg */
export function naturalCompare(a: string, b: string): number {
  return a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });
}

/** Sizes a person can judge: "84 MB", "1.2 GB". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1_000_000_000) return `${(bytes / 1_000_000_000).toFixed(1)} GB`;
  if (bytes >= 1_000_000) return `${Math.round(bytes / 1_000_000)} MB`;
  return `${Math.max(1, Math.round(bytes / 1000))} KB`;
}

/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * One page of mokuro output → blocks scaled to the image as loaded. mokuro may
 * have seen a resized copy (the upload is capped at 1800 px), so its boxes are
 * scaled by img_width/img_height back to the natural size.
 */
export function parseMokuroResult(raw: any, naturalWidth: number, naturalHeight: number): OcrBlock[] {
  const scaleX = raw?.img_width ? naturalWidth / raw.img_width : 1;
  const scaleY = raw?.img_height ? naturalHeight / raw.img_height : 1;
  return (raw?.blocks ?? []).flatMap((blk: any) => {
    const lines: string[] = (blk?.lines ?? []).map((l: any) => String(l));
    const text = lines.join("");
    if (!text.trim() || !Array.isArray(blk?.box)) return [];
    const [bx0, by0, bx1, by1] = blk.box;
    const bbox = { x0: bx0 * scaleX, y0: by0 * scaleY, x1: bx1 * scaleX, y1: by1 * scaleY };
    const vertical = typeof blk.vertical === "boolean" ? blk.vertical : bbox.y1 - bbox.y0 > bbox.x1 - bbox.x0;
    const fontSize =
      typeof blk.font_size === "number" && blk.font_size > 0
        ? blk.font_size * ((scaleX + scaleY) / 2)
        : undefined;
    return [{ text, confidence: 95, bbox, vertical, lines, fontSize }];
  });
}

/**
 * OCR from .mokuro volume files or per-page OCR JSON, matched to the loaded
 * images by file stem. Handles the volume format (`{ pages: [{ img_path, … }] }`)
 * and the single-page format (`{ blocks, … }`, matched by the JSON's own stem).
 */
export function buildMokuroImports(
  imports: { raw: any; nameStem: string }[],
  pages: { name: string; naturalWidth: number; naturalHeight: number }[]
): OcrCache {
  const stemToIdx = new Map(pages.map((p, i) => [fileStem(p.name), i] as const));
  const cache: OcrCache = {};
  for (const im of imports) {
    if (Array.isArray(im.raw?.pages)) {
      for (const pg of im.raw.pages) {
        const idx = stemToIdx.get(fileStem(String(pg?.img_path ?? "")));
        if (idx === undefined) continue;
        cache[idx] = parseMokuroResult(pg, pages[idx].naturalWidth, pages[idx].naturalHeight);
      }
    } else if (Array.isArray(im.raw?.blocks)) {
      const idx = stemToIdx.get(im.nameStem);
      if (idx !== undefined) {
        cache[idx] = parseMokuroResult(im.raw, pages[idx].naturalWidth, pages[idx].naturalHeight);
      }
    }
  }
  return cache;
}

/* eslint-enable @typescript-eslint/no-explicit-any */

/** A standard .mokuro document for the volume (re-importable here or in any mokuro reader). */
export function buildMokuroExport(
  title: string,
  pages: { name: string; naturalWidth: number; naturalHeight: number }[],
  ocr: OcrCache
) {
  return {
    version: "0.2.1",
    generator: "hanabira-manga-reader",
    title,
    pages: pages.map((p, i) => ({
      version: "0.2.1",
      img_path: p.name,
      img_width: p.naturalWidth,
      img_height: p.naturalHeight,
      blocks: (ocr[i] ?? []).map((b) => ({
        box: [Math.round(b.bbox.x0), Math.round(b.bbox.y0), Math.round(b.bbox.x1), Math.round(b.bbox.y1)],
        vertical: b.vertical ?? b.bbox.y1 - b.bbox.y0 > b.bbox.x1 - b.bbox.x0,
        ...(b.fontSize ? { font_size: Math.round(b.fontSize) } : {}),
        lines: b.lines?.length ? b.lines : [b.text],
      })),
    })),
  };
}
