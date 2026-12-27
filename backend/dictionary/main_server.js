// JS server backend logic for text parser - manages:

// mecab tokenization
// jitendex dictionary translation (JMdict)
// jmdict
// kanjidic kanji lookups
// kanjivg kanji lookups





// --- imports: --- //

const express = require("express");
const fs = require("fs");
const bodyParser = require("body-parser");
const path = require("path");


const mongoose = require("mongoose");

const MeCab = require("mecab-async");
const mecab = new MeCab();

//these versions are a MutationObserver, otherwise kuroshiro will break
//"kuroshiro": "^1.1.2",
//"kuroshiro-analyzer-kuromoji": "^1.1.0",
const Kuroshiro = require("kuroshiro");
const KuromojiAnalyzer = require("kuroshiro-analyzer-kuromoji");
const kuroshiro = new Kuroshiro();

const pitch = require("./server_modules/pitch");
console.log(`[PITCH] Kanjium accents loaded: ${pitch.load()} expressions`);






const app = express();


app.use(express.json()); // for parsing application/json
app.use(bodyParser.json()); // not sure if this will create conflict w express.json

// Health check - used by Docker healthcheck. Reports DB connection state.
// curl -X GET http://localhost:5200/health
app.get("/health", (req, res) => {
  const dbReady = mongoose.connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ status: dbReady ? "ok" : "db_not_ready" });
});

// Set the port and start the server
const PORT = process.env.PORT || 5200;

// --- prep steps --- //



// ---

// Initialize Kuroshiro with Kuromoji Analyzer. The reading fix stops katakana
// names with a middle dot (レ・ミゼ) from crashing furigana conversion.
const { withKanaReadingFix } = require("./server_modules/kanaReadingFix");
(async () => {
  await kuroshiro.init(withKanaReadingFix(new KuromojiAnalyzer()));
})();

// Express 4 does not catch errors thrown in async handlers, and Node exits on an
// unhandled rejection: one bad conversion used to restart the whole service.
// Log instead, so a route without its own try/catch cannot take it down.
process.on("unhandledRejection", (reason) => {
  console.error("[unhandledRejection]", reason instanceof Error ? reason.stack : reason);
});

// --- //

// Load the kanji data, json has around 50 MB
let kanjiData = [];
fs.readFile("kanjidic/kanjidic2.json", "utf8", (err, data) => {
  if (err) {
    console.error("Failed to read kanji data file:", err);
    return;
  }
  kanjiData = JSON.parse(data).kanjidic2.character;
});

// --- //



// Connect to MongoDB
// MONGO_URL lets the service be pointed at a test database; the default is
// the original local mongod. serverSelectionTimeoutMS bounds the "database is
// not there" case, which previously left queries buffered with no operator
// signal, and the catch turns a failed connect into a log line instead of an
// unhandled rejection.
const MONGO_URL =
  process.env.MONGO_URL || "mongodb://localhost:27017/jmdictDatabase";
mongoose
  .connect(MONGO_URL, {
    serverSelectionTimeoutMS: 5000,
    // Reap a connection the server has stopped talking on, instead of holding
    // it (and the HTTP request behind it) open indefinitely.
    socketTimeoutMS: 20000,
  })
  .catch((err) => console.error("[MONGO] initial connection failed:", err.message));

// Upper bound for a single JMDICT lookup. Without it a slow query has no
// timeout anywhere in the stack - not in mongo, not in mongoose, not in
// express - so the HTTP request stays open forever and the caller hangs.
const QUERY_TIMEOUT_MS = Number(process.env.JMDICT_QUERY_TIMEOUT_MS || 3000);

// maxTimeMS alone is not enough: it bounds how long mongod spends EXECUTING an
// operation, so it does nothing when the database accepts the command and then
// stops responding (overloaded server, stalled connection). This race is the
// backstop that guarantees the HTTP caller always gets an answer.
function withLookupTimeout(promise, label) {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      const err = new Error(`${label} exceeded ${QUERY_TIMEOUT_MS}ms`);
      err.code = "LOOKUP_TIMEOUT";
      reject(err);
    }, QUERY_TIMEOUT_MS);
  });
  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
}

// Define the schema and model
const entrySchema = new mongoose.Schema(
  {
    expression: String,
    reading: String,
    type: String,
    score: Number,
    meanings: [String],
  },
  { collection: "entries" }
);

// Add indexes for faster searching (expression and reading fields)
entrySchema.index({ expression: 1 });
entrySchema.index({ reading: 1 });
entrySchema.index({ expression: 1, reading: 1 });

const Entry = mongoose.model("Entry", entrySchema);

// ------------------------------------------------------------------------------------- //
// ------------------------------------ MECAB logic ------------------------------------ //
// ------------------------------------------------------------------------------------- //

// -----------------------   Functions   ------------------------- //

