# Environment Variables Reference

## How Environment Variables Are Loaded

- **Local Development (`config.settings.local`):** `backend/config/env.py` loads `backend/.env` automatically from any working directory while keeping OS environment variables authoritative (`override=False`).
- **Production (`config.settings.production` on Oracle Cloud):** `FLOWCRAFT_SKIP_DOTENV=1` and `config.settings.production` skip reading `.env` files inside the container. Docker Compose explicitly passes variables from `.env.production` into each container.
- **Strict Broker Validation:** When `EXECUTION_MODE=celery`, a valid `REDIS_URL` (`redis://` or `rediss://`) is strictly required. FlowCraft never silently falls back to `memory://`.

## Frontend (Repository Root `.env` / Docker Build Args)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_ORIGIN` | Optional | Same-origin in prod, `http://127.0.0.1:8000` in dev | Base URL of the Django backend (no trailing slash). Left empty in `docker-compose.prod.yml` so Nginx serves frontend, API, and WebSockets on the same origin. |
| `VITE_WS_ORIGIN` | Optional | Derived from `VITE_API_ORIGIN` / `window.location.origin` | WebSocket origin (e.g., `wss://flowcraft.example.com`). |

## Backend (`backend/.env` local / `.env.production` on Oracle Cloud)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DJANGO_SETTINGS_MODULE` | Yes | `config.settings.local` | `config.settings.local`, `config.settings.production`, or `config.settings.testing` |
| `DJANGO_DEBUG` | No | `True` (local) / `False` (prod) | Never enable in production |
| `DJANGO_SECRET_KEY` | Yes | Generated via script | Django signing key. Production refuses to boot if empty |
| `FIELD_ENCRYPTION_KEY` | Yes | Generated via script | Fernet key (32-byte URL-safe base64) encrypting Credentials Vault payloads and webhook secrets. **Never rotate casually once data exists.** |
| `DJANGO_ALLOWED_HOSTS` | Yes | `localhost,127.0.0.1` | Comma-separated hostnames or server IP (no protocol or port) |
| `FRONTEND_URL` | Yes | `http://localhost:3000` | Public URL of the frontend |
| `CORS_ALLOWED_ORIGINS` | Yes | localhost origins | Comma-separated allowed CORS origins |
| `CSRF_TRUSTED_ORIGINS` | Yes | localhost origins | Comma-separated trusted CSRF origins |
| `SECURE_SSL_REDIRECT` | Prod | `False` (Stage A) / `True` (Stage B) | Redirect HTTP to HTTPS behind Nginx |
| `COOKIE_SECURE` | Prod | Follows `SECURE_SSL_REDIRECT` | Mark session and CSRF cookies `Secure` |
| `POSTGRES_DB` | Prod | `flowcraft` | PostgreSQL database name inside Docker Compose |
| `POSTGRES_USER` | Prod | `flowcraft` | PostgreSQL username inside Docker Compose |
| `POSTGRES_PASSWORD` | Prod | Generated via script | URL-safe PostgreSQL password (must match `DATABASE_URL`) |
| `DATABASE_URL` | Prod | *(empty -> SQLite in local)* | PostgreSQL connection URL (`postgresql://...@postgres:5432/flowcraft`). Production rejects SQLite |
| `DB_SSL_REQUIRE` | Prod | `False` | `False` on private same-host Docker network; `True` for external managed TLS PostgreSQL |
| `REDIS_PASSWORD` | Prod | Generated via script | Redis authentication password (must match `REDIS_URL` if set) |
| `REDIS_URL` | Celery | *(empty)* | Required when `EXECUTION_MODE=celery` (`redis://` or `rediss://`) |
| `REDIS_MAXMEMORY` | Prod | `256mb` | Redis memory cap (`noeviction` policy preserves queued tasks) |
| `EXECUTION_MODE` | Yes | `sync` (local) / `celery` (prod) | `sync` (no Redis; cron disabled) or `celery` (async worker + Beat) |
| `TIME_ZONE` | No | `Asia/Kolkata` | Django & Celery timezone (validated IANA name) |
| `UVICORN_WORKERS` | Prod | `2` | ASGI worker count (tune to VM RAM/CPU) |
| `CELERY_WORKER_CONCURRENCY` | Prod | `2` | Celery worker concurrency |
| `HTTP_DEV_ALLOWLIST` | No | *(empty)* | Optional comma-separated hostnames allowed by SSRF guard during local testing |
| `MAX_WORKFLOW_NODES` | No | `100` | Hard node limit per workflow |
| `MAX_PAYLOAD_BYTES` | No | `1048576` | 1 MB payload size guard (also enforced on webhook bodies) |
| `MAX_EXECUTION_TIMEOUT_SECONDS` | No | `120` | Max execution timeout |
| `GEMINI_API_KEY` | Optional | *(empty)* | Server-side Google Gemini API key (never exposed to browser) |
| `GEMINI_DEFAULT_MODEL` | No | `gemini-3.5-flash-lite` | Default Gemini model ID used when node model is empty |
| `GOOGLE_GMAIL_CLIENT_ID` | Optional | *(empty)* | Gmail OAuth2 Client ID |
| `GOOGLE_GMAIL_CLIENT_SECRET` | Optional | *(empty)* | Gmail OAuth2 Client Secret |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Optional | *(empty)* | Gmail OAuth2 Refresh Token (`gmail.send` scope) |
| `DEFAULT_FROM_EMAIL` | No | `noreply@flowcraft.local` | Sender address for Django/console email notifications |
| `ENV_CREDENTIAL_ALLOWED_EMAILS` | No | *(empty)* | Comma-separated emails permitted to use shared backend `.env` Gemini/Gmail credentials |
| `ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV` | No | `False` | Always `False` in production |
| `DJANGO_LOG_LEVEL` | No | `INFO` | Logging verbosity |
| `FLOWCRAFT_SKIP_DOTENV` | No | *(unset)* | Set to `1` to bypass reading `backend/.env` |
