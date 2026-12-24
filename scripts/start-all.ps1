# Starts FlowCraft AI services locally (Windows 11 + optional Ubuntu WSL2 for Redis/Celery).
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.
# Never modifies backend\.env or deletes backend\db.sqlite3.

param(
    [ValidateSet("celery", "sync")]
    [string]$Mode = "celery",
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 3000,
    [string]$WslDistro = "",
    [switch]$SkipFrontend,
    [switch]$SkipRedis
)

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$EnvFile = Join-Path $BackendDir ".env"
$PidDir = Join-Path $RepoRoot ".flowcraft-pids"
$StateFile = Join-Path $PidDir "state.json"
$LogDir = Join-Path $PidDir "logs"

function Write-Step {
    param([string]$Message)
    Write-Host "[FlowCraft] $Message" -ForegroundColor Cyan
}

function Write-Warn {
    param([string]$Message)
    Write-Host "[FlowCraft] WARNING: $Message" -ForegroundColor Yellow
}

function Read-DotEnvMap {
    param([string]$Path)
    $map = @{}
    if (-not (Test-Path $Path)) {
        return $map
    }
    $lines = Get-Content -Path $Path -Encoding UTF8
    foreach ($line in $lines) {
        $trimmed = $line.Trim()
        if ($trimmed -eq "" -or $trimmed.StartsWith("#")) {
            continue
        }
        $eqIdx = $trimmed.IndexOf("=")
        if ($eqIdx -lt 1) {
            continue
        }
        $key = $trimmed.Substring(0, $eqIdx).Trim()
        $val = $trimmed.Substring($eqIdx + 1).Trim()
        if (($val.StartsWith('"') -and $val.EndsWith('"')) -or ($val.StartsWith("'") -and $val.EndsWith("'"))) {
            if ($val.Length -ge 2) {
                $val = $val.Substring(1, $val.Length - 2)
            }
        }
        $map[$key] = $val
    }
    return $map
}

function Test-TcpPort {
    param(
        [string]$HostName = "127.0.0.1",
        [int]$Port,
        [int]$TimeoutMs = 600
    )
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect($HostName, $Port, $null, $null)
        $connected = $iar.AsyncWaitHandle.WaitOne($TimeoutMs, $false)
        if ($connected -and $client.Connected) {
            $client.EndConnect($iar)
            return $true
        }
        return $false
    } catch {
        return $false
    } finally {
        if ($null -ne $client) {
            $client.Close()
        }
    }
}