// Function to parse text into sentences and parse each sentence individually
// returns data like
//     [
//         [
//             {"original":"彼女","dictionary":"彼女","furigana":"かのじょ"},
//             {"original":"は","dictionary":"は","furigana":""},
//             {"original":"まったく","dictionary":"まったく","furigana":""},
//             {"original":"遅れて","dictionary":"遅れる","furigana":"おくれて"},
//             {"original":"い","dictionary":"いる","furigana":""},
//             {"original":"ない","dictionary":"ない","furigana":""},
//             {"original":"。","dictionary":"。","furigana":""}
//         ],
//         [
//             {"original":"今日","dictionary":"今日","furigana":"きょう"},
//             {"original":"は","dictionary":"は","furigana":""},
//             {"original":"学校","dictionary":"学校","furigana":"がっこう"},
//             {"original":"に","dictionary":"に","furigana":""},
//             {"original":"行き","dictionary":"行く","furigana":"いき"},
//             {"original":"ます","dictionary":"ます","furigana":""},
//             {"original":"。","dictionary":"。","furigana":""}
//         ]
//     ]
// EOS explanation https://taku910.github.io/mecab/format.html
//{
//    "original": "EOS"
//  },
// we simply remove end of sentences from resulting mecab payload

// LYRICS MODE - line by line as in input
const parseTextLyrics = (text, mode) => {
  const MAX_LENGTH = 35000;

  if (text.length > MAX_LENGTH) {
    throw new Error("Input text exceeds maximum length");
  }

  // Split text into lines and trim trailing spaces from each line
  const trimmedText = text
    .split("\n")
    .map((line) => line.trim())
    .join("\n");

  const sentences = trimmedText.split(/([。．！？\n])/).filter(Boolean); // Split by periods, exclamation marks, and question marks
  const results = [];
  for (let i = 0; i < sentences.length; i += 2) {
    const sentence = sentences[i] + (sentences[i + 1] || ""); // Combine the sentence with its punctuation
    const parsedSentence = mecab.parseSync(sentence);
    const parsedResult = parsedSentence
      .map((entry) => ({
        original: entry[0],
        dictionary: entry[5],
        furigana: entry[0] === entry[6] ? "" : entry[6], // If furigana is the same as original, set it to an empty string
      }))
      .filter((entry) => entry.original !== "EOS"); // Filter out objects with "original" equal to "EOS", these are end of lines
    results.push(parsedResult);
  }

  return results;
};

// BOOK/PODCAST MODE - Long sentences on one line.
const parseTextBook = (text, mode) => {
  const MAX_LENGTH = 25000;

  if (text.length > MAX_LENGTH) {
    throw new Error("Input text exceeds maximum length");
  }

  // Step 1: Remove trailing spaces from each line
  const trimmedLines = text.split("\n").map((line) => line.trim());

  // Step 2: Combine lines back into a single string
  const combinedText = trimmedLines.join(" ");

  // Step 3: Split the combined string into sentences
  const sentences = combinedText.split(/([。．！？])/).filter(Boolean);

  const results = [];
  for (let i = 0; i < sentences.length; i += 2) {
    const sentence = sentences[i] + (sentences[i + 1] || ""); // Combine the sentence with its punctuation
    const parsedSentence = mecab.parseSync(sentence);
    const parsedResult = parsedSentence
      .map((entry) => ({
        original: entry[0],
        dictionary: entry[5],
        furigana: entry[0] === entry[6] ? "" : entry[6], // If furigana is the same as original, set it to an empty string
      }))
      .filter((entry) => entry.original !== "EOS"); // Filter out objects with "original" equal to "EOS", these are end of lines
    results.push(parsedResult);
  }

  return results;
};

// ----------------------- API Endpoints ------------------------- //

// curl -X POST http://localhost:5300/d-api/v1/parse -H "Content-Type: application/json" -d '{"text": "今日は学校に行きます"}'
// Base form lives in a different feature slot per dictionary layout:
// ipadic-style entries have >= 9 fields (surface + 9 features, base at [7]);
// JUMAN-style entries have 8 (surface + 7 features, base at [5]). Detect per
// entry so this endpoint returns dictionary forms under either install.
const mecabBaseForm = (entry) => {
  const f = entry.length >= 9 ? entry[7] : entry[5];
  return !f || f === "*" ? entry[0] : f;
};
app.post("/d-api/v1/parse", (req, res) => {
  const text = req.body.text;
  mecab.parse(text, (err, result) => {
    if (err) {
      console.error("MeCab Error:", err);
      res.status(500).send("Error parsing Japanese text: " + err.message);
      return;
    }
    const words = result.map(mecabBaseForm);
    res.json(words);
  });
});

// curl -X POST http://localhost:5300/d-api/v1/parse-json -H "Content-Type: application/json" -d '{"text": "今日は学校に行きます"}'
// Endpoint for asynchronous parse result as JSON payload
app.post("/d-api/v1/parse-json", (req, res) => {
  const text = req.body.text;
  mecab.parse(text, (err, result) => {
    if (err) {
      console.error("MeCab Error:", err);
      res.status(500).send("Error parsing Japanese text: " + err.message);
      return;
    }
    res.json(result);
  });
});

