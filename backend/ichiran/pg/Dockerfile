# ichiran-pg: postgres carrying ichiran's jmdict dictionary.
#
# This mirrors src/docker/postgres-dockerfile, with two changes.
#
# 1. postgres:18, not postgres:latest. The deployed data directory is a bind
#    mount (./docker/pgdata) initialised by PostgreSQL 18. A major
#    version will not start on another major's PGDATA, so the day `latest`
#    rolls to 19 a rebuild would produce an image that refuses to boot on the
#    existing data with "database files are incompatible with server". Bump this
#    deliberately, with a dump-and-restore, never by drifting.
#
# 2. ICHIRAN_DB_URL has a default. It used to be a build arg with no default and
#    was recorded nowhere in this repo - the only copy of the value was inside
#    the built image's history, which is not a place to keep a build input.
#    Recovered 2026-09-09 with `docker history --no-trunc`.
#
#   docker compose build pg
#
# The dump is ~197 MB and the restore runs on FIRST BOOT against an empty PGDATA,
# not at build time, so a fresh container takes a few minutes before it accepts
# connections. If the release URL ever disappears, the dump can be lifted out of
# any image built from this file:
#
#   docker run --rm hanabira-selfhosted:pg cat /ichiran.pgdump > ichiran.pgdump
# Base image (override with --build-arg).
ARG BASE_POSTGRES=postgres:18
FROM ${BASE_POSTGRES}

ARG ICHIRAN_DB_URL=https://github.com/tshatrov/ichiran/releases/download/ichiran-250113/ichiran-250113.pgdump

RUN    DEBIAN_FRONTEND=noninteractive \
       apt-get update \
    && apt-get install -y wget \
    && rm -rf /var/lib/apt/lists/*

RUN localedef -i ja_JP -c -f UTF-8 -A /usr/share/locale/locale.alias ja_JP.UTF-8

RUN    wget "$ICHIRAN_DB_URL" --quiet -O /ichiran.pgdump \
    && chmod o+r /ichiran.pgdump

COPY ichiran-db.sh /docker-entrypoint-initdb.d/ichiran-db.sh
