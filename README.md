# FlowCraft AI

**Connect anything. Automate everything.**

FlowCraft AI is a visual AI workflow automation platform built with a **React 19 + TypeScript + Vite + React Flow (`@xyflow/react`)** frontend and a **Python 3.12+ + Django 5.2 LTS + DRF + Channels + Celery** backend.

## Production Deployment Options

### Option 1: Zero-Cost Hybrid Cloud (Cloudflare Workers / Pages + Render Free + Neon + cron-job.org)
Deploy the React SPA on **Cloudflare Workers Static Assets** (via `wrangler.jsonc`, or **Cloudflare Pages**), the Django backend on a **Render Free Web Service** (`render.yaml`, `EXECUTION_MODE=sync`, `SCHEDULER_MODE=external`), PostgreSQL on **Neon Free** (SSL pooled + direct migration URLs), and scheduled workflows via **cron-job.org** (`POST /api/v1/schedules/external-dispatch/`). No Redis, paid workers, or credit-card-gated VPS required.
- See **[Zero-Cost Hybrid Cloud Deployment Guide](docs/HYBRID_CLOUD_DEPLOYMENT.md)** *(includes `render.yaml`, `wrangler.jsonc`, `public/_headers`, `.env.hybrid.example`, and honest free-tier limits)*.

### Option 2: Railway (Free-Credit Option for Sync or Multi-Service Celery Mode)
Deploy separate `frontend`, `backend`, `postgres` (plus optional `redis`, `celery-worker`, and `celery-beat`) services with Railway-managed HTTPS and dynamic `$PORT` binding using the existing Dockerfiles and configs under `/railway/`.
- See **[Railway Deployment Guide](docs/RAILWAY_DEPLOYMENT.md)** *(includes honest free-credit usage estimates and 3-service sync vs. 6-service Celery limits)*.

### Option 3: Oracle Cloud / Any Ubuntu VPS (Docker Compose + Nginx)
FlowCraft AI deploys continuously on a single **Oracle Cloud Ubuntu Linux** Compute instance (ARM64 Ampere A1 preferred, AMD64 supported) using **Docker Compose v2**, **Nginx**, **PostgreSQL 16**, **Redis 7**, **Celery Worker**, **Celery Beat**, and **Let's Encrypt HTTPS**:

```bash
./scripts/oracle/install-docker.sh
./scripts/oracle/generate-secrets.sh
# Edit .env.production with your server IP or domain and optional Gemini/Gmail keys
./scripts/oracle/deploy.sh
```

See the complete step-by-step guide: **[Oracle Cloud Production Deployment Guide](docs/ORACLE_CLOUD_DEPLOYMENT.md)**.

## Repository Layout

- `/` — Frontend React SPA (kept at repository root for Vite dev/build tooling and Docker multi-stage build).
- `/wrangler.jsonc` & `/public/_headers` — Cloudflare Workers Static Assets SPA routing (`not_found_handling: "single-page-application"`) and security/cache headers.
- `/render.yaml` — Backend-only Render Free Web Service Blueprint (plus `.env.hybrid.example` at repository root).
- `/backend/` — Django 5.2 LTS API, split settings (`base`, `local`, `production`, `testing`), Channels ASGI app, Celery worker & Beat tasks, 34-node Python DAG execution engine, and pytest suite.
- `/railway/` — Railway Config-as-Code service files (`backend.toml`, `frontend.toml`, `celery-worker.toml`, `celery-beat.toml`), plus `.env.railway.example` at repository root.
- `/nginx/` — Production reverse proxy configs (`nginx.conf`, Stage A HTTP `conf.d/default.conf`, Stage B `https.conf.template`, and templated `frontend-spa.conf`).
- `/docker-compose.prod.yml` — Full production stack (`nginx`, `frontend`, `backend`, `migrate`, `celery-worker`, `celery-beat`, `postgres`, `redis`).
- `/docker-compose.yml` — Local Docker development stack.
- `/scripts/oracle/` — Ubuntu ARM64/AMD64 install, secret generation, deploy, update, backup, restore, health, and log scripts.
- `/scripts/` — Windows 11 + WSL2 PowerShell 5.1 development scripts (`setup-windows.ps1`, `start-all.ps1`, `stop-all.ps1`, `check-health.ps1`).
- `/docs/` — Hybrid Cloud, Railway, Oracle Cloud, Windows setup, environment variables, Gemini, Gmail OAuth2, testing, and troubleshooting guides.

## Local Development (Windows 11 + WSL2)

First-time setup:
```powershell
.\scripts\setup-windows.ps1
```

Start locally:
```powershell
# Sync mode (no Redis required, SQLite)
.\scripts\start-all.ps1 -Mode sync

# Celery mode (Ubuntu WSL2 Redis + Django + Worker + Beat + React)
.\scripts\start-all.ps1 -Mode celery
```

Check health or stop managed services:
```powershell
.\scripts\check-health.ps1
.\scripts\stop-all.ps1
```

## Execution Modes

- `EXECUTION_MODE=celery` (**production default on Oracle Cloud**): Async executions and continuous cron schedules (`Asia/Kolkata`) via Redis + Celery Worker + Celery Beat. Strictly requires a valid `redis://` or `rediss://` `REDIS_URL` (never falls back to `memory://`).
- `EXECUTION_MODE=sync` (optional local dev): Runs workflows synchronously inside Django requests without Redis. Cron schedules stay disabled in sync mode.

## Key Capabilities & Hardening

- **34 visual workflow nodes** and **12 starter workflow templates** (`python manage.py seed_templates`).
- **Same-origin production routing** through Nginx (React SPA, `/api/`, `/admin/`, `/ws/` WebSockets, `/static/`, `/media/`).
- **Execution authorization & reliability:** Persists `initiated_by`/`actor_type`, re-validates active workspace membership in Celery workers, enqueues via `transaction.on_commit`, claims executions atomically, supports safe cancellation, and recovers stale runs.
- **Strict Gmail & Gemini safeguards:** Single-address and header-injection validation, OAuth2 refresh-token support, `gemini-3.5-flash-lite` default model normalization, bounded HTTP timeouts, non-retryable HTTP `429`/auth errors, and restricted shared environment credential access.
- **Hardened inbound webhooks:** Raw-body HMAC-SHA256 verification (`sha256=` prefix supported) preserved verbatim by Nginx, optional `X-FlowCraft-Timestamp` replay protection, secret rotation grace window, and payload/rate limits.
- **Health & diagnostics:** `GET /api/health/` reports database engine, execution mode, Redis configured/connected status, Gemini/Gmail flags, version, and timezone. Authenticated `GET /api/v1/system/diagnostics/` reports Celery worker and scheduler heartbeat status.

## Documentation

- [Oracle Cloud Production Deployment Guide](docs/ORACLE_CLOUD_DEPLOYMENT.md)
- [Windows 11 + WSL2 Setup Guide](docs/SETUP_WINDOWS.md)
- [Environment Variables Reference](docs/ENVIRONMENT_VARIABLES.md)
- [Google Gemini API Setup](docs/GEMINI_SETUP.md)
- [Gmail API OAuth2 Setup](docs/GMAIL_SETUP.md)
- [Testing & Verification Guide](docs/TESTING.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)

## Important Notes

- Never commit `.env`, `.env.production`, `db.sqlite3`, `*.backup*`, `backups/`, SSH keys, TLS private keys, OAuth JSON exports, or `node_modules/`.
- Always preserve `FIELD_ENCRYPTION_KEY` once credentials or webhook secrets are stored in the database.
