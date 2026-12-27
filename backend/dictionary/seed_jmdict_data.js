const mongoose = require('mongoose');
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

const mongoDB = process.env.MONGO_URL || 'mongodb://localhost:27017/jmdictDatabase';
console.log("Attempting to connect to MongoDB...");
mongoose.connect(mongoDB).then(() => {
  console.log('Connected to the database successfully.');
  seedDatabase();
}).catch(err => {
  console.error('Error connecting to MongoDB:', err);
});

// Same indexes the server declares. They belong here too: the container runs
// this seeder before main_server.js, so without them the first requests after a
// fresh seed run as collection scans until the server finishes building them.
const EntrySchema = new mongoose.Schema({
  expression: String,
  reading: String,
  type: String,
  score: Number,
  meanings: [String]
}, { collection: 'entries' });

EntrySchema.index({ expression: 1 });
EntrySchema.index({ reading: 1 });
EntrySchema.index({ expression: 1, reading: 1 });

const Entry = mongoose.model('Entry', EntrySchema);

// Records what the current contents were seeded from, so an unchanged corpus
// is not re-inserted on every container start.
const SeedMeta = mongoose.model(
  'SeedMeta',
  new mongoose.Schema({ _id: String, fingerprint: String, count: Number }, { collection: 'seed_meta' })
);

// Cheap identity for the input corpus: names + sizes of the JSON files.
function corpusFingerprint(files) {
  const parts = files
    .filter((f) => f.endsWith('.json'))
    .sort()
    .map((f) => `${f}:${fs.statSync(path.join(inputDir, f)).size}`);
  return crypto.createHash('sha256').update(parts.join('|')).digest('hex');
}

const inputDir = path.join(__dirname, 'jmdict_json_data_simplified');

async function seedDatabase() {
  fs.readdir(inputDir, async (err, files) => {
    if (err) {
      console.error("Error reading input directory:", err);
      return;
    }

    // The container re-runs this seeder on every start. Skip the whole reseed
    // when the database already holds exactly what this corpus produced -
    // otherwise every restart spends minutes re-inserting 353k documents and
    // rebuilding indexes while the service is already accepting traffic.
    let fingerprint = null;
    try {
      fingerprint = corpusFingerprint(files);
      const meta = await SeedMeta.findById('jmdict').lean();
      const existing = await Entry.estimatedDocumentCount();
      if (meta && meta.fingerprint === fingerprint && meta.count === existing) {
        console.log(`Corpus unchanged and ${existing} entries already present - skipping reseed.`);
        await Entry.createIndexes();
        console.log('--- Indexes verified, closing connection. ---');
        await mongoose.connection.close();
        return;
      }
      console.log(
        meta
          ? `Reseeding: corpus or document count changed (had ${existing}, meta ${meta.count}).`
          : `Reseeding: no seed marker found (${existing} documents present).`
      );
    } catch (err) {
      // Any doubt about the marker means we reseed - never serve a half-known DB.
      console.warn('Seed marker check failed, reseeding:', err.message);
    }

    // Clear first - otherwise each restart appends another full copy of JMDICT.
    const removed = await Entry.deleteMany({});
    console.log(`Cleared ${removed.deletedCount} existing entries before seeding.`);

    for (const file of files) {
      const filePath = path.join(inputDir, file);

      // Check if it is a directory
      const stats = fs.lstatSync(filePath);
      if (stats.isDirectory()) {
        console.log(`Skipping directory: ${filePath}`);
        continue;
      }

      // Process only JSON files
      if (file.endsWith('.json')) {
        await processFile(filePath);
      } else {
        console.log(`Skipping non-JSON file: ${filePath}`);
      }
    }
    
    // Build indexes after the bulk insert (cheaper than maintaining them
    // during it), then record what we seeded so the next start can skip.
    await Entry.createIndexes();
    const seeded = await Entry.estimatedDocumentCount();
    if (fingerprint) {
      await SeedMeta.findByIdAndUpdate(
        'jmdict',
        { fingerprint, count: seeded },
        { upsert: true }
      );
    }
    console.log(`--- All files processed (${seeded} entries), closing connection. ---`);
    await mongoose.connection.close();
  });
}

async function processFile(filePath) {
  console.log(`Processing file: ${filePath}`);
  try {
    const fileContents = fs.readFileSync(filePath, 'utf8');
    const entries = JSON.parse(fileContents);

    await Entry.insertMany(entries);
    console.log(`Data from ${filePath} inserted successfully.`);
  } catch (err) {
    console.error(`Error processing file ${filePath}:`, err);
  }
}