// Endpoint for simplified parse result (used by the Hanabira browser extension)
app.post("/d-api/v1/parse-simple", (req, res) => {
  const text = req.body.text;
  mecab.parse(text, (err, result) => {
    if (err) {
      console.error("MeCab Error:", err);
      res.status(500).send("Error parsing Japanese text: " + err.message);
      return;
    }
    const simplifiedResult = result.map((entry) => ({
      original: entry[0],
      dictionary: entry[5],
      furigana: entry[6],
    }));
    res.json(simplifiedResult);
  });
});

// Endpoint for simplified parse result with sentence separation
//  curl -X POST http://localhost:5300/d-api/v1/parse-split -H "Content-Type: application/json" -d '{"text": "彼女はまったく遅れていない。今日は学校に行きます。", "mode": "book"}'
//     [
//         [
//             {"original":"彼女","dictionary":"彼女","furigana":"かのじょ"},
//             {"original":"は","dictionary":"は","furigana":""},
//             {"original":"まったく","dictionary":"まったく","furigana":""},
//             {"original":"遅れて","dictionary":"遅れる","furigana":"おくれて"},
//             {"original":"い","dictionary":"いる","furigana":""},
//             {"original":"ない","dictionary":"ない","furigana":""},
//             {"original":"。","dictionary":"。","furigana":""}
//         ],
//         [
//             {"original":"今日","dictionary":"今日","furigana":"きょう"},
//             {"original":"は","dictionary":"は","furigana":""},
//             {"original":"学校","dictionary":"学校","furigana":"がっこう"},
//             {"original":"に","dictionary":"に","furigana":""},
//             {"original":"行き","dictionary":"行く","furigana":"いき"},
//             {"original":"ます","dictionary":"ます","furigana":""},
//             {"original":"。","dictionary":"。","furigana":""}
//         ]
//     ]
app.post("/d-api/v1/parse-split", (req, res) => {
  const text = req.body.text;
  const mode = req.body.mode;
  console.log(`Incoming text: ${text}`);
  console.log(`Incoming mode: ${mode}`);

  let results;
  if (mode === "lyrics") {
    results = parseTextLyrics(text);
  } else if (mode === "book") {
    results = parseTextBook(text);
  } else {
    return res
      .status(400)
      .json({ error: "Invalid mode. Choose either 'lyrics' or 'book'." });
  }

  res.json(results);
});



// ------------------------------------------------------------------------------------- //
// ---------------------------------- KUROSHIRO LOGIC ---------------------------------- //
// ------------------------------------------------------------------------------------- //

// ------------- API call examples ------------------- //
// 1. Convert to Hiragana:
// curl -X POST http://localhost:5500/d-api/v1/convert/hiragana -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！\"}"

// 2. Convert to Katakana:
// curl -X POST http://localhost:5500/d-api/v1/convert/katakana -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！\"}"

// 3. Convert to Romaji:
// curl -X POST http://localhost:5500/d-api/v1/convert/romaji -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！\"}"

// 4. Convert to Hiragana with Okurigana Mode:
// curl -X POST http://localhost:5500/d-api/v1/convert/okurigana -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！\"}"

// 5. Convert to Hiragana with Furigana Mode:
// curl -X POST http://localhost:5500/d-api/v1/convert/furigana -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！\"}"

// 6. Universal endpoint, returns all options in payload
// curl -X POST http://localhost:5500/d-api/v1/convert/all -H "Content-Type: application/json" -d "{\"text\":\"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア 最高！\"}"
// {
//     "original":"感じ取れたら手を繋ごう、重なるのは人生のライン and レミリア最高！",
//     "hiragana":"かんじとれたらてをつなごう、かさなるのはじんせいのライン and レミリアさいこう！",
//     "katakana":"カンジトレタラテヲツナゴウ、カサナルノハジンセイノライン and レミリアサイコウ！",
//    "romaji":"kanjitoretarateotsunagō,kasanarunowajinseinorain and remiriasaikō!",
//    "okurigana":"感(かん)じ取(と)れたら手(て)を繋(つな)ごう、重(かさ)なるのは人生(じんせい)のライン and レミリア最高(さいこう)！",
//    "furigana":"<ruby>感<rp>(</rp><rt>かん</rt><rp>)</rp></ruby>じ<ruby>取<rp>(</rp><rt>と</rt><rp>)</rp></ruby>れたら<ruby>手<rp>(</rp><rt>て</rt><rp>)</rp></ruby>を<ruby>繋<rp>(</rp><rt>つな</rt><rp>)</rp></ruby>ごう、<ruby>重<rp>(</rp><rt>かさ</rt><rp>)</rp></ruby>なるのは<ruby>人生<rp>(</rp><rt>じんせい</rt><rp>)</rp></ruby>のライン and レミリア<ruby>最高<rp>(</rp><rt>さいこう</rt><rp>)</rp></ruby>！"
// }

// ------------------------------- API Endpoints ---------------------------- //

