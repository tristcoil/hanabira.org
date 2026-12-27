/**
 * Temporal Distribution Service
 * 
 * Calculates word frequency distribution across time segments for heatmap visualization.
 * Takes MeCab-parsed data with subtitle timestamps and divides into time bins.
 * 
 * @module services/temporalDistribution
 */

const { COMMON_WORDS } = require('../constants/japanese');

/**
 * Calculate temporal distribution of words across video timeline
 * 
 * @param {Array<Array<Object>>} parsedData - MeCab parsed sentences (array of arrays)
 * @param {Array<Object>} subtitles - Subtitle objects with text, offset, duration
 * @param {Object} options - Configuration options
 * @param {boolean} options.filterCommon - Filter out common Japanese words (default: true)
 * @param {number} options.topN - Return top N most frequent words (default: 20, max: 100)
 * @param {number} options.numSegments - Number of time segments to divide video into (default: 10, max: 20)
 * @returns {Object} Distribution data with bars, segments, and statistics
 */
function calculateTemporalDistribution(parsedData, subtitles, options = {}) {
  const startTime = Date.now();
  
  // Validate inputs
  if (!Array.isArray(parsedData) || parsedData.length === 0) {
    throw new Error('parsedData must be a non-empty array');
  }
  if (!Array.isArray(subtitles) || subtitles.length === 0) {
    throw new Error('subtitles must be a non-empty array');
  }

  // Parse options with defaults
  const filterCommon = options.filterCommon !== false; // default true
  const topN = Math.min(Math.max(options.topN || 20, 1), 100);
  const numSegments = Math.min(Math.max(options.numSegments || 10, 5), 20);

  // Calculate video duration
  const videoDuration = Math.max(...subtitles.map(s => (s.offset || 0) + (s.duration || 0)));
  const segmentDuration = videoDuration / numSegments;

  // Map words to frequencies, timestamps, and contexts
  const wordFrequency = new Map();
  const wordTimestamps = new Map();
  const wordContexts = new Map();

  // Process each parsed sentence
  parsedData.forEach((sentence, sentenceIndex) => {
    // Match with corresponding subtitle (use index or fallback)
    const subtitle = subtitles[sentenceIndex] || subtitles[0];
    
    if (!Array.isArray(sentence)) return;

    sentence.forEach((word) => {
      // Use dictionary form (base form) for better grouping
      const wordForm = word.dictionary || word.word;
      
      if (!wordForm || wordForm === 'EOS') return;
      
      // Skip punctuation
      if (wordForm === '。' || wordForm === '、' || wordForm === '？' || wordForm === '！') return;
      
      // Skip symbols based on POS tag
      const pos = word.pos || '';
      if (pos.includes('記号')) return;
      
      // Apply common words filter if enabled
      if (filterCommon && COMMON_WORDS.has(wordForm)) return;
      
      // Increment frequency
      wordFrequency.set(wordForm, (wordFrequency.get(wordForm) || 0) + 1);
      
      // Store timestamp
      const timestamps = wordTimestamps.get(wordForm) || [];
      timestamps.push(subtitle.offset || 0);
      wordTimestamps.set(wordForm, timestamps);
      
      // Store context (unique subtitle texts)
      const contexts = wordContexts.get(wordForm) || [];
      if (!contexts.includes(subtitle.text)) {
        contexts.push(subtitle.text);
      }
      wordContexts.set(wordForm, contexts);
    });
  });

  // Get top N most frequent words
  const topWords = Array.from(wordFrequency.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN);

  if (topWords.length === 0) {
    return {
      bars: [],
      statistics: {
        videoDuration,
        numSegments,
        segmentDuration,
        maxFrequency: 0,
        totalWords: 0,
        uniqueWords: 0,
        topN: 0
      },
      processingTime: Date.now() - startTime
    };
  }

  // Build bar data with time segments
  const bars = topWords.map(([word, frequency], index) => {
    const timestamps = wordTimestamps.get(word) || [];
    
    // Count occurrences in each time segment
    const segments = Array(numSegments).fill(0);
    timestamps.forEach(ts => {
      const segmentIndex = Math.min(
        Math.floor(ts / segmentDuration),
        numSegments - 1
      );
      segments[segmentIndex]++;
    });
    
    // Find peak segment (highest occurrence)
    const maxSegmentCount = Math.max(...segments);
    const peakSegment = segments.indexOf(maxSegmentCount);
    
    return {
      word,
      frequency,
      segments,
      peakSegment,
      colorIndex: index % 8, // 8 colors in rotation
      contexts: wordContexts.get(word) || []
    };
  });

  // Calculate statistics
  const totalWords = Array.from(wordFrequency.values()).reduce((sum, count) => sum + count, 0);
  const uniqueWords = wordFrequency.size;
  const maxFrequency = topWords[0]?.[1] || 0;

  return {
    bars,
    statistics: {
      videoDuration,
      numSegments,
      segmentDuration,
      maxFrequency,
      totalWords,
      uniqueWords,
      topN: bars.length,
      filterApplied: filterCommon,
      commonWordsRemoved: filterCommon ? calculateCommonWordsRemoved(parsedData) : 0
    },
    processingTime: Date.now() - startTime
  };
}

