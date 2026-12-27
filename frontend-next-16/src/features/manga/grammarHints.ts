// Grammar in a bubble - the chips that sit beside the word chips.
//
// Word chips alone mislead on exactly the lines manga is full of: 守らなあかん
// segments into 守ら + な + あかん, and あかん's dictionary gloss is "useless",
// when the line means "I have to protect it". Two sources fix that:
//
// 1. The site's own grammar database (POST /e-api/v1/grammar-patterns, free, the
//    same one the text parser uses), linked to its lesson pages. The detector is
//    a regex matcher and over-matches (it offered 「必ずしも～とは限らない」 for
//    a sentence ending in ならない), so a pattern is only shown when every
//    Japanese part of its title literally appears in the bubble.
// 2. A small hand-checked table of Kansai and Kyoto speech, which the grammar
//    database does not cover and manga uses constantly. Each entry also names
//    the word-chip surfaces it explains, so the chip shows the dialect meaning
//    instead of a misleading dictionary gloss.

export interface GrammarHint {
  kind: "grammar" | "dialect";
  key: string;
  /** What the chip shows. */
  label: string;
  /** One line of English. */
  gloss: string;
  /** Longer note: formation, or the standard-Japanese equivalent. */
  detail?: string;
  /** "JLPT_N4" for grammar points. */
  level?: string;
  /** Lesson page, for grammar points in the database. */
  href?: string;
  /** "Kansai" / "Kyoto" for dialect. */
  region?: string;
  /** Word-chip surfaces this hint explains (あかん, へん, や …). */
  covers?: string[];
}

// ── Dialect ─────────────────────────────────────────────────────────────────

interface DialectPattern {
  key: string;
  re: RegExp;
  label: string;
  gloss: string;
  detail: string;
  region: "Kansai" | "Kyoto";
  covers: string[];
  /** Skip when one of these already matched (あかん inside なあかん). */
  unless?: string[];
  /** Reject a match by what precedes it (いいえ is not Kyoto え). */
  rejectBefore?: RegExp;
}

const END = "(?=[。、！？!?…〜～」』）)\\s]|$)";

