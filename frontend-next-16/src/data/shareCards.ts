// Shared model for social share cards. Used by three consumers:
import { bandFor } from "@/features/quest/level";
import { CURRICULUM, type PathLang } from "@/content/curriculum/registry";
//   - /api/share-card  (server: renders the 1200x630 PNG)
//   - /share           (server: public landing page + OG metadata)
//   - ShareCardModal   (client: download / copy / share actions)
// Card values arrive as untrusted query params - everything is parsed,
// clamped, and whitelisted here. No free-form text ever reaches the
// rendered image or metadata.

export const SITE_URL = "https://hanabira.org";

// Mirrors `levelMilestones` in app/user-dashboard/page.tsx - keep in sync.
export const RANKS: { jp: string; en: string }[] = [
  { jp: "芽生え", en: "Seedling" },
  { jp: "初心者", en: "Novice" },
  { jp: "学習者", en: "Learner" },
  { jp: "見習い", en: "Apprentice" },
  { jp: "練習生", en: "Trainee" },
  { jp: "実践者", en: "Practitioner" },
  { jp: "中級者", en: "Intermediate" },
  { jp: "熟練者", en: "Skilled" },
  { jp: "達人", en: "Expert" },
  { jp: "専門家", en: "Specialist" },
  { jp: "上級者", en: "Advanced" },
  { jp: "名人", en: "Master" },
  { jp: "宗師", en: "Grandmaster" },
  { jp: "師範", en: "Mentor" },
  { jp: "大師", en: "Great Master" },
  { jp: "賢者", en: "Sage" },
  { jp: "覇者", en: "Champion" },
  { jp: "伝説", en: "Legend" },
  { jp: "不滅", en: "Immortal" },
];

// Mirrors the catalog in backend/flask/modules/login_streak.py - keep in sync.
export const SHARE_ACHIEVEMENTS: Record<
  string,
  { name: string; description: string }
> = {
  comeback_king: {
    name: "Comeback King",
    description: "Repaired a streak after breaking it",
  },
  weekend_warrior: {
    name: "Weekend Warrior",
    description: "Studied every weekend for a full month",
  },
  vacation_scholar: {
    name: "Vacation Scholar",
    description: "Logged in during an active vacation period",
  },
  kanji_collector_100: {
    name: "Kanji Collector",
    description: "Mastered 100 kanji in flashcards",
  },
  kanji_collector_500: {
    name: "Kanji Connoisseur",
    description: "Mastered 500 kanji in flashcards",
  },
  kanji_collector_1000: {
    name: "Kanji Sage",
    description: "Mastered 1,000 kanji in flashcards",
  },
  first_reading: {
    name: "First Pages",
    description: "Logged a first reading session",
  },
  dedicated_reader_600: {
    name: "Dedicated Reader",
    description: "Read Japanese for 10 hours in total",
  },
};

const JLPT_LEVELS = ["n1", "n2", "n3", "n4", "n5"] as const;
export type JlptLevel = (typeof JLPT_LEVELS)[number];

export type ShareCard =
  | { type: "streak"; days: number; best: number }
  | { type: "quiz"; score: number; total: number; exam: boolean; best: boolean }
  | { type: "achievement"; id: string; name: string; description: string }
  | {
      type: "progress";
      rank: number; // index into RANKS
      reviews: number;
      streak: number;
      best: number;
      jlpt?: JlptLevel;
      pct?: number;
    }
  | { type: "vocab_milestone"; level: JlptLevel; words: number }
  | {
      // Reached a new Hanabira level (IDENTITY_AND_COVERAGE plan B3). The
      // level is the proven-word count, so `words` is the whole story; the
      // band is derived from `level` (features/quest/level.ts), never carried.
      type: "level_up";
      level: number;
      words: number;
    }
  | {
      // Finished every unit of one guided-path stage - the certificate a
      // classroom student (or anyone) can show. Only the stage INDEX and the
      // language travel in the URL; the stage title is derived from the
      // curriculum manifest, so no free text ever reaches the OG image.
      type: "stage_complete";
      lang: PathLang;
      stage: number;
      units: number;
    }
  | {
      // Crossed the comprehension threshold on one piece of content the
      // learner chose themselves (IDENTITY_AND_COVERAGE plan D4). `from` is
      // where they started; the title is never carried - free text in a
      // query string would be an injection surface for the OG image.
      type: "comprehension";
      pct: number;
      from: number;
      kind: ComprehensionKind;
    };

export const COMPREHENSION_KINDS = ["video", "book", "manga", "reading", "text"] as const;
export type ComprehensionKind = (typeof COMPREHENSION_KINDS)[number];

/** The noun on the card - "this video", never a user-supplied title. */
export const COMPREHENSION_NOUN: Record<ComprehensionKind, string> = {
  video: "video",
  book: "book",
  manga: "manga volume",
  reading: "story",
  text: "text",
};

type RawParams = { [key: string]: string | string[] | undefined };

