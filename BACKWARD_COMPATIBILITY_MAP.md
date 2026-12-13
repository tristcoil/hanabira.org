# Hanabira (old public repo) — Persistence, Data and Identity Map for Backward Compatibility

> **Audience:** an LLM/engineer preparing a new Hanabira release built from the upstream codebase.
> **Goal:** a user who has been running *this* repo's containers locally must be able to upgrade to the
> new release **without losing or orphaning any of their data**, and ideally without editing anything by hand.
>
> **Scope of this document:** what the old release persists, where, in what format, under which keys,
> how users are identified, and every coupling that a new release could silently break.
> It was produced by reading the code of this repo at commit `6ff153b` (v0.3.8, branch `develop`)
> plus the two earlier published commits (`0eed895` alpha, `24617ef` v0.3.6).
> File references are relative to the repo root.

---

## 0. TL;DR — hard invariants the new release MUST respect

1. **The only real user data is the MongoDB data directory bind-mounted at `./user_db` (host, relative to
   `docker-compose.yml`) → `/data/db` (container) in service `flask-dynamic-db`.** It is a raw
   WiredTiger `dbPath`, *not* a dump. The new release must open the same directory (same host path, mounted
   at whatever `dbPath` its `mongod` uses) or provide an automatic, verified migration from it.
   The named volume `user_db:` declared at the bottom of `docker-compose.yml` is **unused** — do not "fix"
   the compose by switching to it; that would start users on an empty DB.
2. **On-disk format is MongoDB 7.0 / 8.0 WiredTiger, and the data is most likely at FCV 7.0.** Alpha and
   v0.3.6 images ran **MongoDB 7.0**; v0.3.8 runs **MongoDB 8.0**. Upgrading the binary does not raise
   featureCompatibilityVersion (FCV), so existing data dirs are most likely at **FCV 7.0**, even ones now run
   by 8.0. The new release runs **MongoDB 9.0**, which only opens data at FCV ≥ 8.0.
   **This has already happened in production** (§13, 2026-12-13): the new flask's `mongod` refused to start,
   the container crash-looped 1129 times, and every user-data call failed. Every self-hoster upgrading from
   any old release will hit the same failure unless the new release **automatically steps the data up to
   FCV 8.0 with a MongoDB 8.0 binary before starting 9.0**. Self-hosters have no operator to do this by hand.
   See §4.1, §10.4 and §13.
3. **There is no authentication.** Every user-data record is keyed by a free-text `userId` string, and in
   practice that string is almost always the hardcoded literal **`"testUserId"`**. Smaller amounts of data
   can exist under `"dummyuserId"`, `"testUser"`, or random `user-xxxxxxxx` ids. If the new release brings
   real auth or a different identity scheme, it must **map/adopt the old `userId` values** for the local
   user. Otherwise all data looks lost. See §5.
4. **MongoDB has no auth enabled** (`mongod --bind_ip_all`, no `--auth`, no users). Connection strings are
   plain `mongodb://localhost:27017/...` from inside the same container. If the new release enables auth or
   moves Mongo to a separate container, it must still open the existing data dir (it has no users or roles
   defined) and create credentials *after* opening it.
5. **Database and collection names are part of the contract** (exact, case-sensitive):
   `flaskFlashcardDB.{kanji,words,grammars}`, `sentenceMining.vocabulary`, `mecabWords.mecab_words`,
   `library.{texts,videos}`, `login_db.logins`, `email_db.emails`. Plus legacy:
   `flaskFlashcardDB.logins`, `mecabWords.<username>`. See §4.3.
6. **User SRS progress is joined to static content by natural keys, not by ObjectId**:
   `kanji + p_tag + s_tag`, `vocabulary_original + p_tag + s_tag`, `title + p_tag + s_tag`. If the new
   release renames any static `p_tag`/`s_tag`, kanji, vocabulary string (including the **trailing `_`** on
   most `vocabulary_original` values) or grammar `title`, existing progress is silently orphaned. See §6.
7. **Docker image tags carry no version** (`coil/hanabira.org:frontend-next`, `:express-db`,
   `:flask-dynamic-db`, `:dictionary-db`). If the new release is pushed to the same tags, users running
   `docker-compose pull && docker-compose up` with their **old** `docker-compose.yml` will run the new images
   against the old compose file. The new images must then still work with the old service names, ports,
   mounts and env vars (§2), or be published under new tags/repo.
8. **`./config_dummy.json` is bind-mounted to `/app/config.json`** in `dictionary-db` and holds the user's
   DeepL/OpenAI keys. Keep reading that file at that path, with those key names, or migrate it.

---

## 1. Release history users may be running

All three public releases share the same compose layout (`./user_db:/data/db`). They differ in Mongo version
and in the Flask code that writes user data.

| Commit | Date | Label | Flask entrypoint (CMD) | MongoDB in `flask-dynamic-db` | Base image | Notes |
|---|---|---|---|---|---|---|
| `0eed895` | 2024-12-14 | "alpha hanabira build" | `mongod ... --fork ...; python3 server.py` (monolith `backend/flask/server.py`, Flask dev server) | **7.0** (`mongodb-org-7.0`) | ubuntu:22.04 | **Legacy schema** (`username`, `vocabulary_japanese`, per-user collections). Static API prefix was `/api/v1` (not `/e-api/v1`). See §8. |
| `015125d`, `077c45e` | 2024-12-14 | fixes | same as above | 7.0 | | seeding/readme fixes only |
| `24617ef` | 2025-01-01 | **v0.3.6** | `mongod ... --fork ...; python3 server_v2.py` (modular, `backend/flask/modules/*`, Flask dev server) | **7.0** | ubuntu:22.04 | Current schema except no grammar flashcards. |
| `6ff153b` | 2025-02-11 | **v0.3.8** (HEAD) | `mongod ... --fork ... && ./venv/bin/gunicorn -w 4 -b 0.0.0.0:5100 server:app` | **8.0** (`mongodb-org-8.0`) | ubuntu:24.04 | Current schema; adds `flaskFlashcardDB.grammars`. |

Between v0.3.6 and v0.3.8 the only Flask module change is the grammar flashcard endpoints in
`backend/flask/modules/flashcards.py`. `library.py`, `login_streak.py`, `sentence_mining.py`,
`vocabulary_mining.py` and `email_waitlist.py` are identical.

Assume the user population is a mix of all three, and that some users moved from 7.0 to 8.0 by pulling
v0.3.8 images.

---

## 2. Deployment topology (old release)

Source: `docker-compose.yml`, `nginx.conf`, the four `Dockerfile`s.

### 2.1 Services

