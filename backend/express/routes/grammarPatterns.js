/**
 * Grammar Patterns Routes
 * 
 * API endpoints for detecting Japanese grammar patterns in text.
 * Consolidates multiple JLPT level queries into single efficient operation.
 * 
 * @module routes/grammarPatterns
 */

const express = require('express');
const router = express.Router();
const crypto = require('crypto');
const NodeCache = require('node-cache');

const {
  detectGrammarPatterns,
  getGrammarStatistics
} = require('../services/grammarPatterns');

// Cache configuration: 24 hour TTL, check every hour
const cache = new NodeCache({
  stdTTL: 86400, // 24 hours
  checkperiod: 3600, // Check every hour
  useClones: false // Better performance for immutable objects
});

/**
 * Generate cache key from request parameters
 * 
 * @param {string} text - Text to analyze
 * @param {Object} options - Configuration options
 * @returns {string} MD5 hash cache key
 */
function generateCacheKey(text, options) {
  const normalized = {
    text: text.trim(),
    levels: (options.levels || []).sort().join(','),
    includeExamples: options.includeExamples || false,
    maxResults: options.maxResults || 20
  };
  
  const dataString = JSON.stringify(normalized);
  return crypto.createHash('md5').update(dataString).digest('hex');
}

/**
 * POST /grammar-patterns
 * 
 * Detect grammar patterns in Japanese text across all or specified JLPT levels.
 * Replaces 5 separate API calls with single consolidated endpoint.
 * 
 * Request body:
 * {
 *   text: string (required, max 100,000 chars for full video subtitles),
 *   levels?: string[] (optional, default: all N5-N1),
 *   includeExamples?: boolean (optional, default: false),
 *   maxResults?: number (optional, default: 20, max: 100)
 * }
 * 
 * Response:
 * {
 *   patterns: [{
 *     title: string,
 *     short_explanation: string,
 *     long_explanation: string,
 *     formation: string,
 *     jlpt_level: string,
 *     matched_patterns: string[],
 *     examples?: array (if includeExamples=true)
 *   }],
 *   statistics: {
 *     totalDetected: number,
 *     returned: number,
 *     levelsSearched: string[],
 *     grammarPointsChecked: number
 *   },
 *   processingTime: number,
 *   cached: boolean
 * }
 */
