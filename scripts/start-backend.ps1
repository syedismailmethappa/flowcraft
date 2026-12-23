# Starts the Django backend locally on http://127.0.0.1:8000 using config.settings.local
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $VenvPython)) {
    throw "Virtual environment not found. Run .\scripts\setup-windows.ps1 first."
}

$env:DJANGO_SETTINGS_MODULE = "config.settings.local"
Push-Location $BackendDir
try {
    Write-Host "Starting FlowCraft Django backend at http://127.0.0.1:8000 ..." -ForegroundColor Cyan
    & $VenvPython manage.py runserver 127.0.0.1:8000
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
