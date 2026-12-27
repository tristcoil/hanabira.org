import asyncio
import base64
import io
import os
import tempfile
import time
import threading
import traceback
from concurrent.futures import ThreadPoolExecutor
from contextlib import asynccontextmanager
from pathlib import Path

# Pin model cache to .cache/ next to this file - must be set before any HF imports
_CACHE_DIR = Path(__file__).parent / ".cache"
_CACHE_DIR.mkdir(exist_ok=True)
os.environ.setdefault("HF_HOME", str(_CACHE_DIR / "huggingface"))
os.environ.setdefault("TRANSFORMERS_CACHE", str(_CACHE_DIR / "transformers"))
# Go offline only if models are already cached - allows first-run download
_model_cache = _CACHE_DIR / "huggingface" / "hub" / "models--kha-white--manga-ocr-base"
if _model_cache.exists():
    os.environ.setdefault("HF_HUB_OFFLINE", "1")

import logging

from fastapi import FastAPI, HTTPException, Request
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel
from starlette.middleware.base import BaseHTTPMiddleware
from starlette.responses import Response

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")
log = logging.getLogger(__name__)

# ── Global request stats (thread-safe) ───────────────────────────────────────
_stats_lock = threading.Lock()
_stats = {
    "requests_total": 0,
    "requests_ok": 0,
    "requests_error": 0,
    "ocr_pages_total": 0,
    "ocr_pages_error": 0,
    "ocr_total_ms": 0.0,
    "startup_time": time.time(),
}


def _inc(**kwargs):
    with _stats_lock:
        for k, v in kwargs.items():
            _stats[k] = _stats.get(k, 0) + v


# MangaPageOcr is not thread-safe - single worker queues requests naturally
_executor = ThreadPoolExecutor(max_workers=1)
_mokuro = None
_model_load_start: float = 0.0
_model_load_end: float = 0.0


def _load_model() -> None:
    global _mokuro, _model_load_start, _model_load_end
    _model_load_start = time.time()
    log.info("Loading MangaPageOcr model (force_cpu=True) …")
    from mokuro.manga_page_ocr import MangaPageOcr
    _mokuro = MangaPageOcr(force_cpu=True)
    _model_load_end = time.time()
    log.info("MangaPageOcr model loaded in %.1fs - ready to serve requests", _model_load_end - _model_load_start)


@asynccontextmanager
async def lifespan(app: FastAPI):
    log.info("=== Mokuro OCR service starting up ===")
    log.info("Cache dir: %s  |  HF_HUB_OFFLINE: %s", _CACHE_DIR, os.environ.get("HF_HUB_OFFLINE", "0"))
    loop = asyncio.get_event_loop()
    await loop.run_in_executor(_executor, _load_model)
    log.info("=== Startup complete - listening for requests ===")
    yield
    log.info("=== Mokuro OCR service shutting down ===")
    _executor.shutdown(wait=False)


app = FastAPI(title="Mokuro OCR Service", lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["POST", "GET", "OPTIONS"],
    allow_headers=["*"],
)


class _AccessLogMiddleware(BaseHTTPMiddleware):
    """Log every request with method, path, status, and duration."""
    async def dispatch(self, request: Request, call_next) -> Response:
        t0 = time.time()
        _inc(requests_total=1)
        client = request.client.host if request.client else "unknown"
        log.info("→ %s %s  client=%s", request.method, request.url.path, client)
        try:
            response = await call_next(request)
        except Exception as exc:
            _inc(requests_error=1)
            log.error("✗ %s %s  UNHANDLED ERROR: %s\n%s",
                      request.method, request.url.path, exc, traceback.format_exc())
            return Response("Internal Server Error", status_code=500)
        elapsed_ms = (time.time() - t0) * 1000
        status = response.status_code
        if status >= 500:
            _inc(requests_error=1)
            log.error("← %s %s  status=%d  %.0fms", request.method, request.url.path, status, elapsed_ms)
        elif status >= 400:
            log.warning("← %s %s  status=%d  %.0fms", request.method, request.url.path, status, elapsed_ms)
        else:
            _inc(requests_ok=1)
            log.info("← %s %s  status=%d  %.0fms", request.method, request.url.path, status, elapsed_ms)
        return response


app.add_middleware(_AccessLogMiddleware)


class OcrRequest(BaseModel):
    image_b64: str

def _to_native(v):
    """Convert numpy scalars to plain Python types for JSON serialization."""
    if hasattr(v, "item"):
        return v.item()
    return v


def _run_ocr(tmp_path: str) -> dict:
    t0 = time.time()
    result = _mokuro(tmp_path)
    elapsed_ms = (time.time() - t0) * 1000
    clean_blocks = [
        {
            "box": [_to_native(x) for x in blk.get("box", [])],
            "vertical": bool(blk.get("vertical", False)),
            "lines": [str(ln) if not isinstance(ln, str) else ln for ln in blk.get("lines", [])],
        }
        for blk in result.get("blocks", [])
    ]
    out = {
        "img_width": _to_native(result.get("img_width")),
        "img_height": _to_native(result.get("img_height")),
        "blocks": clean_blocks,
    }
    log.info("_run_ocr done  %.0fms  img=%dx%d  blocks=%d  lines=%d",
             elapsed_ms,
             out["img_width"] or 0, out["img_height"] or 0,
             len(clean_blocks),
             sum(len(b["lines"]) for b in clean_blocks))
    _inc(ocr_pages_total=1, ocr_total_ms=elapsed_ms)
    return out


def _queue_depth() -> str:
    """Best-effort queue depth - SimpleQueue has no qsize(), fall back to empty check."""
    try:
        wq = getattr(_executor, "_work_queue", None)
        if wq is None:
            return "?"
        if hasattr(wq, "qsize"):
            return str(wq.qsize())
        return "empty" if wq.empty() else "busy"
    except Exception:
        return "?"


