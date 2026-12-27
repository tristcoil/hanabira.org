// Display typefaces for Mix-ups, loaded at runtime from Google Fonts like the
// quick vocab card fonts (src/lib/webFonts.ts - next/font fetched them at build
// time). The browser fetches only the unicode-range slices a page actually
// uses, and only once the text renders.
//
//   明朝 Shippori Mincho - print: books, newspapers; the specimen face for glyphs
//   教科書体 Klee One      - textbook style; the closest a font gets to handwriting
//   ゴシック              - the site's own Japanese sans stack (screens, signs)

import { loadWebFont, webFont } from "@/lib/webFonts";

export const mincho = webFont("Shippori Mincho", [500, 700], '"Hiragino Mincho ProN", "Yu Mincho", serif', "wf-mincho");
export const kyokasho = webFont("Klee One", [600], '"Hiragino Mincho ProN", "Yu Mincho", serif', "wf-kyokasho");
loadWebFont(mincho);
loadWebFont(kyokasho);

export const GOTHIC_STACK = '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Hiragino Sans", "Yu Gothic", Meiryo, sans-serif';
