/**
 * Subtitle Translation & Segmentation Helpers
 * 
 * Core logic for SRT subtitle translation and word segmentation
 * using OpenAI/Ollama LLM providers.
 * 
 * Migrated from subtitle-translator microservice.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { colors } = require('./utils');
const { MODELS, normalizeCompletionOptions } = require('./model_config');

// ── ESM bridge state (populated by async init) ──────────────────────
let subtitleParser = null;
let Translator = null;
let TranslatorStructuredArray = null;
let createOpenAIClient = null;
let CooldownContext = null;

// Track whether the ESM libs were loaded successfully
let esmReady = false;
let esmError = null;

/**
 * Initialize the ESM dependencies (must be called once at startup).
 * express-llm uses CommonJS, but the translator-core is ESM-only.
 */
async function loadEsmDependencies() {
  try {
    const basePath = path.resolve(__dirname, 'translator-core');
    const mod = await import(path.join(basePath, 'main.mjs'));
    subtitleParser = mod.subtitleParser;
    Translator = mod.Translator;
    TranslatorStructuredArray = mod.TranslatorStructuredArray;
    createOpenAIClient = mod.createOpenAIClient;
    CooldownContext = mod.CooldownContext;

    esmReady = true;
    console.log(colors.green, '[Subtitle] ESM dependencies loaded successfully');
    console.log(colors.green, `[Subtitle] Translator-core from: ${basePath}`);
  } catch (err) {
    esmError = err;
    console.error(colors.red, '[Subtitle] Failed to load ESM dependencies:', err.message);
    console.error(colors.red, '[Subtitle] Subtitle translation/segmentation will be unavailable');
  }
}

function ensureEsmReady() {
  if (!esmReady) {
    const msg = esmError
      ? `Subtitle subsystem unavailable: ${esmError.message}`
      : 'Subtitle subsystem still initializing';
    throw new Error(msg);
  }
}

// ── Proxy agent (mirrors subtitle-translator's undici proxy support) ──
let proxyAgent;
try {
  const proxy = process.env.http_proxy ?? process.env.HTTP_PROXY ?? process.env.https_proxy ?? process.env.HTTPS_PROXY;
  if (proxy) {
    const undici = require('undici');
    proxyAgent = new undici.EnvHttpProxyAgent();
  }
} catch {}

// ── LLM Client factory ──────────────────────────────────────────────
const DEFAULT_PROVIDER = (process.env.LLM_PROVIDER || 'openai').toLowerCase();
const clientsCache = new Map();

function getLLMClients(provider, apiKey) {
  const key = (provider || DEFAULT_PROVIDER).toLowerCase();
  if (clientsCache.has(key)) return clientsCache.get(key);

  ensureEsmReady();

  let baseURL, clientKey;
  if (key === 'ollama') {
    baseURL = process.env.OLLAMA_OPENAI_BASE_URL || 'http://127.0.0.1:11434/v1';
    clientKey = process.env.OLLAMA_OPENAI_API_KEY || 'sk-ollama';
  } else {
    baseURL = process.env.OPENAI_BASE_URL;
    clientKey = apiKey || process.env.OPENAI_API_KEY;
    if (!clientKey) {
      throw new Error('OpenAI API key missing. Set OPENAI_API_KEY in .env, then run: docker compose up -d');
    }
  }

  const openai = createOpenAIClient(clientKey, undefined, baseURL, proxyAgent);
  const coolerChat = new CooldownContext(Number(process.env.OPENAI_API_RPM ?? 60), 60000, 'SubtitleChatGPT');
  const coolerMod = new CooldownContext(Number(process.env.OPENAI_API_RPM ?? 60), 60000, 'SubtitleModerator');

  const value = { provider: key, openai, coolerChat, coolerMod };
  clientsCache.set(key, value);
  return value;
}

// ── Allowed source language values (prevent LLM prompt injection) ────
// Community Edition is Japanese-only.
const ALLOWED_SOURCE_LANGS = new Set(['Japanese']);

