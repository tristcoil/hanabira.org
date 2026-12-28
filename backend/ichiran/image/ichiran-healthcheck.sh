#!/bin/bash
#
# Healthcheck for ichiran-main. Baked into the image (see Dockerfile) and run by
# the compose `healthcheck:` block as a single argv element, so the probe never
# has to be expressed as a shell one-liner.
#
# WHY THIS EXISTS: the container's own /health endpoint is
#
#     return jsonify({'status': 'ok', 'service': 'ichiran-api'}), 200
#
# an unconditional literal. It proves the Flask wrapper is listening and
# NOTHING else. Meanwhile `ichiran-cli` - the binary every real request shells
# out to - is not in the image at all: it is BUILT at container start by
# `init-cli` and symlinked into /usr/local/bin. When that build does not finish,
# the wrapper still starts and answers /health with 200, so the container sat
# `(healthy)` while 100% of segmentation returned
#
#     {"error":"Internal server error","details":"[Errno 2] No such file or
#      directory: 'ichiran-cli'"}

#
# So the probe checks the three things that can independently be broken:
#
#   1. ichiran-cli exists and is executable   (free; catches the failure above)
#   2. the Flask wrapper answers              (free; catches a dead API)
#   3. real text still segments               (costs one SBCL process, so it
#                                              runs every Nth probe only)
#
# Failure 3 is STICKY: once the deep probe fails, every following probe runs it
# again and keeps failing until it passes. Without that, a deep failure could
# never accumulate the `retries` CONSECUTIVE failures the runtime needs to mark the
# container unhealthy, because the cheap probes in between would keep passing.

set -uo pipefail

API="http://127.0.0.1:5900/i-api/v1/ichiran"
CLI="/usr/local/bin/ichiran-cli"

STATE_DIR="/tmp/ichiran-health"
COUNTER="$STATE_DIR/count"
DEEP_FAILED="$STATE_DIR/deep-failed"

# Every 10th probe at the compose interval of 30s = one real segmentation every
# 5 minutes. The cheap checks above run every time, so this is only the backstop
# for wedges that leave the binary in place (pg gone, corrupt core, hung SBCL).
DEEP_EVERY="${ICHIRAN_HEALTH_DEEP_EVERY:-10}"
# 猫 url-encoded; ichiran romanises it as "neko", which also proves the
# dictionary in postgres answered rather than just the process starting.
DEEP_TEXT="${ICHIRAN_HEALTH_TEXT:-%E7%8C%AB}"
DEEP_EXPECT="${ICHIRAN_HEALTH_EXPECT:-neko}"
# A cold SBCL loads a compressed core before it answers, so the deep probe needs
# far more room than the shallow ones. Keep the compose `timeout:` above this.
DEEP_TIMEOUT="${ICHIRAN_HEALTH_DEEP_TIMEOUT:-20}"

mkdir -p "$STATE_DIR"

fail() {
  echo "ichiran unhealthy: $*" >&2
  exit 1
}

# 1. The binary the Flask wrapper execs. -x follows the symlink, so a link left
#    dangling by a half-finished init fails here too.
[ -x "$CLI" ] || fail "$CLI is missing or not executable - the init that builds it never finished, so every request returns \"No such file or directory: 'ichiran-cli'\""

# 2. The wrapper itself.
health="$(wget -qO- --tries=1 --timeout=5 "$API/health" 2>/dev/null)" \
  || fail "the Flask wrapper is not answering on port 5900"
case "$health" in
  *'"status"'*'"ok"'*) ;;
  *) fail "unexpected /health body: ${health:-<empty>}" ;;
esac

# 3. Real segmentation, every Nth probe - or every probe once it has failed.
count=$(( $(cat "$COUNTER" 2>/dev/null || echo 0) + 1 ))
echo "$count" >"$COUNTER"

if [ -f "$DEEP_FAILED" ] || [ $(( count % DEEP_EVERY )) -eq 0 ]; then
  deep="$(wget -qO- --tries=1 --timeout="$DEEP_TIMEOUT" "$API?text=$DEEP_TEXT&format=simple" 2>/dev/null)"
  case "$deep" in
    *"$DEEP_EXPECT"*)
      rm -f "$DEEP_FAILED"
      ;;
    *)
      : >"$DEEP_FAILED"
      fail "segmentation probe did not return '$DEEP_EXPECT' - ichiran is wedged, or postgres is unreachable: ${deep:-<no response>}"
      ;;
  esac
fi

exit 0
