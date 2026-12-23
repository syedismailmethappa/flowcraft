# Troubleshooting

## 1. PowerShell blocks running `.ps1` scripts
Run for the current terminal session:
```powershell
Set-ExecutionPolicy -Scope Process -ExecutionPolicy Bypass
```

## 2. `npm install` fails with `ERESOLVE` on `esbuild`
`package.json` already pins `esbuild` to `^0.28.0` to match Vite 8. Delete `node_modules` and retry `npm ci`.

## 3. Production Django refuses to boot with `ImproperlyConfigured`
`config.settings.production` intentionally enforces:
- Strong `DJANGO_SECRET_KEY` (32+ chars)
- Valid Fernet `FIELD_ENCRYPTION_KEY`
- PostgreSQL `DATABASE_URL` (`postgres://` or `postgresql://`)
Generate keys with `.\scripts\generate-secrets.ps1` and set them in Render Environment Variables.

## 4. `InvalidToken` when decrypting Credentials Vault records
This happens if `FIELD_ENCRYPTION_KEY` changed after credentials were saved. Restore the original key, or delete and recreate the affected credentials.

## 5. `GET /api/health/` returns HTTP `503`
The database check (`SELECT 1`) failed. Verify `DATABASE_URL`, `DB_SSL_REQUIRE` (`True` on Render, `False` in local Docker Compose), and that PostgreSQL is running.

## 6. Schedules cannot be enabled
When `EXECUTION_MODE=sync`, Django rejects `is_enabled=true` on schedules because Celery Beat is not running. Start Redis, Celery worker, and Celery Beat, then switch `EXECUTION_MODE=celery`.

## 7. Gmail OAuth2 returns `invalid_grant`
If the Google OAuth consent screen is in **Testing** mode, refresh tokens expire after 7 days. Re-generate a refresh token in OAuth Playground and update `GOOGLE_GMAIL_REFRESH_TOKEN`.

## 8. CORS errors from deployed Render frontend
Ensure `flowcraft-api` has:
- `CORS_ALLOWED_ORIGINS=https://<your-flowcraft-web>.onrender.com` (no trailing slash)
- `CSRF_TRUSTED_ORIGINS=https://<your-flowcraft-web>.onrender.com` (no trailing slash)
And ensure `flowcraft-web` was rebuilt after setting `VITE_API_ORIGIN=https://<your-flowcraft-api>.onrender.com`.

## 9. `flowcraft-web` fails to find `package.json` on Render
Confirm `rootDir: .` in `render.yaml` / Render service settings (the Vite app lives at repository root, not `/frontend/`).
