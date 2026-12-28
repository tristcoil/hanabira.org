const express = require("express");
const router = express.Router();
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

const CACHE_DIR = path.join(__dirname, "..", "cache", "ichiran");

// Primary upstream: the docker-network hostname (correct under compose).
const PRIMARY_UPSTREAM = process.env.ICHIRAN_UPSTREAM || "http://ichiran-main:5900";
// Dev convenience: when express runs OUTSIDE a container the docker hostname
// can't resolve, so transparently fall back to the host-published Ichiran port.
// Under compose `ichiran-main` resolves, so this fallback is never reached and
// localhost is never used there. Only auto-fall-back when the upstream wasn't
// explicitly configured, so an intentional ICHIRAN_UPSTREAM is always honored.
const DEV_FALLBACK_UPSTREAM = "http://localhost:5900";
const ALLOW_DEV_FALLBACK = !process.env.ICHIRAN_UPSTREAM;

// Remember the base URL that actually answered, so we only probe once.
let resolvedUpstream = null;

// Above iapi.py's own 30s subprocess limit, so a genuinely slow parse still
// gets its answer, but a wedged upstream cannot hold a concurrency slot open
// forever - without this the gate below would deadlock the whole ichiran path
// after MAX_CONCURRENT hung requests.
const UPSTREAM_TIMEOUT_MS = Number(process.env.ICHIRAN_TIMEOUT_MS || 45000);

/**
 * POST to the Ichiran upstream, transparently falling back to the
 * host-published port when the docker hostname is unreachable (dev only).
 */
async function fetchIchiranUpstream(payload) {
  const candidates = resolvedUpstream
    ? [resolvedUpstream]
    : ALLOW_DEV_FALLBACK
      ? [PRIMARY_UPSTREAM, DEV_FALLBACK_UPSTREAM]
      : [PRIMARY_UPSTREAM];

  let lastErr;
  for (const base of candidates) {
    try {
      const response = await fetch(`${base}/i-api/v1/ichiran`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
      });
      if (resolvedUpstream !== base) {
        resolvedUpstream = base;
        if (base === DEV_FALLBACK_UPSTREAM) {
          console.log(`[ichiran-cache] Upstream ${PRIMARY_UPSTREAM} unreachable - using dev fallback ${base}`);
        }
      }
      return response;
    } catch (err) {
      // A timeout means the upstream ANSWERED the connection and then stalled,
      // so trying the next candidate just doubles the wait on a wedged ichiran.
      // Only a connection/DNS failure justifies falling back.
      if (err.name === "TimeoutError" || err.name === "AbortError") throw err;
      lastErr = err;
    }
  }
  throw lastErr;
}

// Ensure cache directory exists
if (!fs.existsSync(CACHE_DIR)) {
  fs.mkdirSync(CACHE_DIR, { recursive: true });
}

/**
 * Generate a safe filename from the request text.
 * Uses SHA-256 hash to avoid filesystem issues with special characters.
 */
function getCacheKey(text) {
  return crypto.createHash("sha256").update(text).digest("hex");
}

function getCachePath(key) {
  // Use 2-level directory structure to avoid too many files in one dir
  const prefix = key.substring(0, 2);
  const dir = path.join(CACHE_DIR, prefix);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  return path.join(dir, `${key}.json`);
}