// One conversion per request: answers 400 for a missing or non-string text and
// 500 if kuroshiro throws, instead of leaving the request hanging.
async function sendConversion(res, text, key, options) {
  if (typeof text !== "string") {
    return res.status(400).json({ error: "text must be a string" });
  }
  try {
    const result = await kuroshiro.convert(text, options);
    res.json({ original: text, [key]: result });
  } catch (error) {
    console.error(`[convert/${key}] failed: ${error.message}`);
    res.status(500).json({ error: "Conversion failed", original: text });
  }
}

// Endpoint for converting to Hiragana
app.post("/d-api/v1/convert/hiragana", async (req, res) => {
  const { text } = req.body;
  console.log(text);
  await sendConversion(res, text, "hiragana", { to: "hiragana" });
});

// Endpoint for converting to Katakana
app.post("/d-api/v1/convert/katakana", async (req, res) => {
  const { text } = req.body;
  console.log(text);
  await sendConversion(res, text, "katakana", { to: "katakana" });
});

// Endpoint for converting to Romaji
app.post("/d-api/v1/convert/romaji", async (req, res) => {
  const { text } = req.body;
  console.log(text);
  await sendConversion(res, text, "romaji", {
    to: "romaji",
    romajiSystem: "hepburn",
  });
});

// Endpoint for Okurigana mode
app.post("/d-api/v1/convert/okurigana", async (req, res) => {
  const { text } = req.body;
  console.log(text);
  await sendConversion(res, text, "okurigana", {
    to: "hiragana",
    mode: "okurigana",
  });
});

// Endpoint for Furigana mode
app.post("/d-api/v1/convert/furigana", async (req, res) => {
  const { text } = req.body;
  console.log(`furigana: ${text}`);
  await sendConversion(res, text, "furigana", {
    to: "hiragana",
    mode: "furigana",
  });
});

// All-in-one conversion endpoint
app.post("/d-api/v1/convert/all", async (req, res) => {
  const { text } = req.body;
  console.log("incoming payload: ", text);
  try {
    const hiragana = await kuroshiro.convert(text, { to: "hiragana" });
    const katakana = await kuroshiro.convert(text, { to: "katakana" });
    const romaji = await kuroshiro.convert(text, {
      to: "romaji",
      romajiSystem: "hepburn",
    });
    const okurigana = await kuroshiro.convert(text, {
      to: "hiragana",
      mode: "okurigana",
    });
    const furigana = await kuroshiro.convert(text, {
      to: "hiragana",
      mode: "furigana",
    });

    res.json({
      original: text,
      hiragana: hiragana,
      katakana: katakana,
      romaji: romaji,
      okurigana: okurigana,
      furigana: furigana,
    });
  } catch (error) {
    res
      .status(500)
      .json({ error: "Error processing your request", details: error.message });
  }
});

// ------------------------------------------------------------------------------------- //
// -------------------------------- PITCH ACCENT --------------------------------------- //
// ------------------------------------------------------------------------------------- //

// Every Kanjium entry for a word, narrowed by ?reading= when given.
// curl "http://localhost:5200/d-api/v1/pitch/$(node -e 'process.stdout.write(encodeURIComponent("橋"))')?reading=はし"
app.get("/d-api/v1/pitch/:word", (req, res) => {
  const word = String(req.params.word || "").slice(0, 64);
  const reading = req.query.reading ? String(req.query.reading).slice(0, 64) : undefined;
  res.json({ word, entries: pitch.lookupAll(word, reading) });
});

// Batch for pages that show many words (flashcards, word lists, readers).
// Body: { items: [{ word, reading? }] } -> { results: [pitch | null] } in the
// same order. Same rule as simple-vocabulary: one sure answer or null.
const PITCH_BATCH_MAX = 200;
app.post("/d-api/v1/pitch/batch", (req, res) => {
  const items = Array.isArray(req.body?.items) ? req.body.items.slice(0, PITCH_BATCH_MAX) : [];
  const results = items.map((it) => {
    const word = typeof it?.word === "string" ? it.word.slice(0, 64) : "";
    const reading = typeof it?.reading === "string" && it.reading ? it.reading.slice(0, 64) : undefined;
    return word ? pitch.lookup(word, reading) : null;
  });
  res.json({ results });
});

// ------------------------------------------------------------------------------------- //
// -------------------------------- KANJIDIC LOGIC ------------------------------------- //
// ------------------------------------------------------------------------------------- //

//curl http://localhost:5300/d-api/v1/kanji/$(echo -n '風' | nkf -WwMQ | tr = %)
//curl http://localhost:5300/d-api/v1/kanji/$(echo -n '亜' | nkf -WwMQ | tr = %)

// Endpoint to get kanji information
app.get("/d-api/v1/kanji/:character", (req, res) => {
  let { character } = req.params;
  let result = kanjiData.find((k) => k.literal === character);

  if (!result) {
    // Use Node's native decodeURIComponent
    try {
      character = decodeURIComponent(character);
      result = kanjiData.find((k) => k.literal === character);
    } catch (e) {
      console.error("Error decoding URI component:", e);
    }
  }

  if (result) {
    res.json(formatKanjiData(result));
  } else {
    res.status(404).send({ message: "Kanji not found" });
  }
});