| Service (compose name = DNS name) | Image tag | Host port binding | Container port | Volumes | Env vars | Runs |
|---|---|---|---|---|---|---|
| `frontend-next` | `coil/hanabira.org:frontend-next` | `127.0.0.1:3000` | 3000 | none | `REACT_APP_HOST_IP='express-db'`, `GA_MEASUREMENT_ID=''` (Dockerfile also sets `APP_ENV=prod`, `NODE_ENV=production`) | Next.js 14 `npm start`, node:18-alpine |
| `express-db` | `coil/hanabira.org:express-db` | `127.0.0.1:8000` | 8000 | **none** (Mongo data is ephemeral, inside container) | `REACT_APP_HOST_IP='express-db'` (unused by code) | own `mongod` (8.0) + reseed + Express static-content API |
| `flask-dynamic-db` | `coil/hanabira.org:flask-dynamic-db` | `127.0.0.1:5100` | 5100 | **`./user_db:/data/db`** | Dockerfile: `APP_ENV=prod`, `FLASK_RUN_HOST=0.0.0.0` | own `mongod` + Flask/gunicorn **user-data API** |
| `dictionary-db` | `coil/hanabira.org:dictionary-db` | `127.0.0.1:5200` | 5200 | **`./config_dummy.json:/app/config.json`** | none | own `mongod` (JMdict, ephemeral) + dictionary/NLP/GPT API |
| `nginx` | `nginx:latest` | **`127.0.0.1:8888`** → 80 | 80 | `./nginx.conf:/etc/nginx/conf.d/default.conf:ro` | none | reverse proxy; **the URL users open is `http://localhost:8888`** |

Network: a single user-defined bridge `hanabira-network`. Services address each other by compose service name.

### 2.2 Reverse proxy routes (`nginx.conf`)

| Path prefix | Upstream |
|---|---|
| `/e-api/v1/` | `http://express-db:8000/e-api/v1/` |
| `/f-api/v1/` | `http://flask-dynamic-db:5100/f-api/v1/` |
| `/d-api/v1/` | `http://dictionary-db:5200/d-api/v1/` |
| `/` | `http://frontend-next:3000` |

Browser code calls these **relative** paths (`/f-api/v1/...`, `/d-api/v1/...`). Next.js server-side code calls
`http://${process.env.REACT_APP_HOST_IP}:8000/e-api/v1/...` directly (about 100 call sites), so
`REACT_APP_HOST_IP` must resolve to the static-content service.

### 2.3 Cross-service couplings that are hardcoded

- `backend/flask/modules/flashcards.py:104`: `host = "express-db" if env == "prod" else "localhost"`, port
  `"8000"`. Flask fetches static content from `http://express-db:8000/e-api/v1/{kanji,words,grammars}`.
  If the new release renames the static service or changes its routes, **flashcard reads fail** (combine
  endpoints call the static API on every request).
- `backend/flask/server.py:28` has a stale `host.docker.internal` variable (unused by modules).
- Every Mongo client in Flask uses `mongodb://localhost:27017/` (same container).

### 2.4 Process and shutdown behaviour (affects data-dir health)

- `flask-dynamic-db` CMD: `sh -c "mongod --dbpath /data/db --bind_ip_all --fork --logpath /var/log/mongodb/mongod.log && gunicorn ..."`.
  - There is **no `USER` directive**, so `mongod` runs as **root**. Files in `./user_db` created by these
    images are **owned by root (uid 0)** on the host.
  - `sh` is PID 1 and does not forward SIGTERM to the forked `mongod`. `docker stop` therefore ends with
    SIGKILL after the timeout. **Every stop is an unclean `mongod` shutdown**; WiredTiger journal recovery
    runs on the next start. Expect `mongod.lock` and journal files in users' data dirs. The new release
    must allow normal journal recovery. Never run `--repair` automatically.
  - The Mongo log is inside the container (`/var/log/mongodb/mongod.log`), not persisted.
- The same pattern applies to `express-db` and `dictionary-db`, but their DBs are disposable.

### 2.5 Other host layouts seen in the wild (lower priority, but real)

- **Production compose** (`CICD/ansible/files/docker-compose_prod.yml`): `/opt/data/user_db:/data/db`, images
  tagged `*_blue`, `extra_hosts` with `host.docker.internal:host-gateway`.
- **Manual `docker run`** (`CICD/dev_notes_docker.txt`): `-v /home/<user>/user_db:/data/db`. Older
  zen-lingo-era notes also show `-v /home/coil/user_db:/var/lib/mongodb` (pre-public; the mount target
  differed).
- **Dev with official `mongo` image** (`backend/flask/dev_notes_streamlining.txt`,
  `backend/express/dev_notes.txt`): `docker run -v ~/user_db:/data/db -p 27017:27017 mongo`. Data dirs made
  this way are owned by **uid 999** (the official image's `mongodb` user). A real example exists on the
  maintainer's machine at `/home/coil/user_db` (owner `999:999`, 273 files; not readable without root, so its
  contents were not inspected).
- README tells users that on breaking DB changes they should delete the "`user_data`" directory (typo: the
  directory is actually `user_db`). The new release must not rely on users doing this.

---

## 3. Inventory of persistent state

| # | What | Where (host) | Where (container) | Persistent across `docker-compose down/up`? | User-owned? | Compat priority |
|---|---|---|---|---|---|---|
| A | **User DB** (WiredTiger dbPath) | `./user_db/` | `flask-dynamic-db:/data/db` | **Yes** (bind mount) | **Yes, irreplaceable** | **CRITICAL** |
| B | API keys config | `./config_dummy.json` | `dictionary-db:/app/config.json` | Yes (host file) | Yes (user may have put real keys in) | HIGH |
| C | nginx config | `./nginx.conf` | `nginx:/etc/nginx/conf.d/default.conf` | Yes | Possibly customised | MEDIUM |
| D | Static content DB `zenRelationshipsAutomated` | none | `express-db:/data/db` | No. Reseeded from JSON in the image on every start | No | LOW (but see §6: its *keys* matter) |
| E | JMdict DB `jmdictDatabase` | none | `dictionary-db:/data/db` | No. Seeded on start | No | LOW |
| F | GPT call counter `callCount.json` | none | `dictionary-db:/app/callCount.json` | Survives restart, lost on container recreate | No | LOW |
| G | Browser cookies | user's browser, origin `localhost:8888` | | Yes | Identity (see §5) | HIGH |
| H | Browser `localStorage` | user's browser, origin `localhost:8888` | | Yes | Some user content (subtitles, quick-vocab stats) | MEDIUM |
| I | Audio files | not in repo (`frontend-next/public/audio/...` mostly absent) | baked into published frontend image | n/a | No | LOW, but user records store audio **paths** (§4.3) |

**Origin note:** cookies and localStorage are scoped to the origin `http://localhost:8888`. If the new release
changes the host port (e.g. to 3000 or 80), the browser treats it as a different origin and all of G and H
look gone. Keep port 8888, or document it and provide an import path.

---

## 4. The user database (`flask-dynamic-db`)

### 4.1 Engine, version, files

- **Engine:** MongoDB Community, installed from `repo.mongodb.org` apt (`mongodb-org` metapackage, which
  includes `mongosh` and `mongodb-database-tools`, so `mongodump`/`mongorestore` are available inside the
  image).
- **Versions:** 7.0.x (alpha, v0.3.6) → 8.0.x (v0.3.8). Minor/patch versions are not pinned and depend on
  build date.
- **Storage engine:** WiredTiger (default). `dbPath=/data/db`. Default options: no replica set (standalone),
  no `--auth`, no TLS, no custom `storage.wiredTiger` settings, no config file.
