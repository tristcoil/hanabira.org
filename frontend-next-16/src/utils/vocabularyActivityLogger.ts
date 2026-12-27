/**
 * Vocabulary Activity Logger
 * 
 * Logs vocabulary learning activities (card flips, status changes) to backend
 * Uses a temporary queue in localStorage that auto-flushes periodically
 *
 * New activities collect in memory and are merged into the stored queue at
 * most every PERSIST_DELAY_MS (and immediately on hide/unload and before each
 * flush). The stored queue used to be parsed, appended and re-serialised on
 * every single card flip - with a backlog that is ~600K characters of JSON
 * per flip, the biggest per-flip cost on phones.
 * 
 * ⚠️ CRITICAL: Queue is TEMPORARY ONLY
 * - Activities are batched and sent to backend
 * - Queue is cleared after successful send
 * - No historical data stored on frontend
 */

/**
 * Optional tags every log method takes (docs/KNOWLEDGE_EVERYWHERE_PLAN.md, P5).
 * - lang: the study language. Omitted = Japanese (or the deck tag decides).
 * - subject: "kanji" for kanji drills - evidence goes to the kanji plane,
 *   never to the word maps under the bare character.
 * - source: the surface. "game:<name>" and "lesson" fill the per-word maps
 *   but never the quiz leaderboard counters; "quick_vocab" on card flips
 *   feeds the Quick Vocab board.
 */
export interface ActivityOpts {
  lang?: StudyLang;
  subject?: 'word' | 'kanji';
  source?: string;
}

interface VocabularyActivity {
  type: 'card_flip' | 'marked_known' | 'marked_unknown' | 'quiz_correct' | 'quiz_wrong' | 'lookup' | 'grammar_quiz';
  /** grammar_quiz: the grammar point title */
  word: string;
  jlptLevel: string;
  timestamp: string;
  /** Quiz events only (audit §3.B): "production" = answered from memory
   *  (writing/typing/conjugating). Omitted = recognition - the default. */
  mode?: 'production';
  /** quiz_wrong only (§7 confusion pairs): the distractor *word* the user
   *  actually picked. Accrual-only for now - feeds future contrast drills. */
  confusedWith?: string;
  /** Which surface logged it (e.g. "quick_vocab", "game:kotodama",
   *  "lesson"). Omitted = the main flashcard deck. See ActivityOpts. */
  source?: string;
  lang?: StudyLang;
  /** Only "kanji" is sent; words are the default. */
  subject?: 'kanji';
  /** grammar_quiz only */
  correct?: boolean;
}

/** The optional event fields for a set of tags (absent ones stay off the wire). */
function tags(opts?: ActivityOpts): Partial<VocabularyActivity> {
  if (!opts) return {};
  return {
    ...(opts.lang ? { lang: opts.lang } : {}),
    ...(opts.subject === 'kanji' ? { subject: 'kanji' as const } : {}),
    ...(opts.source ? { source: opts.source } : {}),
  };
}

/** logCardFlip / logLookup still take a bare source / level string as before. */
const asOpts = (v?: string | ActivityOpts): ActivityOpts | undefined =>
  typeof v === 'string' ? (v ? { source: v } : undefined) : v;

interface ActivityQueue {
  activities: VocabularyActivity[];
  lastFlush: number;
}

import { makeAuthenticatedRequest, getTokens, pickBestToken, type Tokens } from "@/utils/api";
import type { StudyLang } from "@/lib/studyLang";
import { setItemWithEviction } from "@/lib/storageJanitor";

