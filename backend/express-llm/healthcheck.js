/**
 * Container health probe for express-llm.
 *
 * Kept in a file so the compose healthcheck stays a plain
 * ["CMD", "node", "healthcheck.js"] with no shell metacharacters.
 * The image is node:20-slim (no curl, no wget), hence node rather than curl.
 *
 * Exit 0 = healthy, 1 = unhealthy.
 */

const http = require('http');

const PORT = process.env.PORT || 5400;

const req = http.get(
  { host: '127.0.0.1', port: PORT, path: '/health', timeout: 4000 },
  (res) => {
    // Drain so the socket closes cleanly even if we linger.
    res.resume();
    process.exit(res.statusCode === 200 ? 0 : 1);
  }
);

req.on('timeout', () => {
  req.destroy();
  process.exit(1);
});
req.on('error', () => process.exit(1));
