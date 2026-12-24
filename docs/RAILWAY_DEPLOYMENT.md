# Railway Deployment Guide

Deploy **FlowCraft AI** on **Railway** using managed HTTPS, PostgreSQL, Redis, and your existing Dockerfiles (`backend/Dockerfile` and `Dockerfile.frontend`).

> **Important Note:** Your existing `docker-compose.prod.yml` and Oracle Cloud setup (`docs/ORACLE_CLOUD_DEPLOYMENT.md`, `scripts/oracle/*`) remain preserved as an alternative VPS deployment option. This guide covers Railway without changing your frontend design or automatically upgrading plans.

---

## 1. Honest Free-Tier & Credit Estimate (Read First)

Railway's published metered pricing is **$10 / GB-month RAM**, **$20 / vCPU-month CPU**, **$0.15 / GB-month volume storage**, and **$0.05 / GB egress**.

Railway's **Free Plan** ($0/month, no credit card required) includes:
- **$5/month usage credit** (non-rollover)
- **Hard limit of 3 services per project** (1 project max)
- **Up to 0.5 GB RAM and 1 vCPU per service**, 0.5 GB volume storage
- **Idle sleep:** Services sleep after ~5–10 minutes without traffic and wake on incoming HTTP requests

*(New accounts may first receive a one-time 30-day $5 trial grant with temporarily higher caps before dropping to the Free Plan.)*

### Estimated Continuous 24/7 Resource Usage (All 6 Services)

| Service | Typical RAM | Typical Avg CPU | Volume | Est. Cost / Month (24/7) | Fits Strict Free Plan? |
|---|---|---|---|---|---|
| `frontend` (Nginx SPA) | ~20–40 MB | ~0.005 vCPU | — | ~$0.30–$0.50 | Yes |
| `backend` (Django + Uvicorn, 1 worker) | ~180–280 MB | ~0.02 vCPU | — | ~$2.20–$3.20 | Yes |
| `postgres` (PostgreSQL 16) | ~120–220 MB | ~0.01 vCPU | 0.5 GB | ~$1.50–$2.50 | Yes |
| `redis` (Redis 7) | ~30–60 MB | ~0.005 vCPU | — | ~$0.40–$0.70 | **No** (exceeds 3-service cap) |
| `celery-worker` (1 concurrency) | ~160–240 MB | ~0.01 vCPU | — | ~$1.80–$2.60 | **No** (exceeds 3-service cap) |
| `celery-beat` (single replica) | ~100–160 MB | ~0.005 vCPU | 0.1 GB | ~$1.10–$1.75 | **No** (cap + sleeps when idle) |
| **Total (all 6 continuous)** | **~0.61–1.00 GB** | **~0.055 vCPU** | **~0.6 GB** | **~$7.30–$11.25 / mo** *(+ egress)* | **Exceeds $5 credit** |

### What Works on the Free Allowance vs. What Cannot Run Continuously
- **Fits Free Plan (3 services, `EXECUTION_MODE=sync`):** `frontend` + `backend` + `postgres`.
  - Works: Registration/login, visual workflow editor, manual executions, inbound HMAC webhooks, conditional branching, Gemini AI (`gemini-3.5-flash-lite`), Gmail OAuth2 delivery, encrypted credentials, and execution logs.
  - Note: First request after idle sleep may take a few seconds to wake.
- **Cannot run continuously on the Free Plan:**
  - `redis`, `celery-worker`, and `celery-beat` exceed the 3-service Free Plan cap.
  - Continuous cron schedules (`celery-beat`) cannot fire reliably when services sleep on idle.
  - Even on a 30-day $5 trial allowing >3 services temporarily, running all 6 services 24/7 will exhaust the $5 credit in roughly **13–20 days** (sooner under heavy traffic).
- **Never upgrade automatically:** Stay on `sync` mode (3 services) within your free credits, or move to a paid Hobby plan / Oracle Cloud / any VPS with `docker-compose.prod.yml` later when you need continuous 24/7 Celery scheduling.

---

## 2. Deployment Option A — Free-Plan Safe (3 Services, `EXECUTION_MODE=sync`)

