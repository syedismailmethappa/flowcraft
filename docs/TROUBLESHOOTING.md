# Troubleshooting

## 1. PowerShell blocks running `.ps1` scripts
Run for the current terminal session:
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## 2. `ImproperlyConfigured: EXECUTION_MODE=celery requires a valid REDIS_URL`
FlowCraft refuses to silently fall back to `memory://` in Celery mode. Either:
- Configure `REDIS_URL=redis://127.0.0.1:6379/0` in `backend\.env` and start Redis in WSL2 (`.\scripts\start-all.ps1 -Mode celery`), **or**
- Use sync mode (`EXECUTION_MODE=sync` in `backend\.env` or `.\scripts\start-all.ps1 -Mode sync`).

## 3. `/api/health/` returns `"status": "degraded"`
Django and the database are online, but Redis could not be reached within the health check timeout while `EXECUTION_MODE=celery`.
- Check Redis inside WSL2: `wsl -e redis-cli ping` (expect `PONG`).
- Restart via `.\scripts\stop-all.ps1` and `.\scripts\start-all.ps1 -Mode celery`.
- Inspect logs under `.flowcraft-pids\logs\`.

## 4. `backend/.env` changes don't seem to apply
- `config/env.py` loads `backend/.env` with `override=False`, so **OS/terminal environment variables take precedence**. Check `Get-ChildItem Env:` in PowerShell or `env | grep -E 'EXECUTION_MODE|REDIS_URL|GEMINI'` in WSL2 and clear stale shell exports.
- In production (`DJANGO_SETTINGS_MODULE=config.settings.production`), `.env` is intentionally ignored.

## 5. Celery worker runs an execution that immediately fails with authorization error
By design, Celery re-validates that the execution's `initiated_by` user is still active and belongs to the target workspace before running. If a user was deleted, deactivated, or removed from the workspace after queuing, the task fails safely without escalating privileges.

## 6. Frontend stays stuck on `pending` or `running`
- Check Celery worker status via `GET /api/v1/system/diagnostics/` or inspect `.flowcraft-pids\logs\worker.err.log`.
- Confirm both Django and Celery Worker share the same `REDIS_URL` and database (`backend/db.sqlite3`).
- Stale executions left in `pending`/`running` after a worker crash are automatically recovered by the periodic `recover-stale-executions-every-5-minutes` Celery Beat task.

## 7. Gmail Send fails with `Invalid To header` or validation error
FlowCraft validates `to` and `reply_to` both statically in the editor and at runtime:
- Only a single valid email address is allowed (no comma/semicolon lists, no angle brackets).
- Template placeholders like `{{email}}` must resolve to a valid email address at runtime.
- CR/LF/NUL characters are blocked to prevent header injection.
- Validation, `invalid_grant`, and auth (401/403) errors are marked non-retryable so duplicate emails are never sent.

## 8. Gmail OAuth2 returns `invalid_grant`
If your Google OAuth consent screen is in **Testing** mode, refresh tokens expire after 7 days. Re-generate a refresh token and update `GOOGLE_GMAIL_REFRESH_TOKEN` in `backend\.env` (or Credentials Vault).

## 9. Gemini returns HTTP `429` / `RESOURCE_EXHAUSTED` or model format error
- HTTP `429` quota errors are non-retryable—wait for your quota window or switch to a model with available quota.
- Ensure the node stores a valid model ID (e.g., `gemini-3.5-flash-lite`) or empty string `""` (uses `GEMINI_DEFAULT_MODEL`), never a display label like `"Gemini 3.5 Flash Lite"`.

## 10. Webhook returns HTTP `401` / `403`
- Compute HMAC-SHA256 over the **exact raw UTF-8 request body** (whitespace matters).
- Send `X-FlowCraft-Signature` as lowercase hex or `sha256=<hex>`.
- If `require_timestamp` is enabled, include `X-FlowCraft-Timestamp` (within `max_timestamp_skew_seconds`, default 300s) and sign `<timestamp>.<raw_body>`.
- After rotating a webhook secret, the old secret remains valid for 1 hour (grace window).

## 11. Schedules cannot be enabled or don't fire
- When `EXECUTION_MODE=sync`, schedules are intentionally disabled. Switch to `.\scripts\start-all.ps1 -Mode celery`.
- Confirm Celery Beat is running (`.flowcraft-pids\logs\beat.err.log`) and the timezone is a valid IANA name (e.g., `Asia/Kolkata`).

## 12. Production Django refuses to boot with `ImproperlyConfigured`
`config.settings.production` requires a strong `DJANGO_SECRET_KEY` (32+ chars), a valid Fernet `FIELD_ENCRYPTION_KEY`, and a PostgreSQL `DATABASE_URL`.

## 13. `InvalidToken` when decrypting Credentials Vault records or webhook secrets
`FIELD_ENCRYPTION_KEY` changed after records were saved. Restore the original key from backup.

## 14. CORS or CSRF errors on Oracle Cloud deployment
With Nginx serving the React frontend and proxying `/api/` on the same origin, ensure `.env.production` sets:
- `DJANGO_ALLOWED_HOSTS=<your-domain-or-public-ip>` (no `http://` or trailing slash)
- `FRONTEND_URL=https://<your-domain>` (or `http://<public-ip>` during Stage A testing)
- `CORS_ALLOWED_ORIGINS=https://<your-domain>`
- `CSRF_TRUSTED_ORIGINS=https://<your-domain>`
Then recreate the backend container: `docker compose --env-file .env.production -f docker-compose.prod.yml up -d backend`.
