const mongoose = require('mongoose');
const { Schema } = mongoose;

// Monolingual Japanese definitions for Tanos JLPT vocabulary (vocab quiz).
// Generated offline by seeding_scripts/generate_vocab_definitions.js;
// joined to tanoswords by vocabulary_original + p_tag.
const vocabDefinitionSchema = new Schema({
    vocabulary_original: { type: String, required: true },
    vocabulary_simplified: String,
    definition_jp: { type: String, required: true },
    definition_en: String,
    definition_romaji: String,
    p_tag: String,      // parent tag 'JLPT_N5'
    s_tag: String,      // sub tag '100'
});

vocabDefinitionSchema.index({ p_tag: 1, s_tag: 1 });

const VocabDefinition = mongoose.model('vocabDefinition', vocabDefinitionSchema);

module.exports = { VocabDefinition };
