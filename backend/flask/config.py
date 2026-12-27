import os

_youtube_proxy = os.environ.get("YOUTUBE_PROXY_URL", "").strip()


class Config:
    # Optional proxy for fetching YouTube transcripts. Set YOUTUBE_PROXY_URL in
    # .env; do not write it here, this file is in git and in the Docker image.
    PROXIES = {"http": _youtube_proxy, "https": _youtube_proxy} if _youtube_proxy else {}
