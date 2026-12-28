/**
 * The tokenized sentence bank, for flask's in-memory corpus.
 *
 * flask runs its own mongod and cannot see zenRelationshipsAutomated, so the
 * i+1 engine (modules/sentence_bank.py) and Flow (modules/flow.py) fetch the
 * bank from here once an hour and answer from memory - the same bridge
 * modules/jlpt_levels.py uses for the Tanos lists.
 *
 * Only documents that scripts/tokenize_sentence_bank.py has already stamped
 * with `words` are returned: an untokenized sentence cannot be placed on the
 * i+1 scale, so it is invisible to both consumers by design. `words` is
 * declared on both schemas (undeclared, mongoose strips it from projections
 * AND filters); .lean() keeps the payload plain.
 *
 * Public, read-only, static content. ~2-3 MB for the full bank.
 */

const express = require("express");
const router = express.Router();
const { Sentence } = require("../models/sentence");
const { VocabExample } = require("../models/vocabExample");

// GET /e-api/v1/sentence-bank
// curl -s 'http://localhost:8000/e-api/v1/sentence-bank' | head -c 600
router.get("/sentence-bank", async (_req, res) => {
  try {
    const [sentences, examples] = await Promise.all([
      Sentence.find({ "words.0": { $exists: true } })
        .select("sentence_original sentence_english sentence_romaji sentence_audio key words")
        .lean(),
      VocabExample.find({ "words.0": { $exists: true } })
        .select("vocabulary_original example_jp example_en example_romaji p_tag words")
        .lean(),
    ]);

    res.set("Cache-Control", "public, max-age=3600");
    res.status(200).json({
      sentences: sentences.map((d) => ({
        id: String(d._id),
        jp: d.sentence_original,
        en: d.sentence_english || null,
        romaji: d.sentence_romaji || null,
        audio: d.sentence_audio || null,
        key: d.key || null,
        words: d.words,
      })),
      vocabexamples: examples.map((d) => ({
        id: String(d._id),
        jp: d.example_jp,
        en: d.example_en || null,
        romaji: d.example_romaji || null,
        key: d.vocabulary_original || null,
        level: d.p_tag || null,
        words: d.words,
      })),
    });
  } catch (error) {
    console.error("[SentenceBank] Failed to fetch bank:", error);
    res.status(500).json({ error: "Failed to retrieve sentence bank" });
  }
});

module.exports = router;
