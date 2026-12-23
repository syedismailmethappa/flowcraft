# FlowCraft AI — Idempotent Windows 11 local setup script (SQLite + sync mode by default, zero paid services).

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$EnvFile = Join-Path $BackendDir ".env"
$EnvExample = Join-Path $BackendDir ".env.example"

Write-Host "=== FlowCraft AI Windows Setup ===" -ForegroundColor Cyan

# 1. Check Python 3.12+ (falls back to python3/py if needed)
$SysPython = $null
if (Get-Command py -ErrorAction SilentlyContinue) {
    $SysPython = "py -3.12"
    try { Invoke-Expression "$SysPython --version" | Out-Null } catch { $SysPython = "py -3" }
} elseif (Get-Command python -ErrorAction SilentlyContinue) {
    $SysPython = "python"
} else {
    throw "Python 3.12 is required. Install from https://www.python.org/downloads/windows/ and add to PATH."
}
Write-Host "[1/11] Python detected: $(Invoke-Expression "$SysPython --version")" -ForegroundColor Green

# 2. Check Node.js & npm
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20+ LTS is required. Install from https://nodejs.org/."
}
Write-Host "[2/11] Node detected: $(node --version), npm $(npm --version)" -ForegroundColor Green

# 3. Create virtual environment inside backend\.venv if missing
if (-not (Test-Path $VenvPython)) {
    Write-Host "[3/11] Creating Python virtual environment at backend\.venv ..." -ForegroundColor Cyan
    Invoke-Expression "$SysPython -m venv `"$VenvDir`""
} else {
    Write-Host "[3/11] Reusing existing virtual environment at backend\.venv" -ForegroundColor Yellow
}

# 4. Install Python dependencies
Write-Host "[4/11] Installing backend Python dependencies ..." -ForegroundColor Cyan
& $VenvPython -m pip install --upgrade pip
& $VenvPython -m pip install -r (Join-Path $BackendDir "requirements.txt")

# 5. Install frontend npm dependencies
Write-Host "[5/11] Installing frontend npm dependencies ..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
    if (Test-Path (Join-Path $RepoRoot "package-lock.json")) {
        npm ci
    } else {
        npm install
    }
} finally {
    Pop-Location
}

# 6. Create backend\.env if missing
if (-not (Test-Path $EnvFile)) {
    Copy-Item $EnvExample $EnvFile
    Write-Host "[6/11] Created backend\.env from backend\.env.example" -ForegroundColor Green
} else {
    Write-Host "[6/11] backend\.env already exists — preserving your configuration." -ForegroundColor Yellow
}

# 7. Generate missing secrets (idempotent)
Write-Host "[7/11] Ensuring DJANGO_SECRET_KEY and FIELD_ENCRYPTION_KEY are set ..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "generate-secrets.ps1")

# 8. Ensure local SQLite + sync defaults when DATABASE_URL is empty
$env:DJANGO_SETTINGS_MODULE = "config.settings.local"

# 9. Generate and apply database migrations
Write-Host "[8/11] Running makemigrations & migrate ..." -ForegroundColor Cyan
Push-Location $BackendDir
try {
    & $VenvPython manage.py makemigrations
    & $VenvPython manage.py migrate

    # 10. Seed the 12 workflow templates
    Write-Host "[9/11] Seeding workflow templates ..." -ForegroundColor Cyan
    & $VenvPython manage.py seed_templates

    # 11. Run Django system checks
    Write-Host "[10/11] Running Django system check ..." -ForegroundColor Cyan
    & $VenvPython manage.py check
} finally {
    Pop-Location
}

# 12. Build frontend to verify TypeScript + Vite bundle
Write-Host "[11/11] Building frontend (npx tsc --noEmit && npm run build) ..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
    npx tsc --noEmit
    npm run build
} finally {
    Pop-Location
}

Write-Host ""
Write-Host "Setup complete! Start FlowCraft AI in two terminals:" -ForegroundColor Green
Write-Host "  Terminal 1 (Backend):  .\scripts\start-backend.ps1"
Write-Host "  Terminal 2 (Frontend): .\scripts\start-frontend.ps1"
Write-Host "  Optional Tests:        .\scripts\test-backend.ps1"
Write-Host "  Optional Celery (Redis required):"
Write-Host "    .\scripts\start-worker.ps1"
Write-Host "    .\scripts\start-scheduler.ps1"
Write-Host ""
Write-Host "Frontend URL: http://localhost:3000"
Write-Host "Backend API:  http://127.0.0.1:8000/api/health/"
Write-Host "OpenAPI Docs: http://127.0.0.1:8000/api/schema/swagger-ui/"
