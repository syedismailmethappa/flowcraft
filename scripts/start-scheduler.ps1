# Starts the optional Celery Beat scheduler (requires Redis and EXECUTION_MODE=celery in backend\.env).
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvCelery = Join-Path $BackendDir ".venv\Scripts\celery.exe"

if (-not (Test-Path $VenvCelery)) {
    throw "Celery executable not found. Run .\scripts\setup-windows.ps1 first."
}

$env:DJANGO_SETTINGS_MODULE = "config.settings.local"
Push-Location $BackendDir
try {
    Write-Host "Starting Celery Beat scheduler ..." -ForegroundColor Cyan
    & $VenvCelery -A config beat -l info
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
