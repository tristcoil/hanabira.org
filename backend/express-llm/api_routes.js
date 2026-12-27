/**
 * API Endpoints Module for Language Learning API
 * Contains all the API routes and their handlers
 */

const express = require('express');
const multer = require('multer');
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 } // 10MB max file size
});
const fs = require('fs');
const path = require('path');
const { OpenAI } = require("openai/index.mjs");
const { colors } = require('./utils');
const gptPrompts = require('./gpt_prompts');
const { MODELS, buildCompletionOptions } = require('./model_config');

// Create a router instead of using app directly
const router = express.Router();

/**
 * Create and configure API routes
 * @param {Object} deps - Dependencies needed by the routes
 * @returns {Object} - Express router with all API routes
 */
function initialize(deps) {
  const {
    openaiHelpers,
    deeplHelpers,
    imageHelpers,
    // localUser (static user, no auth) is applied at the app.use() mount level
    dirs,
    RATE_LIMITS,
    usageLogger
  } = deps;
  
  const GPT_MODEL_BASIC = MODELS.BASIC;
  const GPT_MODEL_ADVANCED = MODELS.ADVANCED;
  const GPT_MODEL_OCR = MODELS.OCR;

  // --- Request logging helpers (safe, redacted) --- //
  function previewText(str, max = 500) {
    if (typeof str !== 'string') return str;
    if (str.length <= max) return str;
    return str.slice(0, max) + `... [${str.length} chars]`;
  }

  function summarizeBody(body) {
    if (!body || typeof body !== 'object') return body;
    const out = {};
    for (const [k, v] of Object.entries(body)) {
      if (v == null) { out[k] = v; continue; }
      // Redact obvious secrets
      if (/api[_-]?key|token|authorization/i.test(k)) { out[k] = '[REDACTED]'; continue; }
      if (typeof v === 'string') {
        out[k] = previewText(v, 500);
      } else if (Array.isArray(v)) {
        out[k] = { type: 'array', length: v.length };
      } else if (typeof v === 'object') {
        out[k] = { type: 'object', keys: Object.keys(v).slice(0, 10) };
      } else {
        out[k] = v;
      }
    }
    return out;
  }

  // Log JSON requests for /v1/* (excludes file uploads)
  router.use('/v1', (req, res, next) => {
    // Only log JSON payloads here; file endpoints log inside handlers
    const ct = req.headers['content-type'] || '';
    const isJson = ct.includes('application/json');
    if (req.method === 'POST' && isJson) {
      const userEmail = req.userDetails?.email || req.user?.email || 'unknown';
      const ip = req.userDetails?.ip || req.headers['x-forwarded-for'] || req.connection?.remoteAddress;
      const logObj = {
        tag: 'REQ-DETAIL',
        endpoint: req.path,
        user: userEmail,
        ip,
        contentType: ct,
        body: summarizeBody(req.body)
      };
      try {
        console.log(JSON.stringify(logObj));
      } catch {
        console.log('REQ-DETAIL', req.path, userEmail);
      }
    }
    next();
  });

  // Middleware to log API usage and track quota
  const VALID_ENDPOINT_TYPES = new Set(['standard', 'heavy', 'deepl', 'mangaOcr', 'subtitleTranslation', 'segmentation']);
  const logUsageMiddleware = (endpointType = 'standard') => {
    if (!VALID_ENDPOINT_TYPES.has(endpointType)) {
      console.warn(`[logUsageMiddleware] Unknown endpointType "${endpointType}", defaulting to "standard"`);
      endpointType = 'standard';
    }
    return (req, res, next) => {
      const originalSend = res.send;
      const startTime = Date.now();

      res.send = function(data) {
        // CRITICAL: Guard against multiple send calls
        if (res.locals._usageLogged) {
          console.log(colors.yellow(`[WARNING] Duplicate res.send() detected for ${req.path} - skipping duplicate logging`));
          return originalSend.call(this, data);
        }
        res.locals._usageLogged = true;
        
        const responseTime = Date.now() - startTime;
        const userEmail = req.userDetails?.email;
        const endpoint = req.path || req.originalUrl;
        
        // Only log successful responses (2xx status codes)
        if (userEmail && res.statusCode >= 200 && res.statusCode < 300) {
          // Check if response is cached - use req.isCachedResponse set by cache-aware middleware
          // This is the authoritative source, set BEFORE rate limiting
          let cached = req.isCachedResponse || req.fromCache || false;
          
          // If data is provided, also check response body as fallback
          if (data && !cached) {
            try {
              const responseData = typeof data === 'string' ? JSON.parse(data) : data;
              cached = !!responseData.cached;
            } catch (e) {
              // If parsing fails, assume not cached
            }
          }
          
          // Log to usage logger if available (only for tracking, doesn't affect quota)
          if (usageLogger) {
            usageLogger.logApiCall(userEmail, endpoint, endpointType, cached, responseTime, req.userDetails?.id);
          }

          // Removed secondary in-memory tracking to avoid perceived double counting in logs.
          // Persistent quota + analytics handled exclusively by usageLogger now.
          
          // Log cached requests separately (for monitoring only)
          if (cached) {
            console.log(colors.cyan(`[CACHED] ${userEmail} - ${endpoint} (not counted toward quota)`));
          }
        }
        
        return originalSend.call(this, data);
      };
      
      next();
    };
  };

  // ------------------------------------------------------------------------------------- //
  // ---------------------- Factory for simple LLM endpoints ------------------------------ //
  // ------------------------------------------------------------------------------------- //

  /**
   * Register a simple POST endpoint that forwards userPrompt to OpenAI.
   * Eliminates boilerplate for the many endpoints that share the same pattern.
   *
   * @param {string} endpointPath - URL path segment after /v1/ (e.g. "synonyms")
   * @param {string} promptType   - Prompt key passed to handleOpenAIRequest
   * @param {string} model        - GPT model constant
   * @param {string} usageType    - 'standard' | 'heavy' (for quota tracking)
   * @param {object} [opts]
   * @param {boolean} [opts.logUser=false]      - Log user details on each request
   * @param {boolean} [opts.validateInput=false] - Return 400 if userPrompt is missing
   * @param {number}  [opts.errorStatus=400]    - HTTP status code for caught errors
   */
  function createLLMEndpoint(endpointPath, promptType, model, usageType = 'standard', opts = {}) {
    const { logUser = false, validateInput = false, errorStatus = 400 } = opts;

    router.post(`/v1/${endpointPath}`, logUsageMiddleware(usageType), async (req, res) => {
      try {
        if (logUser) {
          const { id, email, ip } = req.userDetails || { id: 'unknown', email: 'unknown', ip: 'unknown' };
          console.log(`${endpointPath} request from user ${id} (${email || 'unknown'}) at IP ${ip || 'unknown'}`);
        }

        const { userPrompt, forceRefresh = false, cacheOnly = false } = req.body;

        if (validateInput && !userPrompt) {
          return res.status(400).json({ error: `No text provided for ${endpointPath}` });
        }

        const response = await openaiHelpers.handleOpenAIRequest(userPrompt, promptType, model, forceRefresh, cacheOnly);
        res.send(response);
      } catch (error) {
        if (error.code === 'CACHE_MISS') {
          return res.status(404).json({ error: error.message, code: 'CACHE_MISS' });
        }
        if (errorStatus >= 500) {
          console.error(`${endpointPath} endpoint error:`, error);
          res.status(errorStatus).json({ error: error.message || `Internal server error processing ${endpointPath}` });
        } else {
          res.status(errorStatus).send({ error: error.message });
        }
      }
    });
  }

  // ------------------------------------------------------------------------------------- //
  // ---------------------------- DEEPL TRANSLATION API ---------------------------------- //
  // ------------------------------------------------------------------------------------- //

  // POST endpoint for translation
  router.post("/v1/deepl-translate", logUsageMiddleware('deepl'), async (req, res) => {
    const { japaneseText, text: textFallback } = req.body || {};
    const text = typeof japaneseText === 'string' ? japaneseText : textFallback;
    // Community Edition is Japanese-only: the source language is always ja.
    const sourceLang = 'ja';
    console.log("incoming payload length:", text ? text.length : 0);
    const MAX_LENGTH = 5000; // Align with DeepL helper and API constraints

    if (!text) {
      return res.status(400).json({ error: "No text provided (expected 'japaneseText')" });
    }

    if (text.length > MAX_LENGTH) {
      return res.status(400).json({
        error: `Text exceeds the maximum allowed length of ${MAX_LENGTH} characters`,
      });
    }

    if (!process.env.DEEPL_API_KEY) {
      console.error("DEEPL_API_KEY is not set");
      return res.status(500).json({ error: "DeepL API key missing. Set DEEPL_API_KEY in .env, then run: docker compose up -d" });
    }

    try {
      // Translate text to English using DeepL helper
      const result = await deeplHelpers.translateWithDeepL(
        text,
        sourceLang,
        "en-US"
      );
      res.json({ translatedText: result.text });
    } catch (error) {
      const msg = error?.message || String(error);
      console.error("DeepL translation error:", msg);

      if (msg.toLowerCase().includes("maximum length") || msg.toLowerCase().includes("exceeds")) {
        return res.status(400).json({ error: msg });
      }
      if (msg.toLowerCase().includes("call limit")) {
        return res.status(429).json({ error: msg });
      }
      if (msg.toLowerCase().includes("deepl api error")) {
        return res.status(502).json({ error: msg });
      }
      return res.status(500).json({ error: "Translation failed" });
    }
  });

  // ------------------------------------------------------------------------------------- //
  // ----------------------------------- GPT API Endpoints ------------------------------ //
  // ------------------------------------------------------------------------------------- //

    // Grammar endpoint
  createLLMEndpoint('grammar', 'grammar', GPT_MODEL_BASIC, 'standard', { logUser: true });

  // Word-in-context explanation (extension reader / mining panel)
  createLLMEndpoint('word-in-context', 'word-in-context', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true });

  // Manga volume vocabulary: one batched call explains the strings a dictionary
  // could not (contractions, dialect, SFX, names, OCR noise). Batched and
  // server-cached on purpose - the same volume must never cost twice.
  createLLMEndpoint('vocab-notes', 'vocab-notes', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true });

  // Translation endpoints
  createLLMEndpoint('translate', 'translation', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true, errorStatus: 500 });
  createLLMEndpoint('translate-to-english', 'translation-to-english', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true, errorStatus: 500 });
  createLLMEndpoint('translate-to-czech', 'translation-to-czech', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true, errorStatus: 500 });
  createLLMEndpoint('translate-side-by-side', 'translation-sbs', GPT_MODEL_BASIC, 'standard', { logUser: true, validateInput: true, errorStatus: 500 });

  // Summary & Sentiment
  createLLMEndpoint('summary', 'summary', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('summary-in-english', 'summary-in-english', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('key-phrases', 'key-phrases', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('difficulty-level', 'difficulty-level', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('vocabulary-list', 'vocabulary-list', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('comprehension-questions', 'comprehension-questions', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('cultural-notes', 'cultural-notes', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('speaking-style', 'speaking-style', GPT_MODEL_BASIC, 'standard', { logUser: true });
  createLLMEndpoint('sentiment', 'sentiment', GPT_MODEL_BASIC, 'standard', { logUser: true });

  // Vocabulary & Linguistics endpoints (standard quota, advanced model)
  createLLMEndpoint('verb-conjugation', 'verb-conjugation', GPT_MODEL_ADVANCED);
  createLLMEndpoint('word-similarity', 'word-similarity', GPT_MODEL_ADVANCED);
  createLLMEndpoint('synonyms', 'synonyms', GPT_MODEL_ADVANCED);
  createLLMEndpoint('antonyms', 'antonyms', GPT_MODEL_ADVANCED);
  createLLMEndpoint('hypernyms', 'hypernyms', GPT_MODEL_ADVANCED);
  createLLMEndpoint('hyponyms', 'hyponyms', GPT_MODEL_ADVANCED);
  createLLMEndpoint('collocations', 'collocations', GPT_MODEL_ADVANCED);
  createLLMEndpoint('part-of-speech', 'part-of-speech', GPT_MODEL_ADVANCED);
  createLLMEndpoint('idioms', 'idioms', GPT_MODEL_ADVANCED);
  createLLMEndpoint('idioms-hierarchy', 'idioms-hierarchy', GPT_MODEL_ADVANCED);
  createLLMEndpoint('pronounciation-similarity', 'pronounciation-similarity', GPT_MODEL_ADVANCED);

  // Flashcard endpoints (heavy quota, advanced model)
  createLLMEndpoint('flashcard-verb-conjugation', 'flashcard-verb-conjugation', GPT_MODEL_ADVANCED, 'heavy');
  createLLMEndpoint('flashcard-synonyms', 'flashcard-synonyms', GPT_MODEL_ADVANCED, 'heavy');
  createLLMEndpoint('flashcard-collocations', 'flashcard-collocations', GPT_MODEL_ADVANCED, 'heavy');

  // ------------------------------------------------------------------------------------- //
  // ------------------- KNOWLEDGE-CONSTRAINED CONVERSATION (§3) -------------------------- //
  // ------------------------------------------------------------------------------------- //
  //
  // "The only Japanese conversation partner that never uses a word you haven't
  // learned." The prompt asks the model to stay inside the learner's vocabulary;
  // this endpoint then TOKENIZES the reply and re-prompts on any violation,
  // because a prompt alone is a wish. That verification loop is the feature.
  //
  // Never cached: every turn depends on the conversation so far.

  // Grammatical glue is always allowed - particles, copula, and the handful of
  // verbs that carry conjugation. Constraining these would make natural
  // Japanese impossible rather than simple.
  const ALWAYS_ALLOWED = new Set([
    'は','が','を','に','で','と','も','の','か','ね','よ','や','へ','から','まで','より','など','ながら',
    'です','ます','だ','である','ない','ぬ','た','て','ます','ました','ません',
    'ある','いる','する','なる','くる','いく','おる','くださる','いたす',
    'この','その','あの','どの','こう','そう','ああ','どう',
    'ええ','はい','いいえ','うん','あの','えっと','まあ',
    '、','。','？','！','・','…','「','」',
  ]);

  const DICTIONARY_SERVICE_URL =
    process.env.DICTIONARY_SERVICE_URL || 'http://dictionary-db:5200';

  /** Dictionary-form tokens of a Japanese string, via the d-api MeCab service. */
  async function tokenizeJapanese(text) {
    const resp = await fetch(`${DICTIONARY_SERVICE_URL}/d-api/v1/parse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!resp.ok) throw new Error(`tokenizer returned ${resp.status}`);
    const data = await resp.json();
    // The service returns an array of base forms (see hanabira-dictionary).
    return Array.isArray(data) ? data : (data.words || data.tokens || []);
  }

  /** Content words in `text` that the learner has not learned. */
  async function findViolations(text, allowedSet) {
    let tokens;
    try {
      tokens = await tokenizeJapanese(text);
    } catch (e) {
      // Tokenizer down: we cannot verify, so we do not claim to have. The
      // caller surfaces `verified: false` rather than a false guarantee.
      console.warn('constrained-conversation: tokenizer unavailable -', e.message);
      return null;
    }
    const bad = [];
    for (const raw of tokens) {
      const token = String(raw || '').trim();
      if (!token) continue;
      // Skip anything without kana/kanji (punctuation, digits, latin).
      if (!/[ぁ-ゖァ-ヺー々〆一-鿿]/.test(token)) continue;
      if (ALWAYS_ALLOWED.has(token) || allowedSet.has(token)) continue;
      if (!bad.includes(token)) bad.push(token);
    }
    return bad;
  }

  function parseConversationJson(content) {
    const cleaned = String(content || '')
      .replace(/^```(?:json)?/i, '')
      .replace(/```$/, '')
      .trim();
    try {
      return JSON.parse(cleaned);
    } catch {
      // Model ignored the JSON contract - treat the whole reply as Japanese
      // rather than failing the turn outright.
      return { japanese: cleaned, english: '', newWordsUsed: [] };
    }
  }

  router.post("/v1/constrained-conversation", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const {
        knownWords = [],
        newWords = [],
        history = [],
        scenario = '',
        targetGrammar = '',
      } = req.body || {};

      if (!Array.isArray(knownWords) || knownWords.length < 10) {
        return res.status(400).json({
          error: 'Not enough known words yet - learn a few more before chatting.',
          code: 'VOCABULARY_TOO_SMALL',
        });
      }
      if (!process.env.OPENAI_API_KEY) {
        console.error(colors.red, 'Missing OPENAI_API_KEY');
        return res.status(500).json({ error: 'OpenAI API key missing. Set OPENAI_API_KEY in .env, then run: docker compose up -d' });
      }

      // Cap what we send: the prompt has to fit, and the most frequent words
      // are the ones a conversation actually needs.
      const allowedWords = knownWords.slice(0, 1200).map(String);
      const allowedNew = (Array.isArray(newWords) ? newWords : []).slice(0, 8).map(String);
      const allowedSet = new Set([...allowedWords, ...allowedNew]);

      const systemPrompt = gptPrompts.constrainedConversationPrompt({
        allowedWords,
        newWords: allowedNew,
        scenario,
        targetGrammar,
      });

      const messages = [{ role: 'system', content: systemPrompt }];
      for (const turn of history.slice(-10)) {
        if (!turn || typeof turn.text !== 'string') continue;
        messages.push({
          role: turn.role === 'partner' ? 'assistant' : 'user',
          content: turn.text.slice(0, 500),
        });
      }
      if (messages.length === 1) {
        messages.push({ role: 'user', content: 'Start the conversation.' });
      }

      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      let completion = await openai.chat.completions.create(
        buildCompletionOptions(GPT_MODEL_BASIC, messages, 400, 0.7)
      );
      let parsed = parseConversationJson(completion.choices[0]?.message?.content);

      // The verification loop - one retry naming the offending words.
      let violations = await findViolations(parsed.japanese, allowedSet);
      let verified = violations !== null;
      if (violations && violations.length > 0) {
        console.log(`constrained-conversation: retrying, violations = ${violations.join(',')}`);
        messages.push({ role: 'assistant', content: parsed.japanese || '' });
        messages.push({
          role: 'user',
          content: gptPrompts.constrainedConversationRetryPrompt(violations),
        });
        completion = await openai.chat.completions.create(
          buildCompletionOptions(GPT_MODEL_BASIC, messages, 400, 0.5)
        );
        const retryParsed = parseConversationJson(completion.choices[0]?.message?.content);
        const retryViolations = await findViolations(retryParsed.japanese, allowedSet);
        // Keep the retry only if it is genuinely cleaner.
        if (retryViolations && retryViolations.length < violations.length) {
          parsed = retryParsed;
          violations = retryViolations;
        }
      }

      res.json({
        japanese: parsed.japanese || '',
        english: parsed.english || '',
        newWordsUsed: Array.isArray(parsed.newWordsUsed) ? parsed.newWordsUsed : [],
        // Honest reporting: `verified` false means the tokenizer was
        // unreachable, so the vocabulary promise could not be checked.
        verified,
        violations: violations || [],
        model: GPT_MODEL_BASIC,
      });
    } catch (error) {
      console.error('constrained-conversation error:', error);
      res.status(500).json({ error: error.message || 'Conversation failed' });
    }
  });

  // Kanji mnemonic endpoint
  router.post("/v1/kanji-mnemonic", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const { kanji, meanings = [], radicals = [], readings = { on: [], kun: [] } } = req.body;

      if (!kanji) {
        return res.status(400).json({ error: "Kanji is required" });
      }

      const meaningStr = Array.isArray(meanings) ? meanings.join(', ') : String(meanings || '');
      const radicalsStr = Array.isArray(radicals)
        ? radicals.map(r => `${(r.character || '').trim()}(${(r.meaning || '').trim()})`).join(', ')
        : '';
      const onStr = Array.isArray(readings?.on) ? readings.on.join(', ') : '';
      const kunStr = Array.isArray(readings?.kun) ? readings.kun.join(', ') : '';

      // Keep userPrompt filename-safe for legacy disk cache
      // Avoid JSON in userPrompt to reduce risk of invalid filename chars
      const userPromptParts = [
        `Kanji: ${kanji}`,
        `Meanings: ${meaningStr}`,
        `Radicals: ${radicalsStr || 'unknown'}`,
        `Onyomi: ${onStr || '-'}`,
        `Kunyomi: ${kunStr || '-'}`
      ];
      const userPrompt = userPromptParts.join(' | ');

      const response = await openaiHelpers.handleOpenAIRequest(
        userPrompt,
        "kanji-mnemonic",
        GPT_MODEL_BASIC
      );

      const raw = response.choices?.[0]?.message?.content?.trim() || "";
      // Strip code-fences if present
      let clean = raw;
      if (clean.startsWith('```json')) clean = clean.slice(7);
      if (clean.endsWith('```')) clean = clean.slice(0, -3);
      clean = clean.trim();

      let parsed;
      try {
        parsed = JSON.parse(clean);
      } catch (e) {
        // Fallback to raw text if not JSON
        parsed = { mnemonic: raw, story: "", keywords: [] };
      }

      return res.json({
        mnemonic: parsed.mnemonic || "",
        story: parsed.story || "",
        keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
        model: response.model,
        cached: !!response.cached
      });
    } catch (error) {
      console.error("Kanji mnemonic endpoint error:", error);
      res.status(500).json({ error: error.message || "Internal server error generating mnemonic" });
    }
  });

  // Example sentences endpoint (backward compatible)
  router.post("/v1/example-sentences", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const { word } = req.body;
      
      // Simple validation
      if (!word) {
        return res.status(400).json({ error: "Word is required" });
      }
      
      if (word.length > 30) {
        return res.status(400).json({ error: "Word too long" });
      }
      
      // Call API with the old-compatible prompt type and raw word (no language suffix)
      const response = await openaiHelpers.handleOpenAIRequest(
        word,
        "example-sentence",
        GPT_MODEL_BASIC
      );
      
      // Extract and normalize the response to the legacy shape
      const content = response.choices?.[0]?.message?.content?.trim() || "";
      let parsedContent;
      try {
        // Remove markdown code blocks if present
        let clean = content;
        if (clean.startsWith('```json')) clean = clean.slice(7);
        if (clean.endsWith('```')) clean = clean.slice(0, -3);
        clean = clean.trim();
        parsedContent = JSON.parse(clean);
      } catch (e) {
        // Fallback if not valid JSON: return raw content as all three fields
        parsedContent = {
          sentence: content,
          romaji: content,
          translation: content
        };
      }
      
      // Some prompts may return arrays or nested objects; try to extract keys
      const sentence = parsedContent.sentence || parsedContent.text || parsedContent.example || "";
      const romaji = parsedContent.romaji || parsedContent.romanization || parsedContent.reading || "";
      const translation = parsedContent.translation || parsedContent.translatedText || "";
      
      return res.json({ sentence, romaji, translation });
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

  // Legacy alias matching old backend
  router.post("/v1/generate-example", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const { word } = req.body;
      
      if (!word) {
        return res.status(400).json({ error: "No word provided" });
      }
      
      const response = await openaiHelpers.handleOpenAIRequest(
        word,
        "example-sentence",
        GPT_MODEL_BASIC
      );
      
      const content = response.choices?.[0]?.message?.content?.trim() || "";
      let parsedContent;
      try {
        let clean = content;
        if (clean.startsWith('```json')) clean = clean.slice(7);
        if (clean.endsWith('```')) clean = clean.slice(0, -3);
        clean = clean.trim();
        parsedContent = JSON.parse(clean);
      } catch (error) {
        return res.status(500).json({ 
          error: "Failed to parse example sentence response",
          sentence: "Could not generate example sentence."
        });
      }
      
      return res.json({
        sentence: parsedContent.sentence,
        romaji: parsedContent.romaji || parsedContent.romanization,
        translation: parsedContent.translation
      });
    } catch (error) {
      console.error("Error generating example sentence:", error);
      res.status(500).json({ 
        error: "Error generating example sentence", 
        sentence: "Error generating example sentence." 
      });
    }
  });

  // Parse tree endpoint
  router.post("/v1/parse-tree", logUsageMiddleware('standard'), async (req, res) => {
    try {
      // Access user details (set by the localUser middleware) for logging
      const { id, email, ip } = req.userDetails || {};
      console.log(`Parse tree request from user ${id} (${email || 'unknown'}) at IP ${ip || 'unknown'}`);
      
      const { sentence, language = "Japanese", userId, forceRefresh = false } = req.body;
      
      // Validate sentence length to prevent abuse
      if (!sentence) {
        return res.status(400).send({ error: "Sentence is required." });
      }
      
      if (sentence.length > 200) {
        return res.status(400).send({ error: "Sentence is too long (max 200 characters)" });
      }
      
      // Logging
      console.log(
        `Parse-tree request for user: ${userId}, language: ${language}, forceRefresh: ${forceRefresh}`
      );
      
      // Select prompt type based on language
      let promptType = "parse-tree"; // Default for Japanese
      if (language === "English") {
        promptType = "parse-tree-english";
      } else if (language === "Czech") {
        promptType = "parse-tree-czech";
      }
      
      // Call API with the right prompt type, including forceRefresh
      const response = await openaiHelpers.handleOpenAIRequest(
        sentence,
        promptType,
        GPT_MODEL_ADVANCED,
        forceRefresh
      );
      
      // Send the full OpenAI response to match the behavior in main_server_OLD.js
      res.send(response);
    } catch (error) {
      res.status(400).send({ error: error.message });
    }
  });

  // Morphology endpoint
  router.post("/v1/morphology", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const { sentence, language = "Japanese" } = req.body;
      
      // Validate sentence length to prevent abuse
      if (!sentence) {
        return res.status(400).json({ error: "Sentence is required" });
      }
      
      if (sentence.length > 200) {
        return res.status(400).json({ error: "Sentence is too long (max 200 characters)" });
      }
      
      // Format prompt
      const formattedPrompt = `${sentence} (${language})`;
      
      // Call API with the right prompt type
      const response = await openaiHelpers.handleOpenAIRequest(
        formattedPrompt,
        "morphology",
        GPT_MODEL_BASIC
      );
      
      // Send the full OpenAI response to match the behavior in main_server_OLD.js
      res.send(response);
    } catch (error) {
      res.status(500).json({ error: error.message });
    }
  });

// TODO- delete images upon transcription completion or after a timeout

  // Book OCR endpoint
  router.post("/v1/book-ocr", upload.single('image'), logUsageMiddleware('heavy'), async (req, res) => {
    try {
      // Access user details (static local user) for logging
      const userId = req.user?.id || 'anonymous';
      const userEmail = req.user?.email || 'unknown';
      const userIp = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
      console.log(`Book OCR request from user ${userId} (${userEmail}) at IP ${userIp}`);
      
      if (!req.file) {
        return res.status(400).json({ error: 'No image uploaded' });
      }
      
      // Check if we're within API call limits
      if (!openaiHelpers.isWithinCallLimit()) {
        console.log(colors.bgRed(`🚫 OPENAI API CALL LIMIT REACHED - Total calls: ${openaiHelpers.readCallCount()}/${RATE_LIMITS.OPENAI_API_CALL_LIMIT}`));
        return res.status(429).json({
          error: `OpenAI API call limit of ${RATE_LIMITS.OPENAI_API_CALL_LIMIT} has been reached. Please try again later.`
        });
      }
      
      // Increment the API call count
      openaiHelpers.incrementCallCount();
      
      // Process the uploaded image
      const processedImage = await imageHelpers.processImage(req.file.buffer, userId);
      
      // Convert image to base64 for OpenAI
      let imageBuffer;
      try {
        imageBuffer = fs.readFileSync(processedImage.path);
      } catch (readErr) {
        console.error(`Failed to read processed image at ${processedImage.path}:`, readErr.message);
        return res.status(500).json({ success: false, error: 'Failed to read processed image' });
      }
      const base64Image = imageBuffer.toString('base64');
      
      // Create prompt with image - UPDATED to explicitly mention Japanese AND English text
      const messages = [
        {
          role: "system",
          content: gptPrompts.bookOcrPrompt,
        },
        {
          role: "user",
          content: [
            {
              type: "text",
              text: "The user has provided this image and requests a transcription of all text for accessibility and personal study. Please transcribe ALL visible text as-is, including both Japanese (kanji, hiragana, katakana) AND English content (vocabulary translations, glosses, grammar notes). Preserve line breaks and the general layout.",
            },
            {
              type: "image_url",
              image_url: {
                url: `data:image/webp;base64,${base64Image}`,
                detail: "high" // Set high detail for better OCR results
              },
            },
          ],
        },
      ];
      
      // Generate a cache key for this request
      const cacheKey = `book-ocr-${processedImage.hash}`;
      const refusalRegex = /(i['’]m sorry|i cannot|i can[’']t|cannot help|can[’']t help|i apologize|i['’]m unable|i am unable|unfortunately.{0,20}(?:cannot|can[’']t|unable))/i;
      
      // Check if we have a cached response
      const forceRefresh = req.body.forceRefresh === 'true';
      if (!forceRefresh) {
        const cachedResponse = openaiHelpers.getCachedResponse(cacheKey);
        if (cachedResponse) {
          // If cache contains an LLM refusal, ignore and proceed to regenerate
          if (cachedResponse.text && refusalRegex.test(cachedResponse.text)) {
            console.warn('Book OCR: cached response is a refusal; ignoring cache and regenerating');
            try {
              if (dirs.vocabDir) {
                const cacheFilePath = path.join(dirs.vocabDir, `${cacheKey}.json`);
                if (fs.existsSync(cacheFilePath)) fs.unlinkSync(cacheFilePath);
              }
            } catch (e) {
              console.warn('Book OCR: failed to remove refusal cache file:', e?.message);
            }
          } else {
            console.log(colors.blue, 'Using cached book OCR response');
            return res.json({
              ...cachedResponse,
              imageInfo: processedImage,
            });
          }
        }
      }
      
      // Call OpenAI with vision model
      if (!process.env.OPENAI_API_KEY) {
        console.error(colors.red, 'Missing OPENAI_API_KEY');
        return res.status(500).json({ 
          success: false,
          error: 'OpenAI API key missing. Set OPENAI_API_KEY in .env, then run: docker compose up -d' 
        });
      }
      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      
      const completion = await openai.chat.completions.create(
        buildCompletionOptions(GPT_MODEL_OCR, messages, 4000, 0.1)
      );
      
      // Extract the content from the response
      let content = completion.choices[0]?.message?.content || "";
      
      // Detect a potential refusal and try a single retry with clearer framing
      if (refusalRegex.test(content)) {
        console.warn('Book OCR: initial response appears to be a refusal; retrying with accessibility framing');
        const retryMessages = [
          {
            role: 'system',
            content: 'You are a neutral OCR transcription tool. The user has supplied the image and is requesting a transcription for accessibility and personal study purposes. Transcribing user-provided content is allowed. Output only the transcribed text, preserving line breaks. Do not add commentary.'
          },
          {
            role: 'user',
            content: [
              { type: 'text', text: 'Transcribe ALL text present, including both Japanese AND English text. Preserve line breaks and spacing as best as possible. Output plain text only.' },
              { type: 'image_url', image_url: { url: `data:image/webp;base64,${base64Image}`, detail: 'high' } }
            ]
          }
        ];
        const retry = await openai.chat.completions.create(
          buildCompletionOptions(GPT_MODEL_OCR, retryMessages, 4000, 0.1)
        );
        const retryContent = retry.choices[0]?.message?.content || "";
        if (!refusalRegex.test(retryContent)) {
          content = retryContent;
        } else {
          // If still refused, return an explicit error without caching
          return res.status(403).json({
            success: false,
            error: 'The model refused to transcribe this image. Try cropping the image to only the text area and try again.'
          });
        }
      }
      
      // Prepare response object
      const response = {
        success: true,
        text: content,
        model: GPT_MODEL_OCR,
        cached: false,
        imageInfo: processedImage,
      };
      
      // Cache the response (only cache if not a refusal and we have non-empty text)
      if (response.text && !refusalRegex.test(response.text)) {
        openaiHelpers.setCachedResponse(cacheKey, response);
        
        // Also cache to disk if path is available
        if (dirs.vocabDir) {
          const cacheFilePath = path.join(dirs.vocabDir, `${cacheKey}.json`);
          fs.writeFileSync(cacheFilePath, JSON.stringify({
            text: response.text,
            timestamp: Date.now()
          }));
        }
      }
      
      res.json(response);

      // Clean up processed image file
      try { fs.unlinkSync(processedImage.path); } catch {}
    } catch (error) {
      console.error('Error in book OCR endpoint:', error);
      res.status(500).json({ 
        success: false,
        error: error.message 
      });
    }
  });

  // Light Novel OCR endpoint (verbatim transcript only)
  router.post("/v1/light-novel-ocr", upload.single('image'), logUsageMiddleware('heavy'), async (req, res) => {
    try {
      const userId = req.user?.id || 'anonymous';
      const userEmail = req.user?.email || 'unknown';
      const userIp = req.headers['x-forwarded-for'] || req.connection.remoteAddress;
      console.log(`Light Novel OCR request from user ${userId} (${userEmail}) at IP ${userIp}`);

      if (!req.file) {
        return res.status(400).json({ error: 'No image uploaded' });
      }

      if (!openaiHelpers.isWithinCallLimit()) {
        console.log(colors.bgRed(`🚫 OPENAI API CALL LIMIT REACHED - Total calls: ${openaiHelpers.readCallCount()}/${RATE_LIMITS.OPENAI_API_CALL_LIMIT}`));
        return res.status(429).json({
          error: `OpenAI API call limit of ${RATE_LIMITS.OPENAI_API_CALL_LIMIT} has been reached. Please try again later.`
        });
      }

      openaiHelpers.incrementCallCount();

      const processedImage = await imageHelpers.processImage(req.file.buffer, userId);
      let imageBuffer;
      try {
        imageBuffer = fs.readFileSync(processedImage.path);
      } catch (readErr) {
        console.error(`Failed to read processed image at ${processedImage.path}:`, readErr.message);
        return res.status(500).json({ success: false, error: 'Failed to read processed image' });
      }
      const base64Image = imageBuffer.toString('base64');

      const messages = [
        { role: 'system', content: gptPrompts.lightNovelOcrPrompt },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'The user provided this image and requests a verbatim transcript of the light novel prose. Do not add furigana, romaji, or translations. Keep line breaks exactly.' },
            { type: 'image_url', image_url: { url: `data:image/webp;base64,${base64Image}`, detail: 'high' } }
          ]
        }
      ];

      const cacheKey = `light-novel-ocr-${processedImage.hash}`;
      const refusalRegex = /(i['’]m sorry|i cannot|i can[’']t|cannot help|can[’']t help|i apologize|i['’]m unable|i am unable|unfortunately.{0,20}(?:cannot|can[’']t|unable))/i;

      const forceRefresh = req.body.forceRefresh === 'true';
      if (!forceRefresh) {
        const cached = openaiHelpers.getCachedResponse(cacheKey);
        if (cached) {
          if (cached.text && refusalRegex.test(cached.text)) {
            console.warn('Light Novel OCR: cached refusal; ignoring and regenerating');
            try {
              if (dirs.vocabDir) {
                const cacheFilePath = path.join(dirs.vocabDir, `${cacheKey}.json`);
                if (fs.existsSync(cacheFilePath)) fs.unlinkSync(cacheFilePath);
              }
            } catch {}
          } else {
            return res.json({ ...cached, imageInfo: processedImage });
          }
        }
      }

      if (!process.env.OPENAI_API_KEY) {
        console.error(colors.red, 'Missing OPENAI_API_KEY');
        return res.status(500).json({ success: false, error: 'OpenAI API key missing. Set OPENAI_API_KEY in .env, then run: docker compose up -d' });
      }

      const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
      const completion = await openai.chat.completions.create(
        buildCompletionOptions(GPT_MODEL_OCR, messages, 4000, 0)
      );

      let content = completion.choices[0]?.message?.content || '';

      if (refusalRegex.test(content)) {
        console.warn('Light Novel OCR: initial refusal; retrying');
        const retry = await openai.chat.completions.create(
          buildCompletionOptions(GPT_MODEL_OCR, [
            { role: 'system', content: 'You are a neutral OCR transcription tool. The user supplied the image and requests a verbatim transcript for accessibility. Output only the exact text seen, preserving line breaks. No commentary.' },
            { role: 'user', content: [
              { type: 'text', text: 'Transcribe exactly. Output only the printed Japanese characters, preserving line breaks.' },
              { type: 'image_url', image_url: { url: `data:image/webp;base64,${base64Image}`, detail: 'high' } }
            ]}
          ], 4000, 0)
        );
        const retryContent = retry.choices[0]?.message?.content || '';
        if (!refusalRegex.test(retryContent)) {
          content = retryContent;
        } else {
          return res.status(403).json({ success: false, error: 'The model refused to transcribe this image.' });
        }
      }

      const response = { success: true, text: content, model: GPT_MODEL_OCR, cached: false, imageInfo: processedImage };

      if (response.text && !refusalRegex.test(response.text)) {
        openaiHelpers.setCachedResponse(cacheKey, response);
        if (dirs.vocabDir) {
          const cacheFilePath = path.join(dirs.vocabDir, `${cacheKey}.json`);
          fs.writeFileSync(cacheFilePath, JSON.stringify({ text: response.text, timestamp: Date.now() }));
        }
      }

      res.json(response);

      // Clean up processed image file
      try { fs.unlinkSync(processedImage.path); } catch {}
    } catch (error) {
      console.error('Error in light novel OCR endpoint:', error);
      res.status(500).json({ success: false, error: error.message });
    }
  });

  // Kanji reading vocabulary endpoint
  router.post("/v1/kanji-reading-vocab", logUsageMiddleware('standard'), async (req, res) => {
    try {
      const { kanji, meanings = [], readings = { on: [], kun: [] }, jlptLevel } = req.body;

      if (!kanji) {
        return res.status(400).json({ error: "Kanji is required" });
      }

      const meaningStr = Array.isArray(meanings) ? meanings.join(', ') : String(meanings || '');
      const onStr = Array.isArray(readings?.on) ? readings.on.join(', ') : '';
      const kunStr = Array.isArray(readings?.kun) ? readings.kun.join(', ') : '';

      const parts = [
        `Kanji: ${kanji}`,
        `Meanings: ${meaningStr}`,
        `Onyomi: ${onStr || '-'}`,
        `Kunyomi: ${kunStr || '-'}`,
      ];
      if (jlptLevel) parts.push(`JLPT: ${jlptLevel}`);
      const userPrompt = parts.join(' | ');

      const response = await openaiHelpers.handleOpenAIRequest(
        userPrompt,
        "kanji-reading-vocab",
        GPT_MODEL_BASIC
      );

      const raw = response.choices?.[0]?.message?.content?.trim() || "";
      // Strip code fences
      let clean = raw;
      if (clean.startsWith('```json')) clean = clean.slice(7);
      if (clean.endsWith('```')) clean = clean.slice(0, -3);
      clean = clean.trim();

      let parsed = { on: [], kun: [] };
      try {
        parsed = JSON.parse(clean);
      } catch (e) {
        // try to salvage minimal info if it's not JSON
        parsed = { on: [], kun: [] };
      }

      // Normalize arrays
      const norm = (arr) => Array.isArray(arr) ? arr.map(item => ({
        word: item.word || "",
        reading: item.reading || "",
        meaning: item.meaning || "",
        sentence: item.sentence || item.example || "",
        romaji: item.romaji || item.romanization || "",
        translation: item.translation || ""
      })) : [];

      // Helper: convert Katakana to Hiragana
      const toHiragana = (str = '') => str.replace(/[ァ-ン]/g, c => String.fromCharCode(c.charCodeAt(0) - 0x60));
      // Helper: strip dots (okurigana markers), interpuncts and spaces, unify kana to hiragana
      const cleanKana = (str = '') => toHiragana(String(str))
        .replace(/[\.・\s]/g, '')
        .trim();

      const expectedOn = (Array.isArray(readings?.on) ? readings.on : []).map(cleanKana).filter(Boolean);
      const expectedKun = (Array.isArray(readings?.kun) ? readings.kun : []).map(cleanKana).filter(Boolean);

      const containsKanji = (word = '') => String(word).includes(kanji);
      const sentenceHasKanji = (s = '') => String(s).includes(kanji);
      const matchesReading = (readingStr = '', expectedList = []) => {
        const r = cleanKana(readingStr);
        if (!expectedList.length) return true; // if not provided, don't filter by reading
        return expectedList.some(exp => r.includes(exp));
      };

      const onItemsAll = norm(parsed.on);
      const kunItemsAll = norm(parsed.kun);

      // Filter: must include the kanji in the word AND in the sentence, and reading must match
      const onItems = onItemsAll.filter(it => containsKanji(it.word) && sentenceHasKanji(it.sentence) && matchesReading(it.reading, expectedOn));
      const kunItems = kunItemsAll.filter(it => containsKanji(it.word) && sentenceHasKanji(it.sentence) && matchesReading(it.reading, expectedKun));

      return res.json({
        on: onItems,
        kun: kunItems,
        model: response.model,
        cached: !!response.cached
      });
    } catch (error) {
      console.error("Kanji reading vocab endpoint error:", error);
      res.status(500).json({ error: error.message || "Internal server error generating vocabulary" });
    }
  });

  // ===== User and Rate Limiting Routes =====
  
  // GET endpoint for usage history (time-series data for graphs)
  router.get("/v1/user-usage-history", async (req, res) => {
    try {
      const userEmail = req.userDetails?.email;
      
      if (!userEmail) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      if (!usageLogger) {
        return res.status(503).json({ error: 'Usage logging not available' });
      }

      const days = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365); // Default 30, max 365
      const usage = usageLogger.getUserUsage(userEmail, days);
      
      // Transform data for frontend charts
      const dailyData = [];
      Object.entries(usage.daily).forEach(([date, data]) => {
        dailyData.push({
          date,
          total: data.totalCalls,
          standard: data.standardCalls,
          heavy: data.heavyCalls,
          cached: data.cachedCalls
        });
      });

      res.json({
        totalCalls: usage.totalCalls,
        firstSeen: usage.firstSeen,
        dailyData: dailyData.sort((a, b) => a.date.localeCompare(b.date)),
        periodDays: days
      });
    } catch (error) {
      console.error('Error in usage history endpoint:', error);
      res.status(500).json({ error: 'Unable to fetch usage history' });
    }
  });

  // GET endpoint for endpoint breakdown
  router.get("/v1/user-usage-breakdown", async (req, res) => {
    try {
      const userEmail = req.userDetails?.email;
      
      if (!userEmail) {
        return res.status(401).json({ error: 'Not authenticated' });
      }

      if (!usageLogger) {
        return res.status(503).json({ error: 'Usage logging not available' });
      }

      const days = Math.min(Math.max(parseInt(req.query.days) || 30, 1), 365);
      const usage = usageLogger.getUserUsage(userEmail, days);
      
      // Transform endpoint data for charts
      const endpointData = [];
      Object.entries(usage.endpoints).forEach(([endpoint, count]) => {
        // Clean up endpoint names for display
        const name = endpoint.replace('/v1/', '').replace(/-/g, ' ');
        endpointData.push({
          endpoint: name,
          fullPath: endpoint,
          count,
          percentage: usage.totalCalls > 0 ? Math.round((count / usage.totalCalls) * 100) : 0
        });
      });

      // Sort by count descending
      endpointData.sort((a, b) => b.count - a.count);

      res.json({
        endpoints: endpointData,
        totalEndpoints: endpointData.length,
        periodDays: days
      });
    } catch (error) {
      console.error('Error in usage breakdown endpoint:', error);
      res.status(500).json({ error: 'Unable to fetch usage breakdown' });
    }
  });

  // Return the configured router
  return router;
}

// Export the initialization function
module.exports = initialize;