function sanitizeSourceLang(lang) {
  if (typeof lang === 'string' && ALLOWED_SOURCE_LANGS.has(lang)) return lang;
  return 'Japanese';
}

// ── Allowed translation language values (prevent prompt injection) ───
const ALLOWED_TRANSLATION_LANG_NAMES = new Map([
  ['english', 'English'],
  ['english (us)', 'English (US)'],
  ['english (uk)', 'English (UK)'],
  ['japanese', 'Japanese'],
  ['chinese', 'Chinese'],
  ['chinese (simplified)', 'Chinese (Simplified)'],
  ['chinese (traditional)', 'Chinese (Traditional)'],
  ['thai', 'Thai'],
  ['vietnamese', 'Vietnamese'],
  ['mandarin', 'Mandarin'],
  ['spanish', 'Spanish'],
  ['spanish (latin america)', 'Spanish (Latin America)'],
  ['french', 'French'],
  ['german', 'German'],
  ['portuguese', 'Portuguese'],
  ['portuguese (br)', 'Portuguese (BR)'],
  ['indonesian', 'Indonesian'],
  ['malay', 'Malay'],
]);

const ALLOWED_TRANSLATION_LANG_CODES = new Set([
  'auto',
  'ja',
  'en',
  'en-us',
  'en-gb',
  'zh',
  'zh-cn',
  'zh-tw',
  'th',
  'vi',
  'es',
  'es-419',
  'fr',
  'de',
  'pt',
  'pt-br',
  'id',
  'ms',
]);

function sanitizeTranslationLang(lang, fallback) {
  if (lang === undefined || lang === null || lang === '') return fallback;
  if (typeof lang !== 'string') return fallback;

  const candidate = lang.trim();
  if (!candidate || candidate.length > 32) return fallback;

  const normalizedName = ALLOWED_TRANSLATION_LANG_NAMES.get(candidate.toLowerCase());
  if (normalizedName) return normalizedName;

  const normalizedCode = candidate.toLowerCase();
  if (ALLOWED_TRANSLATION_LANG_CODES.has(normalizedCode)) return normalizedCode;

  return fallback;
}

// ── Allowed models (prevent users from requesting expensive models) ──
const ALLOWED_MODELS = new Set([
  MODELS.BASIC,
  MODELS.ADVANCED,
]);
const DEFAULT_MODEL = MODELS.BASIC;
// Old clients and deployment env vars may still send these aliases. Never call
// a retired model when an old name reaches this service.
const LEGACY_MODEL_ALIASES = {
  'gpt-4o-mini': MODELS.BASIC,
  'gpt-3.5-turbo': MODELS.BASIC,
  'gpt-4o': MODELS.ADVANCED,
};

function sanitizeModel(requestedModel) {
  const requested = (requestedModel || DEFAULT_MODEL).toLowerCase().trim();
  const model = LEGACY_MODEL_ALIASES[requested] || requested;
  if (ALLOWED_MODELS.has(model)) return model;
  console.warn(`[Subtitle] Rejected model "${requestedModel}", falling back to ${DEFAULT_MODEL}`);
  return DEFAULT_MODEL;
}

// ── Max SRT lines to prevent DoS via huge files ─────────────────────
const MAX_SRT_LINES = 5000;

