/**
 * Main Server for Language Learning API
 * 
 * This is the entry point for the Express application that provides
 * language learning APIs using OpenAI and DeepL.
 */

// --- Core Imports --- //
const express = require("express");
const cors = require("cors");
const compression = require("compression");
const fs = require("fs");
const bodyParser = require("body-parser");
const { OpenAI } = require("openai/index.mjs");
const path = require("path");
const morgan = require('morgan');

// --- Global Console Timestamp Prefix --- //
// Prepend a human-readable timestamp to every console output line for easier log triage.
(() => {
  function ts() {
    const d = new Date();
    const pad = (n) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ` +
           `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
  }
  ['log', 'info', 'warn', 'error', 'debug'].forEach((method) => {
    const orig = console[method] && console[method].bind(console);
    if (!orig) return;
    console[method] = (...args) => {
      try {
        // Keep original argument formatting (to preserve colors), just prefix with [timestamp]
        orig(`[${ts()}]`, ...args);
      } catch (e) {
        // Fallback to original call on any issue
        orig(...args);
      }
    };
  });
})();

// --- Custom Module Imports --- //
const { colors } = require('./utils');
const { loadConfig } = require('./load_config');
const usageLimits = require('./usage_limits');
const { MODELS } = require('./model_config');
const directoryHelpers = require('./directory_helpers');
const apiRoutes = require('./api_routes');
const subtitleRoutes = require('./subtitle_routes');
const subtitleHelpers = require('./subtitle_helpers');
const UsageLogger = require('./usage_logger');
const SubtitleUsageTracker = require('./subtitle_usage_tracker');
// --- Load Configuration --- //
const { config, legacyKeys, fileError } = loadConfig({
  configPath: path.join(__dirname, 'config.json'),
});
if (fileError) {
  console.error(colors.red(`config.json could not be read (${fileError}); ignoring it.`));
}
if (legacyKeys.length > 0) {
  console.warn(colors.yellow(`${legacyKeys.join(' and ')} loaded from config_dummy.json / config.json. Please move to .env (see README, "API keys").`));
}
for (const name of ['OPENAI_API_KEY', 'DEEPL_API_KEY']) {
  if (!config[name]) {
    console.warn(colors.yellow(`${name} is not set; the features that need it are off.`));
  }
}

const RATE_LIMITS = usageLimits.RATE_LIMITS;

// --- Create Application --- //
const app = express();

// --- Initialize Directory Structure --- //
const dirs = directoryHelpers.initializeDirectories(config);

// --- Initialize Usage Logger --- //
const usageLogger = new UsageLogger(path.join(__dirname, 'usage_logs'));

// Separate per-LLM-call accounting for subtitle jobs (reporting only, no quotas)
const subtitleUsageTracker = new SubtitleUsageTracker(path.join(__dirname, 'usage_logs'));

// The single local user. There is no authentication: every request is this
// user, and any Authorization header is ignored. "testUserId" is the id the
// develop (v0.3.x) build stored all user data under.
const STATIC_USER = Object.freeze({
  sub: 'testUserId',
  name: 'testUserName',
  nickname: 'testUserName',
  email: 'user@localhost',
});

const localUser = (req, res, next) => {
  req.user = { ...STATIC_USER, id: STATIC_USER.sub };
  req.userDetails = {
    id: STATIC_USER.sub,
    email: STATIC_USER.email,
    ip: req.ip || 'unknown',
    timestamp: new Date().toISOString(),
  };
  next();
};

// --- Initialize Helper Modules --- //
const openaiHelpers = require('./openai_helpers').initialize(
  config, 
  config.OPENAI_API_KEY ? new OpenAI({ apiKey: config.OPENAI_API_KEY }) : null,
  RATE_LIMITS,
  dirs
);
const deeplHelpers = require('./deepl_helpers').initialize(config, RATE_LIMITS, dirs);
const imageHelpers = require('./image_helpers').initialize(dirs);

// --- Configure Middleware --- //
// Add compression middleware first (before other middleware)
app.use(compression({
  // Compress responses over 1kb
  threshold: 1024,
  // Compression level (0-9, default 6)
  level: 6,
  // Only compress text-based responses
  filter: (req, res) => {
    if (req.headers['x-no-compression']) {
      return false;
    }
    return compression.filter(req, res);
  }
}));

// Only pages served from this machine: there is no login, and with "*" any
// website open in the user's browser could spend their OpenAI/DeepL credit.
app.use(cors({ origin: /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/ }));
app.use(bodyParser.json({ limit: '5mb' }));
app.use(bodyParser.urlencoded({ extended: true, limit: '5mb' }));

// Request logging middleware
app.use(morgan('dev'));

// Marks requests the LLM cache can answer (used for usage accounting)
const cacheAware = usageLimits.createCacheAwareMiddleware(
  openaiHelpers.getCacheKey,
  dirs.vocabDirO1,
  dirs.vocabDir,
  openaiHelpers.getCachedResponse
);