// Ichiran is a fork-per-request analyser: every cache MISS spawns a fresh
// ichiran-cli, which is an SBCL process that loads a compressed core before it
// answers. Nothing upstream limits that, and
// this router used to forward every miss the moment it arrived - so N
// simultaneous uncached parses meant N SBCL processes inside ichiran-main's
// 1.3G cgroup, and the kernel OOM killer picked the winner.
//
// express-db runs as a single process (no cluster), and every path to ichiran
// goes through this router, so this counter is a true global cap.
//
// 4, and this number is PAIRED WITH ichiran-main's cpus limit in the compose
// files - neither is worth changing alone. Load tested 2026-09-09 at 8 clients
// against a real jmdict, uncached (req/s at conc=8):
//
//              gate=3   gate=4   gate=6   gate=8
//   2 cpus       6.7      5.7      5.5      -
//   3 cpus       6.9      8.6      8.0      7.5
//
// At 2 cpus a bigger gate only thrashes, so 3 was right there. At 3 cpus the
// extra core has somewhere to go and 4 wins on throughput AND p95 (~1060ms vs
// ~1400ms at gate 6), for 402 MB peak inside the 1.3G limit. Memory was never
// the constraint - it stayed near 360 MB even under 120 concurrent clients.
// Raising this alone made things WORSE; raise the cpus limit with it.
const MAX_CONCURRENT = Number(process.env.ICHIRAN_MAX_CONCURRENT || 4);
// Past this many waiting, shedding load beats queueing it: the client has long
// since given up, but the work would still be spent when its turn came.
const MAX_QUEUED = Number(process.env.ICHIRAN_MAX_QUEUED || 30);

let active = 0;
const waiting = [];

/** Resolves true once a slot is held, or false immediately when the queue is full. */
function acquireSlot() {
  if (active < MAX_CONCURRENT) {
    active += 1;
    return Promise.resolve(true);
  }
  if (waiting.length >= MAX_QUEUED) {
    return Promise.resolve(false);
  }
  return new Promise((resolve) => waiting.push(resolve));
}

function releaseSlot() {
  const next = waiting.shift();
  // Hand the slot straight to the next waiter rather than decrementing and
  // letting it re-race for it.
  if (next) next(true);
  else active -= 1;
}

// --- sentence-level caching ------------------------------------------------
//
// The cache key used to be a hash of the WHOLE input, so a paragraph that
// differed from a cached one by a single character re-segmented every sentence
// in it. Load testing 2026-09-09 measured an uncached parse at ~8 req/s and a
// cached one at ~830 req/s, so moving traffic onto the cached path is worth far
// more than any tuning of ichiran itself.
//
// This is only sound because ichiran emits one `data` element per segment and
// passes punctuation through as plain strings, so concatenating the per-sentence
// arrays reproduces the whole-text array exactly.
//
// The BOUNDARY RULE matters and was found by measurement: ichiran merges a run
// of adjacent punctuation and whitespace into a SINGLE string element. Splitting
// straight after the terminator pushed that tail into the next part and produced
// two elements where ichiran produced one - "猫。。犬。" and "A。\nB。" and
// "A。 B。" all differed. So a part keeps its entire trailing run of terminators
// and whitespace, and the next part always starts on a real character. With that
// rule, 19 of 19 texts (including every one of those failures) concatenate
// byte-identically to the whole-text response.
const SENTENCE_TERMINATOR = /[。！？!?]/;
const TERMINATOR_OR_SPACE = /[\s。！？!?]/;

function splitSentences(text) {
  const parts = [];
  let start = 0;
  for (let i = 0; i < text.length; i++) {
    if (!SENTENCE_TERMINATOR.test(text[i])) continue;
    let j = i + 1;
    while (j < text.length && TERMINATOR_OR_SPACE.test(text[j])) j++;
    if (j >= text.length) break; // trailing run - leave it on this part
    parts.push(text.slice(start, j));
    start = j;
    i = j - 1;
  }
  if (start < text.length) parts.push(text.slice(start));
  return parts;
}

function readCache(text, format) {
  try {
    const p = getCachePath(getCacheKey(`${text}:${format}`));
    if (fs.existsSync(p)) return JSON.parse(fs.readFileSync(p, "utf-8"));
  } catch (err) {
    console.error(`[ichiran-cache] Cache read error:`, err.message);
  }
  return null;
}

function writeCache(text, format, payload) {
  // Async on purpose - never make a request wait on the cache write.
  const p = getCachePath(getCacheKey(`${text}:${format}`));
  fs.writeFile(p, JSON.stringify(payload), "utf-8", (err) => {
    if (err) console.error(`[ichiran-cache] Cache write error:`, err.message);
  });
}

