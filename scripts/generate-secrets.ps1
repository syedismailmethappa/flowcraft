# Generates missing DJANGO_SECRET_KEY and FIELD_ENCRYPTION_KEY in backend/.env.
# Idempotent: existing non-empty values are NEVER overwritten so encrypted credentials remain readable.

$ErrorActionPreference = "Stop"

$RepoRoot = Split-Path -Parent $PSScriptRoot
$BackendDir = Join-Path $RepoRoot "backend"
$EnvFile = Join-Path $BackendDir ".env"
$EnvExample = Join-Path $BackendDir ".env.example"
$VenvPython = Join-Path $BackendDir ".venv\Scripts\python.exe"

if (-not (Test-Path $EnvFile)) {
    if (-not (Test-Path $EnvExample)) {
        throw "backend\.env.example not found."
    }
    Copy-Item $EnvExample $EnvFile
    Write-Host "Created backend\.env from backend\.env.example" -ForegroundColor Cyan
}

$PythonCmd = if (Test-Path $VenvPython) { $VenvPython } else { "python" }

$Content = Get-Content -Path $EnvFile -Raw
$Lines = $Content -split "`r?`n"

function Get-EnvValue([string[]]$AllLines, [string]$Key) {
    foreach ($line in $AllLines) {
        if ($line -match "^\s*$([regex]::Escape($Key))=(.*)$") {
            return $Matches[1].Trim()
        }
    }
    return ""
}

function Set-EnvValue([string[]]$AllLines, [string]$Key, [string]$Value) {
    $Updated = $false
    $Result = foreach ($line in $AllLines) {
        if ($line -match "^\s*$([regex]::Escape($Key))=") {
            $Updated = $true
            "$Key=$Value"
        } else {
            $line
        }
    }
    if (-not $Updated) {
        $Result += "$Key=$Value"
    }
    return ,$Result
}

$CurrentSecret = Get-EnvValue $Lines "DJANGO_SECRET_KEY"
if ([string]::IsNullOrWhiteSpace($CurrentSecret)) {
    $NewSecret = & $PythonCmd -c "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())" 2>$null
    if (-not $NewSecret) {
        $NewSecret = & $PythonCmd -c "import secrets; print(secrets.token_urlsafe(50))"
    }
    $Lines = Set-EnvValue $Lines "DJANGO_SECRET_KEY" $NewSecret.Trim()
    Write-Host "Generated DJANGO_SECRET_KEY in backend\.env" -ForegroundColor Green
} else {
    Write-Host "DJANGO_SECRET_KEY already set — leaving unchanged." -ForegroundColor Yellow
}

$CurrentFernet = Get-EnvValue $Lines "FIELD_ENCRYPTION_KEY"
if ([string]::IsNullOrWhiteSpace($CurrentFernet)) {
    $NewFernet = & $PythonCmd -c "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())" 2>$null
    if (-not $NewFernet) {
        $NewFernet = & $PythonCmd -c "import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())"
    }
    $Lines = Set-EnvValue $Lines "FIELD_ENCRYPTION_KEY" $NewFernet.Trim()
    Write-Host "Generated FIELD_ENCRYPTION_KEY in backend\.env" -ForegroundColor Green
} else {
    Write-Host "FIELD_ENCRYPTION_KEY already set — leaving unchanged (safe for existing encrypted credentials)." -ForegroundColor Yellow
}

Set-Content -Path $EnvFile -Value ($Lines -join "`r`n") -Encoding UTF8
Write-Host "Secret check complete." -ForegroundColor Cyan
