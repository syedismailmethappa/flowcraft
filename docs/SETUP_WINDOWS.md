# Windows 11 + Ubuntu WSL2 Setup Guide

Run FlowCraft AI on Windows 11 with zero paid services using **SQLite** in either **sync mode** (no Redis required) or **Celery mode** (Redis + Celery Worker + Celery Beat inside Ubuntu WSL2).

## Prerequisites

- **Python 3.12+** (check "Add python.exe to PATH" during installation)
- **Node.js 22 LTS** (includes npm)
- **PowerShell 5.1+** or **Windows Terminal**
- *(For Celery & scheduled workflows)* **Ubuntu WSL2** with `redis-server` installed and a Python virtualenv at `~/flowcraft-venv` (or `backend/.venv`)

## Automated First-Time Setup

From the repository root in PowerShell:

```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
.\scripts\setup-windows.ps1
```

The script is idempotent and:
1. Checks Python and Node.js/npm.
2. Creates or reuses `backend\.venv` and installs `backend\requirements.txt`.
3. Installs frontend dependencies (`npm ci` / `npm install`).
4. Copies `backend\.env.example` to `backend\.env` only if missing (never overwrites an existing `.env`).
5. Generates `DJANGO_SECRET_KEY` and `FIELD_ENCRYPTION_KEY` only if empty.
6. Runs `makemigrations`, `migrate`, `seed_templates`, and `check`.
7. Runs `npx tsc --noEmit` and `npm run build`.

## Starting & Stopping FlowCraft AI

### Option 1: Single Command — Celery Mode (WSL2 Redis + Django + Worker + Beat + React)

Ensure `backend\.env` contains:
```env
EXECUTION_MODE=celery
REDIS_URL=redis://127.0.0.1:6379/0
TIME_ZONE=Asia/Kolkata
```

Then run:
```powershell
.\scripts\start-all.ps1 -Mode celery
```

The script automatically:
- Detects your Ubuntu WSL2 distribution.
- Detects `~/flowcraft-venv` first (falling back to `backend/.venv`).
- Verifies `backend\.env` exists and `REDIS_URL` is valid.
- Starts Redis in WSL2 if not already listening.
- Skips duplicate starts if ports/workers are already active.
- Starts Django (`http://127.0.0.1:8000`), Celery Worker, and Celery Beat inside WSL2.
- Starts the React frontend (`http://localhost:3000`) on Windows.
- Tracks only FlowCraft-managed PIDs in `.flowcraft-pids/state.json`.
- Runs a health check summary at the end.

### Option 2: Single Command — Sync Mode (No Redis, No WSL2)

```powershell
.\scripts\start-all.ps1 -Mode sync
```

This runs Django on Windows (`backend\.venv`) with `EXECUTION_MODE=sync` (without editing `backend\.env`) plus the React frontend. Scheduled cron triggers stay disabled in sync mode.

### Check Health

```powershell
.\scripts\check-health.ps1
```

### Stop Managed Services

```powershell
.\scripts\stop-all.ps1
# Or also stop Redis in WSL2:
.\scripts\stop-all.ps1 -StopRedis
```

### Manual Multi-Terminal Startup

```powershell
# Terminal 1 — Django Backend
.\scripts\start-backend.ps1

# Terminal 2 — React Frontend
.\scripts\start-frontend.ps1

# Terminal 3 & 4 — Only when EXECUTION_MODE=celery and Redis is running
.\scripts\start-worker.ps1
.\scripts\start-scheduler.ps1
```

Because `backend/config/env.py` loads `backend\.env` automatically from any working directory, you no longer need to export `.env` variables manually before starting Django, Celery Worker, or Celery Beat.

## Backing Up Your Local SQLite Database

Before upgrading or testing migrations, create a timestamped backup:

```powershell
$ts = Get-Date -Format "yyyyMMdd-HHmmss"
Copy-Item .\backend\db.sqlite3 ".\backend\db.sqlite3.backup-$ts"
```

Backup files (`*.backup*`, `*.sqlite3.backup*`, `db.sqlite3.backup-*`) are automatically ignored by `.gitignore`. Never delete `db.sqlite3` or existing backups unless you intentionally want to reset local data.

## Applying Migrations Safely

```powershell
cd backend
..\backend\.venv\Scripts\python.exe manage.py migrate
```
Or inside WSL2:
```bash
source ~/flowcraft-venv/bin/activate
cd backend
python manage.py migrate
```