const STORAGE_KEY = 'vocabularyActivityQueue';
// Cross-tab flush lock. The queue lives in localStorage and is shared by every
// open tab, but the in-flight guard below is per-tab, so two tabs would flush
// the same batch at once - the exact duplicate/loss race the guard exists to
// prevent, just one level up.
const LOCK_KEY = 'vocabularyActivityQueueLock';
const LOCK_TTL_MS = 60000; // a crashed tab must not wedge the queue forever
const MAX_QUEUE_SIZE = 50; // Auto-flush at 50 activities
const FLUSH_INTERVAL = 30000; // Auto-flush every 30 seconds
const BACKEND_ENDPOINT = '/f-api/v1/vocabulary-activity/log';
// Largest batch sent in one request. A backlog (offline session, server
// trouble) drains in chunks instead of arriving as one huge payload the
// server may refuse - which would be a batch that can never be delivered.
const MAX_BATCH_SIZE = 200;
// Hard ceiling on the queue. It only grows this far when flushes are failing;
// past it, localStorage.setItem starts throwing on quota and EVERY later
// activity is lost silently, so drop the oldest instead. Sized to hold a very
// long backlog (~500KB) without crowding the vocabulary blobs that share this
// origin's storage - a three-hour study session that never reached the server
// must still arrive intact on the next visit.
const MAX_QUEUED_ACTIVITIES = 5000;
// A flush that never settles would leave `flushing` true forever and silently
// end all logging for the tab: axios has no default timeout, so a connection
// that hangs (asleep phone, dead wifi) hangs the logger with it.
const FLUSH_TIMEOUT_MS = 20000;
// Shortest gap between two POSTs, shared across tabs through the queue's
// `lastFlush`. The 30s timer is per-tab, so someone studying with three tabs
// open was making three times the requests for the same flips; this makes the
// cadence a property of the queue instead. It does NOT throttle logging - the
// events keep queueing and the next flush takes them all.
const MIN_FLUSH_GAP_MS = 20000;
// Back-off after a failed flush. Without it a full queue re-posts on EVERY
// card flip - which is how a rate-limited endpoint stays rate-limited.
const RETRY_BASE_MS = 30000;
const RETRY_MAX_MS = 10 * 60 * 1000;
// 429 means "you are over your allowance", not "try again in 30s".
const RETRY_RATE_LIMITED_MS = 5 * 60 * 1000;
// How long new activities may sit in memory before being merged into the
// stored queue. Hide/unload persist immediately, so this only bounds what a
// renderer crash (no unload event) can lose.
const PERSIST_DELAY_MS = 5000;

// Simple in-memory token cache for the lifetime of the tab
let cachedTokens: Tokens | null = null;
let lastTokenFetchTime = 0;
const TOKEN_TTL_MS = 10 * 60 * 1000; // 10 minutes

class VocabularyActivityLogger {
  private flushTimer: NodeJS.Timeout | null = null;
  /** True while a flush POST is in flight - see flush() */
  private flushing = false;
  /** Identifies this tab in the cross-tab flush lock */
  private readonly tabId = Math.random().toString(36).slice(2);
  /** Epoch ms before which no flush is attempted (see RETRY_BASE_MS) */
  private nextRetryAt = 0;
  /** Consecutive failed flushes - drives the back-off above */
  private failureStreak = 0;
  /** Activities logged by this tab and not yet merged into the stored queue */
  private memQueue: VocabularyActivity[] = [];
  private persistTimer: ReturnType<typeof setTimeout> | null = null;
  /** Head of memQueue currently being sent (only non-zero when persisting
   *  failed, so the batch had to come from memory) - persist() leaves it. */
  private inFlightFromMem = 0;
  /** This tab's last successful send - the cadence gap still holds when the
   *  stored queue cannot be written. */
  private lastFlushLocal = 0;

