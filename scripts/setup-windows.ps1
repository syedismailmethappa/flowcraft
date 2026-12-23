# FlowCraft AI - Idempotent Windows 11 local setup script (SQLite + sync mode by default, zero paid services).
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvDir = Join-Path $BackendDir ".venv"
$VenvPython = Join-Path $VenvDir "Scripts\python.exe"
$EnvFile = Join-Path $BackendDir ".env"
$EnvExample = Join-Path $BackendDir ".env.example"

function Invoke-Checked {
    param(
        [Parameter(Mandatory = $true)][string]$FilePath,
        [Parameter(Mandatory = $false)][string[]]$Arguments = @(),
        [Parameter(Mandatory = $false)][string]$ErrorMessage = "Command failed."
    )
    & $FilePath @Arguments
    if ($LASTEXITCODE -ne 0) {
        throw "$ErrorMessage (exit code $LASTEXITCODE)"
    }
}

Write-Host "=== FlowCraft AI Windows Setup ===" -ForegroundColor Cyan

# 1. Check Python 3.12+ (falls back to py -3 or python if needed)
$PythonExe = $null
$PythonPrefixArgs = @()

if (Get-Command py -ErrorAction SilentlyContinue) {
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    $null = & py -3.12 --version 2>$null
    $py312Exit = $LASTEXITCODE
    if ($py312Exit -eq 0) {
        $PythonExe = "py"
        $PythonPrefixArgs = @("-3.12")
    } else {
        $null = & py -3 --version 2>$null
        if ($LASTEXITCODE -eq 0) {
            $PythonExe = "py"
            $PythonPrefixArgs = @("-3")
        }
    }
    $ErrorActionPreference = $prevEAP
}

if (-not $PythonExe -and (Get-Command python -ErrorAction SilentlyContinue)) {
    $PythonExe = "python"
    $PythonPrefixArgs = @()
}

if (-not $PythonExe) {
    throw "Python 3.12 is required. Install from https://www.python.org/downloads/windows/ and add to PATH."
}

$pyVersion = (& $PythonExe @PythonPrefixArgs --version 2>&1) -join " "
if ($LASTEXITCODE -ne 0) {
    throw "Failed to run Python executable '$PythonExe'."
}
Write-Host "[1/11] Python detected: $pyVersion" -ForegroundColor Green

# 2. Check Node.js and npm
if (-not (Get-Command node -ErrorAction SilentlyContinue)) {
    throw "Node.js 20+ LTS is required. Install from https://nodejs.org/."
}
if (-not (Get-Command npm -ErrorAction SilentlyContinue)) {
    throw "npm is required. Reinstall Node.js 20+ LTS from https://nodejs.org/."
}
$nodeVersion = (node --version) -join " "
$npmVersion = (npm --version) -join " "
Write-Host "[2/11] Node detected: $nodeVersion, npm $npmVersion" -ForegroundColor Green

# 3. Create virtual environment inside backend\.venv if missing
if (-not (Test-Path $VenvPython)) {
    Write-Host "[3/11] Creating Python virtual environment at backend\.venv ..." -ForegroundColor Cyan
    $venvArgs = $PythonPrefixArgs + @("-m", "venv", $VenvDir)
    Invoke-Checked -FilePath $PythonExe -Arguments $venvArgs -ErrorMessage "Failed to create Python virtual environment"
} else {
    Write-Host "[3/11] Reusing existing virtual environment at backend\.venv" -ForegroundColor Yellow
}

# 4. Install Python dependencies
Write-Host "[4/11] Installing backend Python dependencies ..." -ForegroundColor Cyan
Invoke-Checked -FilePath $VenvPython -Arguments @("-m", "pip", "install", "--upgrade", "pip") -ErrorMessage "Failed to upgrade pip"
Invoke-Checked -FilePath $VenvPython -Arguments @("-m", "pip", "install", "-r", (Join-Path $BackendDir "requirements.txt")) -ErrorMessage "Failed to install backend Python dependencies"

# 5. Install frontend npm dependencies
Write-Host "[5/11] Installing frontend npm dependencies ..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
    if (Test-Path (Join-Path $RepoRoot "package-lock.json")) {
        Invoke-Checked -FilePath "npm" -Arguments @("ci") -ErrorMessage "npm ci failed"
    } else {
        Invoke-Checked -FilePath "npm" -Arguments @("install") -ErrorMessage "npm install failed"
    }
} finally {
    Pop-Location
}

# 6. Create backend\.env if missing
if (-not (Test-Path $EnvFile)) {
    Copy-Item $EnvExample $EnvFile
    Write-Host "[6/11] Created backend\.env from backend\.env.example" -ForegroundColor Green
} else {
    Write-Host "[6/11] backend\.env already exists - preserving your configuration." -ForegroundColor Yellow
}

# 7. Generate missing secrets (idempotent)
Write-Host "[7/11] Ensuring DJANGO_SECRET_KEY and FIELD_ENCRYPTION_KEY are set ..." -ForegroundColor Cyan
& (Join-Path $PSScriptRoot "generate-secrets.ps1")

# 8. Ensure local SQLite + sync defaults when DATABASE_URL is empty
$env:DJANGO_SETTINGS_MODULE = "config.settings.local"

# 9. Generate and apply database migrations
Write-Host "[8/11] Running makemigrations and migrate ..." -ForegroundColor Cyan
Push-Location $BackendDir
try {
    Invoke-Checked -FilePath $VenvPython -Arguments @("manage.py", "makemigrations") -ErrorMessage "makemigrations failed"
    Invoke-Checked -FilePath $VenvPython -Arguments @("manage.py", "migrate") -ErrorMessage "migrate failed"

    # 10. Seed the 12 workflow templates
    Write-Host "[9/11] Seeding workflow templates ..." -ForegroundColor Cyan
    Invoke-Checked -FilePath $VenvPython -Arguments @("manage.py", "seed_templates") -ErrorMessage "seed_templates failed"

    # 11. Run Django system checks
    Write-Host "[10/11] Running Django system check ..." -ForegroundColor Cyan
    Invoke-Checked -FilePath $VenvPython -Arguments @("manage.py", "check") -ErrorMessage "Django system check failed"
} finally {
    Pop-Location
}

# 12. Build frontend to verify TypeScript and Vite bundle
Write-Host "[11/11] Building frontend (npx tsc --noEmit; npm run build) ..." -ForegroundColor Cyan
Push-Location $RepoRoot
try {
    Invoke-Checked -FilePath "npx" -Arguments @("tsc", "--noEmit") -ErrorMessage "TypeScript typecheck failed"
    Invoke-Checked -FilePath "npm" -Arguments @("run", "build") -ErrorMessage "Frontend production build failed"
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
