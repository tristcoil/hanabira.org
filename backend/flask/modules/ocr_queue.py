"""
Shared OCR page queue - manga pages (mokuro) and novel pages (NDLOCR) go
through one worker, one page at a time, jobs owned by users.

Billing contract (this is what the module exists to get right):

- Creating a job RESERVES its whole page count against the user's daily quota,
  up front. The caller debits the quota; the queue never has to ask again, and
  two jobs started at once cannot overcommit a quota between them.
- A reservation is settled exactly once, when the job can no longer produce a
  page: every page came back, the user cancelled, the upload was abandoned, or
  the server restarted underneath it. Settling refunds every reserved page that
  did not come back as text - pages never uploaded, dropped by a cancel, or
  failed by the OCR service.
- Refunds go to the day the pages were charged to (`charge_date`), so a job
  that straddles UTC midnight does not hand today's quota back for yesterday.
- Open jobs are mirrored to Mongo (`ocr_jobs`, no images - counts only), so a
  restart that loses the in-memory queue still refunds what it lost.

Before this, stopping a 200-page batch after three pages cost 200 pages, a
failed page cost the same as a read one, and a job could be sent more pages
than it had reserved.

Fairness: pending pages are kept per user and served round-robin, so one
reader's 200-page volume no longer stands in front of everyone else's page.

Results are append-only per job, so a status call can ask for only what it has
not seen (`since`), and a client that reloads mid-batch can re-attach and read
everything the job produced (for JOB_TTL_SECONDS after its last activity).
"""

import logging
import threading
import time
import uuid
from collections import deque

logger = logging.getLogger(__name__)

# Results stay attachable this long after a job's last activity.
JOB_TTL_SECONDS = 7200
# An upload that has not sent a page for this long is closed and refunded.
STALL_SECONDS = 1800
# Results per cursor page, so a status reply never re-sends a whole volume.
MAX_RESULTS_PER_STATUS = 100


class JobGone(Exception):
    """No such job - expired, never existed, or lost to a restart."""


class NotYourJob(Exception):
    """The job belongs to another user."""


class JobClosed(Exception):
    """The job takes no more pages: settled, cancelled, or every page reserved."""


def _result_fields(engine, result):
    """What a finished page carries back to the browser (never the image)."""
    result = result or {}
    if engine == "novel":
        return {
            "text": result.get("text", ""),
            "lines": result.get("lines", []),
            "img_width": result.get("img_width"),
            "img_height": result.get("img_height"),
        }
    return {
        "blocks": result.get("blocks", []),
        "img_width": result.get("img_width"),
        "img_height": result.get("img_height"),
    }