// ── Per-call LLM tracking wrapper ───────────────────────────────────
// Wraps the OpenAI client so every chat completion request fired by a
// subtitle job (translator-core uses create/parse/stream) reports back via
// onLlmCall({ ok, model, promptTokens, completionTokens }). Used only for
// the separate subtitle usage accounting - never for quota enforcement.
// Always wrap, even without tracking, to normalize modern model parameters.
function wrapOpenAiForTracking(openai, onLlmCall) {
  // SDK v4 exposes structured parsing/stream helpers under beta. Newer SDKs
  // expose them directly on chat.completions; support the installed SDK too.
  const parsers = typeof openai.chat.completions.parse === 'function'
    ? openai.chat.completions : openai.beta?.chat?.completions;
  const streams = typeof openai.chat.completions.stream === 'function'
    ? openai.chat.completions : openai.beta?.chat?.completions;
  const note = (ok, model, usage) => {
    try {
      onLlmCall?.({
        ok,
        model: model || null,
        promptTokens: usage?.prompt_tokens || 0,
        completionTokens: usage?.completion_tokens || 0,
      });
    } catch {}
  };
  return {
    moderations: openai.moderations,
    chat: {
      completions: {
        create: async (params, ...rest) => {
          params = normalizeCompletionOptions(params);
          try {
            const resp = await openai.chat.completions.create(params, ...rest);
            note(true, params?.model, params?.stream ? null : resp?.usage);
            return resp;
          } catch (err) {
            note(false, params?.model, null);
            throw err;
          }
        },
        parse: async (params, ...rest) => {
          params = normalizeCompletionOptions(params);
          try {
            const resp = await parsers.parse(params, ...rest);
            note(true, params?.model, resp?.usage);
            return resp;
          } catch (err) {
            note(false, params?.model, null);
            throw err;
          }
        },
        stream: (params, ...rest) => {
          params = normalizeCompletionOptions(params);
          const runner = streams.stream(params, ...rest);
          // Usage only exists on the final completion for streamed calls
          runner.finalChatCompletion().then(
            (final) => note(true, params?.model, final?.usage),
            () => note(false, params?.model, null),
          );
          return runner;
        },
      },
    },
  };
}

// ── Core translation ─────────────────────────────────────────────────
async function translateSrt(srtContent, options = {}, onProgress, apiKey) {
  ensureEsmReady();

  const {
    from: rawFrom,
    to: rawTo,
    model: rawModel,
    structuredMode = 'array',
    provider: requestedProvider,
    onLlmCall,
  } = options;

  const from = sanitizeTranslationLang(rawFrom, undefined);
  const to = sanitizeTranslationLang(rawTo, 'English');

  const model = sanitizeModel(rawModel || process.env.TRANSLATION_MODEL);

  const { openai, coolerChat } = getLLMClients(requestedProvider, apiKey);
  const trackedOpenai = wrapOpenAiForTracking(openai, onLlmCall);

  const srtArray = subtitleParser.fromSrt(srtContent);
  const lines = srtArray.map((x) => x.text);
  const total = lines.length;

  if (total > MAX_SRT_LINES) {
    throw new Error(`SRT file too large: ${total} lines exceeds maximum of ${MAX_SRT_LINES}`);
  }

  const translatorOptions = {
    createChatCompletionRequest: { model },
    batchSizes: [10, 100],
    historyPromptLength: 10,
    useModerator: false,
    prefixNumber: true,
    lineMatching: true,
    logLevel: process.env.LOG_LEVEL || 'info',
    structuredMode,
  };

  let translator;
  if (structuredMode === 'array') {
    translator = new TranslatorStructuredArray(
      { from, to },
      { openai: trackedOpenai, cooler: coolerChat },
      translatorOptions,
    );
  } else {
    translator = new Translator(
      { from, to },
      { openai: trackedOpenai, cooler: coolerChat },
      translatorOptions,
    );
  }

  let completed = 0;
  let lastReported = 0;
  for await (const output of translator.translateLines(lines)) {
    const srtEntry = srtArray[output.index - 1];
    srtEntry.text = output.finalTransform;
    completed = output.index;
    if (completed - lastReported >= 10 || completed === total) {
      onProgress?.({ completed, total });
      lastReported = completed;
    }
  }

  const outputSrt = subtitleParser.toSrt(srtArray);
  const usage = translator.usage;

  return {
    srt: outputSrt,
    stats: {
      model,
      linesTranslated: total,
      promptTokensUsed: translator.promptTokensUsed,
      completionTokensUsed: translator.completionTokensUsed,
      estimatedCost: usage.usedTokensPricing,
    },
  };
}

