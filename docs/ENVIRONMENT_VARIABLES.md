# Environment Variables Reference

## How `backend/.env` Is Loaded

`backend/config/env.py` loads `backend/.env` automatically using an absolute path derived from `__file__` (independent of your current working directory) for:
- `manage.py` (Django CLI & runserver)
- `config/asgi.py` and `config/wsgi.py`
- `config/celery.py` (Celery Worker & Celery Beat)

Rules:
- Existing OS environment variables always take precedence (`override=False`).
- Production (`DJANGO_SETTINGS_MODULE=config.settings.production`) skips reading `.env` so platform secrets (e.g., Render) are authoritative.
- Setting `FLOWCRAFT_SKIP_DOTENV=1` also disables `.env` loading (useful in tests).
- When `EXECUTION_MODE=celery`, a valid `REDIS_URL` (`redis://` or `rediss://`) is **strictly required**. FlowCraft never silently falls back to `memory://`.

## Frontend (Repository Root `.env` / Render `flowcraft-web`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_ORIGIN` | Production | `http://127.0.0.1:8000` | Base URL of the Django backend (no trailing slash). Must start with `VITE_`. |
| `VITE_WS_ORIGIN` | Optional | Derived from `VITE_API_ORIGIN` | WebSocket origin (e.g., `ws://127.0.0.1:8000`). |

## Backend (`backend/.env` / Render `flowcraft-api`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DJANGO_SETTINGS_MODULE` | Yes | `config.settings.local` | `config.settings.local`, `config.settings.production`, or `config.settings.testing` |
| `DJANGO_DEBUG` | No | `True` (local) / `False` (prod) | Never enable in production |
| `DJANGO_SECRET_KEY` | Yes | generated locally / Render | Django signing key. Production refuses to boot if missing or weak |
| `FIELD_ENCRYPTION_KEY` | Yes | generated locally | Fernet key (base64 32-byte key) for encrypting Credentials Vault payloads and webhook secrets. **Never rotate casually once data exists.** |
| `DJANGO_ALLOWED_HOSTS` | Yes | `localhost,127.0.0.1` | Comma-separated hostnames. Render's `RENDER_EXTERNAL_HOSTNAME` is added automatically in prod |
| `DATABASE_URL` | Prod | *(empty -> SQLite in local)* | PostgreSQL URL. Production requires PostgreSQL (`postgres://` or `postgresql://`) |
| `DB_SSL_REQUIRE` | Prod | `False` (local) / `True` (prod) | Enforce SSL on PostgreSQL |
| `SECURE_SSL_REDIRECT` | Prod | `False` (local) / `True` (prod) | Redirect HTTP to HTTPS behind proxy |
| `FRONTEND_URL` | Yes | `http://localhost:3000` | Public URL of the frontend |
| `CORS_ALLOWED_ORIGINS` | Yes | localhost origins | Comma-separated allowed CORS origins |
| `CSRF_TRUSTED_ORIGINS` | Yes | localhost origins | Comma-separated trusted CSRF origins |
| `EXECUTION_MODE` | Yes | `sync` | `sync` (no Redis; cron schedules disabled) or `celery` (requires valid `REDIS_URL`, worker & Beat) |
| `TIME_ZONE` | No | `Asia/Kolkata` | Django & Celery timezone (validated IANA name) |
| `REDIS_URL` | Celery only | *(empty)* | Required when `EXECUTION_MODE=celery` (`redis://` or `rediss://`). Used for Celery broker/result backend and health probes |
| `CELERY_TASK_TIME_LIMIT` | No | `180` | Hard task time limit in seconds |
| `CELERY_TASK_SOFT_TIME_LIMIT` | No | `150` | Soft task time limit in seconds (raises `SoftTimeLimitExceeded`) |
| `CELERY_RESULT_EXPIRES` | No | `3600` | Result TTL in seconds |
| `HTTP_DEV_ALLOWLIST` | No | *(empty)* | Optional comma-separated hostnames allowed by SSRF guard during local testing |
| `MAX_WORKFLOW_NODES` | No | `100` | Hard node limit per workflow |
| `MAX_PAYLOAD_BYTES` | No | `1048576` | 1 MB payload size guard (also enforced on webhook bodies) |
| `MAX_EXECUTION_TIMEOUT_SECONDS` | No | `120` | Max execution timeout |
| `GEMINI_API_KEY` | Optional | *(empty)* | Server-side Google Gemini API key (never exposed to frontend) |
| `GEMINI_DEFAULT_MODEL` | No | `gemini-3.5-flash-lite` | Default Gemini model ID used when node model is empty |
| `GOOGLE_GMAIL_CLIENT_ID` | Optional | *(empty)* | Gmail OAuth2 Client ID |
| `GOOGLE_GMAIL_CLIENT_SECRET` | Optional | *(empty)* | Gmail OAuth2 Client Secret |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Optional | *(empty)* | Gmail OAuth2 Refresh Token (`gmail.send` scope) |
| `DEFAULT_FROM_EMAIL` | No | `noreply@flowcraft.local` | Sender address for console/Django email notifications |
| `DJANGO_LOG_LEVEL` | No | `INFO` | Logging verbosity |
| `FLOWCRAFT_SKIP_DOTENV` | No | *(unset)* | Set to `1` to bypass reading `backend/.env` |