- **FCV:** data first created by 7.0 sits at FCV `"7.0"`. Upgrading the binary to 8.0 does **not** change
  FCV. Nothing in the code calls `setFeatureCompatibilityVersion`. Most users' data is therefore at FCV 7.0
  (check with `db.adminCommand({getParameter:1, featureCompatibilityVersion:1})`).
  - Safe: run **MongoDB 8.0** on the existing directory, then optionally
    `db.adminCommand({setFeatureCompatibilityVersion: "8.0", confirm: true})`.
  - Unsafe: running a later major (9.x) directly on FCV 7.0 data. `mongod` refuses to start. Rule: a
    binary supports only its own FCV and the immediately previous one. Before any later major, step through
    8.0 and set FCV 8.0. **Confirmed in production on 2026-12-13** with the new release's MongoDB 9.0 (§13).
    The production user DB was at FCV 7.0 despite running on 8.0.38. That is direct evidence that
    self-hosted DBs are at 7.0 too, since both used the same images and nothing ever raised FCV.
  - Downgrade note: once FCV is set to 8.0, the 7.0 binaries (alpha/v0.3.6 images) can no longer open the
    directory, so a user cannot roll back to an old image. Back up before bumping FCV (§10.2).
  - If the new release uses the official `mongo:<tag>` image, **pin a tag** (e.g. `mongo:8.0`), never
    `latest`.
- **Ownership:** files are root-owned (our images) or uid 999 (official `mongo` image usage). A non-root
  `mongod` in the new release needs a chown step. The official `mongo` image entrypoint chowns `/data/db` when
  started as root (verify for the chosen tag). Or keep running as root.
- **Indexes:** the code never creates any. Only default `_id` indexes exist. There are **no unique
  constraints**, so duplicates exist in the data (see quirks).
- **Clients:** `pymongo.MongoClient("mongodb://localhost:27017/")` in each module, plus
  `flask_pymongo.PyMongo(app, uri="mongodb://localhost:27017/flaskFlashcardDB")` in `server.py:17` and
  `modules/flashcards.py:88`. `pip install` is unpinned.

### 4.2 Database / collection catalog (current schema, v0.3.6 / v0.3.8)

| Database | Collection | Written by (endpoint) | Module | Purpose |
|---|---|---|---|---|
| `flaskFlashcardDB` | `kanji` | `POST /f-api/v1/clone-static-collection-kanji`, `POST /f-api/v1/flashcard` (`collectionName:"kanji"`) | `modules/flashcards.py` | Per-user SRS state for kanji cards |
| `flaskFlashcardDB` | `words` | `POST /f-api/v1/clone-static-collection-words`, `POST /f-api/v1/flashcard` (`"words"`) | same | Per-user SRS state for vocab cards (600 essential verbs, suru verbs) |
| `flaskFlashcardDB` | `grammars` | `POST /f-api/v1/clone-static-collection-grammars`, `POST /f-api/v1/flashcard` (`"grammars"`) | same | Per-user SRS state for grammar cards (**v0.3.8 only**) |
| `flaskFlashcardDB` | *any name* | `clone-*` endpoints take the collection name from the request (`data["collection"]`) | same | The frontend only sends `kanji`/`words`/`grammars`, but arbitrary names are possible |
| `sentenceMining` | `vocabulary` | `POST /f-api/v1/store-vocabulary-data`, `POST /f-api/v1/text-parser-words`, `PATCH /f-api/v1/text-parser-words/<id>`, `DELETE /f-api/v1/text-parser-words` | `modules/sentence_mining.py` | **User-created** mined vocabulary + sentences ("My Vocabulary", sentence-mining flashcards). **Highest-value user content.** |
| `mecabWords` | `mecab_words` | `POST /f-api/v1/user-vocabulary` | `modules/vocabulary_mining.py` | Per-user known/seen/unknown status of words clicked in the Text Parser |
| `library` | `texts` | `POST /f-api/v1/japanese-texts`, `DELETE /f-api/v1/japanese-texts/<id>` | `modules/library.py` | **User-created** custom reading texts |
| `library` | `videos` | `POST /f-api/v1/custom-videos`, `DELETE /f-api/v1/custom-videos/<id>` | `modules/library.py` | **User-created** custom YouTube video list |
| `login_db` | `logins` | `POST /f-api/v1/notify-login` | `modules/login_streak.py` | Daily login counts (dashboard heatmap + streak) |
| `email_db` | `emails` | `POST /f-api/v1/submit_email` | `modules/email_waitlist.py` | Waitlist emails (only relevant to the public site, possibly empty locally) |

Legacy collections from the alpha (§8): `flaskFlashcardDB.logins`, `mecabWords.<username>`.

### 4.3 Document schemas (exact field names as written)

All `_id` values are BSON `ObjectId`. All other fields are strings unless noted. Mongo stores whatever the
request contained, so **expect missing fields, `null`s and extra fields**.

#### 4.3.1 `flaskFlashcardDB.kanji`

Created by clone (`flashcards.py:209-215`):
```json
{ "_id": ObjectId, "userId": "testUserId", "difficulty": "unknown",
  "kanji": "駐", "p_tag": "JLPT_N3", "s_tag": "part_1" }
```
Created by `POST /f-api/v1/flashcard` when no matching doc exists: **the entire request body is inserted
verbatim** (`insert_one(data)`), so these docs also contain `collectionName`:
```json
{ "_id": ObjectId, "userId": "...", "difficulty": "easy|medium|hard", "collectionName": "kanji",
  "kanji": "駐", "p_tag": "JLPT_N3", "s_tag": "part_1" }
```
Update path: match `{userId, kanji, p_tag, s_tag}` with `find_one`, then `$set: {difficulty}`.
- **Natural key:** `(userId, kanji, p_tag, s_tag)`. Not enforced unique. Concurrent clone calls can create
  duplicates, and the read path tolerates them.
- `difficulty` enum used in practice: `"unknown"` (clone default), `"easy"`, `"medium"`, `"hard"` (UI buttons).
  `f_adjust_frequency_and_shuffle` (`flashcards.py:29-74`) does `categorized_data[difficulty]` and raises
  `KeyError` on any other value, **including `null`**. A `null` can be stored if a POST omits difficulty.
  The new release should treat unknown or null values as `"unknown"`, not crash.
- p_tag/s_tag values the frontend clones: `JLPT_N5/part_1`, `JLPT_N4/part_1..part_3`,
  `JLPT_N3/part_1..part_6` (from `app/japanese/flashcards/page.tsx` `handleCloneAll`).

#### 4.3.2 `flaskFlashcardDB.words`

Clone shape (`flashcards.py:351-357`):
```json
{ "_id": ObjectId, "userId": "...", "difficulty": "unknown",
  "vocabulary_original": "抑える_", "p_tag": "essential_600_verbs", "s_tag": "verbs-1" }
```
POST-inserted shape adds `"collectionName": "words"`. The update path is the same as kanji, keyed on
`vocabulary_original`.
- **Natural key:** `(userId, vocabulary_original, p_tag, s_tag)`.
- **`vocabulary_original` usually ends with an underscore** (702 of 1043 static words, e.g. `"抑える_"`).
  This is the static-data key convention. **Do not strip or normalise it** unless you migrate both sides.
- Cloned p_tags: `essential_600_verbs` (s_tags `verbs-1`..`verbs-8`), `suru_essential_600_verbs`
  (`verbs-1`..`verbs-6`). Static data also has `JLPT_N3` words (`verbs-1..5`, `i-adjective`,
  `na-adjective`), which are not cloned by the UI.

#### 4.3.3 `flaskFlashcardDB.grammars` (v0.3.8+)

