# Generates missing DJANGO_SECRET_KEY and FIELD_ENCRYPTION_KEY in backend/.env.
# Idempotent: existing non-empty values are NEVER overwritten so encrypted credentials remain readable.
# Compatible with Windows PowerShell 5.1 and PowerShell 7+.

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

if (Test-Path $VenvPython) {
    $PythonCmd = $VenvPython
} else {
    $PythonCmd = "python"
}

$Content = Get-Content -Path $EnvFile -Raw
if ($null -eq $Content) {
    $Content = ""
}
$Lines = @($Content -split "`r?`n")

function Get-EnvValue {
    param(
        [string[]]$AllLines,
        [string]$Key
    )
    $escapedKey = [regex]::Escape($Key)
    foreach ($line in $AllLines) {
        if ($line -match "^\s*$escapedKey=(.*)$") {
            return $Matches[1].Trim()
        }
    }
    return ""
}

function Set-EnvValue {
    param(
        [string[]]$AllLines,
        [string]$Key,
        [string]$Value
    )
    $escapedKey = [regex]::Escape($Key)
    $Updated = $false
    $Result = New-Object System.Collections.Generic.List[string]
    foreach ($line in $AllLines) {
        if ($line -match "^\s*$escapedKey=") {
            $Updated = $true
            $Result.Add("$Key=$Value")
        } else {
            $Result.Add($line)
        }
    }
    if (-not $Updated) {
        $Result.Add("$Key=$Value")
    }
    return ,$Result.ToArray()
}

function Invoke-PythonCode {
    param([string]$Code)
    $prevEAP = $ErrorActionPreference
    $ErrorActionPreference = "Continue"
    try {
        $out = & $PythonCmd -c $Code 2>$null
        if ($LASTEXITCODE -eq 0 -and $out) {
            return ($out -join "").Trim()
        }
        return ""
    } catch {
        return ""
    } finally {
        $ErrorActionPreference = $prevEAP
    }
}

$CurrentSecret = Get-EnvValue -AllLines $Lines -Key "DJANGO_SECRET_KEY"
if ([string]::IsNullOrWhiteSpace($CurrentSecret)) {
    $NewSecret = Invoke-PythonCode -Code "from django.core.management.utils import get_random_secret_key; print(get_random_secret_key())"
    if ([string]::IsNullOrWhiteSpace($NewSecret)) {
        $NewSecret = Invoke-PythonCode -Code "import secrets; print(secrets.token_urlsafe(50))"
    }
    if ([string]::IsNullOrWhiteSpace($NewSecret)) {
        throw "Failed to generate DJANGO_SECRET_KEY using Python."
    }
    $Lines = Set-EnvValue -AllLines $Lines -Key "DJANGO_SECRET_KEY" -Value $NewSecret
    Write-Host "Generated DJANGO_SECRET_KEY in backend\.env" -ForegroundColor Green
} else {
    Write-Host "DJANGO_SECRET_KEY already set - leaving unchanged." -ForegroundColor Yellow
}

$CurrentFernet = Get-EnvValue -AllLines $Lines -Key "FIELD_ENCRYPTION_KEY"
if ([string]::IsNullOrWhiteSpace($CurrentFernet)) {
    $NewFernet = Invoke-PythonCode -Code "from cryptography.fernet import Fernet; print(Fernet.generate_key().decode())"
    if ([string]::IsNullOrWhiteSpace($NewFernet)) {
        $NewFernet = Invoke-PythonCode -Code "import base64, os; print(base64.urlsafe_b64encode(os.urandom(32)).decode())"
    }
    if ([string]::IsNullOrWhiteSpace($NewFernet)) {
        throw "Failed to generate FIELD_ENCRYPTION_KEY using Python."
    }
    $Lines = Set-EnvValue -AllLines $Lines -Key "FIELD_ENCRYPTION_KEY" -Value $NewFernet
    Write-Host "Generated FIELD_ENCRYPTION_KEY in backend\.env" -ForegroundColor Green
} else {
    Write-Host "FIELD_ENCRYPTION_KEY already set - leaving unchanged (safe for existing encrypted credentials)." -ForegroundColor Yellow
}

# Write backend/.env as UTF-8 without BOM so python-dotenv parses the first key cleanly
$Utf8NoBom = New-Object System.Text.UTF8Encoding($false)
[System.IO.File]::WriteAllText($EnvFile, ($Lines -join "`r`n"), $Utf8NoBom)
Write-Host "Secret check complete." -ForegroundColor Cyan
