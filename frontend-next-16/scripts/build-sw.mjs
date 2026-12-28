// Generates public/sw.js after `next build` (replaces next-pwa, which needs webpack).
//
// Thin client by design: the worker precaches only the install assets (icons,
// manifest) and keeps the runtime caching rules from pwa.config.js. It does not
// precache the site's audio/data/images - phones install a shell, not a mirror.
// Push handling lives in worker/index.js and is loaded with importScripts.
// File names (sw.js, workbox-*.js, worker-*.js) match what the Dockerfile moves
// into public-pwa/.
import { createRequire } from "node:module";
import { copyFileSync, readdirSync, rmSync } from "node:fs";
import { generateSW } from "workbox-build";

const require = createRequire(import.meta.url);
const { runtimeCaching } = require("../pwa.config.js");

for (const f of readdirSync("public")) {
  if (/^(sw\.js(\.map)?|workbox-.*\.js(\.map)?|worker-.*\.js)$/.test(f)) rmSync(`public/${f}`);
}
copyFileSync("worker/index.js", "public/worker-push.js");

const { count, size, warnings } = await generateSW({
  swDest: "public/sw.js",
  globDirectory: "public",
  globPatterns: ["manifest.json", "hanabira-icon-*.png", "web-app-manifest-*.png"],
  importScripts: ["worker-push.js"],
  skipWaiting: true,
  clientsClaim: true,
  cleanupOutdatedCaches: true,
  sourcemap: false,
  runtimeCaching,
});
warnings.forEach((w) => console.warn("[build-sw]", w));
console.log(`[build-sw] sw.js generated: ${count} precached files, ${size} bytes`);