Clone shape (`flashcards.py`, `clone_static_collection_grammars`):
```json
{ "_id": ObjectId, "userId": "...", "difficulty": "unknown",
  "title": "<grammar title, Japanese>", "p_tag": "JLPT_N3", "s_tag": "25" }
```
POST-inserted shape adds `"collectionName": "grammars"`. Lookup and update key: `(userId, title, p_tag, s_tag)`.
- Cloned for `JLPT_N5`..`JLPT_N1` with **no s_tag**, so every s_tag (`"25"`, `"50"`, `"75"`, `"100"`,
  `"125"`, …, all **strings**) is cloned.
- The UI reads with `s_tag="all"`. The server then filters by `userId + p_tag` only and joins on
  `title + p_tag`. Output is truncated to 30 items (`new_combined_data[:30]`).
- Static `grammar_ja_JLPT_N3` contains **2 duplicate titles**, and the static `Grammar` model has
  `title: unique`. Seeding drops and re-inserts, so the duplicates may fail to insert. This is harmless but
  explains count mismatches.

#### 4.3.4 `sentenceMining.vocabulary` — **user-authored content, protect above all**

Written by `POST /f-api/v1/store-vocabulary-data` (`sentence_mining.py:235-273`). **Always `insert_one`**,
never upsert, so the same word mined twice gives two documents. Frontend payload from
`components-parser/CreateReadingFlashcard.tsx:214-227`:
```json
{
  "_id": ObjectId,
  "difficulty": "unknown",               // initial UI default; later PATCHed to easy/medium/hard
  "p_tag": "sentence_mining",            // always this value from the UI
  "s_tag": "verbs-1",                    // always this value from the UI (no selector exists)
  "lang": "jp",
  "sentences": [ {
      "key": "<clicked word>_",
      "sentence_audio": "",
      "sentence_english": "<manual or DeepL/GPT translation>",
      "sentence_original": "<Japanese sentence>",
      "sentence_picture": "",
      "sentence_romaji": "<romaji>",
      "sentence_simplified": "<manual translation text>"
  } ],                                   // [] if no sentence
  "userId": "testUserId",
  "vocabulary_audio": "/audio/jitendex_audio/v_<word>.mp3",
  "vocabulary_english": "meaning1, meaning2",
  "vocabulary_original": "<dictionary form>",
  "vocabulary_simplified": "<hiragana>",
  "word_type": "",
  "notes": "<free text>"
}
```
Alternative writer, `POST /f-api/v1/text-parser-words` (`sentence_mining.py:406-453`, not used by the current
UI), adds `"collection_name"` (snake_case) and uses `""` defaults.

Readers:
- `GET /f-api/v1/text-parser-words?userId&collectionName&p_tag&s_tag` filters `{userId, p_tag, s_tag}` and
  returns `{"words":[{id, vocabulary_original, vocabulary_simplified, vocabulary_english, vocabulary_audio,
  word_type, notes, sentences:[{sentence_original, sentence_simplified, sentence_romaji, sentence_english,
  sentence_audio, sentence_picture}]}]}`. Note: it exposes `id` (string of `_id`), not `_id`.
  It does **not** return `difficulty`.
- UI callers always query `p_tag=sentence_mining&s_tag=verbs-1` (`app/my-vocabulary/page.tsx`,
  `app/japanese/flashcards/page.tsx` → `ComplexFlashcardModalVocabFlaskSentenceMining`).

Mutators:
- `PATCH /f-api/v1/text-parser-words/<id>` with `{difficulty}` → `$set` by `_id` (no userId check).
- `DELETE /f-api/v1/text-parser-words` with JSON body `{id, userId, collectionName, p_tag, s_tag}` deletes
  by `{_id, userId, p_tag, s_tag}`.

Compat notes:
- `vocabulary_audio` stores an **absolute URL path** (`/audio/jitendex_audio/v_<word>.mp3`). The new release
  must serve that path or rewrite stored paths during migration.
- Records whose `difficulty` was set by the PATCH flow will have `easy|medium|hard`.

#### 4.3.5 `mecabWords.mecab_words`

Written by `POST /f-api/v1/user-vocabulary` (`vocabulary_mining.py:30-59`):
```json
{ "_id": ObjectId, "userId": "testUserId", "original": "行き", "dictionary": "行く",
  "furigana": "いき", "status": "known|unknown|seen" }
```
- Upsert key: `(userId, original)`. Note: the **surface form** (`original`), not the dictionary form.
- Status values from UI buttons (`components-parser/WordDetailsSidebar.tsx:255-267`): `known`, `unknown`,
  `seen`. Default when absent: `"unknown"`.
- Read by `POST /f-api/v1/enhance-vocabulary` with `{userId, data:[[{original, dictionary, furigana},…],…]}`.
  It returns the same nested arrays with `status` added. This colours words in the text parser.

#### 4.3.6 `library.texts`

`POST /f-api/v1/japanese-texts` (`library.py:67-104`). All 7 fields are required:
```json
{ "_id": ObjectId, "topic": "...", "sourceLink": "...", "actualText": "<long text>",
  "p_tag": "text", "s_tag": "text", "userId": "testUserId", "lang": "jp" }
```
- Read: `GET /f-api/v1/japanese-texts/<userId>` → array with `_id` stringified.
- Delete: `DELETE /f-api/v1/japanese-texts/<id>` (by `_id` only, **no userId check**).
- The UI default p_tag/s_tag/lang are `"text"`/`"text"`/`"jp"`, but the user can edit them in the form
  (`app/custom-text/page.tsx`). Expect arbitrary values, including possibly `userId` edited by hand (the
  form exposes a `userId` input).

#### 4.3.7 `library.videos`

`POST /f-api/v1/custom-videos` (`library.py:161-189`). All 7 fields are required:
```json
{ "_id": ObjectId, "url": "<youtube url>", "customTitle": "...", "customDescription": "...",
  "userId": "testUserId", "p_tag": "youtube", "s_tag": "video", "lang": "jp" }
```
- Read: `GET /f-api/v1/custom-videos` with **optional** filters `userId,p_tag,s_tag,lang`. The UI
  (`app/my-podcasts/page.tsx:39`) calls it **without filters**, so it shows **all users' videos**. Locally
  that is the same thing. If the new release filters by user, records with an unexpected `userId` must
  still be shown to the local user (§5.4).
- Delete by `_id` only.

#### 4.3.8 `login_db.logins`

`POST /f-api/v1/notify-login` with `{userId}` (`login_streak.py:230-257`):
```json
{ "_id": ObjectId, "userId": "testUserId", "date": "YYYY-MM-DD", "count": <int32> }
```
- Upsert key: `(userId, date)`, with `$inc: {count: 1}`. `date` is a **string**, local time of the container
  (UTC unless TZ is set).
- Readers: `GET /f-api/v1/get-logins/<userId>` → `[{date, count}]` sorted by date.
  `GET /f-api/v1/streak/<userId>` → `{longest_streak}` (404 if none).
- Only called when the user presses **Login** (`context/UserContext.tsx:113-132`, `components/Sidebar.tsx`),
  so it holds few records.

#### 4.3.9 `email_db.emails`

`{ "_id": ObjectId, "email": "<string>" }`. Insert only. PII. Probably empty on local installs.

### 4.4 Full user-data API surface (`/f-api/v1/*`, Flask, port 5100)

If the new release keeps the old frontend working, or wants a drop-in backend, these are the contracts. None
of them check auth. All accept and return JSON.

