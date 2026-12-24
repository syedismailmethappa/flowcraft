# Render Free-Tier Deployment Guide

Deploy FlowCraft AI on Render's free tier using the included `render.yaml` Blueprint.

## Blueprint Resources (3 Free Resources)

1. **`flowcraft-web`** (Static Site)
   - **`rootDir: .`** — **Important:** the Vite React frontend lives at repository root (not inside `/frontend/`).
   - Build command: `npm ci && npm run build`
   - Publish directory: `dist`
   - Rewrite rule: `/* -> /index.html` (required for React Router client-side routes)
2. **`flowcraft-api`** (Web Service, Python 3.12.9)
   - `rootDir: backend`
   - Build command: `./build.sh`
   - Start command: `python -m uvicorn config.asgi:application --host 0.0.0.0 --port "$PORT"`
   - Health check path: `/api/health/`
   - Settings module: `config.settings.production` (skips reading local `.env`)
   - Execution mode: `EXECUTION_MODE=sync`
3. **`flowcraft-db`** (PostgreSQL, Free Plan)
   - Connected automatically via `DATABASE_URL` with `DB_SSL_REQUIRE=True`.

> **Free-tier limitation:** The Blueprint intentionally omits Redis, Celery Worker, and Celery Beat. Manual and webhook-triggered workflows run synchronously inside the API request cycle. **Continuous scheduled workflows (`EXECUTION_MODE=celery`) require always-on services (Redis + Celery worker + Celery Beat).**

## Pre-Deployment Checklist

1. Run `.\scripts\setup-windows.ps1` (or `python manage.py makemigrations --check --dry-run`) locally so all migration files under `backend/apps/*/migrations/` are committed (including the `0002_*` execution, webhook, and schedule migrations).
2. Verify `backend/build.sh` is committed with executable permissions (`git update-index --chmod=+x backend/build.sh`).
3. Confirm `package-lock.json` and `backend/requirements.txt` are committed.
4. Push the repository to GitHub (never commit `backend/.env`, `db.sqlite3`, or `*.backup*` files).

## Deploy via Render Blueprint

1. In Render Dashboard, choose **New + -> Blueprint** and select your GitHub repository.
2. Render reads `render.yaml` and creates `flowcraft-db`, `flowcraft-api`, and `flowcraft-web`.
3. Fill in the `sync: false` environment variables:

### `flowcraft-api`
- `FIELD_ENCRYPTION_KEY`: Generate once locally via `python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"`. **Do not rotate casually** once credentials or webhook secrets are saved in PostgreSQL.
- `FRONTEND_URL`: `https://<your-flowcraft-web>.onrender.com`
- `CORS_ALLOWED_ORIGINS`: `https://<your-flowcraft-web>.onrender.com`
- `CSRF_TRUSTED_ORIGINS`: `https://<your-flowcraft-web>.onrender.com`
- `DJANGO_ALLOWED_HOSTS`: `<your-flowcraft-api>.onrender.com` *(Render also appends `RENDER_EXTERNAL_HOSTNAME` automatically in `production.py`.)*
- *(Optional)* `GEMINI_API_KEY`, `GEMINI_DEFAULT_MODEL`, `GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET`, `GOOGLE_GMAIL_REFRESH_TOKEN`

### `flowcraft-web`
- `VITE_API_ORIGIN`: `https://<your-flowcraft-api>.onrender.com` (no trailing slash)

4. Trigger a redeploy of `flowcraft-web` after setting `VITE_API_ORIGIN` so Vite embeds the production backend URL into the static bundle.

## Verify Deployment

- Backend health: `https://<your-flowcraft-api>.onrender.com/api/health/`
  - Expect HTTP `200`, `"status": "ok"`, `"database": "connected"`, `"database_engine": "postgresql"`, `"execution_mode": "sync"`, `"redis_configured": false`, `"redis_connected": false`.
- Authenticated diagnostics: `GET /api/v1/system/diagnostics/` (with Bearer JWT)
- Frontend UI: `https://<your-flowcraft-web>.onrender.com`
  - Sign up, log in, clone a template, execute Test 1 (zero-key workflow).

## Upgrading to Continuous Async & Scheduled Workflows

To enable `EXECUTION_MODE=celery` on Render:
1. Provision an always-on **Render Key Value / Redis** instance and set `REDIS_URL` on all backend services.
2. Add two background worker services (`rootDir: backend`, `DJANGO_SETTINGS_MODULE=config.settings.production`, `EXECUTION_MODE=celery`):
   - Worker: `celery -A config worker -l info`
   - Scheduler: `celery -A config beat -l info`
3. Set `EXECUTION_MODE=celery` on `flowcraft-api` and redeploy.
4. Note: `flowcraft-api` in `celery` mode will report `"status": "degraded"` on `/api/health/` if Redis is unreachable.
