// vocab definitions db seeding (monolingual JP definitions for the vocab quiz)
//
// Loads all json_data/definitions_*.json files (produced by
// generate_vocab_definitions.js, failure reports excluded) and seeds the
// vocabdefinitions collection. Existing entries for the p_tags present in the
// loaded files are replaced, other levels are left untouched.
//
//   node seeding_scripts/seed_vocab_definitions_to_db.js

const fs = require("fs");
const path = require("path");
const mongoose = require("mongoose");
const { Schema } = mongoose;

// ----------------- DB schema definitions ------------------------

const vocabDefinitionSchema = new Schema({
  vocabulary_original: { type: String, required: true },
  vocabulary_simplified: String,
  definition_jp: { type: String, required: true },
  definition_en: String,
  definition_romaji: String,
  p_tag: String, // parent tag 'JLPT_N5'
  s_tag: String, // sub tag '100'
});

const VocabDefinition = mongoose.model("vocabDefinition", vocabDefinitionSchema);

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

function loadDefinitionFiles() {
  const dir = path.join(__dirname, "json_data");
  const data = [];
  const files = fs.readdirSync(dir);
  files.forEach((file) => {
    if (
      file.startsWith("definitions_") &&
      file.endsWith(".json") &&
      !file.includes("_failures")
    ) {
      const entries = JSON.parse(fs.readFileSync(path.join(dir, file), "utf8"));
      console.log(`Loaded ${entries.length} definitions from ${file}`);
      data.push(...entries);
    }
  });
  return data;
}

// ----------------- Main ------------------------

(async () => {
  try {
    await connectToDb();

    const definitions = loadDefinitionFiles();
    if (!definitions.length) {
      console.log("No definitions_*.json files found in json_data/ - nothing to seed");
      return;
    }

    // Replace only the levels we are re-seeding
    const pTags = [...new Set(definitions.map((d) => d.p_tag))];
    const deleteResult = await VocabDefinition.deleteMany({ p_tag: { $in: pTags } });
    console.log(`Cleared ${deleteResult.deletedCount} existing definitions for p_tags: ${pTags.join(", ")}`);

    await VocabDefinition.insertMany(definitions)
      .then(() => console.log(`Data insertion successful (${definitions.length} definitions)`))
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
