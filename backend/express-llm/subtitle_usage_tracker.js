/**
 * Subtitle LLM Usage Tracker
 *
 * Counts every individual LLM API request made by the subtitle translation and
 * segmentation pipelines (one podcast job fans out into hundreds of calls).
 *
 * DELIBERATELY SEPARATE from UsageLogger / current_usage.json: these counts are
 * for cost visibility and reporting only. Nothing here feeds the regular
 * per-user quotas or rate limits - the job-level quota (1 job = 1 quota unit)
 * stays in UsageLogger via trackDailyUsage() in subtitle_routes.js.
 *
 * Storage: usage_logs/subtitle_llm_usage.json
 *   days:       per-day -> per-user -> per-video call/token aggregates
 *   recentJobs: last 200 job summaries (who, which video, how many LLM calls)
 */

const fs = require('fs');
const path = require('path');
const { colors } = require('./utils');

// USD per 1M tokens - mirrors translator-core/openai.mjs ModelPricing
const MODEL_PRICING = {
  'gpt-6-luna': { prompt: 0.10, completion: 0.50 },
  'gpt-6.1-sol': { prompt: 2.00, completion: 10.00 },
  'gpt-4o-mini': { prompt: 0.15, completion: 0.60 },
  'gpt-4o': { prompt: 5.00, completion: 15.00 },
  'gpt-3.5-turbo': { prompt: 0.50, completion: 1.50 },
};

function estimateCostUsd(model, promptTokens, completionTokens) {
  const pricing = MODEL_PRICING[model] || MODEL_PRICING['gpt-6-luna'];
  return (promptTokens * pricing.prompt + completionTokens * pricing.completion) / 1_000_000;
}

const KEEP_DAYS = 90;
const KEEP_JOBS = 200;
const SAVE_INTERVAL_MS = 60 * 1000;

class SubtitleUsageTracker {
  constructor(dataDir) {
    this.dataDir = dataDir || path.join(__dirname, 'usage_logs');
    this.logFile = path.join(this.dataDir, 'subtitle_llm_usage.json');
    this.dirty = false;

    if (!fs.existsSync(this.dataDir)) {
      fs.mkdirSync(this.dataDir, { recursive: true });
    }
    this.cache = this.load();

    this.saveInterval = setInterval(() => {
      if (this.dirty) this.save();
    }, SAVE_INTERVAL_MS);

    console.log(colors.green(`✓ Subtitle LLM usage tracker initialized: ${this.logFile}`));
  }

  load() {
    try {
      if (fs.existsSync(this.logFile)) {
        const parsed = JSON.parse(fs.readFileSync(this.logFile, 'utf8'));
        if (parsed && typeof parsed === 'object') {
          parsed.days = parsed.days || {};
          parsed.recentJobs = Array.isArray(parsed.recentJobs) ? parsed.recentJobs : [];
          return parsed;
        }
      }
    } catch (err) {
      console.error(colors.yellow('Error loading subtitle LLM usage log, starting fresh:'), err.message);
    }
    return { lastUpdated: new Date().toISOString(), days: {}, recentJobs: [] };
  }

  getToday() {
    return new Date().toISOString().split('T')[0];
  }