// Function to format kanji data into a more usable format,
// focusing on Japanese readings, English meanings,
// radical information, and frequency
function formatKanjiData(kanji) {
  // example output from our api
  // {
  //     "literal": "亜",
  //     "readings": [
  //       { "type": "ja_on", "value": "ア" },
  //       { "type": "ja_kun", "value": "つ.ぐ" }
  //     ],
  //     "meanings": ["Asia", "rank next", "come after", "-ous"],
  //     "radicals": [
  //       { "type": "classical", "value": "7" },
  //       { "type": "nelson_c", "value": "1" }
  //     ],
  //     "stroke_count": "7",
  //     "grade": "8",
  //     "jlpt_level": "1",
  //     "frequency": "1509",
  //     "unicode": "4e9c"
  //   }

  // Ensuring radicals are processed correctly whether as an array
  const radicals = Array.isArray(kanji.radical?.rad_value)
    ? kanji.radical.rad_value.map((rad) => ({
        type: rad["@rad_type"],
        value: rad["#text"],
      }))
    : [kanji.radical?.rad_value].map((rad) => ({
        type: rad["@rad_type"],
        value: rad["#text"],
      }));

  return {
    literal: kanji.literal,
    readings: kanji.reading_meaning?.rmgroup?.reading
      .filter((r) => r["@r_type"] === "ja_on" || r["@r_type"] === "ja_kun")
      .map((r) => ({ type: r["@r_type"], value: r["#text"] })),
    meanings: kanji.reading_meaning?.rmgroup?.meaning
      .filter((m) => typeof m === "string") // Assuming all string entries are in English
      .map((m) => m),
    radicals: radicals,
    stroke_count: kanji.misc?.stroke_count,
    grade: kanji.misc?.grade,
    jlpt_level: kanji.misc?.jlpt,
    frequency: kanji.misc?.freq,
    unicode: kanji.codepoint?.cp_value.find((v) => v["@cp_type"] === "ucs")[
      "#text"
    ],
  };
}

// ---------------- kanji splitter --------------------- //

// curl "http://localhost:5300/d-api/v1/extract-kanji?word=$(echo -n '寿司屋' | nkf -WwMQ | tr = %)"
// {"kanji":["寿","司","屋"]}

// curl "http://localhost:5300/d-api/v1/extract-kanji?word=$(echo -n '新幹線' | nkf -WwMQ | tr = %)"
// {"kanji":["新","幹","線"]}

// curl "http://localhost:5300/d-api/v1/extract-kanji?word=$(echo -n '新幹線は速い' | nkf -WwMQ | tr = %)"
// {"kanji":["新","幹","線","速"]}

// curl "http://localhost:5300/d-api/v1/extract-kanji?word=$(echo -n '亜' | nkf -WwMQ | tr = %)"
// {"kanji":["亜"]}

app.get("/d-api/v1/extract-kanji", (req, res) => {
  const { word } = req.query;
  if (!word) {
    return res.status(400).json({ error: "No word provided" });
  }
  const kanjiList = extractKanji(word);
  res.json({ kanji: kanjiList });
});

function extractKanji(text) {
  // Regular expression to match kanji characters
  const kanjiRegex = /[\u4e00-\u9faf\u3400-\u4dbf]/g;
  return text.match(kanjiRegex) || [];
}

// ------------------------------------------------------------------------------------- //
// -------------------------------- JMDICT LOGIC --------------------------------------- //
// ------------------------------------------------------------------------------------- //

// curl http://localhost:5200/d-api/v1/simple-vocabulary/$(echo -n '寿司屋' | nkf -WwMQ | tr = %)
// {"original":"寿司屋","hiragana":"すしや","englishTranslations":["sushi shop","sushi restaurant","sushi bar"]}
// with corrective action when mecab parser gives too long lemma 同じだ -> trimmed to 同じ
// IMPROVED: Now handles both expression and reading fields for lookups (e.g., ございます)
// Optional ?reading=<kana> disambiguates homographs using the reading MeCab
// already produced for the token (兄 -> あに rather than けい).
const MAX_MEANINGS = 10;