| Method | Path | Input | Output | Notes |
|---|---|---|---|---|
| GET | `/health` | | `{"message":"OK"}` | **Broken:** `jsonify` is not imported in `server.py`, so it returns 500. Not under `/f-api`, so nginx doesn't route it. Don't rely on it as a healthcheck. |
| POST | `/f-api/v1/notify-login` | `{userId}` | `{message,newCount}` | |
| GET | `/f-api/v1/get-logins/<userId>` | | `[{date,count}]` | |
| GET | `/f-api/v1/streak/<userId>` | | `{longest_streak}` / 404 | |
| POST | `/f-api/v1/user-vocabulary` | `{userId,original,dictionary,furigana,status}` | 201 | upsert |
| POST | `/f-api/v1/enhance-vocabulary` | `{userId,data:[[word…]…]}` | nested arrays with `status` | |
| POST | `/f-api/v1/store-vocabulary-data` | see §4.3.4 | 201 | insert, creates duplicates |
| GET | `/f-api/v1/text-parser-words` | query `userId,collectionName,p_tag,s_tag` (all required) | `{words:[…]}` | `collectionName` is required but ignored |
| POST | `/f-api/v1/text-parser-words` | `{userId,collectionName,vocabulary_original,p_tag,s_tag,…}` | `{message,id}` | |
| PATCH | `/f-api/v1/text-parser-words/<id>` | `{difficulty}` | | |
| DELETE | `/f-api/v1/text-parser-words` | body `{id,userId,collectionName,p_tag,s_tag}` | | |
| POST | `/f-api/v1/clone-static-collection-kanji` | `{userId,collection,p_tag,s_tag?}` | `{message}` | calls `express-db:8000/e-api/v1/kanji` |
| POST | `/f-api/v1/clone-static-collection-words` | same | | calls `/e-api/v1/words` (response under `words`) |
| POST | `/f-api/v1/clone-static-collection-grammars` | same | | calls `/e-api/v1/grammars` (under `grammars`) — v0.3.8 |
| GET/POST | `/f-api/v1/combine-flashcard-data-kanji` | `userId,collectionName,p_tag,s_tag` | **bare array** of merged static+user docs, weighted and shuffled | |
| GET/POST | `/f-api/v1/combine-flashcard-data-words` | same | `{words:[…]}` | |
| GET/POST | `/f-api/v1/combine-flashcard-data-grammars` | same, `s_tag` may be `"all"` | bare array, max 30 | v0.3.8 |
| GET | `/f-api/v1/flashcard/<userId>` | query `collectionName,p_tag,s_tag` (`s_tag=all` allowed) | array of user docs or 404 | used by `LearningProgressFlask` (progress bars) |
| POST | `/f-api/v1/flashcard` | `{userId,collectionName,difficulty,kanji|vocabulary_original|title,p_tag,s_tag}` | 201 insert / 200 update | inserts whole body |
| GET | `/f-api/v1/japanese-texts/<userId>` | | array | |
| POST | `/f-api/v1/japanese-texts` | §4.3.6 | doc | |
| DELETE | `/f-api/v1/japanese-texts/<id>` | | | |
| GET | `/f-api/v1/custom-videos` | optional filters | array | |
| POST | `/f-api/v1/custom-videos` | §4.3.7 | doc | |
| DELETE | `/f-api/v1/custom-videos/<id>` | | | |
| POST | `/f-api/v1/submit_email` | `{email}` | `{message,id}` | |

**Merge semantics of the combine endpoints:** `combined = {**static_doc, **user_doc}`, so user fields win:
`_id` becomes the **user** doc's id, plus `difficulty` and `userId`. The frontend relies on static fields
(`reading`, `k_audio`, `exampleWord`, `vocabulary_english`, `sentences`, `examples`, …) being present in the
merged object.

---

## 5. Identity and "authentication" model

### 5.1 There is no authentication

- No passwords, OAuth, sessions or JWT verification anywhere in the backends. Flask, Express and Dictionary
  accept any request. CORS is wide open in Flask (`CORS(app)`).
- The frontend has a cosmetic login (`frontend-next/src/context/UserContext.tsx`, `components/LoginButton.tsx`,
  `components/Sidebar.tsx`). Clicking **Login** sets three cookies with hardcoded values and calls
  `notify-login`:

| Cookie | Value | Expiry | Path/Domain | Set by |
|---|---|---|---|---|
| `hanabira_userName` | `"testUserName"` | 7 days | js-cookie defaults (`/`, current host) | `UserContext.handleLogin`, `Sidebar.handleLogin` |
| `hanabira_userId` | **`"testUserId"`** | 7 days | same | same |
| `hanabira_jwt` | `"AAA.BBB.CCC"` (fake, never verified) | 7 days | same | same |

  Logout removes the three cookies.

### 5.2 How the frontend determines `userId` (and why nearly all data is `"testUserId"`)

- `UserContext` **initial state is `userId = "testUserId"` even when logged out** (`UserContext.tsx:40`,
  marked TODO). After 10 ms it reads the cookies. If all three exist, it uses the cookie values, which are
  also `"testUserId"`.
- Pages that use `useUser()` and do **not** gate on `loggedIn` read and write as `"testUserId"` whether or
  not the user ever clicked Login: `app/text-parser` (vocab status, sentence mining), `app/my-vocabulary`,
  `app/custom-text`, `app/my-podcasts`, `app/user-dashboard`.
- `app/japanese/flashcards/page.tsx` **does** gate on `loggedIn`. It shows a "Please Log In" modal, so SRS
  data only exists for users who clicked Login, and is still `"testUserId"`.
- `utils/helperFunctions.tsx#getUserFromCookies` falls back to **`"dummyuserId"`** when cookies are absent.
  In v0.3.x it is only called from `app/z-old/*` pages. In the **alpha**, the flashcards page used it, so alpha
  users may have SRS docs under `"dummyuserId"`.
- Alpha `app/user-dashboard/page.tsx` used `useState("testUser")`.
- `app/grammar-graph` and `app/word-relations` keep their own id in **`localStorage["userId"]`** as
  `user-<random base36>` and send it only to `/d-api/v1/parse-tree` (logged, not stored). No user DB impact.

### 5.3 `userId` values that can exist in user data

| Value | Where it comes from | Likelihood |
|---|---|---|
| `testUserId` | everything in v0.3.6 / v0.3.8 | **~all data** |
| `dummyuserId` | alpha flashcards page / z-old pages without cookies | possible (alpha users) |
| `testUser` | alpha user-dashboard, curl examples in code comments | rare |
| anything typed by the user | `app/custom-text` form exposes an editable `userId` field | rare |
| `""` (empty) | custom-text/podcasts state before context is applied, if the request somehow fired early | rare |

### 5.4 Requirements for the new release's identity layer

- Treat the old install as **single-tenant**: all records in the data dir belong to the person running it.
- If the new release has real accounts (local login, OAuth, Clerk, NextAuth, …), it needs one of:
  - a **first-run adoption/migration step** that reassigns `userId ∈ {testUserId, dummyuserId, testUser,
    …all distinct values found}` to the new local user's id across **every** collection in §4.2, or
  - a **local/offline mode** where the effective user id stays `"testUserId"`.
- Don't assume `userId` is an ObjectId, UUID or email. It is an arbitrary string.
- If the new backend scopes deletes or reads by authenticated user, records with other legacy ids become
  invisible and undeletable. Migrate them first.
- Old cookies (`hanabira_userId=testUserId` etc.) may still be in the browser for up to 7 days. The new
  frontend must not misread them as a valid session for a different auth system, nor break on them.