  /**
   * Record one LLM API request made on behalf of a subtitle job.
   * @param {object} info
   * @param {'translation'|'segmentation'} info.type
   * @param {string} info.userKey - user email (fallback: user id (sub))
   * @param {string} [info.userSub] - user id (sub)
   * @param {string} [info.videoId] - YouTube video id the job is for
   * @param {string} [info.model]
   * @param {boolean} info.ok - whether the API request succeeded
   * @param {number} [info.promptTokens]
   * @param {number} [info.completionTokens]
   */
  recordCall(info) {
    try {
      const { type, ok } = info;
      const userKey = info.userKey || 'unknown';
      const videoId = info.videoId || 'unknown';
      const promptTokens = Number(info.promptTokens) || 0;
      const completionTokens = Number(info.completionTokens) || 0;
      const cost = ok ? estimateCostUsd(info.model, promptTokens, completionTokens) : 0;
      const today = this.getToday();

      if (!this.cache.days[today]) {
        this.cache.days[today] = {
          translationCalls: 0,
          segmentationCalls: 0,
          failedCalls: 0,
          promptTokens: 0,
          completionTokens: 0,
          estimatedCostUsd: 0,
          users: {},
        };
        this.pruneOldDays();
      }
      const day = this.cache.days[today];

      if (!day.users[userKey]) {
        day.users[userKey] = {
          userSub: info.userSub || null,
          translationCalls: 0,
          segmentationCalls: 0,
          failedCalls: 0,
          promptTokens: 0,
          completionTokens: 0,
          estimatedCostUsd: 0,
          videos: {},
        };
      }
      const user = day.users[userKey];
      if (info.userSub && !user.userSub) user.userSub = info.userSub;

      if (!user.videos[videoId]) {
        user.videos[videoId] = {
          translationCalls: 0,
          segmentationCalls: 0,
          failedCalls: 0,
          promptTokens: 0,
          completionTokens: 0,
          lastCall: null,
        };
      }
      const video = user.videos[videoId];

      const callField = type === 'segmentation' ? 'segmentationCalls' : 'translationCalls';
      for (const bucket of [day, user, video]) {
        if (ok) {
          bucket[callField]++;
          bucket.promptTokens += promptTokens;
          bucket.completionTokens += completionTokens;
        } else {
          bucket.failedCalls++;
        }
      }
      if (ok) {
        day.estimatedCostUsd += cost;
        user.estimatedCostUsd += cost;
      }
      video.lastCall = new Date().toISOString();

      this.cache.lastUpdated = new Date().toISOString();
      this.dirty = true;
    } catch (err) {
      console.error(colors.red('Error recording subtitle LLM call:'), err);
    }
  }

  /**
   * Record a finished (completed or failed) subtitle job summary.
   */
  recordJob(summary) {
    try {
      this.cache.recentJobs.unshift({ ...summary, finishedAt: new Date().toISOString() });
      if (this.cache.recentJobs.length > KEEP_JOBS) {
        this.cache.recentJobs.length = KEEP_JOBS;
      }
      this.cache.lastUpdated = new Date().toISOString();
      this.dirty = true;
    } catch (err) {
      console.error(colors.red('Error recording subtitle job summary:'), err);
    }
  }

  pruneOldDays() {
    const cutoff = new Date();
    cutoff.setDate(cutoff.getDate() - KEEP_DAYS);
    const cutoffStr = cutoff.toISOString().split('T')[0];
    for (const date of Object.keys(this.cache.days)) {
      if (date < cutoffStr) delete this.cache.days[date];
    }
  }

  /**
   * Erase one user's subtitle-LLM usage (account deletion / GDPR).
   *
   * Users are keyed here by email with the user id (sub) as a fallback, and the sub
   * is also stored on the entry, so both identifiers are matched. The day's
   * aggregate counters are left alone - they are totals for the platform, not
   * per-person data, and rewriting them would corrupt the cost history.
   * @returns {number} number of per-user entries removed
   */
  purgeUser({ userSub, email } = {}) {
    const ids = new Set([userSub, email].filter((v) => typeof v === 'string' && v));
    if (!ids.size) return 0;
    let removed = 0;

    for (const day of Object.values(this.cache.days || {})) {
      for (const [userKey, entry] of Object.entries(day.users || {})) {
        if (ids.has(userKey) || (entry && ids.has(entry.userSub))) {
          delete day.users[userKey];
          removed++;
        }
      }
    }

    const jobsBefore = (this.cache.recentJobs || []).length;
    this.cache.recentJobs = (this.cache.recentJobs || []).filter((j) => !ids.has(j.user));
    removed += jobsBefore - this.cache.recentJobs.length;

    if (removed) {
      this.cache.lastUpdated = new Date().toISOString();
      this.save();
    }
    return removed;
  }

