# FlowCraft AI — Zero-Cost Hybrid Cloud Deployment Guide

Deploy FlowCraft AI at zero mandatory monthly cost by splitting responsibilities across free-tier services:

| Layer | Service | Role |
| --- | --- | --- |
| Frontend | **Cloudflare Workers / Pages** | React 19 + Vite static SPA (`dist/`), global CDN, SPA fallback (`wrangler.jsonc` `single-page-application`) |
| Backend | **Render Free Web Service** | Django 5.2 LTS API via `backend/Dockerfile` (`EXECUTION_MODE=sync`, `SCHEDULER_MODE=external`) |
| Database | **Neon Free PostgreSQL** | External SSL PostgreSQL with pooled runtime URL (`-pooler.`) and direct migration URL |
| Scheduler | **cron-job.org** | Authenticated `POST /api/v1/schedules/external-dispatch/` triggers (no Redis or Celery Beat) |
| AI & Email | **Gemini API** + **Gmail API OAuth2** | `gemini-3.5-flash-lite` default model and OAuth2 refresh-token email delivery |

> **Preserved alternatives:** Oracle Cloud (`docker-compose.prod.yml`, `scripts/oracle/*`, `docs/ORACLE_CLOUD_DEPLOYMENT.md`), Railway (`railway/*`, `.env.railway.example`, `docs/RAILWAY_DEPLOYMENT.md`), Dockerfiles, and local Windows/WSL2 scripts remain untouched.

---

## 1. Prerequisites

- GitHub account with this repository pushed (excluding `.env`, `backend/.env`, `db.sqlite3`, backups, and keys).
- Free accounts on **Neon**, **Render**, **Cloudflare**, and **cron-job.org** (no mandatory paid add-ons required).
- Optional: Google AI Studio Gemini API key and Gmail OAuth2 client credentials + refresh token.

---

## 2. Neon Free PostgreSQL Setup

1. Create a new Neon project (choose a region close to your Render region, e.g., Singapore / `ap-southeast-1` to minimize latency).
2. In the Neon dashboard **Connection Details**, copy **both** URLs:
   - **Pooled connection string** (hostname contains `-pooler.`, ends with `.neon.tech`) → use for `DATABASE_URL` at runtime.
   - **Direct / Unpooled connection string** (no `-pooler.` in hostname) → use for `DATABASE_URL_UNPOOLED` for startup migrations.
3. Ensure both URLs include `?sslmode=require` (or `&sslmode=require`).

How FlowCraft handles Neon automatically (`backend/config/settings/production.py`):
- Detects `*.neon.tech` and defaults `DB_SSL_REQUIRE=True`.
- Detects `-pooler.` hosts and defaults `DB_CONN_MAX_AGE=0` plus `DISABLE_SERVER_SIDE_CURSORS=True` for PgBouncer transaction-pooling compatibility.
- Enables `conn_health_checks=True` so idle serverless database connections recover cleanly after Neon scale-to-zero or Render wakeups.
- `render.yaml` runs `python manage.py migrate --noinput` against `DATABASE_URL_UNPOOLED` when provided (falling back to `DATABASE_URL`).

---

## 3. Generate Secrets Locally

Never reuse local dev secrets in production, and **never overwrite `backend/.env`**:

```bash
# Strong Django secret key (Render can also auto-generate DJANGO_SECRET_KEY)
python -c "import secrets; print(secrets.token_urlsafe(48))"

# Permanent Fernet key for encrypting stored credentials & webhook secrets
python -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"

# External scheduler secret (minimum 16 chars; 32+ recommended)
python -c "import secrets; print(secrets.token_urlsafe(32))"
```

Save `FIELD_ENCRYPTION_KEY` in a secure password manager. Losing or rotating it breaks decryption of existing database credentials and webhook secrets.

---

## 4. Deploy the Django Backend on Render (Free Web Service)

`render.yaml` defines **only** the `flowcraft-api` web service (no Render PostgreSQL, Redis, background worker, or paid cron job).

### Option A: Blueprint (Recommended)
1. In Render Dashboard, select **New + → Blueprint** and connect your GitHub repository.
2. Render reads `/render.yaml` and creates `flowcraft-api` (`runtime: docker`, `plan: free`, `rootDir: backend`, `dockerfilePath: ./Dockerfile`).
3. Fill in all `sync: false` environment variables (see Section 5 below).

