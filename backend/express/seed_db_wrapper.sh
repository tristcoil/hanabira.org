#!/bin/bash

# shell wrapper around DB seeder scripts
# Seeds all vocabulary (including essential verbs and suru verbs), 
# sentences, and creates word-sentence relationships

#mongod --dbpath /var/lib/mongodb --bind_ip_all --fork --logpath /var/log/mongodb/mongod.log 

echo "====================================="
echo "Starting database seeding process..."
echo "====================================="

# Step 1: Drop problematic unique indexes if they exist
echo ""
echo "[1/6] Checking and dropping problematic unique indexes..."
node -e "const mongoose = require('mongoose'); mongoose.connect('mongodb://localhost:27017/zenRelationshipsAutomated').then(async () => { try { await mongoose.connection.db.collection('words').dropIndex('vocabulary_original_1'); console.log('✓ Dropped unique index on vocabulary_original'); } catch(e) { if (e.code === 27) { console.log('✓ vocabulary_original index does not exist (OK)'); } else { console.log('⚠ Error:', e.message); } } try { await mongoose.connection.db.collection('sentences').dropIndex('sentence_original_1'); console.log('✓ Dropped unique index on sentence_original'); } catch(e) { if (e.code === 27) { console.log('✓ sentence_original index does not exist (OK)'); } else { console.log('⚠ Error:', e.message); } } mongoose.connection.close(); });" 2>/dev/null

sleep 2

# Step 2: Seed words, sentences and create relationships
# This includes essential_600_verbs and suru_essential_600_verbs
echo ""
echo "[2/6] Seeding words (including essential & suru verbs) + sentences + relationships..."
node ./seeding_scripts/word_relationships_GPT.js 
sleep 2

# Step 3: Seed JLPT vocabulary from Tanos
echo ""
echo "[3/6] Seeding JLPT vocabulary (Tanos)..."
node ./seeding_scripts/seed_tanos_vocab_to_db.js
sleep 2

# Step 3b: Seed monolingual JP definitions for Tanos vocabulary (vocab quiz)
echo ""
echo "[3b/6] Seeding vocabulary definitions (vocab quiz)..."
node ./seeding_scripts/seed_vocab_definitions_to_db.js
sleep 2

# Step 3c: Seed cloze example sentences for Tanos vocabulary (vocab quiz)
echo ""
echo "[3c/6] Seeding vocabulary example sentences (vocab quiz)..."
node ./seeding_scripts/seed_vocab_examples_to_db.js
sleep 2

# Step 4: Seed grammar patterns
echo ""
echo "[4/6] Seeding Japanese grammar patterns..."
node ./seeding_scripts/seed_grammar_to_db.js 
sleep 2 

# Step 5: Seed kanji
echo ""
echo "[5/6] Seeding kanji..."
node ./seeding_scripts/seed_kanji_to_db.js 
sleep 2 

# Step 6: Seed Japanese readings
echo ""
echo "[6/6] Seeding Japanese readings..."
node ./seeding_scripts/seed_reading_to_db.js 
sleep 2 

echo ""
echo "====================================="
echo "Database seeding completed!"
echo "====================================="
echo ""
# A dev server on :8000 already serves the reseeded data (all queries hit
# mongo per request) - starting a second one would just crash with EADDRINUSE.
if ss -tln 2>/dev/null | grep -q ':8000 '; then
  echo "Express is already running on port 8000 - it now serves the reseeded data."
  echo "Restart it manually only if you need a fresh process."
  exit 0
fi
echo "Starting Express server..."
node ./my_server.js

exit 0