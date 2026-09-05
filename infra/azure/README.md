# TSM Core — Azure Infrastructure (templates only)

> Nothing in this directory has been deployed. `main.bicep` has never been
> run against a real Azure subscription. This is documentation/template
> configuration, prepared ahead of a deployment decision — see
> [`../../docs/operations/AZURE_CONTAINER_APPS.md`](../../docs/operations/AZURE_CONTAINER_APPS.md)
> for the full design and rationale, and
> [`../../docs/operations/CLOUD_COST_GUARDS.md`](../../docs/operations/CLOUD_COST_GUARDS.md)
> for what's required versus optional.

## Contents

| File | Purpose |
|---|---|
| `main.bicep` | Container Apps Environment + Container App + Log Analytics workspace. Deliberately does **not** provision PostgreSQL or a container registry — both are external/TBD, see the design doc. |
| `parameters.example.json` | Placeholder parameter file. Copy it, fill in real values, **never commit the copy** (matches the `.env.example` convention already used elsewhere in this repository). |
| `scripts/` | PowerShell helpers — read-only checks and local build validation, never provisioning. See below. |

## What this template assumes

- A resource group already exists (region is a parameter, not created here —
  region choice is a product-owner TBD).
- The container image is already built and pushed to a reachable registry
  (GitHub Container Registry recommended to start — see the cost-guards
  doc). This template does not build or push the image.
- PostgreSQL already exists somewhere reachable (`databaseUrl`/
  `migrationsDatabaseUrl` are just passed in as secrets). This template does
  not provision a database.
- `minReplicas`/`maxReplicas` default to `1`/`1`. Do not raise `maxReplicas`
  without first fixing the `RATELIMIT_STORAGE_URI=memory://` single-replica
  constraint — see the design doc.

## Before ever running `az deployment group create` against this template

1. Product-owner sign-off on: region, registry provider, PostgreSQL
   provider/region, budget ceiling (all TBD in the design doc).
2. A real resource group.
3. A real, pushed container image.
4. A real `SECRET_KEY` (≥32 random characters) and real database connection
   strings, supplied as deployment parameters or Azure CLI arguments —
   **never written into `parameters.example.json` or any committed file.**

## Scripts

See [`scripts/README.md`](scripts/README.md). Every script fails fast, reads
state without changing it, and provisions nothing — they exist to catch
mistakes before a human runs a real `az` provisioning command, not to
automate that command away.