/**
 * Calculate how many common words were filtered out
 * 
 * @param {Array<Array<Object>>} parsedData - MeCab parsed sentences
 * @returns {number} Count of common words found
 */
function calculateCommonWordsRemoved(parsedData) {
  let count = 0;
  
  parsedData.forEach((sentence) => {
    if (!Array.isArray(sentence)) return;
    
    sentence.forEach((word) => {
      const wordForm = word.dictionary || word.word;
      if (wordForm && COMMON_WORDS.has(wordForm)) {
        count++;
      }
    });
  });
  
  return count;
}

/**
 * Get simplified word timeline (just frequencies, no segments)
 * Useful for quick analysis without full temporal distribution
 * 
 * @param {Array<Array<Object>>} parsedData - MeCab parsed sentences
 * @param {Object} options - Configuration options
 * @returns {Array<Object>} Array of {word, frequency} objects
 */
function getWordTimeline(parsedData, options = {}) {
  const filterCommon = options.filterCommon !== false;
  const topN = Math.min(Math.max(options.topN || 20, 1), 100);

  const wordFrequency = new Map();

  parsedData.forEach((sentence) => {
    if (!Array.isArray(sentence)) return;

    sentence.forEach((word) => {
      const wordForm = word.dictionary || word.word;
      
      if (!wordForm || wordForm === 'EOS') return;
      if (wordForm === '。' || wordForm === '、' || wordForm === '？' || wordForm === '！') return;
      
      const pos = word.pos || '';
      if (pos.includes('記号')) return;
      
      if (filterCommon && COMMON_WORDS.has(wordForm)) return;
      
      wordFrequency.set(wordForm, (wordFrequency.get(wordForm) || 0) + 1);
    });
  });

  return Array.from(wordFrequency.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, frequency]) => ({ word, frequency }));
}

/**
 * Calculate word occurrences in specific time window
 * 
 * @param {Array<Array<Object>>} parsedData - MeCab parsed sentences
 * @param {Array<Object>} subtitles - Subtitle objects
 * @param {number} startTime - Window start time (seconds)
 * @param {number} endTime - Window end time (seconds)
 * @param {Object} options - Configuration options
 * @returns {Array<Object>} Word frequencies in time window
 */
function getWordOccurrencesInWindow(parsedData, subtitles, startTime, endTime, options = {}) {
  const filterCommon = options.filterCommon !== false;
  const topN = Math.min(Math.max(options.topN || 20, 1), 100);

  const wordFrequency = new Map();

  parsedData.forEach((sentence, sentenceIndex) => {
    const subtitle = subtitles[sentenceIndex] || subtitles[0];
    const subtitleTime = subtitle.offset || 0;
    
    // Skip if subtitle is outside time window
    if (subtitleTime < startTime || subtitleTime > endTime) return;
    
    if (!Array.isArray(sentence)) return;

    sentence.forEach((word) => {
      const wordForm = word.dictionary || word.word;
      
      if (!wordForm || wordForm === 'EOS') return;
      if (wordForm === '。' || wordForm === '、' || wordForm === '？' || wordForm === '！') return;
      
      const pos = word.pos || '';
      if (pos.includes('記号')) return;
      
      if (filterCommon && COMMON_WORDS.has(wordForm)) return;
      
      wordFrequency.set(wordForm, (wordFrequency.get(wordForm) || 0) + 1);
    });
  });

  return Array.from(wordFrequency.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN)
    .map(([word, frequency]) => ({ word, frequency }));
}

module.exports = {
  calculateTemporalDistribution,
  getWordTimeline,
  getWordOccurrencesInWindow
};
