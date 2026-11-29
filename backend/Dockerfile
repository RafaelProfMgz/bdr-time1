# syntax=docker/dockerfile:1

FROM cgr.dev/chainguard/minio-client@sha256:fb4aa7b83201397efcee6753428b18c680b8853ee5d9f2e6eb658bc2a1a113c4 AS minio-client
FROM alpine:3.22 AS minio-init
COPY --from=minio-client /usr/bin/mc /usr/bin/mc

# ---------- build: instala dependências num .venv ----------
FROM python:3.12-slim AS build
COPY --from=ghcr.io/astral-sh/uv:0.13 /uv /usr/local/bin/uv

ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    UV_PYTHON_DOWNLOADS=never

WORKDIR /app
COPY pyproject.toml uv.lock ./
RUN --mount=type=cache,target=/root/.cache/uv \
    uv sync --frozen --no-dev --no-install-project

# ---------- runtime: só o .venv e o código ----------
FROM python:3.12-slim AS runtime

ENV PATH="/app/.venv/bin:$PATH" \
    PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    HF_HOME=/var/cache/whisper/huggingface

RUN groupadd --system --gid 10001 app \
    && useradd --system --uid 10001 --gid app --no-create-home appuser \
    && install -d -o 10001 -g 10001 /var/cache/whisper

WORKDIR /app
COPY --from=build /app/.venv /app/.venv
COPY alembic.ini ./
COPY migrations ./migrations
COPY app ./app

USER 10001:10001
EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=20s --retries=3 \
    CMD ["python", "-c", "import urllib.request,sys; sys.exit(0 if urllib.request.urlopen('http://127.0.0.1:8000/health', timeout=3).status == 200 else 1)"]

# Padrão: API. Worker: "python -m app.worker". Migração: "alembic upgrade head".
CMD ["uvicorn", "app.main:app", "--host", "0.0.0.0", "--port", "8000", "--proxy-headers", "--forwarded-allow-ips", "*"]
