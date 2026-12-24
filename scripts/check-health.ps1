# Checks FlowCraft AI backend health, database, Redis, integrations, and frontend port.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

param(
    [string]$BackendUrl = "",
    [int]$BackendPort = 8000,
    [int]$FrontendPort = 3000
)

$ErrorActionPreference = "Continue"

if ($BackendUrl -eq "") {
    $BackendUrl = "http://127.0.0.1:$BackendPort"
}
$BackendUrl = $BackendUrl.TrimEnd("/")

function Test-LocalPort {
    param([int]$Port)
    $client = $null
    try {
        $client = New-Object System.Net.Sockets.TcpClient
        $iar = $client.BeginConnect("127.0.0.1", $Port, $null, $null)
        $ok = $iar.AsyncWaitHandle.WaitOne(600, $false)
        if ($ok -and $client.Connected) {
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

Write-Host "=== FlowCraft AI Health Check ===" -ForegroundColor Cyan
Write-Host "Backend URL : $BackendUrl/api/health/"

$backendOk = $false
try {
    $resp = Invoke-RestMethod -Uri "$BackendUrl/api/health/" -Method Get -TimeoutSec 5
    $backendOk = $true
    Write-Host ("Status      : {0}" -f $resp.status) -ForegroundColor $(if ($resp.status -eq "ok") { "Green" } else { "Yellow" })
    Write-Host ("Database    : {0} ({1})" -f $resp.database, $resp.database_engine)
    Write-Host ("Exec Mode   : {0}" -f $resp.execution_mode)
    Write-Host ("Redis       : {0} (configured={1}, connected={2})" -f $resp.redis, $resp.redis_configured, $resp.redis_connected)
    Write-Host ("Gemini      : configured={0}" -f $resp.gemini_configured)
    Write-Host ("Gmail       : configured={0}" -f $resp.gmail_configured)
    Write-Host ("Timezone    : {0}" -f $resp.time_zone)
    Write-Host ("Version     : {0}" -f $resp.version)
} catch {
    Write-Host ("Status      : UNREACHABLE ({0})" -f $_.Exception.Message) -ForegroundColor Red
}

$feOpen = Test-LocalPort -Port $FrontendPort
if ($feOpen) {
    Write-Host ("Frontend    : LISTENING on http://localhost:{0}" -f $FrontendPort) -ForegroundColor Green
} else {
    $altOpen = Test-LocalPort -Port 5173
    if ($altOpen) {
        Write-Host "Frontend    : LISTENING on http://localhost:5173 (fallback port)" -ForegroundColor Yellow
    } else {
        Write-Host ("Frontend    : NOT LISTENING on port {0}" -f $FrontendPort) -ForegroundColor Yellow
    }
}

if (-not $backendOk) {
    exit 1
}
exit 0