export const DIALECT_PATTERNS: DialectPattern[] = [
  {
    key: "nakan",
    // 守らなあかん, 行かんとあかん - not そんなんあかん, which is plain あかん.
    re: /(?:な|んと)あかん/,
    label: "〜なあかん",
    gloss: "must, have to",
    detail: "Kansai for 〜なければならない: 守らなあかん = I have to protect it.",
    region: "Kansai",
    covers: ["あかん", "なあかん"],
  },
  {
    key: "akan",
    re: /あかん/,
    label: "あかん",
    gloss: "no good, not allowed",
    detail: "Kansai for だめ: あかん！ = No! / That won't do.",
    region: "Kansai",
    covers: ["あかん"],
    unless: ["nakan"],
  },
  {
    key: "dosu",
    re: /(?<!ど)どす(?![んどっ])/,
    label: "どす",
    gloss: "is, am, are (polite)",
    detail: "Kyoto for です; どすえ is です + よ: くたくたどす = I'm worn out.",
    region: "Kyoto",
    covers: ["どす", "どすえ"],
  },
  {
    key: "okini",
    re: /おおきに|オオキニ/,
    label: "おおきに",
    gloss: "thank you",
    detail: "Kansai for ありがとう - in Kyoto's shops and teahouses, the everyday thank you.",
    region: "Kansai",
    covers: ["おおきに", "オオキニ"],
  },
  {
    key: "yan",
    re: new RegExp(`やん${END}`),
    label: "〜やん",
    gloss: "isn't it?, you know",
    detail: "Kansai for じゃない(か) / じゃん: ええやん = that's nice, isn't it.",
    region: "Kansai",
    covers: ["やん"],
  },
  {
    key: "ya",
    re: new RegExp(`(?<=[ぁ-ゖァ-ヺー々一-鿿㐀-䶿])や(?=なぁ|なあ|な${END}|ねん|で${END}|ろ|${END.slice(3, -1)})`),
    label: "や",
    gloss: "is, am, are (plain)",
    detail: "Kansai for the copula だ: みたいやなぁ = looks like it (みたいだなぁ), そうや = that's it.",
    region: "Kansai",
    covers: ["や"],
    unless: ["yan"],
  },
  {
    key: "nen",
    re: new RegExp(`(?<=[ぁ-ゖ一-鿿㐀-䶿ー])ねん(?=で|な|けど|か|${END.slice(3, -1)})`),
    label: "〜ねん",
    gloss: "explaining (のだ / んだ)",
    detail: "Kansai for のだ / んだ: 好きやねん = I really do like it.",
    region: "Kansai",
    covers: ["ねん"],
  },
  {
    key: "ee",
    re: /ええ(?=[やなねよわでんじ])/,
    label: "ええ",
    gloss: "good, fine",
    detail: "Kansai for いい: ええなぁ = lucky you, 教えたらええんや = I should teach it!",
    region: "Kansai",
    covers: ["ええ"],
  },
  {
    key: "hen",
    re: new RegExp(`(?:[かさたなまらわがばえけせてねべめれげい]へん|[いきしちにひみり]ひん)(?=[やでねのかけ]|${END.slice(3, -1)})`),
    label: "〜へん",
    gloss: "not (negative)",
    detail: "Kansai negative, like 〜ない: あきらめへん = I won't give up (あきらめない), 知らへん = I don't know.",
    region: "Kansai",
    covers: ["へん", "ひん"],
    rejectBefore: /(?:た|だ|大)$/,
  },
  {
    key: "haru",
    re: new RegExp(`(?<=[ぁ-ゖ一-鿿])(?:はっ(?:た|て)|はる(?=[よでねなのか]|${END.slice(3, -1)}))`),
    label: "〜はる",
    gloss: "does (respectful)",
    detail: "Kyoto and Kansai light honorific: 登録してくれはった = they kindly signed up (してくれた / してくださった).",
    region: "Kyoto",
    covers: ["はる", "はっ", "はった"],
  },
  {
    key: "kyoto-e",
    re: new RegExp(`(?<=[うくぐすつぬぶむるい])え(?=[！!。…〜～、]|$)`),
    label: "〜え",
    gloss: "sentence ending, gentle emphasis",
    detail: "Kyoto sentence-final particle, much like よ: 稼ぐえ！ = I'll earn it, you'll see.",
    region: "Kyoto",
    covers: ["え"],
    rejectBefore: /(?:いい|どす|うう)$/,
  },
  {
    key: "uchi",
    // \u2014 is the dash Japanese prose doubles before a new thought (おばあちゃん, dash dash, うち).
    re: /(?:^|[、。！？!?」』…\s\u2014])うち(?=[、がはものや,])/,
    label: "うち",
    gloss: "I, me",
    detail: "First-person pronoun of women in western Japan (and of girls in anime everywhere): うちが = I, うちの = my. Standard 私.",
    region: "Kansai",
    covers: ["うち"],
  },
  {
    key: "honma",
    re: /ほんま/,
    label: "ほんま",
    gloss: "really, truly",
    detail: "Kansai for ほんとう: ほんまに？ = Really?",
    region: "Kansai",
    covers: ["ほんま"],
  },
  {
    key: "seya",
    re: /(?:せや|そや)(?=[なねでろけ]|$|[。、！？!?…」』])/,
    label: "せや / そや",
    gloss: "that's right",
    detail: "Kansai for そうだ: せやな = yeah, right.",
    region: "Kansai",
    covers: ["せや", "そや"],
  },
  {
    key: "nanbo",
    re: /なんぼ/,
    label: "なんぼ",
    gloss: "how much, how many",
    detail: "Kansai for いくら: これなんぼ？ = How much is this?",
    region: "Kansai",
    covers: ["なんぼ"],
  },
  {
    key: "oideyasu",
    re: /おいでやす/,
    label: "おいでやす",
    gloss: "welcome",
    detail: "Kyoto for いらっしゃいませ.",
    region: "Kyoto",
    covers: ["おいでやす"],
  },
  {
    key: "akimahen",
    re: /あきまへん/,
    label: "あきまへん",
    gloss: "no good (polite)",
    detail: "Polite Kansai あかん, heard in older and merchant speech.",
    region: "Kansai",
    covers: ["あきまへん"],
  },
];

/** Dialect hints for one line of text, in the order they appear. */
export function detectDialect(text: string): GrammarHint[] {
  const found: { at: number; hint: GrammarHint }[] = [];
  const matched = new Set<string>();
  for (const p of DIALECT_PATTERNS) {
    if (p.unless?.some((k) => matched.has(k))) continue;
    const global = new RegExp(p.re.source, p.re.flags.includes("g") ? p.re.flags : `${p.re.flags}g`);
    let m: RegExpExecArray | null;
    let hitAt = -1;
    while ((m = global.exec(text))) {
      if (!p.rejectBefore || !p.rejectBefore.test(text.slice(0, m.index))) {
        hitAt = m.index;
        break;
      }
      if (m[0].length === 0) global.lastIndex++;
    }
    if (hitAt < 0) continue;
    matched.add(p.key);
    found.push({
      at: hitAt,
      hint: {
        kind: "dialect",
        key: `dialect:${p.key}`,
        label: p.label,
        gloss: p.gloss,
        detail: p.detail,
        region: p.region,
        covers: p.covers,
      },
    });
  }
  return found.sort((a, b) => a.at - b.at).map((f) => f.hint);
}