  /**
   * Aggregated stats over the last N days.
   */
  getStats(days = 30) {
    const dates = [];
    const now = new Date();
    for (let i = 0; i < days; i++) {
      const d = new Date(now);
      d.setDate(d.getDate() - i);
      dates.push(d.toISOString().split('T')[0]);
    }
    dates.reverse();

    const summary = {
      totalCalls: 0,
      translationCalls: 0,
      segmentationCalls: 0,
      failedCalls: 0,
      promptTokens: 0,
      completionTokens: 0,
      estimatedCostUsd: 0,
      uniqueUsers: 0,
      uniqueVideos: 0,
    };
    const daily = [];
    const userAgg = new Map();
    const videoAgg = new Map();

    for (const date of dates) {
      const day = this.cache.days[date];
      if (!day) continue;

      const dayTotal = day.translationCalls + day.segmentationCalls;
      summary.totalCalls += dayTotal;
      summary.translationCalls += day.translationCalls;
      summary.segmentationCalls += day.segmentationCalls;
      summary.failedCalls += day.failedCalls;
      summary.promptTokens += day.promptTokens;
      summary.completionTokens += day.completionTokens;
      summary.estimatedCostUsd += day.estimatedCostUsd;
      daily.push({
        date,
        translationCalls: day.translationCalls,
        segmentationCalls: day.segmentationCalls,
        failedCalls: day.failedCalls,
        estimatedCostUsd: Number(day.estimatedCostUsd.toFixed(4)),
      });

      for (const [userKey, u] of Object.entries(day.users || {})) {
        if (!userAgg.has(userKey)) {
          userAgg.set(userKey, {
            user: userKey,
            userSub: u.userSub || null,
            translationCalls: 0,
            segmentationCalls: 0,
            failedCalls: 0,
            promptTokens: 0,
            completionTokens: 0,
            estimatedCostUsd: 0,
            videos: new Set(),
          });
        }
        const agg = userAgg.get(userKey);
        agg.translationCalls += u.translationCalls;
        agg.segmentationCalls += u.segmentationCalls;
        agg.failedCalls += u.failedCalls;
        agg.promptTokens += u.promptTokens;
        agg.completionTokens += u.completionTokens;
        agg.estimatedCostUsd += u.estimatedCostUsd;

        for (const [videoId, v] of Object.entries(u.videos || {})) {
          agg.videos.add(videoId);
          if (!videoAgg.has(videoId)) {
            videoAgg.set(videoId, {
              videoId,
              translationCalls: 0,
              segmentationCalls: 0,
              failedCalls: 0,
              promptTokens: 0,
              completionTokens: 0,
              users: new Set(),
              lastCall: null,
            });
          }
          const vAgg = videoAgg.get(videoId);
          vAgg.translationCalls += v.translationCalls;
          vAgg.segmentationCalls += v.segmentationCalls;
          vAgg.failedCalls += v.failedCalls;
          vAgg.promptTokens += v.promptTokens;
          vAgg.completionTokens += v.completionTokens;
          vAgg.users.add(userKey);
          if (v.lastCall && (!vAgg.lastCall || v.lastCall > vAgg.lastCall)) {
            vAgg.lastCall = v.lastCall;
          }
        }
      }
    }

    summary.uniqueUsers = userAgg.size;
    summary.uniqueVideos = videoAgg.size;
    summary.estimatedCostUsd = Number(summary.estimatedCostUsd.toFixed(4));

    const topUsers = [...userAgg.values()]
      .map((u) => ({
        ...u,
        videos: u.videos.size,
        totalCalls: u.translationCalls + u.segmentationCalls,
        estimatedCostUsd: Number(u.estimatedCostUsd.toFixed(4)),
      }))
      .sort((a, b) => b.totalCalls - a.totalCalls)
      .slice(0, 50);

    const topVideos = [...videoAgg.values()]
      .map((v) => ({
        ...v,
        users: [...v.users],
        totalCalls: v.translationCalls + v.segmentationCalls,
      }))
      .sort((a, b) => b.totalCalls - a.totalCalls)
      .slice(0, 50);

    const cutoff = dates[0];
    const recentJobs = this.cache.recentJobs
      .filter((j) => !j.finishedAt || j.finishedAt.split('T')[0] >= cutoff)
      .slice(0, 50);

    return { days, summary, daily, topUsers, topVideos, recentJobs };
  }

  save() {
    try {
      fs.writeFileSync(this.logFile, JSON.stringify(this.cache, null, 2), 'utf8');
      this.dirty = false;
    } catch (err) {
      console.error(colors.red('Error saving subtitle LLM usage log:'), err);
    }
  }

  shutdown() {
    if (this.saveInterval) clearInterval(this.saveInterval);
    if (this.dirty) this.save();
    console.log(colors.yellow('Subtitle LLM usage tracker shutdown complete'));
  }
}

module.exports = SubtitleUsageTracker;
