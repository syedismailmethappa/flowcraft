# Runs Django checks and pytest test suite against config.settings.testing (in-memory SQLite).
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    throw "Virtual environment not found. Run .\scripts\setup-windows.ps1 first."
}

$env:DJANGO_SETTINGS_MODULE = "config.settings.testing"
Push-Location $BackendDir
try {
    Write-Host "Running Django checks ..." -ForegroundColor Cyan
    & $VenvPython manage.py check
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
    Write-Host "Running pytest suite ..." -ForegroundColor Cyan
    & $VenvPython -m pytest -v
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