  constructor() {
    this.initializeFlushTimer();
    
    // Flush on page unload / hide (pagehide also covers mobile tab switches)
    if (typeof window !== 'undefined') {
      // Last chance to send - bypasses the cadence gap, since there is no
      // "next tick" for a tab that is going away.
      window.addEventListener('beforeunload', () => {
        this.persist();
        this.flush({ force: true });
      });
      window.addEventListener('pagehide', () => {
        this.persist();
        this.flush({ force: true });
      });
    }
    if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
      // Mobile tabs are often frozen or killed after going to the background
      // without an unload event - this is the reliable last moment.
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'hidden') this.persist();
      });
    }
  }

  /**
   * Log a card flip activity. Pass `source: "quick_vocab"` from the quick
   * vocab page so it also counts toward the leaderboard's Quick Vocab board.
   * The third argument is a source string (as before) or ActivityOpts.
   */
  logCardFlip(word: string, jlptLevel: string, sourceOrOpts?: string | ActivityOpts): void {
    this.addActivity({
      type: 'card_flip',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...tags(asOpts(sourceOrOpts))
    });
  }

  /**
   * Log when a word is marked as known
   */
  logMarkedKnown(word: string, jlptLevel: string, opts?: ActivityOpts): void {
    this.addActivity({
      type: 'marked_known',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...tags(opts)
    });
  }

  /**
   * Log when a word is marked as unknown
   */
  logMarkedUnknown(word: string, jlptLevel: string, opts?: ActivityOpts): void {
    this.addActivity({
      type: 'marked_unknown',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...tags(opts)
    });
  }

  /**
   * Log a correct quiz answer for a word.
   * Pass mode "production" when the answer was produced from memory
   * (drawing recall, conjugation typing) - omitted means recognition.
   */
  logQuizCorrect(word: string, jlptLevel: string = '', mode?: 'production', opts?: ActivityOpts): void {
    this.addActivity({
      type: 'quiz_correct',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...(mode ? { mode } : {}),
      ...tags(opts)
    });
  }

  /**
   * Log a wrong quiz answer for a word.
   * Pass mode "production" when the answer was produced from memory
   * (drawing recall, conjugation typing) - omitted means recognition.
   * Pass confusedWith (§7) when the picked distractor word is known.
   */
  logQuizWrong(
    word: string,
    jlptLevel: string = '',
    mode?: 'production',
    confusedWith?: string,
    opts?: ActivityOpts
  ): void {
    this.addActivity({
      type: 'quiz_wrong',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...(mode ? { mode } : {}),
      ...(confusedWith ? { confusedWith } : {}),
      ...tags(opts)
    });
  }

  /**
   * Log a dictionary lookup for a word (passive negative signal, §5.5 -
   * leech-suggestion input only, never used to demote a declared status).
   * logLookup(word, opts) or the older logLookup(word, jlptLevel, opts).
   */
  logLookup(word: string, levelOrOpts: string | ActivityOpts = '', opts?: ActivityOpts): void {
    const jlptLevel = typeof levelOrOpts === 'string' ? levelOrOpts : '';
    this.addActivity({
      type: 'lookup',
      word,
      jlptLevel,
      timestamp: new Date().toISOString(),
      ...tags(typeof levelOrOpts === 'string' ? opts : levelOrOpts)
    });
  }

  /**
   * Log one grammar practice answer for a grammar point (by its title). The
   * server keeps per-point {correct, wrong}; it never moves the word quiz
   * counters.
   */
  logGrammarPractice(title: string, correct: boolean, opts?: ActivityOpts): void {
    if (!title) return;
    this.addActivity({
      type: 'grammar_quiz',
      word: title,
      jlptLevel: '',
      correct,
      timestamp: new Date().toISOString(),
      ...tags(opts)
    });
  }

  /**
   * Add activity to temporary queue
   * ⚠️ Queue is cleared after successful flush - NOT permanent storage
   */
  private addActivity(activity: VocabularyActivity): void {
    this.memQueue.push(activity);

    // Keep the newest when the backlog is pathological - see
    // MAX_QUEUED_ACTIVITIES (memQueue only grows past a few entries when the
    // stored queue cannot be written)
    if (this.memQueue.length > MAX_QUEUED_ACTIVITIES) {
      this.memQueue = this.memQueue.slice(-MAX_QUEUED_ACTIVITIES);
    }

    this.schedulePersist();

    // Auto-flush once a batch has built up - unless we are backing off, in
    // which case this would fire a doomed request per flip
    if (this.memQueue.length >= MAX_QUEUE_SIZE && Date.now() >= this.nextRetryAt) {
      console.log(`[VocabLogger] Queue full (${this.memQueue.length}), triggering flush`);
      this.flush();
    }
  }

  private schedulePersist(): void {
    if (this.persistTimer || typeof window === 'undefined') return;
    this.persistTimer = setTimeout(() => {
      this.persistTimer = null;
      this.persist();
    }, PERSIST_DELAY_MS);
  }

  /**
   * Merge this tab's in-memory activities into the stored (cross-tab) queue.
   * Returns false when the stored queue could not be written - the
   * activities then stay in memory and flush() sends them from there.
   */
  private persist(): boolean {
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    const pending = this.memQueue.slice(this.inFlightFromMem);
    if (pending.length === 0) return true;
    const queue = this.getQueue();
    queue.activities.push(...pending);
    if (queue.activities.length > MAX_QUEUED_ACTIVITIES) {
      queue.activities = queue.activities.slice(-MAX_QUEUED_ACTIVITIES);
    }
    if (!this.saveQueue(queue)) return false;
    this.memQueue = this.memQueue.slice(0, this.inFlightFromMem);
    return true;
  }

  /**
   * Get current queue from localStorage
   */
  private getQueue(): ActivityQueue {
    // Only run in browser environment
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return {
        activities: [],
        lastFlush: 0
      };
    }
    
    try {
      const data = localStorage.getItem(STORAGE_KEY);
      if (data) {
        return JSON.parse(data);
      }
    } catch (error) {
      console.error('Error reading activity queue:', error);
    }
    
    return {
      // 0 = never flushed, so the first batch of a session goes out at the
      // first opportunity rather than waiting out MIN_FLUSH_GAP_MS.
      activities: [],
      lastFlush: 0
    };
  }

  /**
   * Save queue to localStorage (temporary only)
   */
  private saveQueue(queue: ActivityQueue): boolean {
    // Only run in browser environment
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return false;
    }

    // Evicts cached YouTube subtitles and retries if the origin is full
    if (setItemWithEviction(STORAGE_KEY, JSON.stringify(queue))) return true;
    console.error('Error saving activity queue: localStorage unavailable or full');
    return false;
  }

  /**
   * Drop the first `count` activities - exactly the batch that was just sent.
   * NOT a full clear: activities are appended while the POST is in flight
   * (the user keeps flipping cards), and removing the whole key destroyed
   * those - they had never been sent to anyone.
   */
  private dropSent(count: number): void {
    // Only run in browser environment
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return;
    }

    try {
      const queue = this.getQueue();
      queue.activities = queue.activities.slice(count);
      // Stamped even when the queue empties out - a tab that starts flipping
      // again a second later must still respect the shared cadence.
      queue.lastFlush = Date.now();
      this.saveQueue(queue);
    } catch (error) {
      console.error('Error trimming activity queue:', error);
    }
  }

  /**
   * Initialize periodic flush timer
   */
  private initializeFlushTimer(): void {
    // Only run in browser environment
    if (typeof window === 'undefined') {
      return;
    }
    
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }
    
    this.flushTimer = setInterval(() => {
      this.flush();
    }, FLUSH_INTERVAL);
    // Node (unit tests with a window shim) must not stay alive for this
    // timer; browsers return a number and have no unref.
    (this.flushTimer as { unref?: () => void }).unref?.();
  }

  /**
   * Claim the right to flush on behalf of every tab. localStorage has no
   * compare-and-swap, so this is write-then-verify: if another tab wrote
   * after us we back off. The window is microseconds against a POST that
   * lasts seconds, so it removes the race in practice.
   */
  private acquireLock(): boolean {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return true;
    }
    try {
      const held = localStorage.getItem(LOCK_KEY);
      if (held) {
        const { owner, expires } = JSON.parse(held);
        if (owner !== this.tabId && typeof expires === 'number' && expires > Date.now()) {
          return false;
        }
      }
      localStorage.setItem(
        LOCK_KEY,
        JSON.stringify({ owner: this.tabId, expires: Date.now() + LOCK_TTL_MS })
      );
      return JSON.parse(localStorage.getItem(LOCK_KEY) || '{}').owner === this.tabId;
    } catch {
      // Storage unavailable (private mode / quota) - don't block logging
      return true;
    }
  }

  private releaseLock(): void {
    if (typeof window === 'undefined' || typeof localStorage === 'undefined') {
      return;
    }
    try {
      const held = localStorage.getItem(LOCK_KEY);
      if (held && JSON.parse(held).owner === this.tabId) {
        localStorage.removeItem(LOCK_KEY);
      }
    } catch {
      /* ignore */
    }
  }

  /**
   * Flush activities to backend
   * ⚠️ Removes the sent batch from localStorage after a successful send
   */
  async flush({ force = false }: { force?: boolean } = {}): Promise<boolean> {
    // One flush at a time. Every card flip past MAX_QUEUE_SIZE calls flush(),
    // so without this each in-flight batch was re-read and re-sent by the next
    // call - a 300-flip session posted ~1200 events and inflated the
    // leaderboard fourfold.
    if (this.flushing) {
      return false;
    }

    // Backing off after a failure - see RETRY_BASE_MS
    if (Date.now() < this.nextRetryAt) {
      return false;
    }

    // Everything this tab logged goes into the shared queue first
    this.persist();

    const queue = this.getQueue();
    if (queue.activities.length === 0 && this.memQueue.length === 0) {
      return true;
    }

    // Another tab (or this one) posted moments ago - see MIN_FLUSH_GAP_MS
    const lastFlush = Math.max(queue.lastFlush || 0, this.lastFlushLocal);
    if (!force && Date.now() - lastFlush < MIN_FLUSH_GAP_MS) {
      return false;
    }

    // Another tab is mid-flush - it owns these activities, leave them alone
    if (!this.acquireLock()) {
      return false;
    }

    // Re-read under the lock: another tab may have drained the queue between
    // the check above and the moment we took it. A large backlog goes out in
    // MAX_BATCH_SIZE chunks; dropSent() below trims exactly what was sent, so
    // the rest simply goes with the next flush.
    const stored = this.getQueue().activities;
    const fromStored = Math.min(stored.length, MAX_BATCH_SIZE);
    // memQueue is empty here unless the stored queue could not be written
    const fromMem = Math.min(this.memQueue.length, MAX_BATCH_SIZE - fromStored);
    const batch = [...stored.slice(0, fromStored), ...this.memQueue.slice(0, fromMem)];
    if (batch.length === 0) {
      this.releaseLock();
      return true;
    }
    this.inFlightFromMem = fromMem;

    this.flushing = true;
  console.log(`[VocabLogger] Flushing ${batch.length} activities...`);
    
    try {
  // Get session tokens (cached) and select best bearer for f-api
  const authToken = await this.getAuthToken();
      
      if (!authToken) {
        console.warn('[VocabLogger] No auth token, skipping flush');
        // A queue that has flushed before belongs to someone who WAS logged
        // in on this browser, so a missing token now is a transient failure
        // (refresh in flight, expired session, offline), not an
        // anonymous visitor - and the backlog is real study. Keep all of it
        // and back off like a failed POST; it goes out when the token returns
        // or on the next visit. Trimming here used to throw away everything
        // past the newest 50 flips, silently, mid-session.
        if (this.getQueue().lastFlush > 0) {
          this.failureStreak += 1;
          this.nextRetryAt =
            Date.now() +
            Math.min(RETRY_BASE_MS * 2 ** (this.failureStreak - 1), RETRY_MAX_MS);
          return false;
        }
        // Anonymous-safe: keep only the newest activities so the queue
        // can't grow unboundedly in localStorage while logged out
        const current = this.getQueue();
        if (current.activities.length > MAX_QUEUE_SIZE) {
          current.activities = current.activities.slice(-MAX_QUEUE_SIZE);
          this.saveQueue(current);
        }
        if (this.memQueue.length > MAX_QUEUE_SIZE) {
          this.memQueue = this.memQueue.slice(-MAX_QUEUE_SIZE);
        }
        return false;
      }

      // Send to backend via authenticated helper. Raced against a timeout:
      // makeAuthenticatedRequest has no timeout of its own, and a request
      // that never settles would leave `flushing` stuck true - the logger
      // would go quiet for the rest of the tab's life while the user kept
      // flipping cards, which reads as "my stats froze".
      await this.withTimeout(
        makeAuthenticatedRequest(
          'POST',
          BACKEND_ENDPOINT,
          authToken,
          { activities: batch },
          false // no quota notification for this endpoint
        )
      );

      console.log(`✅ Flushed ${batch.length} activities to backend`);

      // ⚠️ IMPORTANT: drop exactly what was sent, keeping anything the user
      // queued while the request was in flight
      this.dropSent(fromStored);
      this.memQueue.splice(0, fromMem);
      this.lastFlushLocal = Date.now();
      this.failureStreak = 0;
      this.nextRetryAt = 0;

      return true;
    } catch (error) {
      // The batch stays queued, so the only question is when to try again.
      // Retrying at the normal cadence against a server that is refusing us
      // just burns the next window's allowance too.
      this.failureStreak += 1;
      const status = (error as { statusCode?: number } | null)?.statusCode;
      const backoff =
        status === 429
          ? RETRY_RATE_LIMITED_MS
          : Math.min(RETRY_BASE_MS * 2 ** (this.failureStreak - 1), RETRY_MAX_MS);
      this.nextRetryAt = Date.now() + backoff;
      console.error(
        `Error flushing activities (retry in ${Math.round(backoff / 1000)}s):`,
        error
      );
      return false;
    } finally {
      this.flushing = false;
      this.inFlightFromMem = 0;
      this.releaseLock();
    }
  }

  /** Reject if `p` has not settled within FLUSH_TIMEOUT_MS. */
  private withTimeout<T>(p: Promise<T>): Promise<T> {
    let timer: ReturnType<typeof setTimeout>;
    return Promise.race([
      p,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Activity flush timed out')),
          FLUSH_TIMEOUT_MS
        );
      }),
    ]).finally(() => clearTimeout(timer)) as Promise<T>;
  }

  /**
   * Get best bearer token for f-api, cached per-tab.
   * Reuses the same Tokens + pickBestToken logic as the rest of the app.
   */
  private async getAuthToken(): Promise<string | null> {
    const now = Date.now();
    if (cachedTokens && now - lastTokenFetchTime < TOKEN_TTL_MS) {
      const bearer = pickBestToken(cachedTokens) || cachedTokens.idToken;
      return bearer || null;
    }

    if (typeof window === 'undefined') {
      return null;
    }

    console.log('[VocabLogger] Fetching tokens via getTokens for f-api');
    try {
      // Initialize with empty tokens; getTokens will populate via setter
      let nextTokens: Tokens = { idToken: '', accessToken: '' };
      await getTokens((t) => {
        const resolved = typeof t === 'function' ? (t as (prev: Tokens) => Tokens)(nextTokens) : t;
        nextTokens = resolved;
      });

      const bearer = pickBestToken(nextTokens) || nextTokens.idToken;
      if (!bearer) {
        // Deliberately NOT cached: caching an empty result would make every
        // flush for the next TOKEN_TTL_MS return null without asking again -
        // ten minutes of flipping queued with nothing draining it, from one
        // blip of the session endpoint.
        cachedTokens = null;
        console.warn('[VocabLogger] No usable bearer token from getTokens');
        return null;
      }

      cachedTokens = nextTokens;
      lastTokenFetchTime = now;

      console.log('[VocabLogger] Bearer token selected and cached for f-api');
      return bearer;
    } catch (error) {
      console.error('Error getting auth token for f-api:', error);
      return null;
    }
  }

  /**
   * Get queue size (for debugging/monitoring)
   */
  getQueueSize(): number {
    return this.getQueue().activities.length + this.memQueue.length;
  }

  /**
   * Cleanup on unmount
   */
  destroy(): void {
    this.persist();
    if (this.persistTimer) {
      clearTimeout(this.persistTimer);
      this.persistTimer = null;
    }
    if (this.flushTimer) {
      clearInterval(this.flushTimer);
    }
  }
}