// ── Core segmentation (LLM-based word breakdown) ────────────────────
const SEGMENT_BATCH_SIZE = 10;
const SEGMENT_MAX_RETRIES = 3;
const SEGMENT_RETRY_DELAY_MS = 2000;
// Number of subtitle batches segmented in parallel within a single job.
// Each batch is one LLM call, so this is the number of concurrent API
// threads per track. 4 keeps us well under provider RPM limits while
// turning multi-hour sequential runs into minutes. Override with env var.
const SEGMENT_CONCURRENCY = Math.max(1, Number(process.env.SEGMENT_CONCURRENCY) || 4);
// Circuit breaker: if this many batches fail before any succeed, abort the
// whole run (e.g. API key invalid / provider down) rather than burning the
// daily quota on a file that can't be segmented.
const SEGMENT_FAILURE_ABORT_THRESHOLD = 5;

function validateWord(w) {
  if (!w || typeof w !== 'object') return null;
  const word = String(w.word ?? w.surface ?? w.term ?? '').trim();
  if (word.length === 0) return null;
  return {
    word,
    reading: String(w.reading ?? w.romanization ?? w.romaji ?? '').trim(),
    translation: String(w.translation ?? w.gloss ?? w.meaning ?? '').trim(),
    lemma: String(w.lemma ?? w.base_form ?? w.dictionary_form ?? word).trim() || word,
  };
}

function validateBatchResponse(parsed, batchLines, batchStart) {
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return {};
  const validated = {};
  for (let i = 0; i < batchLines.length; i++) {
    const key1 = String(batchStart + i + 1);
    const key2 = String(i + 1);
    const lineWords = parsed[key1] || parsed[key2];
    if (!Array.isArray(lineWords)) continue;
    const words = lineWords.map(validateWord).filter(Boolean);
    if (words.length > 0) validated[key1] = words;
  }
  return validated;
}

function parseSegmentJson(raw) {
  if (!raw || typeof raw !== 'string') return null;
  raw = raw.trim();
  if (raw.startsWith('```')) {
    raw = raw.replace(/^```(?:json)?\s*/i, '').replace(/\s*```\s*$/, '');
  }
  try { return JSON.parse(raw); } catch {}
  const start = raw.indexOf('{');
  const end = raw.lastIndexOf('}');
  if (start !== -1 && end !== -1 && end > start) {
    try { return JSON.parse(raw.slice(start, end + 1)); } catch {}
  }
  return null;
}

