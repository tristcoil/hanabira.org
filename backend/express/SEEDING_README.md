# Database Seeding Guide

## Overview

This directory contains scripts to seed the MongoDB database with Japanese learning content including:
- Vocabulary with sentence examples (including essential 600 verbs and suru verbs)
- JLPT-level vocabulary from Tanos
- Kanji with readings and examples
- Grammar patterns (Japanese)
- Reading exercises

## Quick Start

```bash
cd backend/express
./seed_db_wrapper.sh
```

## Seeding Order

The `seed_db_wrapper.sh` script executes seeding in the following order:

1. **Drop Unique Indexes** - Removes problematic unique constraints on `vocabulary_original` and `sentence_original`
2. **Words + Sentences + Relationships** - Seeds vocabulary (including essential verbs) and creates word-sentence relationships
3. **Tanos Vocabulary** - Seeds JLPT-level vocabulary
4. **Grammar Patterns** - Seeds Japanese grammar
5. **Kanji** - Seeds kanji with readings
6. **Readings** - Seeds reading exercises

## Essential Verbs

### Data Files Location
All data files are in `json_data/` directory:

**Essential 600 Verbs (407 total):**
- `words_essential_600_verbs_xaa.json` through `words_essential_600_verbs_xah.json`
- `sentences_essential_600_verbs.json` (2,035 sentences)

**Suru Essential 600 Verbs (295 total):**
- `words_suru_verbs_essential_600_verbs_xaa.json` through `words_suru_verbs_essential_600_verbs_xaf.json`
- `sentences_suru_essential_600_verbs.json` (1,475 sentences)

### How It Works

1. `words.js` - Automatically loads all `words_*.json` files
2. `sentences.js` - Automatically loads all `sentences_*.json` files
3. `word_relationships_GPT.js` - Seeds both to MongoDB and creates relationships by matching:
   - `vocabulary_original` (e.g., "アクセスする_")
   - `sentence.key` (e.g., "アクセスする_")


## Troubleshooting

### Issue: Suru verbs not loading

**Symptoms:**
- API returns empty: `curl 'http://localhost:8000/e-api/v1/words?p_tag=suru_essential_600_verbs&s_tag=verbs-1'`
- Database shows 0 suru verbs

**Solution:**
1. Drop the unique index:
   ```bash
   node -e "const mongoose = require('mongoose'); mongoose.connect('mongodb://localhost:27017/zenRelationshipsAutomated').then(async () => { await mongoose.connection.db.collection('words').dropIndex('vocabulary_original_1'); console.log('Dropped index'); mongoose.connection.close(); });"
   ```

2. Re-run word relationships seeding:
   ```bash
   node ./seeding_scripts/word_relationships_GPT.js
   ```


### Issue: Duplicate key errors

**Cause:** Unique indexes on `vocabulary_original` or `sentence_original` prevent duplicates.

**Solution:** The `seed_db_wrapper.sh` now automatically drops both indexes before seeding.

**Manual fix:**
```bash
node -e "const mongoose = require('mongoose'); mongoose.connect('mongodb://localhost:27017/zenRelationshipsAutomated').then(async () => { await mongoose.connection.db.collection('words').dropIndex('vocabulary_original_1'); await mongoose.connection.db.collection('sentences').dropIndex('sentence_original_1'); console.log('Dropped indexes'); mongoose.connection.close(); });"
```

### Issue: Missing sentence files

**Symptoms:**
- Sentences count is 0
- Words don't have `sentences` array populated

**Solution:**
Ensure sentence files are copied to `json_data/`:
```bash
cp /path/to/sentences_essential_600_verbs_book_corrected.json json_data/sentences_essential_600_verbs.json
cp /path/to/sentences_essential_600_suru_verbs_book_corrected.json json_data/sentences_suru_essential_600_verbs.json
```

## API Endpoints

Test the seeded data:

```bash
# Essential verbs
curl 'http://localhost:8000/e-api/v1/words?p_tag=essential_600_verbs&s_tag=verbs-1'

# Suru verbs
curl 'http://localhost:8000/e-api/v1/words?p_tag=suru_essential_600_verbs&s_tag=verbs-1'

# All essential verbs
curl 'http://localhost:8000/e-api/v1/words?p_tag=essential_600_verbs'

# All suru verbs
curl 'http://localhost:8000/e-api/v1/words?p_tag=suru_essential_600_verbs'
```

## Data Structure

### Word Document
```json
{
  "vocabulary_original": "アクセスする_",
  "vocabulary_simplified": "アクセスする",
  "vocabulary_english": "to access (IT related)",
  "word_type": "Verb",
  "vocabulary_audio": "/audio/vocab/v_アクセスする.mp3",
  "p_tag": "suru_essential_600_verbs",
  "s_tag": "verbs-1",
  "sentences": [ObjectId("..."), ObjectId("...")]
}
```

### Sentence Document
```json
{
  "sentence_original": "このサイトにアクセスするには登録が必要です。",
  "sentence_romaji": "Kono saito ni akusesu suru niwa touroku ga hitsuyou desu.",
  "sentence_english": "You need to register to access this site.",
  "sentence_audio": "/audio/sentences/s_アクセスする_...",
  "key": "アクセスする_"
}
```

## Collections Overview

| Collection | Purpose | Count (approx) |
|------------|---------|----------------|
| words | All vocabulary including essential verbs | 1,043 |
| sentences | Example sentences | 2,775 |
| tanoswords | JLPT vocabulary | varies |
| kanji | Kanji characters | varies |
| grammars | Japanese grammar | varies |

## Notes

- All essential verbs are seeded via `word_relationships_GPT.js`
- The trailing underscore (_) in `vocabulary_original` is intentional and matches sentence keys
- Words can have duplicate `vocabulary_original` values if they have different `p_tag` values
