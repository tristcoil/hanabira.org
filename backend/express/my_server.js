const express = require("express");
const bodyParser = require("body-parser");

const { connectDB } = require("./config/db");
const jlptClassifyRouter = require("./routes/jlptClassify");
const wordFrequencyRouter = require("./routes/wordFrequency");
const temporalDistributionRouter = require("./routes/temporalDistribution");
const grammarPatternsRouter = require("./routes/grammarPatterns");
const ichiranCacheRouter = require("./routes/ichiranCache");
const sentenceBankRouter = require("./routes/sentenceBank");
const { scheduleSentenceTokenizer } = require("./services/sentenceTokenizer");

// import models, so we can form relationships in db searches
const { Word } = require("./models/word");
const { TanosWord } = require("./models/wordTanos");
const { VocabDefinition } = require("./models/vocabDefinition");
const { VocabExample } = require("./models/vocabExample");
require("./models/sentence"); // registers the model that Word.populate("sentences") needs
const { Kanji } = require("./models/kanji");
const { Reading } = require("./models/reading");

const { Grammar } = require("./models/grammar"); // japanese

const cors = require("cors");

// --- Map p_tag values to respective models ---
const modelMapping = {
  JLPT_: Grammar,
  // Add other mappings for different language models
};

// -----------  General prep and vars  ------------------ //
const port = 8000; // port our backend is running on
const originPort = 3000; // port the frontend app is running on
const app = express();

// Increase body size limit for large MeCab parsed data payloads
// Temporal distribution and other endpoints need to handle full video subtitles with tokens
app.use(bodyParser.json({ limit: '50mb' }));
app.use(bodyParser.urlencoded({ limit: '50mb', extended: true }));

let corsOptions = {
  origin: [
    "http://localhost:" + originPort,
    "https://localhost:" + originPort,
    "https://localhost",
    "http://localhost"
  ],
  credentials: true,
};

app.use(express.json({ limit: '50mb' }));
app.use(cors(corsOptions));

// connect to DB before we expose our API Express endpoints
connectDB().then(() => {
  // The seed wrapper reseeds on every boot and wipes the sentence bank's
  // words[]; this refills them so the i+1 engine and Flow survive a deploy.
  scheduleSentenceTokenizer();
});

// Register routes
app.use("/e-api/v1", jlptClassifyRouter);
app.use("/e-api/v1", wordFrequencyRouter);
app.use("/e-api/v1", temporalDistributionRouter);
app.use("/e-api/v1", grammarPatternsRouter);
app.use("/e-api/v1", sentenceBankRouter);

// Ichiran caching proxy - served under /i-api/v1 (the frontend proxies it to Express)
app.use("/i-api/v1", ichiranCacheRouter);

// Health check - used by Docker healthcheck. Reports DB connection state.
// curl -X GET http://localhost:8000/health
app.get("/health", (req, res) => {
  const dbReady = require("mongoose").connection.readyState === 1;
  res.status(dbReady ? 200 : 503).json({ status: dbReady ? "ok" : "db_not_ready" });
});

// ---------------- Function Definitions ------------------ //

// Headword projection (?fields=vocabulary_original,s_tag): a series' word
// list without the populated sentences, for "18 of 51 known" captions on the
// content hub. Static content, so the answer is cached in memory; the seed
// wrapper reseeds on boot, which starts a fresh process and a fresh cache.
const NodeCache = require("node-cache");
const WORD_PROJECTION_FIELDS = new Set(["vocabulary_original", "vocabulary_simplified", "p_tag", "s_tag"]);
const wordProjectionCache = new NodeCache({ stdTTL: 6 * 60 * 60, maxKeys: 500, useClones: false });

function wordProjection(fieldsParam) {
  if (typeof fieldsParam !== "string" || !fieldsParam) return null;
  const fields = fieldsParam.split(",").map((f) => f.trim()).filter((f) => WORD_PROJECTION_FIELDS.has(f));
  if (fields.length === 0) return null;
  return Array.from(new Set(fields)).sort();
}