@app.post("/v1/mokuro-ocr")
async def mokuro_ocr(req: OcrRequest):
    b64_len = len(req.image_b64)
    log.info("/v1/mokuro-ocr  b64_bytes=%d  model_loaded=%s  queue_depth=%s",
             b64_len, _mokuro is not None, _queue_depth())

    if _mokuro is None:
        log.error("/v1/mokuro-ocr called but model is not loaded yet")
        raise HTTPException(status_code=503, detail="Model not loaded yet - please retry in a moment")

    t_decode = time.time()
    try:
        tmp_path = _decode_and_save(req.image_b64)
    except Exception as exc:
        log.error("/v1/mokuro-ocr decode failed: %s", exc)
        raise HTTPException(status_code=400, detail=f"Invalid image: {exc}")
    log.info("/v1/mokuro-ocr  decode+save %.0fms  tmp=%s", (time.time() - t_decode) * 1000, tmp_path)

    try:
        loop = asyncio.get_running_loop()
        t_ocr = time.time()
        result = await loop.run_in_executor(_executor, _run_ocr, tmp_path)
        log.info("/v1/mokuro-ocr  total_ocr_wait=%.0fms  blocks=%d",
                 (time.time() - t_ocr) * 1000, len(result.get("blocks", [])))
        return result
    except HTTPException:
        raise
    except Exception as exc:
        _inc(ocr_pages_error=1)
        log.error("/v1/mokuro-ocr  OCR executor error: %s\n%s", exc, traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"OCR failed: {exc}")
    finally:
        try:
            os.unlink(tmp_path)
        except Exception:
            pass


def _decode_and_save(image_b64: str) -> str:
    """Decode a base64 image, save to a temp file, return the path."""
    from PIL import Image as PILImage
    t0 = time.time()
    img_bytes = base64.b64decode(image_b64)
    image = PILImage.open(io.BytesIO(img_bytes)).convert("RGB")
    log.info("_decode_and_save  raw_bytes=%d  size=%dx%d  decode_ms=%.0f",
             len(img_bytes), image.width, image.height, (time.time() - t0) * 1000)
    with tempfile.NamedTemporaryFile(suffix=".png", delete=False) as f:
        image.save(f, format="PNG")
        return f.name


# ── Novel OCR (NDLOCR-Lite full-page vertical/horizontal text) ───────────────

import novel_ocr as _novel_ocr

_novel_lock = asyncio.Lock()


def _run_novel_ocr(image_b64: str) -> dict:
    import numpy as np
    from PIL import Image as PILImage
    img_bytes = base64.b64decode(image_b64)
    image = PILImage.open(io.BytesIO(img_bytes)).convert("RGB")
    result = _novel_ocr.get_engine().ocr(np.array(image))
    _inc(novel_pages_total=1, novel_total_ms=float(result.get("elapsed_ms", 0)))
    return result


@app.post("/v1/novel-ocr")
async def novel_ocr_endpoint(req: OcrRequest):
    log.info("/v1/novel-ocr  b64_bytes=%d  engine_loaded=%s  queue_depth=%s",
             len(req.image_b64), _novel_ocr._engine is not None, _queue_depth())
    loop = asyncio.get_running_loop()
    async with _novel_lock:
        if _novel_ocr._engine is None:
            try:
                log.info("/v1/novel-ocr  loading NDLOCR-Lite engine on demand …")
                await loop.run_in_executor(_executor, _novel_ocr.get_engine)
            except Exception as exc:
                log.error("/v1/novel-ocr  engine load failed: %s\n%s", exc, traceback.format_exc())
                raise HTTPException(status_code=500, detail=f"Novel OCR engine load failed: {exc}")
    try:
        t0 = time.time()
        result = await loop.run_in_executor(_executor, _run_novel_ocr, req.image_b64)
        log.info("/v1/novel-ocr done  %.0fms  lines=%d  chars=%d  rubi_dropped=%d",
                 (time.time() - t0) * 1000, result.get("line_count", 0),
                 len(result.get("text", "")), result.get("dropped_rubi_count", 0))
        return result
    except HTTPException:
        raise
    except Exception as exc:
        _inc(novel_pages_error=1)
        log.error("/v1/novel-ocr  error: %s\n%s", exc, traceback.format_exc())
        raise HTTPException(status_code=500, detail=f"Novel OCR failed: {exc}")


@app.get("/health")
async def health():
    queue_size = _queue_depth()
    status = {
        "status": "healthy" if _mokuro is not None else "loading",
        "model_loaded": _mokuro is not None,
        "novel_engine_loaded": _novel_ocr._engine is not None,
        "queue_size": queue_size,
    }
    log.debug("/health  %s", status)
    return status


@app.get("/stats")
async def stats():
    """Runtime request/OCR statistics for ops diagnostics."""
    with _stats_lock:
        s = dict(_stats)
    avg_ms = (s["ocr_total_ms"] / s["ocr_pages_total"]) if s["ocr_pages_total"] else 0
    queue_size = _queue_depth()
    return {
        "uptime_s": round(time.time() - s["startup_time"], 1),
        "model_loaded": _mokuro is not None,
        "model_load_s": round(_model_load_end - _model_load_start, 1) if _model_load_end else None,
        "requests_total": s["requests_total"],
        "requests_ok": s["requests_ok"],
        "requests_error": s["requests_error"],
        "ocr_pages_total": s["ocr_pages_total"],
        "ocr_pages_error": s["ocr_pages_error"],
        "ocr_avg_ms": round(avg_ms, 1),
        "queue_size": queue_size,
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run("app:app", host="0.0.0.0", port=5700, workers=1)
