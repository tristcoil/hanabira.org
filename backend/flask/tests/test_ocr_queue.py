"""OCR page queue (modules/ocr_queue.py) - billing, fairness and re-attach.

Run: .venv/bin/python -m pytest tests/test_ocr_queue.py -q  (from backend/flask)

The contract that matters: a job's reserved pages are settled exactly once,
and every page that did not come back as text is refunded - to the day it was
charged - whether the job was cancelled, partly failed, abandoned mid-upload
or lost to a restart. A job never takes more pages than it reserved, and
pending pages are served one user at a time.
"""
import sys
from pathlib import Path

import mongomock
import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import modules.ocr_queue as oq  # noqa: E402

A, B = "user|alice", "user|bob"
DAY = "2026-09-27"


class Clock:
    def __init__(self):
        self.t = 1_000_000.0

    def __call__(self):
        return self.t


class Harness:
    def __init__(self, coll=None, fail=()):
        self.clock = Clock()
        self.adjustments = []
        self.processed = []
        self.fail = set(fail)
        self.coll = coll if coll is not None else mongomock.MongoClient()["t"]["ocr_jobs"]
        self.q = oq.OcrQueue(self.process, self.adjust, jobs_collection=self.coll, clock=self.clock)

    def process(self, engine, image_b64):
        self.processed.append(image_b64)
        if image_b64 in self.fail:
            return None, "Mokuro timed out"
        return {"blocks": [{"box": [0, 0, 1, 1], "lines": [image_b64]}], "img_width": 10, "img_height": 20}, None

    def adjust(self, engine, user_sub, delta, date_iso):
        self.adjustments.append((engine, user_sub, delta, date_iso))

    def job(self, user=A, total=3, engine="mokuro", date=DAY):
        return self.q.create_job(user, engine, total, date)

    def drain(self):
        while self.q.work_once():
            pass


@pytest.fixture
def h():
    return Harness()


def test_pages_are_served_one_user_at_a_time(h):
    ja = h.job(A, total=3)
    for i in range(3):
        h.q.add_page(ja, A, f"a{i}", i)
    jb = h.job(B, total=1)
    h.q.add_page(jb, B, "b0", 0)
    h.drain()
    assert h.processed == ["a0", "b0", "a1", "a2"]


def test_complete_job_refunds_only_failed_pages(h):
    h.fail = {"p1"}
    job = h.job(total=3)
    for i in range(3):
        h.q.add_page(job, A, f"p{i}", i)
    h.drain()
    view = h.q.status(job, A)
    assert view["status"] == "done"
    assert view["succeeded"] == 2 and view["refunded"] == 1
    assert h.adjustments == [("mokuro", A, -1, DAY)]
    assert [r.get("error", False) for r in view["results"]] == [False, True, False]


def test_cancel_mid_upload_refunds_everything_not_read(h):
    job = h.job(total=200)
    for i in range(3):
        h.q.add_page(job, A, f"p{i}", i)
    h.q.work_once()  # one page read
    view = h.q.cancel(job, A)
    assert view["status"] == "cancelled"
    assert view["refunded"] == 199
    assert h.adjustments == [("mokuro", A, -199, DAY)]
    h.drain()
    assert h.processed == ["p0"], "cancelled pages must never be processed"


def test_cancel_is_idempotent(h):
    job = h.job(total=5)
    h.q.add_page(job, A, "p0", 0)
    h.q.cancel(job, A)
    h.q.cancel(job, A)
    assert h.adjustments == [("mokuro", A, -5, DAY)]


def test_page_in_flight_during_cancel_is_charged_and_settles_after(h):
    job = h.job(total=4)
    for i in range(2):
        h.q.add_page(job, A, f"p{i}", i)
    item = h.q.next_item()
    assert item is not None
    view = h.q.cancel(job, A)
    assert view["refunded"] is None, "cannot settle while a page is being read"
    h.q.record_result(item[0], item[3], {"blocks": []}, None)
    view = h.q.status(job, A)
    assert view["status"] == "cancelled" and view["refunded"] == 3
    assert h.adjustments == [("mokuro", A, -3, DAY)]


def test_a_job_takes_no_more_pages_than_it_reserved(h):
    job = h.job(total=2)
    h.q.add_page(job, A, "p0", 0)
    h.q.add_page(job, A, "p1", 1)
    with pytest.raises(oq.JobClosed):
        h.q.add_page(job, A, "p2", 2)


def test_a_page_resent_after_a_reload_is_not_queued_twice(h):
    job = h.job(total=3)
    h.q.add_page(job, A, "p0", 0)
    h.q.add_page(job, A, "p1", 1)
    view = h.q.add_page(job, A, "p1-again", 1)  # the first answer was lost with the tab
    assert view["queued"] == 2
    h.q.add_page(job, A, "p2", 2)  # the last page still has its slot
    h.drain()
    assert h.processed == ["p0", "p1", "p2"]
    assert h.q.status(job, A)["status"] == "done"


def test_pages_cannot_be_added_to_a_cancelled_job(h):
    job = h.job(total=3)
    h.q.cancel(job, A)
    with pytest.raises(oq.JobClosed):
        h.q.add_page(job, A, "p0", 0)


