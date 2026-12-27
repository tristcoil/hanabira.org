const mongoose = require('mongoose');
const { Schema } = mongoose;

const wordSchema = new Schema({
    // NOT unique: the collection holds several decks (essential verbs, suru
    // verbs, legacy JLPT_N3 tango) and the same bare word legitimately
    // appears in more than one - identity is (vocabulary_original, p_tag,
    // s_tag). The old unique flag was never index-built and would fail on
    // the post-underscore-migration data.
    vocabulary_original: { type: String, required: true },
    vocabulary_simplified: String,
    vocabulary_english: { type: String, required: true },
    vocabulary_audio: String,
    word_type: String,
    p_tag: String,      // parent tag 'JLPT N3'
    s_tag: String,      // sub tag '100'
    sentences: [{ type: Schema.Types.ObjectId, ref: 'Sentence' }]
})

const Word = mongoose.model('Word', wordSchema);

module.exports = { Word };