async function segmentSrt(srtContent, options = {}, onProgress, apiKey) {
  ensureEsmReady();

  const {
    model: rawModel,
    sourceLang: rawSourceLang = 'Japanese',
    provider: requestedProvider,
    // Resume support: batches already segmented in a previous run, keyed by
    // their starting line index (as a string). Failed batches are absent.
    completedBatches: rawCompletedBatches = {},
    videoId = null,
    srtHash = null,
    onLlmCall,
  } = options;

  const model = sanitizeModel(rawModel || process.env.SEGMENTATION_MODEL || process.env.TRANSLATION_MODEL);
  const sourceLang = sanitizeSourceLang(rawSourceLang);

  const { openai, coolerChat } = getLLMClients(requestedProvider, apiKey);
  const trackedOpenai = wrapOpenAiForTracking(openai, onLlmCall);

  const srtArray = subtitleParser.fromSrt(srtContent);
  const lines = srtArray.map((x) => x.text).filter((t) => t.trim().length > 0);
  const total = lines.length;

  if (total > MAX_SRT_LINES) {
    throw new Error(`SRT file too large: ${total} lines exceeds maximum of ${MAX_SRT_LINES}`);
  }

  if (total === 0) {
    return { segments: [], stats: { model, linesSegmented: 0, linesWithWords: 0, failedLines: 0, failedBatches: 0, complete: true } };
  }

  const systemPrompt =
    `You are a ${sourceLang} language word segmenter and annotator. ` +
    `Given a batch of numbered ${sourceLang} sentences, segment each sentence into individual words/tokens. ` +
    `For each sentence, return a JSON array of word objects. ` +
    `Each word object must have: "word" (surface/inflected form as it appears), "lemma" (dictionary/base form for lookups, e.g. verb infinitive, noun stem), "reading" (phonetic reading in hiragana/katakana), "translation" (concise English gloss). ` +
    `Exclude punctuation. Do not translate the whole sentence. ` +
    `Return a JSON object where keys are the sentence numbers (as strings) and values are the word arrays. ` +
    `Example: {"1": [{"word":"食べて","lemma":"食べる","reading":"たべて","translation":"eat (te-form)"},{"word":"は","lemma":"は","reading":"は","translation":"(topic marker)"}], "2": [...]}` +
    `\nReply with JSON only. No explanation, no code fences.`;

  // ── Validate the resume checkpoint ──────────────────────────────────
  // Keep only batches whose cached segments still line up with the current
  // SRT (defends against a stale or corrupt checkpoint that slipped past the
  // hash check). `completedBatches` is the live, mutable success map; it
  // accumulates newly-segmented batches and is what we checkpoint each time.
  const completedBatches = {};
  let resumedLines = 0;
  if (rawCompletedBatches && typeof rawCompletedBatches === 'object') {
    for (const [key, segs] of Object.entries(rawCompletedBatches)) {
      const batchStart = Number(key);
      if (!Number.isInteger(batchStart) || batchStart < 0 || batchStart >= total) continue;
      const batchEnd = Math.min(batchStart + SEGMENT_BATCH_SIZE, total);
      if (!Array.isArray(segs) || segs.length !== batchEnd - batchStart) continue;
      const aligned = segs.every((s, i) => s && s.text === lines[batchStart + i]);
      if (!aligned) continue;
      completedBatches[batchStart] = segs;
      resumedLines += segs.length;
    }
  }

  if (resumedLines > 0) {
    console.log(`[Segment] Resuming with ${resumedLines}/${total} lines already segmented for videoId=${videoId}`);
  }

  // Batches still needing work this run (in line order).
  const todo = [];
  for (let batchStart = 0; batchStart < total; batchStart += SEGMENT_BATCH_SIZE) {
    if (!(batchStart in completedBatches)) todo.push(batchStart);
  }

  const failedBatches = new Set();
  let runSuccesses = 0;          // batches that succeeded this run
  let processedLines = 0;        // lines attempted this run (success or fail)
  let aborted = false;           // circuit breaker tripped

  // Segment a single batch (one LLM call + retries). Returns true on success.
  const processBatch = async (batchStart) => {
    const batchEnd = Math.min(batchStart + SEGMENT_BATCH_SIZE, total);
    const batchLines = lines.slice(batchStart, batchEnd);
    const userContent = batchLines.map((line, i) => `${batchStart + i + 1}. ${line}`).join('\n');

    let validated = {};
    let batchSuccess = false;

    for (let attempt = 1; attempt <= SEGMENT_MAX_RETRIES; attempt++) {
      try {
        await coolerChat.cool();

        const completion = await trackedOpenai.chat.completions.create({
          model,
          messages: [
            { role: 'system', content: systemPrompt },
            { role: 'user', content: userContent },
          ],
          temperature: 0,
        });

        const raw = completion.choices?.[0]?.message?.content ?? '';
        const parsed = parseSegmentJson(raw);
        validated = validateBatchResponse(parsed, batchLines, batchStart);

        const validLineCount = Object.keys(validated).length;
        if (validLineCount > 0 || batchLines.every(l => l.replace(/[♪♫\s。、！？…]/g, '').length === 0)) {
          batchSuccess = true;
          break;
        }

        console.warn(`[Segment] Batch ${batchStart}-${batchEnd}: attempt ${attempt} returned 0 valid lines, retrying...`);
      } catch (err) {
        console.error(`[Segment] Batch ${batchStart}-${batchEnd}: attempt ${attempt} error: ${err.message}`);
        if (attempt < SEGMENT_MAX_RETRIES) {
          await new Promise(r => setTimeout(r, SEGMENT_RETRY_DELAY_MS * Math.pow(2, attempt - 1)));
        }
      }
    }

    if (batchSuccess) {
      completedBatches[batchStart] = batchLines.map((text, i) => ({
        lineIndex: batchStart + i,
        text,
        words: validated[String(batchStart + i + 1)] || [],
      }));
      runSuccesses++;
      // Persist progress so a future rerun skips this batch. JSON.stringify
      // captures a consistent snapshot even while sibling workers mutate the map.
      if (videoId) {
        writeSegmentCheckpoint(videoId, sourceLang, {
          totalLines: total,
          batchSize: SEGMENT_BATCH_SIZE,
          srtHash,
          lastUpdated: Date.now(),
          completedBatches,
        });
      }
    } else {
      failedBatches.add(batchStart);
      console.error(`[Segment] Batch ${batchStart}-${batchEnd}: all ${SEGMENT_MAX_RETRIES} attempts failed`);
      // Trip the breaker only while nothing has succeeded yet (systemic failure).
      if (failedBatches.size >= SEGMENT_FAILURE_ABORT_THRESHOLD && runSuccesses === 0) {
        aborted = true;
      }
    }

    processedLines += batchLines.length;
    onProgress?.({ completed: resumedLines + processedLines, total });
    return batchSuccess;
  };

  // ── Worker pool: at most SEGMENT_CONCURRENCY batches in flight ──────
  let cursor = 0;
  const worker = async () => {
    while (cursor < todo.length && !aborted) {
      const batchStart = todo[cursor++];
      await processBatch(batchStart);
    }
  };
  const workerCount = Math.min(SEGMENT_CONCURRENCY, todo.length);
  await Promise.all(Array.from({ length: workerCount }, () => worker()));

  if (aborted) {
    throw new Error(`Segmentation aborted: ${failedBatches.size} batches failed before any succeeded (provider may be unavailable)`);
  }

  // ── Merge every batch back into a single, line-ordered array ────────
  // Failed batches still emit their lines with empty word arrays so the UI
  // can render the subtitle text; the checkpoint keeps them out so a rerun
  // only re-segments the gaps.
  const results = [];
  let failedLines = 0;
  for (let batchStart = 0; batchStart < total; batchStart += SEGMENT_BATCH_SIZE) {
    if (completedBatches[batchStart]) {
      results.push(...completedBatches[batchStart]);
    } else {
      const batchEnd = Math.min(batchStart + SEGMENT_BATCH_SIZE, total);
      for (let i = batchStart; i < batchEnd; i++) {
        results.push({ lineIndex: i, text: lines[i], words: [] });
      }
      failedLines += batchEnd - batchStart;
    }
  }

  const segmentedCount = results.filter(r => r.words.length > 0).length;
  const complete = failedBatches.size === 0;
  console.log(`[Segment] Done: ${segmentedCount}/${total} lines with words, ${failedBatches.size} failed batches (${failedLines} lines), complete=${complete}, model=${model}`);

  return {
    segments: results,
    stats: {
      model,
      linesSegmented: total,
      linesWithWords: segmentedCount,
      failedLines,
      failedBatches: failedBatches.size,
      complete,
    },
  };
}

