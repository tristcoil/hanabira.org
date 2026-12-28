/**
 * Word Frequency Analysis Service
 * Calculates word frequency statistics with optional filtering and JLPT enrichment
 */

const { COMMON_WORDS } = require('../constants/japanese');

/**
 * Calculate word frequencies from word array
 * @param {string[]} words - Array of dictionary-form words
 * @param {Object} options - Configuration options
 * @param {boolean} options.filterCommon - Remove common words (default: true)
 * @param {number} options.topN - Return top N words (default: 100)
 * @param {boolean} options.includeJlpt - Include JLPT levels (default: false)
 * @param {Object} options.jlptLevels - Pre-calculated JLPT levels (optional)
 * @returns {Promise<Object>} Frequency analysis results
 */
async function calculateWordFrequency(words, options = {}) {
  const {
    filterCommon = true,
    topN = 100,
    includeJlpt = false,
    jlptLevels = null
  } = options;

  // Count word occurrences
  const wordCounts = new Map();
  words.forEach(word => {
    if (!word || word === '。' || word === '、') return;
    wordCounts.set(word, (wordCounts.get(word) || 0) + 1);
  });

  // Calculate total before filtering
  const totalWords = words.length;
  const uniqueWords = wordCounts.size;

  // Filter common words if requested
  let filteredCounts = wordCounts;
  let commonWordsRemoved = 0;

  if (filterCommon) {
    filteredCounts = new Map();
    wordCounts.forEach((count, word) => {
      if (COMMON_WORDS.has(word)) {
        commonWordsRemoved++;
      } else {
        filteredCounts.set(word, count);
      }
    });
  }

  const uniqueFiltered = filteredCounts.size;

  // Convert to array and sort by frequency
  const sortedEntries = Array.from(filteredCounts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, topN);

  // Calculate total count for filtered words (for percentages)
  const totalFilteredCount = sortedEntries.reduce((sum, [, count]) => sum + count, 0);

  // Build frequency objects
  const frequencies = sortedEntries.map(([word, count]) => {
    const frequency = {
      word,
      count,
      percentage: totalFilteredCount > 0 
        ? Number(((count / totalFilteredCount) * 100).toFixed(2))
        : 0
    };

    // Add JLPT level if requested and available
    if (includeJlpt && jlptLevels && jlptLevels[word]) {
      frequency.jlptLevel = jlptLevels[word];
    }

    return frequency;
  });

  // Find most frequent word
  const mostFrequent = frequencies.length > 0 
    ? frequencies[0] 
    : null;

  // Calculate average frequency
  const averageFrequency = frequencies.length > 0
    ? Number((frequencies.reduce((sum, f) => sum + f.count, 0) / frequencies.length).toFixed(2))
    : 0;

  return {
    frequencies,
    statistics: {
      totalWords,
      uniqueWords,
      uniqueFiltered,
      commonWordsRemoved,
      averageFrequency,
      mostFrequent: mostFrequent ? {
        word: mostFrequent.word,
        count: mostFrequent.count,
        percentage: mostFrequent.percentage
      } : null
    },
    filterApplied: filterCommon,
    topN: frequencies.length
  };
}

module.exports = {
  calculateWordFrequency,
};
