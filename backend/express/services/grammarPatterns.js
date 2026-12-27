/**
 * Grammar Patterns Service
 * 
 * Detects Japanese grammar patterns in text across all JLPT levels.
 * Consolidates multiple database queries and pattern matching into single operation.
 * 
 * @module services/grammarPatterns
 */

const { Grammar } = require('../models/grammar');

/**
 * Detect grammar patterns in Japanese text
 * 
 * @param {string|Array} text - Japanese text to analyze (string) or array of timed subtitle objects
 * @param {Object} options - Configuration options
 * @param {string[]} options.levels - JLPT levels to check (default: all N5-N1)
 * @param {boolean} options.includeExamples - Include example sentences (default: false)
 * @param {number} options.maxResults - Maximum results to return (default: 20)
 * @param {boolean} options.includeTimestamps - Include video timestamps with matched sentences (default: false)
 * @returns {Object} Detected grammar patterns with metadata
 */
async function detectGrammarPatterns(text, options = {}) {
  const startTime = Date.now();
  
  // Handle both plain text and timed subtitles array
  let plainText = '';
  let timedSubtitles = null;
  
  if (typeof text === 'string') {
    plainText = text;
  } else if (Array.isArray(text)) {
    // Array of subtitle objects with {text, offset, duration}
    timedSubtitles = text;
    plainText = text.map(sub => sub.text).join('\n');
  }
  
  if (!plainText || plainText.trim().length === 0) {
    throw new Error('text must be a non-empty string or array of subtitle objects');
  }

  // Parse options with defaults
  const levels = options.levels || ['JLPT_N5', 'JLPT_N4', 'JLPT_N3', 'JLPT_N2', 'JLPT_N1'];
  const includeExamples = options.includeExamples === true;
  const includeTimestamps = options.includeTimestamps === true;
  const maxResults = Math.min(Math.max(options.maxResults || 20, 1), 100);

  // Fetch all grammar patterns from database for requested levels
  const query = { p_tag: { $in: levels } };
  const projection = includeExamples 
    ? {} 
    : { examples: 0 }; // Exclude examples if not needed (reduces payload size)

  const allGrammar = await Grammar.find(query, projection).lean();
  
  console.log(`[GrammarPatterns] Loaded ${allGrammar.length} grammar points for levels: ${levels.join(', ')}`);
  console.log(`[GrammarPatterns] Analyzing ${plainText.length} characters`);

  // Detect grammar in text
  const detected = [];
  const veryCommonParticles = new Set(['は', 'が', 'を', 'に', 'の', 'で', 'と', 'や', 'か', 'も', 'へ', 'から', 'まで']);

  for (const grammar of allGrammar) {
    const patterns = extractSearchablePatterns(grammar.title);
    const matchedPatterns = [];

    for (const pattern of patterns) {
      // Skip very short patterns (1-2 chars) that cause false positives
      // Exception: Keep patterns 3+ chars or compound patterns from formation field
      if (pattern.length <= 2 && veryCommonParticles.has(pattern)) {
        continue;
      }

      // Skip single-character patterns entirely (too generic)
      if (pattern.length === 1) {
        continue;
      }

      // Check if pattern appears in text
      if (plainText.includes(pattern)) {
        matchedPatterns.push(pattern);
      }
    }

    // Only add if we have meaningful matches (not just 2-char generic patterns)
    if (matchedPatterns.length > 0 && matchedPatterns.some(p => p.length >= 3)) {
      // Extract sentences from the text where this grammar appears
      const matchedSentences = timedSubtitles && includeTimestamps
        ? extractSentencesWithTimestamps(timedSubtitles, matchedPatterns)
        : extractSentencesWithPattern(plainText, matchedPatterns);
      
      detected.push({
        title: grammar.title,
        short_explanation: grammar.short_explanation,
        long_explanation: grammar.long_explanation,
        formation: grammar.formation,
        jlpt_level: grammar.p_tag,
        matched_patterns: matchedPatterns,
        matched_sentences: matchedSentences, // Can be strings or objects with {text, videoUrl, startTime}
        occurrences: Array.isArray(matchedSentences) ? matchedSentences.length : 0,
        examples: includeExamples ? grammar.examples : undefined,
        _id: grammar._id
      });
    }
  }

  console.log(`[GrammarPatterns] Detected ${detected.length} grammar patterns`);

  // Sort by priority: longer matched patterns first, then by JLPT level
  const prioritized = prioritizeGrammar(detected);

  // Limit results
  const limited = prioritized.slice(0, maxResults);

  return {
    patterns: limited,
    statistics: {
      totalDetected: detected.length,
      returned: limited.length,
      levelsSearched: levels,
      grammarPointsChecked: allGrammar.length
    },
    processingTime: Date.now() - startTime
  };
}

/**
 * Extract searchable patterns from grammar title
 * Removes English text, parentheses, and extracts Japanese patterns
 * 
 * @param {string} title - Grammar title (e.g. "～ことになっている (it has been decided that...)")
 * @returns {string[]} Array of searchable Japanese patterns
 */
