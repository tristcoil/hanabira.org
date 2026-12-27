#!/bin/bash
# Starts the embedded MongoDB and the Flask API, and stops both cleanly.
#
# 1. scripts/mongo_fcv_preflight.py makes data from earlier releases
#    (MongoDB 7.0/8.0, FCV 7.0) openable by MongoDB 9.0 - see that file.
#    If it refuses, we print why and wait instead of exiting: a restart
#    policy would otherwise loop forever on the same error.
# 2. mongod (loopback only) and gunicorn run in the background, this shell
#    waits on them, and SIGTERM/SIGINT from `docker stop` shut down gunicorn
#    first, then mongod, so the data directory is always closed cleanly.
set -u

DBPATH=/data/db
MONGO_LOG=/tmp/mongod.log
PY=/app/venv/bin/python

if ! "$PY" /app/scripts/mongo_fcv_preflight.py; then
    echo "[entrypoint] not starting MongoDB. Fix the problem above, then restart this container." >&2
    trap 'exit 0' TERM INT
    while :; do sleep 3600 & wait $!; done
fi

mongod_pid=""
gunicorn_pid=""

shutdown() {
    trap '' TERM INT
    echo "[entrypoint] stopping"
    if [ -n "$gunicorn_pid" ] && kill -0 "$gunicorn_pid" 2>/dev/null; then
        kill -TERM "$gunicorn_pid" 2>/dev/null
        wait "$gunicorn_pid" 2>/dev/null
    fi
    if [ -n "$mongod_pid" ] && kill -0 "$mongod_pid" 2>/dev/null; then
        kill -TERM "$mongod_pid" 2>/dev/null   # mongod shuts down cleanly on SIGTERM
        wait "$mongod_pid" 2>/dev/null
    fi
    exit "${1:-0}"
}
trap 'shutdown 0' TERM INT

# mongod listens on loopback ONLY: every client of this database runs inside
# this container. Its cache is capped (MongoDB's default is half the machine's
# RAM): one learner's data fits in it many times over, and this runs on laptops.
mongod --dbpath "$DBPATH" --bind_ip 127.0.0.1 --logpath "$MONGO_LOG" --logappend \
    --wiredTigerCacheSizeGB "${MONGO_CACHE_GB:-0.25}" &
mongod_pid=$!

# Wait until mongod accepts connections (journal recovery can take a while).
"$PY" - <<'EOF' &
import sys, time
from pymongo import MongoClient
c = MongoClient("mongodb://127.0.0.1:27017/", serverSelectionTimeoutMS=2000)
for _ in range(900):
    try:
        c.admin.command("ping"); sys.exit(0)
    except Exception:
        time.sleep(1)
sys.exit(1)
EOF
wait_pid=$!
while kill -0 "$wait_pid" 2>/dev/null; do
    if ! kill -0 "$mongod_pid" 2>/dev/null; then
        kill "$wait_pid" 2>/dev/null
        break
    fi
    sleep 1 & wait $!
done
if ! wait "$wait_pid" || ! kill -0 "$mongod_pid" 2>/dev/null; then
    {
        echo "========================================================================"
        echo "[entrypoint] MongoDB 9.0 could not open ./user_db. Its errors:"
        "$PY" -c "import sys; sys.path.insert(0, '/app/scripts'); from mongo_fcv_preflight import errors; print(errors('$MONGO_LOG'))"
        echo "Nothing in ./user_db was changed by this start. Data from a MongoDB"
        echo "older than 7.0 must be upgraded step by step first (6.0 -> 7.0 -> 8.0)."
        echo "To go back, run your previous Hanabira release against ./user_db."
        echo "Waiting; fix the problem, then restart this container."
        echo "========================================================================"
    } >&2
    mongod_pid=""
    trap 'exit 0' TERM INT
    while :; do sleep 3600 & wait $!; done
fi

cd /app
# One-time migrations of data written by earlier releases (each runs once,
# archives anything it merges away, and never blocks startup).
"$PY" -m modules.compat_migrations

./venv/bin/gunicorn -w 1 --threads 4 -b 0.0.0.0:5100 server:app &
gunicorn_pid=$!

# Exit (and let the restart policy act) if either process dies on its own.
wait -n "$mongod_pid" "$gunicorn_pid"
code=$?
echo "[entrypoint] a process exited (code $code); stopping the other" >&2
shutdown "$code"
