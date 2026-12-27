"""Make an existing ./user_db safe to open with this image's MongoDB 9.0.

Runs from docker-entrypoint.sh before the main mongod starts. Earlier
self-hosted releases ran MongoDB 7.0 (alpha, v0.3.6) and 8.0 (v0.3.8) and
never raised featureCompatibilityVersion, so their data sits at FCV 7.0.
MongoDB 9.0 refuses to open it (the 2026-12-13 production crash loop,
BACKWARD_COMPATIBILITY.md). This does what fixed production:

1. Fresh install (no WiredTiger files): nothing to do.
2. Open the data with a bundled MongoDB 8.0 "bridge" on loopback, on a port
   nothing else uses. This also replays the journal: the old images never
   shut mongod down cleanly.
3. FCV 7.0: back up the whole database with mongodump into
   /data/db/hanabira-backups/, check the archive, then set FCV 8.0.
   (Never 9.0: at FCV 8.0, v0.3.8 can still open the data as a rollback.)
4. Shut the bridge down cleanly, so 9.0 starts on a cleanly closed data dir.
5. Record a marker so later starts skip the bridge.

Exit codes: 0 = ready for 9.0, 2 = refusing to start (message printed).
"""

import glob
import gzip
import os
import subprocess
import sys
import time
from datetime import datetime, timezone

DBPATH = os.environ.get("MONGO_DBPATH", "/data/db")
BRIDGE_MONGOD = os.environ.get("MONGO_BRIDGE_MONGOD", "/opt/mongodb-8.0/bin/mongod")
BRIDGE_MONGODUMP = os.environ.get("MONGO_BRIDGE_MONGODUMP", "/opt/mongodb-8.0/bin/mongodump")
BRIDGE_PORT = int(os.environ.get("MONGO_BRIDGE_PORT", "27099"))
BRIDGE_LOG = os.environ.get("MONGO_BRIDGE_LOG", "/tmp/mongod-bridge.log")
BACKUP_DIR = os.path.join(DBPATH, "hanabira-backups")
# Written after a successful step-up (or on a fresh install): from then on the
# data is at FCV >= 8.0 and 9.0 opens it directly. Delete it to re-run the
# check, e.g. after copying an old release's data back into ./user_db.
MARKER = os.path.join(DBPATH, ".hanabira-fcv")
START_TIMEOUT_S = int(os.environ.get("MONGO_BRIDGE_START_TIMEOUT", "900"))  # journal recovery can be slow
STOP_TIMEOUT_S = 300


def log(msg):
    print(f"[mongo-preflight] {msg}", flush=True)


def fatal(msg):
    bar = "=" * 72
    print(f"\n{bar}\n[mongo-preflight] CANNOT START THE DATABASE\n{msg}\n{bar}\n", file=sys.stderr, flush=True)
    return 2


def is_fresh():
    return not os.path.exists(os.path.join(DBPATH, "WiredTiger"))


def lock_dirty():
    """mongod.lock holds a PID while mongod runs and is emptied on a clean
    shutdown, so a non-empty lock means the last mongod was killed."""
    path = os.path.join(DBPATH, "mongod.lock")
    try:
        return os.path.getsize(path) > 0
    except OSError:
        return False


def errors(path, lines=5):
    """The error/fatal entries of a mongod JSON log, as short text."""
    import json
    out = []
    try:
        with open(path, "r", errors="replace") as f:
            for line in f:
                try:
                    e = json.loads(line)
                except ValueError:
                    continue
                if e.get("s") in ("E", "F"):
                    attr = e.get("attr") or {}
                    detail = attr.get("error") or attr.get("reason") or attr.get("message") or ""
                    out.append(f"  {e.get('msg')} {detail}".rstrip())
    except OSError:
        return "  (no log)"
    return "\n".join(out[-lines:]) or "  (no errors logged)"


def tail(path, lines=25):
    try:
        with open(path, "r", errors="replace") as f:
            return "".join(f.readlines()[-lines:])
    except OSError:
        return "(no log)"


def start_bridge():
    """The 8.0 mongod, or None when it would not start."""
    from pymongo import MongoClient
    from pymongo.errors import PyMongoError

    try:
        os.remove(BRIDGE_LOG)
    except OSError:
        pass
    proc = subprocess.Popen(
        [BRIDGE_MONGOD, "--dbpath", DBPATH, "--bind_ip", "127.0.0.1",
         "--port", str(BRIDGE_PORT), "--logpath", BRIDGE_LOG, "--nounixsocket",
         "--wiredTigerCacheSizeGB", os.environ.get("MONGO_CACHE_GB", "0.25")],
        stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL,
    )
    client = MongoClient(f"mongodb://127.0.0.1:{BRIDGE_PORT}/", serverSelectionTimeoutMS=2000,
                         directConnection=True)
    deadline = time.monotonic() + START_TIMEOUT_S
    while time.monotonic() < deadline:
        if proc.poll() is not None:
            return None, None
        try:
            client.admin.command("ping")
            return proc, client
        except PyMongoError:
            time.sleep(1)
    proc.terminate()
    proc.wait(60)
    return None, None