---

## 6. Coupling between user data and static content (silent-orphaning risks)

The static content DB (`express-db`, database **`zenRelationshipsAutomated`**) is rebuilt from JSON files
baked into the image on **every container start** (`backend/express/seed_db_wrapper.sh`). Its ObjectIds
change on every reseed, which is why user records reference static items by **natural keys** instead.

| User collection | Join key to static | Static source (old repo) | Static collection |
|---|---|---|---|
| `flaskFlashcardDB.kanji` | `kanji` + `p_tag` + `s_tag` | `backend/express/kanji/n{3,4,5}kanji*.json` | `kanji` |
| `flaskFlashcardDB.words` | `vocabulary_original` + `p_tag` + `s_tag` | `backend/express/json_data/words_*.json` | `words` (+ `sentences` via `key`) |
| `flaskFlashcardDB.grammars` | `title` + `p_tag` (+ `s_tag` unless `all`) | `backend/express/json_data/grammar_ja_JLPT_N*_0001.json` | `grammars` |

Static key inventory in this release (what existing user docs point to):
- **Kanji:** `JLPT_N5/part_1` (38), `JLPT_N4/part_1..3` (42/48/41), `JLPT_N3/part_1..6` (37/30/31/27/25/26).
- **Words:** `essential_600_verbs/verbs-1..verbs-8`, `suru_essential_600_verbs/verbs-1..verbs-6`,
  `JLPT_N3/{verbs-1..5,i-adjective,na-adjective}`. 1043 docs, **702 with a trailing `_`** in
  `vocabulary_original`.
- **Grammar (JA):** `JLPT_N1` (245), `JLPT_N2` (191), `JLPT_N3` (132), `JLPT_N4` (124), `JLPT_N5` (136); s_tags
  are numeric strings in steps of 25 (`"25"`, `"50"`, …).
- Other static sets (not referenced by user data): Tanos vocab (`tanos_words`, `JLPT_N1..N5`, `EIKEN_N5`),
  grammar for VN/CN/TH/KR (`vngrammars`, `cngrammars`, `thgrammars`, `krgrammars`), readings
  (`reading`, `key` like `reading_1`).

**Requirements:**
- The new release's static content must keep these exact key strings, or ship a mapping and migrate user docs
  (old key → new key). Content corrections to *other* fields (translations, readings, audio, examples) are
  safe. Changes to `kanji`, `vocabulary_original`, `title`, `p_tag` or `s_tag` are **not**.
- Items removed upstream make the matching user docs dead weight. They don't error, they just stop appearing.
- If the new release stores progress by static ObjectId, it must resolve old natural keys once and must also
  make static ObjectIds stable (no reseed with new ids).
- Static API shapes that Flask depends on: `GET /e-api/v1/kanji` → **bare array**; `/e-api/v1/words` →
  `{words:[…]}` with `sentences` populated; `/e-api/v1/grammars` → `{grammars:[…]}`. Kanji returns **404 when
  nothing matches**, which Flask surfaces as an error.

---

## 7. Browser-side state (origin `http://localhost:8888`)

| Storage | Key | Content | Written by | Worth preserving? |
|---|---|---|---|---|
| cookie | `hanabira_userName`, `hanabira_userId`, `hanabira_jwt` | identity (§5) | Login button | Identity only |
| cookie | `collectionsCloned` | `"true"`, 10-year expiry | `app/japanese/flashcards/page.tsx` | Gates the one-time SRS clone. If the new release needs a fresh clone (e.g. new grammar), don't rely on this cookie being absent. Clone endpoints are idempotent per natural key, so re-running is safe. |
| cookie | `cookieConsent` | `"true"`, 365 days | `components/CookieConsent.tsx` | cosmetic |
| cookie | `sidebar:state` (shadcn) | open/closed | `components/ui/sidebar.tsx` | cosmetic |
| localStorage | `` `${videoURL}_${lang}` `` | JSON array of `{text,duration,offset,lang}` subtitles; **user-uploaded .srt files** land here (`components-parser/SubtitleUploader.tsx`, v0.3.8 "subtitle importer"), as do cached fetched transcripts (`YouTubeComponent.tsx`) | text-parser / YouTube | **Yes.** User-uploaded subtitles exist only here. |
| localStorage | `globalTotalClicks`, `flipCount_<kanji>`, `streak_<kanji>`, `lastFlipDate_<kanji>`, `achievements_<kanji>` | quick-vocab gamification stats | `app/japanese/quick_vocab` | nice-to-have |
| localStorage | `globalTotalClicksEnglish` + same per-word keys | English quick vocab | `app/english/quick_vocab` | nice-to-have |
| localStorage | `kanjiState-<kanji>` | mnemonic page state | `app/japanese/kanji-mnemonics` | nice-to-have |
| localStorage | `userId` | `user-<random>` | grammar-graph, word-relations | no |

To keep these: serve the new frontend on the same origin (`localhost:8888`). If it reads the subtitle cache,
keep the key format `<url>_<lang>` and value schema.

---

## 8. Legacy schema written by the alpha image (`0eed895`, `python3 server.py`)

Users who ran the alpha and later upgraded kept their `./user_db`, so these shapes **may be present**. The
alpha frontend and backend were partly mismatched, so some writes failed. Each row says whether data
could actually exist.

| Collection | Legacy shape | Could data exist? | Why |
|---|---|---|---|
| `flaskFlashcardDB.logins` (note: different DB from current `login_db.logins`) | `{username, date, count}` | **Unlikely.** Alpha frontend sent `{userId}`, alpha server required `username` and returned 400. | |
| `mecabWords.<username>` (one collection **per user**, named after the username) | `{original, dictionary, furigana, status}`, no user field | **Unlikely**, same `username` vs `userId` mismatch | |
| `sentenceMining.vocabulary` | `{difficulty, p_tag, s_tag, sentences:[{key, sentence_audio, sentence_english, **sentence_japanese**, sentence_picture, sentence_romaji, sentence_simplified}], userId, vocabulary_audio, vocabulary_english, **vocabulary_japanese**, vocabulary_simplified, word_type, notes}`. Upsert by `(userId, vocabulary_japanese)`. No `lang`. | **Yes, likely.** Frontend and backend agreed on this endpoint. | Current `GET /text-parser-words` reads `vocabulary_original`/`sentence_original`, so **these legacy docs already show as blank entries** in v0.3.x. The new release should migrate `vocabulary_japanese→vocabulary_original` and `sentences[].sentence_japanese→sentence_original`. |
| `flaskFlashcardDB.words` | `{userId, difficulty, vocabulary_japanese, p_tag, s_tag}` | **Possible.** Alpha Flask called `http://host.docker.internal:8000/api/v1/words`. That fails on Linux compose (no `extra_hosts`) but can work on Docker Desktop (Mac/Windows). | Migrate `vocabulary_japanese→vocabulary_original`, then de-duplicate against the v0.3.x clones of the same word. |
| `flaskFlashcardDB.kanji` | same as current | possible (same host caveat) | |
| `email_db.emails` | same as current | possible | |
| `library.*` | alpha `library.py` differed slightly (18-line diff); same DB/collection names | possible | Re-verify field names on real data |

Static data in the alpha also used `vocabulary_japanese` (models and seeders). It was renamed to
`vocabulary_original` in v0.3.6.

---

## 9. Configuration and secrets