### Option B: Manual Web Service
- **Runtime:** Docker
- **Plan:** Free
- **Root Directory:** `backend`
- **Dockerfile Path:** `./Dockerfile`
- **Docker Context:** `.`
- **Health Check Path:** `/api/health/`
- **Docker Command:** `/app/start-render.sh` (runs migrations via `DATABASE_URL_UNPOOLED` when available while preserving pooled `DATABASE_URL` at runtime, `collectstatic`, and `seed_templates` before `exec python -m uvicorn ...`).

Note: Render Free does not include paid `preDeployCommand`; using `backend/start-render.sh` with `set -e` ensures any failing migration or startup step aborts the deployment before Uvicorn serves traffic while avoiding Render's inline `sh -c` quoting error.

---

## 5. Environment Variables Reference

Reference template: [`.env.hybrid.example`](../.env.hybrid.example).

### Render (`flowcraft-api`)
| Variable | Value |
| --- | --- |
| `DJANGO_SETTINGS_MODULE` | `config.settings.production` |
| `DJANGO_DEBUG` | `False` |
| `FLOWCRAFT_SKIP_DOTENV` | `1` |
| `DJANGO_SECRET_KEY` | Auto-generated or 48+ char random secret |
| `FIELD_ENCRYPTION_KEY` | Fernet key (preserve permanently) |
| `DATABASE_URL` | Neon **pooled** PostgreSQL URL (`-pooler.`, `sslmode=require`) |
| `DATABASE_URL_UNPOOLED` | Neon **direct** PostgreSQL URL (`sslmode=require`) |
| `DB_SSL_REQUIRE` | `True` |
| `DB_CONN_MAX_AGE` | `0` |
| `DJANGO_ALLOWED_HOSTS` | `<your-service>.onrender.com` (Render hostname is also auto-added via `RENDER_EXTERNAL_HOSTNAME`) |
| `FRONTEND_URL` | `https://<your-project>.pages.dev` |
| `CORS_ALLOWED_ORIGINS` | `https://<your-project>.pages.dev` (comma-separated if using custom domain) |
| `CSRF_TRUSTED_ORIGINS` | `https://<your-project>.pages.dev,https://<your-service>.onrender.com` |
| `SECURE_SSL_REDIRECT` | `True` |
| `COOKIE_SECURE` | `True` |
| `EXECUTION_MODE` | `sync` |
| `SCHEDULER_MODE` | `external` |
| `EXTERNAL_SCHEDULER_SECRET` | Random 32+ char secret (16+ minimum) |
| `EXTERNAL_SCHEDULER_MAX_PER_REQUEST` | `5` (clamped 1–25) |
| `UVICORN_WORKERS` | `1` (recommended for 512 MB Render Free RAM) |
| `TIME_ZONE` | `Asia/Kolkata` |
| `ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV` | `False` |
| `GEMINI_API_KEY` | Optional Gemini API key |
| `GEMINI_DEFAULT_MODEL` | `gemini-3.5-flash-lite` |
| `GOOGLE_GMAIL_CLIENT_ID` | Optional Gmail OAuth2 client ID |
| `GOOGLE_GMAIL_CLIENT_SECRET` | Optional Gmail OAuth2 client secret |
| `GOOGLE_GMAIL_REFRESH_TOKEN` | Optional Gmail OAuth2 refresh token |
| `GOOGLE_GMAIL_SENDER` | Optional sender Gmail address |

Leave `REDIS_URL` empty in sync/external mode.

### Cloudflare Pages
| Variable | Value |
| --- | --- |
| `VITE_API_ORIGIN` | `https://<your-service>.onrender.com` (no trailing slash, no `/api`) |
| `VITE_WS_ORIGIN` | `wss://<your-service>.onrender.com` |

---

## 6. Deploy the React Frontend on Cloudflare Workers (Static Assets) or Pages

1. In Cloudflare Dashboard → **Workers & Pages → Create → Connect to Git** (Workers Static Assets uses `/wrangler.jsonc` directly).
2. Select your repository and configure:
   - **Root directory:** `/` (repository root)
   - **Build command:** `npm run build`
   - **Build output directory:** `dist`
3. Add the build environment variables:
   - `VITE_API_ORIGIN=https://<your-service>.onrender.com`
   - `VITE_WS_ORIGIN=wss://<your-service>.onrender.com`
4. Deploy.
   - SPA route fallback is handled natively by `wrangler.jsonc` (`"assets": { "directory": "./dist", "not_found_handling": "single-page-application" }`).
   - Do **not** add `/* /index.html 200` to `public/_redirects` — Wrangler rejects it as an infinite loop (`Error code: 100324`).
   - Security and cache headers remain in `public/_headers` → copied to `dist/_headers` automatically by Vite.

