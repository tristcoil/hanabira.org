// The order a reader meets the bubbles on a page.
//
// mokuro lists blocks in detection order, which is usually but not always
// reading order, and a hand-edited or imported page can be in any order. For
// stepping through a page bubble by bubble, the order has to be the one a
// reader's eye follows: rows of the page from top to bottom, and within a row
// right to left for manga (left to right for LTR books).
//
// A row is a band of blocks whose vertical extents overlap enough to be read
// together. Tall tategaki bubbles make "overlap" the right test rather than
// "same top": two bubbles side by side in one panel start at different heights
// but share most of their height.

export interface Boxed {
  bbox: { x0: number; y0: number; x1: number; y1: number };
}

/** Share of the smaller block's height two blocks must share to be one row. */
const ROW_OVERLAP = 0.5;

/** Indices of `blocks` in reading order. */
export function readingOrder(blocks: Boxed[], rtl = true): number[] {
  const items = blocks.map((b, i) => ({
    i,
    y0: Math.min(b.bbox.y0, b.bbox.y1),
    y1: Math.max(b.bbox.y0, b.bbox.y1),
    cx: (b.bbox.x0 + b.bbox.x1) / 2,
  }));
  items.sort((a, b) => a.y0 - b.y0 || (rtl ? b.cx - a.cx : a.cx - b.cx));

  const rows: { y0: number; y1: number; members: typeof items }[] = [];
  for (const item of items) {
    const h = Math.max(1, item.y1 - item.y0);
    const row = rows.find((r) => {
      const overlap = Math.min(item.y1, r.y1) - Math.max(item.y0, r.y0);
      const rowH = Math.max(1, Math.min(...r.members.map((m) => m.y1 - m.y0)));
      return overlap >= ROW_OVERLAP * Math.min(h, rowH);
    });
    if (row) {
      row.members.push(item);
      row.y0 = Math.min(row.y0, item.y0);
      row.y1 = Math.max(row.y1, item.y1);
    } else {
      rows.push({ y0: item.y0, y1: item.y1, members: [item] });
    }
  }

  rows.sort((a, b) => a.y0 - b.y0);
  return rows.flatMap((r) =>
    r.members.sort((a, b) => (rtl ? b.cx - a.cx : a.cx - b.cx)).map((m) => m.i)
  );
}
