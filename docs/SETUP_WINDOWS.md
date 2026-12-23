# Windows 11 Local Setup Guide

Run FlowCraft AI completely locally on Windows 11 with zero paid services using **SQLite** and **`EXECUTION_MODE=sync`**.

## Prerequisites

- **Python 3.12** (check "Add python.exe to PATH" during installation)
- **Node.js 22 LTS** (includes npm)
- **PowerShell 5.1+** or **Windows Terminal**
- *(Optional)* **Docker Desktop** if you want PostgreSQL 16 + Redis 7 + Celery worker + Celery Beat locally.

## Automated Setup (Recommended)

From the repository root in PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\setup-windows.ps1
```

The script is **idempotent** and performs these steps:
1. Checks Python 3.12+ and Node.js/npm.
2. Creates (or reuses) `backend\.venv`.
3. Upgrades `pip` and installs `backend\requirements.txt`.
4. Runs `npm ci` (or `npm install`) at repository root.
5. Copies `backend\.env.example` to `backend\.env` only if missing.
6. Calls `scripts\generate-secrets.ps1` to generate `DJANGO_SECRET_KEY` and `FIELD_ENCRYPTION_KEY` only if empty.
7. Runs `python manage.py makemigrations`, `migrate`, `seed_templates`, and `check`.
8. Runs `npx tsc --noEmit` and `npm run build`.

> **Commit migrations before deploying:** After the first successful run of `setup-windows.ps1`, review and commit the generated files under `backend/apps/*/migrations/`.

## Starting the App

Terminal 1 (Django backend on `http://127.0.0.1:8000`):
```powershell
.\scripts\start-backend.ps1
```

Terminal 2 (React frontend on `http://localhost:3000`):
```powershell
.\scripts\start-frontend.ps1
```

Open:
- App UI: `http://localhost:3000`
- Health check: `http://127.0.0.1:8000/api/health/`
- Swagger API Docs: `http://127.0.0.1:8000/api/schema/swagger-ui/`

## Optional: Celery Worker & Beat (Requires Redis)

1. Start Redis locally (e.g., via Docker: `docker run -p 6379:6379 redis:7-alpine`).
2. In `backend\.env`, set:
   ```env
   REDIS_URL=redis://127.0.0.1:6379/0
   EXECUTION_MODE=celery
   ```
3. Run worker and beat in separate terminals:
   ```powershell
   .\scripts\start-worker.ps1
   .\scripts\start-scheduler.ps1
   ```

## Running Tests

```powershell
.\scripts\test-backend.ps1
```

Frontend checks:
```powershell
npx tsc --noEmit
npm run build
```

## Full Docker Compose Option

If you have Docker Desktop running:

```powershell
.\scripts\generate-secrets.ps1
docker compose up --build
```

This starts PostgreSQL 16, Redis 7, Django ASGI (`uvicorn`), Celery worker, and Celery Beat together.
