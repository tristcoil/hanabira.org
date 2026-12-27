# Base image (override with --build-arg).
ARG BASE_PYTHON_MOKURO=python:3.14-slim
FROM ${BASE_PYTHON_MOKURO}

WORKDIR /app

# libgl1 / libglib2 needed by opencv; git for the ndlocr-lite clone below
RUN apt-get update && apt-get install -y --no-install-recommends --no-install-suggests \
    gcc \
    g++ \
    curl \
    git \
    libglib2.0-0 \
    libgl1 \
    && rm -rf /var/lib/apt/lists/*

# NDLOCR-Lite (novel OCR engine, CC BY 4.0 © National Diet Library) - models
# ship inside the repo, pinned to the commit the eval harness validated
# (scripts/novel-ocr-eval, 0.00% CER baseline).
RUN git clone https://github.com/ndl-lab/ndlocr-lite /opt/ndlocr-lite \
    && cd /opt/ndlocr-lite \
    && git checkout 7fd36cd58df7df1270ac19c7231988a77ec980ab \
    && rm -rf .git resource ndlocr-lite-gui train
ENV NDLOCR_LITE_SRC=/opt/ndlocr-lite/src

ENV TRANSFORMERS_CACHE=/app/.cache/transformers
ENV HF_HOME=/app/.cache/huggingface
ENV PYTHONUNBUFFERED=1

# ── Heavy layer - cached as long as requirements.txt doesn't change ──────────
COPY requirements.txt .
RUN pip install --no-cache-dir -r requirements.txt

# Pre-download models at build time so first request is instant
RUN python -c "from mokuro.manga_page_ocr import MangaPageOcr; MangaPageOcr(force_cpu=True)"

# ── Light layer - only invalidated on app code changes ───────────────────────
COPY app.py novel_ocr.py ./

EXPOSE 5700

HEALTHCHECK --interval=60s --timeout=15s --start-period=300s --retries=2 \
    CMD curl -f http://localhost:5700/health || exit 1

# Single uvicorn worker - matches single-thread executor in app.py
CMD ["uvicorn", "app:app", "--host", "0.0.0.0", "--port", "5700", "--workers", "1", "--timeout-keep-alive", "120"]