const getWordHeadwords = async (req, res, fields) => {
  const pTag = typeof req.query.p_tag === "string" ? req.query.p_tag : "";
  const sTag = typeof req.query.s_tag === "string" ? req.query.s_tag : "";
  if (!pTag) {
    return res.status(400).json({ error: "p_tag is required with fields" });
  }
  const key = `${pTag}|${sTag}|${fields.join(",")}`;
  const hit = wordProjectionCache.get(key);
  if (hit) return res.status(200).json({ words: hit });
  try {
    const query = sTag ? { p_tag: pTag, s_tag: sTag } : { p_tag: pTag };
    const projection = Object.fromEntries([["_id", 0], ...fields.map((f) => [f, 1])]);
    const words = await Word.find(query, projection).lean();
    try {
      wordProjectionCache.set(key, words);
    } catch (e) {
      /* cache full: serve uncached */
    }
    res.status(200).json({ words });
  } catch (err) {
    console.log(err);
    res.status(500).json({ error: "Failed to fetch words" });
  }
};

const getAllWords = async (req, res) => {
  const fields = wordProjection(req.query.fields);
  if (fields) return getWordHeadwords(req, res, fields);
  try {
    // parameters from request
    const pTag = req.query.p_tag;
    const sTag = req.query.s_tag;
    console.log("p_tag: " + pTag);
    console.log("s_tag: " + sTag);

    let words;

    if (pTag && sTag) {
      // Find subset of words based on both p_tag and s_tag
      words = await Word.find({ p_tag: pTag, s_tag: sTag }).populate("sentences");
    } else if (pTag && !sTag) {
      // Find subset of words based on only p_tag when s_tag is not provided
      words = await Word.find({ p_tag: pTag }).populate("sentences");
    } else {
      // Find all words when no parameters provided
      words = await Word.find({}).populate("sentences");
    }

    console.log(`words payload: ${words.length} docs`);

    res.status(200).json({
      words,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      error: err,
    });
  } finally {
    // any cleanup actions
  }
};

const getAllTanosWords = async (req, res) => {
  try {
    // parameters from request
    const pTag = req.query.p_tag;
    const sTag = req.query.s_tag;
    console.log("p_tag: " + pTag);
    console.log("s_tag: " + sTag);

    // Filter on whichever tags are present. p_tag alone used to fall through
    // to "all words", which fed every JLPT level the whole corpus in
    // flask/modules/jlpt_levels.py (every level 8k words, every word "N1",
    // "blue" an N5 headword).
    const filter = {};
    if (pTag) filter.p_tag = pTag;
    if (sTag) filter.s_tag = sTag;
    const words = await TanosWord.find(filter);

    console.log(`words payload: ${words.length} docs`);

    res.status(200).json({
      words,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      error: err,
    });
  } finally {
    // any cleanup actions
  }
};

const getAllVocabDefinitions = async (req, res) => {
  try {
    // parameters from request
    const pTag = req.query.p_tag;
    const sTag = req.query.s_tag;
    console.log("p_tag: " + pTag);
    console.log("s_tag: " + sTag);

    let definitions;
    if (pTag && sTag) {
      definitions = await VocabDefinition.find({ p_tag: pTag, s_tag: sTag });
    } else if (pTag && !sTag) {
      definitions = await VocabDefinition.find({ p_tag: pTag });
    } else {
      definitions = await VocabDefinition.find({});
    }

    res.status(200).json({
      definitions,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      error: err,
    });
  } finally {
    // any cleanup actions
  }
};

const getAllVocabExamples = async (req, res) => {
  try {
    // parameters from request
    const pTag = req.query.p_tag;
    const sTag = req.query.s_tag;
    console.log("p_tag: " + pTag);
    console.log("s_tag: " + sTag);

    let examples;
    if (pTag && sTag) {
      examples = await VocabExample.find({ p_tag: pTag, s_tag: sTag });
    } else if (pTag && !sTag) {
      examples = await VocabExample.find({ p_tag: pTag });
    } else {
      examples = await VocabExample.find({});
    }

    res.status(200).json({
      examples,
    });
  } catch (err) {
    console.log(err);
    res.status(500).json({
      error: err,
    });
  } finally {
    // any cleanup actions
  }
};

