// Turn an EPUB chapter's XHTML into clean, parser-ready content blocks.
//
// The important Japanese-specific detail: <ruby> furigana annotations must have
// their <rt>/<rp> contents removed before reading text, otherwise
//   <ruby>感<rt>かん</rt></ruby>  ->  "感かん"
// which corrupts tokenisation. We keep only the base text (感); the parser /
// ichiran regenerate furigana themselves.
//
// Chapters are extracted as an ordered list of blocks - text runs and images -
// so light-novel illustrations stay at their position in the reading flow.

/** One piece of chapter content, in reading order. */
export type ChapterBlock =
  | { type: "text"; text: string }
  | { type: "image"; src: string; alt: string };

/** A reading page: ordered blocks plus the concatenated plain text
 *  (used by search, TTS, bookmarks excerpts, and the AI tools). */
export interface ChapterPage {
  blocks: ChapterBlock[];
  text: string;
}

// Block-level tags whose boundaries should become line breaks so the parser's
// sentence splitter sees real paragraph structure.
const BLOCK_TAGS = new Set([
  "P", "DIV", "SECTION", "ARTICLE", "BLOCKQUOTE", "LI", "UL", "OL",
  "H1", "H2", "H3", "H4", "H5", "H6", "FIGURE", "FIGCAPTION", "TABLE",
  "TR", "HR", "HEADER", "FOOTER", "ASIDE", "PRE",
]);

// Tags whose entire subtree we drop.
const DROP_TAGS = new Set(["SCRIPT", "STYLE", "RT", "RP", "NOSCRIPT"]);

function normalizeText(raw: string): string {
  return raw
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t ]+/g, " ") // collapse runs of spaces (incl. nbsp)
    .replace(/ *\n */g, "\n") // trim spaces around newlines
    .replace(/\n{3,}/g, "\n\n") // collapse blank-line runs
    .trim();
}

interface WalkState {
  buf: string;
  blocks: ChapterBlock[];
}

function flushText(state: WalkState) {
  const text = normalizeText(state.buf);
  state.buf = "";
  if (text) state.blocks.push({ type: "text", text });
}

function imageSrc(el: Element): string {
  return (
    el.getAttribute("src") ||
    el.getAttribute("href") ||
    el.getAttribute("xlink:href") ||
    el.getAttributeNS?.("http://www.w3.org/1999/xlink", "href") ||
    ""
  );
}

function walk(node: Node, state: WalkState) {
  if (node.nodeType === Node.TEXT_NODE) {
    state.buf += node.textContent || "";
    return;
  }
  if (node.nodeType !== Node.ELEMENT_NODE) return;

  const el = node as Element;
  const tag = el.tagName.toUpperCase();

  if (DROP_TAGS.has(tag)) return;
  if (tag === "BR") {
    state.buf += "\n";
    return;
  }
  // <img> and SVG <image> - light-novel insert illustrations, covers, gaiji.
  if (tag === "IMG" || tag === "IMAGE") {
    const src = imageSrc(el);
    if (src) {
      flushText(state);
      state.blocks.push({ type: "image", src, alt: el.getAttribute("alt") || "" });
    }
    return;
  }

  const isBlock = BLOCK_TAGS.has(tag);
  if (isBlock) state.buf += "\n";
  for (const child of Array.from(el.childNodes)) walk(child, state);
  if (isBlock) state.buf += "\n";
}

/** Extract ordered text/image blocks from a chapter root element
 *  (epubjs gives us <html>). Image src attributes are returned raw -
 *  the caller resolves them against the EPUB archive. */
export function extractBlocksFromElement(root: Element): ChapterBlock[] {
  const body = root.querySelector?.("body") || root;
  const state: WalkState = { buf: "", blocks: [] };
  walk(body, state);
  flushText(state);
  return state.blocks;
}

/** Extract clean text from a chapter root element (text blocks only). */
export function extractTextFromElement(root: Element): string {
  return extractBlocksFromElement(root)
    .filter((b): b is Extract<ChapterBlock, { type: "text" }> => b.type === "text")
    .map((b) => b.text)
    .join("\n\n");
}


const SENTENCE_ENDERS = /([。．！？!?…]+["」』）)]*)/g;

/** Split a paragraph on sentence enders, keeping the delimiter.
 *  Also used by TTS to narrate sentence by sentence. */
export function splitSentences(para: string): string[] {
  return para
    .split(SENTENCE_ENDERS)
    .reduce<string[]>((acc, piece, i) => {
      if (i % 2 === 1) acc[acc.length - 1] += piece; // re-attach ender
      else acc.push(piece);
      return acc;
    }, [])
    .filter((s) => s.trim());
}

// A page-weight stand-in for images so illustration-heavy sections still
// break into pages instead of piling onto one.
const IMAGE_WEIGHT = 600;

/**
 * Split chapter blocks into reading "pages" of roughly `target` characters,
 * breaking on paragraph boundaries (and sentence boundaries for oversized
 * paragraphs). Images stay at their position in the flow. Keeps each
 * ichiran/mecab parse fast and gives natural page-turning.
 */
export function paginateBlocks(blocks: ChapterBlock[], target = 1400): ChapterPage[] {
  type Atom =
    | { kind: "para"; text: string }
    | { kind: "image"; src: string; alt: string };

  const atoms: Atom[] = [];
  for (const block of blocks) {
    if (block.type === "image") {
      atoms.push({ kind: "image", src: block.src, alt: block.alt });
      continue;
    }
    for (const para of block.text.split(/\n{2,}/).map((p) => p.trim()).filter(Boolean)) {
      if (para.length <= target) {
        atoms.push({ kind: "para", text: para });
        continue;
      }
      let buf = "";
      for (const s of splitSentences(para)) {
        if (buf && buf.length + s.length > target) {
          atoms.push({ kind: "para", text: buf });
          buf = "";
        }
        buf += s;
      }
      if (buf) atoms.push({ kind: "para", text: buf });
    }
  }

  const pages: ChapterPage[] = [];
  let pageBlocks: ChapterBlock[] = [];
  let paras: string[] = []; // pending paragraphs of the trailing text block
  let weight = 0;

  const flushTextBlock = () => {
    if (paras.length) {
      pageBlocks.push({ type: "text", text: paras.join("\n\n") });
      paras = [];
    }
  };
  const flushPage = () => {
    flushTextBlock();
    if (pageBlocks.length) {
      const text = pageBlocks
        .filter((b): b is Extract<ChapterBlock, { type: "text" }> => b.type === "text")
        .map((b) => b.text)
        .join("\n\n");
      pages.push({ blocks: pageBlocks, text });
    }
    pageBlocks = [];
    weight = 0;
  };

  for (const atom of atoms) {
    const w = atom.kind === "image" ? IMAGE_WEIGHT : atom.text.length;
    if (weight > 0 && weight + w > target) flushPage();
    if (atom.kind === "image") {
      flushTextBlock();
      pageBlocks.push({ type: "image", src: atom.src, alt: atom.alt });
    } else {
      paras.push(atom.text);
    }
    weight += w;
  }
  flushPage();

  return pages;
}
