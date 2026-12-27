import { ImageResponse } from "next/og";
import { NextRequest } from "next/server";
import type { ReactNode } from "react";
import { bandFor } from "@/features/quest/level";
import {
  COMPREHENSION_NOUN,
  parseShareCard,
  quizPct,
  RANKS,
  ShareCard,
  stageTitle,
} from "@/data/shareCards";

// Social share card generator (1200x630 PNG). Card data comes from validated
// query params (see data/shareCards.ts) - invalid or missing params render a
// generic brand card so the bare /share page still unfurls nicely.

const WIDTH = 1200;
const HEIGHT = 630;

const NORD = {
  bgGradient: "linear-gradient(135deg, #2e3440 0%, #3b4252 60%, #434c5e 100%)",
  text: "#eceff4",
  textSoft: "#d8dee9",
  muted: "#81a1c1",
  cyan: "#88c0d0",
  green: "#a3be8c",
  amber: "#ebcb8b",
  dark: "#2e3440",
};

const BRAND = { blue: "#3B52A4", periwinkle: "#A3B1D6" };

// Heroicons 24/solid path data (inlined - satori renders SVG natively).
const ICON_PATHS: Record<string, string> = {
  fire: "M12.963 2.286a.75.75 0 0 0-1.071-.136 9.742 9.742 0 0 0-3.539 6.176 7.547 7.547 0 0 1-1.705-1.715.75.75 0 0 0-1.152-.082A9 9 0 1 0 15.68 4.534a7.46 7.46 0 0 1-2.717-2.248ZM15.75 14.25a3.75 3.75 0 1 1-7.313-1.172c.628.465 1.35.81 2.133 1a5.99 5.99 0 0 1 1.925-3.546 3.75 3.75 0 0 1 3.255 3.718Z",
  trophy:
    "M5.166 2.621v.858c-1.035.148-2.059.33-3.071.543a.75.75 0 0 0-.584.859 6.753 6.753 0 0 0 6.138 5.6 6.73 6.73 0 0 0 2.743 1.346A6.707 6.707 0 0 1 9.279 15H8.54c-1.036 0-1.875.84-1.875 1.875V19.5h-.75a2.25 2.25 0 0 0-2.25 2.25c0 .414.336.75.75.75h15a.75.75 0 0 0 .75-.75 2.25 2.25 0 0 0-2.25-2.25h-.75v-2.625c0-1.036-.84-1.875-1.875-1.875h-.739a6.706 6.706 0 0 1-1.112-3.173 6.73 6.73 0 0 0 2.743-1.347 6.753 6.753 0 0 0 6.139-5.6.75.75 0 0 0-.585-.858 47.077 47.077 0 0 0-3.07-.543V2.62a.75.75 0 0 0-.658-.744 49.22 49.22 0 0 0-6.093-.377c-2.063 0-4.096.128-6.093.377a.75.75 0 0 0-.657.744Zm0 2.629c0 1.196.312 2.32.857 3.294A5.266 5.266 0 0 1 3.16 5.337a45.6 45.6 0 0 1 2.006-.343v.256Zm13.5 0v-.256c.674.1 1.343.214 2.006.343a5.265 5.265 0 0 1-2.863 3.207 6.72 6.72 0 0 0 .857-3.294Z",
  star: "M10.788 3.21c.448-1.077 1.976-1.077 2.424 0l2.082 5.006 5.404.434c1.164.093 1.636 1.545.749 2.305l-4.117 3.527 1.257 5.273c.271 1.136-.964 2.033-1.96 1.425L12 18.354 7.373 21.18c-.996.608-2.231-.29-1.96-1.425l1.257-5.273-4.117-3.527c-.887-.76-.415-2.212.749-2.305l5.404-.434 2.082-5.005Z",
  bolt: "M14.615 1.595a.75.75 0 0 1 .359.852L12.982 9.75h7.268a.75.75 0 0 1 .548 1.262l-10.5 11.25a.75.75 0 0 1-1.272-.71l1.992-7.302H3.75a.75.75 0 0 1-.548-1.262l10.5-11.25a.75.75 0 0 1 .913-.143Z",
};

