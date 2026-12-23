# FlowCraft AI

**Connect anything. Automate everything.**

FlowCraft AI is a visual AI workflow automation platform built with a **React 19 + TypeScript + Vite + React Flow (`@xyflow/react`)** frontend and a **Python 3.12 + Django 5.2 LTS + DRF + Channels + Celery** backend.

## Repository Layout

- `/` — Frontend React SPA (intentionally kept at repository root for smooth Vite dev/build tooling and AI Studio compatibility).
- `/backend/` — Django 5.2 LTS API, split settings (`base`, `local`, `production`, `testing`), Channels ASGI app, Celery tasks, 34-node Python DAG execution engine, and pytest suite.
- `/scripts/` — Idempotent Windows 11 PowerShell setup, secret generation, startup, and test scripts.
- `/docs/` — Complete setup, Render deployment, Gemini, Gmail OAuth2, environment variables, testing, and troubleshooting guides.
- `/render.yaml` — Free-tier Render Blueprint (`flowcraft-web`, `flowcraft-api`, `flowcraft-db`).
- `/docker-compose.yml` — Optional full local stack with PostgreSQL 16, Redis 7, Django ASGI (`uvicorn`), Celery worker, and Celery Beat.

## Quick Start (Windows 11, Zero Cost)

```powershell
.\scripts\setup-windows.ps1
```

Then open two PowerShell terminals:

```powershell
# Terminal 1 — Django Backend (http://127.0.0.1:8000)
.\scripts\start-backend.ps1

# Terminal 2 — React Frontend (http://localhost:3000)
.\scripts\start-frontend.ps1
```

Core workflows (including Manual Trigger, Set Data, Text Formatter, Code/Expression, Conditional Branch, Console Email, and Inbound Webhooks) work locally with **SQLite + `EXECUTION_MODE=sync`** and zero paid API keys.

## Execution Modes

- `EXECUTION_MODE=sync` (default local & free-tier Render): Workflows run synchronously inside the Django request cycle. No Redis or Celery worker required. Cron schedules are saved disabled and cannot be enabled until Celery is active.
- `EXECUTION_MODE=celery` (optional local/Docker/paid Render): Dispatches async executions and cron schedules via Redis + Celery worker + Celery Beat.

## Key Capabilities

- **34 visual workflow nodes** across triggers, Gemini AI, logic, data transformation, communication, HTTP (SSRF-protected), and utilities.
- **12 starter workflow templates** seeded via `python manage.py seed_templates`.
- **Workspace isolation & JWT auth** with in-memory access tokens on the frontend and Fernet-encrypted credentials vault on the backend.
- **Real Test Connection checks** for Google Gemini API and Gmail OAuth2 (zero email sending, zero secret leaks).
- **Upgraded health check** at `GET /api/health/` returning real database connectivity (HTTP 503 when unavailable), execution mode, and boolean integration flags without exposing secrets.

## Documentation

- [Windows 11 Setup Guide](docs/SETUP_WINDOWS.md)
- [Render Free-Tier Deployment Guide](docs/RENDER_DEPLOYMENT.md)
- [Google Gemini API Setup](docs/GEMINI_SETUP.md)
- [Gmail API OAuth2 Setup](docs/GMAIL_SETUP.md)
- [Environment Variables Reference](docs/ENVIRONMENT_VARIABLES.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Important Notes

- Do **not** commit `backend/.env`, `db.sqlite3`, OAuth JSON exports, or `node_modules/`.
- Generate and commit Django migration files from your local Python environment before deploying to Render (`python manage.py makemigrations`).
- Always preserve `FIELD_ENCRYPTION_KEY` once credentials are stored in the database; rotating it without re-encryption makes existing encrypted credentials unreadable.