const getAllGrammars = async (req, res) => {
  try {
    const pTag = req.query.p_tag;
    const sTag = req.query.s_tag;

    console.log("p_tag: " + pTag);
    console.log("s_tag: " + sTag);

    // Choose the model based on pTag
    let GrammarModel = null;
    for (const [key, model] of Object.entries(modelMapping)) {
      if (pTag && pTag.includes(key)) {
        GrammarModel = model;
        break;
      }
    }

    // Fallback or error if no appropriate model found
    if (!GrammarModel) {
      return res.status(400).json({
        error: "Invalid p_tag or no model available for provided p_tag",
      });
    }

    let grammars;
    if (pTag && sTag) {
      grammars = await GrammarModel.find({ p_tag: pTag, s_tag: sTag });
    } else if (pTag && !sTag) {
      grammars = await GrammarModel.find({ p_tag: pTag });
    } else {
      grammars = await GrammarModel.find({});
    }

    console.log(`grammars payload: ${grammars.length} docs`);

    res.status(200).json({ grammars });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: err });
  } finally {
    // Any cleanup actions
  }
};

// --------------------- API ENDPOINTS --------------------- //
app.get("/e-api/v1/words", (req, res) => {
  //res.send('Hello World!')
  // call like to get subset of words, call without params to get all words
  //curl -X GET http://localhost:8000/e-api/v1/words
  //curl -X GET 'http://localhost:8000/e-api/v1/words?p_tag=JLPT_N3&s_tag=100'    //must use quotes
  //curl -X GET 'http://localhost:8000/e-api/v1/words?p_tag=essential_600_verbs&s_tag=verbs-1'         //must use quotes
  //curl -X GET 'http://localhost:8000/e-api/v1/words?p_tag=suru_essential_600_verbs&s_tag=verbs-1'    //must use quotes
  // headwords only (no populate, cached):
  //curl -X GET 'http://localhost:8000/e-api/v1/words?p_tag=JLPT_N3&fields=vocabulary_original,s_tag'

  console.log("received GET request");
  getAllWords(req, res);
});

app.get("/e-api/v1/tanos_words", (req, res) => {
  //res.send('Hello World!')
  // call like to get subset of words, call without params to get all words
  //curl -X GET http://localhost:8000/e-api/v1/tanos_words
  //curl -X GET 'http://localhost:8000/e-api/v1/tanos_words?p_tag=JLPT_N3&s_tag=100'    //must use quotes

  console.log("received GET request");
  getAllTanosWords(req, res);
});

app.get("/e-api/v1/vocab-definitions", (req, res) => {
  // Monolingual JP definitions for Tanos vocabulary (vocab quiz)
  //curl -X GET 'http://localhost:8000/e-api/v1/vocab-definitions?p_tag=JLPT_N5&s_tag=100'    //must use quotes

  console.log("received GET request");
  getAllVocabDefinitions(req, res);
});

app.get("/e-api/v1/vocab-examples", (req, res) => {
  // Cloze example sentences for Tanos vocabulary (vocab quiz 文脈規定)
  //curl -X GET 'http://localhost:8000/e-api/v1/vocab-examples?p_tag=JLPT_N5&s_tag=100'    //must use quotes

  console.log("received GET request");
  getAllVocabExamples(req, res);
});