function num(
  params: RawParams,
  key: string,
  min: number,
  max: number
): number | null {
  const raw = params[key];
  const v = parseInt(typeof raw === "string" ? raw : "", 10);
  if (isNaN(v) || v < min || v > max) return null;
  return v;
}

/** Parse untrusted query params into a validated card, or null. */
export function parseShareCard(params: RawParams): ShareCard | null {
  switch (params.type) {
    case "streak": {
      const days = num(params, "days", 1, 99999);
      if (days === null) return null;
      const best = num(params, "best", days, 99999) ?? days;
      return { type: "streak", days, best };
    }
    case "quiz": {
      const total = num(params, "total", 1, 999);
      if (total === null) return null;
      const score = num(params, "score", 0, total);
      if (score === null) return null;
      return {
        type: "quiz",
        score,
        total,
        exam: params.exam === "1",
        best: params.best === "1",
      };
    }
    case "achievement": {
      const id = typeof params.id === "string" ? params.id : "";
      const entry = SHARE_ACHIEVEMENTS[id];
      if (!entry) return null;
      return { type: "achievement", id, ...entry };
    }
    case "progress": {
      const rank = num(params, "rank", 0, RANKS.length - 1);
      if (rank === null) return null;
      const reviews = num(params, "reviews", 0, 9999999) ?? 0;
      const streak = num(params, "streak", 0, 99999) ?? 0;
      const best = num(params, "best", 0, 99999) ?? 0;
      const jlptRaw = typeof params.jlpt === "string" ? params.jlpt : "";
      const jlpt = (JLPT_LEVELS as readonly string[]).includes(jlptRaw)
        ? (jlptRaw as JlptLevel)
        : undefined;
      const pct = jlpt ? num(params, "pct", 0, 100) ?? undefined : undefined;
      return {
        type: "progress",
        rank,
        reviews,
        streak,
        best,
        jlpt: pct !== undefined ? jlpt : undefined,
        pct,
      };
    }
    case "vocab_milestone": {
      const levelRaw = typeof params.level === "string" ? params.level : "";
      if (!(JLPT_LEVELS as readonly string[]).includes(levelRaw)) return null;
      const words = num(params, "words", 1, 99999);
      if (words === null) return null;
      return { type: "vocab_milestone", level: levelRaw as JlptLevel, words };
    }
    case "level_up": {
      const level = num(params, "level", 1, 60);
      const words = num(params, "words", 1, 999999);
      if (level === null || words === null) return null;
      return { type: "level_up", level, words };
    }
    case "stage_complete": {
      const lang = params.lang === "ja" ? "ja" : null;
      if (!lang) return null;
      const stage = num(params, "stage", 0, CURRICULUM[lang].length - 1);
      const units = num(params, "units", 1, 999);
      if (stage === null || units === null) return null;
      return { type: "stage_complete", lang, stage, units };
    }
    case "comprehension": {
      const pct = num(params, "pct", 1, 100);
      if (pct === null) return null;
      // `from` must be strictly below `pct` - a card that claims 90 -> 90 is
      // not a crossing, and a malformed link should fall back, not render.
      const from = num(params, "from", 0, pct - 1);
      if (from === null) return null;
      const rawKind = typeof params.kind === "string" ? params.kind : "";
      const kind = COMPREHENSION_KINDS.find((k) => k === rawKind);
      if (!kind) return null;
      return { type: "comprehension", pct, from, kind };
    }
    default:
      return null;
  }
}

/** Serialize a card back into its canonical query string. */
export function shareCardQuery(card: ShareCard): string {
  const q = new URLSearchParams({ type: card.type });
  switch (card.type) {
    case "streak":
      q.set("days", String(card.days));
      q.set("best", String(card.best));
      break;
    case "quiz":
      q.set("score", String(card.score));
      q.set("total", String(card.total));
      if (card.exam) q.set("exam", "1");
      if (card.best) q.set("best", "1");
      break;
    case "achievement":
      q.set("id", card.id);
      break;
    case "progress":
      q.set("rank", String(card.rank));
      q.set("reviews", String(card.reviews));
      q.set("streak", String(card.streak));
      q.set("best", String(card.best));
      if (card.jlpt && card.pct !== undefined) {
        q.set("jlpt", card.jlpt);
        q.set("pct", String(card.pct));
      }
      break;
    case "vocab_milestone":
      q.set("level", card.level);
      q.set("words", String(card.words));
      break;
    case "level_up":
      q.set("level", String(card.level));
      q.set("words", String(card.words));
      break;
    case "comprehension":
      q.set("pct", String(card.pct));
      q.set("from", String(card.from));
      q.set("kind", card.kind);
      break;
    case "stage_complete":
      q.set("lang", card.lang);
      q.set("stage", String(card.stage));
      q.set("units", String(card.units));
      break;
  }
  return q.toString();
}

