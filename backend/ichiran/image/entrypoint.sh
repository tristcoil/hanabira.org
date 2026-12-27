#!/bin/bash
#
# Replacement for the upstream image's docker/ichiran-scripts/entrypoint.sh.
#
# WHY: `ichiran-cli` is not in the image. It is BUILT on
# first boot by `init-cli` (an SBCL image dump, then a symlink into
# /usr/local/bin), so it lives only in the container's writable layer and is
# rebuilt on every container recreation. The upstream entrypoint is:
#
#     init-all;
#     python3 .../iapi.py &
#     sleep infinity;
#
# `init-all` is run WITHOUT checking it, and the API starts either way. So a
# build that died left a container that never exits (nothing to restart),
# answers /health with a hardcoded 200, and fails every real request with
#
#     {"error":"Internal server error",
#      "details":"[Errno 2] No such file or directory: 'ichiran-cli'"}
#
# This version will not start the API until the binary it shells out to exists.
#
# Note the build is NOT baked into the image on purpose: init-all-caches reads
# the jmdict database, so a prebuilt core would silently pin the image to one
# dictionary snapshot. Building at boot keeps the core and the database in step
# - it just has to be checked, which is what this script adds. It costs 27s and
# 496 MB peak on an idle 16-core box (measured 2026-09-09).

set -uo pipefail

CLI=/usr/local/bin/ichiran-cli
IAPI=/root/quicklisp/local-projects/ichiran/docker/ichiran-scripts/iapi.py

echo "[entrypoint] waiting for postgres..."
until pg_isready -h pg >/dev/null 2>&1; do sleep 1; done
echo "[entrypoint] postgres is ready"

while [ ! -x "$CLI" ]; do
  echo "[entrypoint] ichiran-cli is missing - building it"

  # init-all no-ops on this sentinel, which is exactly wrong when the binary the
  # sentinel stands for is gone; and init-cli's plain `ln -s` aborts on a link
  # left behind by a half-finished build.
  rm -f /root/.initialized "$CLI"

  init-all || echo "[entrypoint] init-all failed" >&2

  if [ ! -x "$CLI" ]; then
    echo "[entrypoint] FATAL: ichiran-cli still missing after init - refusing to start the API, retrying in 60s" >&2
    sleep 60
  fi
done

echo "[entrypoint] ichiran-cli is ready - starting the Flask API on 5900"
# exec, not `... &` + `sleep infinity`: if the API dies the container must exit
# so `restart: unless-stopped` can act on it.
exec python3 "$IAPI"
