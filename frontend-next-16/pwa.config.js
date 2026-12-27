// Service worker caching rules, consumed by scripts/build-sw.mjs after `next build`.
const runtimeCaching = [
  {
    // Per-user answers never go through a cache. The catch-all below used to
    // cache them for 24 h and serve that copy whenever the network took over
    // 10 s: a day-old review count shown as current, and - since the cache
    // key ignores the Authorization header - another account's data (or its
    // login token, /api/token) on a shared device. First match wins, so this
    // rule must stay first.
    urlPattern: /\/(?:f-api|w-api|llm-api|m-api|auth)\/|\/api\/token(?:[/?]|$)/i,
    handler: 'NetworkOnly',
  },
  {
    urlPattern: /^https:\/\/fonts\.(?:googleapis|gstatic)\.com\/.*/i,
    handler: 'CacheFirst',
    options: {
      cacheName: 'google-fonts',
      expiration: {
        maxEntries: 4,
        maxAgeSeconds: 365 * 24 * 60 * 60 // 1 year
      }
    }
  },
  {
    urlPattern: /\.(?:eot|otf|ttc|ttf|woff|woff2|font.css)$/i,
    handler: 'StaleWhileRevalidate',
    options: {
      cacheName: 'static-font-assets',
      expiration: {
        maxEntries: 4,
        maxAgeSeconds: 7 * 24 * 60 * 60 // 7 days
      }
    }
  },
  {
    urlPattern: /\.(?:jpg|jpeg|gif|png|svg|ico|webp)$/i,
    handler: 'StaleWhileRevalidate',
    options: {
      cacheName: 'static-image-assets',
      expiration: {
        maxEntries: 64,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      }
    }
  },
  {
    urlPattern: /\.(?:js)$/i,
    handler: 'StaleWhileRevalidate',
    options: {
      cacheName: 'static-js-assets',
      expiration: {
        maxEntries: 32,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      }
    }
  },
  {
    urlPattern: /\.(?:css|less)$/i,
    handler: 'StaleWhileRevalidate',
    options: {
      cacheName: 'static-style-assets',
      expiration: {
        maxEntries: 32,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      }
    }
  },
  {
    urlPattern: /\.(?:json|xml|csv)$/i,
    handler: 'NetworkFirst',
    options: {
      cacheName: 'static-data-assets',
      expiration: {
        maxEntries: 32,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      }
    }
  },
  {
    urlPattern: /\/api\/.*$/i,
    handler: 'NetworkFirst',
    options: {
      cacheName: 'apis',
      expiration: {
        maxEntries: 16,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      },
      networkTimeoutSeconds: 10 // timeout after 10 seconds
    }
  },
  {
    // The manga reader must survive a train tunnel: a volume kept on the
    // device holds its pages and OCR in IndexedDB, and only the app shell
    // stands between that and reading. The catch-all below would cache it,
    // but in a 32-entry bucket shared with every other page.
    urlPattern: /\/(manga-reader|mokuro-reader)(\/.*)?$/i,
    handler: 'NetworkFirst',
    options: {
      cacheName: 'manga-reader-shell',
      expiration: {
        maxEntries: 8,
        maxAgeSeconds: 30 * 24 * 60 * 60 // 30 days
      },
      networkTimeoutSeconds: 5
    }
  },
  {
    urlPattern: /.*/i,
    handler: 'NetworkFirst',
    options: {
      cacheName: 'others',
      expiration: {
        maxEntries: 32,
        maxAgeSeconds: 24 * 60 * 60 // 24 hours
      },
      networkTimeoutSeconds: 10
    }
  }
];

module.exports = { runtimeCaching };