/** Relative URL of the PNG image (also the OG image). */
export function shareCardImagePath(card: ShareCard | null): string {
  return card ? `/api/share-card?${shareCardQuery(card)}` : "/api/share-card";
}

/** Relative URL of the public landing page for this card. */
export function shareCardPagePath(card: ShareCard): string {
  return `/share?${shareCardQuery(card)}`;
}

export function quizPct(card: { score: number; total: number }): number {
  return Math.round((card.score / card.total) * 100);
}

/** Short headline - og:title and the landing-page H1. */
export function shareCardTitle(card: ShareCard): string {
  switch (card.type) {
    case "streak":
      return `${card.days}-day Japanese study streak`;
    case "quiz":
      return `${quizPct(card)}% on a Japanese vocabulary quiz`;
    case "achievement":
      return `Achievement unlocked: ${card.name}`;
    case "progress":
      return `${RANKS[card.rank].en} rank · Japanese learner profile`;
    case "vocab_milestone":
      return `${card.words.toLocaleString("en-US")} ${card.level.toUpperCase()} words known`;
    case "level_up":
      return `Level ${card.level} · ${bandFor(card.level).jp} ${bandFor(card.level).romaji}`;
    case "comprehension":
      return `Now understands ${card.pct}% of a Japanese ${COMPREHENSION_NOUN[card.kind]}`;
    case "stage_complete":
      return `${stageTitle(card)} · complete`;
  }
}

/** One-liner for og:description and the landing-page subline. */
export function shareCardDescription(card: ShareCard): string {
  switch (card.type) {
    case "streak":
      return `Studying Japanese ${card.days} days in a row on Hanabira (longest: ${card.best}).`;
    case "quiz":
      return `${card.score} / ${card.total} correct${
        card.exam && quizPct(card) >= 60 ? " - 合格 (passed)" : ""
      } on Hanabira's JLPT vocabulary quiz.`;
    case "achievement":
      return `${card.description} - earned on Hanabira.`;
    case "progress":
      return `${RANKS[card.rank].jp} (${
        RANKS[card.rank].en
      }) with ${card.reviews.toLocaleString(
        "en-US"
      )} flashcard reviews and a ${card.streak}-day streak on Hanabira.`;
    case "vocab_milestone":
      return `${card.words.toLocaleString("en-US")} JLPT ${card.level.toUpperCase()} vocabulary words mastered with Hanabira's Quick Vocab flip cards.`;
    case "level_up":
      return `${card.words.toLocaleString("en-US")} Japanese words proven on Hanabira. The level is the vocabulary - there is no XP.`;
    case "comprehension":
      return `From ${card.from}% to ${card.pct}% of one ${COMPREHENSION_NOUN[card.kind]}'s Japanese words - by learning exactly the words that stood in the way, on Hanabira.`;
    case "stage_complete":
      return `Every unit of "${stageTitle(card)}" finished on Hanabira's guided ${"Japanese"} path - ${card.units} units.`;
  }
}

/** Pre-filled text for share intents (X, Reddit title, native share). */
export function shareCardText(card: ShareCard): string {
  switch (card.type) {
    case "streak":
      return `🔥 ${card.days}-day Japanese study streak on hanabira.org (longest: ${card.best} days)`;
    case "quiz":
      return `📝 Scored ${card.score}/${card.total} (${quizPct(
        card
      )}%) on a Japanese vocabulary quiz${
        card.exam && quizPct(card) >= 60 ? " - 合格!" : ""
      } on hanabira.org`;
    case "achievement":
      return `🏆 Unlocked "${card.name}" on hanabira.org - ${card.description.toLowerCase()}`;
    case "progress":
      return `📚 Reached ${RANKS[card.rank].jp} (${
        RANKS[card.rank].en
      }) on hanabira.org - ${card.reviews.toLocaleString(
        "en-US"
      )} flashcard reviews, ${card.streak}-day streak`;
    case "vocab_milestone":
      return `🌸 ${card.words.toLocaleString("en-US")} ${card.level.toUpperCase()} Japanese words known - learned with flip cards on hanabira.org`;
    case "level_up":
      return `${bandFor(card.level).jp} Level ${card.level} on hanabira.org - ${card.words.toLocaleString("en-US")} Japanese words proven. No XP, just vocabulary`;
    case "comprehension":
      return `📈 Went from ${card.from}% to ${card.pct}% of a Japanese ${COMPREHENSION_NOUN[card.kind]} on hanabira.org - learned exactly the words in the way`;
    case "stage_complete":
      return `🎓 Finished "${stageTitle(card)}" on hanabira.org - ${card.units} units of the guided ${"Japanese"} path`;
  }
}

/** Stage title from the manifest - the only place the certificate's text comes from. */
export function stageTitle(card: { lang: PathLang; stage: number }): string {
  const s = CURRICULUM[card.lang][card.stage];
  return s ? s.title.replace(/^Stage \d+ · /, "") : `Stage ${card.stage}`;
}