function extractSearchablePatterns(title) {
  const patterns = [];

  // Remove everything in parentheses and English text
  const cleanTitle = title.split('(')[0].trim();
  
  // Extract compound patterns (3+ characters) - these are most reliable
  const compoundMatches = cleanTitle.match(/[ぁ-んァ-ヶー～]{3,}/g) || [];
  patterns.push(...compoundMatches);
  
  // For shorter patterns, be more selective
  // Only extract if they're not generic particles/verbs
  const allJapanese = cleanTitle.match(/[ぁ-んァ-ヶー～]{2,}/g) || [];
  patterns.push(...allJapanese);
  
  // Remove tildes and clean up
  const cleaned = patterns
    .map(p => p.replace(/^～+|～+$/g, ''))
    .filter(p => p.length >= 2) // Minimum 2 characters
    .filter((v, i, arr) => arr.indexOf(v) === i); // Unique values
  
  return cleaned;
}

/**
 * Extract sentences from timed subtitles that contain any of the given patterns
 * Returns sentence objects with text and timestamp information
 * 
 * @param {Array} timedSubtitles - Array of {text, offset, duration} subtitle objects
 * @param {string[]} patterns - Grammar patterns to look for
 * @returns {Array} Array of objects {text, startTime} containing the patterns (max 5)
 */
function extractSentencesWithTimestamps(timedSubtitles, patterns) {
  const matchedSentences = [];
  
  for (const subtitle of timedSubtitles) {
    const text = subtitle.text;
    
    // Check if any pattern appears in this subtitle
    const hasPattern = patterns.some(pattern => text.includes(pattern));
    
    if (hasPattern) {
      const trimmed = text.trim();
      if (trimmed.length > 0 && matchedSentences.length < 5) {
        matchedSentences.push({
          text: trimmed.endsWith('。') ? trimmed : trimmed + '。',
          startTime: subtitle.offset, // timestamp in seconds
        });
      }
    }
    
    // Limit to 5 sentences to avoid overwhelming the UI
    if (matchedSentences.length >= 5) break;
  }
  
  return matchedSentences;
}

/**
 * Extract sentences from text that contain any of the given patterns
 * Splits text by Japanese sentence delimiters (。！？) and returns matching sentences
 * 
 * @param {string} text - Full text to search
 * @param {string[]} patterns - Grammar patterns to look for
 * @returns {string[]} Array of sentences containing the patterns (max 5)
 */
function extractSentencesWithPattern(text, patterns) {
  // Split text by Japanese sentence delimiters
  const sentences = text.split(/[。！？\n]+/).filter(s => s.trim().length > 0);
  const matchedSentences = [];
  
  for (const sentence of sentences) {
    // Check if any pattern appears in this sentence
    const hasPattern = patterns.some(pattern => sentence.includes(pattern));
    
    if (hasPattern) {
      // Add sentence with delimiter for natural reading
      const trimmed = sentence.trim();
      if (trimmed.length > 0 && matchedSentences.length < 5) {
        matchedSentences.push(trimmed + '。');
      }
    }
    
    // Limit to 5 sentences to avoid overwhelming the UI
    if (matchedSentences.length >= 5) break;
  }
  
  return matchedSentences;
}

/**
 * Prioritize detected grammar patterns
 * Sort by: 1) longest matched pattern, 2) JLPT level (N5 > N4 > N3 > N2 > N1)
 * 
 * @param {Array} detected - Array of detected grammar objects
 * @returns {Array} Sorted array
 */
function prioritizeGrammar(detected) {
  const levelPriority = {
    'JLPT_N5': 5,
    'JLPT_N4': 4,
    'JLPT_N3': 3,
    'JLPT_N2': 2,
    'JLPT_N1': 1
  };

  return detected.sort((a, b) => {
    // First, sort by longest matched pattern
    const maxLengthA = Math.max(...a.matched_patterns.map(p => p.length));
    const maxLengthB = Math.max(...b.matched_patterns.map(p => p.length));
    
    if (maxLengthA !== maxLengthB) {
      return maxLengthB - maxLengthA; // Longer patterns first
    }

    // Then by JLPT level (N5 first, more common)
    const priorityA = levelPriority[a.jlpt_level] || 0;
    const priorityB = levelPriority[b.jlpt_level] || 0;
    
    return priorityB - priorityA;
  });
}

/**
 * Get grammar statistics without analyzing text
 * Useful for cache warming or admin info
 * 
 * @param {string[]} levels - JLPT levels to count
 * @returns {Object} Statistics about available grammar
 */
async function getGrammarStatistics(levels = ['JLPT_N5', 'JLPT_N4', 'JLPT_N3', 'JLPT_N2', 'JLPT_N1']) {
  const counts = {};
  
  for (const level of levels) {
    const count = await Grammar.countDocuments({ p_tag: level });
    counts[level] = count;
  }
  
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  
  return {
    byLevel: counts,
    total
  };
}

module.exports = {
  detectGrammarPatterns,
  extractSearchablePatterns,
  extractSentencesWithTimestamps,
  prioritizeGrammar,
  getGrammarStatistics
};