function Icon({
  name,
  size,
  color,
}: {
  name: keyof typeof ICON_PATHS;
  size: number;
  color: string;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={color}>
      <path d={ICON_PATHS[name]} />
    </svg>
  );
}

type LoadedFont = { data: ArrayBuffer; weight: 400 | 700 };

// Fetch Noto Sans JP 400 + 700 subsets covering exactly the glyphs the card
// renders (same trick as japanese/reading/[slug]/opengraph-image.tsx). Both
// weights are needed: fonts passed to satori take priority over its built-in
// default, so a bold-only subset would make covered glyphs render bold
// mid-word in regular text. A non-browser User-Agent makes Google Fonts
// serve TTF, which satori can parse.
async function loadJpFonts(text: string): Promise<LoadedFont[] | null> {
  if (!text) return null;
  try {
    const cssUrl = `https://fonts.googleapis.com/css2?family=Noto+Sans+JP:wght@400;700&text=${encodeURIComponent(text)}`;
    const css = await (await fetch(cssUrl)).text();
    const fonts: LoadedFont[] = [];
    for (const block of css.split("@font-face")) {
      const weight = block.match(/font-weight:\s*(400|700)/)?.[1];
      const url = block.match(
        /src:\s*url\((.+?)\)\s*format\('(?:opentype|truetype)'\)/
      )?.[1];
      if (!weight || !url) continue;
      const res = await fetch(url);
      if (!res.ok) continue;
      const buf = await res.arrayBuffer();
      // Satori throws (500ing the whole image) on non-TTF/OTF data - verify
      // the sfnt signature so a bad payload degrades to the default-font card.
      const sig = new DataView(buf).getUint32(0);
      if (sig !== 0x00010000 && sig !== 0x4f54544f /* OTTO */) continue;
      fonts.push({ data: buf, weight: parseInt(weight, 10) as 400 | 700 });
    }
    // Require both weights - a partial set reintroduces the mixed-weight bug.
    return fonts.length === 2 ? fonts : null;
  } catch {
    return null;
  }
}

/** Every string the card renders, for the font subset request. */
function cardGlyphs(card: ShareCard | null): string {
  const parts = [
    "花hanabira.org",
    "Free, open-source Japanese learning",
    card ? PILL_LABEL[card.type] : "",
  ];
  if (card) {
    switch (card.type) {
      case "streak":
        parts.push(
          String(card.days),
          "day study streak",
          `Longest streak: ${card.best} days`
        );
        break;
      case "quiz":
        parts.push(
          `${quizPct(card)}%`,
          `${card.score} / ${card.total} correct · Japanese vocabulary quiz`,
          "合格 · PASSED",
          "New personal best"
        );
        break;
      case "achievement":
        parts.push("ACHIEVEMENT UNLOCKED", card.name, card.description);
        break;
      case "progress":
        parts.push(
          RANKS[card.rank].jp,
          RANKS[card.rank].en,
          `${card.reviews.toLocaleString("en-US")} card reviews`,
          `${card.streak}-day streak`,
          `Best: ${card.best} days`,
          `JLPT ${card.jlpt?.toUpperCase() ?? ""} vocab: ${card.pct ?? ""}%`
        );
        break;
      case "vocab_milestone":
        parts.push(
          card.words.toLocaleString("en-US"),
          `JLPT ${card.level.toUpperCase()} words known`,
          "Learned with Quick Vocab flip cards"
        );
        break;
      case "level_up":
        parts.push(
          bandFor(card.level).jp,
          `Level ${card.level}`,
          `${bandFor(card.level).romaji} · ${bandFor(card.level).en}`,
          `${card.words.toLocaleString("en-US")} words proven`,
          "Your level is your vocabulary. No XP."
        );
        break;
      case "stage_complete":
        parts.push("修了", stageTitle(card), `${card.units} units · guided path`, "Certificate of completion · hanabira.org");
        break;
      case "comprehension":
        parts.push(
          `${card.pct}%`,
          `of this ${COMPREHENSION_NOUN[card.kind]} understood`,
          `was ${card.from}%`,
          "理解",
          "Learned exactly the words in the way"
        );
        break;
    }
  } else {
    parts.push(
      "Learn Japanese through real immersion",
      "JLPT vocabulary",
      "Kanji",
      "Grammar",
      "SRS flashcards"
    );
  }
  return Array.from(new Set(parts.join(""))).join("");
}

