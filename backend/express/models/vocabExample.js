const mongoose = require('mongoose');
const { Schema } = mongoose;

// Cloze-ready example sentences for Tanos JLPT vocabulary (vocab quiz 文脈規定).
// Generated offline by seeding_scripts/generate_vocab_examples.js;
// each sentence contains its word verbatim exactly once so it can be blanked.
const vocabExampleSchema = new Schema({
    vocabulary_original: { type: String, required: true },
    vocabulary_simplified: String,
    example_jp: { type: String, required: true },
    example_en: String,
    example_romaji: String,
    p_tag: String,      // parent tag 'JLPT_N5'
    s_tag: String,      // sub tag '100'
    // Dictionary forms written by flask/scripts/tokenize_sentence_bank.py -
    // the i+1 engine and Flow read them through /e-api/v1/sentence-bank.
    words: [String],
});

vocabExampleSchema.index({ p_tag: 1, s_tag: 1 });

const VocabExample = mongoose.model('vocabExample', vocabExampleSchema);

module.exports = { VocabExample };
