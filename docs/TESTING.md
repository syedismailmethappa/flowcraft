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
Equivalent manual commands:
```powershell
cd backend
$env:DJANGO_SETTINGS_MODULE = "config.settings.testing"
.\.venv\Scripts\python.exe manage.py check
.\.venv\Scripts\python.exe manage.py makemigrations --check --dry-run
.\.venv\Scripts\python.exe -m pytest -v
```

### Health Check Endpoint
```powershell
curl http://127.0.0.1:8000/api/health/
```
Verify response includes HTTP `200`, `"status": "ok"`, `"database": "connected"`, `"execution_mode": "sync"`, boolean `gemini_configured`, `gmail_configured`, `redis_configured`, and **zero secret values**.

## End-to-End Test Workflows

### Test 1 — Zero-Key Local Workflow (Works with No API Keys)
1. Register & log in at `http://localhost:3000`.
2. Create a workflow with:
   `Manual Trigger` -> `Set Data` -> `Text Formatter` -> `If Condition` -> `Email Notification (Console)`.
3. Click **Save** and **Run Now**.
4. Confirm execution succeeds, node outputs are populated in the Executions inspector, and the email prints to the Django terminal.

### Test 2 — Inbound Webhook Trigger
1. Create a workflow with `Webhook Trigger` -> `Set Data`.
2. Open **Webhooks**, create a webhook endpoint, copy its `POST /api/v1/webhooks/wh_.../` URL.
3. Trigger from PowerShell:
   ```powershell
   Invoke-RestMethod -Method Post -Uri "http://127.0.0.1:8000/api/v1/webhooks/wh_YOUR_ID/" -ContentType "application/json" -Body '{"customer":"Asha","plan":"pro"}'
   ```
4. Confirm execution appears in **Executions** with the payload preserved.

### Test 3 — Workspace Isolation & Route Collision Check
1. Fetch `GET /api/v1/webhooks/{uuid}/` and `DELETE /api/v1/webhooks/{uuid}/` using an authenticated JWT.
2. Confirm requests reach the DRF router (not 405 from the webhook ingress view).
3. Register a second user in a different workspace and verify neither user can read or delete the first user's workflows, credentials, or webhooks.

### Test 4 — Google Gemini API Node (Requires `GEMINI_API_KEY`)
1. Click **Test Connection** on **Integrations -> Google Gemini API**.
2. Clone a Gemini starter template (e.g., AI Text Summarizer) and run it with sample text.
3. Confirm real output is returned and stored in the execution record.

### Test 5 — Gmail API OAuth2 (Requires OAuth2 Env Vars or Vault Credential)
1. Click **Test Connection** on **Integrations -> Gmail API (OAuth2)** — verifies token refresh without sending email.
2. Run a workflow with `Gmail Send` addressed to your own test inbox and verify receipt.

### Test 6 — SSRF Protection on HTTP Request Node
1. Create a workflow with an `HTTP Request` node pointing to `http://127.0.0.1:8000/api/health/` or `http://169.254.169.254/`.
2. Confirm the request is blocked unless explicitly allowlisted in local dev via `HTTP_DEV_ALLOWLIST`.

### Test 7 — Sync vs Celery Schedule Guard
1. While `EXECUTION_MODE=sync`, open **Schedules** and create a schedule.
2. Confirm the UI warns about sync mode and saves the schedule disabled (`is_enabled=false`).
3. Confirm attempting to enable it via API returns a clear HTTP 400 validation message explaining Redis + Celery worker + Beat are required.
