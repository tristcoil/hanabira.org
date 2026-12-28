import { ImageResponse } from "next/og";
import { getStoryMeta, formatJlptLevel } from "@/data/readingStories";

// Per-story social share card (og:image / twitter:image). Generated once per
// story and cached; falls back to an English-only card when the Japanese font
// subset cannot be fetched (no internet egress).

export const revalidate = 86400;
export const alt = "Japanese Reading Practice story card";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const LEVEL_ACCENT: Record<string, string> = {
  jlpt_n5: "#10b981",
  jlpt_n4: "#0ea5e9",
  jlpt_n3: "#f59e0b",
  jlpt_n2: "#f97316",
  jlpt_n1: "#f43f5e",
};

// Fetch a Noto Sans JP subset covering exactly the glyphs we render. A
// non-browser User-Agent (node fetch's default) makes Google Fonts serve TTF,
// which satori can parse (it cannot read woff2/eot).
async function loadJpFont(text: string): Promise<ArrayBuffer | null> {
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@700&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(cssUrl)).text();
    const match = css.match(/src:\s*url\((.+?)\)\s*format\('(opentype|truetype)'\)/);
    if (!match) return null;
    const res = await fetch(match[1]);
    if (!res.ok) return null;
    const buf = await res.arrayBuffer();
    // Satori throws (500ing the whole image) on non-TTF/OTF data - verify the
    // sfnt signature so a bad payload degrades to the English-only card.
    const sig = new DataView(buf).getUint32(0);
    if (sig !== 0x00010000 && sig !== 0x4f54544f /* OTTO */) return null;
    return buf;
  } catch {
    return null;
  }
}

export default async function Image({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const story = getStoryMeta(slug);

  const title = story?.title ?? "Japanese Reading Practice";
  const titleJp = story?.titleJp ?? "";
  const romaji = story?.titleRomaji ?? "";
  const level = story ? formatJlptLevel(story.p_tag) : "JLPT";
  const accent = LEVEL_ACCENT[story?.p_tag?.toLowerCase() ?? ""] ?? "#88c0d0";

  const jpFont = titleJp ? await loadJpFont(titleJp) : null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 64,
          background: "linear-gradient(135deg, #2e3440 0%, #3b4252 60%, #434c5e 100%)",
          color: "#eceff4",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              display: "flex",
              backgroundColor: accent,
              color: "#ffffff",
              fontSize: 28,
              fontWeight: 700,
              padding: "10px 28px",
              borderRadius: 9999,
            }}
          >
            {level}
          </div>
          <div style={{ display: "flex", fontSize: 28, color: "#81a1c1" }}>
            Japanese Reading Practice
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          {jpFont && (
            <div
              style={{
                display: "flex",
                fontSize: 84,
                fontWeight: 700,
                fontFamily: "NotoSansJP",
                lineHeight: 1.15,
              }}
            >
              {titleJp}
            </div>
          )}
          <div
            style={{
              display: "flex",
              fontSize: jpFont ? 44 : 64,
              fontWeight: 700,
              color: jpFont ? "#d8dee9" : "#eceff4",
              lineHeight: 1.2,
            }}
          >
            {title}
          </div>
          {romaji && (
            <div
              style={{
                display: "flex",
                fontSize: 28,
                color: "#81a1c1",
                fontStyle: "italic",
              }}
            >
              {romaji}
            </div>
          )}
        </div>

        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 26,
            color: "#88c0d0",
          }}
        >
          <div style={{ display: "flex" }}>hanabira.org</div>
          <div style={{ display: "flex", color: "#81a1c1" }}>
            Free graded stories · audio · furigana · vocabulary
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: jpFont
        ? [{ name: "NotoSansJP", data: jpFont, weight: 700 as const, style: "normal" as const }]
        : undefined,
    }
  );
}
