// db is created if it does not exist
// Script seeds database with words and sentences
// seeding is done simply with insertMany calls
// once database is seeded we are adding database relationships
// between words and sentences

// middleware scripts that provide data from actual json files
// const words_data = require('./words');
// const sentences_data = require('./sentences');
const grammar_data = require('./grammar_ja');

const mongoose = require("mongoose");
const { Schema } = mongoose;



// ----------------- DB schema definitions ------------------------

const grammarExampleSchema = new Schema({
  jp: { type: String, required: true },
  romaji: { type: String, required: true },
  en: { type: String, required: true },
  grammar_audio: String,
});

const grammarSchema = new Schema({
  //title: { type: String, unique: true, required: true },   // keeps breaking seeding
  title: { type: String, unique: false, required: true },
  short_explanation: { type: String, required: true },
  long_explanation: { type: String, required: true },
  formation: { type: String, required: true },
  examples: [grammarExampleSchema],
  p_tag: String, // parent tag 'JLPT_N3'
  s_tag: String, // sub tag '100'
});

// ----------------- end of DB schema definitions -----------------



// ----------------- Function definitions ------------------

const connectToDb = async () => {
  const dbHost = "localhost";
  const dbPort = 27017;
  const dbName = "zenRelationshipsAutomated";

  try {
    await mongoose.connect(
      "mongodb://" + dbHost + ":" + dbPort + "/" + dbName,
      {
        useNewUrlParser: true,
        useUnifiedTopology: true,
      }
    );
    console.log("Mongo Connection Open.");
  } catch (err) {
    console.log("Mongo Connection ERROR!!!!");
    console.log(err);
  }
};

// ----------------- end of function definitions ------------------





// ----------------- model compilation ------------------------
// const Word = mongoose.model("Word", wordSchema);
// const Sentence = mongoose.model("Sentence", sentenceSchema);
const Grammar = mongoose.model("Grammar", grammarSchema);


console.log('--------- Seeding grammar to DB -------------');

// block that connects to db
// inserts words, inserts sentences, creates word-sentence relationships
// has to be async block, since we need to await pretty much all actions
(async () => {
  try {
    await connectToDb();


    // Check if the Grammar collection exists
    const collectionExists = await Grammar.exists();
    
    if (collectionExists) {
      // Drop the Grammar collection
      await Grammar.collection.drop();
      console.log('Dropped Grammar collection.');
    } else {
      console.log('Grammar collection does not exist.');
    }

    // Insert data
    await Grammar.insertMany(grammar_data)
      .then(() => console.log("Data insertion successful"))
      .catch((err) => {
        console.error("Error during insertion: ", err);
        console.log("error caught, will close connection in finally block");
      });
    
    console.log('example of seeded data:');
    console.log(grammar_data[0]);

  } catch (err) {
    console.log(err);
    console.log("error in main try block");
  }
  finally {
    // Only close if connection is still open
    if (mongoose.connection.readyState !== 0) {
      await mongoose.connection.close();
      console.log("finally block - closing db conn");
    }
    console.log("finally block - executed");
  }
})();
