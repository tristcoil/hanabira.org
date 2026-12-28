/** @type {import('next').NextConfig} */

// Evaluated once when `next build` runs (dev-server start in dev) and inlined
// into every bundle below - the footer's "Last updated" build date. The
// config `env` key is not enough: it skips the SSR bundle of client components.
const BUILD_DATE = new Date().toLocaleDateString('en-US', {
  year: 'numeric',
  month: 'long',
  day: 'numeric',
});

const nextConfig = {
  output: 'standalone',
  // Pin the tracing root to this app. Without it, Next 16 infers the monorepo
  // root from the stray package-lock.json there and nests the standalone
  // output, breaking the flat layout the Dockerfile copies.
  outputFileTracingRoot: __dirname,
  // The Next server is the only entry point (no reverse proxy in front), so
  // it proxies every API prefix itself (see rewrites below). LLM calls and
  // batch OCR can run for minutes and Anki decks can be hundreds of MB.
  experimental: {
    proxyTimeout: 310_000,
    proxyClientMaxBodySize: '512mb',
  },
  webpack: (config, { webpack }) => {
    config.plugins.push(
      new webpack.DefinePlugin({
        'process.env.NEXT_PUBLIC_BUILD_DATE': JSON.stringify(BUILD_DATE),
      })
    );
    return config;
  },
  images: {
    remotePatterns: [
      {
        protocol: 'https',
        hostname: 'i.ytimg.com',
        pathname: '/vi/**',
      },
      {
        protocol: 'https',
        hostname: 'img.youtube.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'yt3.googleusercontent.com',
        pathname: '/**',
      },
      {
        protocol: 'https',
        hostname: 'yt3.ggpht.com',
        pathname: '/**',
      },
    ],
  },
  async headers() {
    return [
      {
        // SharedArrayBuffer + WASM threads require COOP/COEP on the manga reader route
        source: '/manga-reader',
        headers: [
          { key: 'Cross-Origin-Opener-Policy', value: 'same-origin' },
          { key: 'Cross-Origin-Embedder-Policy', value: 'require-corp' },
        ],
      },
    ];
  },
  async redirects() {
    return [
      // Old bookmarks from earlier versions keep working.
      {
        source: '/grammarpoint/:slug*',
        destination: '/japanese/grammarpoint/:slug*',
        permanent: true,
      },
      { source: '/kanji-dashboard', destination: '/kanji-dashboard-prod', permanent: true },
      { source: '/kanji-dashboard-v2', destination: '/kanji-dashboard-prod', permanent: true },
      { source: '/kanji-dashboard-v3', destination: '/kanji-dashboard-prod', permanent: true },
      { source: '/ichiran-modal', destination: '/ichiran', permanent: true },
      { source: '/z-old/flashcards-kanji', destination: '/japanese/flashcards', permanent: true },
      { source: '/z-old/flashcards-words', destination: '/japanese/flashcards', permanent: true },
      // "Your Japanese Brain" became /my-knowledge's Progress view, which was
      // then folded into the dashboard's Progress tab (Detailed stats). Query
      // values pass through.
      { source: '/japanese/brain', destination: '/user-dashboard?tab=progress', permanent: true },
      {
        source: '/my-knowledge',
        has: [{ type: 'query', key: 'view', value: 'progress' }],
        destination: '/user-dashboard?tab=progress',
        permanent: true,
      },
      // ...and the rest of /my-knowledge became the dashboard's Words tab
      // (?status/?source/?q/?lang pass through). Must follow the rule above.
      { source: '/my-knowledge', destination: '/user-dashboard?tab=words', permanent: true },
      // /japanese has no page of its own, yet breadcrumbs link to it: send
      // it to the unified hub.
      { source: '/japanese', destination: '/content?lang=japanese', permanent: true },
      { source: '/z-old/:path*', destination: '/', permanent: true },
      // Earlier versions had a login screen; there is nothing to sign in to now.
      { source: '/auth/:path*', destination: '/', permanent: false },
      { source: '/api/auth/:path*', destination: '/', permanent: false },
    ];
  },
  // Rewrite destinations are baked in at `next build`. The Dockerfile sets the
  // *_HOST variables to the compose service names; `npm run dev` outside
  // Docker falls back to localhost.
  async rewrites() {
    const flaskHost = process.env.FLASK_HOST || 'localhost';
    const expressDbHost = process.env.EXPRESS_DB_HOST || 'localhost';
    const expressLlmHost = process.env.EXPRESS_LLM_HOST || 'localhost';
    const dictionaryHost = process.env.DICTIONARY_HOST || 'localhost';
    return [
      // User data (Flask)
      { source: '/f-api/:path*', destination: `http://${flaskHost}:5100/f-api/:path*` },
      // Static content + Ichiran tokenizer (express-db)
      { source: '/e-api/:path*', destination: `http://${expressDbHost}:8000/e-api/:path*` },
      { source: '/i-api/:path*', destination: `http://${expressDbHost}:8000/i-api/:path*` },
      // Dictionary / furigana
      { source: '/d-api/:path*', destination: `http://${dictionaryHost}:5200/d-api/:path*` },
      // Word audio: saved words (all releases) store this path, the clips are
      // in the dictionary service.
      { source: '/audio/jitendex_audio/:file', destination: `http://${dictionaryHost}:5200/d-api/v1/audio/:file` },
      // LLM service, and its subtitle-translation job API (incl. SSE progress)
      { source: '/llm-api/:path*', destination: `http://${expressLlmHost}:5400/llm-api/:path*` },
      { source: '/t-api/v1/:path*', destination: `http://${expressLlmHost}:5400/llm-api/v1/subtitle/:path*` },
    ];
  },
}

// Next 16: Turbopack is the default bundler and `next dev`/`next build` fail
// when a custom `webpack` config is present. We keep webpack for production
// builds only (`next build --webpack` in package.json) so next-pwa and the
// DefinePlugin build date keep working unchanged, while dev runs on Turbopack
// with the webpack/PWA pieces stripped out (next-pwa was disabled in
// development anyway).
const { PHASE_DEVELOPMENT_SERVER } = require('next/constants');

module.exports = () => {
  process.env.NEXT_PUBLIC_BUILD_DATE = BUILD_DATE;
  const { webpack, ...turboConfig } = nextConfig;
  return turboConfig;
};