// ── Segment cache (disk-based) ──────────────────────────────────────
let SEGMENT_CACHE_DIR;
let SEGMENT_CHECKPOINT_DIR;

// Discard checkpoints older than 7 days - they are likely stale
const CHECKPOINT_MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000;

function initSegmentCacheDir(dataDir) {
  SEGMENT_CACHE_DIR = path.join(dataDir || path.join(__dirname, 'data'), 'segments');
  if (!fs.existsSync(SEGMENT_CACHE_DIR)) {
    fs.mkdirSync(SEGMENT_CACHE_DIR, { recursive: true });
  }
  SEGMENT_CHECKPOINT_DIR = path.join(dataDir || path.join(__dirname, 'data'), 'checkpoints');
  if (!fs.existsSync(SEGMENT_CHECKPOINT_DIR)) {
    fs.mkdirSync(SEGMENT_CHECKPOINT_DIR, { recursive: true });
  }
  console.log(colors.green, `[Subtitle] Segment cache directory: ${SEGMENT_CACHE_DIR}`);
  console.log(colors.green, `[Subtitle] Segment checkpoint directory: ${SEGMENT_CHECKPOINT_DIR}`);
}

function segmentCacheKey(videoId, sourceLang) {
  const lang = 'ja';
  // Hash videoId to prevent path traversal (user-controlled input)
  const safeId = crypto.createHash('sha256').update(String(videoId)).digest('hex');
  return `${safeId}_${lang}`;
}

