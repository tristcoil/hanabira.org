const mongoose = require('mongoose');
const { Schema } = mongoose;

const kanjiSchema = new Schema({
    kanji: String,
    reading: String,
    k_audio: String,
    exampleWord: String,
    exampleReading: String,
    translation: String,
    audio: String,
    p_tag: String,
    s_tag: String,
    // Curriculum content (meanings, readings, mnemonics). The flashcard
    // review queue merges every field here into the card.
    meanings: [String],
    on_readings: [String],
    kun_readings: [String],
    mnemonic_meaning: String,
    mnemonic_reading: String,
    // the named parts the meaning story is built from: 語 = 言 speech + 口 mouth + 五 five
    parts: [{ _id: false, c: String, n: String }],
  });

const Kanji = mongoose.model("Kanji", kanjiSchema, "kanji");

module.exports = { Kanji };
