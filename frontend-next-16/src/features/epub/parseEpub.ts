// EPUB parsing via epub.js - entirely client-side. We use epubjs for structure
// (metadata, cover, spine order, TOC) and to load each chapter's XHTML; the text
// itself is cleaned by extractChapterText.
//
// epubjs touches browser globals (document, XMLSerializer, navigator), so it is
// dynamically imported inside the async functions below and must only run client
// side (the page is rendered with ssr:false).

import {
  extractBlocksFromElement,
  paginateBlocks,
  type ChapterBlock,
  type ChapterPage,
} from "./extractChapterText";

export type { ChapterBlock, ChapterPage };

export interface EpubChapterRef {
  /** Spine index - the canonical reading order. */
  index: number;
  href: string;
  label: string;
}

export interface EpubBook {
  id: string;
  title: string;
  author: string;
  language: string;
  /** Object URL for the cover image, or null. */
  cover: string | null;
  chapters: EpubChapterRef[];
  /** Live epubjs Book instance (non-serialisable). */
  _book: any;
}

export class DrmProtectedError extends Error {
  constructor() {
    super("This EPUB is DRM-protected and cannot be opened.");
    this.name = "DrmProtectedError";
  }
}

/** SHA-256 of the file bytes - stable id for dedupe / progress keys. */
export async function hashBytes(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("")
    .slice(0, 32);
}

function stripFragment(href: string): string {
  return href.split("#")[0];
}

/** Flatten the (possibly nested) TOC into href -> label. */
function buildTocLabels(tocItems: any[], out: Map<string, string> = new Map()) {
  for (const item of tocItems || []) {
    if (item.href) {
      const key = stripFragment(item.href).replace(/^\.?\//, "");
      if (!out.has(key)) out.set(key, item.label?.trim() || "");
    }
    if (item.subitems?.length) buildTocLabels(item.subitems, out);
  }
  return out;
}

export async function openEpub(data: ArrayBuffer): Promise<EpubBook> {
  const ePub = (await import("epubjs")).default;
  const book: any = ePub(data);
  await book.ready;

  // DRM: encrypted EPUBs carry META-INF/encryption.xml.
  try {
    if (book.archive?.zip?.file?.("META-INF/encryption.xml")) {
      throw new DrmProtectedError();
    }
  } catch (e) {
    if (e instanceof DrmProtectedError) throw e;
  }

  const [meta, nav] = await Promise.all([
    book.loaded.metadata,
    book.loaded.navigation,
  ]);

  const tocLabels = buildTocLabels(nav?.toc || []);

  const chapters: EpubChapterRef[] = (book.spine?.spineItems || [])
    .filter((si: any) => si.linear !== "no")
    .map((si: any, i: number) => {
      const key = stripFragment(si.href || "").replace(/^\.?\//, "");
      return {
        index: si.index,
        href: si.href,
        label: tocLabels.get(key) || `Section ${i + 1}`,
      };
    });

  let cover: string | null = null;
  try {
    cover = await book.coverUrl();
  } catch {
    cover = null;
  }

  const id = await hashBytes(data);

  return {
    id,
    title: meta?.title?.trim() || "Untitled",
    author: meta?.creator?.trim() || "Unknown author",
    language: meta?.language || "ja",
    cover,
    chapters,
    _book: book,
  };
}

/** Directory of a chapter href, relative to the OPF package (keeps trailing "/").
 *  "text/ch1.xhtml" -> "text/", "ch1.xhtml" -> "". */
function hrefDir(sectionHref: string): string {
  const slash = sectionHref.lastIndexOf("/");
  return slash === -1 ? "" : sectionHref.slice(0, slash + 1);
}

/** Resolve a chapter-relative image src to a displayable URL. For books opened
 *  from bytes (our case) the image is pulled out of the zip as an object URL;
 *  the URLs are cached and revoked by epubjs when the book is destroyed.
 *
 *  Resolution goes through epubjs's own `book.resolve()`, which resolves against
 *  the OPF package directory - the same resolver epubjs uses for every other
 *  asset. Hand-rolling this with `new URL()` breaks whenever the OPF lives in a
 *  sub-folder (OEBPS/, OPS/, …), because the chapter href is OPF-relative and
 *  omits that prefix, so the archive lookup misses. */
async function resolveImageUrl(book: any, sectionHref: string, rawSrc: string): Promise<string | null> {
  try {
    if (/^(data:|blob:|https?:)/i.test(rawSrc)) return rawSrc;
    if (!book.archive || typeof book.resolve !== "function") return null;
    // Join the chapter's dir with the raw src (path.resolve inside book.resolve
    // normalises any "../"), then resolve against the package to a zip path.
    const resolved = book.resolve(hrefDir(sectionHref) + rawSrc);
    return await book.archive.createUrl(resolved, { base64: false });
  } catch {
    return null;
  }
}

/** Load one chapter and return it as paginated, parser-ready pages of
 *  text/image blocks. Set `resolveImages: false` when only the text is needed
 *  (e.g. full-book search) to avoid minting object URLs for every illustration. */
export async function getChapterPages(
  epub: EpubBook,
  spineIndex: number,
  opts: { resolveImages?: boolean } = {}
): Promise<ChapterPage[]> {
  const { resolveImages = true } = opts;
  const book = epub._book;
  const section = book.spine.get(spineIndex);
  if (!section) return [];
  try {
    const contents: Element = await section.load(book.load.bind(book));
    const raw = extractBlocksFromElement(contents);
    const blocks: ChapterBlock[] = [];
    for (const block of raw) {
      if (block.type === "text") {
        blocks.push(block);
        continue;
      }
      if (!resolveImages) continue;
      const src = await resolveImageUrl(book, section.href || "", block.src);
      if (src) blocks.push({ type: "image", src, alt: block.alt });
    }
    return paginateBlocks(blocks);
  } finally {
    try {
      section.unload();
    } catch {
      /* ignore */
    }
  }
}

/** Render the cover (or first chapter) to a small data-URL thumbnail for the shelf. */
export async function coverThumbnailDataUrl(epub: EpubBook): Promise<string | null> {
  if (!epub.cover) return null;
  try {
    const blob = await fetch(epub.cover).then((r) => r.blob());
    return await new Promise<string>((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(fr.result as string);
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}