app.get("/d-api/v1/simple-vocabulary/:expression", async (req, res) => {
  const originalExpression = decodeURIComponent(req.params.expression);
  const requestedReading = req.query.reading ? String(req.query.reading) : null;
  let expression = originalExpression;

  console.log(`[JMDICT] Searching for: "${originalExpression}"`);

  try {
    // 1. Try exact expression match first (handles both kanji and hiragana expressions)
    let rows = await withLookupTimeout(
      Entry.find({ expression: expression }).maxTimeMS(QUERY_TIMEOUT_MS).lean(),
      "expression lookup"
    );
    let searchMethod = "expression_exact";

    // 2. If not found, try reading field (handles hiragana input like "ございます" matching "御座います")
    if (rows.length === 0) {
      console.log(`[JMDICT] Not found as expression, trying reading field...`);
      rows = await withLookupTimeout(
        Entry.find({ reading: expression }).maxTimeMS(QUERY_TIMEOUT_MS).lean(),
        "reading lookup"
      );
      if (rows.length > 0) {
        searchMethod = "reading_exact";
        console.log(`[JMDICT] Found via reading field: "${rows[0].expression}"`);
      }
    }

    // 3. Character-by-character trimming fallback (with both expression and reading)
    let attempts = 0;
    const maxAttempts = 3;
    while (rows.length === 0 && expression.length > 1 && attempts < maxAttempts) {
      expression = expression.slice(0, -1);

      rows = await withLookupTimeout(
        Entry.find({ expression: expression }).maxTimeMS(QUERY_TIMEOUT_MS).lean(),
        "expression lookup"
      );
      if (rows.length > 0) {
        searchMethod = `expression_trimmed_${attempts + 1}`;
        console.log(`[JMDICT] Found via expression trimming: "${rows[0].expression}"`);
        break;
      }

      rows = await withLookupTimeout(
        Entry.find({ reading: expression }).maxTimeMS(QUERY_TIMEOUT_MS).lean(),
        "reading lookup"
      );
      if (rows.length > 0) {
        searchMethod = `reading_trimmed_${attempts + 1}`;
        console.log(`[JMDICT] Found via reading trimming: "${rows[0].expression}"`);
        break;
      }

      attempts++;
    }

    if (rows.length === 0) {
      console.log(`[JMDICT] Word not found after all attempts: "${originalExpression}"`);
      return res.status(404).json({
        message: "Word not found in JMDICT",
        searchedFor: originalExpression,
        type: "not_found",
        suggestion: "Word may be an auxiliary verb, particle, or conjugated form. Check MeCab analysis."
      });
    }

    // One JMDICT headword is stored as one document per sense, and a headword can
    // carry several unrelated readings (兄 = あに / けい, お店 = おみせ / おたな).
    // Group by reading, then pick the group the caller asked for - or, with no
    // reading hint, the most common one (JMDICT score, highest first).
    const byReading = new Map();
    for (const row of rows) {
      const key = `${row.expression}\u0000${row.reading}`;
      if (!byReading.has(key)) byReading.set(key, []);
      byReading.get(key).push(row);
    }

    const groupScore = (group) => Math.max(...group.map((r) => r.score ?? 0));
    const groups = [...byReading.values()].sort((a, b) => groupScore(b) - groupScore(a));
    const requested = requestedReading
      ? groups.find((g) => g[0].reading === requestedReading)
      : null;
    const chosen = requested || groups[0];

    // Senses in reading order (score descends sense by sense), meanings deduped.
    const senses = [...chosen].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const englishTranslations = [];
    for (const sense of senses) {
      for (const meaning of sense.meanings || []) {
        if (!englishTranslations.includes(meaning)) englishTranslations.push(meaning);
      }
    }

    const primary = senses[0];

    // Structure the output to match expected format
    const response = {
      original: primary.expression,  // May be kanji form (e.g., 御座います)
      hiragana: primary.reading,      // Always hiragana reading
      englishTranslations: englishTranslations.slice(0, MAX_MEANINGS),
      matchedExpression: primary.expression,
      requestedExpression: originalExpression,
      exactMatch: primary.expression === originalExpression,
      searchMethod: searchMethod,
      readingMatch: requested ? true : requestedReading ? false : null,
      type: primary.type || null,
      // JMDICT priority score: ~2,000,000 for everyday words, -200 for words
      // carrying no priority tag. Consumers use it as a frequency signal.
      score: typeof primary.score === "number" ? primary.score : null,
      // Pitch accent of the dictionary form (Kanjium, CC BY-SA 4.0); null
      // when unknown or ambiguous - never a guess.
      pitch: pitch.lookup(primary.expression, primary.reading),
    };

    res.json(response);
  } catch (error) {
    if (error && error.code === "LOOKUP_TIMEOUT") {
      console.error(`[JMDICT] Lookup timed out for "${originalExpression}":`, error.message);
      return res.status(503).json({
        message: "Dictionary lookup timed out",
        type: "lookup_timeout",
      });
    }
    console.error("[JMDICT] Database query failed:", error);
    res.status(500).json({ 
      message: "Internal Server Error",
      type: "database_error"
    });
  }
});

// ------------------------------------------------------------------------------------- //
// --------- Batch shared-reading lookup (for Knowledge Map edges) --------------------- //
// ------------------------------------------------------------------------------------- //

/**
 * POST /d-api/v1/batch-shared-readings
 * Body: { readings: ["reading1", "reading2", ...] }
 *
 * For each reading, finds all JMDict entries with that reading.
 * Returns groups where multiple expressions share the same reading.
 * Used by the Knowledge Map to create "shared_reading" edges.
 *
 * Example:
 *   { readings: ["かんじ"] }
 *   → { "かんじ": [{ expression: "感じ", reading: "かんじ", type: "...", meanings: [...] },
 *                   { expression: "漢字", reading: "かんじ", type: "...", meanings: [...] }] }
 */
