"""The word-list CSV export (GET /f-api/v1/word-inventory/export) is a
Supporter feature since 2026-11-15: a free account gets the 402 every
Supporter-only route returns, a paid one gets the file. The GDPR export
(/f-api/v1/export-user-data) is not gated and is not tested here.

Run: TEST_MONGO_URI=mongodb://127.0.0.1:27099/ .venv/bin/python -m pytest tests/test_word_inventory_export.py -q
No database is read: the inventory builder is stubbed. MONGO_URI is pointed at
the throwaway mongod anyway, so the module's clients never reach a real one.
"""
import os
import sys
from pathlib import Path

import pytest
from flask import Flask

os.environ["MONGO_URI"] = os.environ.get("TEST_MONGO_URI", "mongodb://127.0.0.1:27099/")
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import auth  # noqa: E402
import modules.word_inventory as wi  # noqa: E402

ROWS = {
    "見る": {
        "word": "見る",
        "reading": "みる",
        "declared": "known",
        "declaredSource": None,
        "srsStage": None,
        "srsMature": False,
        "srsYoung": False,
        "srsCard": False,
        "mined": False,
        "updatedAt": None,
    }
}


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(auth, "resolve_user", lambda token: {"sub": token, "email": f"{token}@example.com"})
    monkeypatch.setattr(wi, "_build_inventory", lambda user_sub, lang: ROWS)
    app = Flask(__name__)
    app.register_blueprint(wi.word_inventory_bp)
    return app.test_client()


def export(client, who):
    return client.get("/f-api/v1/word-inventory/export?lang=jp", headers={"Authorization": f"Bearer {who}"})


def test_the_csv(client):
    res = export(client, "paid-user")
    assert res.status_code == 200
    assert res.mimetype == "text/csv"
    lines = res.get_data(as_text=True).splitlines()
    assert lines[0] == "word,reading,status,declared,sources,srs_stage,updated_at"
    assert lines[1].startswith("見る,みる,known,known")
