# Upgrading from an earlier self-hosted release

Hanabira Community Edition opens the data of earlier self-hosted releases as is:
the alpha (`0eed895`), v0.3.6 and v0.3.8. Keep your `./user_db` folder and run, in
the folder of your existing install:

```sh
git pull
docker compose pull                     # or: docker compose build
docker compose up -d --remove-orphans
```

`--remove-orphans` matters here: earlier releases ran an `nginx` container on
port 8888 that this one no longer has. If it is still running, it keeps the port
and the start fails with "port is already allocated". If that already happened,
run `docker compose down --remove-orphans`, then `docker compose up -d` (a plain
second `up` starts the site without its port). `down` does not touch `./user_db`.

Your flashcard progress (SRS), mined words, word statuses, custom texts and
videos, and login history carry over.

## What happens on the first start

The `flask-dynamic-db` container prepares the data before the app starts. This
can take a few minutes on a large `./user_db`. Follow it with
`docker compose logs -f flask-dynamic-db`.

1. **Database format.** Earlier releases ran MongoDB 7.0 or 8.0 and left the
   data at feature compatibility version (FCV) 7.0. This image runs MongoDB 9.0,
   which cannot open FCV 7.0 data, so the container:
   - opens the data once with a bundled MongoDB 8.0 (this also recovers it
     cleanly; older images never shut the database down cleanly)
   - writes a full backup to
     `./user_db/hanabira-backups/pre-fcv8-<time>.archive.gz`
   - raises FCV to 8.0, never to 9.0.

   It then records this in `./user_db/.hanabira-fcv` and skips the step on
   later starts.
2. **Data migrations.** These run once each and are recorded in
   `login_db.compat_migrations`:
   - Alpha field names `vocabulary_japanese` / `sentence_japanese` become
     `vocabulary_original` / `sentence_original`. Mined words saved by the
     alpha showed blank in v0.3.x and now show properly.
   - Alpha logins (`flaskFlashcardDB.logins`) and per-user word status
     collections (`mecabWords.<name>`) are copied into the current ones.
   - Data saved under other user ids (`dummyuserId`, `testUser`, anything typed
     into the custom-text form) moves to the local user `testUserId`. The old id
     is kept in `legacyUserId`.
   - Cards that were never rated (difficulty missing or `null`) become
     `"unknown"`, so they reach the review queue.
   - Duplicate flashcards (same item, deck and set) are merged. The most-learned
     card is kept.

   Nothing is deleted outright: every merged-away document is copied to
   `login_db.compat_migration_archive` first.
3. **Uploaded subtitles.** v0.3.8 kept uploaded `.srt` files only in the
   browser, under the same key as fetched YouTube subtitles. On the first visit,
   the new frontend moves them to their own key, where they are never evicted or
   overwritten; they show up as the "uploaded" track. Keep using the same address,
   `http://localhost:8888`: browser storage belongs to the address.

There is no login. Every request acts as the single local user `testUserId`,
the id all earlier releases stored data under. Old login cookies are ignored,
and old login and logout links go to the home page.

## Going back

- **v0.3.8** still opens the data after the upgrade (FCV 8.0, unchanged key
  names: legacy `食べる_` word keys are kept on purpose).
- **v0.3.6 and the alpha** (MongoDB 7.0) cannot open FCV 8.0 data. Restore the
  backup into an empty folder with MongoDB 7.0 or 8.0:

  ```sh
  docker run --rm -v "$PWD/user_db_restored:/data/db" -v "$PWD/user_db/hanabira-backups:/b" mongo:7.0 \
    sh -c 'mongod --fork --logpath /tmp/m.log && mongorestore --archive=/b/pre-fcv8-<time>.archive.gz --gzip && mongod --shutdown'
  ```

## If the database does not start

The container prints one block that says why, then waits; it does not restart in
a loop. Nothing in `./user_db` is changed by a failed start. The usual cause is
data from MongoDB older than 7.0, which has to be upgraded one major version at
a time (6.0 → 7.0 → 8.0) with the official `mongo` images first. If you copied
an old release's data back into `./user_db`, delete `./user_db/.hanabira-fcv`
so the check runs again.

## Known differences

- The duplicate `漏らす` entry in the essential verbs deck `verbs-6` is gone.
  Its `verbs-4` card is unchanged, but a `verbs-6` card for it no longer shows.
- Korean, Chinese, Thai and Vietnamese content is not part of this edition. Such
  data stays in the database untouched. It is no longer shown, but it is still
  included in data export.

## For maintainers

- Images are published as `coil/hanabira.org:ce-<version>-<service>`
  (`docker-compose.yml`, `HANABIRA_VERSION`). Never push to the pre-CE tags
  `coil/hanabira.org:<service>` (e.g. `:frontend-next`): users still on the old
  `docker-compose.yml` (nginx on 8888, no `express-llm`) pull those, and it
  does not run the new images.
- To publish a release: set the new version in `docker-compose.yml` (the
  `HANABIRA_VERSION` defaults), `frontend-next-16/src/constants/appVersion.ts`
  (shown in the app) and `frontend-next-16/package.json`, then build every image (the OCR one included) and push:

  ```sh
  docker compose --profile ocr build
  docker compose --profile ocr push
  ```

  The images are built for linux/amd64 only.
- Code: `backend/flask/docker-entrypoint.sh`,
  `backend/flask/scripts/mongo_fcv_preflight.py`,
  `backend/flask/modules/compat_migrations.py`
  (tests: `tests/test_compat_migrations.py`),
  `frontend-next-16/src/lib/storageJanitor.ts` (`adoptLegacySubtitleUploads`).
- The complete map of the old releases' data contract is
  `BACKWARD_COMPATIBILITY_MAP.md` in commit `a19c729`.
