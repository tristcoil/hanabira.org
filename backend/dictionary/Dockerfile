# Base image (override with --build-arg).
ARG BASE_UBUNTU=ubuntu:26.04
ARG BASE_NODE_SLIM=node:lts-slim
ARG BASE_ALPINE=alpine:3.23
FROM ${BASE_NODE_SLIM} AS node-runtime

# Stage 1a: pack the word audio (256,000 clips) into one small file. Slow with
# the full audio folder, but cached until the audio changes.
FROM ${BASE_ALPINE} AS audio
RUN apk add --no-cache ffmpeg python3
COPY --from=audio_tools shrink_audio.py /
COPY --from=jitendex_audio . /in/
RUN mkdir -p /out/app && python3 /shrink_audio.py /in --pack /out/app/jitendex_audio.db && \
    touch -t 200001010000 /out/app/jitendex_audio.db /out/app

# Stage 1b: sort the rest of the build context into data and code, so that each
# lands in its own image layer and a code edit re-uploads only the small one.
# Fixed dates on the folders keep the layers identical between builds.
FROM ${BASE_ALPINE} AS layers
RUN apk add --no-cache python3
COPY . /ctx/
RUN set -e; mkdir -p /out/data/app /out/code; cd /ctx; \
    if [ -f kanjidic/kanjidic2.json ]; then \
      python3 -c "import json; p='kanjidic/kanjidic2.json'; d=json.load(open(p, encoding='utf8')); json.dump(d, open(p, 'w', encoding='utf8'), ensure_ascii=False, separators=(',', ':'))"; \
      touch -t 200001010000 kanjidic kanjidic/kanjidic2.json; \
    fi; \
    for d in */; do d=${d%/}; [ "$d" = server_modules ] || mv "$d" /out/data/app/; done; \
    cd /; mv /ctx /out/code/app; \
    touch -t 200001010000 /out/data /out/data/app /out/code /out/code/app

# Stage 2: runtime
FROM ${BASE_UBUNTU}

# --- shared base: keep these lines identical in the Dockerfiles of dictionary,
# express and flask, so that Docker stores and downloads this layer only once ---
ENV DEBIAN_FRONTEND=noninteractive
ARG MONGODB_VERSION=9.0.8
RUN set -e; \
    apt-get update; \
    apt-get install -y --no-install-recommends --no-install-suggests curl ca-certificates gnupg; \
    v=$(echo ${MONGODB_VERSION} | cut -d. -f1,2); \
    ( curl -fsSL https://pgp.mongodb.com/server-$v.asc || curl -fsSL https://pgp.mongodb.com/server-${v%.*}.asc ) \
        | gpg -o /usr/share/keyrings/mongodb-server.gpg --dearmor; \
    echo "deb [ arch=amd64,arm64 signed-by=/usr/share/keyrings/mongodb-server.gpg ] https://repo.mongodb.org/apt/ubuntu $(. /etc/os-release && echo $VERSION_CODENAME)/mongodb-org/$v multiverse" \
        > /etc/apt/sources.list.d/mongodb-org.list; \
    apt-get update; \
    apt-get install -y --no-install-recommends --no-install-suggests \
        mongodb-org-server=${MONGODB_VERSION} libatomic1 libstdc++6; \
    apt-get purge -y --auto-remove gnupg; \
    rm -rf /var/lib/apt/lists/*; \
    mkdir -p /data/db /var/log/mongodb; \
    chown -R mongodb:mongodb /data/db /var/log/mongodb
# --- end of shared base ---

# Node.js comes from the official node image. (Same lines in dictionary and
# express, which share these layers too.)
COPY --from=node-runtime /usr/local/bin/node /usr/local/bin/node
COPY --from=node-runtime /usr/local/lib/node_modules /usr/local/lib/node_modules
RUN ln -s ../lib/node_modules/npm/bin/npm-cli.js /usr/local/bin/npm && \
    ln -s ../lib/node_modules/npm/bin/npx-cli.js /usr/local/bin/npx && node --version && npm --version

# MeCab. /usr/share/mecab/dic/juman is only the source of the compiled
# dictionary in /var/lib/mecab (200 MB), so it is not kept.
RUN apt-get update && \
    apt-get install -y --no-install-recommends --no-install-suggests mecab mecab-jumandic-utf8 && \
    rm -rf /var/lib/apt/lists/* /usr/share/mecab/dic/juman && \
    echo 猫が好きです | mecab

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund && \
    npm uninstall --omit=dev kuroshiro && \
    npm install --omit=dev --no-audit --no-fund kuroshiro@1.1.2 && \
    npm cache clean --force

COPY --from=audio /out/app/ /app/
COPY --from=layers /out/data/app/ /app/
COPY --from=layers /out/code/app/ /app/

EXPOSE 5200

# mongod on loopback only (seed script and main_server are its sole clients, in this
# container). Data and log live in /tmp: this database is re-seeded from the JSON on
# every start anyway, and /data/db + /var/log/mongodb belong to the mongodb user while
# mongod runs as root, which fails once the compose file drops all capabilities.
CMD ["sh", "-c", "mkdir -p /tmp/mongodb && mongod --dbpath /tmp/mongodb --bind_ip 127.0.0.1 --wiredTigerCacheSizeGB 0.25 --fork --logpath /tmp/mongod.log && node seed_jmdict_data.js && sleep 2 && node main_server.js"]
