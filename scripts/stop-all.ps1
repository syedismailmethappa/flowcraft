# Safely stops only FlowCraft-managed processes started by scripts\start-all.ps1.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

param(
    [switch]$StopRedis
)

$ErrorActionPreference = "Continue"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$PidDir = Join-Path $RepoRoot ".flowcraft-pids"
$StateFile = Join-Path $PidDir "state.json"

if (-not (Test-Path $StateFile)) {
    Write-Host "[FlowCraft] No PID state file found at $StateFile. Nothing to stop." -ForegroundColor Yellow
    exit 0
}

$raw = Get-Content -Path $StateFile -Raw -Encoding UTF8
$state = $raw | ConvertFrom-Json

$distro = ""
if ($state.wsl_distro) {
    $distro = [string]$state.wsl_distro
}

if ($state.wsl_services -and $distro -ne "") {
    foreach ($svc in $state.wsl_services) {
        $name = [string]$svc.name
        $pattern = [string]$svc.pattern
        if ($pattern -ne "") {
            Write-Host "[FlowCraft] Stopping WSL2 service '$name' in $distro ..." -ForegroundColor Cyan
            & wsl.exe -d $distro -- bash -lc "pkill -TERM -f '$pattern' >/dev/null 2>&1 || true"
        }
    }
    if ($StopRedis) {
        Write-Host "[FlowCraft] Stopping Redis in WSL2 ($distro) ..." -ForegroundColor Cyan
        & wsl.exe -d $distro -- bash -lc "if command -v service >/dev/null 2>&1; then service redis-server stop >/dev/null 2>&1 || true; fi"
    }
}

if ($state.windows_pids) {
    foreach ($entry in $state.windows_pids) {
        $name = [string]$entry.name
        $procId = [int]$entry.pid
        $proc = Get-Process -Id $procId -ErrorAction SilentlyContinue
        if ($null -ne $proc) {
            Write-Host "[FlowCraft] Stopping Windows process '$name' (PID $procId) ..." -ForegroundColor Cyan
            Stop-Process -Id $procId -Force -ErrorAction SilentlyContinue
        } else {
            Write-Host "[FlowCraft] Process '$name' (PID $procId) is already stopped." -ForegroundColor DarkGray
        }
    }
}

Remove-Item -Path $StateFile -Force -ErrorAction SilentlyContinue
Write-Host "[FlowCraft] Managed services stopped." -ForegroundColor Green