// Lazy singleton initialization (only in browser)
let loggerInstance: VocabularyActivityLogger | null = null;

function getLogger(): VocabularyActivityLogger {
  // Only create instance in browser environment
  if (typeof window === 'undefined') {
    throw new Error('VocabularyActivityLogger can only be used in browser environment');
  }
  
  if (!loggerInstance) {
    loggerInstance = new VocabularyActivityLogger();
  }
  
  return loggerInstance;
}

// Safe wrapper for SSR
export const vocabularyActivityLogger = {
  logCardFlip: (word: string, jlptLevel: string, sourceOrOpts?: string | ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logCardFlip(word, jlptLevel, sourceOrOpts);
    }
  },
  logMarkedKnown: (word: string, jlptLevel: string, opts?: ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logMarkedKnown(word, jlptLevel, opts);
    }
  },
  logMarkedUnknown: (word: string, jlptLevel: string, opts?: ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logMarkedUnknown(word, jlptLevel, opts);
    }
  },
  logQuizCorrect: (word: string, jlptLevel: string = '', mode?: 'production', opts?: ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logQuizCorrect(word, jlptLevel, mode, opts);
    }
  },
  logQuizWrong: (
    word: string,
    jlptLevel: string = '',
    mode?: 'production',
    confusedWith?: string,
    opts?: ActivityOpts
  ) => {
    if (typeof window !== 'undefined') {
      getLogger().logQuizWrong(word, jlptLevel, mode, confusedWith, opts);
    }
  },
  logLookup: (word: string, levelOrOpts: string | ActivityOpts = '', opts?: ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logLookup(word, levelOrOpts, opts);
    }
  },
  logGrammarPractice: (title: string, correct: boolean, opts?: ActivityOpts) => {
    if (typeof window !== 'undefined') {
      getLogger().logGrammarPractice(title, correct, opts);
    }
  },
  flush: async () => {
    if (typeof window !== 'undefined') {
      return await getLogger().flush();
    }
    return true;
  },
  getQueueSize: () => {
    if (typeof window !== 'undefined') {
      return getLogger().getQueueSize();
    }
    return 0;
  },
  destroy: () => {
    if (typeof window !== 'undefined') {
      getLogger().destroy();
    }
  }
};

// Export class for testing
export default VocabularyActivityLogger;