---

## 7. Connecting Frontend and Backend

1. After Cloudflare Pages gives you `https://<your-project>.pages.dev`, update Render's `FRONTEND_URL`, `CORS_ALLOWED_ORIGINS`, and `CSRF_TRUSTED_ORIGINS` with that exact origin (no trailing slash).
2. Redeploy or save env vars on Render.
3. Because `VITE_API_ORIGIN` is baked at build time by Vite, if you change your Render URL you must trigger a new Cloudflare Pages deployment.
4. In the live web app, avoid overriding `Settings → Backend URL` with `http://127.0.0.1:8000` (clear any saved override if switching from local dev).

---

## 8. Gemini API & Gmail API OAuth2 Configuration

- **Gemini API:** Set `GEMINI_API_KEY` and `GEMINI_DEFAULT_MODEL=gemini-3.5-flash-lite` on Render, **or** save encrypted workspace credentials in **Settings / Credentials**. Note that in production `ALLOW_ENV_CREDENTIALS_IN_LOCAL_DEV=False`, so users must either own/be authorized to use configured env integrations or save workspace credentials.
- **Gmail OAuth2:** Set `GOOGLE_GMAIL_CLIENT_ID`, `GOOGLE_GMAIL_CLIENT_SECRET`, `GOOGLE_GMAIL_REFRESH_TOKEN`, and `GOOGLE_GMAIL_SENDER` (or store encrypted Gmail OAuth2 credentials inside the workspace). Ensure your Google OAuth consent screen is in **Production** (not Testing, where refresh tokens expire every 7 days).

---

## 9. Configure External Scheduling with cron-job.org

FlowCraft AI exposes a dedicated, Redis-free trigger endpoint:

```text
POST https://<your-service>.onrender.com/api/v1/schedules/external-dispatch/
```

Security built into `ExternalScheduleDispatchView`:
- Constant-time secret check (`hmac.compare_digest`).
- Accepts `X-FlowCraft-Scheduler-Secret: <secret>` (or `Authorization: Bearer <secret>`).
- **Rejects secrets placed in URL query parameters** (`?secret=`, `?token=`, `?key=`, `?scheduler_secret=`, `?api_key=`) with HTTP `400`.
- Fails closed with HTTP `503` if `SCHEDULER_MODE != external` or `EXTERNAL_SCHEDULER_SECRET` is shorter than 16 characters.
- Rate-limited (`30/minute` throttle scope `scheduler`).
- Atomically claims each schedule slot in PostgreSQL so duplicate or overlapping cron calls never execute the same slot twice.
- Caps executions per request via `EXTERNAL_SCHEDULER_MAX_PER_REQUEST` (default `5`, max `25`).

### Step-by-step cron-job.org setup
1. Sign in to **cron-job.org** → **Create cronjob**.
2. **Title:** `FlowCraft AI Scheduler`
3. **URL:** `https://<your-service>.onrender.com/api/v1/schedules/external-dispatch/`
4. **Execution schedule:** e.g., every 5 minutes (`*/5 * * * *`). Avoid 1-minute hammering if you want to stay conservative with Neon compute hours.
5. Under **Advanced**:
   - **Request method:** `POST`
   - **Request headers:**
     - `Content-Type`: `application/json`
     - `X-FlowCraft-Scheduler-Secret`: `<your EXTERNAL_SCHEDULER_SECRET>`
   - **Request body:** `{}`
   - **Timeout:** Set to maximum allowed (e.g., `30s`+) to allow for Render Free cold starts.
6. Save and click **Test run** once to confirm HTTP `200 OK` and JSON `{"status":"ok","scheduler_mode":"external",...}`.

> Optional: To trigger a single specific schedule, send `{"schedule_id": "<uuid>"}` as the JSON body.

---

## 10. Verification & End-to-End Testing

1. **Health check:**
   ```bash
   curl -i https://<your-service>.onrender.com/api/health/
   ```
   Expect HTTP `200` with:
   - `"database": "connected"`
   - `"database_engine": "postgresql"`
   - `"execution_mode": "sync"`
   - `"scheduler_mode": "external"`
   - `"external_scheduler_configured": true`