// --- Basic Routes --- //
app.get('/', (req, res) => {
  res.send('Language Learning API is running');
});

app.get('/health', (req, res) => {
  res.status(200).json({ status: 'ok', timestamp: new Date().toISOString() });
});

app.get('/ping', (req, res) => {
  res.status(200).send('pong');
});

// --- Account deletion: purge one user's AI usage history --- //
// Called by Flask (service-to-service) while erasing the user's data.
app.post('/llm-api/v1/internal/purge-user', (req, res) => {
  const { userId, email } = req.body || {};
  if (typeof userId !== 'string' || !userId.trim()) {
    return res.status(400).json({ error: 'userId required' });
  }
  try {
    let removed = usageLogger.purgeUser(userId);
    removed += subtitleUsageTracker.purgeUser({ userSub: userId, email });
    console.log(colors.yellow, `[GDPR] purged usage history for a deleted account (${removed} entries)`);
    res.json({ purged: true, removed });
  } catch (err) {
    console.error(colors.red, '[GDPR] purge failed:', err.message);
    res.status(500).json({ error: 'Purge failed' });
  }
});

// --- Public, cache-only word-relations library maps --- //
// Serves the /word-web pages from the
// disk/memory cache ONLY (cacheOnly=true) - a miss returns 404 CACHE_MISS and
// never calls OpenAI, so this cannot spend money or user quota.
const PUBLIC_LIBRARY_PROMPT_TYPES = new Set([
  'verb-conjugation', 'word-similarity', 'synonyms', 'antonyms', 'hypernyms',
  'hyponyms', 'collocations', 'part-of-speech', 'idioms-hierarchy', 'pronounciation-similarity',
]);
app.post('/llm-api/v1/public/library-map', async (req, res) => {
  try {
    const { userPrompt, promptType } = req.body || {};
    if (typeof userPrompt !== 'string' || !userPrompt.trim() || !PUBLIC_LIBRARY_PROMPT_TYPES.has(promptType)) {
      return res.status(400).json({ error: 'Invalid request' });
    }
    const response = await openaiHelpers.handleOpenAIRequest(userPrompt.trim(), promptType, MODELS.ADVANCED, false, true);
    res.send(response);
  } catch (error) {
    if (error.code === 'CACHE_MISS') {
      return res.status(404).json({ error: error.message, code: 'CACHE_MISS' });
    }
    res.status(400).json({ error: error.message });
  }
});

// --- Mount Subtitle Translation/Segmentation Routes --- //
// Mounted BEFORE the general /llm-api catch-all, which would otherwise match them.
app.use('/llm-api/v1/subtitle', localUser, subtitleRoutes({
  usageLogger,
  subtitleUsageTracker,
}));

app.use('/llm-api', localUser, cacheAware, apiRoutes({
  openaiHelpers,
  deeplHelpers,
  imageHelpers,
  dirs,
  RATE_LIMITS,
  usageLogger,
  subtitleUsageTracker
}));

// Initialize subtitle ESM dependencies and segment cache asynchronously
(async () => {
  try {
    await subtitleHelpers.loadEsmDependencies();
    const dataBaseDir = config.DATA_DIRECTORY || path.join(__dirname, 'data');
    subtitleHelpers.initSegmentCacheDir(dataBaseDir);
  } catch (err) {
    console.error(colors.red, 'Failed to initialize subtitle subsystem:', err.message);
  }
})();

// --- Error Handling --- //
app.use((err, req, res, next) => {
  console.error(colors.red, 'Error:', err);

  const isProduction = process.env.NODE_ENV === 'production';
  res.status(err.status || 500).json({
    error: isProduction ? 'Internal Server Error' : (err.message || 'Internal Server Error'),
    stack: (!isProduction) ? err.stack : undefined
  });
});

// --- Start Server --- //
const PORT = process.env.PORT || 5400;
app.listen(PORT, () => {
  console.log(colors.green, `Server running on port ${PORT}`);
  console.log(colors.blue, `Environment: ${process.env.NODE_ENV || 'development'}`);
});

// --- Graceful Shutdown --- //
process.on('SIGINT', () => {
  console.log(colors.yellow, '\nReceived SIGINT, shutting down gracefully...');
  openaiHelpers.writeCallCount(openaiHelpers.readCallCount());
  deeplHelpers.writeDeepLCallCount(deeplHelpers.readDeepLCallCount());
  usageLogger.shutdown();
  subtitleUsageTracker.shutdown();
  process.exit(0);
});

process.on('SIGTERM', () => {
  console.log(colors.yellow, '\nReceived SIGTERM, shutting down gracefully...');
  openaiHelpers.writeCallCount(openaiHelpers.readCallCount());
  deeplHelpers.writeDeepLCallCount(deeplHelpers.readDeepLCallCount());
  usageLogger.shutdown();
  subtitleUsageTracker.shutdown();
  process.exit(0);
});

// Export for testing
module.exports = app;
