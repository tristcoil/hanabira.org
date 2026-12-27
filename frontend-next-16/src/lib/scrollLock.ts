/**
 * Stop the page behind an overlay from scrolling.
 *
 * Lock the document scroller (<html>), never <body>: html carries
 * `overflow-x: hidden` (globals.css), so `body { overflow: hidden }` turned
 * body into its own scroll container and every position:sticky element
 * came unstuck - on the immersion page the pinned video jumped off screen
 * each time a word card opened. Restoring with `overflow: unset` also wiped
 * body's `overflow-x: clip` for the rest of the visit.
 *
 * Counted, so nested overlays (a sheet over a modal) unlock only when the
 * last one closes, and the previous inline value is restored exactly.
 * Returns the unlock function.
 */
let locks = 0;
let previous = "";

export function lockPageScroll(): () => void {
  const html = document.documentElement;
  if (locks === 0) {
    previous = html.style.overflowY;
    html.style.overflowY = "hidden";
  }
  locks++;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    locks--;
    if (locks === 0) html.style.overflowY = previous;
  };
}
