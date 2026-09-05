<#
.SYNOPSIS
    Read-only Azure prerequisite check. Provisions nothing, ever.

.DESCRIPTION
    Verifies the Azure CLI is installed and an account is logged in, and
    optionally checks whether a named resource group already exists. Every
    check is read-only (`az account show`, `az group show`) — this script
    never creates, modifies, or deletes an Azure resource, and never spends
    money.

.PARAMETER ResourceGroupName
    Optional. If supplied, checks whether this resource group already
    exists (does not create it).

.NOTES
    Run from anywhere:
        powershell -File infra\azure\scripts\check-azure-prereqs.ps1 -ResourceGroupName tsm-core-rg
#>

param(
    [string]$ResourceGroupName
)

$ErrorActionPreference = 'Stop'
$failed = $false

$az = Get-Command az -ErrorAction SilentlyContinue
if (-not $az) {
    Write-Host 'FAIL: Azure CLI ("az") is not installed or not on PATH.' -ForegroundColor Red
    Write-Host '      Install: https://learn.microsoft.com/cli/azure/install-azure-cli' -ForegroundColor Red
    exit 1
}
Write-Host "OK: Azure CLI found ($($az.Source))" -ForegroundColor Green

try {
    $account = az account show 2>$null | ConvertFrom-Json
    if (-not $account) {
        throw 'not logged in'
    }
    Write-Host "OK: Logged in as $($account.user.name), subscription '$($account.name)' ($($account.id))" -ForegroundColor Green
} catch {
    Write-Host 'FAIL: Not logged in to Azure CLI. Run: az login' -ForegroundColor Red
    $failed = $true
}

if ($ResourceGroupName -and -not $failed) {
    try {
        $rg = az group show --name $ResourceGroupName 2>$null | ConvertFrom-Json
        if ($rg) {
            Write-Host "INFO: Resource group '$ResourceGroupName' already exists in $($rg.location)." -ForegroundColor Cyan
        }
    } catch {
        Write-Host "INFO: Resource group '$ResourceGroupName' does not exist yet (this script does not create it)." -ForegroundColor Cyan
    }
}

if ($failed) {
    exit 1
}

Write-Host 'Azure prerequisite check complete. Nothing was created or modified.' -ForegroundColor Green
