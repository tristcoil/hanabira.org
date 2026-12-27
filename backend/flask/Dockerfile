# Base image (override with --build-arg).
ARG BASE_UBUNTU=ubuntu:26.04

# MongoDB 8.0 "bridge" binaries. Earlier self-hosted releases left ./user_db at
# featureCompatibilityVersion 7.0, which the MongoDB 9.0 below refuses to open.
# scripts/mongo_fcv_preflight.py opens such data with 8.0 once, backs it up and
# raises FCV to 8.0 (see docker-entrypoint.sh).
FROM mongo:8.0 AS mongo8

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

RUN apt-get update && \
    apt-get install -y --no-install-recommends --no-install-suggests python3-pip python3-venv && \
    rm -rf /var/lib/apt/lists/*

COPY --from=mongo8 /usr/bin/mongod /usr/bin/mongodump /opt/mongodb-8.0/bin/
# The bridge mongod links libcurl/libssl dynamically; fail the build, not a
# user's upgrade, if the base image lacks a library it needs.
RUN apt-get update && \
    apt-get install -y --no-install-recommends --no-install-suggests libcurl4t64 || \
    apt-get install -y --no-install-recommends --no-install-suggests libcurl4; \
    rm -rf /var/lib/apt/lists/* && \
    ! ldd /opt/mongodb-8.0/bin/mongod | grep "not found" && \
    /opt/mongodb-8.0/bin/mongod --version | head -1

WORKDIR /app

# Install deps from requirements.txt (single source of truth - a hardcoded pip
# list here once drifted and silently dropped zstandard/pywebpush, killing Anki
# .apkg import and web push in prod). Copied alone first for layer caching.
# requirements.lock holds the exact versions (pip freeze of the image we run);
# requirements.txt is only the list of direct dependencies, kept for humans.
COPY requirements.txt requirements.lock ./
ARG REQUIREMENTS_FILE=requirements.lock
RUN python3 -m venv venv && \
    ./venv/bin/pip install --no-cache-dir --upgrade pip && \
    ./venv/bin/pip install --no-cache-dir -r ${REQUIREMENTS_FILE}

COPY . .

ENV FLASK_RUN_HOST=0.0.0.0
ENV APP_ENV=prod

EXPOSE 5100

# mongod listens on loopback ONLY. Every client of this database (flask, the jobs
# scheduler, the backup sidecar that shares this container's network namespace)
# runs inside this container, so nothing on the compose network has any business
# reaching port 27017. --bind_ip_all here once exposed every user collection,
# unauthenticated, to every container on the network.
# docker-entrypoint.sh runs the FCV pre-flight, then mongod and gunicorn in the
# foreground and shuts both down cleanly on `docker stop` (the old
# `mongod --fork && gunicorn` CMD left mongod to be killed on every stop).
RUN chmod +x /app/docker-entrypoint.sh
STOPSIGNAL SIGTERM
CMD ["/app/docker-entrypoint.sh"]