### Step 1: Create Railway Project & Add PostgreSQL
1. Sign in to [railway.com](https://railway.com) and create a **New Project** (empty project or from GitHub repo).
2. Click **+ New -> Database -> Add PostgreSQL** (name the service **`Postgres`**).

### Step 2: Deploy `backend` (Django ASGI + WhiteNoise)
1. Click **+ New -> GitHub Repo** and select your FlowCraft AI repository.
2. Rename the service to **`backend`**.
3. Open **Settings**:
   - **Root Directory:** `backend`
   - **Config File Path:** `/railway/backend.toml` *(reuses `backend/Dockerfile`, runs `preDeployCommand` migrations/collectstatic/seed_templates, starts Uvicorn on `${PORT:-8000}`, checks `/api/health/`)*
   - **Networking -> Public Networking:** Click **Generate Domain** (creates `https://<backend-domain>.up.railway.app`).
4. Open **Variables** and add (generate keys locally using `python -c "import secrets; print(secrets.token_urlsafe(50))"` and `python -c "import base64, secrets; print(base64.urlsafe_b64encode(secrets.token_bytes(32)).decode())"`):
   ```env
   DJANGO_SETTINGS_MODULE=config.settings.production
   FLOWCRAFT_SKIP_DOTENV=1
   DJANGO_DEBUG=False
   DJANGO_SECRET_KEY=<generated-secret-key>
   FIELD_ENCRYPTION_KEY=<generated-fernet-key>
   DATABASE_URL=${{Postgres.DATABASE_URL}}
   EXECUTION_MODE=sync
   DJANGO_ALLOWED_HOSTS=${{backend.RAILWAY_PUBLIC_DOMAIN}}
   FRONTEND_URL=https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}
   CORS_ALLOWED_ORIGINS=https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}
   CSRF_TRUSTED_ORIGINS=https://${{frontend.RAILWAY_PUBLIC_DOMAIN}},https://${{backend.RAILWAY_PUBLIC_DOMAIN}}
   SECURE_SSL_REDIRECT=True
   COOKIE_SECURE=True
   TIME_ZONE=Asia/Kolkata
   UVICORN_WORKERS=1
   GEMINI_API_KEY=<your-gemini-key>
   GEMINI_DEFAULT_MODEL=gemini-3.5-flash-lite
   GOOGLE_GMAIL_CLIENT_ID=<your-client-id>
   GOOGLE_GMAIL_CLIENT_SECRET=<your-client-secret>
   GOOGLE_GMAIL_REFRESH_TOKEN=<your-refresh-token>
   ENV_CREDENTIAL_ALLOWED_EMAILS=<your-email@example.com>
   ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV=False
   ```
   *(If you haven't created `frontend` yet, temporarily omit `FRONTEND_URL`/`CORS_ALLOWED_ORIGINS` until Step 3, then add them and redeploy `backend`.)*
5. Trigger a deploy and wait for `/api/health/` to report HTTP `200`.

### Step 3: Deploy `frontend` (React + Vite SPA)
1. Click **+ New -> GitHub Repo** and select the same FlowCraft AI repository.
2. Rename the service to **`frontend`**.
3. Open **Settings**:
   - **Root Directory:** `/`
   - **Config File Path:** `/railway/frontend.toml` *(reuses `Dockerfile.frontend`, binds Nginx to Railway's dynamic `$PORT`, checks `/healthz`)*
   - **Networking -> Public Networking:** Click **Generate Domain** (creates `https://<frontend-domain>.up.railway.app`).
4. Open **Variables** (Railway passes matching `ARG` variables into `Dockerfile.frontend` at build time):
   ```env
   VITE_API_ORIGIN=https://${{backend.RAILWAY_PUBLIC_DOMAIN}}
   VITE_WS_ORIGIN=wss://${{backend.RAILWAY_PUBLIC_DOMAIN}}
   ```
5. Deploy `frontend`, then confirm `backend`'s `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` point to `https://${{frontend.RAILWAY_PUBLIC_DOMAIN}}` and redeploy `backend` if you changed them.

### Step 4: Create Your Admin / Superuser Account
Using the Railway CLI (optional) or the Railway service Shell:
```bash
railway run --service backend python manage.py createsuperuser
```

---

## 3. Deployment Option B — Full Async & Scheduled Mode (6 Services, `EXECUTION_MODE=celery`)

Use this only when your Railway plan supports **6 services and always-on credits** (or temporarily during a trial, keeping the cost estimate above in mind):

1. **Add Redis:** **+ New -> Database -> Add Redis** (name it **`Redis`**).
2. **Switch `backend` to Celery mode:**
   - Set `EXECUTION_MODE=celery`
   - Set `REDIS_URL=${{Redis.REDIS_URL}}` (or `${{Redis.REDIS_PRIVATE_URL}}`)
   - Redeploy `backend`.
3. **Add `celery-worker`:**
   - **+ New -> GitHub Repo** -> same repo, rename to **`celery-worker`**.
   - **Root Directory:** `backend`
   - **Config File Path:** `/railway/celery-worker.toml`
   - **Public Domain:** Leave **disabled** (worker needs no public port).
   - Copy all DB, Redis, secrets, timezone, Gemini, Gmail, and `ENV_CREDENTIAL_ALLOWED_EMAILS` variables from `backend` (`EXECUTION_MODE=celery`, `CELERY_WORKER_CONCURRENCY=1`).
4. **Add `celery-beat`:**
   - **+ New -> GitHub Repo** -> same repo, rename to **`celery-beat`**.
   - **Root Directory:** `backend`
   - **Config File Path:** `/railway/celery-beat.toml`
   - **Public Domain:** Leave **disabled**.
   - **Replicas:** Keep strictly **`1`** to avoid duplicate cron executions.
   - **Volume:** Attach a small persistent Volume mounted at **`/app/celerybeat`** so schedule state persists across deploys.
   - Copy all DB, Redis, secrets, and timezone variables from `backend` (`EXECUTION_MODE=celery`).

> **PostgreSQL SSL Note:** `backend/config/settings/production.py` automatically sets `DB_SSL_REQUIRE=False` for Railway's private `*.railway.internal` hostnames and `DB_SSL_REQUIRE=True` for public proxy/external hostnames (`*.proxy.rlwy.net`). You can override `DB_SSL_REQUIRE` explicitly anytime.

---

## 4. Verification & Smoke-Test Checklist

1. **Backend health:** Open `https://<backend-domain>.up.railway.app/api/health/`
   - Expect HTTP `200`, `"status": "ok"`, `"database_engine": "postgresql"`, `"execution_mode": "sync"` (or `"celery"` with `"redis_connected": true`), and zero secrets.
2. **Authenticated diagnostics:** `GET /api/v1/system/diagnostics/` with Bearer JWT (`401` when unauthenticated; shows worker & Beat heartbeat in Celery mode).
3. **Frontend & Auth:** Open `https://<frontend-domain>.up.railway.app`, sign in, and confirm `Secure`/`HttpOnly`/`SameSite=Lax` cookies.
4. **WebSockets:** Run a workflow in Celery mode and verify live updates connect over `wss://<backend-domain>.up.railway.app/ws/executions/<uuid>/`.
5. **Webhooks:** POST with HMAC-SHA256 `X-FlowCraft-Signature` to `https://<backend-domain>.up.railway.app/api/v1/webhooks/wh_.../`.
6. **Gemini & Gmail:** Confirm `gemini-3.5-flash-lite` responds and authorized Gmail sends work. *(Remember: Google OAuth apps in Testing mode expire refresh tokens after 7 days.)*
7. **Schedules (Option B only):** Create a schedule in `Asia/Kolkata` timezone and verify `last_status` updates to `dispatched`.

## 5. Preserving Local & Alternative VPS Options
- Local Windows 11 / WSL2 scripts (`scripts/*.ps1`), `backend/.env`, and `backend/db.sqlite3` are completely unchanged.
- Oracle Cloud / self-hosted VPS Docker Compose files (`docker-compose.prod.yml`, `nginx/`, `scripts/oracle/`, `docs/ORACLE_CLOUD_DEPLOYMENT.md`) remain ready whenever you want to migrate to an always-on VM with zero per-service limits.
