/**
 * Temporal Distribution Routes
 * 
 * API endpoints for calculating word frequency distribution across video timeline.
 * Used by WordHeatmap component for visualization.
 * 
 * @module routes/temporalDistribution
 */

const express = require('express');
const router = express.Router();
const NodeCache = require('node-cache');
const crypto = require('crypto');
const {
  calculateTemporalDistribution,
  getWordTimeline,
  getWordOccurrencesInWindow
} = require('../services/temporalDistribution');

// Initialize cache with 24 hour TTL and hourly cleanup
const cache = new NodeCache({
  stdTTL: 86400, // 24 hours
  checkperiod: 3600, // Check for expired keys every hour
  useClones: false // Better performance, don't clone cached objects
});

// Track cache statistics
let cacheHits = 0;
let cacheMisses = 0;

/**
 * POST /temporal-distribution
 * 
 * Calculate temporal word distribution for heatmap visualization
 * 
 * Request body:
 * {
 *   parsedData: Array<Array<Object>>,  // MeCab parsed sentences
 *   subtitles: Array<{text, offset, duration}>,
 *   filterCommon?: boolean,  // Filter common words (default: true)
 *   topN?: number,          // Top N words (default: 20, max: 100)
 *   numSegments?: number    // Time segments (default: 10, max: 20)
 * }
 */
router.post('/temporal-distribution', (req, res) => {
  try {
    const { parsedData, subtitles, filterCommon, topN, numSegments } = req.body;

    // Validation
    if (!parsedData || !Array.isArray(parsedData)) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'parsedData must be a non-empty array'
      });
    }

    if (!subtitles || !Array.isArray(subtitles)) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'subtitles must be a non-empty array'
      });
    }

    if (parsedData.length === 0) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'parsedData cannot be empty'
      });
    }

    if (subtitles.length === 0) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'subtitles cannot be empty'
      });
    }

    // Validate topN if provided
    if (topN !== undefined) {
      const topNNum = Number(topN);
      if (isNaN(topNNum) || topNNum < 1 || topNNum > 100) {
        return res.status(400).json({
          error: 'Invalid parameter',
          message: 'topN must be between 1 and 100'
        });
      }
    }

    // Validate numSegments if provided
    if (numSegments !== undefined) {
      const numSegmentsNum = Number(numSegments);
      if (isNaN(numSegmentsNum) || numSegmentsNum < 5 || numSegmentsNum > 20) {
        return res.status(400).json({
          error: 'Invalid parameter',
          message: 'numSegments must be between 5 and 20'
        });
      }
    }

    // Generate cache key from parsedData + subtitles + options
    // Use MD5 hash to keep key size reasonable
    const dataString = JSON.stringify({
      parsedData,
      subtitles,
      filterCommon: filterCommon !== false, // normalize
      topN: topN || 20,
      numSegments: numSegments || 10
    });
    
    const dataHash = crypto.createHash('md5').update(dataString).digest('hex');
    const cacheKey = `temporal-dist:${dataHash}`;

    // Check cache
    const cachedResult = cache.get(cacheKey);
    if (cachedResult) {
      cacheHits++;
      return res.json({
        ...cachedResult,
        cached: true,
        processingTime: 0
      });
    }

    // Cache miss - calculate distribution
    cacheMisses++;
    const startTime = Date.now();

    const result = calculateTemporalDistribution(parsedData, subtitles, {
      filterCommon,
      topN,
      numSegments
    });

    // Store in cache
    cache.set(cacheKey, result);

    return res.json({
      ...result,
      cached: false
    });

  } catch (error) {
    console.error('Error in temporal distribution endpoint:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error.message
    });
  }
});

/**
 * POST /temporal-distribution/timeline
 * 
 * Get simplified word timeline (no time segments, just frequencies)
 * Faster endpoint for quick analysis
 */
router.post('/temporal-distribution/timeline', (req, res) => {
  try {
    const { parsedData, filterCommon, topN } = req.body;

    if (!parsedData || !Array.isArray(parsedData) || parsedData.length === 0) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'parsedData must be a non-empty array'
      });
    }

    const result = getWordTimeline(parsedData, {
      filterCommon,
      topN
    });

    return res.json({
      words: result,
      totalWords: result.reduce((sum, item) => sum + item.frequency, 0),
      uniqueWords: result.length
    });

  } catch (error) {
    console.error('Error in timeline endpoint:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error.message
    });
  }
});

/**
 * POST /temporal-distribution/window
 * 
 * Get word occurrences in specific time window
 * Useful for analyzing specific video segments
 */
router.post('/temporal-distribution/window', (req, res) => {
  try {
    const { parsedData, subtitles, startTime, endTime, filterCommon, topN } = req.body;

    if (!parsedData || !Array.isArray(parsedData) || parsedData.length === 0) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'parsedData must be a non-empty array'
      });
    }

    if (!subtitles || !Array.isArray(subtitles) || subtitles.length === 0) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'subtitles must be a non-empty array'
      });
    }

    if (startTime === undefined || endTime === undefined) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'startTime and endTime are required'
      });
    }

    if (startTime < 0 || endTime <= startTime) {
      return res.status(400).json({
        error: 'Invalid request',
        message: 'Invalid time range'
      });
    }

    const result = getWordOccurrencesInWindow(parsedData, subtitles, startTime, endTime, {
      filterCommon,
      topN
    });

    return res.json({
      words: result,
      timeWindow: { startTime, endTime },
      totalWords: result.reduce((sum, item) => sum + item.frequency, 0),
      uniqueWords: result.length
    });

  } catch (error) {
    console.error('Error in window endpoint:', error);
    return res.status(500).json({
      error: 'Internal server error',
      message: error.message
    });
  }
});

/**
 * GET /temporal-distribution/stats
 * 
 * Get cache statistics
 */
router.get('/temporal-distribution/stats', (req, res) => {
  const stats = cache.getStats();
  
  return res.json({
    cache: {
      keys: stats.keys,
      hits: cacheHits,
      misses: cacheMisses,
      hitRate: cacheHits + cacheMisses > 0 
        ? ((cacheHits / (cacheHits + cacheMisses)) * 100).toFixed(2) + '%'
        : '0%'
    },
    memory: {
      ksize: stats.ksize,
      vsize: stats.vsize
    }
  });
});

/**
 * DELETE /temporal-distribution/cache
 * 
 * Clear all cached temporal distribution data
 * Admin endpoint for cache management
 */
router.delete('/temporal-distribution/cache', (req, res) => {
  const keysBefore = cache.keys().length;
  cache.flushAll();
  
  // Reset statistics
  cacheHits = 0;
  cacheMisses = 0;
  
  return res.json({
    message: 'Cache cleared successfully',
    keysCleared: keysBefore
  });
});

module.exports = router;