// JLPT Level Lookup - Batch endpoint for video analysis
app.post("/e-api/v1/jlpt-lookup", async (req, res) => {
  // Accepts array of words (dictionary forms) and returns JLPT levels
  // curl -X POST http://localhost:8000/e-api/v1/jlpt-lookup -H "Content-Type: application/json" -d '{"words":["行く","食べる","勉強"]}'
  
  try {
    const { words } = req.body;
    
    if (!Array.isArray(words)) {
      return res.status(400).json({ 
        error: "Invalid request format. Expected: { words: string[] }" 
      });
    }

    // Limit to prevent abuse
    if (words.length > 1000) {
      return res.status(400).json({ 
        error: "Too many words. Maximum 1000 words per request." 
      });
    }

    console.log(`JLPT lookup request for ${words.length} words`);

    // Query MongoDB for all matching words
    // Match on vocabulary_original (kanji form) or vocabulary_simplified (hiragana)
    const results = await TanosWord.find({
      $or: [
        { vocabulary_original: { $in: words } },
        { vocabulary_simplified: { $in: words } }
      ]
    }).select('vocabulary_original vocabulary_simplified p_tag');

    // Build lookup map: word -> JLPT level
    const wordMap = {};
    
    results.forEach(entry => {
      // Store by both original and simplified forms
      if (entry.vocabulary_original) {
        // Handle multiple JLPT levels - prefer lower number (harder level)
        // N1 > N2 > N3 > N4 > N5
        const currentLevel = wordMap[entry.vocabulary_original];
        if (!currentLevel || compareJLPTLevels(entry.p_tag, currentLevel) < 0) {
          wordMap[entry.vocabulary_original] = entry.p_tag;
        }
      }
      if (entry.vocabulary_simplified) {
        const currentLevel = wordMap[entry.vocabulary_simplified];
        if (!currentLevel || compareJLPTLevels(entry.p_tag, currentLevel) < 0) {
          wordMap[entry.vocabulary_simplified] = entry.p_tag;
        }
      }
    });

    // Build response for all requested words
    const response = words.map(word => ({
      word: word,
      jlpt_level: wordMap[word] || null,
      found: !!wordMap[word]
    }));

    // Summary statistics
    const found = response.filter(r => r.found).length;
    const byLevel = {
      JLPT_N5: response.filter(r => r.jlpt_level === 'JLPT_N5').length,
      JLPT_N4: response.filter(r => r.jlpt_level === 'JLPT_N4').length,
      JLPT_N3: response.filter(r => r.jlpt_level === 'JLPT_N3').length,
      JLPT_N2: response.filter(r => r.jlpt_level === 'JLPT_N2').length,
      JLPT_N1: response.filter(r => r.jlpt_level === 'JLPT_N1').length,
      unknown: response.filter(r => !r.found).length
    };

    res.json({
      total: words.length,
      found: found,
      not_found: words.length - found,
      statistics: byLevel,
      results: response
    });

  } catch (error) {
    console.error('Error in JLPT lookup:', error);
    res.status(500).json({ 
      error: "Internal server error during JLPT lookup",
      message: error.message 
    });
  }
});

// Helper function to compare JLPT levels (for prioritizing harder levels)
function compareJLPTLevels(level1, level2) {
  const order = { 'JLPT_N1': 1, 'JLPT_N2': 2, 'JLPT_N3': 3, 'JLPT_N4': 4, 'JLPT_N5': 5 };
  return (order[level1] || 999) - (order[level2] || 999);
}

app.get("/e-api/v1/grammars", (req, res) => {
  //res.send('Hello World!')
  // call like to get subset of words, call without params to get all words
  //curl -X GET 'http://localhost:8000/e-api/v1/grammars?p_tag=JLPT_N3&s_tag=10'    //must use quotes
  //curl -X GET 'http://localhost:8000/e-api/v1/grammars?p_tag=JLPT_N3'    //must use quotes

  console.log("received GET request");
  getAllGrammars(req, res);
});

app.get("/e-api/v1/grammar-titles", async (req, res) => {
  // gives list of all grammar titles for a given JLPT level
  // curl -X GET 'http://localhost:8000/e-api/v1/grammar-titles?p_tag=JLPT_N3&type=encoded'

  // for URL encoding of grammar titles with spaces
  // curl -X GET 'http://localhost:8000/e-api/v1/grammar-titles?p_tag=JLPT_N3&type=encoded'

  try {
    const pTag = req.query.p_tag;
    const type = req.query.type;

    if (!pTag) {
      return res.status(400).json({ error: "p_tag parameter is required." });
    }

    // Choose the model based on pTag
    let GrammarModel = null;
    for (const [key, model] of Object.entries(modelMapping)) {
      if (pTag.includes(key)) {
        GrammarModel = model;
        break;
      }
    }

    // Fallback or error if no appropriate model found
    if (!GrammarModel) {
      return res.status(400).json({
        error: "Invalid p_tag or no model available for provided p_tag",
      });
    }

    // Fetch grammar titles using the selected model
    const grammars = await GrammarModel.find({ p_tag: pTag }, "title");

    // Process titles based on type
    let titles;
    if (type === "encoded") {
      titles = grammars.map((grammar) => encodeURIComponent(grammar.title));
    } else {
      titles = grammars.map((grammar) => grammar.title);
    }

    res.status(200).json({ titles });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ error: "An error occurred while fetching grammar titles." });
  }
});