- `config_dummy.json` (repo root, committed with placeholder values) is mounted as
  `dictionary-db:/app/config.json`. Keys: `DEEPL_API_KEY`, `OPENAI_API_KEY`, `OPENAI_ORG_ID`. Read once at
  startup (`backend/dictionary/main_server.js:49`). Users are told to put real keys there, so **this file may
  hold user secrets**. The new release should read it (same path, same key names) or import it into its new
  config format, and must not overwrite it with placeholders. Note: because it is tracked in git,
  `git pull` may conflict with user edits.
- `GA_MEASUREMENT_ID` env on `frontend-next` (empty by default).
- `REACT_APP_HOST_IP` env on `frontend-next` = static-service hostname used by SSR.
- `APP_ENV=prod` baked into the Flask and frontend images selects the docker hostnames.
- No `.env` files are used by compose.

---

## 10. Recommended compatibility and migration procedure for the new release

### 10.1 Pre-upgrade detection (run automatically on first start of the new release)

1. Detect an existing data dir (look for `WiredTiger`, `storage.bson`, `_mdb_catalog.wt` in the mounted path).
2. Start a `mongod` **8.0** on it (not newer). Let journal recovery run.
3. Record versions and ownership:
   ```js
   db.adminCommand({getParameter: 1, featureCompatibilityVersion: 1})
   db.adminCommand({listDatabases: 1, nameOnly: true})
   ```
4. Inventory (mongosh):
   ```js
   const known = {
     flaskFlashcardDB: ["kanji","words","grammars","logins"],
     sentenceMining: ["vocabulary"],
     mecabWords: ["mecab_words"],
     library: ["texts","videos"],
     login_db: ["logins"],
     email_db: ["emails"],
   };
   for (const d of Object.keys(known)) {
     const dbh = db.getSiblingDB(d);
     for (const c of dbh.getCollectionNames()) {
       print(d, c, dbh[c].countDocuments(), JSON.stringify(dbh[c].distinct("userId")));
     }
   }
   // legacy markers
   db.getSiblingDB("sentenceMining").vocabulary.countDocuments({vocabulary_japanese: {$exists: true}})
   db.getSiblingDB("flaskFlashcardDB").words.countDocuments({vocabulary_japanese: {$exists: true}})
   db.getSiblingDB("flaskFlashcardDB").logins.countDocuments()
   db.getSiblingDB("mecabWords").getCollectionNames()   // anything other than mecab_words = legacy per-user
   ```
   Also list **unexpected** collections in `flaskFlashcardDB` (the clone endpoints accept any name).

### 10.2 Backup before any write

- Back up **before** migrating data or bumping FCV. For example:
  `docker compose exec flask-dynamic-db mongodump --archive=/data/db/../hanabira-pre-upgrade.archive --gzip`.
  Write it to a mounted host path, not inside `/data/db`.
- Or stop the old container cleanly and copy the whole directory with
  `sudo cp -a ./user_db ./user_db.bak-<date>`. Copying the dir while `mongod` runs gives a corrupt copy
  (`CICD/dev_notes_docker.txt:242`).

### 10.3 Data migrations (idempotent, each guarded by a schema-version marker)

1. `sentenceMining.vocabulary`: rename `vocabulary_japanese → vocabulary_original` when the latter is missing.
   For each element of `sentences`, rename `sentence_japanese → sentence_original`. Add `lang: "jp"` when
   missing.
2. `flaskFlashcardDB.words`: rename `vocabulary_japanese → vocabulary_original`. Then de-duplicate on
   `(userId, vocabulary_original, p_tag, s_tag)`, keeping the doc with the "most learned" difficulty
   (`easy` > `medium` > `hard` > `unknown`) or the newest `_id`.
3. De-duplicate `flaskFlashcardDB.{kanji,grammars}` on their natural keys the same way. **Do not**
   de-duplicate `sentenceMining.vocabulary` automatically: duplicates there may hold different
   sentences/notes. Merge only if the user agrees, or leave them.
4. Normalise `difficulty`: `null`/missing/unknown values → `"unknown"`.
5. Legacy logins: copy `flaskFlashcardDB.logins {username,date,count}` → `login_db.logins {userId: <mapped>, date, count}`,
   summing counts on conflict.
6. Legacy `mecabWords.<username>` collections: copy into `mecab_words` with `userId: <mapped>`, upserting on
   `(userId, original)`.
7. Identity adoption (§5.4): rewrite `userId` across all collections. Keep the old value in a field such as
   `legacyUserId` for auditability.
8. Only after the new release is confirmed working: optionally run `setFeatureCompatibilityVersion "8.0"`.
9. If unique indexes are added on the natural keys, add them **after** de-duplication, or the build fails.

### 10.4 Automatic FCV step-up (required: the self-hosted equivalent of the §13 production fix)

The new release runs MongoDB 9.0, and old data is at FCV 7.0 (§4.1, §13). The new release must do the
production fix automatically, on every start, idempotently.

**Where the logic must live: inside the image's entrypoint, not (only) in compose.** Users who
`docker-compose pull` with their **old** `docker-compose.yml` (§0.7) get the new `flask-dynamic-db` image with
no new init services, no new volumes, only `./user_db:/data/db`, and `restart: unless-stopped`. A compose-level
init container would never run for them, and they would get the same crash loop as production. If the
new release moves Mongo to a separate service, the same logic must run in that service's entrypoint. Then
also make sure the old `flask-dynamic-db` tag cannot start 9.0 against the old mount.

**Algorithm (entrypoint, before starting the 9.0 `mongod`):**
1. If `/data/db` is empty, this is a fresh install. Skip to step 7.
2. Start a **bridge `mongod` 8.0** (bundle the 8.0 `mongod` binary in the image just for this, or use a
   multi-stage copy from `mongo:8.0`) on the data dir. Use `--bind_ip 127.0.0.1` and a non-standard port so
   nothing else can connect. This also runs journal recovery for the uncleanly-stopped old `mongod` (§2.4),
   which the old images never shut down cleanly.
   - If 8.0 itself refuses (data at FCV 6.0 or older, possible only for dev setups that used the official
     `mongo` image), fail with a clear message. Don't loop. Our published images never produced that.
3. Read FCV: `db.adminCommand({getParameter: 1, featureCompatibilityVersion: 1})`.
4. If FCV is `"7.0"`: take a **full backup first** with `mongodump --archive --gzip` (production's was 104 MB
   for 141 collections) and check it (e.g. `mongorestore --dryRun` against the archive, or compare
   collection counts). Then run `db.adminCommand({setFeatureCompatibilityVersion: "8.0", confirm: true})`.
   - Backup location: the old compose mounts only `./user_db`. Either write into a subdirectory of the
     mounted dir (e.g. `/data/db/hanabira-backups/`; verify that `mongod` 8.0/9.0 tolerate a foreign
     subdirectory in dbPath), or use a new mount and refuse to bump FCV without it. Never write the backup
     only to the container's writable layer.