/** Fetch one piece of text from upstream, holding a concurrency slot for it. */
async function analyzeUpstream(text, format) {
  const gotSlot = await acquireSlot();
  if (!gotSlot) {
    console.warn(`[ichiran-cache] SHED (${active} active, ${waiting.length} queued): "${text.substring(0, 40)}"`);
    return { shed: true };
  }
  try {
    const response = await fetchIchiranUpstream({ text, format });
    if (!response.ok) {
      const errorText = await response.text();
      console.error(`[ichiran-cache] Upstream error ${response.status}:`, errorText);
      return { httpError: response.status, details: errorText };
    }
    return { payload: await response.json() };
  } finally {
    releaseSlot();
  }
}

/**
 * POST /i-api/v1/ichiran
 * Caching proxy for the Ichiran morphological analyzer.
 * Checks file-based cache first; on miss, forwards to upstream Ichiran service.
 */
router.post("/ichiran", async (req, res) => {
  const { text } = req.body;
  const format = req.body.format || "full";

  if (!text || typeof text !== "string") {
    return res.status(400).json({ error: "Missing or invalid 'text' field" });
  }

  // Whole-text cache first: it is one read for an exact repeat, and it still
  // serves the entries written before sentence-level caching existed.
  const whole = readCache(text, format);
  if (whole) {
    console.log(`[ichiran-cache] HIT: "${text.substring(0, 40)}..."`);
    return res.json(whole);
  }

  const parts = splitSentences(text);

  // Single sentence (or no terminator at all - subtitles, search boxes): the
  // part key IS the whole-text key, so this is exactly the old behaviour.
  if (parts.length < 2) {
    console.log(`[ichiran-cache] MISS: "${text.substring(0, 40)}..."`);
    let result;
    try {
      result = await analyzeUpstream(text, format);
    } catch (err) {
      console.error(`[ichiran-cache] Upstream fetch error:`, err.message);
      return res.status(502).json({ error: "Failed to reach Ichiran service", details: err.message });
    }
    if (result.shed) {
      return res.status(503).json({
        error: "Ichiran is busy",
        details: "Too many analyses in flight - please retry in a moment",
      });
    }
    if (result.httpError) {
      return res.status(result.httpError).json({ error: "Ichiran upstream error", details: result.details });
    }
    writeCache(text, format, result.payload);
    return res.json(result.payload);
  }

  // Multi-sentence: resolve each sentence separately so the cached ones cost
  // nothing and only the genuinely new ones reach ichiran.
  const data = [];
  let hits = 0;
  for (const part of parts) {
    const cached = readCache(part, format);
    if (cached) {
      data.push(...cached.data);
      hits += 1;
      continue;
    }
    let result;
    try {
      result = await analyzeUpstream(part, format);
    } catch (err) {
      console.error(`[ichiran-cache] Upstream fetch error:`, err.message);
      return res.status(502).json({ error: "Failed to reach Ichiran service", details: err.message });
    }
    if (result.shed) {
      return res.status(503).json({
        error: "Ichiran is busy",
        details: "Too many analyses in flight - please retry in a moment",
      });
    }
    if (result.httpError) {
      return res.status(result.httpError).json({ error: "Ichiran upstream error", details: result.details });
    }
    // Cached under the SENTENCE, which is the whole point: the next paragraph
    // that happens to contain this sentence gets it for free.
    writeCache(part, format, result.payload);
    data.push(...result.payload.data);
  }

  console.log(`[ichiran-cache] SENTENCES ${hits}/${parts.length} cached: "${text.substring(0, 40)}..."`);
  // Deliberately NOT cached under the whole-text key too - that would double the
  // storage for every paragraph to save a handful of file reads on the exact
  // same input, which is the case sentence-level caching exists to stop relying on.
  return res.json({ text, format, data });
});

module.exports = router;
