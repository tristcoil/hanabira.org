"""Seed a small, reviewed Japanese film catalog from exact Jimaku files.

No subtitle file is kept: each download is temporary and import_file stores
only derived analysis. Run from backend/flask with the app's Python venv.
Use ANILIST_METADATA_ENABLED=1 for poster and synopsis enrichment.

jobs/scheduler.py calls seed_missing() on its own, so production needs no
manual run.
"""

import argparse
import sys
import tempfile
from pathlib import Path
from types import SimpleNamespace
from urllib.parse import quote

import requests

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))
from modules.subtitle_library import (  # noqa: E402
    MAX_IMPORT_BYTES, collection, enrich_posters, import_file,
)


# Exact release files avoid incorrect matches and duplicate subtitle versions.
MOVIES = [
    (2132, "AKIRA", 1988, 47, "AKIRA.WEBRip.Netflix.ja[cc].srt"),
    (440, "Your Name", 2016, 21519, "君の名は。.WEBRip.Netflix.ja[cc].srt"),
    (1903, "A Silent Voice", 2016, 20954, "聲の形.WEBRip.Netflix.ja[cc].srt"),
    (1487, "Weathering With You", 2019, 106286, "天気の子.WEBRip.Netflix.ja[cc].srt"),
    (2158, "Suzume", 2022, 142770, "すずめの戸締まり.WEBRip.Netflix.ja[cc].srt"),
    (1731, "Ponyo", 2008, 2890, "Ponyo.WEBRip.Netflix.ja[cc].srt"),
    (1301, "Howl's Moving Castle", 2004, 431, "Howl’s.Moving.Castle.WEBRip.Netflix.ja[cc].srt"),
    (764, "My Neighbor Totoro", 1988, 523, "My Neighbor Totoro.WEBRip.ja[cc].srt"),
    (1073, "Spirited Away", 2001, 199, "[Kamigami] Spirited Away [BD 720p x264 AAC][JPN].srt"),
    (1369, "Kiki's Delivery Service", 1989, 512, "[Erai-raws] Majo no Takkyuubin [720p][JPN].srt"),
]


def seed_one(entry_id: int, title: str, year: int, anilist_id: int, filename: str) -> None:
    url = f"https://jimaku.cc/entry/{entry_id}/download/{quote(filename, safe='')}"
    response = requests.get(url, headers={"User-Agent": "Hanabira-Subtitle-Analysis/1.0"}, timeout=30)
    response.raise_for_status()
    if len(response.content) > MAX_IMPORT_BYTES:
        raise ValueError(f"{title}: subtitle exceeds import size limit")
    if "html" in response.headers.get("Content-Type", "").lower():
        raise ValueError(f"{title}: source returned HTML instead of a subtitle")
    with tempfile.TemporaryDirectory(prefix="hanabira-film-") as folder:
        path = Path(folder) / "subtitle.srt"
        path.write_bytes(response.content)
        args = SimpleNamespace(
            file=str(path), jimaku_entry=None, jimaku_file=None,
            id=f"jimaku-movie-{entry_id}", title=title, year=year,
            kind="movie", episode=None, audio_language="ja", watch_url=None,
            poster_url=None, backdrop_url=None, source="jimaku",
            source_url=f"https://jimaku.cc/entry/{entry_id}",
            tmdb_id=None, anilist_id=anilist_id, skip_grammar=False,
        )
        import_file(args)


def seed_missing(limit: int = len(MOVIES), force: bool = False, dry_run: bool = False) -> dict:
    """Import curated titles that are absent or were saved without grammar.

    A title imported while the grammar service was down is retried, so a run
    during a cold start repairs itself on a later one.
    """
    stats = {"imported": 0, "skipped": 0, "failed": 0}
    for entry in MOVIES[:max(0, min(limit, len(MOVIES)))]:
        entry_id, title, *_ = entry
        complete = {"id": f"jimaku-movie-{entry_id}", "grammarStatus": "estimated"}
        if not force and collection.find_one(complete, {"_id": 1}):
            stats["skipped"] += 1
            continue
        if dry_run:
            stats["imported"] += 1
            continue
        try:
            seed_one(*entry)
            stats["imported"] += 1
        except (requests.RequestException, UnicodeError, ValueError) as exc:
            stats["failed"] += 1
            print(f"Could not import {title}: {exc}", file=sys.stderr, flush=True)
    if not dry_run:
        # Fills artwork that was unavailable at import time.
        stats["postersAdded"] = enrich_posters()["updated"]
    return stats


def main() -> None:
    parser = argparse.ArgumentParser(description="Populate the Japanese film analysis pilot")
    parser.add_argument("--force", action="store_true", help="Reanalyze existing titles")
    parser.add_argument("--limit", type=int, default=len(MOVIES), help="Process the first N curated titles")
    args = parser.parse_args()
    print(seed_missing(limit=args.limit, force=args.force))


if __name__ == "__main__":
    main()
