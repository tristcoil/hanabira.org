"""
Sentence-bank tokenization (docs/COMPREHENSION_ENGINE_INSIGHTS.md §1 / §8.2).

Writes `words: [dictionary forms]` onto every document in
  zenRelationshipsAutomated.sentences      (from sentence_original)
  zenRelationshipsAutomated.vocabexamples  (from example_jp)
so sentences become scoreable against a user's known-word set
(modules/sentence_bank.py POST /f-api/v1/best-sentences).

Idempotent: documents that already have a `words` array are skipped, so
re-running only processes new/failed docs. Docs whose tokenization fails or
yields zero Japanese tokens are left untouched (retried on the next run) -
an empty `words` array is never written, because `words: []` would read as
"every word known" to the i+0 selector.

Invocation
  dev (host, dictionary service on localhost:5200):
    cd backend/flask
    DICTIONARY_SERVICE_URL=http://localhost:5200 .venv/bin/python3 scripts/tokenize_sentence_bank.py
  prod (inside the flask container, defaults reach the service containers):
    python3 scripts/tokenize_sentence_bank.py

Env
  MONGO_URI                default mongodb://localhost:27017/
  DICTIONARY_SERVICE_URL   default http://dictionary-db:5200

Tokenizer: in-process MeCab when importable, else the dictionary service -
the same degradation pattern as modules/video_word_lists.py, replicated here
(not imported) because that module's import opens Mongo/auth side effects.
One deliberate difference: the fallback calls /d-api/v1/parse-json instead of
/parse - under the dev JUMAN dictionary build, /parse maps token[7] which is
the *feature string*, not the base form. /parse-json returns raw token arrays
whose layout we can detect (ipadic: 10 fields, base at 7; juman: 8 fields,
base at 5).
"""

import os
import re
import sys
from concurrent.futures import ThreadPoolExecutor

import requests
from pymongo import MongoClient, UpdateOne

try:
    import MeCab  # Optional in dev; fall back to the dictionary service
except Exception:
    MeCab = None

MONGO_URI = os.environ.get("MONGO_URI", "mongodb://localhost:27017/")
DICTIONARY_SERVICE_URL = os.environ.get(
    "DICTIONARY_SERVICE_URL", "http://dictionary-db:5200"
)

# Same Japanese-token filter as modules/video_word_lists.py /
# features/coverage/videoCoverage.ts: keep a token only if it contains
# kana/kanji; drops punctuation, digits, latin.
JP_TOKEN_RE = re.compile(r"[ぁ-ゖァ-ヺー々〆㐀-䶿一-鿿]")

PROGRESS_EVERY = 500
BULK_BATCH = 500
PARSE_WORKERS = 8

tagger = None
if MeCab is not None:
    try:
        tagger = MeCab.Tagger()
    except Exception as e:
        print(f"MeCab init failed ({e}); using dictionary service fallback")

_session = requests.Session()


def _base_form(entry):
    """Dictionary form from one /parse-json token array.

    node-mecab token layouts differ by installed dictionary:
      ipadic: [surface,pos,pos1,pos2,pos3,conjType,conjForm,base,reading,pron]
      juman:  [surface,pos,pos2,conjType,conjForm,base,reading,features]
    """
    if not isinstance(entry, list) or not entry:
        return None
    surface = entry[0]
    idx = 7 if len(entry) >= 9 else 5
    base = entry[idx] if len(entry) > idx else None
    if not isinstance(base, str) or not base or base == "*":
        base = surface
    return base


def tokenize(text):
    """Text -> ordered unique list of Japanese dictionary forms."""
    words = []
    seen = set()
    if tagger is not None:
        for line in tagger.parse(text).split("\n"):
            if line in ("EOS", ""):
                continue
            parts = line.split("\t")
            if len(parts) < 2:
                continue
            features = parts[1].split(",")
            base = features[6] if len(features) > 6 and features[6] != "*" else parts[0]
            if base and base not in seen and JP_TOKEN_RE.search(base):
                seen.add(base)
                words.append(base)
        return words
    resp = _session.post(
        f"{DICTIONARY_SERVICE_URL}/d-api/v1/parse-json",
        json={"text": text},
        timeout=15,
    )
    resp.raise_for_status()
    tokens = resp.json()
    if not isinstance(tokens, list):
        raise ValueError("parse-json: unexpected response shape")
    for entry in tokens:
        base = _base_form(entry)
        if base and base not in seen and JP_TOKEN_RE.search(base):
            seen.add(base)
            words.append(base)
    return words


def process_collection(collection, text_field):
    """Tokenize every doc missing `words`; returns a stats dict."""
    total = collection.count_documents({})
    already = collection.count_documents({"words": {"$exists": True}})
    todo = list(
        collection.find(
            {"words": {"$exists": False}}, {"_id": 1, text_field: 1}
        )
    )
    stats = {
        "total": total,
        "already_tokenized": already,
        "written": 0,
        "empty": 0,
        "errors": 0,
    }
    print(
        f"[{collection.name}] {total} docs, {already} already tokenized, "
        f"{len(todo)} to process"
    )

    def _work(doc):
        text = doc.get(text_field)
        if not isinstance(text, str) or not text.strip():
            return doc["_id"], None, None
        try:
            return doc["_id"], tokenize(text), None
        except Exception as e:
            return doc["_id"], None, e

    updates = []
    done = 0
    with ThreadPoolExecutor(max_workers=PARSE_WORKERS) as pool:
        for _id, words, err in pool.map(_work, todo):
            done += 1
            if err is not None:
                stats["errors"] += 1
                if stats["errors"] <= 3:
                    print(f"[{collection.name}] tokenize failed for {_id}: {err}")
            elif not words:
                stats["empty"] += 1
            else:
                updates.append(UpdateOne({"_id": _id}, {"$set": {"words": words}}))
            if len(updates) >= BULK_BATCH:
                collection.bulk_write(updates)
                stats["written"] += len(updates)
                updates = []
            if done % PROGRESS_EVERY == 0:
                print(f"[{collection.name}] {done}/{len(todo)} processed")
    if updates:
        collection.bulk_write(updates)
        stats["written"] += len(updates)
    print(f"[{collection.name}] done: {stats}")
    return stats


def main():
    print(f"Tokenizer: {'MeCab (in-process)' if tagger else f'dictionary service {DICTIONARY_SERVICE_URL}'}")
    db = MongoClient(MONGO_URI)["zenRelationshipsAutomated"]
    ok = True
    for name, field in (("sentences", "sentence_original"), ("vocabexamples", "example_jp")):
        stats = process_collection(db[name], field)
        if stats["errors"]:
            ok = False
    print("All done." if ok else "Completed with errors - re-run to retry failed docs.")
    return 0 if ok else 1


if __name__ == "__main__":
    sys.exit(main())
