# FlowCraft AI

**Connect anything. Automate everything.**

FlowCraft AI is a visual AI workflow automation platform built with a **React 19 + TypeScript + Vite + React Flow (`@xyflow/react`)** frontend and a **Python 3.12+ + Django 5.2 LTS + DRF + Channels + Celery** backend.

## Repository Layout

- `/` — Frontend React SPA (intentionally kept at repository root for Vite dev/build tooling).
- `/backend/` — Django 5.2 LTS API, split settings (`base`, `local`, `production`, `testing`), permanent `backend/.env` loader (`config/env.py`), Channels ASGI app, Celery worker & Beat tasks, 34-node Python DAG execution engine, and pytest suite.
- `/scripts/` — Windows PowerShell 5.1+ setup, startup (`start-all.ps1`, `stop-all.ps1`, `check-health.ps1`), secret generation, and test scripts.
- `/docs/` — Setup, environment variables, Render deployment, Gemini, Gmail OAuth2, testing, and troubleshooting guides.
- `/render.yaml` — Free-tier Render Blueprint (`flowcraft-web`, `flowcraft-api`, `flowcraft-db`).

## Quick Start (Windows 11)

First-time setup:
```powershell
.\scripts\setup-windows.ps1
```

**Option A — Sync Mode (Zero extra services, SQLite):**
```powershell
.\scripts\start-all.ps1 -Mode sync
```

**Option B — Celery Mode (Windows 11 + Ubuntu WSL2 with Redis, Worker & Beat):**
```powershell
.\scripts\start-all.ps1 -Mode celery
```

Check health or stop managed services:
```powershell
.\scripts\check-health.ps1
.\scripts\stop-all.ps1
```

Or run manually in separate terminals:
```powershell
.\scripts\start-backend.ps1
.\scripts\start-frontend.ps1
# Optional (when EXECUTION_MODE=celery and Redis is running):
.\scripts\start-worker.ps1
.\scripts\start-scheduler.ps1
```

## Execution Modes

- `EXECUTION_MODE=sync` (default local & free-tier Render): Workflows run synchronously inside the Django request cycle. No Redis or Celery worker required. Cron schedules are disabled in sync mode.
- `EXECUTION_MODE=celery` (recommended with WSL2/Redis/paid Render): Dispatches async executions and cron schedules via Redis + Celery worker + Celery Beat. Django and Celery **refuse to fall back to `memory://`** when `EXECUTION_MODE=celery` lacks a valid `redis://` or `rediss://` `REDIS_URL`.

## Key Capabilities & Hardening

- **34 visual workflow nodes** and **12 starter workflow templates** (`python manage.py seed_templates`).
- **Permanent cwd-independent `backend/.env` loading** across Django (`manage.py`, `asgi.py`, `wsgi.py`), Celery Worker, and Celery Beat (OS env vars always win; skipped in production).
- **Execution authorization & reliability:** Persists `initiated_by`/`actor_type`, re-validates active workspace membership inside Celery workers, enqueues via `transaction.on_commit`, claims executions atomically to prevent duplicate runs, tracks live `running` node status, supports safe cancellation, and recovers stale runs.
- **Strict Gmail & email validation:** Static and runtime validation rejects empty addresses, unresolved `{{...}}` templates, multiple recipients, malformed emails, and CR/LF header injection; marks auth/header errors non-retryable without exposing OAuth tokens.
- **Hardened inbound webhooks:** Constant-time HMAC-SHA256 verification on raw request bodies (`sha256=` prefix supported), optional `X-FlowCraft-Timestamp` replay protection, secret rotation with a 1-hour grace window, payload size limits, rate limits, workspace isolation, and redacted logs.
- **Resilient schedules & Gemini nodes:** 5-part cron + IANA timezone validation (including `Asia/Kolkata`), atomic slot claiming, `skip`/`run_once` missed-run policies, model label/value separation, bounded HTTP timeouts, and non-retryable HTTP 429 quota errors.
- **Health & diagnostics:** `GET /api/health/` reports database engine, execution mode, Redis configured/connected status, Gemini/Gmail flags, version, and timezone. Authenticated `GET /api/v1/system/diagnostics/` reports Celery worker and scheduler status.

## Documentation

- [Windows 11 + WSL2 Setup Guide](docs/SETUP_WINDOWS.md)
- [Environment Variables Reference](docs/ENVIRONMENT_VARIABLES.md)
- [Render Free-Tier Deployment Guide](docs/RENDER_DEPLOYMENT.md)
- [Google Gemini API Setup](docs/GEMINI_SETUP.md)
- [Gmail API OAuth2 Setup](docs/GMAIL_SETUP.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Important Notes

- Never commit `backend/.env`, `db.sqlite3`, `*.backup*` files, `.flowcraft-pids/`, OAuth JSON exports, or `node_modules/`.
- Always preserve `FIELD_ENCRYPTION_KEY` once credentials are stored in the database.