function Convert-ToWslPath {
    param([string]$WindowsPath)
    $full = [System.IO.Path]::GetFullPath($WindowsPath)
    $drive = $full.Substring(0, 1).ToLower()
    $rest = $full.Substring(2).Replace("\", "/")
    return "/mnt/$drive$rest"
}

function Get-WslDistroName {
    param([string]$Preferred)
    if ($Preferred -ne "") {
        return $Preferred
    }
    $raw = & wsl.exe -l -q 2>$null
    if ($LASTEXITCODE -ne 0 -or $null -eq $raw) {
        return ""
    }
    $clean = @()
    foreach ($entry in $raw) {
        $item = ($entry -replace "`0", "").Trim()
        if ($item -ne "" -and $item -notlike "docker-desktop*") {
            $clean += $item
        }
    }
    foreach ($item in $clean) {
        if ($item -like "Ubuntu*") {
            return $item
        }
    }
    if ($clean.Count -gt 0) {
        return $clean[0]
    }
    return ""
}

function Get-RedisHostPort {
    param([string]$RedisUrl)
    $result = @{ Host = "127.0.0.1"; Port = 6379 }
    if (-not $RedisUrl) {
        return $result
    }
    try {
        $uri = [System.Uri]$RedisUrl
        if ($uri.Host) {
            $result.Host = $uri.Host
        }
        if ($uri.Port -gt 0) {
            $result.Port = $uri.Port
        }
    } catch {
        # Fall back to defaults; Django validates the full URL.
    }
    return $result
}

function Get-EffectiveEnvValue {
    param(
        [hashtable]$DotEnv,
        [string]$Key
    )
    $osVal = [Environment]::GetEnvironmentVariable($Key)
    if ($null -ne $osVal -and $osVal.Trim() -ne "") {
        return $osVal.Trim()
    }
    if ($DotEnv.ContainsKey($Key)) {
        return [string]$DotEnv[$Key]
    }
    return ""
}

function Save-State {
    param([hashtable]$State)
    if (-not (Test-Path $PidDir)) {
        New-Item -ItemType Directory -Path $PidDir -Force | Out-Null
    }
    $json = $State | ConvertTo-Json -Depth 5
    Set-Content -Path $StateFile -Value $json -Encoding UTF8
}

if (-not (Test-Path $EnvFile)) {
    throw "Missing backend\.env. Copy backend\.env.example to backend\.env or run .\scripts\setup-windows.ps1 first."
}

if (-not (Test-Path $LogDir)) {
    New-Item -ItemType Directory -Path $LogDir -Force | Out-Null
}

$envMap = Read-DotEnvMap -Path $EnvFile
$configuredMode = (Get-EffectiveEnvValue -DotEnv $envMap -Key "EXECUTION_MODE").ToLower()
$redisUrl = Get-EffectiveEnvValue -DotEnv $envMap -Key "REDIS_URL"
$winVenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"
$winVenvCelery = Join-Path $BackendDir ".venv\Scripts\celery.exe"

Write-Step "Starting FlowCraft AI in '$Mode' mode (backend\.env EXECUTION_MODE='$configuredMode') ..."

if ($Mode -eq "celery") {
    if ($redisUrl -eq "" -or (-not ($redisUrl.StartsWith("redis://") -or $redisUrl.StartsWith("rediss://")))) {
        throw "Celery mode requires a valid REDIS_URL (starting with redis:// or rediss://) in backend\.env."
    }
    if ($configuredMode -ne "" -and $configuredMode -ne "celery") {
        Write-Warn "backend\.env currently sets EXECUTION_MODE=$configuredMode. Passing EXECUTION_MODE=celery to started processes without editing backend\.env."
    }
} else {
    if ($configuredMode -ne "" -and $configuredMode -ne "sync") {
        Write-Warn "backend\.env currently sets EXECUTION_MODE=$configuredMode. Passing EXECUTION_MODE=sync to the Django process without editing backend\.env."
    }
}

$state = @{
    started_at = (Get-Date).ToString("o")
    mode = $Mode
    backend_port = $BackendPort
    frontend_port = $FrontendPort
    wsl_distro = ""
    windows_pids = @()
    wsl_services = @()
}

$wslPath = Convert-ToWslPath -WindowsPath $BackendDir
$hasWsl = $null -ne (Get-Command wsl.exe -ErrorAction SilentlyContinue)
$distro = ""
$useWslForBackend = $false

if ($Mode -eq "celery" -and $hasWsl) {
    $distro = Get-WslDistroName -Preferred $WslDistro
    if ($distro -ne "") {
        $state.wsl_distro = $distro
        $useWslForBackend = $true
        Write-Step "Detected WSL2 distribution: $distro"
    }
}

$redisEndpoint = Get-RedisHostPort -RedisUrl $redisUrl
if ($Mode -eq "celery" -and (-not $SkipRedis)) {
    if (Test-TcpPort -HostName $redisEndpoint.Host -Port $redisEndpoint.Port) {
        Write-Step "Redis is already listening at $($redisEndpoint.Host):$($redisEndpoint.Port)."
    } elseif ($useWslForBackend) {
        Write-Step "Starting Redis in WSL2 ($distro) ..."
        & wsl.exe -d $distro -- bash -lc "if command -v redis-cli >/dev/null 2>&1 && redis-cli ping >/dev/null 2>&1; then exit 0; fi; if command -v service >/dev/null 2>&1; then service redis-server start >/dev/null 2>&1 || true; fi; if ! (command -v redis-cli >/dev/null 2>&1 && redis-cli ping >/dev/null 2>&1) && command -v redis-server >/dev/null 2>&1; then nohup redis-server --daemonize yes >/dev/null 2>&1 || true; fi"
        Start-Sleep -Seconds 2
        if (-not (Test-TcpPort -HostName $redisEndpoint.Host -Port $redisEndpoint.Port)) {
            throw "Redis failed to start at $($redisEndpoint.Host):$($redisEndpoint.Port). Install redis-server in WSL2 ($distro) or run in sync mode: .\scripts\start-all.ps1 -Mode sync"
        }
        Write-Step "Redis is ready at $($redisEndpoint.Host):$($redisEndpoint.Port)."
    } else {
        throw "Redis is not reachable at $($redisEndpoint.Host):$($redisEndpoint.Port) and no WSL2 distro was detected. Start Redis or use -Mode sync."
    }
}

function Resolve-WslVenvCmd {
    param([string]$DistroName, [string]$BackendWslPath)
    $probe = "if [ -x `$HOME/flowcraft-venv/bin/python ]; then echo `$HOME/flowcraft-venv; elif [ -x '$BackendWslPath/.venv/bin/python' ]; then echo '$BackendWslPath/.venv'; fi"
    $venvPath = (& wsl.exe -d $DistroName -- bash -lc $probe 2>$null | Select-Object -First 1)
    if ($null -eq $venvPath) {
        return ""
    }
    return $venvPath.Trim()
}

$wslVenv = ""
if ($useWslForBackend) {
    $wslVenv = Resolve-WslVenvCmd -DistroName $distro -BackendWslPath $wslPath
    if ($wslVenv -eq "") {
        throw "No Python virtualenv found in WSL2 ($distro). Expected ~/flowcraft-venv or $wslPath/.venv."
    }
    Write-Step "Using WSL2 virtualenv: $wslVenv"
}

# Start Django Backend
if (Test-TcpPort -HostName "127.0.0.1" -Port $BackendPort) {
    Write-Warn "Port $BackendPort is already in use. Skipping duplicate Django start."
} elseif ($useWslForBackend) {
    Write-Step "Starting Django backend in WSL2 on http://127.0.0.1:$BackendPort ..."
    $backendOut = Join-Path $LogDir "backend.out.log"
    $backendErr = Join-Path $LogDir "backend.err.log"
    $wslCmd = "cd '$wslPath' && export DJANGO_SETTINGS_MODULE=config.settings.local && export EXECUTION_MODE=celery && exec '$wslVenv/bin/python' manage.py runserver 0.0.0.0:$BackendPort"
    $proc = Start-Process -FilePath "wsl.exe" -ArgumentList @("-d", $distro, "--", "bash", "-lc", $wslCmd) -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr -PassThru -WindowStyle Minimized
    $state.windows_pids += @{ name = "django"; pid = $proc.Id }
    $state.wsl_services += @{ name = "django"; pattern = "manage.py runserver 0.0.0.0:$BackendPort" }
} else {
    if (-not (Test-Path $winVenvPython)) {
        throw "Windows virtualenv not found at $winVenvPython. Run .\scripts\setup-windows.ps1 first."
    }
    Write-Step "Starting Django backend on http://127.0.0.1:$BackendPort ($Mode mode) ..."
    $backendOut = Join-Path $LogDir "backend.out.log"
    $backendErr = Join-Path $LogDir "backend.err.log"
    $prevSettings = $env:DJANGO_SETTINGS_MODULE
    $prevMode = $env:EXECUTION_MODE
    try {
        $env:DJANGO_SETTINGS_MODULE = "config.settings.local"
        $env:EXECUTION_MODE = $Mode
        $proc = Start-Process -FilePath $winVenvPython -ArgumentList @("manage.py", "runserver", "127.0.0.1:$BackendPort") -WorkingDirectory $BackendDir -RedirectStandardOutput $backendOut -RedirectStandardError $backendErr -PassThru -WindowStyle Minimized
        $state.windows_pids += @{ name = "django"; pid = $proc.Id }
    } finally {
        $env:DJANGO_SETTINGS_MODULE = $prevSettings
        $env:EXECUTION_MODE = $prevMode
    }
}

# Start Celery Worker & Beat (celery mode only)
if ($Mode -eq "celery") {
    if ($useWslForBackend) {
        $existingWorker = (& wsl.exe -d $distro -- bash -lc "pgrep -f 'celery.*-A config worker' >/dev/null 2>&1 && echo YES || echo NO" 2>$null | Select-Object -First 1)
        if ($existingWorker -and $existingWorker.Trim() -eq "YES") {
            Write-Warn "Celery worker appears to be running in WSL2. Skipping duplicate start."
        } else {
            Write-Step "Starting Celery worker in WSL2 ..."
            $workerOut = Join-Path $LogDir "worker.out.log"
            $workerErr = Join-Path $LogDir "worker.err.log"
            $workerCmd = "cd '$wslPath' && export DJANGO_SETTINGS_MODULE=config.settings.local && export EXECUTION_MODE=celery && exec '$wslVenv/bin/celery' -A config worker -l info"
            $workerProc = Start-Process -FilePath "wsl.exe" -ArgumentList @("-d", $distro, "--", "bash", "-lc", $workerCmd) -RedirectStandardOutput $workerOut -RedirectStandardError $workerErr -PassThru -WindowStyle Minimized
            $state.windows_pids += @{ name = "celery-worker"; pid = $workerProc.Id }
            $state.wsl_services += @{ name = "celery-worker"; pattern = "celery.*-A config worker" }
        }

        $existingBeat = (& wsl.exe -d $distro -- bash -lc "pgrep -f 'celery.*-A config beat' >/dev/null 2>&1 && echo YES || echo NO" 2>$null | Select-Object -First 1)
        if ($existingBeat -and $existingBeat.Trim() -eq "YES") {
            Write-Warn "Celery Beat appears to be running in WSL2. Skipping duplicate start."
        } else {
            Write-Step "Starting Celery Beat scheduler in WSL2 ..."
            $beatOut = Join-Path $LogDir "beat.out.log"
            $beatErr = Join-Path $LogDir "beat.err.log"
            $beatCmd = "cd '$wslPath' && export DJANGO_SETTINGS_MODULE=config.settings.local && export EXECUTION_MODE=celery && exec '$wslVenv/bin/celery' -A config beat -l info"
            $beatProc = Start-Process -FilePath "wsl.exe" -ArgumentList @("-d", $distro, "--", "bash", "-lc", $beatCmd) -RedirectStandardOutput $beatOut -RedirectStandardError $beatErr -PassThru -WindowStyle Minimized
            $state.windows_pids += @{ name = "celery-beat"; pid = $beatProc.Id }
            $state.wsl_services += @{ name = "celery-beat"; pattern = "celery.*-A config beat" }
        }
    } elseif (Test-Path $winVenvCelery) {
        Write-Step "WSL2 not detected; starting Windows Celery worker (solo pool) and Beat ..."
        $workerOut = Join-Path $LogDir "worker.out.log"
        $workerErr = Join-Path $LogDir "worker.err.log"
        $beatOut = Join-Path $LogDir "beat.out.log"
        $beatErr = Join-Path $LogDir "beat.err.log"
        $prevSettings = $env:DJANGO_SETTINGS_MODULE
        $prevMode = $env:EXECUTION_MODE
        try {
            $env:DJANGO_SETTINGS_MODULE = "config.settings.local"
            $env:EXECUTION_MODE = "celery"
            $workerProc = Start-Process -FilePath $winVenvCelery -ArgumentList @("-A", "config", "worker", "--pool=solo", "-l", "info") -WorkingDirectory $BackendDir -RedirectStandardOutput $workerOut -RedirectStandardError $workerErr -PassThru -WindowStyle Minimized
            $beatProc = Start-Process -FilePath $winVenvCelery -ArgumentList @("-A", "config", "beat", "-l", "info") -WorkingDirectory $BackendDir -RedirectStandardOutput $beatOut -RedirectStandardError $beatErr -PassThru -WindowStyle Minimized
            $state.windows_pids += @{ name = "celery-worker"; pid = $workerProc.Id }
            $state.windows_pids += @{ name = "celery-beat"; pid = $beatProc.Id }
        } finally {
            $env:DJANGO_SETTINGS_MODULE = $prevSettings
            $env:EXECUTION_MODE = $prevMode
        }
    } else {
        throw "Celery executable not found at $winVenvCelery and WSL2 is unavailable."
    }
}

# Start React Frontend on Windows
if (-not $SkipFrontend) {
    if (Test-TcpPort -HostName "127.0.0.1" -Port $FrontendPort) {
        Write-Warn "Port $FrontendPort is already in use. Skipping duplicate frontend start."
    } else {
        $npmCmd = Get-Command npm.cmd -ErrorAction SilentlyContinue
        if ($null -eq $npmCmd) {
            $npmCmd = Get-Command npm -ErrorAction SilentlyContinue
        }
        if ($null -eq $npmCmd) {
            throw "npm not found on PATH. Install Node.js 22 LTS first."
        }
        if (-not (Test-Path (Join-Path $RepoRoot "node_modules"))) {
            throw "node_modules not found. Run npm ci or .\scripts\setup-windows.ps1 first."
        }
        Write-Step "Starting React frontend on http://localhost:$FrontendPort ..."
        $feOut = Join-Path $LogDir "frontend.out.log"
        $feErr = Join-Path $LogDir "frontend.err.log"
        $feProc = Start-Process -FilePath $npmCmd.Source -ArgumentList @("run", "dev", "--", "--port", "$FrontendPort") -WorkingDirectory $RepoRoot -RedirectStandardOutput $feOut -RedirectStandardError $feErr -PassThru -WindowStyle Minimized
        $state.windows_pids += @{ name = "frontend"; pid = $feProc.Id }
    }
}

Save-State -State $state

Write-Step "Startup complete. Waiting briefly for health check ..."
Start-Sleep -Seconds 3
$healthScript = Join-Path $PSScriptRoot "check-health.ps1"
if (Test-Path $healthScript) {
    & $healthScript -BackendPort $BackendPort -FrontendPort $FrontendPort
}
Write-Step "Logs are written to: $LogDir"
Write-Step "To stop FlowCraft-managed services: .\scripts\stop-all.ps1"