5. If FCV is already `"8.0"` (production's Hanamichi DB, or users who ran the bridge before), do nothing.
6. Shut the bridge down **cleanly** (`db.adminCommand({shutdown: 1})`) and wait for the process to exit.
   9.0 must start on a cleanly-closed data dir.
7. Start `mongod` 9.0 normally. Run it as PID 1 or under an init that forwards SIGTERM (`tini`, `exec`), so
   that from now on every `docker stop` is a clean shutdown. The old images' `sh -c "mongod --fork && …"`
   pattern does not do that.

**Do not auto-raise FCV to 9.0** for at least one release. At FCV 8.0, a user can still roll back to
v0.3.8 (MongoDB 8.0), the same way production can still switch back to blue. At FCV 9.0 they cannot.
Alpha/v0.3.6 images (MongoDB 7.0) can no longer open the data once it is at FCV 8.0. Accept that, and
say so in the release notes.

**Failure behaviour:** if any step fails, the entrypoint must exit with a clear, single log message naming
the cause and fix (FCV value found, backup path, how to roll back). It should not silently crash-loop under
`restart: unless-stopped` (production: 1129 restarts, with the UI showing only generic "Couldn't load …"
errors). Consider sleeping on fatal pre-flight errors instead of exiting, so the restart counter doesn't
spin, and exposing the status on a health endpoint the frontend can show.

**Tests for this step:** fixture dirs created by the alpha image (7.0), v0.3.6 (7.0) and v0.3.8 (8.0 binary,
FCV 7.0). Each must also be killed uncleanly (`docker kill`), not stopped. Run the new image against each
using the **old** compose file. Expect a successful start, a backup present, FCV `"8.0"`, all counts
from §10.1 intact, and a v0.3.8 image still able to open the dir afterwards.

### 10.5 Compatibility tests to run against a fixture

Build fixtures with each old image (alpha, v0.3.6, v0.3.8): start the old stack, click through Login,
flashcards (all decks, mark difficulties), text parser (mark known/seen, mine 2+ words with sentences, mine
the same word twice), custom text, custom video, upload an .srt. Then stop the stack, upgrade, and verify:
- Every count from §10.1 is preserved or explained by de-duplication.
- Flashcard decks show the same difficulty per item. Progress bars (`/flashcard/<userId>`) match.
- "My Vocabulary" lists every mined word, including alpha `vocabulary_japanese` docs, with sentences, notes and
  audio path.
- Text-parser colouring reflects `mecab_words` statuses.
- Custom texts and videos are listed and deletable.
- The dashboard heatmap and streak show old login dates.
- The browser on `localhost:8888` still has its subtitle localStorage entries.
- `config_dummy.json` keys are still used (DeepL/GPT features work).
- With the **old** `docker-compose.yml` and the **new** images (tag-reuse scenario, §0.7), the stack starts
  and the data is visible. If not, publish under new tags.

---

## 11. Known quirks in the old code that shaped existing data

- `store-vocabulary-data` always inserts, so mined words can be duplicated (TODO noted in code,
  `sentence_mining.py:234`).
- `POST /flashcard` inserts the full request body when no doc exists, so some SRS docs have a
  `collectionName` field and others don't.
- Clone endpoints check existence then insert (no transaction, no unique index), and the frontend fires about
  17 clone requests in parallel. Duplicates are possible.
- `f_adjust_frequency_and_shuffle` repeats items by weight (`easy 0.2`, `medium 0.4`, `hard 0.6`,
  `unknown 0.8` of total), so the combine endpoints return **duplicated items** in their response. That is
  intended behaviour, not data duplication.
- Deletes of texts and videos, and the `difficulty` PATCH, don't check `userId`.
- `GET /custom-videos` returns all users' videos.
- `/health` is broken (500). Healthchecks must hit something else (e.g. `GET /f-api/v1/get-logins/x`).
- Login dates use container local time (UTC by default). Streaks near midnight may look off-by-one versus the
  user's timezone. Keep UTC, or document any change.
- `express-db` reseeds on every start, and `seed_tanos_vocab_to_db.js` inserts without clearing. That is
  harmless because the container DB is ephemeral, but it duplicates on a plain `restart`.
- `dictionary-db` `seed_jmdict_data.js` also inserts without clearing (same note).

---

## 12. Unknowns / things to verify on real user data

- Actual FCV on users' dirs: 7.0 is expected (and confirmed for production, §13), but anyone who ran the
  official `mongo` image in dev may be on something else.
- **The production user DB has 141 collections** (§13 backup), far more than the ~10 the code in this repo
  creates (§4.2). Possible sources: legacy per-user `mecabWords.<username>` collections (§8), arbitrary names
  passed to the `clone-*` endpoints, or collections created by upstream-only code that ran in production.
  Inventory it (§10.1) before finalising migrations. The backup archive at
  `/home/coil/hanabira-backups/2026-12-13_pre-fcv/userdb.archive.gz` is the obvious source. It holds real
  users' data, so inspect only namespaces and counts.
- Whether alpha-era `flaskFlashcardDB.{kanji,words}` docs exist (depends on the host OS, §8).
- Whether users edited the `userId` field in Custom Text.
- The contents of `/home/coil/user_db` (maintainer machine, owner uid 999, likely a production copy or dev DB).
  Root access is needed to read it. It is a good real-world fixture for testing the migration (§10.5) but
  contains other people's data if it came from production. Handle it accordingly.

---

## 13. Production incident 2026-12-13: FCV 7.0 data vs MongoDB 9.0 (the template for self-hosted failures)

This is what happened when the new release ("green") was deployed next to the old one ("blue") on the
production server. Self-hosters upgrading from any old release are in the same starting state, but with
no operator, so the release has to reproduce the fix automatically (§10.4).

**Starting state**
- The user DB was run by blue's flask image with **MongoDB 8.0.38**, but its **FCV was still `"7.0"`**. It was
  created under 7.0 and never raised, exactly as §4.1 predicts.
- The new release's "Hanamichi" database was already at FCV 8.0 and was unaffected.

**Failure**
- Green's flask image runs **MongoDB 9.0**, which only opens data at FCV ≥ 8.0.
- Green's `mongod` refused to start on the user DB. The flask container **crash-looped 1129 times**
  (`restart: unless-stopped`).
- Every user-data call failed. The frontend showed only generic errors ("Couldn't load your calendar /
  achievements / profile / freezes"), with nothing pointing at the database version.
- No data was lost or corrupted. 9.0 refuses before it touches the files.

**Manual fix applied (the steps §10.4 automates)**
1. Stopped the crash-looping green flask container.
2. Opened the user data with blue's **MongoDB 8.0.38** in a temporary container with **no network access**.
3. Took a full backup: `/home/coil/hanabira-backups/2026-12-13_pre-fcv/userdb.archive.gz`
   (104 MB, **141 collections**, integrity checked).
4. Raised FCV 7.0 → 8.0. This can't be undone. MongoDB 8.0 still opens FCV 8.0 data, so switching back to
   blue (v0.3.8) still works. Alpha/v0.3.6 (MongoDB 7.0) would not.
5. Shut the temporary `mongod` down cleanly and removed the container.
6. Restarted green's flask. It came up normally on MongoDB 9.0.

**Lessons for the new release**
- Assume every existing user DB is at FCV 7.0. Production proves the old images never raise it.
- The step-up must be in the image entrypoint, because old-compose users won't get new compose services
  (§0.7, §10.4).
- A database version mismatch must produce one clear diagnostic, not a silent crash loop plus generic UI
  errors.
- Back up before the FCV bump, open the data with no network access, and shut down cleanly. Keep FCV at
  8.0 (not 9.0) so v0.3.8 remains a rollback target.
- The new release has more than one database (user DB + Hanamichi DB). Each must be checked
  independently, since they can be at different FCVs.
