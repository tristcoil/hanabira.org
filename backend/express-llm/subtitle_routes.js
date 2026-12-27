/**
 * Subtitle Translation & Segmentation Routes
 * 
 * Queue-based async processing for SRT subtitle translation and
 * word segmentation. Supports SSE for real-time progress updates.
 * 
 * Migrated from subtitle-translator microservice.
 * Mounted at /llm-api/v1/subtitle/ in main_server.js.
 */

const express = require('express');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const { colors } = require('./utils');
const subtitleHelpers = require('./subtitle_helpers');

// ── Subtitles directory (shared volume with Flask for SRT files) ────
const SUBTITLES_DIR = process.env.SUBTITLES_DIR || path.join(__dirname, 'subtitles');
// In Docker: flask-dynamic-db:5100. In local dev: localhost:5100 (Flask default port).
const FLASK_API_BASE = process.env.FLASK_API_URL || 'http://localhost:5100';

/**
 * Extract YouTube video ID from a URL.
 * Mirrors the Python extract_video_id() in Flask server.py.
 */
function extractVideoId(url) {
  try {
    const urlObj = new URL(url.includes('://') ? url : `https://${url}`);
    const hostname = (urlObj.hostname || '').replace('www.', '');

    if (hostname === 'youtu.be') {
      const vid = urlObj.pathname.replace(/^\//, '');
      if (/^[0-9A-Za-z_-]{11}$/.test(vid)) return vid;
    }

    if (['youtube.com', 'm.youtube.com', 'music.youtube.com', 'youtube-nocookie.com'].includes(hostname)) {
      const v = urlObj.searchParams.get('v');
      if (v && /^[0-9A-Za-z_-]{11}$/.test(v)) return v;

      const parts = urlObj.pathname.split('/').filter(Boolean);
      if (parts.length >= 2 && ['embed', 'v', 'shorts', 'live', 'e'].includes(parts[0])) {
        if (/^[0-9A-Za-z_-]{11}$/.test(parts[1])) return parts[1];
      }
    }
  } catch { /* fall through to regex */ }

  const m = url.match(/(?:v=|\/|v=)([0-9A-Za-z_-]{11})(?:[?&#]|$)/);
  if (m) return m[1];

  return null;
}

/**
 * Read a cached SRT file from the shared subtitles volume.
 * Path: SUBTITLES_DIR/{videoId}_{lang}.srt
 */
function readSrtFromDisk(videoId, lang) {
  // Validate to prevent path traversal
  if (!/^[0-9A-Za-z_-]{1,20}$/.test(videoId)) return null;
  if (!/^[a-z]{2}$/.test(lang)) return null;
  const filePath = path.join(SUBTITLES_DIR, `${videoId}_${lang}.srt`);
  try {
    if (fs.existsSync(filePath)) {
      return fs.readFileSync(filePath, 'utf-8');
    }
  } catch (err) {
    console.error(`[SegmentVideo] Failed to read SRT ${filePath}:`, err.message);
  }
  return null;
}

/**
 * Read Flask-format segmentation cache from the shared subtitles volume.
 * Flask caches at: subtitles/{videoId}_{lang}_segments.json
 */
function readFlaskSegmentCache(videoId, lang) {
  if (!/^[0-9A-Za-z_-]{1,20}$/.test(videoId)) return null;
  if (!/^[a-z]{2}$/.test(lang)) return null;
  const filePath = path.join(SUBTITLES_DIR, `${videoId}_${lang}_segments.json`);
  try {
    if (fs.existsSync(filePath)) {
      return JSON.parse(fs.readFileSync(filePath, 'utf-8'));
    }
  } catch (err) {
    console.warn(`[SegmentVideo] Failed to read Flask segment cache ${filePath}:`, err.message);
  }
  return null;
}

/**
 * Write translated English SRT to the shared subtitles volume.
 * Path: SUBTITLES_DIR/{videoId}_en.srt
 * This ensures Flask and future direct requests find the cached translation.
 */
function writeTranslatedSrtToDisk(videoId, srtContent) {
  if (!videoId || !srtContent) return;
  if (!/^[0-9A-Za-z_-]{1,20}$/.test(videoId)) return;
  const filePath = path.join(SUBTITLES_DIR, `${videoId}_en.srt`);
  try {
    if (!fs.existsSync(SUBTITLES_DIR)) {
      fs.mkdirSync(SUBTITLES_DIR, { recursive: true });
    }
    fs.writeFileSync(filePath, srtContent, 'utf-8');
    console.log(`[TranslateVideo] Cached English SRT for ${videoId}`);
  } catch (err) {
    console.error(`[TranslateVideo] Failed to write English SRT for ${videoId}:`, err.message);
  }
}

/**
 * Read cached English SRT from the shared subtitles volume.
 */
function readEnglishSrtFromDisk(videoId) {
  if (!/^[0-9A-Za-z_-]{1,20}$/.test(videoId)) return null;
  const filePath = path.join(SUBTITLES_DIR, `${videoId}_en.srt`);
  try {
    if (fs.existsSync(filePath)) {
      const content = fs.readFileSync(filePath, 'utf-8');
      if (content && content.trim()) return content;
    }
  } catch (err) {
    console.error(`[TranslateVideo] Failed to read English SRT ${filePath}:`, err.message);
  }
  return null;
}

/**
 * Fetch subtitles from Flask and cache to disk.
 * Fallback when SRT file is not found on the shared volume.
 * Flask will download from YouTube and save to disk as a side effect.
 * Returns { srt, error } where srt is the content or null, and error is
 * any human-readable error message from Flask (e.g. "no subtitles available").
 */
async function fetchSubtitlesViaFlask(videoUrl, lang, authHeader) {
  const url = `${FLASK_API_BASE}/f-api/v1/get-subtitles`;
  console.log(`[SubtitleRoutes] SRT not on disk, fetching via Flask: ${url} lang=${lang}`);
  try {
    const headers = { 'Content-Type': 'application/json' };
    if (authHeader) headers['Authorization'] = authHeader;
    const resp = await fetch(url, {
      method: 'POST',
      headers,
      body: JSON.stringify({ videoUrl, targetLanguage: lang }),
      signal: AbortSignal.timeout(30000),
    });
    if (!resp.ok) {
      let flaskError = null;
      try {
        const errData = await resp.json();
        flaskError = errData?.error || null;
      } catch {}
      console.warn(`[SubtitleRoutes] Flask get-subtitles returned ${resp.status}: ${flaskError}`);
      return { srt: null, error: flaskError };
    }
    const data = await resp.json();
    // Flask returns { subtitles: { ja: "...", en: "..." } }
    const srt = data?.subtitles?.[lang];
    if (srt && srt.trim()) {
      console.log(`[SubtitleRoutes] Got ${lang} SRT from Flask (${srt.length} chars), verifying disk cache`);
      return { srt, error: null };
    }
    return { srt: null, error: null };
  } catch (err) {
    console.error(`[SubtitleRoutes] Failed to fetch subtitles from Flask:`, err.message);
    return { srt: null, error: null };
  }
}

const router = express.Router();

function initialize(deps) {
  const { usageLogger, subtitleUsageTracker } = deps;

  // ── Daily usage tracking ──────────────────────────────────────────
  // Tracked persistently via usageLogger (subtitleTranslationCalls / segmentationCalls)

  // There are no quotas: a submitted job is only counted, for the usage charts.
  // A job fans out into hundreds of upstream LLM calls, so it is counted once
  // here at submission - the per-call middleware never sees these routes.
  function trackDailyUsage(type, userKey, userSub) {
    if (!usageLogger) return;
    const endpoint = type === 'segment' ? '/subtitle/segment' : '/subtitle/translate';
    const endpointType = type === 'segment' ? 'segmentation' : 'subtitleTranslation';
    usageLogger.logApiCall(userKey, endpoint, endpointType, false, null, userSub);
  }

  // ── In-memory job store ───────────────────────────────────────────
  const jobs = new Map();
  let isProcessing = false;
  const pendingQueue = [];

  function createJobId() {
    return crypto.randomUUID();
  }

  // ── Queue processing ──────────────────────────────────────────────
  const JOB_TIMEOUT_MS = 90 * 60 * 1000; // 90 minutes - long podcasts can take 30+ min
  const STALE_JOB_MS = 60 * 60 * 1000;   // 60 minutes - clean up abandoned jobs

  // Periodic cleanup: reap stale jobs and unstick the processing flag
  setInterval(() => {
    const now = Date.now();
    for (const [jobId, job] of jobs) {
      // Remove completed/failed jobs older than 30 minutes
      if ((job.status === 'completed' || job.status === 'failed') && (now - (job.completedAt || job.createdAt)) > STALE_JOB_MS) {
        closeClients(jobId);
        jobs.delete(jobId);
      }
      // Fail processing jobs that exceeded timeout (safety net if Promise.race missed it)
      if (job.status === 'processing' && job.startedAt && (now - job.startedAt) > JOB_TIMEOUT_MS + 60000) {
        console.warn(colors.yellow, `[Subtitle] Reaping stuck processing job ${jobId} (started ${Math.round((now - job.startedAt) / 60000)}m ago)`);
        job.status = 'failed';
        job.error = 'Job timed out (reaped by cleanup)';
        notifyClients(jobId, 'error', { message: job.error });
        closeClients(jobId);
        isProcessing = false;
        setImmediate(processQueue);
      }
      // Fail pending jobs older than 30 minutes (stuck in queue, never picked up)
      if (job.status === 'pending' && (now - job.createdAt) > STALE_JOB_MS) {
        console.warn(colors.yellow, `[Subtitle] Reaping stale pending job ${jobId} (created ${Math.round((now - job.createdAt) / 60000)}m ago)`);
        job.status = 'failed';
        job.error = 'Job expired while waiting in queue';
        notifyClients(jobId, 'error', { message: job.error });
        closeClients(jobId);
      }
    }
  }, 5 * 60 * 1000); // Run every 5 minutes

  async function processQueue() {
    if (isProcessing) return;
    if (pendingQueue.length === 0) return;

    isProcessing = true;
    const jobId = pendingQueue.shift();
    const job = jobs.get(jobId);

    if (!job || job.status !== 'pending') {
      isProcessing = false;
      setImmediate(processQueue);
      return;
    }

    job.status = 'processing';
    job.startedAt = Date.now();
    notifyClients(jobId, 'status', { status: 'processing' });

    // Per-LLM-call accounting for this job. Feeds the SEPARATE subtitle usage
    // tracker only - the regular quota (1 job = 1 unit) was already charged by
    // trackDailyUsage() at submission time and is untouched here.
    const llmStats = { calls: 0, failed: 0, promptTokens: 0, completionTokens: 0 };
    const onLlmCall = (info) => {
      llmStats.calls++;
      if (!info.ok) llmStats.failed++;
      llmStats.promptTokens += info.promptTokens || 0;
      llmStats.completionTokens += info.completionTokens || 0;
      subtitleUsageTracker?.recordCall({
        type: job.type === 'segment' ? 'segmentation' : 'translation',
        userKey: job.userEmail || job.userId,
        userSub: job.userId,
        videoId: job.videoId,
        model: info.model,
        ok: info.ok,
        promptTokens: info.promptTokens,
        completionTokens: info.completionTokens,
      });
    };
    const recordJobSummary = (status) => {
      subtitleUsageTracker?.recordJob({
        jobId,
        type: job.type,
        user: job.userEmail || job.userId,
        userSub: job.userId,
        videoId: job.videoId,
        lang: job.options?.sourceLang || job.options?.from || null,
        status,
        llmCalls: llmStats.calls,
        failedCalls: llmStats.failed,
        promptTokens: llmStats.promptTokens,
        completionTokens: llmStats.completionTokens,
        durationMs: Date.now() - (job.startedAt || job.createdAt),
      });
    };

    try {
      // Use an aborted flag to prevent zombie work from persisting results after timeout
      let aborted = false;

      const workPromise = (async () => {
        let result;
        if (job.type === 'segment') {
          result = await subtitleHelpers.segmentSrt(job.srtContent, { ...job.options, onLlmCall }, (progress) => {
            job.progress = progress;
            notifyClients(jobId, 'progress', progress);
          });
          if (aborted) return; // Don't persist results if timed out
          job.status = 'completed';
          job.completedAt = Date.now();
          job.result = result;
          if (result.stats?.complete) {
            // Every batch segmented - persist the permanent cache and drop the checkpoint.
            subtitleHelpers.writeSegmentCache(job.videoId, job.options?.sourceLang, result);
            subtitleHelpers.clearSegmentCheckpoint(job.videoId, job.options?.sourceLang);
          } else {
            // Some batches failed: keep the checkpoint (saved incrementally by
            // segmentSrt) so a rerun reprocesses only the missing batches, and do
            // NOT write the permanent cache (a cache hit would block the resume).
            console.log(`[Subtitle Job ${jobId}] Partial segmentation: ${result.stats?.failedLines} line(s) unsegmented, checkpoint retained for resume`);
          }
          notifyClients(jobId, 'done', { segments: result.segments, stats: result.stats });
        } else {
          result = await subtitleHelpers.translateSrt(job.srtContent, { ...job.options, onLlmCall }, (progress) => {
            job.progress = progress;
            notifyClients(jobId, 'progress', progress);
          });
          if (aborted) return; // Don't persist results if timed out
          job.status = 'completed';
          job.completedAt = Date.now();
          job.result = result;
          // Save translated English SRT to shared volume for caching
          if (job.videoId && result.srt) {
            writeTranslatedSrtToDisk(job.videoId, result.srt);
          }
          notifyClients(jobId, 'done', { srt: result.srt, stats: result.stats });
        }
      })();

      const timeoutPromise = new Promise((_, reject) =>
        setTimeout(() => {
          aborted = true;
          reject(new Error('Job timed out after 90 minutes'));
        }, JOB_TIMEOUT_MS)
      );

      await Promise.race([workPromise, timeoutPromise]);

      recordJobSummary(job.status);
      closeClients(jobId);
    } catch (err) {
      console.error(`[Subtitle Job ${jobId}] Failed:`, err);
      job.status = 'failed';
      job.error = err.message || String(err);
      recordJobSummary('failed');
      notifyClients(jobId, 'error', { message: job.error });
      closeClients(jobId);
    } finally {
      isProcessing = false;
      // Clean up old jobs (keep last 100)
      if (jobs.size > 100) {
        const sorted = [...jobs.entries()].sort((a, b) => a[1].createdAt - b[1].createdAt);
        for (let i = 0; i < sorted.length - 100; i++) {
          jobs.delete(sorted[i][0]);
        }
      }
      setImmediate(processQueue);
    }
  }

  function notifyClients(jobId, event, data) {
    const job = jobs.get(jobId);
    if (!job?.clients) return;
    for (const res of job.clients) {
      try {
        res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
      } catch {}
    }
  }

  function closeClients(jobId) {
    const job = jobs.get(jobId);
    if (!job?.clients) return;
    for (const res of job.clients) {
      try { res.end(); } catch {}
    }
    job.clients.clear();
  }

  // ── Health check ──────────────────────────────────────────────────
  router.get('/health', (req, res) => {
    res.json({
      status: subtitleHelpers.isReady ? 'ok' : 'degraded',
      service: 'hanabira-subtitle-translator',
      subsystem: 'express-llm',
      queueLength: pendingQueue.length,
      activeJobs: [...jobs.values()].filter(j => j.status === 'processing').length,
      esmReady: subtitleHelpers.isReady,
    });
  });

  // ── Submit translation by video URL (direct frontend call) ────────
  // Replaces the Flask /f-api/v1/translate-subtitles proxy.
  // Reads SRT from shared subtitles volume, then delegates to the queue.
  // The translator prompt reads "Translate <from> to English". Community
  // Edition is Japanese-only.
  const TRANSLATE_SOURCE_LANG = { ja: 'Japanese' };

  router.post('/translate-video', async (req, res) => {
    if (!subtitleHelpers.isReady) {
      return res.status(503).json({ error: 'Subtitle translation subsystem is not ready' });
    }

    const { videoUrl, sourceLang: rawLang, model } = req.body || {};
    const userId = req.userDetails?.id || 'unknown';
    const userEmail = req.userDetails?.email || null;

    if (!videoUrl || typeof videoUrl !== 'string') {
      return res.status(400).json({ error: "Missing or invalid 'videoUrl'" });
    }

    const lang = (rawLang || 'ja').toLowerCase();
    if (!TRANSLATE_SOURCE_LANG[lang]) {
      return res.status(400).json({ error: "sourceLang must be 'ja'" });
    }

    const videoId = extractVideoId(videoUrl);
    if (!videoId) {
      return res.status(400).json({ error: 'Invalid video URL' });
    }

    // 1. Check if English translation already cached on shared volume
    const cachedEn = readEnglishSrtFromDisk(videoId);
    if (cachedEn) {
      console.log(`[TranslateVideo] English SRT cache hit for user=${userId}, videoId=${videoId}`);
      return res.json({ status: 'already_exists', videoId, srt: cachedEn });
    }

    // 2. Count the job
    trackDailyUsage('translate', userEmail || userId, userId);

    // 3. Queue check
    if (pendingQueue.length >= 10) {
      return res.status(429).json({ error: 'Translation queue is full. Please try again later.' });
    }

    // 4. Read source SRT from shared volume (with Flask fallback)
    let srt = readSrtFromDisk(videoId, lang);
    if (!srt || !srt.trim()) {
      // Fallback: ask Flask to fetch & cache the subtitles from YouTube
      const flaskResult = await fetchSubtitlesViaFlask(videoUrl, lang, req.headers.authorization);
      if (flaskResult.srt) {
        // Re-read from disk (Flask saves as side effect), or use fetched content directly
        srt = readSrtFromDisk(videoId, lang) || flaskResult.srt;
      } else if (flaskResult.error) {
        return res.status(404).json({ error: flaskResult.error });
      }
    }
    if (!srt || !srt.trim()) {
      return res.status(404).json({
        error: `No cached ${lang} subtitles found for this video. Please load the video first.`,
      });
    }

    try {
      if (!subtitleHelpers.validateSrt(srt)) {
        return res.status(400).json({ error: 'SRT content contains no subtitle entries' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid SRT format' });
    }

    // 5. Deduplicate: if an active job already exists for this user+video, return it
    const existingJob = [...jobs.values()].find(
      j => j.userId === userId && j.videoId === videoId && j.type === 'translate'
        && (j.status === 'pending' || j.status === 'processing')
    );
    if (existingJob) {
      console.log(`[TranslateVideo] Returning existing job ${existingJob.id} for user=${userId}, videoId=${videoId}`);
      return res.json({
        jobId: existingJob.id,
        status: existingJob.status,
        videoId,
        queuePosition: pendingQueue.indexOf(existingJob.id) + 1,
        resumed: true,
      });
    }

    // 6. Create job
    const fullLang = TRANSLATE_SOURCE_LANG[lang];
    const jobId = createJobId();
    const job = {
      id: jobId,
      type: 'translate',
      status: 'pending',
      createdAt: Date.now(),
      userId,
      userEmail,
      srtContent: srt,
      videoId,
      options: { from: fullLang, to: 'English', model: model || undefined },
      progress: { completed: 0, total: 0 },
      result: null,
      error: null,
      clients: new Set(),
    };

    jobs.set(jobId, job);
    pendingQueue.push(jobId);

    console.log(`[TranslateVideo Job ${jobId}] Created - user=${userId}, videoId=${videoId}, lang=${lang}, queue=${pendingQueue.length}`);
    setImmediate(processQueue);

    res.json({ jobId, status: 'pending', videoId, queuePosition: pendingQueue.length });
  });

  // ── Submit translation job ────────────────────────────────────────
  router.post('/translate', (req, res) => {
    if (!subtitleHelpers.isReady) {
      return res.status(503).json({ error: 'Subtitle translation subsystem is not ready' });
    }

    const { srt, from, to, model, videoId } = req.body || {};

    // User details come from the localUser middleware (the static local user)
    const userId = req.userDetails?.id || 'unknown';
    const userEmail = req.userDetails?.email || null;

    if (!srt || typeof srt !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid "srt" field (SRT text content)' });
    }

    try {
      if (!subtitleHelpers.validateSrt(srt)) {
        return res.status(400).json({ error: 'SRT content contains no subtitle entries' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid SRT format' });
    }

    if (pendingQueue.length >= 10) {
      return res.status(429).json({ error: 'Translation queue is full. Please try again later.' });
    }

    trackDailyUsage('translate', userEmail || userId, userId);

    const jobId = createJobId();
    const job = {
      id: jobId,
      type: 'translate',
      status: 'pending',
      createdAt: Date.now(),
      userId: userId,
      userEmail: userEmail,
      srtContent: srt,
      videoId: videoId || null,
      options: {
        from: from || undefined,
        to: to || 'English',
        model: model || undefined,
      },
      progress: { completed: 0, total: 0 },
      result: null,
      error: null,
      clients: new Set(),
    };

    jobs.set(jobId, job);
    pendingQueue.push(jobId);

    console.log(`[Subtitle Job ${jobId}] Created - user=${userId}, videoId=${videoId}, from=${from}, to=${to}, queue=${pendingQueue.length}`);

    setImmediate(processQueue);

    res.json({
      jobId,
      status: 'pending',
      queuePosition: pendingQueue.length,
    });
  });

  // ── Get job status ────────────────────────────────────────────────
  router.get('/jobs/:id', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).json({ error: 'Job not found' });

    const userId = req.userDetails?.id;
    if (!userId || userId === 'unknown' || !job.userId || job.userId !== userId) {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const response = {
      id: job.id,
      type: job.type,
      status: job.status,
      videoId: job.videoId,
      sourceLang: job.options?.sourceLang || job.options?.from || null,
      progress: job.progress,
      createdAt: job.createdAt,
      startedAt: job.startedAt || null,
      completedAt: job.completedAt || null,
      error: job.error,
      // Include queue position for pending jobs so clients can show "#N in queue"
      queuePosition: job.status === 'pending' ? pendingQueue.indexOf(job.id) + 1 : null,
    };

    if (job.status === 'completed' && job.result) {
      if (job.type === 'segment') {
        response.segments = job.result.segments;
      } else {
        response.srt = job.result.srt;
      }
      response.stats = job.result.stats;
    }

    res.json(response);
  });

  // ── SSE endpoint for real-time progress ───────────────────────────
  router.get('/jobs/:id/events', (req, res) => {
    const job = jobs.get(req.params.id);
    if (!job) return res.status(404).end();

    const userId = req.userDetails?.id;
    if (!userId || userId === 'unknown' || !job.userId || job.userId !== userId) {
      return res.status(403).end();
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('X-Accel-Buffering', 'no');
    res.flushHeaders?.();

    job.clients.add(res);

    // Send initial state
    res.write(`event: status\ndata: ${JSON.stringify({ status: job.status, progress: job.progress })}\n\n`);

    if (job.status === 'completed' && job.result) {
      if (job.type === 'segment') {
        res.write(`event: done\ndata: ${JSON.stringify({ segments: job.result.segments, stats: job.result.stats })}\n\n`);
      } else {
        res.write(`event: done\ndata: ${JSON.stringify({ srt: job.result.srt, stats: job.result.stats })}\n\n`);
      }
      res.end();
      job.clients.delete(res);
      return;
    }
    if (job.status === 'failed') {
      res.write(`event: error\ndata: ${JSON.stringify({ message: job.error })}\n\n`);
      res.end();
      job.clients.delete(res);
      return;
    }

    req.on('close', () => {
      clearTimeout(sseTimeoutId);
      try { job.clients.delete(res); } catch {}
    });

    // Auto-close stale SSE connections after 5 minutes
    const sseTimeoutId = setTimeout(() => {
      try {
        job.clients.delete(res);
        res.end();
      } catch {}
    }, 5 * 60 * 1000);
  });

  // ── Submit segmentation by video URL (direct frontend call) ────────
  // Replaces the Flask /f-api/v1/segment-subtitles proxy.
  // Reads SRT from shared subtitles volume, then delegates to the queue.
  router.post('/segment-video', async (req, res) => {
    if (!subtitleHelpers.isReady) {
      return res.status(503).json({ error: 'Subtitle segmentation subsystem is not ready' });
    }

    const { videoUrl, sourceLang: rawLang, model } = req.body || {};
    const userId = req.userDetails?.id || 'unknown';
    const userEmail = req.userDetails?.email || null;

    if (!videoUrl || typeof videoUrl !== 'string') {
      return res.status(400).json({ error: "Missing or invalid 'videoUrl'" });
    }

    const lang = (rawLang || 'ja').toLowerCase();
    if (lang !== 'ja') {
      return res.status(400).json({ error: "sourceLang must be 'ja'" });
    }

    const videoId = extractVideoId(videoUrl);
    if (!videoId) {
      return res.status(400).json({ error: 'Invalid video URL' });
    }

    // 1. Check Flask-format segment cache on shared volume
    const flaskCached = readFlaskSegmentCache(videoId, lang);
    if (flaskCached) {
      console.log(`[SegmentVideo] Flask cache hit for user=${userId}, videoId=${videoId}, lang=${lang}`);
      return res.json({ status: 'already_cached', videoId, segments: flaskCached });
    }

    // 2. Check express-llm's own segment cache
    const fullLang = 'Japanese';
    const cached = subtitleHelpers.readSegmentCache(videoId, fullLang);
    if (cached) {
      console.log(`[SegmentVideo] LLM cache hit for user=${userId}, videoId=${videoId}, lang=${lang}`);
      return res.json({
        status: 'already_cached',
        videoId,
        segments: cached.segments,
        stats: cached.stats,
      });
    }

    // 3. Count the job
    trackDailyUsage('segment', userEmail || userId, userId);

    // 4. Queue check
    if (pendingQueue.length >= 10) {
      console.warn(`[SegmentVideo] Queue full for user=${userId}, videoId=${videoId}, queue=${pendingQueue.length}`);
      return res.status(429).json({ error: 'Queue is full. Please try again later.' });
    }

    // 5. Read SRT from shared volume (with Flask fallback)
    let srt = readSrtFromDisk(videoId, lang);
    if (!srt || !srt.trim()) {
      // Fallback: ask Flask to fetch & cache the subtitles from YouTube
      const flaskResult = await fetchSubtitlesViaFlask(videoUrl, lang, req.headers.authorization);
      if (flaskResult.srt) {
        srt = readSrtFromDisk(videoId, lang) || flaskResult.srt;
      } else if (flaskResult.error) {
        return res.status(404).json({ error: flaskResult.error });
      }
    }
    if (!srt || !srt.trim()) {
      return res.status(404).json({
        error: `No cached ${lang} subtitles found for this video. Please load the video first.`,
      });
    }

    try {
      if (!subtitleHelpers.validateSrt(srt)) {
        return res.status(400).json({ error: 'SRT content contains no subtitle entries' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid SRT format' });
    }

    // 6. Deduplicate: if an active job already exists for this user+video, return it
    const existingJob = [...jobs.values()].find(
      j => j.userId === userId && j.videoId === videoId && j.type === 'segment'
        && (j.status === 'pending' || j.status === 'processing')
    );
    if (existingJob) {
      console.log(`[SegmentVideo] Returning existing job ${existingJob.id} for user=${userId}, videoId=${videoId}`);
      return res.json({
        jobId: existingJob.id,
        status: existingJob.status,
        videoId,
        queuePosition: pendingQueue.indexOf(existingJob.id) + 1,
        resumed: true,
      });
    }

    // 7. Compute SRT hash and check for partial checkpoint
    const srtContentHash = crypto.createHash('sha256').update(srt).digest('hex').slice(0, 16);
    const checkpoint = subtitleHelpers.readSegmentCheckpoint(videoId, fullLang, srtContentHash);
    if (checkpoint) {
      console.log(`[SegmentVideo] Partial checkpoint found for videoId=${videoId}, completedLines=${checkpoint.completedLines}/${checkpoint.totalLines}`);
    }

    // 8. Create job
    const jobId = createJobId();
    const job = {
      id: jobId,
      type: 'segment',
      status: 'pending',
      createdAt: Date.now(),
      userId,
      userEmail,
      srtContent: srt,
      videoId,
      options: {
        sourceLang: fullLang,
        model: model || undefined,
        videoId,
        srtHash: srtContentHash,
        // Batches already segmented in a previous run - segmentSrt skips these.
        completedBatches: checkpoint?.completedBatches || {},
      },
      progress: checkpoint
        ? { completed: checkpoint.completedLines, total: checkpoint.totalLines }
        : { completed: 0, total: 0 },
      result: null,
      error: null,
      clients: new Set(),
    };

    jobs.set(jobId, job);
    pendingQueue.push(jobId);

    console.log(`[SegmentVideo Job ${jobId}] Created - user=${userId}, videoId=${videoId}, lang=${lang}, resumeFrom=${checkpoint?.completedLines || 0}, queue=${pendingQueue.length}`);
    setImmediate(processQueue);

    res.json({
      jobId,
      status: 'pending',
      queuePosition: pendingQueue.length,
      ...(checkpoint ? { resumingFrom: checkpoint.completedLines, totalLines: checkpoint.totalLines } : {}),
    });
  });

  // ── Submit segmentation job ───────────────────────────────────────
  router.post('/segment', (req, res) => {
    if (!subtitleHelpers.isReady) {
      return res.status(503).json({ error: 'Subtitle segmentation subsystem is not ready' });
    }

    const { srt, sourceLang, model, videoId } = req.body || {};

    const userId = req.userDetails?.id || 'unknown';
    const userEmail = req.userDetails?.email || null;

    if (!srt || typeof srt !== 'string') {
      return res.status(400).json({ error: 'Missing or invalid "srt" field (SRT text content)' });
    }

    try {
      if (!subtitleHelpers.validateSrt(srt)) {
        return res.status(400).json({ error: 'SRT content contains no subtitle entries' });
      }
    } catch (e) {
      return res.status(400).json({ error: 'Invalid SRT format' });
    }

    if (pendingQueue.length >= 10) {
      console.warn(`[SegmentQuota] Queue full for user=${userId}, videoId=${videoId}, queue=${pendingQueue.length}`);
      return res.status(429).json({ error: 'Queue is full. Please try again later.' });
    }

    // Check disk cache first
    const cached = subtitleHelpers.readSegmentCache(videoId, sourceLang);
    if (cached) {
      console.log(`[SegmentCache] Disk cache hit for user=${userId}, videoId=${videoId}, lang=${sourceLang}`);
      return res.json({
        jobId: null,
        status: 'already_cached',
        videoId,
        segments: cached.segments,
        stats: cached.stats,
      });
    }

    trackDailyUsage('segment', userEmail || userId, userId);

    const jobId = createJobId();
    const job = {
      id: jobId,
      type: 'segment',
      status: 'pending',
      createdAt: Date.now(),
      userId: userId,
      userEmail: userEmail,
      srtContent: srt,
      videoId: videoId || null,
      options: {
        sourceLang: sourceLang || 'Japanese',
        model: model || undefined,
      },
      progress: { completed: 0, total: 0 },
      result: null,
      error: null,
      clients: new Set(),
    };

    jobs.set(jobId, job);
    pendingQueue.push(jobId);

    console.log(`[Subtitle Job ${jobId}] Segment created - user=${userId}, videoId=${videoId}, lang=${sourceLang}, queue=${pendingQueue.length}`);

    setImmediate(processQueue);

    res.json({
      jobId,
      status: 'pending',
      queuePosition: pendingQueue.length,
    });
  });

  // ── Active job lookup (for resume on page reload) ──────────────────
  // Returns the most recent active (pending/processing) or recently completed
  // job for a given user + videoId + type. Allows the frontend to reconnect
  // to an in-progress job after closing and reopening the page.
  router.get('/active-job', (req, res) => {
    const userId = req.userDetails?.id;
    if (!userId || userId === 'unknown') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const { videoId, type } = req.query;
    if (!videoId || !type) {
      return res.status(400).json({ error: "Missing 'videoId' and/or 'type' query params" });
    }
    if (type !== 'translate' && type !== 'segment') {
      return res.status(400).json({ error: "'type' must be 'translate' or 'segment'" });
    }

    // Find matching jobs for this user, video, and type (newest first)
    const matching = [...jobs.values()]
      .filter(j => j.userId === userId && j.videoId === videoId && j.type === type)
      .sort((a, b) => b.createdAt - a.createdAt);

    // Prefer active jobs (pending/processing), then recently completed
    const active = matching.find(j => j.status === 'pending' || j.status === 'processing');
    const job = active || matching.find(j => j.status === 'completed');

    if (!job) {
      return res.json({ found: false });
    }

    const response = {
      found: true,
      id: job.id,
      type: job.type,
      status: job.status,
      videoId: job.videoId,
      progress: job.progress,
      createdAt: job.createdAt,
      startedAt: job.startedAt || null,
      completedAt: job.completedAt || null,
      error: job.error,
    };

    // Include results for completed jobs
    if (job.status === 'completed' && job.result) {
      if (job.type === 'segment') {
        response.segments = job.result.segments;
        response.stats = job.result.stats;
      } else {
        response.srt = job.result.srt;
        response.stats = job.result.stats;
      }
    }

    res.json(response);
  });

  // ── Cached segmentation lookup (read-only) ────────────────────────
  // The permanent segment cache lives on disk and long outlives the in-memory
  // job map (completed jobs are reaped after 60 min and the map is wiped on
  // restart), so /active-job alone cannot tell the page that a video was
  // already segmented - in an earlier session, on another device, or by
  // another user. This lets the page restore those segments on load without
  // spending a quota unit or queueing a job. Same caches, same order, as
  // POST /segment-video.
  router.get('/cached-segments', (req, res) => {
    const userId = req.userDetails?.id;
    if (!userId || userId === 'unknown') {
      return res.status(403).json({ error: 'Forbidden' });
    }

    const videoId = String(req.query.videoId || '');
    const lang = String(req.query.lang || 'ja').toLowerCase();
    if (!videoId) {
      return res.status(400).json({ error: "Missing 'videoId' query param" });
    }
    if (lang !== 'ja') {
      return res.status(400).json({ error: "'lang' must be 'ja'" });
    }

    const flaskCached = readFlaskSegmentCache(videoId, lang);
    if (flaskCached) {
      return res.json({ found: true, videoId, segments: flaskCached });
    }

    const cached = subtitleHelpers.readSegmentCache(videoId, 'Japanese');
    if (cached) {
      return res.json({ found: true, videoId, segments: cached.segments, stats: cached.stats });
    }

    res.json({ found: false });
  });

  // ── Queue status ──────────────────────────────────────────────────
  router.get('/queue', (req, res) => {
    const userId = req.userDetails?.id;
    const userJobs = [...jobs.values()]
      .filter(j => userId && j.userId === userId)
      .map(j => ({
        id: j.id,
        status: j.status,
        videoId: j.videoId,
        progress: j.progress,
        createdAt: j.createdAt,
      }));
    res.json({
      queueLength: pendingQueue.length,
      jobs: userJobs.slice(-20),
    });
  });

  return router;
}

module.exports = initialize;
