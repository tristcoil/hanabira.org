/**
 * Usage limits for the self-hosted build.
 *
 * Every limit below is effectively unlimited.
 *
 * Also here: the cache-aware middleware that marks requests answered from the
 * LLM cache.
 */

const { colors } = require('./utils');

const UNLIMITED = 1e9;

const RATE_LIMITS = {
  OPENAI_API_CALL_LIMIT: UNLIMITED,
  DEEPL_API_CALL_LIMIT: 0, // 0 = no global DeepL cap (deepl_helpers.js)
};

// Helper: normalize endpoint path segment to promptType used for filenames
const normalizePromptType = (endpointSegment) => {
  switch (endpointSegment) {
    case 'translate':
      return 'translation';
    case 'translate-side-by-side':
      return 'translation-sbs';
    case 'example-sentences':
      return 'example-sentence';
    default:
      return endpointSegment; // grammar, idioms, part-of-speech, etc.
  }
};

// Middleware for checking if a response is already cached
const createCacheAwareMiddleware = (getCacheKey, vocabDirO1, vocabDir, getCachedResponse) => {
  return (req, res, next) => {
    try {
      // Skip cache check if there's no body
      if (!req.body) {
        return next();
      }

      // forceRefresh bypasses the cache and calls OpenAI - always a paid API call
      if (req.body.forceRefresh) {
        return next();
      }
  
      // Extract parameters for cache checking
      const userPrompt = (req.body.userPrompt || req.body.sentence || req.body.word || '').trim();
      if (!userPrompt) {
        return next();
      }
      
      // Extract endpoint type from URL and normalize to match filename logic
      const lastSegment = (req.path || '').split('/').pop();
      const promptType = normalizePromptType(lastSegment);
      
      // Check memory cache first
      const cacheKey = getCacheKey(userPrompt, promptType);
      const hasMemCache = !!getCachedResponse(cacheKey);
      
      // Check disk cache using safe hash-based filenames
      const cryptoMod = require('crypto');
      const pathMod = require('path');
      const fsMod = require('fs');
      const safeFilename = cryptoMod.createHash('sha256').update(userPrompt).digest('hex').substring(0, 48);
      const fileNameO1 = pathMod.join(vocabDirO1, `${safeFilename}_${promptType}.json`);
      const fileNameOrg = pathMod.join(vocabDir, `${safeFilename}_${promptType}.json`);

      // Also check legacy filenames for backward compat, but validate path stays in directory
      const legacyO1 = pathMod.join(vocabDirO1, `${userPrompt}_${promptType}.json`);
      const legacyOrg = pathMod.join(vocabDir, `${userPrompt}_${promptType}.json`);
      const resolvedDirO1 = pathMod.resolve(vocabDirO1);
      const resolvedDirOrg = pathMod.resolve(vocabDir);
      const legacyO1Safe = pathMod.resolve(legacyO1).startsWith(resolvedDirO1 + pathMod.sep);
      const legacyOrgSafe = pathMod.resolve(legacyOrg).startsWith(resolvedDirOrg + pathMod.sep);

      const hasDiskCache = fsMod.existsSync(fileNameO1) || fsMod.existsSync(fileNameOrg) ||
                           (legacyO1Safe && fsMod.existsSync(legacyO1)) ||
                           (legacyOrgSafe && fsMod.existsSync(legacyOrg));
      
      if (hasDiskCache || hasMemCache) {
        req.isCachedResponse = true; // Signal downstream to bypass limits and counting
        const email = req.userDetails?.email || 'unknown-user';
        const ip = req.headers['x-forwarded-for']?.split(',')[0].trim() || req.ip || req.connection?.remoteAddress || 'unknown-ip';
        console.log(colors.green(`CACHE-HIT BYPASS - user=${email} ip=${ip} endpoint=${req.originalUrl || req.url}`));
      }
      
      return next();
    } catch (e) {
      // Fail open
      return next();
    }
  };
};

module.exports = {
  RATE_LIMITS,
  createCacheAwareMiddleware,
};
