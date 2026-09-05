# Azure deployment helper scripts

Windows/PowerShell, matching this project's local development environment.
Every script here:

- fails fast (`$ErrorActionPreference = 'Stop'`, explicit exit codes),
- never contains a secret,
- never provisions, modifies, or deletes an Azure resource.

| Script | What it does |
|---|---|
| `validate-build.ps1` | Runs frontend typecheck/build and backend compileall, and a local `docker build` if the daemon is reachable. Same checks CI runs. |
| `check-azure-prereqs.ps1` | Confirms the Azure CLI is installed and logged in; optionally checks whether a named resource group already exists. Read-only. |
| `prepare-deployment.ps1` | Validates `SECRET_KEY`/`DATABASE_URL`/image-tag shape locally before a real deployment, without contacting Azure or echoing secret values. |

None of these scripts, individually or chained, deploy anything or spend
money. There is deliberately no single "deploy now" script — see
[`../../../docs/operations/CLOUD_COST_GUARDS.md`](../../../docs/operations/CLOUD_COST_GUARDS.md)
and the PROD-READY-MASTER mission's explicit instruction against a
one-command script that could provision unexpectedly.
