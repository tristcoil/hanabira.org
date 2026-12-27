/**
 * DeepL API Helper Functions
 * Contains helper functions for interacting with DeepL's translation API
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const axios = require('axios');

// Cache for translation responses (bounded)
const TRANSLATION_CACHE = {};
const CACHE_TTL = 60 * 60 * 1000; // 1 hour
const CACHE_MAX_SIZE = 1000; // Maximum number of cached translations

// DeepL API reference
let DEEPL_API_KEY;
let DEEPL_API_URL;
let RATE_LIMITS;
let translationDir;

// Initialize module
function initialize(config, rateLimits, dirs) {
  DEEPL_API_KEY = config.DEEPL_API_KEY;
  DEEPL_API_URL = config.DEEPL_API_URL || 'https://api-free.deepl.com/v2/translate';
  RATE_LIMITS = rateLimits;
  translationDir = dirs.translationDir;
  
  return {
    translateWithDeepL,
    getDeepLCacheKey,
    getCachedTranslation,
    setCachedTranslation,
    readDeepLCallCount,
    writeDeepLCallCount,
    incrementDeepLCallCount,
    isWithinDeepLCallLimit
  };
}

// Function to generate a cache key for storing/retrieving translations
const getDeepLCacheKey = (text, sourceLang, targetLang) => {
  const hash = crypto
    .createHash("sha256")
    .update(`${text}-${sourceLang}-${targetLang}`)
    .digest("hex");
  return `deepl-${hash}`;
};

// Get cached translation if available and not expired
const getCachedTranslation = (cacheKey) => {
  const cachedData = TRANSLATION_CACHE[cacheKey];
  if (cachedData && Date.now() - cachedData.timestamp < CACHE_TTL) {
    return cachedData.translation;
  }
  return null;
};

// Store translation in cache (with eviction when full)
const setCachedTranslation = (cacheKey, translation) => {
  const keys = Object.keys(TRANSLATION_CACHE);
  if (keys.length >= CACHE_MAX_SIZE) {
    // Evict oldest 10% of entries
    const sorted = keys.sort((a, b) => (TRANSLATION_CACHE[a].timestamp || 0) - (TRANSLATION_CACHE[b].timestamp || 0));
    const toRemove = Math.max(1, Math.floor(CACHE_MAX_SIZE * 0.1));
    for (let i = 0; i < toRemove && i < sorted.length; i++) {
      delete TRANSLATION_CACHE[sorted[i]];
    }
  }
  TRANSLATION_CACHE[cacheKey] = {
    translation,
    timestamp: Date.now(),
  };
};

// In-memory DeepL call count with periodic persistence (avoids sync I/O per request)
let _deeplCallCount = null; // lazy-loaded
let _deeplCallDate = null;  // track which day the count belongs to
const DEEPL_COUNT_FILE = path.join(__dirname, "deeplCallCount.json");
const DEEPL_COUNT_SAVE_INTERVAL = 30 * 1000; // persist every 30 seconds

const _getUtcDateKey = () => new Date().toISOString().slice(0, 10);

// Load from disk once on first access (or when date rolls over)
const _loadDeepLCallCount = () => {
  const today = _getUtcDateKey();
  if (_deeplCallCount !== null && _deeplCallDate === today) return;
  try {
    if (fs.existsSync(DEEPL_COUNT_FILE)) {
      const data = JSON.parse(fs.readFileSync(DEEPL_COUNT_FILE, "utf-8"));
      if (data && data.date === today) {
        _deeplCallCount = Number(data.count) || 0;
      } else {
        _deeplCallCount = 0; // new day → reset
      }
    } else {
      _deeplCallCount = 0;
    }
  } catch (error) {
    console.error("Error reading DeepL call count:", error);
    _deeplCallCount = 0;
  }
  _deeplCallDate = today;
};

// Read current count from memory
const readDeepLCallCount = () => {
  _loadDeepLCallCount();
  return _deeplCallCount;
};

// Write current in-memory count to disk. Written in place, like
// callCount.json: when the file is a single-file bind mount
// (./deeplCallCount.json:/app/deeplCallCount.json), and rename() onto a
// mount point fails with EBUSY every time, so a tmp+rename "atomic" write
// never persisted anything and logged a stack trace every 30s.
const writeDeepLCallCount = (count) => {
  _deeplCallCount = count;
  const today = _getUtcDateKey();
  _deeplCallDate = today;
  try {
    fs.writeFileSync(DEEPL_COUNT_FILE, JSON.stringify({ date: today, count }));
  } catch (error) {
    console.error("Error writing DeepL call count:", error);
  }
};

// Increment in memory and return the new value (no disk I/O)
const incrementDeepLCallCount = () => {
  _loadDeepLCallCount();
  _deeplCallCount += 1;
  return _deeplCallCount;
};

// Periodically persist to disk (in place - see writeDeepLCallCount)
setInterval(() => {
  if (_deeplCallCount !== null) {
    const today = _getUtcDateKey();
    try {
      fs.writeFileSync(DEEPL_COUNT_FILE, JSON.stringify({ date: today, count: _deeplCallCount }));
    } catch (error) {
      console.error("Error persisting DeepL call count:", error);
    }
  }
}, DEEPL_COUNT_SAVE_INTERVAL);

// Check if within limit
const isWithinDeepLCallLimit = () => {
  const limit = Number(RATE_LIMITS && RATE_LIMITS.DEEPL_API_CALL_LIMIT);
  if (!Number.isFinite(limit) || limit <= 0) return true;
  return readDeepLCallCount() < limit;
};

// Main function to handle DeepL API requests with caching
const translateWithDeepL = async (
  text,
  sourceLang,
  targetLang,
  forceRefresh = false
) => {
  console.log("translateWithDeepL invoked");
  console.log(`Source Language: ${sourceLang}`);
  console.log(`Target Language: ${targetLang}`);
  console.log(`Text Length: ${text ? text.length : 0}`);

  // Basic checks
  if (!text) {
    throw new Error("No text provided for translation");
  }
  
  if (text.length > 5000) {
    throw new Error("Text exceeds maximum length of 5000 characters for DeepL API");
  }

  // Precompute cache key & file paths (SHA-256 for new files)
  const cacheKey = getDeepLCacheKey(text, sourceLang, targetLang);
  const textHash = crypto.createHash('sha256').update(text).digest('hex');
  const fileName = path.join(
    translationDir,
    `${sourceLang}_${targetLang}_${textHash}.json`
  );
  // Check legacy MD5-based filename for backward compatibility
  const legacyFileName = path.join(
    translationDir,
    `${sourceLang}_${targetLang}_${crypto.createHash('md5').update(text).digest('hex')}.json`
  );

  // Check if we should use cached translation
  if (!forceRefresh) {
    // Check memory cache first
    const cachedTranslation = getCachedTranslation(cacheKey);
    if (cachedTranslation) {
      console.log("Using cached translation from memory");
      return cachedTranslation;
    }

    // Then check disk cache (SHA-256 filename first, then legacy MD5)
    const diskFile = fs.existsSync(fileName) ? fileName
      : fs.existsSync(legacyFileName) ? legacyFileName
      : null;
    if (diskFile) {
      try {
        console.log("Using cached translation from disk");
        const data = fs.readFileSync(diskFile, "utf-8");
        const translation = JSON.parse(data);
        
        // Update memory cache for faster access next time
        setCachedTranslation(cacheKey, translation);
        
        return translation;
      } catch (error) {
        console.error("Error reading translation cache file:", error);
        // Continue with API call if cache read fails
      }
    }
  } else {
    console.log("Force refresh requested, skipping translation cache check");
  }

  // Check if we're within API call limits
  if (!isWithinDeepLCallLimit()) {
    throw new Error("DeepL API call limit exceeded");
  }

  // Generate new translation from DeepL
  try {
    console.log("Calling DeepL API...");
    
    // Increment API call counter
  const callCount = incrementDeepLCallCount();
  const limit = Number(RATE_LIMITS && RATE_LIMITS.DEEPL_API_CALL_LIMIT);
  const limitLabel = Number.isFinite(limit) && limit > 0 ? limit : 'unlimited';
  console.log(`DeepL API call count: ${callCount}/${limitLabel}`);

    // Convert source and target languages to DeepL format if needed
  const deeplSourceLang = convertToDeepLLanguageCode(sourceLang);
    const deeplTargetLang = convertToDeepLLanguageCode(targetLang);

    // Make the API call
    const response = await axios.post(
      DEEPL_API_URL,
      {
        text: [text],
        source_lang: deeplSourceLang,
        target_lang: deeplTargetLang,
      },
      {
        headers: {
          Authorization: `DeepL-Auth-Key ${DEEPL_API_KEY}`,
          "Content-Type": "application/json",
        },
      }
    );

    console.log("DeepL API response received");

    // Extract and format the translation
    const translation = {
      text: response.data.translations[0].text,
      source_lang: sourceLang,
      target_lang: targetLang,
      cached: false,
    };

    // Save to cache
    setCachedTranslation(cacheKey, translation);

    // Save to disk cache
    try {
      fs.writeFileSync(fileName, JSON.stringify(translation));
      console.log(`Cached translation saved to ${fileName}`);
    } catch (error) {
      console.error("Error writing translation cache file:", error);
      // Continue even if cache write fails
    }

    return translation;
  } catch (error) {
  console.error("DeepL API error:", error);
  // Add remaining estimate if we know limit
  const limit = Number(RATE_LIMITS && RATE_LIMITS.DEEPL_API_CALL_LIMIT);
  const count = readDeepLCallCount();
  const remaining = Number.isFinite(limit) && limit > 0 ? Math.max(0, limit - count) : undefined;
  const base = `DeepL API error: ${error.response?.data?.message || error.message}`;
  throw new Error(remaining === undefined ? base : `${base} (remaining today: ${remaining})`);
  }
};

// Helper function to convert ISO language codes to DeepL format
const convertToDeepLLanguageCode = (langCode) => {
  const mapping = {
    'en': 'EN', // English
    'de': 'DE', // German
    'fr': 'FR', // French
    'es': 'ES', // Spanish
    'it': 'IT', // Italian
    'ja': 'JA', // Japanese
    'zh': 'ZH', // Chinese
    'pt': 'PT', // Portuguese
    'ru': 'RU', // Russian
    'nl': 'NL', // Dutch
    'pl': 'PL', // Polish
    'sv': 'SV', // Swedish
    'fi': 'FI', // Finnish
    'tr': 'TR', // Turkish
    'bg': 'BG', // Bulgarian
    'cs': 'CS', // Czech
    'da': 'DA', // Danish
    'et': 'ET', // Estonian
    'el': 'EL', // Greek
    'hu': 'HU', // Hungarian
    'lt': 'LT', // Lithuanian
    'lv': 'LV', // Latvian
    'ro': 'RO', // Romanian
    'sk': 'SK', // Slovak
    'sl': 'SL', // Slovenian
    // For English variants, DeepL accepts these specific codes
    'en-us': 'EN-US',
    'en-gb': 'EN-GB',
    'pt-br': 'PT-BR',
    'pt-pt': 'PT-PT',
  };
  
  return mapping[langCode.toLowerCase()] || langCode.toUpperCase();
};

module.exports = { initialize };
