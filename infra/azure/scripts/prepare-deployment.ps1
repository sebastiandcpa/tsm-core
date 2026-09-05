<#
.SYNOPSIS
    Local pre-deployment parameter validation. Deploys nothing.

.DESCRIPTION
    Checks that the values a real deployment would need are present and
    plausible (SECRET_KEY length, connection string shape, image tag is not
    left as the placeholder) without ever calling Azure and without
    printing secret values to the console. Fails fast on the first problem.

.PARAMETER SecretKey
    The SECRET_KEY value intended for deployment (validated, never echoed).

.PARAMETER DatabaseUrl
    The DATABASE_URL value intended for deployment (validated, never echoed).

.PARAMETER ContainerImage
    Full image reference, e.g. ghcr.io/org/tsm-core-api:2026.09.04.

.NOTES
    Run from anywhere:
        powershell -File infra\azure\scripts\prepare-deployment.ps1 `
            -SecretKey $env:DEPLOY_SECRET_KEY `
            -DatabaseUrl $env:DEPLOY_DATABASE_URL `
            -ContainerImage 'ghcr.io/org/tsm-core-api:2026.09.04'

    Pass values via environment variables or a secret store, never as
    literal text in a saved command history.
#>

param(
    [string]$SecretKey,
    [string]$DatabaseUrl,
    [string]$ContainerImage
)

$ErrorActionPreference = 'Stop'
$problems = @()

if ([string]::IsNullOrWhiteSpace($SecretKey)) {
    $problems += 'SECRET_KEY is not set.'
} elseif ($SecretKey.Length -lt 32) {
    $problems += "SECRET_KEY is only $($SecretKey.Length) characters; production requires at least 32."
} elseif ($SecretKey -eq 'GENERATE_A_NEW_RANDOM_SECRET') {
    $problems += 'SECRET_KEY is still the placeholder from .env.container.example — generate a real value.'
}

if ([string]::IsNullOrWhiteSpace($DatabaseUrl)) {
    $problems += 'DATABASE_URL is not set.'
} else {
    if ($DatabaseUrl -notmatch '^postgres(ql)?://') {
        $problems += 'DATABASE_URL does not look like a PostgreSQL connection string.'
    }
    if ($DatabaseUrl -match '@(host|host-pooler|hostname|localhost\.example)[:/]') {
        $problems += 'DATABASE_URL still contains a documentation placeholder host.'
    }
    if ($DatabaseUrl -notmatch 'sslmode=require') {
        $problems += 'DATABASE_URL does not set sslmode=require — required for any non-local database.'
    }
}

if ([string]::IsNullOrWhiteSpace($ContainerImage)) {
    $problems += 'ContainerImage is not set.'
} elseif ($ContainerImage -match 'REPLACE_ME') {
    $problems += 'ContainerImage is still the parameters.example.json placeholder.'
}

if ($problems.Count -gt 0) {
    Write-Host 'Deployment is NOT ready:' -ForegroundColor Red
    foreach ($problem in $problems) {
        Write-Host "  - $problem" -ForegroundColor Red
    }
    exit 1
}

Write-Host 'All supplied deployment parameters passed local validation.' -ForegroundColor Green
Write-Host 'This script did not contact Azure and did not deploy anything.' -ForegroundColor Green