// ── The grammar database ────────────────────────────────────────────────────

const JA_RUN = /[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]+/g;
const KANJI = /[々〆㐀-䶿一-鿿]/;

/**
 * The literal parts of a grammar title that must appear in the text, one list
 * per alternative. "～なければ ならない (〜nakereba naranai)" → [["なければ", "ならない"]];
 * "Noun ごとき / Noun ごとく (…)" → [["ごとき"], ["ごとく"]]; optional parts in
 * brackets ("Noun(である) + 限り(は)") are dropped. An alternative whose parts
 * are too short to mean anything ("～が") yields nothing.
 */
export function titleAnchors(title: string): string[][] {
  const core = title.split(/\s[（(]/)[0].replace(/[（(][^）)]*[）)]/g, "");
  return core
    .split(/[\/／]/)
    .map((alt) =>
      (alt.match(JA_RUN) ?? ([] as string[])).filter((run) => run.length >= 2 || KANJI.test(run))
    )
    .filter((parts) => parts.join("").length >= 2);
}

/** Every literal part of at least one alternative appears in the text. */
export function grammarTitleMatches(title: string, text: string): boolean {
  return titleAnchors(title).some((parts) => parts.every((p) => text.includes(p)));
}

/** The Japanese part of a title, for the chip: "～なければ ならない". */
function chipLabel(title: string): string {
  return title.split(/\s[（(]/)[0].replace(/^(?:Verb|Noun|Adjective|い-Adjective|な-Adjective)\s*/i, "").trim() || title;
}

/** Lesson page for a grammar title (the grammar pages route by full title). */
export function grammarHref(title: string): string | undefined {
  return title.includes("/") ? undefined : `/japanese/grammarpoint/${encodeURIComponent(title)}`;
}

export interface GrammarPattern {
  title: string;
  short_explanation?: string;
  formation?: string;
  jlpt_level?: string;
}

const LEVEL_ORDER: Record<string, number> = { JLPT_N1: 5, JLPT_N2: 4, JLPT_N3: 3, JLPT_N4: 2, JLPT_N5: 1 };
/** Chips per bubble: the card is a reading aid, not a grammar index. */
export const MAX_GRAMMAR_CHIPS = 3;

/** The detector's patterns that genuinely occur in `text`, most specific first. */
export function selectGrammarHints(patterns: GrammarPattern[], text: string): GrammarHint[] {
  return patterns
    .filter((p) => p?.title && grammarTitleMatches(p.title, text))
    .map((p) => ({
      p,
      weight: Math.max(...titleAnchors(p.title).map((parts) => parts.join("").length)),
    }))
    .sort((a, b) => b.weight - a.weight || (LEVEL_ORDER[b.p.jlpt_level ?? ""] ?? 0) - (LEVEL_ORDER[a.p.jlpt_level ?? ""] ?? 0))
    .slice(0, MAX_GRAMMAR_CHIPS)
    .map(({ p }) => ({
      kind: "grammar" as const,
      key: `grammar:${p.title}`,
      label: chipLabel(p.title),
      gloss: p.short_explanation ?? "",
      detail: p.formation,
      level: p.jlpt_level,
      href: grammarHref(p.title),
    }));
}

const grammarCache = new Map<string, Promise<GrammarHint[]>>();

/** Grammar-database hints for one bubble (cached per text; empty on any failure). */
export function fetchGrammarHints(text: string): Promise<GrammarHint[]> {
  const key = text.trim();
  if (!key) return Promise.resolve([]);
  const cached = grammarCache.get(key);
  if (cached) return cached;
  const request = fetch("/e-api/v1/grammar-patterns", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ text: key, maxResults: 30 }),
  })
    .then((res) => (res.ok ? res.json() : null))
    .then((data) => selectGrammarHints(Array.isArray(data?.patterns) ? data.patterns : [], key))
    .catch(() => {
      grammarCache.delete(key);
      return [];
    });
  grammarCache.set(key, request);
  if (grammarCache.size > 300) grammarCache.delete(grammarCache.keys().next().value as string);
  return request;
}