function readSegmentCache(videoId, sourceLang) {
  if (!videoId || !SEGMENT_CACHE_DIR) return null;
  const filePath = path.join(SEGMENT_CACHE_DIR, `${segmentCacheKey(videoId, sourceLang)}.json`);
  try {
    if (fs.existsSync(filePath)) {
      const raw = fs.readFileSync(filePath, 'utf-8');
      return JSON.parse(raw);
    }
  } catch (err) {
    console.warn(`[SegmentCache] Failed to read cache for ${videoId}:`, err.message);
  }
  return null;
}

function writeSegmentCache(videoId, sourceLang, result) {
  if (!videoId || !SEGMENT_CACHE_DIR) return;
  const filePath = path.join(SEGMENT_CACHE_DIR, `${segmentCacheKey(videoId, sourceLang)}.json`);
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(result), 'utf-8');
    fs.renameSync(tmpPath, filePath); // atomic on same filesystem
    console.log(`[SegmentCache] Persisted result for ${segmentCacheKey(videoId, sourceLang)}`);
  } catch (err) {
    console.error(`[SegmentCache] Failed to write cache for ${videoId}:`, err.message);
    try { fs.unlinkSync(tmpPath); } catch {}
  }
}

/**
 * Normalize an on-disk checkpoint into the sparse batch form used by
 * segmentSrt: { totalLines, batchSize, completedBatches, completedLines }.
 * Supports both the current sparse format and the legacy contiguous format
 * ({ completedLines, segments: [...] }) so in-flight checkpoints survive a
 * deploy. Returns null when there is nothing usable.
 */
function normalizeCheckpoint(data) {
  if (!data || typeof data !== 'object') return null;
  const batchSize = Number(data.batchSize) || SEGMENT_BATCH_SIZE;
  const totalLines = Number(data.totalLines) || 0;

  // Current sparse format: { completedBatches: { [batchStart]: segments[] } }
  if (data.completedBatches && typeof data.completedBatches === 'object' && !Array.isArray(data.completedBatches)) {
    const completedBatches = {};
    let completedLines = 0;
    for (const [key, segs] of Object.entries(data.completedBatches)) {
      if (!Array.isArray(segs) || segs.length === 0) continue;
      completedBatches[key] = segs;
      completedLines += segs.length;
    }
    if (completedLines === 0) return null;
    return { totalLines, batchSize, completedBatches, completedLines };
  }

  // Legacy contiguous format: { completedLines, segments: [...] }
  if (typeof data.completedLines === 'number' && Array.isArray(data.segments)) {
    const segments = data.segments;
    const completedLines = Math.min(data.completedLines, segments.length);
    if (completedLines <= 0) return null;
    const completedBatches = {};
    for (let start = 0; start < completedLines; start += batchSize) {
      const slice = segments.slice(start, Math.min(start + batchSize, completedLines));
      if (slice.length > 0) completedBatches[start] = slice;
    }
    return { totalLines: totalLines || segments.length, batchSize, completedBatches, completedLines };
  }

  return null;
}