const PILL_LABEL: Record<ShareCard["type"], string> = {
  streak: "DAILY STREAK",
  quiz: "QUIZ RESULT",
  achievement: "ACHIEVEMENT",
  progress: "LEARNER PROFILE",
  vocab_milestone: "VOCAB MILESTONE",
  comprehension: "GAP CLOSED",
  level_up: "LEVEL UP",
  stage_complete: "CERTIFICATE",
};

function accentFor(card: ShareCard | null): string {
  if (!card) return NORD.cyan;
  switch (card.type) {
    case "streak":
      return NORD.amber;
    case "quiz":
      return quizPct(card) >= (card.exam ? 60 : 80) ? NORD.green : NORD.cyan;
    case "achievement":
      return NORD.amber;
    case "progress":
      return NORD.cyan;
    case "vocab_milestone":
      return NORD.green;
    case "comprehension":
      return NORD.green;
    case "level_up":
      return NORD.cyan;
    case "stage_complete":
      return NORD.green;
  }
}

function Chip({
  children,
  accent,
}: {
  children: ReactNode;
  accent?: string;
}) {
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "10px 26px",
        borderRadius: 9999,
        fontSize: 28,
        background: accent ?? "rgba(236, 239, 244, 0.08)",
        border: accent ? "none" : "1px solid rgba(236, 239, 244, 0.2)",
        color: accent ? NORD.dark : NORD.textSoft,
        fontWeight: accent ? 700 : 400,
      }}
    >
      {children}
    </div>
  );
}

function BigStat({
  value,
  label,
  icon,
  accent,
}: {
  value: string;
  label: string;
  icon: keyof typeof ICON_PATHS;
  accent: string;
}) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 40 }}>
      <Icon name={icon} size={150} color={accent} />
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: 170,
            fontWeight: 700,
            lineHeight: 1,
            color: NORD.text,
          }}
        >
          {value}
        </div>
        <div style={{ display: "flex", fontSize: 40, color: NORD.textSoft }}>
          {label}
        </div>
      </div>
    </div>
  );
}

