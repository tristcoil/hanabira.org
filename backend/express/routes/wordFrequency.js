/**
 * Word Frequency Analysis Routes
 * Calculate word frequency statistics with optional JLPT enrichment
 */

const express = require('express');
const router = express.Router();
const NodeCache = require('node-cache');
const crypto = require('crypto');
const { calculateWordFrequency } = require('../services/wordFrequency');
const { classifyJLPT } = require('../services/jlptClassification');

// Cache word frequency results for 24 hours
const frequencyCache = new NodeCache({ 
  stdTTL: 86400,       // 24 hours
  checkperiod: 3600,   // Check for expired keys every hour
  useClones: false     // Don't clone data (better performance)
});

/**
 * POST /e-api/v1/word-frequency
 * Calculate word frequency statistics
 * 
 * Request Body:
 * {
 *   words: string[],              // Required: Array of dictionary-form words
 *   filterCommon?: boolean,       // Optional: Remove common words (default: true)
 *   topN?: number,                // Optional: Return top N words (default: 100)
 *   includeJlpt?: boolean         // Optional: Include JLPT levels (default: false)
 * }
 * 
 * Response:
 * {
 *   frequencies: [{word, count, percentage, jlptLevel?}],
 *   statistics: {totalWords, uniqueWords, uniqueFiltered, commonWordsRemoved, averageFrequency, mostFrequent},
 *   filterApplied: boolean,
 *   topN: number,
 *   cached: boolean,
 *   processingTime: number
 * }
 */
router.post('/word-frequency', async (req, res) => {
  const startTime = Date.now();

  try {
    const {
      words,
      filterCommon = true,
      topN = 100,
      includeJlpt = false
    } = req.body;

    // Validation
    if (!Array.isArray(words) || words.length === 0) {
      return res.status(400).json({ 
        error: 'Invalid request format',
        message: 'Expected: { words: string[] } with at least one word'
      });
    }

    if (words.length > 50000) {
      return res.status(400).json({
        error: 'Request too large',
        message: 'Maximum 50,000 words allowed per request'
      });
    }

    if (topN < 1 || topN > 1000) {
      return res.status(400).json({
        error: 'Invalid topN value',
        message: 'topN must be between 1 and 1000'
      });
    }

    // Create cache key from sorted word list (hash for efficiency)
    const wordHash = crypto
      .createHash('md5')
      .update(words.sort().join(','))
      .digest('hex');
    const cacheKey = `word-freq:${wordHash}:${filterCommon}:${topN}:${includeJlpt}`;

    // Check cache
    const cached = frequencyCache.get(cacheKey);
    if (cached) {
      console.log(`[WordFrequency] Cache hit for ${words.length} words (${Date.now() - startTime}ms)`);
      return res.json({
        ...cached,
        cached: true,
        processingTime: Date.now() - startTime
      });
    }

    console.log(`[WordFrequency] Cache miss - processing ${words.length} words`);

    // Get JLPT levels if requested
    let jlptLevels = null;
    if (includeJlpt) {
      const jlptResult = await classifyJLPT(words, { 
        includeStats: false,
        includeWordList: false 
      });
      jlptLevels = jlptResult.jlpt_levels;
    }

    // Calculate frequencies
    const result = await calculateWordFrequency(words, {
      filterCommon,
      topN,
      includeJlpt,
      jlptLevels
    });

    // Cache the result
    frequencyCache.set(cacheKey, result);

    const processingTime = Date.now() - startTime;
    console.log(`[WordFrequency] Processed ${words.length} words in ${processingTime}ms`);

    res.json({
      ...result,
      cached: false,
      processingTime
    });

  } catch (error) {
    console.error('[WordFrequency] Error:', error);
    res.status(500).json({ 
      error: 'Internal server error',
      message: error.message 
    });
  }
});

/**
 * GET /e-api/v1/word-frequency/stats
 * Get cache statistics
 */
router.get('/word-frequency/stats', (req, res) => {
  const stats = frequencyCache.getStats();
  res.json({
    cache: {
      keys: stats.keys,
      hits: stats.hits,
      misses: stats.misses,
      hitRate: stats.hits + stats.misses > 0 
        ? `${((stats.hits / (stats.hits + stats.misses)) * 100).toFixed(2)}%`
        : '0%'
    }
  });
});

/**
 * DELETE /e-api/v1/word-frequency/cache
 * Clear cache (admin endpoint)
 */
router.delete('/word-frequency/cache', (req, res) => {
  const keysDeleted = frequencyCache.keys().length;
  frequencyCache.flushAll();
  console.log(`[WordFrequency] Cache cleared: ${keysDeleted} keys deleted`);
  res.json({ 
    message: 'Cache cleared',
    keysDeleted
  });
});

module.exports = router;
