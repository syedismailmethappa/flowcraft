# Testing & Verification Guide

## Automated Checks

### Frontend (Node.js)
```powershell
npm ci
npx tsc --noEmit
npm run build
```

### Backend (Python / Django)
```powershell
.\scripts\test-backend.ps1
```
Equivalent manual commands (Windows or WSL2):
```powershell
cd backend
$env:DJANGO_SETTINGS_MODULE = "config.settings.testing"
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv\Scripts\python.exe -m pytest -v
```

### Health Check & Diagnostics
```powershell
.\scripts\check-health.ps1
# Or directly:
curl.exe http://127.0.0.1:8000/api/health/
```
Verify `/api/health/` returns HTTP `200`, `"status": "ok"` (or `"degraded"` if `EXECUTION_MODE=celery` and Redis is unreachable), `"database": "connected"`, `"database_engine"`, `"execution_mode"`, `"redis_configured"`, `"redis_connected"`, `"redis"`, boolean `gemini_configured` and `gmail_configured`, `"version"`, `"timezone"`, and **zero secret values**.

Authenticated diagnostics (requires JWT Bearer token):
```powershell
curl.exe -H "Authorization: Bearer YOUR_ACCESS_TOKEN" http://127.0.0.1:8000/api/v1/system/diagnostics/
```

## Webhook Security Testing (PowerShell — HMAC-SHA256)

FlowCraft verifies webhooks using:
- Header `X-FlowCraft-Signature`: lowercase hex HMAC-SHA256 of the **exact raw UTF-8 request body** (accepts either raw hex or `sha256=<hex>`).
- Optional Header `X-FlowCraft-Timestamp`: Unix epoch seconds (or ISO-8601). When `require_timestamp` is enabled on the webhook, the signed payload is `<timestamp>.<raw_body>` and timestamps older than `max_timestamp_skew_seconds` (default 300s) are rejected.

### Valid Webhook Request (PowerShell 5.1+)
```powershell
$url = "http://127.0.0.1:8000/api/v1/webhooks/wh_YOUR_ID/"
$secret = "YOUR_WEBHOOK_SECRET"
$body = '{"customer":"Asha","plan":"pro"}'
$timestamp = [DateTimeOffset]::UtcNow.ToUnixTimeSeconds().ToString()

# If require_timestamp is false, sign $body directly.
# If require_timestamp is true, sign "$timestamp.$body".
$toSign = $body
$hmac = New-Object System.Security.Cryptography.HMACSHA256
$hmac.Key = [System.Text.Encoding]::UTF8.GetBytes($secret)
$sigBytes = $hmac.ComputeHash([System.Text.Encoding]::UTF8.GetBytes($toSign))
$sig = "sha256=" + ([System.BitConverter]::ToString($sigBytes).Replace("-", "").ToLower())

Invoke-RestMethod -Method Post -Uri $url `
  -ContentType "application/json" `
  -Headers @{
    "X-FlowCraft-Signature" = $sig
    "X-FlowCraft-Timestamp" = $timestamp
    "X-Idempotency-Key"     = "test-evt-001"
  } `
  -Body $body
```

### Invalid Signature Test (Expect HTTP `401` / `403`)
```powershell
try {
  Invoke-RestMethod -Method Post -Uri $url `
    -ContentType "application/json" `
    -Headers @{ "X-FlowCraft-Signature" = "sha256=0000000000000000000000000000000000000000000000000000000000000000" } `
    -Body $body
} catch {
  Write-Host ("Rejected as expected: HTTP {0}" -f $_.Exception.Response.StatusCode.value__) -ForegroundColor Green
}
```

### Secret Rotation Test
1. Open **Webhooks** and click **Rotate Secret**.
2. Copy the new one-time secret shown in the modal.
3. For the next 1 hour (`SECRET_ROTATION_GRACE_SECONDS=3600`), both the new secret and the previous secret are accepted; after the grace window, only the new secret is accepted.

## Scheduled Workflow Testing (Celery Mode Only)

1. Start FlowCraft in Celery mode: `.\scripts\start-all.ps1 -Mode celery`.
2. Confirm `.\scripts\check-health.ps1` shows `Exec Mode : celery` and `Redis : connected`.
3. In **Schedules**, create a schedule with a 5-part cron expression (e.g., `*/2 * * * *`), IANA timezone `Asia/Kolkata`, and missed-run policy (`skip` or `run_once`).
4. Confirm `next_run_at` updates, and after the trigger window passes, `last_run_at`, `last_status`, and `last_execution_id` update automatically.
5. In **Executions**, confirm the run shows `actor_type: schedule` and runs with the creator's permissions (never elevated privileges).
6. Stop and switch to sync mode (`.\scripts\start-all.ps1 -Mode sync`) and verify schedules cannot be enabled or dispatched in sync mode.

## End-to-End Functional Tests

1. **Zero-Key Workflow:** `Manual Trigger` -> `Set Data` -> `Text Formatter` -> `If Condition` -> `Email Notification (Console)`. Verify live polling progresses to `completed` and the console email prints in the Django log.
2. **Gmail Validation:** Verify empty addresses, unresolved `{{missing}}`, comma-separated recipients, and CRLF characters are rejected immediately with clear non-retryable errors.
3. **Gemini Node:** Run with default model (`""` -> `GEMINI_DEFAULT_MODEL`) or explicit model ID (`gemini-3.5-flash-lite`). Verify display labels are never sent to the backend.
4. **Workspace Isolation:** Register a second user in another workspace and confirm neither can read, run, cancel, or delete the other's workflows, credentials, webhooks, or executions.
5. **Cancellation & Duplicate Run Protection:** Rapidly double-click **Run Workflow** and confirm only one execution is submitted; cancel a `pending`/`running` execution and verify terminal states are never overwritten.
