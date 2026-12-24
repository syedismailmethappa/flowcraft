# Starts the Django backend locally on http://127.0.0.1:8000 using config.settings.local
# Reads backend\.env permanently via config.env without overwriting existing OS environment variables.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

param(
    [int]$Port = 8000
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$EnvFile = Join-Path $BackendDir ".env"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $EnvFile)) {
    throw "Missing backend\.env. Copy backend\.env.example to backend\.env or run .\scripts\setup-windows.ps1 first."
}

if (-not (Test-Path $VenvPython)) {
    throw "Virtual environment not found at $VenvPython. Run .\scripts\setup-windows.ps1 first."
}

if (-not $env:DJANGO_SETTINGS_MODULE) {
    $env:DJANGO_SETTINGS_MODULE = "config.settings.local"
}

Push-Location $BackendDir
try {
    Write-Host "Starting FlowCraft Django backend at http://127.0.0.1:$Port (settings: $($env:DJANGO_SETTINGS_MODULE)) ..." -ForegroundColor Cyan
    & $VenvPython manage.py runserver "127.0.0.1:$Port"
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
