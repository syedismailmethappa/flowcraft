# Environment Variables Reference

## Frontend (Repository Root `.env` / Render `flowcraft-web`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `VITE_API_ORIGIN` | Production | `http://127.0.0.1:8000` | Base URL of the Django backend (no trailing slash). Must start with `VITE_`. |

## Backend (`backend/.env` / Render `flowcraft-api`)

| Variable | Required | Default | Description |
|---|---|---|---|
| `DJANGO_SETTINGS_MODULE` | Yes | `config.settings.local` | `config.settings.local`, `config.settings.production`, or `config.settings.testing` |
| `DJANGO_DEBUG` | No | `True` (local) / `False` (prod) | Never enable in production |
| `DJANGO_SECRET_KEY` | Yes | generated locally / Render | Django signing key. Production refuses to boot if missing or weak |
| `FIELD_ENCRYPTION_KEY` | Yes | generated locally | Fernet key (base64 32-byte key) for encrypting Credentials Vault payloads. **Never rotate casually once credentials exist.** |
| `DJANGO_ALLOWED_HOSTS` | Yes | `localhost,127.0.0.1` | Comma-separated hostnames. Render's `RENDER_EXTERNAL_HOSTNAME` is added automatically in prod |
| `DATABASE_URL` | Prod | *(empty -> SQLite in local)* | PostgreSQL URL. Production requires PostgreSQL (`postgres://...`) |
| `DB_SSL_REQUIRE` | Prod | `False` (local) / `True` (prod) | Enforce SSL on PostgreSQL (`False` inside local Docker Compose) |
| `SECURE_SSL_REDIRECT` | Prod | `False` (local) / `True` (prod) | Redirect HTTP to HTTPS behind proxy (`False` inside local Docker Compose) |
| `FRONTEND_URL` | Yes | `http://localhost:3000` | Public URL of the frontend |
| `CORS_ALLOWED_ORIGINS` | Yes | localhost origins | Comma-separated allowed CORS origins |
| `CSRF_TRUSTED_ORIGINS` | Yes | localhost origins | Comma-separated trusted CSRF origins |
| `EXECUTION_MODE` | Yes | `sync` | `sync` (free/no Redis) or `celery` (requires Redis + worker + Beat) |
| `TIME_ZONE` | No | `Asia/Kolkata` | Django & Celery timezone |
| `REDIS_URL` | Celery only | *(empty)* | Redis URL for Celery broker/result backend and Channels layer |
| `HTTP_DEV_ALLOWLIST` | No | *(empty)* | Optional comma-separated hostnames allowed by SSRF guard during local testing |
| `MAX_WORKFLOW_NODES` | No | `100` | Hard node limit per workflow |
| `MAX_PAYLOAD_BYTES` | No | `1048576` | 1 MB payload size guard |
| `MAX_EXECUTION_TIMEOUT_SECONDS` | No | `120` | Max execution timeout |
| `GEMINI_API_KEY` | Optional | *(empty)* | Server-side Google Gemini API key |
| `GEMINI_DEFAULT_MODEL` | No | `gemini-helium` | Default Gemini model used by AI nodes & Test Connection |
| `GOOGLE_GMAIL_CLIENT_ID` | Optional | *(empty)* | Gmail OAuth2 Client ID |
| `GOOGLE_GMAIL_CLIENT_SECRET` | Optional | *(empty)* | Gmail OAuth2 Client Secret |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Optional | *(empty)* | Gmail OAuth2 Refresh Token (`gmail.send` scope) |
| `DEFAULT_FROM_EMAIL` | No | `noreply@flowcraft.local` | Sender address for Django email notifications |
| `DJANGO_LOG_LEVEL` | No | `INFO` | Logging verbosity |
