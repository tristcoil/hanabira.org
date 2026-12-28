/**
 * JLPT Classification Service
 * Classifies words by JLPT level and calculates comprehensive statistics
 */

const { TanosWord } = require('../models/wordTanos');

/**
 * Compare JLPT levels for prioritization
 * Lower number = harder level (N1 is hardest)
 */
function compareJLPTLevels(level1, level2) {
  const order = { 
    'JLPT_N1': 1, 
    'JLPT_N2': 2, 
    'JLPT_N3': 3, 
    'JLPT_N4': 4, 
    'JLPT_N5': 5 
  };
  return (order[level1] || 999) - (order[level2] || 999);
}

/**
 * Calculate difficulty level based on JLPT percentages
 */
function calculateDifficulty(percentages) {
  const beginnerContent = percentages.n5 + percentages.n4;
  const intermediateContent = percentages.n3;
  const advancedContent = percentages.n2 + percentages.n1;
  
  if (beginnerContent >= 60) {
    return {
      level: 'Beginner',
      score: Math.round(beginnerContent),
      description: 'Perfect for JLPT N5-N4 learners'
    };
  } else if (intermediateContent >= 40 || (beginnerContent >= 40 && advancedContent <= 30)) {
    return {
      level: 'Intermediate',
      score: Math.round(50 + intermediateContent / 2),
      description: 'Suitable for JLPT N3 learners'
    };
  } else if (advancedContent >= 50) {
    return {
      level: 'Advanced',
      score: Math.round(75 + advancedContent / 4),
      description: 'Suitable for JLPT N2-N1 learners'
    };
  } else {
    return {
      level: 'Native',
      score: 95,
      description: 'Native-level content'
    };
  }
}

/**
 * Calculate estimated comprehension score
 * Based on weighted JLPT levels
 */
function calculateComprehension(levels, total) {
  if (total === 0) return 0;
  
  const weights = {
    JLPT_N5: 1.0,
    JLPT_N4: 0.9,
    JLPT_N3: 0.7,
    JLPT_N2: 0.4,
    JLPT_N1: 0.2,
    unknown: 0.1
  };
  
  let weightedSum = 0;
  Object.keys(levels).forEach(level => {
    const percentage = levels[level] / total;
    const weight = weights[level] || 0;
    weightedSum += percentage * (weight * 100);
  });
  
  return Math.round(weightedSum);
}

/**
 * Classify words by JLPT level with comprehensive statistics
 * 
 * @param {string[]} words - Array of dictionary-form words
 * @param {Object} options - Classification options
 * @param {boolean} options.includeStats - Include detailed statistics
 * @param {boolean} options.includeWordList - Group words by JLPT level
 * @returns {Promise<Object>} Classification result with statistics
 */
async function classifyJLPT(words, options = {}) {
  const {
    includeStats = true,
    includeWordList = false
  } = options;

  if (!Array.isArray(words) || words.length === 0) {
    throw new Error('Words array is required and must not be empty');
  }

  // Limit to prevent abuse
  if (words.length > 10000) {
    throw new Error('Too many words. Maximum 10,000 words per request.');
  }

  console.log(`[JLPTClassify] Processing ${words.length} words`);

  // Query MongoDB for all matching words
  const results = await TanosWord.find({
    $or: [
      { vocabulary_original: { $in: words } },
      { vocabulary_simplified: { $in: words } }
    ]
  }).select('vocabulary_original vocabulary_simplified p_tag');

  // Build lookup map: word -> JLPT level
  const jlptLevels = {};
  
  results.forEach(entry => {
    // Store by both original and simplified forms
    if (entry.vocabulary_original) {
      const currentLevel = jlptLevels[entry.vocabulary_original];
      if (!currentLevel || compareJLPTLevels(entry.p_tag, currentLevel) < 0) {
        jlptLevels[entry.vocabulary_original] = entry.p_tag;
      }
    }
    if (entry.vocabulary_simplified) {
      const currentLevel = jlptLevels[entry.vocabulary_simplified];
      if (!currentLevel || compareJLPTLevels(entry.p_tag, currentLevel) < 0) {
        jlptLevels[entry.vocabulary_simplified] = entry.p_tag;
      }
    }
  });

  // Calculate level counts
  const levels = {
    JLPT_N5: 0,
    JLPT_N4: 0,
    JLPT_N3: 0,
    JLPT_N2: 0,
    JLPT_N1: 0,
    unknown: 0
  };

  const wordsByLevel = {
    JLPT_N5: [],
    JLPT_N4: [],
    JLPT_N3: [],
    JLPT_N2: [],
    JLPT_N1: [],
    unknown: []
  };

  words.forEach(word => {
    const level = jlptLevels[word] || 'unknown';
    levels[level]++;
    if (includeWordList) {
      wordsByLevel[level].push(word);
    }
  });

  const totalWords = words.length;
  
  // Calculate percentages
  const percentages = {
    n5: (levels.JLPT_N5 / totalWords) * 100,
    n4: (levels.JLPT_N4 / totalWords) * 100,
    n3: (levels.JLPT_N3 / totalWords) * 100,
    n2: (levels.JLPT_N2 / totalWords) * 100,
    n1: (levels.JLPT_N1 / totalWords) * 100,
    unknown: (levels.unknown / totalWords) * 100
  };

  // Build response
  const response = {
    levels,
    percentages,
    jlpt_levels: jlptLevels // Legacy format for backward compatibility
  };

  if (includeStats) {
    response.difficulty = calculateDifficulty(percentages);
    response.comprehensionScore = calculateComprehension(levels, totalWords);
    response.metadata = {
      totalWords,
      uniqueWords: totalWords,
      foundInDatabase: totalWords - levels.unknown,
      notFoundInDatabase: levels.unknown
    };
  }

  if (includeWordList) {
    response.wordsByLevel = wordsByLevel;
  }

  console.log(`[JLPTClassify] Completed: ${totalWords} words, ${levels.unknown} unknown`);

  return response;
}

module.exports = {
  classifyJLPT,
  compareJLPTLevels,
  calculateDifficulty,
  calculateComprehension
};
