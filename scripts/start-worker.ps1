# Starts the Celery worker (requires Redis and EXECUTION_MODE=celery in backend\.env).
# Note: On Windows 11 + WSL2, prefer running the worker inside Ubuntu WSL2 via .\scripts\start-all.ps1 -Mode celery.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$EnvFile = Join-Path $BackendDir ".env"
$VenvCelery = Join-Path $BackendDir ".venv\Scripts\celery.exe"

function Get-DotEnvValue {
    param([string]$Path, [string]$Key)
    if (-not (Test-Path $Path)) {
        return ""
    }
    foreach ($line in (Get-Content -Path $Path -Encoding UTF8)) {
        $trimmed = $line.Trim()
        if ($trimmed -eq "" -or $trimmed.StartsWith("#")) {
            continue
        }
        $idx = $trimmed.IndexOf("=")
        if ($idx -lt 1) {
            continue
        }
        $k = $trimmed.Substring(0, $idx).Trim()
        if ($k -eq $Key) {
            $v = $trimmed.Substring($idx + 1).Trim()
            return $v.Trim('"').Trim("'")
        }
    }
    return ""
}

if (-not (Test-Path $EnvFile)) {
    throw "Missing backend\.env. Copy backend\.env.example to backend\.env or run .\scripts\setup-windows.ps1 first."
}

$execMode = if ($env:EXECUTION_MODE) { $env:EXECUTION_MODE } else { Get-DotEnvValue -Path $EnvFile -Key "EXECUTION_MODE" }
$redisUrl = if ($env:REDIS_URL) { $env:REDIS_URL } else { Get-DotEnvValue -Path $EnvFile -Key "REDIS_URL" }

if ($execMode.ToLower() -ne "celery") {
    throw "EXECUTION_MODE is '$execMode'. Set EXECUTION_MODE=celery in backend\.env before starting the Celery worker."
}
if ($redisUrl -eq "" -or (-not ($redisUrl.StartsWith("redis://") -or $redisUrl.StartsWith("rediss://")))) {
    throw "Celery worker requires a valid REDIS_URL (redis:// or rediss://) in backend\.env."
}

if (-not (Test-Path $VenvCelery)) {
    throw "Celery executable not found at $VenvCelery. Run .\scripts\setup-windows.ps1 or use Ubuntu WSL2 via .\scripts\start-all.ps1 -Mode celery."
}

if (-not $env:DJANGO_SETTINGS_MODULE) {
    $env:DJANGO_SETTINGS_MODULE = "config.settings.local"
}

Push-Location $BackendDir
try {
    Write-Host "Starting Celery worker (Windows solo pool) ..." -ForegroundColor Cyan
    & $VenvCelery -A config worker --pool=solo -l info
    if ($LASTEXITCODE -ne 0) {
        exit $LASTEXITCODE
    }
} finally {
    Pop-Location
}
