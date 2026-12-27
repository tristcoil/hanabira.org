# Stage 1: Build Stage
# Base image (override with --build-arg BASE_NODE_ALPINE=...).
ARG BASE_NODE_ALPINE=node:lts-alpine
ARG BASE_ALPINE=alpine:3.23

# Audio stage: smaller copies of the clips in public/audio, one folder per
# image layer. Slow with the full audio folder, but cached until it changes.
FROM ${BASE_ALPINE} AS audio
RUN apk add --no-cache ffmpeg python3
COPY --from=audio_tools shrink_audio.py /
COPY public/audio /in/
RUN set -e; python3 /shrink_audio.py /in /small; \
    mkdir -p /out/ja/public/audio /out/tanos/public/audio /out/rest/public; \
    if [ -d /small/japanese ]; then mv /small/japanese /out/ja/public/audio/; fi; \
    for d in /small/tanos*; do if [ -d "$d" ]; then mv "$d" /out/tanos/public/audio/; fi; done; \
    mv /small /out/rest/public/audio; \
    find /out -exec touch -t 200001010000 {} +

FROM ${BASE_NODE_ALPINE} AS builder

# Set environment variables
#ENV NODE_ENV=production  # webpack could not find components
ENV APP_ENV=prod

# Set working directory
WORKDIR /app

# Install dependencies
# Copy package.json, package-lock.json AND .npmrc first for better caching.
# .npmrc carries legacy-peer-deps=true, which the lockfile was resolved with
# (without it npm would also install optional peer dependencies).
COPY package*.json .npmrc ./

RUN npm ci

# Copy the rest of the application code
COPY . .

# Drop PWA artifacts a previous local build may have left in the context's
# public/ (sw.js / workbox-<hash>.js / worker-<id>.js are gitignored but not
# dockerignored) so the image never serves stale duplicates.
RUN rm -f public/sw.js public/sw.js.map public/workbox-* public/worker-* public/fallback-*

# Build the Next.js application.
# The webpack build outgrew Node's default ~4GB heap (2026-10-04: "JavaScript
# heap out of memory" at ~4040MB), so give it 8GB. Scoped to this RUN so the runtime image keeps the default.
# API rewrites (next.config.js) are fixed at build time: point them at the
# docker compose service names.
ENV FLASK_HOST=flask-dynamic-db \
    EXPRESS_DB_HOST=express-db \
    EXPRESS_LLM_HOST=express-llm \
    DICTIONARY_HOST=dictionary-db
RUN NODE_OPTIONS=--max-old-space-size=8192 npm run build

# Re-layer the output by change-rate so `docker push` only re-uploads what
# actually changed (the registry skips digest-identical layers):
#   - public/ media (images, PDFs) is byte-stable across builds,
#     but next-pwa regenerates sw.js / workbox-<hash>.js / worker-<id>.js
#     INTO public/ with new hashed names every build - quarantine those into
#     public-pwa/ or they'd change that layer's digest each deploy;
#   - the traced node_modules (~76MB) only changes when dependencies change;
#   - what remains in .next/standalone (server.js + prerendered pages) is the
#     genuinely volatile core.
RUN mkdir -p /app/public-pwa \
    && find /app/public -maxdepth 1 \( -name 'sw.js*' -o -name 'workbox-*' -o -name 'worker-*' -o -name 'fallback-*' \) -exec mv {} /app/public-pwa/ \; \
    && mv /app/.next/standalone/node_modules /app/standalone-node-modules \
    && rm -rf /app/.next/standalone/public /app/.next/standalone/content

# Split the rest of public/ into layers the same way, and pin every file date:
# layer digests include them, and git checkouts change them.
RUN set -e; \
    split() { n=$1; shift; mkdir -p /app/pl/$n/public; \
      for p in "$@"; do [ -e public/$p ] || continue; \
        mkdir -p /app/pl/$n/public/$(dirname $p); mv public/$p /app/pl/$n/public/$p; done; }; \
    rm -rf public/audio; \
    split img img; \
    split docs downloads; \
    find /app/pl /app/public /app/public-pwa /app/content -exec touch -c -t 200001010000 {} +

# Stage 2: Production Stage
FROM ${BASE_NODE_ALPINE}

# Set environment variables
ENV NODE_ENV=production
ENV APP_ENV=prod

# Set working directory
WORKDIR /app

# Standalone output is self-contained - no npm install needed.
# Layers are ordered stable -> volatile and split by change-rate (see the
# re-layer step in the builder): a routine code deploy re-uploads only the
# standalone core + .next/static + the small PWA layer; the public
# layer and node_modules keep their digests and the registry skips them.
COPY --from=audio /out/ja/ ./
COPY --from=audio /out/tanos/ ./
COPY --from=builder /app/pl/docs/ ./
COPY --from=builder /app/pl/img/ ./
COPY --from=audio /out/rest/ ./
COPY --from=builder /app/public ./public
COPY --from=builder /app/standalone-node-modules ./node_modules
COPY --from=builder /app/content ./content
# PWA service worker files - regenerated with new hashed names every build
COPY --from=builder /app/public-pwa ./public
# Volatile core: server.js + .next/server prerendered pages
COPY --from=builder /app/.next/standalone ./
COPY --from=builder /app/.next/static ./.next/static

# Expose the desired port
EXPOSE 3000

# Bind the standalone server to all interfaces. Docker auto-sets HOSTNAME to the
# container id, which Next's server.js would otherwise bind to (eth0 IP only),
# breaking in-container healthchecks against localhost.
ENV HOSTNAME="0.0.0.0"
ENV PORT=3000

# Start via the standalone server (no npm required)
CMD ["node", "server.js"]