2. **Manual workflow:** Log in on Cloudflare Pages, create a simple workflow, and run it synchronously.
3. **Webhook workflow:** Activate a webhook endpoint, copy its production URL, send a signed HMAC-SHA256 `POST` (with `X-FlowCraft-Signature`), and verify execution + idempotency.
4. **Scheduled workflow:** Create a schedule in `Asia/Kolkata` timezone (`*/5 * * * *`), confirm the Schedules page shows **External HTTP Scheduler Mode** (and does **not** claim Celery is running), then trigger `POST /api/v1/schedules/external-dispatch/` with `curl`:
   ```bash
   curl -i -X POST https://<your-service>.onrender.com/api/v1/schedules/external-dispatch/ \
     -H "Content-Type: application/json" \
     -H "X-FlowCraft-Scheduler-Secret: YOUR_SECRET" \
     -d '{}'
   ```
5. **Security checks:**
   - Calling with `?secret=YOUR_SECRET` must return `400`.
   - Calling with missing/wrong header must return `401`.
   - Repeating the call immediately must return `dispatched: 0` (no duplicate slot runs).

---

## 11. Backups & Safety

- **Neon PostgreSQL:** Use Neon's built-in point-in-time restore/branching window (free tier retains short history) and take periodic logical backups using the **direct unpooled** URL:
  ```bash
  pg_dump "$DATABASE_URL_UNPOOLED" --format=custom --no-owner --file=flowcraft-$(date +%Y%m%d).dump
  ```
- **Encryption key:** Store `FIELD_ENCRYPTION_KEY` separately from database dumps.
- **Local files:** Keep `backend/db.sqlite3` and `backend/.env` strictly local for development — never upload or overwrite them.

---

## 12. Troubleshooting

| Symptom | Cause & Fix |
| --- | --- |
| First request takes 30–60s or times out | Render Free spun down after inactivity. Wait and retry; increase cron-job.org timeout. |
| `CORS` or `CSRF` error on login | Confirm Cloudflare Pages exact `https://...pages.dev` origin is in Render `CORS_ALLOWED_ORIGINS` and `CSRF_TRUSTED_ORIGINS` with no trailing slash. |
| `HTTP 400` on `external-dispatch` | Secret was passed in query string or `schedule_id` is not a valid UUID. Move secret to `X-FlowCraft-Scheduler-Secret` header. |
| `HTTP 401` on `external-dispatch` | Missing or mismatched `X-FlowCraft-Scheduler-Secret`. |
| `HTTP 503` on `external-dispatch` | `SCHEDULER_MODE` is not `external`, or `EXTERNAL_SCHEDULER_SECRET` is shorter than 16 characters. |
| Migrations fail with prepared-statement/advisory-lock errors | Set `DATABASE_URL_UNPOOLED` to the Neon direct hostname (without `-pooler.`). |
| `Invalid _redirects configuration` / Error `100324` | Remove `/* /index.html 200` from `public/_redirects`. Use `wrangler.jsonc` with `"not_found_handling": "single-page-application"` instead. |
| Frontend opens local routes with 404 | Confirm `wrangler.jsonc` sets `"directory": "./dist"` and `"not_found_handling": "single-page-application"`. |
| WebSocket status stays disconnected | In `sync` mode without Redis/Channels layer, live progress uses adaptive HTTP polling automatically. |

---

## 13. Honest Free-Tier Limitations

- **Render Free Web Service:** Sleeps after ~15 minutes of inactivity (30–60s cold starts on wakeup), 512 MB RAM (keep `UVICORN_WORKERS=1`), ephemeral filesystem (local `media/` uploads do not persist across restarts), shared free instance hours, and no built-in background worker/Redis.
- **Synchronous execution (`EXECUTION_MODE=sync`):** Workflows run inside the HTTP request lifecycle. Long-running multi-step workflows (slow external APIs or multiple Gemini calls) risk hitting HTTP or cron-job.org request timeouts.
- **cron-job.org:** External polling triggers schedules only when requests arrive and complete; expect jitter during Render cold starts. If a slot falls older than `MISSED_RUN_GRACE_SECONDS` (120s), schedules using `missed_run_policy="skip"` skip it rather than bursting. Set `run_once` if you want a delayed single catch-up run after sleep.
- **Neon Free PostgreSQL:** Limited storage and monthly compute hours; frequent 1-minute cron pings keep compute awake and consume quota faster than 5–15 minute intervals.
- **No Redis / Celery Worker / Beat:** Real async queueing, high-throughput fan-out, and sub-minute background execution require upgrading to a VPS (Oracle Cloud Compose guide) or paid Redis/worker services (Railway guide).
- **Cloudflare Pages:** Free static hosting is generous for SPA assets, with daily/monthly build limits — keep builds intentional.
