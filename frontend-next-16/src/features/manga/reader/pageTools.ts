// Moving through a page bubble by bubble, finding lines, translating a page.
//
// Bubble-by-bubble reading turns any manga into a graded reader: Space steps
// to the next bubble in reading order (rows top to bottom, right to left in
// manga), the card follows, and stepping past the last bubble turns the page.

import { makeAuthenticatedRequest } from "@/utils/api";
import { isIPlusOne } from "../iPlusOne";
import { readingOrder } from "../readingOrder";
import type { OcrBlock } from "../types";
import { notify } from "./notify";
import { currentVisible, useReader } from "./store";

const get = () => useReader.getState();

/** Bubbles on the visible page(s), in reading order (earlier page first). */
export function orderedVisibleBubbles(): { page: number; block: OcrBlock }[] {
  const s = get();
  return currentVisible(s).flatMap((page) => {
    const blocks = s.ocr[page] ?? [];
    return readingOrder(blocks, s.settings.rtl).map((i) => ({ page, block: blocks[i] }));
  });
}

/** Select the next (or previous) bubble; past the page's edge, turn the page. */
export function stepBubble(dir: 1 | -1): void {
  const list = orderedVisibleBubbles();
  const sel = get().selection;
  const at = sel ? list.findIndex((x) => x.block === sel.block) : -1;
  if (list.length && at === -1) {
    const first = dir > 0 ? list[0] : list[list.length - 1];
    get().select(first.page, first.block);
    return;
  }
  const next = at + dir;
  if (next >= 0 && next < list.length) {
    get().select(list[next].page, list[next].block);
    return;
  }
  const before = get().current;
  get().turn(dir);
  if (get().current === before) return;
  const after = orderedVisibleBubbles();
  if (after.length) {
    const target = dir > 0 ? after[0] : after[after.length - 1];
    get().select(target.page, target.block);
  }
}

/** Jump to the next bubble on screen that is one new word away. */
export function nextIPlusOne(): void {
  const s = get();
  const list = orderedVisibleBubbles();
  const at = s.selection ? list.findIndex((x) => x.block === s.selection!.block) : -1;
  const rotated = [...list.slice(at + 1), ...list.slice(0, at + 1)];
  const hit = rotated.find((x) => {
    const r = s.readiness.get(x.block);
    return r ? isIPlusOne(r) : false;
  });
  if (hit) {
    get().select(hit.page, hit.block);
  } else {
    notify({
      type: "info",
      message: "No i+1 bubble on this page",
      description: s.auth.loggedIn || s.settings.level ? "Every bubble here is either known or has more than one new word." : "Tell the reader your level (Settings) to see which bubbles are one word away.",
      duration: 5000,
    });
  }
}

/** Lines of the volume containing `query`, in page order (first 50). */
export function searchBlocks(query: string): { page: number; block: OcrBlock }[] {
  const q = query.trim();
  if (!q) return [];
  const s = get();
  const found: { page: number; block: OcrBlock }[] = [];
  const pages = Object.keys(s.ocr).map(Number).sort((a, b) => a - b);
  for (const page of pages) {
    for (const block of s.ocr[page] ?? []) {
      if (block.text.includes(q)) found.push({ page, block });
      if (found.length >= 50) return found;
    }
  }
  return found;
}

/** Translate every bubble of the page in one call; bubbles get [N] badges to match. */
export async function translatePage(): Promise<void> {
  const s = get();
  if (!s.auth.idToken) return;
  const page = s.selection?.page ?? currentVisible(s)[0] ?? s.current;
  const blocks = s.ocr[page] ?? [];
  if (!blocks.length || s.pageTranslating) return;
  const epoch = s.epoch;
  s.set({ pageTranslating: true });
  try {
    const numbered = blocks.map((b, i) => `[${i + 1}] ${b.text}`).join("\n");
    const data = (await makeAuthenticatedRequest("POST", "/llm-api/v1/translate-to-english", s.auth.idToken, {
      userPrompt: `Translate each numbered Japanese manga bubble to natural English. Preserve the [N] numbering:\n\n${numbered}`,
    })) as { choices?: { message?: { content?: string } }[] };
    if (get().epoch !== epoch) return;
    get().set({ pageTranslations: { ...get().pageTranslations, [page]: data?.choices?.[0]?.message?.content ?? "" } });
    get().openPanel("bubble");
  } catch {
    notify({ type: "error", message: "Could not translate the page", description: "The translator is unavailable.", duration: 6000 });
  } finally {
    if (get().epoch === epoch) get().set({ pageTranslating: false });
  }
}

export function canFullscreen(): boolean {
  return typeof document !== "undefined" && Boolean(document.fullscreenEnabled);
}

export function toggleFullscreen(): void {
  if (!canFullscreen()) return;
  if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
  else void document.documentElement.requestFullscreen().catch(() => {});
}