function cardBody(card: ShareCard | null, accent: string, hasJpFont: boolean) {
  if (!card) {
    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 28 }}>
        <div
          style={{
            display: "flex",
            fontSize: 68,
            fontWeight: 700,
            lineHeight: 1.15,
            color: NORD.text,
            maxWidth: 900,
          }}
        >
          Learn Japanese through real immersion
        </div>
        <div style={{ display: "flex", gap: 16 }}>
          <Chip>JLPT vocabulary</Chip>
          <Chip>Kanji</Chip>
          <Chip>Grammar</Chip>
          <Chip>SRS flashcards</Chip>
        </div>
      </div>
    );
  }

  switch (card.type) {
    case "streak":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          <BigStat
            value={String(card.days)}
            label="day study streak"
            icon="fire"
            accent={accent}
          />
          {card.best > card.days && (
            <div style={{ display: "flex", gap: 16 }}>
              <Chip>Longest streak: {card.best} days</Chip>
            </div>
          )}
        </div>
      );
    case "quiz": {
      const pct = quizPct(card);
      const passed = card.exam && pct >= 60;
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          <BigStat
            value={`${pct}%`}
            label={`${card.score} / ${card.total} correct · Japanese vocabulary quiz`}
            icon="bolt"
            accent={accent}
          />
          {(passed || card.best) && (
            <div style={{ display: "flex", gap: 16 }}>
              {passed && (
                <Chip accent={NORD.green}>
                  {hasJpFont ? "合格 · PASSED" : "PASSED"}
                </Chip>
              )}
              {card.best && (
                <Chip accent={NORD.amber}>
                  <Icon name="star" size={26} color={NORD.dark} />
                  New personal best
                </Chip>
              )}
            </div>
          )}
        </div>
      );
    }
    case "achievement":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
          <Icon name="trophy" size={160} color={accent} />
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                fontSize: 26,
                fontWeight: 700,
                letterSpacing: 4,
                color: accent,
              }}
            >
              ACHIEVEMENT UNLOCKED
            </div>
            <div
              style={{
                display: "flex",
                fontSize: 82,
                fontWeight: 700,
                lineHeight: 1.1,
                color: NORD.text,
              }}
            >
              {card.name}
            </div>
            <div
              style={{ display: "flex", fontSize: 34, color: NORD.textSoft }}
            >
              {card.description}
            </div>
          </div>
        </div>
      );
    case "progress": {
      const rank = RANKS[card.rank];
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 34 }}>
          <div
            style={{
              display: "flex",
              flexDirection: "column",
              gap: 6,
            }}
          >
            {hasJpFont && (
              <div
                style={{
                  display: "flex",
                  fontSize: 110,
                  fontWeight: 700,
                  lineHeight: 1.1,
                  color: NORD.text,
                }}
              >
                {rank.jp}
              </div>
            )}
            <div
              style={{
                display: "flex",
                fontSize: hasJpFont ? 44 : 90,
                fontWeight: 700,
                color: hasJpFont ? NORD.textSoft : NORD.text,
              }}
            >
              {rank.en}
            </div>
          </div>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            {card.reviews > 0 && (
              <Chip>{card.reviews.toLocaleString("en-US")} card reviews</Chip>
            )}
            {card.streak > 0 && <Chip>{card.streak}-day streak</Chip>}
            {card.best > card.streak && <Chip>Best: {card.best} days</Chip>}
            {card.jlpt && card.pct !== undefined && (
              <Chip>
                JLPT {card.jlpt.toUpperCase()} vocab: {card.pct}%
              </Chip>
            )}
          </div>
        </div>
      );
    }
    case "vocab_milestone":
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          <BigStat
            value={card.words.toLocaleString("en-US")}
            label={`JLPT ${card.level.toUpperCase()} words known`}
            icon="star"
            accent={accent}
          />
          <div style={{ display: "flex", gap: 16 }}>
            <Chip>Learned with Quick Vocab flip cards</Chip>
          </div>
        </div>
      );
    case "stage_complete":
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
          {hasJpFont && (
            <div style={{ display: "flex", fontSize: 150, fontWeight: 700, lineHeight: 1, color: accent }}>修了</div>
          )}
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", fontSize: 26, fontWeight: 700, letterSpacing: 4, color: accent }}>
              CERTIFICATE OF COMPLETION
            </div>
            <div style={{ display: "flex", fontSize: 64, fontWeight: 700, lineHeight: 1.1, color: NORD.text }}>
              {stageTitle(card)}
            </div>
            <div style={{ display: "flex", fontSize: 34, color: NORD.textSoft }}>
              {card.units} units · guided {"Japanese"} path
            </div>
          </div>
        </div>
      );
    case "level_up": {
      // The band glyph is the hero - it is the name people will say. Level
      // and words sit beside it; the standing line is the positioning.
      const band = bandFor(card.level);
      return (
        <div style={{ display: "flex", alignItems: "center", gap: 44 }}>
          <div
            style={{
              display: "flex",
              fontSize: 168,
              fontWeight: 700,
              lineHeight: 1,
              color: accent,
            }}
          >
            {band.jp}
          </div>
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div
              style={{
                display: "flex",
                fontSize: 82,
                fontWeight: 700,
                lineHeight: 1.1,
                color: NORD.text,
              }}
            >
              Level {card.level}
            </div>
            <div style={{ display: "flex", fontSize: 30, color: NORD.muted }}>
              {band.romaji} · {band.en}
            </div>
            <div style={{ display: "flex", gap: 16, marginTop: 8 }}>
              <Chip accent={accent}>{card.words.toLocaleString("en-US")} words proven</Chip>
              <Chip>Your level is your vocabulary. No XP.</Chip>
            </div>
          </div>
        </div>
      );
    }
    case "comprehension":
      // The crossing is the story, so the big number is where they are now
      // and the chip is where they started - the delta reads itself.
      return (
        <div style={{ display: "flex", flexDirection: "column", gap: 36 }}>
          <BigStat
            value={`${card.pct}%`}
            label={`of this ${COMPREHENSION_NOUN[card.kind]} understood`}
            icon="bolt"
            accent={accent}
          />
          <div style={{ display: "flex", gap: 16 }}>
            <Chip accent={accent}>was {card.from}%</Chip>
            <Chip>Learned exactly the words in the way</Chip>
          </div>
        </div>
      );
  }
}