app.post("/d-api/v1/batch-shared-readings", async (req, res) => {
  try {
    const { readings } = req.body;
    if (!readings || !Array.isArray(readings) || readings.length === 0) {
      return res.status(400).json({ error: "readings array is required" });
    }

    // Limit to prevent abuse
    const limitedReadings = readings.slice(0, 500);

    // Find all entries matching any of the provided readings
    const entries = await withLookupTimeout(
      Entry.find({ reading: { $in: limitedReadings } })
        .maxTimeMS(QUERY_TIMEOUT_MS)
        .lean(),
      "batch reading lookup"
    );

    // Group by reading - only include groups with 2+ distinct expressions
    const grouped = {};
    for (const entry of entries) {
      const r = entry.reading;
      if (!grouped[r]) grouped[r] = [];
      // Avoid duplicates by expression
      if (!grouped[r].some((e) => e.expression === entry.expression)) {
        grouped[r].push({
          expression: entry.expression,
          reading: entry.reading,
          type: entry.type || null,
          meanings: (entry.meanings || []).slice(0, 3), // Limit meanings for payload size
        });
      }
    }

    // Filter out groups with only 1 expression (no shared reading)
    const result = {};
    for (const [reading, exprs] of Object.entries(grouped)) {
      if (exprs.length >= 2) {
        result[reading] = exprs;
      }
    }

    res.json(result);
  } catch (error) {
    console.error("[JMDICT] Batch shared readings query failed:", error);
    res.status(500).json({ error: "Internal Server Error" });
  }
});

// ------------------------------------------------------------------------------------- //
// ------------------------- Kanji Radicals (KRADFILE) --------------------------------- //
// ------------------------------------------------------------------------------------- //


// Function to check if a character is a kanji
function isKanji(char) {
  return (
    (char >= "\u4e00" && char <= "\u9faf") ||
    (char >= "\u3400" && char <= "\u4dbf")
  );
}

//const port = 5000;

// Load JSON files into memory
const kradfile = JSON.parse(
  fs.readFileSync("radicals/kradfile_decoded_euc_jp.json", "utf8")
);
const radicalsDescriptions = JSON.parse(
  fs.readFileSync("radicals/radicals_wikipedia.json", "utf8")
);

// Middleware to parse JSON bodies
//app.use(bodyParser.json());
//app.use(cors()); // Use cors middleware

// we can send string/list of strings
// $ backend$ curl -X POST http://localhost:5000/d-api/v1/radical-info -H "Content-Type: application/json" -d '{"kanjiList": ["亜", "唖", "娃", "a", "あ"]}'
// [{"kanji":"亜","radicals":[{"radical":"｜","meaning":"line, stick (ぼう, bō, 棒)"},{"radical":"一","meaning":"one (いち, ichi, 一)"},{"radical":"口","meaning":"mouth, opening (くち, kuchi)"}]},{"kanji":"唖","radicals":[{"radical":"｜","meaning":"line, stick (ぼう, bō, 棒)"},{"radical":"一","meaning":"one (いち, ichi, 一)"},{"radical":"口","meaning":"mouth, opening (くち, kuchi)"}]},{"kanji":"娃","radicals":[{"radical":"女","meaning":"woman, female (おんな, onna)"},{"radical":"土","meaning":"earth (つち, tsuchi)"}]},{"kanji":"a","error":"Invalid kanji character"},{"kanji":"あ","error":"Invalid kanji character"}]
// $ backend$ curl -X POST http://localhost:5000/d-api/v1/radical-info -H "Content-Type: application/json" -d '{"kanjiList": "亜唖娃aあ"}'
// [{"kanji":"亜","radicals":[{"radical":"｜","meaning":"line, stick (ぼう, bō, 棒)"},{"radical":"一","meaning":"one (いち, ichi, 一)"},{"radical":"口","meaning":"mouth, opening (くち, kuchi)"}]},{"kanji":"唖","radicals":[{"radical":"｜","meaning":"line, stick (ぼう, bō, 棒)"},{"radical":"一","meaning":"one (いち, ichi, 一)"},{"radical":"口","meaning":"mouth, opening (くち, kuchi)"}]},{"kanji":"娃","radicals":[{"radical":"女","meaning":"woman, female (おんな, onna)"},{"radical":"土","meaning":"earth (つち, tsuchi)"}]},{"kanji":"a","error":"Invalid kanji character"},{"kanji":"あ","error":"Invalid kanji character"}]
app.post("/d-api/v1/radical-info", (req, res) => {
  let kanjiList = req.body.kanjiList;

  if (typeof kanjiList === "string") {
    kanjiList = kanjiList.split("");
  }

  if (!Array.isArray(kanjiList) || kanjiList.length === 0) {
    return res.status(400).json({
      error: "A non-empty array or string of kanji characters is required",
    });
  }

  const response = kanjiList.map((kanji) => {
    if (!isKanji(kanji)) {
      return { kanji, error: "Invalid kanji character" };
    }

    const radicals = kradfile[kanji];

    if (!radicals) {
      return { kanji, error: "Kanji not found" };
    }

    const radicalDetails = radicals.map((radical) => ({
      radical,
      meaning: radicalsDescriptions[radical] || "Meaning not found",
    }));

    return {
      kanji,
      radicals: radicalDetails,
    };
  });

  res.json(response);
});




