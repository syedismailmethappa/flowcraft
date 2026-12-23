# Starts the Vite React frontend locally on http://localhost:3000
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
Push-Location $RepoRoot
try {
    if (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) {
        throw "node_modules not found. Run .\scripts\setup-windows.ps1 first."
    }
    Write-Host "Starting FlowCraft AI frontend at http://localhost:3000 ..." -ForegroundColor Cyan
    npm run dev '--' --port 3000 --host 127.0.0.1
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
