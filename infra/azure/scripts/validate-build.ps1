<#
.SYNOPSIS
    Local build validation before any Azure deployment attempt.

.DESCRIPTION
    Runs the same checks CI runs (frontend typecheck/build, backend
    compileall, optionally a local Docker build) and fails fast on the
    first error. Provisions nothing, requires no secrets, and does not
    touch any external service other than npm/pip package resolution.

.NOTES
    Run from the repository root:
        powershell -File infra\azure\scripts\validate-build.ps1
#>

$ErrorActionPreference = 'Stop'

function Invoke-Step {
    param(
        [string]$Name,
        [scriptblock]$Action
    )
    Write-Host "==> $Name" -ForegroundColor Cyan
    & $Action
    if ($LASTEXITCODE -ne 0 -and $null -ne $LASTEXITCODE) {
        Write-Host "FAILED: $Name (exit code $LASTEXITCODE)" -ForegroundColor Red
        exit 1
    }
}

$repoRoot = Resolve-Path (Join-Path $PSScriptRoot '..\..\..')

Invoke-Step 'Frontend: npm ci' {
    Push-Location (Join-Path $repoRoot 'frontend')
    try { npm ci } finally { Pop-Location }
}

Invoke-Step 'Frontend: npm run typecheck' {
    Push-Location (Join-Path $repoRoot 'frontend')
    try { npm run typecheck } finally { Pop-Location }
}

Invoke-Step 'Frontend: npm run build' {
    Push-Location (Join-Path $repoRoot 'frontend')
    try { npm run build } finally { Pop-Location }
}

Invoke-Step 'Backend: compileall' {
    Push-Location (Join-Path $repoRoot 'backend')
    try { & '..\.venv\Scripts\python.exe' -m compileall -q . } finally { Pop-Location }
}

$dockerAvailable = $null -ne (Get-Command docker -ErrorAction SilentlyContinue)
if ($dockerAvailable) {
    try {
        docker version *> $null
        $dockerAvailable = ($LASTEXITCODE -eq 0)
    } catch {
        $dockerAvailable = $false
    }
}

if ($dockerAvailable) {
    Invoke-Step 'Docker: build local image (tsm-core-api:validate)' {
        Push-Location $repoRoot
        try { docker build -t tsm-core-api:validate . } finally { Pop-Location }
    }
} else {
    Write-Host '==> Docker: SKIPPED (daemon not reachable) — report as NOT VERIFIED, do not assume PASS' -ForegroundColor Yellow
}

Write-Host 'All local build validation steps passed.' -ForegroundColor Green
