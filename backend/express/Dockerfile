# Base image (override with --build-arg).
ARG BASE_UBUNTU=ubuntu:26.04
ARG BASE_NODE_SLIM=node:lts-slim
FROM ${BASE_NODE_SLIM} AS node-runtime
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

WORKDIR /app

COPY package*.json ./
RUN npm install --omit=dev --no-audit --no-fund && npm cache clean --force

# Copy the Express app files to the container
COPY . .

# when we have express API listener daemonized to interact with DB
EXPOSE 8000

# start mongo, seed static data, start express server wrapper daemon
# mongod on loopback only: the seed scripts and the express app are the sole
# clients and run in this container; other services reach express over HTTP.
# Data and log live in /tmp: the database is re-seeded on every start, and /data/db +
# /var/log/mongodb belong to the mongodb user while mongod runs as root, which fails
# once the compose file drops all capabilities.
CMD ["sh", "-c", "mkdir -p /tmp/mongodb && mongod --dbpath /tmp/mongodb --bind_ip 127.0.0.1 --fork --logpath /tmp/mongod.log && ./seed_db_wrapper.sh"]