def test_other_users_cannot_see_or_touch_a_job(h):
    job = h.job(A, total=1)
    with pytest.raises(oq.NotYourJob):
        h.q.status(job, B)
    with pytest.raises(oq.NotYourJob):
        h.q.cancel(job, B)
    with pytest.raises(oq.NotYourJob):
        h.q.add_page(job, B, "x", 0)
    with pytest.raises(oq.JobGone):
        h.q.status("no-such-job", A)


def test_status_cursor_pages_through_results(h, monkeypatch):
    monkeypatch.setattr(oq, "MAX_RESULTS_PER_STATUS", 2)
    job = h.job(total=5)
    for i in range(5):
        h.q.add_page(job, A, f"p{i}", i)
    h.drain()
    first = h.q.status(job, A, since=0)
    assert [r["page_index"] for r in first["results"]] == [0, 1]
    assert first["cursor"] == 2 and first["results_total"] == 5
    second = h.q.status(job, A, since=first["cursor"])
    assert [r["page_index"] for r in second["results"]] == [2, 3]
    last = h.q.status(job, A, since=second["cursor"])
    assert [r["page_index"] for r in last["results"]] == [4]
    assert h.q.status(job, A, since=last["cursor"])["results"] == []
    # without a cursor, everything (the original contract)
    assert len(h.q.status(job, A)["results"]) == 5


def test_abandoned_upload_is_closed_and_refunded(h):
    job = h.job(total=5)
    h.q.add_page(job, A, "p0", 0)
    h.drain()
    h.q.cleanup()
    assert h.q.status(job, A)["refunded"] is None, "an active upload is left alone"
    h.clock.t += oq.STALL_SECONDS + 1
    h.q.cleanup()
    view = h.q.status(job, A)
    assert view["status"] == "expired" and view["refunded"] == 4
    assert h.adjustments == [("mokuro", A, -4, DAY)]


def test_expired_jobs_are_forgotten(h):
    job = h.job(total=1)
    h.q.add_page(job, A, "p0", 0)
    h.drain()
    h.clock.t += oq.JOB_TTL_SECONDS + 1
    h.q.cleanup()
    with pytest.raises(oq.JobGone):
        h.q.status(job, A)


def test_refund_goes_to_the_day_the_pages_were_charged(h):
    job = h.job(total=2, date="2026-09-26")
    h.q.add_page(job, A, "p0", 0)
    h.q.cancel(job, A)
    assert h.adjustments == [("mokuro", A, -2, "2026-09-26")]


def test_jobs_lost_to_a_restart_are_refunded_on_startup():
    coll = mongomock.MongoClient()["t"]["ocr_jobs"]
    before = Harness(coll=coll)
    job = before.job(total=5)
    before.q.add_page(job, A, "p0", 0)
    before.q.add_page(job, A, "p1", 1)
    before.q.work_once()  # one page read, then the process "dies"
    after = Harness(coll=coll)
    assert after.q.recover_lost_jobs() == 4
    assert after.adjustments == [("mokuro", A, -4, DAY)]
    assert coll.find_one({"job_id": job})["state"] == "lost"
    # a second start refunds nothing twice
    assert Harness(coll=coll).q.recover_lost_jobs() == 0


def test_settled_jobs_are_not_refunded_again_after_a_restart(h):
    job = h.job(total=1)
    h.q.add_page(job, A, "p0", 0)
    h.drain()
    assert h.coll.find_one({"job_id": job})["state"] == "done"
    assert Harness(coll=h.coll).q.recover_lost_jobs() == 0


def test_a_raising_processor_records_a_failed_page(h):
    def boom(engine, image_b64):
        raise RuntimeError("service exploded")

    q = oq.OcrQueue(boom, h.adjust, clock=h.clock)
    job = q.create_job(A, "mokuro", 1, DAY)
    q.add_page(job, A, "p0", 0)
    assert q.work_once() is True
    view = q.status(job, A)
    assert view["status"] == "done" and view["refunded"] == 1
    assert view["results"][0]["error"] is True


def test_waiting_counts_other_users_turns(h):
    ja = h.job(A, total=2)
    h.q.add_page(ja, A, "a0", 0)
    h.q.add_page(ja, A, "a1", 1)
    jb = h.job(B, total=1)
    h.q.add_page(jb, B, "b0", 0)
    assert h.q.status(ja, A)["tasks_ahead"] == 1
    assert h.q.status(ja, A)["your_pending"] == 2
    h.drain()
    assert h.q.status(ja, A)["tasks_ahead"] == 0


def test_novel_results_carry_text_not_blocks():
    h = Harness()
    h.process = lambda engine, image: ({"text": "本文", "lines": ["本文"], "img_width": 1, "img_height": 2}, None)
    q = oq.OcrQueue(h.process, h.adjust, clock=h.clock)
    job = q.create_job(A, "novel", 1, DAY)
    q.add_page(job, A, "p0", 7)
    q.work_once()
    result = q.status(job, A)["results"][0]
    assert result == {"page_index": 7, "text": "本文", "lines": ["本文"], "img_width": 1, "img_height": 2}