/**
 * Read a checkpoint for (videoId, sourceLang).
 * Pass expectedSrtHash to discard checkpoints from a different SRT submission.
 * Returns the normalized checkpoint (see normalizeCheckpoint) or null.
 */
function readSegmentCheckpoint(videoId, sourceLang, expectedSrtHash = null) {
  if (!videoId || !SEGMENT_CHECKPOINT_DIR) return null;
  const filePath = path.join(SEGMENT_CHECKPOINT_DIR, `${segmentCacheKey(videoId, sourceLang)}.json`);
  try {
    if (!fs.existsSync(filePath)) return null;
    const data = JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    // Discard if the checkpoint is too old
    if (data.lastUpdated && (Date.now() - data.lastUpdated) > CHECKPOINT_MAX_AGE_MS) {
      console.log(`[SegmentCheckpoint] Checkpoint for ${videoId} is older than 7 days, discarding`);
      clearSegmentCheckpoint(videoId, sourceLang);
      return null;
    }
    // Discard if SRT content changed since the checkpoint was written
    if (expectedSrtHash && data.srtHash && data.srtHash !== expectedSrtHash) {
      console.log(`[SegmentCheckpoint] SRT content changed for ${videoId}, discarding stale checkpoint`);
      clearSegmentCheckpoint(videoId, sourceLang);
      return null;
    }
    const normalized = normalizeCheckpoint(data);
    if (!normalized) {
      console.warn(`[SegmentCheckpoint] Malformed/empty checkpoint for ${videoId}, discarding`);
      return null;
    }
    // Sanity: completed work must not exceed the known total
    if (normalized.totalLines && normalized.completedLines > normalized.totalLines) {
      console.warn(`[SegmentCheckpoint] completedLines=${normalized.completedLines} > totalLines=${normalized.totalLines} for ${videoId}, discarding`);
      return null;
    }
    return normalized;
  } catch (err) {
    console.warn(`[SegmentCheckpoint] Failed to read checkpoint for ${videoId}:`, err.message);
  }
  return null;
}

function writeSegmentCheckpoint(videoId, sourceLang, data) {
  if (!videoId || !SEGMENT_CHECKPOINT_DIR) return;
  const filePath = path.join(SEGMENT_CHECKPOINT_DIR, `${segmentCacheKey(videoId, sourceLang)}.json`);
  const tmpPath = `${filePath}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(data), 'utf-8');
    fs.renameSync(tmpPath, filePath); // atomic on same filesystem
  } catch (err) {
    console.error(`[SegmentCheckpoint] Failed to write checkpoint for ${videoId}:`, err.message);
    try { fs.unlinkSync(tmpPath); } catch {}
  }
}

function clearSegmentCheckpoint(videoId, sourceLang) {
  if (!videoId || !SEGMENT_CHECKPOINT_DIR) return;
  const filePath = path.join(SEGMENT_CHECKPOINT_DIR, `${segmentCacheKey(videoId, sourceLang)}.json`);
  try {
    if (fs.existsSync(filePath)) fs.unlinkSync(filePath);
  } catch (err) {
    console.warn(`[SegmentCheckpoint] Failed to clear checkpoint for ${videoId}:`, err.message);
  }
}

// ── SRT Validator ────────────────────────────────────────────────────
function validateSrt(srtContent) {
  ensureEsmReady();
  const parsed = subtitleParser.fromSrt(srtContent);
  return parsed.length > 0;
}

// ── Module exports ───────────────────────────────────────────────────
module.exports = {
  sanitizeModel,
  wrapOpenAiForTracking,
  loadEsmDependencies,
  ensureEsmReady,
  translateSrt,
  segmentSrt,
  initSegmentCacheDir,
  readSegmentCache,
  writeSegmentCache,
  readSegmentCheckpoint,
  writeSegmentCheckpoint,
  clearSegmentCheckpoint,
  validateSrt,
  get isReady() { return esmReady; },
  get subtitleParser() { ensureEsmReady(); return subtitleParser; },
};
