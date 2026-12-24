# Multi-stage production image compatible with both ARM64 (Oracle Ampere A1) and AMD64.
FROM python:3.12-slim AS builder

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PIP_NO_CACHE_DIR=1 \
    PIP_DISABLE_PIP_VERSION_CHECK=1

WORKDIR /build

RUN apt-get update \
    && apt-get install -y --no-install-recommends gcc libpq-dev \
    && rm -rf /var/lib/apt/lists/*

RUN python -m venv /opt/venv
ENV PATH="/opt/venv/bin:$PATH"

COPY requirements.txt .
RUN pip install --upgrade pip \
    && pip install -r requirements.txt

FROM python:3.12-slim AS runtime

ENV PYTHONDONTWRITEBYTECODE=1 \
    PYTHONUNBUFFERED=1 \
    PATH="/opt/venv/bin:$PATH" \
    DJANGO_SETTINGS_MODULE=config.settings.production \
    FLOWCRAFT_SKIP_DOTENV=1 \
    PORT=8000 \
    UVICORN_WORKERS=2

WORKDIR /app

# Runtime-only shared library for PostgreSQL (no compiler in production image)
RUN apt-get update \
    && apt-get install -y --no-install-recommends libpq5 tzdata \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system --gid 10001 flowcraft \
    && useradd --system --uid 10001 --gid flowcraft --create-home --home-dir /home/flowcraft flowcraft

COPY --from=builder /opt/venv /opt/venv
COPY --chown=flowcraft:flowcraft . /app

RUN sed -i 's/\r$//' /app/start-render.sh \
    && chmod 755 /app/start-render.sh \
    && mkdir -p /app/staticfiles /app/media /app/celerybeat \
    && chown -R flowcraft:flowcraft /app/staticfiles /app/media /app/celerybeat

USER flowcraft

EXPOSE 8000

HEALTHCHECK --interval=30s --timeout=5s --start-period=25s --retries=3 \
    CMD python -c "import os, urllib.request, sys; port = os.getenv('PORT', '8000'); sys.exit(0 if urllib.request.urlopen(f'http://127.0.0.1:{port}/api/health/', timeout=4).status == 200 else 1)"

CMD ["sh", "-c", "exec python -m uvicorn config.asgi:application --host 0.0.0.0 --port ${PORT:-8000} --workers ${UVICORN_WORKERS:-2} --proxy-headers --forwarded-allow-ips='*' --timeout-keep-alive 30 --timeout-graceful-shutdown 20"]
