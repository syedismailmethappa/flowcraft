"""Centralized, cwd-independent environment loading for Django, Celery Worker, and Celery Beat.

Rules:
- Resolves `backend/.env` relative to this file (never relative to os.getcwd()).
- Preserves explicit OS environment variables (`override=False`).
- Never loads `backend/.env` when `DJANGO_SETTINGS_MODULE` is `config.settings.production`
  or when `FLOWCRAFT_SKIP_DOTENV=1` is set.
"""

from __future__ import annotations

import os
from pathlib import Path
from urllib.parse import urlparse

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
DOTENV_PATH = BACKEND_DIR / ".env"

_DOTENV_LOADED = False


def load_backend_env() -> bool:
    """Load `backend/.env` once without overriding existing OS environment variables."""
    global _DOTENV_LOADED
    if _DOTENV_LOADED:
        return True

    skip = os.getenv("FLOWCRAFT_SKIP_DOTENV", "").strip().lower() in {"1", "true", "yes", "on"}
    settings_mod = os.getenv("DJANGO_SETTINGS_MODULE", "").strip()
    if skip or settings_mod == "config.settings.production":
        _DOTENV_LOADED = True
        return False

    if DOTENV_PATH.is_file():
        load_dotenv(dotenv_path=DOTENV_PATH, override=False)
        _DOTENV_LOADED = True
        return True

    _DOTENV_LOADED = True
    return False


def validate_redis_url(url: str) -> bool:
    """Return True when `url` is a valid redis:// or rediss:// broker URL with a host."""
    raw = (url or "").strip()
    if not raw:
        return False
    parsed = urlparse(raw)
    return parsed.scheme in {"redis", "rediss"} and bool(parsed.hostname)


def resolve_execution_mode_and_broker(
    *,
    raw_mode: str,
    redis_url: str,
    default_mode: str = "sync",
) -> tuple[str, str, str]:
    """Validate execution mode and broker URL, failing closed when Celery lacks Redis.

    Returns (execution_mode, broker_url, result_backend).
    Raises RuntimeError / ImproperlyConfigured if EXECUTION_MODE=celery without a valid Redis URL.
    """
    mode = (raw_mode or default_mode).strip().lower()
    if mode not in {"sync", "celery"}:
        raise ValueError(
            f"Invalid EXECUTION_MODE={raw_mode!r}. Expected 'sync' or 'celery'."
        )

    cleaned_redis = (redis_url or "").strip()
    if mode == "celery":
        if not cleaned_redis:
            raise ValueError(
                "EXECUTION_MODE=celery requires REDIS_URL to be set in backend/.env or the OS environment. "
                "Refusing to fall back to the in-memory broker. Set EXECUTION_MODE=sync to run without Redis."
            )
        if not validate_redis_url(cleaned_redis):
            raise ValueError(
                "EXECUTION_MODE=celery requires a valid redis:// or rediss:// REDIS_URL with a hostname."
            )
        return mode, cleaned_redis, cleaned_redis

    # Sync mode runs tasks eagerly in-process and never requires Redis.
    return mode, (cleaned_redis if validate_redis_url(cleaned_redis) else "memory://"), (
        cleaned_redis if validate_redis_url(cleaned_redis) else "cache+memory://"
    )
