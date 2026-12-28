/**
 * The .srt import/export tools live in a section with this id. On
 * phones the section is collapsed behind one row, so jumping to it has to
 * open it first - every "Import .srt" link goes through
 * openSubtitleTools() instead of a bare scrollIntoView.
 */
export const SUBTITLE_TOOLS_ID = "subtitle-tools-section";
export const OPEN_SUBTITLE_TOOLS_EVENT = "hanabira:open-subtitle-tools";

export function openSubtitleTools() {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new Event(OPEN_SUBTITLE_TOOLS_EVENT));
  // Let the section expand before measuring where to scroll.
  requestAnimationFrame(() => {
    document.getElementById(SUBTITLE_TOOLS_ID)?.scrollIntoView({ behavior: "smooth", block: "start" });
  });
}
