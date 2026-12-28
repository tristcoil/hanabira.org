import type { WebFont } from "@/lib/webFonts";

/**
 * The stylesheet of a runtime web font (src/lib/webFonts.ts). React hoists it
 * into <head> and renders one link per href however many components ask, so a
 * server-rendered page has its faces from the first paint.
 */
export default function WebFontLink({ font }: { font: Pick<WebFont, "href"> }) {
  return <link rel="stylesheet" href={font.href} precedence="default" />;
}
