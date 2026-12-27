// Japanese display faces from Google Fonts, loaded by the browser
// at runtime - not through next/font. next/font/google downloads every
// unicode-range slice of every weight while the image BUILDS (about 100 files
// per CJK weight, ~3,700 across the site) and Turbopack's fetch does not retry,
// so a single timeout failed the Docker build (2026-11-14). The root layout
// loads Noto Sans JP the same runtime way. The browser fetches only the
// unicode-range slices a page actually draws.
//
//   const mincho = webFont("Shippori Mincho", [500, 800], "serif");
//   <WebFontLink font={mincho} />          a server-rendered page links it
//   loadWebFont(mincho)                     client code adds it once
//   style={mincho.style}                    next/font's className, as a style
//   style={fontVars({ "--x": mincho })}     next/font's `variable`

import type { CSSProperties } from "react";

export interface WebFont {
  family: string;
  /** font-family value: the face, then its fallback. */
  stack: string;
  /** The Google Fonts CSS2 stylesheet for these weights. */
  href: string;
  /** The family, plus the weight when only one is loaded (as next/font's className applies it). */
  style: CSSProperties;
  /** A globals.css class doing the same, for components that pass classNames around ("" when none). */
  className: string;
}

export function webFont(family: string, weights: number[], fallback: string, className = ""): WebFont {
  const ws = [...new Set(weights)].sort((a, b) => a - b);
  const stack = `"${family}", ${fallback}`;
  return {
    family,
    stack,
    href: `https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${ws.join(";")}&display=swap`,
    style: ws.length === 1 ? { fontFamily: stack, fontWeight: ws[0] } : { fontFamily: stack },
    className,
  };
}

/** CSS custom properties holding font stacks: the replacement for next/font's `variable`. */
export function fontVars(vars: Record<string, WebFont>): CSSProperties {
  return Object.fromEntries(Object.entries(vars).map(([name, font]) => [name, font.stack])) as CSSProperties;
}

const added = new Set<string>();

/** Adds a font's stylesheet to the document once. Client only - a no-op on the server. */
export function loadWebFont(font: Pick<WebFont, "href">): void {
  if (typeof document === "undefined" || added.has(font.href)) return;
  added.add(font.href);
  const links = document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"]');
  for (const l of links) if (l.href === font.href) return;
  const link = document.createElement("link");
  link.rel = "stylesheet";
  link.href = font.href;
  document.head.appendChild(link);
}
