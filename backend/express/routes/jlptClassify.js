/**
 * JLPT Classification Routes
 * Enhanced JLPT level classification with statistics and analysis
 */

const express = require('express');
const router = express.Router();
const NodeCache = require('node-cache');
const crypto = require('crypto');
const { classifyJLPT } = require('../services/jlptClassification');

// Cache JLPT classifications for 24 hours
const jlptCache = new NodeCache({ 
  stdTTL: 86400,      // 24 hours
  checkperiod: 3600,   // Check for expired keys every hour
  useClones: false     // Don't clone data (better performance)
});

/**
 * POST /e-api/v1/jlpt-classify
 * Classify words by JLPT level with comprehensive statistics
 * 
 * Request Body:
 * {
 *   words: string[],              // Required: Array of dictionary-form words
 *   includeStats?: boolean,       // Optional: Include statistics (default: true)
 *   includeWordList?: boolean     // Optional: Group words by level (default: false)
 * }
 * 
 * Response:
 * {
 *   levels: { JLPT_N5: 10, JLPT_N4: 5, ... },
 *   percentages: { n5: 45.5, n4: 22.7, ... },
 *   difficulty: { level: 'Intermediate', score: 65, description: '...' },
 *   comprehensionScore: 72,
 *   jlpt_levels: { word1: 'JLPT_N5', word2: 'JLPT_N3', ... },
 *   wordsByLevel?: { JLPT_N5: [...], JLPT_N4: [...], ... },
 *   metadata: { totalWords: 22, uniqueWords: 22, ... }
 * }
 */
router.post('/jlpt-classify', async (req, res) => {
  const startTime = Date.now();
  
  try {
    const {
      words,
      includeStats = true,
      includeWordList = false
    } = req.body;

    // Validation
    if (!Array.isArray(words) || words.length === 0) {
      return res.status(400).json({ 
        error: 'Invalid request format',
        message: 'Expected: { words: string[] } with at least one word'
      });
    }

    // Create cache key from sorted word list (hash for efficiency)
    const wordHash = crypto
      .createHash('md5')
      .update(words.sort().join(','))
      .digest('hex');
    const cacheKey = `jlpt-classify:${wordHash}:${includeStats}:${includeWordList}`;

    // Check cache
    const cached = jlptCache.get(cacheKey);
    if (cached) {
      console.log(`[JLPTClassify] Cache hit for ${words.length} words (${Date.now() - startTime}ms)`);
      return res.json({
        ...cached,
        cached: true,
        processingTime: Date.now() - startTime
      });
    }

    console.log(`[JLPTClassify] Cache miss - processing ${words.length} words`);

    // Classify words
    const result = await classifyJLPT(words, { includeStats, includeWordList });

    const processingTime = Date.now() - startTime;

    // Add metadata
    const response = {
      ...result,
      cached: false,
      processingTime
    };

    // Cache the result
    jlptCache.set(cacheKey, response);

    console.log(`[JLPTClassify] Completed in ${processingTime}ms`);

    res.json(response);

  } catch (error) {
    const processingTime = Date.now() - startTime;
    console.error(`[JLPTClassify] Error after ${processingTime}ms:`, error.message);
    
    if (error.message.includes('Too many words')) {
      return res.status(400).json({ 
        error: 'Request too large',
        message: error.message,
        processingTime
      });
    }

    res.status(500).json({ 
      error: 'Classification failed', 
      message: error.message,
      processingTime
    });
  }
});

/**
 * GET /e-api/v1/jlpt-classify/stats
 * Get cache statistics
 */
router.get('/jlpt-classify/stats', (req, res) => {
  const stats = jlptCache.getStats();
  res.json({
    cache: {
      keys: stats.keys,
      hits: stats.hits,
      misses: stats.misses,
      hitRate: stats.hits > 0 ? (stats.hits / (stats.hits + stats.misses) * 100).toFixed(2) + '%' : '0%'
    }
  });
});

/**
 * DELETE /e-api/v1/jlpt-classify/cache
 * Clear cache (admin endpoint)
 */
router.delete('/jlpt-classify/cache', (req, res) => {
  const keysDeleted = jlptCache.keys().length;
  jlptCache.flushAll();
  console.log(`[JLPTClassify] Cache cleared: ${keysDeleted} keys deleted`);
  res.json({ 
    message: 'Cache cleared',
    keysDeleted
  });
});

module.exports = router;