class OcrQueue:
    """
    `process_page(engine, image_b64)` returns `(result_dict, None)` or
    `(None, "human-readable reason")` and must never raise.
    `adjust_usage(engine, user_sub, delta, date_iso)` applies a (negative)
    quota correction to the given day.
    """

    def __init__(self, process_page, adjust_usage, jobs_collection=None, clock=time.time):
        self._process = process_page
        self._adjust = adjust_usage
        self._coll = jobs_collection
        self._clock = clock
        self._lock = threading.Lock()
        self._event = threading.Event()
        self._jobs = {}
        # user_sub -> deque[(job_id, image_b64, page_index)]
        self._pending = {}
        # users with pending pages, in turn order
        self._rotation = deque()
        self._thread = None

    # ------------------------------------------------------------------
    # persistence (counts only - an image never touches the database)
    # ------------------------------------------------------------------

    def _persist(self, op, *args):
        if self._coll is None:
            return
        try:
            getattr(self._coll, op)(*args)
        except Exception as exc:  # the queue must keep working without Mongo
            logger.warning("ocr-queue: job mirror %s failed: %s", op, exc)

    def recover_lost_jobs(self):
        """Refund jobs a previous process left open (their pages died with it).

        Runs once at startup, before any job of this process exists. The app
        runs one gunicorn worker - the queue itself is in memory, so it has to -
        and that is what makes "open in Mongo, absent in memory" mean lost.
        """
        if self._coll is None:
            return 0
        refunded = 0
        try:
            lost = list(self._coll.find({"state": "open"}))
        except Exception as exc:
            logger.warning("ocr-queue: could not read open jobs: %s", exc)
            return 0
        for doc in lost:
            refund = max(0, int(doc.get("total", 0)) - int(doc.get("succeeded", 0)))
            try:
                if refund:
                    self._adjust(doc.get("engine", "mokuro"), doc["user_sub"], -refund, doc.get("charge_date"))
                self._coll.update_one(
                    {"_id": doc["_id"]},
                    {"$set": {"state": "lost", "refunded": refund, "settled_at": self._clock()}},
                )
                refunded += refund
            except Exception as exc:
                logger.warning("ocr-queue: refund for lost job %s failed: %s", doc.get("job_id"), exc)
        if lost:
            logger.info("ocr-queue: settled %d job(s) lost to a restart, %d page(s) refunded", len(lost), refunded)
        return refunded

    # ------------------------------------------------------------------
    # job lifecycle
    # ------------------------------------------------------------------

    def create_job(self, user_sub, engine, total, charge_date):
        """Register a job whose `total` pages the caller has already charged."""
        now = self._clock()
        job_id = str(uuid.uuid4())
        job = {
            "job_id": job_id,
            "user_sub": user_sub,
            "engine": engine,
            "total": int(total),
            "queued": 0,
            # page indices received, so a page re-sent after a reload (its first
            # answer lost with the tab) is acknowledged instead of queued twice -
            # a duplicate would take the reserved slot of the job's last page
            "indices": set(),
            "completed": 0,
            "succeeded": 0,
            "in_flight": 0,
            "results": [],
            "status": "queued",
            "cancelled": False,
            "refunded": None,
            "charge_date": charge_date,
            "created_at": now,
            "last_activity": now,
        }
        with self._lock:
            self._jobs[job_id] = job
        self._persist("insert_one", {
            "job_id": job_id,
            "user_sub": user_sub,
            "engine": engine,
            "total": int(total),
            "succeeded": 0,
            "charge_date": charge_date,
            "state": "open",
            "created_at": now,
        })
        return job_id

    def _owned(self, job_id, user_sub):
        job = self._jobs.get(job_id)
        if job is None:
            raise JobGone(job_id)
        if job["user_sub"] != user_sub:
            raise NotYourJob(job_id)
        return job

    def add_page(self, job_id, user_sub, image_b64, page_index):
        """Queue one page of a job. Returns the job's view."""
        with self._lock:
            job = self._owned(job_id, user_sub)
            if job["cancelled"] or job["refunded"] is not None:
                raise JobClosed("closed")
            if page_index in job["indices"]:
                return self._view_locked(job, since=None)
            if job["queued"] >= job["total"]:
                # The reservation covers `total` pages; the rest would be free.
                raise JobClosed("full")
            job["queued"] += 1
            job["indices"].add(page_index)
            job["last_activity"] = self._clock()
            queue = self._pending.setdefault(user_sub, deque())
            if user_sub not in self._rotation:
                self._rotation.append(user_sub)
            queue.append((job_id, image_b64, page_index))
            view = self._view_locked(job, since=None)
        self._event.set()
        return view

    def cancel(self, job_id, user_sub):
        """Drop the job's queued pages and settle it. Idempotent."""
        settle = None
        with self._lock:
            job = self._owned(job_id, user_sub)
            if job["refunded"] is None:
                job["cancelled"] = True
                job["last_activity"] = self._clock()
                self._drop_pending_locked(job)
                settle = self._settle_if_done_locked(job)
            view = self._view_locked(job, since=None)
        if settle:
            self._apply_settlement(*settle)
            view["refunded"] = settle[1]
        return view

    def status(self, job_id, user_sub, since=None):
        """The job's counters, plus its results from `since` on.

        Without `since` every result comes back (the original contract, still
        used by the novel reader); with it, one cursor page at a time."""
        with self._lock:
            job = self._owned(job_id, user_sub)
            return self._view_locked(job, since=since)

    # ------------------------------------------------------------------
    # worker side
    # ------------------------------------------------------------------

    def next_item(self):
        """The next page to process, taking one page per user in turn."""
        with self._lock:
            while self._rotation:
                user = self._rotation.popleft()
                queue = self._pending.get(user)
                if not queue:
                    self._pending.pop(user, None)
                    continue
                job_id, image_b64, page_index = queue.popleft()
                if queue:
                    self._rotation.append(user)
                else:
                    self._pending.pop(user, None)
                job = self._jobs.get(job_id)
                if job is None or job["cancelled"]:
                    continue
                job["in_flight"] += 1
                job["status"] = "processing"
                return job_id, job["engine"], image_b64, page_index
        return None

    def record_result(self, job_id, page_index, result, error_reason):
        settle = None
        with self._lock:
            job = self._jobs.get(job_id)
            if job is None:
                return
            job["in_flight"] = max(0, job["in_flight"] - 1)
            job["completed"] += 1
            job["last_activity"] = self._clock()
            if error_reason is None:
                job["succeeded"] += 1
                job["results"].append({"page_index": page_index, **_result_fields(job["engine"], result)})
            else:
                job["results"].append({"page_index": page_index, "error": True, "error_reason": error_reason})
            settle = self._settle_if_done_locked(job)
        if error_reason is None:
            self._persist("update_one", {"job_id": job_id}, {"$inc": {"succeeded": 1}})
        if settle:
            self._apply_settlement(*settle)

    def work_once(self):
        """Process one queued page synchronously. False when there was none."""
        item = self.next_item()
        if item is None:
            return False
        job_id, engine, image_b64, page_index = item
        try:
            result, reason = self._process(engine, image_b64)
        except Exception as exc:  # process_page must not raise, but a page must never hang
            logger.exception("ocr-queue: page processing raised: %s", exc)
            result, reason = None, "OCR service error"
        self.record_result(job_id, page_index, result, reason)
        return True

    def start(self):
        if self._thread is not None:
            return
        self._thread = threading.Thread(target=self._run, daemon=True, name="ocr-queue-worker")
        self._thread.start()

    def _run(self):
        logger.info("ocr-queue worker started")
        while True:
            try:
                self._event.wait(timeout=60)
                self._event.clear()
                while self.work_once():
                    pass
                self.cleanup()
            except Exception as exc:
                # Never let the worker thread die - log and keep serving.
                logger.exception("ocr-queue worker unexpected error (continuing): %s", exc)
                time.sleep(1)

    def cleanup(self):
        """Close abandoned uploads (refunding them) and forget expired jobs."""
        now = self._clock()
        settlements = []
        with self._lock:
            for job in list(self._jobs.values()):
                idle = now - job["last_activity"]
                if (
                    job["refunded"] is None
                    and job["in_flight"] == 0
                    and not self._has_pending_locked(job)
                    and job["queued"] < job["total"]
                    and idle > STALL_SECONDS
                ):
                    job["cancelled"] = True
                    job["status"] = "expired"
                    settle = self._settle_if_done_locked(job, status="expired")
                    if settle:
                        settlements.append(settle)
                if idle > JOB_TTL_SECONDS and job["in_flight"] == 0:
                    if job["refunded"] is None:
                        job["cancelled"] = True
                        self._drop_pending_locked(job)
                        settle = self._settle_if_done_locked(job, status="expired")
                        if settle:
                            settlements.append(settle)
                    del self._jobs[job["job_id"]]
        for settle in settlements:
            self._apply_settlement(*settle)

    # ------------------------------------------------------------------
    # internals (call with the lock held)
    # ------------------------------------------------------------------

    def _has_pending_locked(self, job):
        queue = self._pending.get(job["user_sub"])
        return bool(queue) and any(item[0] == job["job_id"] for item in queue)

    def _drop_pending_locked(self, job):
        user = job["user_sub"]
        queue = self._pending.get(user)
        if not queue:
            return
        kept = deque(item for item in queue if item[0] != job["job_id"])
        if kept:
            self._pending[user] = kept
        else:
            self._pending.pop(user, None)
            try:
                self._rotation.remove(user)
            except ValueError:
                pass

    def _settle_if_done_locked(self, job, status=None):
        """Settle once nothing more can come back. Returns (job, refund) to apply."""
        if job["refunded"] is not None or job["in_flight"] or self._has_pending_locked(job):
            return None
        if not (job["cancelled"] or job["queued"] >= job["total"]):
            return None
        refund = max(0, job["total"] - job["succeeded"])
        job["refunded"] = refund
        job["status"] = status or ("cancelled" if job["cancelled"] else "done")
        return job, refund

    def _apply_settlement(self, job, refund):
        if refund:
            try:
                self._adjust(job["engine"], job["user_sub"], -refund, job["charge_date"])
            except Exception as exc:
                logger.warning("ocr-queue: refund of %d page(s) for job %s failed: %s", refund, job["job_id"], exc)
        self._persist(
            "update_one",
            {"job_id": job["job_id"]},
            {"$set": {"state": job["status"], "refunded": refund, "settled_at": self._clock()}},
        )
        logger.info(
            "ocr-queue job settled - job=%s status=%s succeeded=%d/%d refunded=%d",
            job["job_id"], job["status"], job["succeeded"], job["total"], refund,
        )

    def _view_locked(self, job, since):
        results = job["results"]
        if since is None:
            page = list(results)
            cursor = len(results)
        else:
            start = max(0, min(int(since), len(results)))
            page = results[start:start + MAX_RESULTS_PER_STATUS]
            cursor = start + len(page)
        mine = self._pending.get(job["user_sub"])
        waiting_mine = sum(1 for item in mine if item[0] == job["job_id"]) if mine else 0
        # Round-robin: before this job's next page, every other user with
        # pending pages gets one turn.
        others = sum(1 for user in self._rotation if user != job["user_sub"] and self._pending.get(user))
        return {
            "job_id": job["job_id"],
            "status": job["status"],
            "total": job["total"],
            "queued": job["queued"],
            "completed": job["completed"],
            "succeeded": job["succeeded"],
            "refunded": job["refunded"],
            "results": page,
            "cursor": cursor,
            "results_total": len(results),
            "tasks_ahead": others if waiting_mine else 0,
            "your_pending": waiting_mine,
            "global_queue_depth": sum(len(q) for q in self._pending.values()),
        }