export async function GET(request: NextRequest) {
  const params: Record<string, string> = {};
  request.nextUrl.searchParams.forEach((v, k) => {
    params[k] = v;
  });
  const card = parseShareCard(params);
  const accent = accentFor(card);
  const jpFonts = await loadJpFonts(cardGlyphs(card));
  const hasJpFont = jpFonts !== null;

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 56,
          background: NORD.bgGradient,
          color: NORD.text,
          fontFamily: hasJpFont ? "NotoSansJP" : "sans-serif",
          position: "relative",
        }}
      >
        {hasJpFont && (
          <div
            style={{
              display: "flex",
              position: "absolute",
              right: -30,
              bottom: -110,
              fontSize: 460,
              fontWeight: 700,
              color: "rgba(236, 239, 244, 0.05)",
            }}
          >
            花
          </div>
        )}

        {/* Top bar: brand mark left, card-type pill right */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            {hasJpFont && (
              <div
                style={{
                  display: "flex",
                  width: 68,
                  height: 68,
                  borderRadius: 9999,
                  background: BRAND.periwinkle,
                  alignItems: "center",
                  justifyContent: "center",
                }}
              >
                <div
                  style={{
                    display: "flex",
                    width: 60,
                    height: 60,
                    borderRadius: 9999,
                    background: "#ffffff",
                    alignItems: "center",
                    justifyContent: "center",
                    color: BRAND.blue,
                    fontSize: 38,
                    fontWeight: 700,
                    paddingBottom: 4,
                  }}
                >
                  花
                </div>
              </div>
            )}
            <div style={{ display: "flex", fontSize: 36, fontWeight: 700 }}>
              hanabira
            </div>
          </div>
          {card && (
            <div
              style={{
                display: "flex",
                alignItems: "center",
                background: accent,
                color: NORD.dark,
                fontSize: 22,
                fontWeight: 700,
                letterSpacing: 3,
                padding: "10px 28px",
                borderRadius: 9999,
              }}
            >
              {PILL_LABEL[card.type]}
            </div>
          )}
        </div>

        {cardBody(card, accent, hasJpFont)}

        {/* Bottom bar */}
        <div
          style={{
            display: "flex",
            justifyContent: "space-between",
            alignItems: "center",
            fontSize: 26,
          }}
        >
          <div style={{ display: "flex", color: NORD.cyan, fontWeight: 700 }}>
            hanabira.org
          </div>
          <div style={{ display: "flex", color: NORD.muted }}>
            Free, open-source Japanese learning
          </div>
        </div>
      </div>
    ),
    {
      width: WIDTH,
      height: HEIGHT,
      headers: { "Cache-Control": "public, max-age=86400" },
      fonts: jpFonts
        ? jpFonts.map((f) => ({
            name: "NotoSansJP",
            data: f.data,
            weight: f.weight,
            style: "normal" as const,
          }))
        : undefined,
    }
  );
}