// ---------------------------------------------------------------------------------------- //
// ----------------- Word audio ------------------------------------------- //
// ---------------------------------------------------------------------------------------- //

// The image holds all clips in one SQLite file (made by audio-tools/shrink_audio.py).
// Without it - running outside Docker - they are read from the jitendex_audio folder.
const AUDIO_DB = path.join(__dirname, "jitendex_audio.db");
let findClip = null;
if (fs.existsSync(AUDIO_DB)) {
  const { DatabaseSync } = require("node:sqlite");
  findClip = new DatabaseSync(AUDIO_DB, { readOnly: true }).prepare(
    "SELECT clip.mp3 FROM name JOIN clip ON clip.id = name.clip WHERE name.name = ?"
  );
}

app.get("/d-api/v1/audio/:filename", (req, res) => {
  const filename = path.basename(req.params.filename);
  if (findClip) {
    const clip = findClip.get(filename);
    if (clip) return res.type("audio/mpeg").send(Buffer.from(clip.mp3));
  } else {
    const filePath = path.join(__dirname, "jitendex_audio", filename);
    if (fs.existsSync(filePath)) {
      res.setHeader("Content-Type", "audio/mpeg");
      return fs.createReadStream(filePath).pipe(res);
    }
  }
  res.status(404).json({ error: "File not found" });
});




// ---------------------------------------------------------------------------------------- //
// ------------------ KANJIVG SVG vector graphics ---------------------- //
// ---------------------------------------------------------------------------------------- //

// Load KanjiVG index once at startup and serve SVGs by character
let kvgIndex = {};
try {
  const kvgIndexPath = path.join(__dirname, "kvg-index.json");
  if (fs.existsSync(kvgIndexPath)) {
    kvgIndex = JSON.parse(fs.readFileSync(kvgIndexPath, "utf8"));
    console.log("KanjiVG index loaded successfully");
  } else {
    console.warn("KanjiVG index file not found at:", kvgIndexPath);
  }
} catch (e) {
  console.error("Failed to load KanjiVG index:", e);
}

// GET raw SVG for a given character. Optional ?variant=<index> for alternate glyphs
// Example: /d-api/v1/kvg/%E5%AD%9F  (孟)
app.get("/d-api/v1/kvg/:char", (req, res) => {
  console.log(`[KVG] GET /kvg raw char: ${req.params.char}, query: ${JSON.stringify(req.query)}`);
  let ch = req.params.char;
  try {
    const decoded = decodeURIComponent(ch);
    if (decoded !== ch) {
      console.log(`[KVG] decoded char: ${decoded}`);
    }
    ch = decoded;
  } catch (e) {
    console.warn(`[KVG] decodeURIComponent failed for: ${ch}`);
  }

  if (!ch || ch.length === 0) {
    console.warn(`[KVG] No character provided`);
    return res.status(400).json({ error: "No character provided" });
  }

  const variants = Array.isArray(kvgIndex[ch]) ? kvgIndex[ch] : [];
  console.log(`[KVG] ${ch} variants from index: ${variants.length}`);
  if (variants.length === 0) {
    console.warn(`[KVG] No index entry for character: ${ch}`);
    return res.status(404).json({ error: "KanjiVG entry not found for character" });
  }

  // Optional requested variant index, default 0; clamp to range
  const vRaw = req.query.variant ?? "0";
  const vParsed = Number.parseInt(vRaw, 10);
  const preferredIdx = Number.isFinite(vParsed) && vParsed >= 0 ? Math.min(vParsed, variants.length - 1) : 0;
  console.log(`[KVG] requested variant: ${vRaw} -> preferredIdx: ${preferredIdx}`);

  // Try the requested variant first, then fall back to the remaining listed variants
  const orderedCandidates = [variants[preferredIdx], ...variants.filter((_, i) => i !== preferredIdx)];
  console.log(`[KVG] candidate files (in order): ${orderedCandidates.join(", ")}`);

  let filename = null;
  let filePath = null;
  for (const f of orderedCandidates) {
    const p = path.join(__dirname, "kvg-kanji", f);
    if (fs.existsSync(p)) {
      filename = f;
      filePath = p;
      break;
    }
  }

  if (!filename || !filePath) {
    console.warn(`[KVG] SVG not found on disk for ${ch}. Tried: ${orderedCandidates.join(", ")}`);
    return res.status(404).json({ error: "SVG file not found for any listed variant" });
  }

  console.log(`[KVG] serving ${filename} for ${ch}`);
  res.setHeader("Content-Type", "image/svg+xml; charset=utf-8");
  const stream = fs.createReadStream(filePath);
  stream.on('error', (err) => {
    console.error(`[KVG] stream error for ${filePath}:`, err);
    if (!res.headersSent) {
      res.status(500).end();
    } else {
      try { res.end(); } catch {}
    }
  });
  stream.pipe(res);
});

// --- //

// --- //

app.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`)
);