def stop_bridge(proc, client):
    from pymongo.errors import PyMongoError

    try:
        client.admin.command("shutdown")
    except PyMongoError:
        pass  # the connection drops as mongod exits - expected
    try:
        proc.wait(STOP_TIMEOUT_S)
    except subprocess.TimeoutExpired:
        proc.terminate()
        proc.wait(60)
    return proc.returncode


def collection_counts(client):
    out = {}
    for name in client.list_database_names():
        if name in ("admin", "local", "config"):
            continue
        db = client[name]
        for coll in db.list_collection_names():
            if coll.startswith("system."):
                continue
            out[f"{name}.{coll}"] = db[coll].count_documents({})
    return out


def backup(client):
    """Full mongodump archive, checked; returns its path or raises."""
    os.makedirs(BACKUP_DIR, exist_ok=True)
    stamp = datetime.now(timezone.utc).strftime("%Y%m%dT%H%M%SZ")
    path = os.path.join(BACKUP_DIR, f"pre-fcv8-{stamp}.archive.gz")
    counts = collection_counts(client)
    res = subprocess.run(
        [BRIDGE_MONGODUMP, "--host", "127.0.0.1", "--port", str(BRIDGE_PORT),
         f"--archive={path}", "--gzip", "--quiet"],
        capture_output=True, text=True,
    )
    if res.returncode != 0:
        raise RuntimeError(f"mongodump failed: {res.stderr.strip()[-2000:]}")
    # The archive must be a complete gzip stream (a truncated dump fails here).
    with gzip.open(path, "rb") as f:
        while f.read(1 << 20):
            pass
    if os.path.getsize(path) == 0:
        raise RuntimeError("mongodump wrote an empty archive")
    log(f"backup written: {path} ({os.path.getsize(path)} bytes, "
        f"{len(counts)} collections, {sum(counts.values())} documents)")
    return path


def write_marker(fcv):
    with open(MARKER, "w") as f:
        f.write(f"{fcv}\n")


def main():
    if is_fresh():
        log(f"{DBPATH} holds no database yet - fresh install")
        write_marker("fresh")
        return 0
    if os.path.exists(MARKER):
        # Stepped up before. FCV is never lowered, so 9.0 opens this data
        # (and recovers its own journal after an unclean stop).
        return 0

    log("existing data from an earlier release (or an unclean stop) - "
        "opening it with MongoDB 8.0 first")
    proc, client = start_bridge()
    if proc is None:
        # Most likely the data is already at FCV 9.0 (written by a 9.0 build
        # before this check existed): 9.0 opens it. Anything else (data from
        # MongoDB < 7.0, damage) makes 9.0 refuse too, and the entrypoint then
        # shows its log and waits instead of crash-looping. Nothing was changed.
        log("MongoDB 8.0 could not open the data - handing it to MongoDB 9.0 as is. "
            f"MongoDB 8.0 said:\n{errors(BRIDGE_LOG)}")
        return 0

    try:
        fcv = client.admin.command({"getParameter": 1, "featureCompatibilityVersion": 1})
        version = fcv["featureCompatibilityVersion"]["version"]
        log(f"featureCompatibilityVersion is {version}")
        if version.startswith("7."):
            path = backup(client)
            client.admin.command({"setFeatureCompatibilityVersion": "8.0", "confirm": True})
            log(f"featureCompatibilityVersion raised 7.0 -> 8.0 (backup: {path}). "
                "Hanabira v0.3.8 can still open this data; v0.3.6 and older cannot.")
            version = "8.0"
        elif not version.startswith(("8.", "9.")):
            stop_bridge(proc, client)
            return fatal(f"unexpected featureCompatibilityVersion {version!r}; nothing was changed.")
    except Exception as e:  # noqa: BLE001 - report every failure the same way
        stop_bridge(proc, client)
        return fatal(f"preparing the data failed: {e}\nThe data was not changed unless a step above "
                     f"says so. Backups (if any): {sorted(glob.glob(os.path.join(BACKUP_DIR, '*')))}")

    code = stop_bridge(proc, client)
    if code not in (0, None) or lock_dirty():
        return fatal(f"MongoDB 8.0 did not shut down cleanly (exit {code}).\n{tail(BRIDGE_LOG)}")
    write_marker(version)
    log("data ready for MongoDB 9.0")
    return 0


if __name__ == "__main__":
    sys.exit(main())
