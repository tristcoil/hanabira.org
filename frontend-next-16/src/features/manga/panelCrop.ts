// Cropping the manga panel a speech bubble sits in.
//
// A sentence card made from manga is worth far more with the picture that gave
// the sentence its meaning - that is the whole reason people read manga to
// learn. Until now the flashcard dialog asked the reader to take an OS
// screenshot and paste it, which nobody does twice. We already know the block's
// bounding box in natural-image pixels, so the crop is free.

export interface CropBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** Widest edge of the exported crop; keeps a card image well under ~150 KB. */
const MAX_CROP_WIDTH = 900;
const JPEG_QUALITY = 0.82;

/**
 * Crop around `bbox` with enough air to include the drawing, not just the
 * bubble. `context` is how much of the box's own size to add on every side -
 * 0.7 lands on the panel for typical bubbles, and the caller can widen it.
 */
export async function cropPanel(
  objectUrl: string,
  bbox: CropBox,
  context = 0.7
): Promise<string | undefined> {
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new window.Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error("crop: image failed to decode"));
      el.src = objectUrl;
    });
    const iw = img.naturalWidth;
    const ih = img.naturalHeight;
    if (!iw || !ih) return undefined;

    const bw = Math.max(1, bbox.x1 - bbox.x0);
    const bh = Math.max(1, bbox.y1 - bbox.y0);
    const padX = bw * context + 24;
    const padY = bh * context + 24;

    let x0 = Math.max(0, Math.round(bbox.x0 - padX));
    let y0 = Math.max(0, Math.round(bbox.y0 - padY));
    let x1 = Math.min(iw, Math.round(bbox.x1 + padX));
    let y1 = Math.min(ih, Math.round(bbox.y1 + padY));

    // A tall thin tategaki bubble crops to a sliver; give it a readable frame.
    const minW = Math.min(iw, 360);
    const minH = Math.min(ih, 240);
    if (x1 - x0 < minW) {
      const grow = (minW - (x1 - x0)) / 2;
      x0 = Math.max(0, Math.round(x0 - grow));
      x1 = Math.min(iw, Math.round(x1 + grow));
    }
    if (y1 - y0 < minH) {
      const grow = (minH - (y1 - y0)) / 2;
      y0 = Math.max(0, Math.round(y0 - grow));
      y1 = Math.min(ih, Math.round(y1 + grow));
    }

    const cw = Math.max(1, x1 - x0);
    const ch = Math.max(1, y1 - y0);
    const scale = Math.min(1, MAX_CROP_WIDTH / cw);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(cw * scale));
    canvas.height = Math.max(1, Math.round(ch * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) return undefined;
    ctx.drawImage(img, x0, y0, cw, ch, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", JPEG_QUALITY);
  } catch {
    return undefined;
  }
}