router.post('/grammar-patterns', async (req, res) => {
  try {
    const { text, timedSubtitles, levels, includeExamples, maxResults } = req.body;

    // Determine input type: either plain text string or timed subtitles array
    const inputForLog = timedSubtitles 
      ? { type: 'timedSubtitles', count: timedSubtitles.length }
      : { type: 'text', length: text?.length };

    // Log incoming request for debugging
    console.log('[GrammarPatterns] Incoming request:', {
      input: inputForLog,
      levels,
      includeExamples,
      maxResults
    });

    // Validation: either text string OR timedSubtitles array required
    if (!text && !timedSubtitles) {
      console.error('[GrammarPatterns] Validation error: neither text nor timedSubtitles provided');
      return res.status(400).json({
        error: 'Either text (string) or timedSubtitles (array) is required'
      });
    }

    if (text && typeof text !== 'string') {
      console.error('[GrammarPatterns] Validation error: text is not a valid string');
      return res.status(400).json({
        error: 'text must be a string'
      });
    }

    if (timedSubtitles && !Array.isArray(timedSubtitles)) {
      console.error('[GrammarPatterns] Validation error: timedSubtitles is not an array');
      return res.status(400).json({
        error: 'timedSubtitles must be an array of {text, offset, duration} objects'
      });
    }

    if (text && text.trim().length === 0) {
      console.error('[GrammarPatterns] Validation error: text is empty after trimming');
      return res.status(400).json({
        error: 'text cannot be empty'
      });
    }

    // Increased limit for full video subtitles (typically 5000-50000 characters)
    if (text && text.length > 100000) {
      return res.status(400).json({
        error: 'text must be 100,000 characters or less'
      });
    }

    if (levels && (!Array.isArray(levels) || levels.length === 0)) {
      return res.status(400).json({
        error: 'levels must be a non-empty array if provided'
      });
    }

    const validLevels = ['JLPT_N5', 'JLPT_N4', 'JLPT_N3', 'JLPT_N2', 'JLPT_N1'];
    if (levels && !levels.every(l => validLevels.includes(l))) {
      return res.status(400).json({
        error: `levels must be one or more of: ${validLevels.join(', ')}`
      });
    }

    if (maxResults !== undefined && (typeof maxResults !== 'number' || maxResults < 1 || maxResults > 100)) {
      return res.status(400).json({
        error: 'maxResults must be a number between 1 and 100'
      });
    }

    // Check cache
    const options = { 
      levels, 
      includeExamples, 
      maxResults,
      includeTimestamps: !!timedSubtitles // Enable timestamp extraction when timedSubtitles provided
    };
    
    const cacheInput = text || JSON.stringify(timedSubtitles);
    const cacheKey = generateCacheKey(cacheInput, options);
    const cachedResult = cache.get(cacheKey);

    if (cachedResult) {
      console.log(`[GrammarPatterns] Cache HIT for key: ${cacheKey}`);
      return res.json({
        ...cachedResult,
        cached: true
      });
    }

    console.log(`[GrammarPatterns] Cache MISS for key: ${cacheKey}`);

    // Detect grammar patterns - pass either text or timedSubtitles
    const inputData = timedSubtitles || text;
    const result = await detectGrammarPatterns(inputData, options);

    // Cache the result
    cache.set(cacheKey, {
      patterns: result.patterns,
      statistics: result.statistics,
      processingTime: result.processingTime
    });

    res.json({
      ...result,
      cached: false
    });
  } catch (error) {
    console.error('[GrammarPatterns] Error:', error);
    res.status(500).json({
      error: 'Failed to detect grammar patterns',
      message: error.message
    });
  }
});

/**
 * GET /grammar-patterns/stats
 * 
 * Get statistics about available grammar patterns and cache performance
 * 
 * Response:
 * {
 *   grammar: {
 *     byLevel: { JLPT_N5: number, ... },
 *     total: number
 *   },
 *   cache: {
 *     keys: number,
 *     hits: number,
 *     misses: number,
 *     hitRate: string,
 *     memory: { ksize: number, vsize: number }
 *   }
 * }
 */
router.get('/grammar-patterns/stats', async (req, res) => {
  try {
    const grammarStats = await getGrammarStatistics();
    const cacheStats = cache.getStats();
    
    res.json({
      grammar: grammarStats,
      cache: {
        keys: cacheStats.keys,
        hits: cacheStats.hits,
        misses: cacheStats.misses,
        hitRate: cacheStats.keys > 0 
          ? ((cacheStats.hits / (cacheStats.hits + cacheStats.misses)) * 100).toFixed(2) + '%'
          : '0.00%',
        memory: {
          ksize: cacheStats.ksize,
          vsize: cacheStats.vsize
        }
      }
    });
  } catch (error) {
    console.error('[GrammarPatterns] Stats error:', error);
    res.status(500).json({
      error: 'Failed to get statistics',
      message: error.message
    });
  }
});

/**
 * DELETE /grammar-patterns/cache
 * 
 * Clear all cached grammar pattern results
 * Admin/debug endpoint
 * 
 * Response:
 * {
 *   message: string,
 *   clearedKeys: number
 * }
 */
router.delete('/grammar-patterns/cache', (req, res) => {
  try {
    const stats = cache.getStats();
    const keyCount = stats.keys;
    cache.flushAll();
    
    console.log(`[GrammarPatterns] Cache cleared: ${keyCount} keys removed`);
    
    res.json({
      message: 'Grammar patterns cache cleared successfully',
      clearedKeys: keyCount
    });
  } catch (error) {
    console.error('[GrammarPatterns] Cache clear error:', error);
    res.status(500).json({
      error: 'Failed to clear cache',
      message: error.message
    });
  }
});

module.exports = router;