// Define the new endpoint to fetch grammar details based on the title
app.post("/e-api/v1/grammar-details", async (req, res) => {
  //gives only one grammar payload for given grammar title key
  // intended to populate one grammar page with only one grammar point
  //curl -X POST -H "Content-Type: application/json" -d '{"title": "決して～ない (kesshite ~ nai)"}' http://localhost:8000/e-api/v1/grammar-details

  try {
    const { title } = req.body;

    if (!title) {
      return res.status(400).json({ error: "Title parameter is required." });
    }

    const grammar = await Grammar.findOne({ title });

    if (!grammar) {
      return res.status(404).json({ error: "Grammar not found." });
    }

    res.status(200).json({ grammar });
  } catch (err) {
    console.error(err);
    res
      .status(500)
      .json({ error: "An error occurred while fetching grammar details." });
  }
});

// ------------ kanji ---------------

// GET endpoint to retrieve Kanji based on p_tag and optionally s_tag
// curl "http://localhost:8000/e-api/v1/kanji?p_tag=JLPT_N3&s_tag=part_1"
// curl "http://localhost:8000/e-api/v1/kanji?p_tag=JLPT_N3" - for only p_tag
app.get("/e-api/v1/kanji", async (req, res) => {
  try {
    const { p_tag, s_tag } = req.query; // extracting p_tag and s_tag from the query parameters

    // Check if p_tag is provided
    if (!p_tag) {
      return res.status(400).json({ error: "p_tag is required" });
    }

    // Build the query object based on provided parameters
    let query = { p_tag };
    if (s_tag) query.s_tag = s_tag;

    // Find kanji data based on the query
    const kanjiData = await Kanji.find(query);

    if (kanjiData.length === 0) {
      return res
        .status(404)
        .json({ error: "Kanji data not found for the given parameters" });
    }

    res.status(200).json(kanjiData);
  } catch (error) {
    res.status(500).json({ error: "Failed to retrieve Kanji data" });
  }
});

// ------------ reading ---------------

// GET endpoint to retrieve a reading by its 'id' using a query parameter
// curl -i -X GET 'http://localhost:8000/api/reading?key=reading_1'
app.get("/e-api/v1/reading", async (req, res) => {
  try {
    const { key } = req.query; // Extract the key from the query parameters
    console.log(key);

    const reading = await Reading.findOne({ key: key }); // Use findOne to search by the key

    console.log(reading);

    if (!reading) {
      return res.status(404).json({ error: "Reading not found" });
    }

    res.status(200).json(reading);
  } catch (error) {
    res.status(500).json({ error: "Failed to retrieve reading" });
  }
});

// GET endpoint to retrieve all Japanese readings (for listing)
// curl -i -X GET 'http://localhost:8000/e-api/v1/readings'
app.get("/e-api/v1/readings", async (req, res) => {
  try {
    const readings = await Reading.find({}, 'key title titleRomaji titleJp p_tag s_tag shortDescription');
    res.status(200).json(readings);
  } catch (error) {
    console.error("Error fetching Japanese readings:", error);
    res.status(500).json({ error: "Failed to retrieve Japanese readings" });
  }
});

// ------------ Tanos N5-N1 vocabulary ---------------

// -------------------------------------------------------- //
// start the Express server
app.listen(port, () => {
  console.log(`Example app listening on port ${port}`);
});

// --------------------- OLD CODE ---------------------------
