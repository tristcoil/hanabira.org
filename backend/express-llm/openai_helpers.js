/**
 * OpenAI API Helper Functions
 * Contains helper functions for interacting with OpenAI's API
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { colors } = require('./utils');
const gptPrompts = require('./gpt_prompts');
const { buildCompletionOptions } = require('./model_config');

// Cache for API responses
const CACHE = {};
const CACHE_TTL = 60 * 60 * 1000; // 1 hour
const CACHE_MAX_SIZE = 2000; // Maximum number of entries in memory cache

// Constants
const MAX_PROMPT_LENGTH = 200;
const MAX_TRANSLATION_PROMPT_LENGTH = 8000;
const MAX_SENTENCE_PROMPT_LENGTH = 100;
// New: allow larger context for radicals/metadata
const MAX_MNEMONIC_PROMPT_LENGTH = 1500;
const MAX_READING_VOCAB_PROMPT_LENGTH = 1200;
// One batched call carries up to ~40 manga strings with their sentences.
const MAX_VOCAB_NOTES_PROMPT_LENGTH = 8000;

// OpenAI API reference (null when no API key is set)
let openai;
let RATE_LIMITS;
let vocabDir;
let vocabDirO1;

// Initialize module
function initialize(config, openaiInstance, rateLimits, dirs) {
  openai = openaiInstance;
  RATE_LIMITS = rateLimits;
  vocabDir = dirs.vocabDir;
  vocabDirO1 = dirs.vocabDirO1;
  
  // Log initialization info
  console.log(colors.green, "OpenAI Helpers module initialized with directories:");
  console.log(colors.blue, `- Primary cache (vocabDirO1): ${vocabDirO1}`);
  console.log(colors.blue, `- Secondary cache (vocabDir): ${vocabDir}`);
  
  // Ensure directories exist
  if (!fs.existsSync(vocabDir)) {
    console.log(colors.yellow, `Creating missing directory: ${vocabDir}`);
    try {
      fs.mkdirSync(vocabDir, { recursive: true });
    } catch (err) {
      console.error(colors.red, `Failed to create directory: ${err.message}`);
    }
  }
  
  if (!fs.existsSync(vocabDirO1)) {
    console.log(colors.yellow, `Creating missing directory: ${vocabDirO1}`);
    try {
      fs.mkdirSync(vocabDirO1, { recursive: true });
    } catch (err) {
      console.error(colors.red, `Failed to create directory: ${err.message}`);
    }
  }
  
  return {
    handleOpenAIRequest,
    getCacheKey,
    getCachedResponse,
    setCachedResponse,
    readCallCount,
    writeCallCount,
    incrementCallCount,
    isWithinCallLimit
  };
}

// Function to generate a cache key for storing/retrieving responses
const getCacheKey = (userPrompt, promptType) => {
  const hash = crypto
    .createHash("sha256")
    .update(userPrompt + promptType)
    .digest("hex");
  return `${promptType}-${hash}`;
};

// Get cached response if available and not expired
const getCachedResponse = (cacheKey) => {
  const cachedData = CACHE[cacheKey];
  if (cachedData && Date.now() - cachedData.timestamp < CACHE_TTL) {
    return cachedData.response;
  }
  return null;
};

// Store response in cache
const setCachedResponse = (cacheKey, response) => {
  // Evict oldest entries if cache exceeds max size
  const keys = Object.keys(CACHE);
  if (keys.length >= CACHE_MAX_SIZE) {
    // Remove the oldest 10% of entries
    const sorted = keys.sort((a, b) => (CACHE[a].timestamp || 0) - (CACHE[b].timestamp || 0));
    const toRemove = Math.max(1, Math.floor(CACHE_MAX_SIZE * 0.1));
    for (let i = 0; i < toRemove && i < sorted.length; i++) {
      delete CACHE[sorted[i]];
    }
  }
  CACHE[cacheKey] = {
    response,
    timestamp: Date.now(),
  };
};

// Sanitize a user prompt for safe use in file paths
// Returns a hash-based filename to prevent path traversal and special character issues
const sanitizeForFilename = (userPrompt) => {
  return crypto.createHash('sha256').update(userPrompt).digest('hex').substring(0, 48);
};

// In-memory call count with periodic persistence (avoids sync I/O on every request)
let _callCount = null; // lazy-loaded
let _callCountDate = null; // track the date for daily resets
let _callCountWriteLock = false; // prevent concurrent writes
const CALL_COUNT_FILE = path.join(__dirname, "callCount.json");
const CALL_COUNT_SAVE_INTERVAL = 30 * 1000; // Save every 30 seconds

// Load call count from disk (once on first access, and reset on new day)
const _loadCallCount = () => {
  const today = new Date().toISOString().slice(0, 10);
  if (_callCount !== null && _callCountDate === today) return;
  try {
    if (fs.existsSync(CALL_COUNT_FILE)) {
      const data = JSON.parse(fs.readFileSync(CALL_COUNT_FILE, "utf-8"));
      if (data && data.date === today) {
        _callCount = Number(data.count) || 0;
      } else {
        // New day - reset counter
        _callCount = 0;
      }
    } else {
      _callCount = 0;
    }
  } catch (error) {
    console.error("Error reading call count:", error);
    _callCount = 0;
  }
  _callCountDate = today;
};

// Read the current call count (from memory)
const readCallCount = () => {
  _loadCallCount();
  return _callCount;
};

// Write the current in-memory call count to disk
// Direct writeFileSync is safe here: Node.js is single-threaded and the write lock
// prevents concurrent calls. Atomic rename via tmp file fails with EBUSY on Docker
// overlay/bind-mounted volumes.
const writeCallCount = (count) => {
  _callCount = count;
  _callCountDate = new Date().toISOString().slice(0, 10);
  if (_callCountWriteLock) return;
  _callCountWriteLock = true;
  try {
    fs.writeFileSync(CALL_COUNT_FILE, JSON.stringify({ count, date: _callCountDate }));
  } catch (error) {
    console.error("Error writing call count:", error);
  } finally {
    _callCountWriteLock = false;
  }
};

// Increment the call count (in memory) and return the new value
const incrementCallCount = () => {
  _loadCallCount();
  _callCount += 1;
  return _callCount;
};

// Periodically persist call count to disk
setInterval(() => {
  if (_callCount !== null) {
    if (_callCountWriteLock) return;
    _callCountWriteLock = true;
    const today = new Date().toISOString().slice(0, 10);
    try {
      fs.writeFileSync(CALL_COUNT_FILE, JSON.stringify({ count: _callCount, date: today }));
    } catch (error) {
      console.error("Error persisting call count:", error);
    } finally {
      _callCountWriteLock = false;
    }
  }
}, CALL_COUNT_SAVE_INTERVAL);

// Check if we're within the call limit
const isWithinCallLimit = () => {
  const count = readCallCount();
  return count < RATE_LIMITS.OPENAI_API_CALL_LIMIT;
};

// Prompt types built on payload_structure - they must return strict JSON,
// so their OpenAI calls get response_format json_object
const HIERARCHICAL_PROMPT_TYPES = new Set([
  "verb-conjugation",
  "word-similarity",
  "synonyms",
  "antonyms",
  "hypernyms",
  "hyponyms",
  "collocations",
  "part-of-speech",
  "idioms-hierarchy",
  "pronounciation-similarity",
  "flashcard-verb-conjugation",
  "flashcard-synonyms",
  "flashcard-collocations",
  "vocab-notes",
]);

// Main function to handle OpenAI API requests with caching
const handleOpenAIRequest = async (
  userPrompt,
  promptType,
  model,
  forceRefresh = false,
  cacheOnly = false
) => {
  console.log("handleOpenAIRequest invoked");
  console.log(`Prompt Type: ${promptType}`);
  console.log(`Model: ${model}`);
  console.log(`User Prompt Length: ${userPrompt ? userPrompt.length : 0}`);

  // Select the appropriate prompt and max length based on prompt type
  let prompt, maxLength;
  
  switch (promptType) {
    case "grammar":
      prompt = gptPrompts.systemPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "translation":
      prompt = gptPrompts.translationPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "translation-to-english":
      prompt = gptPrompts.translationToEnglishPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "translation-to-czech":
      prompt = gptPrompts.translationToCzechPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "translation-sbs":
      prompt = gptPrompts.translationSbSPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "summary":
      prompt = gptPrompts.summaryPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "summary-in-english":
      prompt = gptPrompts.summaryInEnglishPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "key-phrases":
      prompt = gptPrompts.keyPhrasesPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "difficulty-level":
      prompt = gptPrompts.difficultyLevelPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "vocabulary-list":
      prompt = gptPrompts.vocabularyListPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "comprehension-questions":
      prompt = gptPrompts.comprehensionQuestionsPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "cultural-notes":
      prompt = gptPrompts.culturalNotesPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "speaking-style":
      prompt = gptPrompts.speakingStylePrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "sentiment":
      prompt = gptPrompts.sentimentPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "word-in-context":
      prompt = gptPrompts.wordInContextPrompt;
      // Payload = "Word: …\nSentence: …" - the sentence needs the same
      // budget the translation endpoints give it, not the 100-char
      // single-sentence cap (which the wrapper alone nearly exhausts).
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "parse-tree":
      prompt = gptPrompts.parseTreePrompt;
      maxLength = MAX_SENTENCE_PROMPT_LENGTH;
      break;
    case "parse-tree-english":
      prompt = gptPrompts.parseTreeEnglishPrompt;
      maxLength = MAX_SENTENCE_PROMPT_LENGTH;
      break;
    case "parse-tree-czech":
      prompt = gptPrompts.parseTreeCzechPrompt;
      maxLength = MAX_SENTENCE_PROMPT_LENGTH;
      break;
    case "verb-conjugation":
      prompt = gptPrompts.verbConjugationPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "flashcard-verb-conjugation":
      prompt = gptPrompts.flashcardVerbConjugationPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "word-similarity":
      prompt = gptPrompts.wordSimilarityPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "synonyms":
      prompt = gptPrompts.synonymsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "flashcard-synonyms":
      prompt = gptPrompts.flashcardSynonymsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "flashcard-collocations":
      prompt = gptPrompts.flashcardCollocationsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "antonyms":
      prompt = gptPrompts.antonymsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "hypernyms":
      prompt = gptPrompts.hypernymsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "hyponyms":
      prompt = gptPrompts.hyponymsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "collocations":
      prompt = gptPrompts.collocationsPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "part-of-speech":
      prompt = gptPrompts.partOfSpeechPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "idioms":
      prompt = gptPrompts.idiomsPrompt;
      maxLength = MAX_TRANSLATION_PROMPT_LENGTH;
      break;
    case "idioms-hierarchy":
      prompt = gptPrompts.idiomsHierarchyPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "pronounciation-similarity":
      prompt = gptPrompts.pronSimPrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "morphology":
      prompt = gptPrompts.morphologyPrompt;
      maxLength = MAX_SENTENCE_PROMPT_LENGTH;
      break;
    case "example-sentence":
    case "example-sentences":
      prompt = gptPrompts.exampleSentencePrompt;
      maxLength = MAX_PROMPT_LENGTH;
      break;
    case "kanji-mnemonic":
      prompt = gptPrompts.kanjiMnemonicPrompt;
      maxLength = MAX_MNEMONIC_PROMPT_LENGTH;
      break;
    case "kanji-reading-vocab":
      prompt = gptPrompts.kanjiReadingVocabPrompt;
      maxLength = MAX_READING_VOCAB_PROMPT_LENGTH;
      break;
    case "vocab-notes":
      prompt = gptPrompts.vocabNotesPrompt;
      maxLength = MAX_VOCAB_NOTES_PROMPT_LENGTH;
      break;
    default:
      prompt = gptPrompts.systemPrompt;
      maxLength = MAX_PROMPT_LENGTH;
  }
  
  console.log("Selected system prompt (first 100 chars):", prompt.substring(0, 100));
  console.log(`Maximum allowed userPrompt length: ${maxLength}`);

  // Basic checks
  if (!userPrompt || typeof userPrompt !== 'string') {
    throw new Error("No user prompt provided");
  }
  
  if (userPrompt.length > maxLength) {
    throw new Error(`User prompt exceeds maximum length of ${maxLength} characters`);
  }

  // Normalize prompt type for filename compatibility with old backend
  const filePromptType = (promptType === 'example-sentences') ? 'example-sentence' : promptType;

  // Precompute cache key & safe file paths (using hash to prevent path traversal)
  const cacheKey = getCacheKey(userPrompt, promptType);
  const safeFilename = sanitizeForFilename(userPrompt);
  const fileNameO1  = path.join(vocabDirO1, `${safeFilename}_${filePromptType}.json`);
  const fileNameOrg = path.join(vocabDir,  `${safeFilename}_${filePromptType}.json`);

  // Also check legacy filenames (raw userPrompt) for backward compatibility with existing cache
  const legacyFileNameO1  = path.join(vocabDirO1, `${userPrompt}_${filePromptType}.json`);
  const legacyFileNameOrg = path.join(vocabDir,  `${userPrompt}_${filePromptType}.json`);

  // Validate that resolved paths stay within the intended directories (defense in depth)
  const resolvedO1 = path.resolve(fileNameO1);
  const resolvedOrg = path.resolve(fileNameOrg);
  const resolvedDirO1 = path.resolve(vocabDirO1);
  const resolvedDirOrg = path.resolve(vocabDir);

  const isO1Safe = resolvedO1.startsWith(resolvedDirO1 + path.sep);
  const isOrgSafe = resolvedOrg.startsWith(resolvedDirOrg + path.sep);

  // Determine cache file path: prefer new safe names, fall back to legacy if they exist and are safe
  let cacheFilePath = null;
  if (isO1Safe && fs.existsSync(fileNameO1)) {
    cacheFilePath = fileNameO1;
  } else if (isOrgSafe && fs.existsSync(fileNameOrg)) {
    cacheFilePath = fileNameOrg;
  } else {
    // Check legacy paths only if they resolve within the safe directory
    const legacyResolvedO1 = path.resolve(legacyFileNameO1);
    const legacyResolvedOrg = path.resolve(legacyFileNameOrg);
    if (legacyResolvedO1.startsWith(resolvedDirO1 + path.sep) && fs.existsSync(legacyFileNameO1)) {
      cacheFilePath = legacyFileNameO1;
    } else if (legacyResolvedOrg.startsWith(resolvedDirOrg + path.sep) && fs.existsSync(legacyFileNameOrg)) {
      cacheFilePath = legacyFileNameOrg;
    }
  }
  // Default write path for new entries (always use safe filename)
  const writeCachePath = isO1Safe ? fileNameO1 : (isOrgSafe ? fileNameOrg : null);

  // Disk cache first (unless forceRefresh)
  if (!forceRefresh && cacheFilePath && fs.existsSync(cacheFilePath)) {
    console.log(`Loading response from disk cache: ${cacheFilePath}`);
    try {
      const data = fs.readFileSync(cacheFilePath, "utf8");
      const response = JSON.parse(data);
      // Mark as cached so middleware doesn't count it toward quota
      response.cached = true;
      // Also warm up memory cache
      setCachedResponse(cacheKey, response);
      return response;
    } catch (e) {
      console.error("Error reading disk cache:", e);
      // fall through
    }
  }

  // In-memory cache next (unless forceRefresh)
  if (!forceRefresh) {
    const mem = getCachedResponse(cacheKey);
    if (mem) {
      console.log("Returning in-memory cached response");
      // Mark as cached so middleware doesn't count it toward quota
      mem.cached = true;
      return mem;
    }
  }

  // Cache-only mode (free tier): a miss must not spend an OpenAI call
  if (cacheOnly) {
    const err = new Error("Not available in the pre-generated library");
    err.code = "CACHE_MISS";
    throw err;
  }

  if (!openai) {
    throw new Error('OpenAI API key missing. Set OPENAI_API_KEY in .env, then run: docker compose up -d');
  }

  // Check API call limit
  if (!isWithinCallLimit()) {
    throw new Error("OpenAI API call limit exceeded");
  }

  // Generate new response from OpenAI
  try {
    console.log("Calling OpenAI API...");
    const callCount = incrementCallCount();
    console.log(`OpenAI API call count: ${callCount}/${RATE_LIMITS.OPENAI_API_CALL_LIMIT}`);

    const completion = await openai.chat.completions.create({
      ...buildCompletionOptions(model, [
        { role: "system", content: prompt },
        { role: "user", content: userPrompt },
      ], HIERARCHICAL_PROMPT_TYPES.has(promptType) ? 8192 : undefined),
      // Hierarchical prompts feed JSON.parse on the frontend - force valid JSON
      ...(HIERARCHICAL_PROMPT_TYPES.has(promptType)
        ? { response_format: { type: "json_object" } }
        : {}),
    });

    console.log("OpenAI API response received");

    const choice = completion.choices[0];
    if (choice?.finish_reason === 'length' || choice?.message?.refusal || !choice?.message?.content?.trim()) {
      throw new Error('OpenAI returned an incomplete, refused, or empty response');
    }

    const response = {
      ...completion,
      model: model,
      cached: false,
      text: completion.choices[0].message.content,
    };

    // Update caches
    setCachedResponse(cacheKey, response);

    // Write to disk cache using safe path
    if (writeCachePath) {
      try {
        fs.writeFileSync(writeCachePath, JSON.stringify(response, null, 2), "utf8");
        console.log(`Wrote fresh cache to disk: ${writeCachePath}`);
      } catch (error) {
        console.error("Error writing cache file:", error);
      }
    }

    return response;
  } catch (error) {
    console.error("OpenAI API error:", error);
    throw new Error(`OpenAI API error: ${error.message}`);
  }
};

module.exports = { initialize, sanitizeForFilename };
