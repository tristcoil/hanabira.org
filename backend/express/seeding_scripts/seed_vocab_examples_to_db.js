// vocab example sentences db seeding (cloze sentences for the vocab quiz)
//
// Loads all json_data/examples_*.json files (produced by
// generate_vocab_examples.js, failure reports excluded) and seeds the
// vocabexamples collection. Existing entries for the p_tags present in the
// loaded files are replaced, other levels are left untouched.
//
//   node seeding_scripts/seed_vocab_examples_to_db.js

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { Schema } = mongoose;

// ----------------- DB schema definitions ------------------------

const vocabExampleSchema = new Schema({
  vocabulary_original: { type: String, required: true },
  vocabulary_simplified: String,
  example_jp: { type: String, required: true },
  example_en: String,
  example_romaji: String,
  p_tag: String, // parent tag 'JLPT_N5'
  s_tag: String, // sub tag '100'
});

const VocabExample = mongoose.model("vocabExample", vocabExampleSchema);

// ----------------- Function definitions ------------------

const connectToDb = async () => {
  const dbHost = "localhost";
  const dbPort = 27017;
  const dbName = "zenRelationshipsAutomated";

  try {
    await mongoose.connect("mongodb://" + dbHost + ":" + dbPort + "/" + dbName);
    console.log("Mongo Connection Open.");
  } catch (err) {
    console.log("Mongo Connection ERROR!!!!");
    console.log(err);
  }
};

function loadExampleFiles() {
  const dir = path.join(__dirname, "json_data");
  const data = [];
  const files = fs.readdirSync(dir);
  files.forEach((file) => {
    if (
      file.startsWith("examples_") &&
      file.endsWith(".json") &&
      !file.includes("_failures")
    ) {
      const entries = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      console.log(`Loaded ${entries.length} examples from ${file}`);
      data.push(...entries);
    }
  });
  return data;
}

// ----------------- Main ------------------------

(async () => {
  try {
    await connectToDb();

    const examples = loadExampleFiles();
    if (!examples.length) {
      console.log("No examples_*.json files found in json_data/ - nothing to seed");
      return;
    }

    // Replace only the levels we are re-seeding
    const pTags = [...new Set(examples.map((d) => d.p_tag))];
    const deleteResult = await VocabExample.deleteMany({ p_tag: { $in: pTags } });
    console.log(`Cleared ${deleteResult.deletedCount} existing examples for p_tags: ${pTags.join(", ")}`);

    await VocabExample.insertMany(examples)
      .then(() => console.log(`Data insertion successful (${examples.length} examples)`))
      .catch((err) => {
        console.error("Error during insertion: ", err);
        console.log("error caught, will close connection in finally block");
      });
  } catch (err) {
    console.log(err);
    console.log("error in main try block");
  } finally {
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log("finally block - closing db conn");
    }
  }
})();
