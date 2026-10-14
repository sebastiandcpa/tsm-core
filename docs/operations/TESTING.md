# TSM Core — Testing

## Historical restore integration — 2026-10-08

`test_v4_schema_compatibility_integration.py` now checks the supported runtime
contract: restored V4 is not ready for the current application; its legacy
inserts roll back; the isolated copy upgrades through Alembic; existing
identities, quantities and relationships survive; the current Dashboard and
JSON catalog respond successfully. The previous assertion against an OT string
in the retired catalog HTML has been replaced by catalog API identity checks.

Set `V4_COMPAT_DATABASE_URL` only to a separate local restored copy named
`tsm_core_v5_restore_test`, at revision `20260824_0014` or `20260828_0019`.
The integration test explicitly applies migrations to that copy. It rejects
remote hosts, unrelated databases and any target configured as the regular
application or migration database. Restore a fresh copy before each run.
Seven additional safety cases run without this optional integration URL.

Local evidence is recorded in
`output/mes-audit-2026-10-08/CORRECCIONES_MES.md`. The source was an existing
historical local laboratory; production was not written. The sections below
retain their historical test counts and limitations.

## Production V1 stabilization — 2026-09-05 (latest)

Full suite after manual lifecycle/RBAC changes: **203 passed, 1 skipped**.
Then the additive permission migration test and committed lifecycle receipt
were added/verified in the final targeted lifecycle run (16 tests). The full
suite count above predates that one additional test; it is not a claim of a
second full run over the final 205 collected tests.

Coverage: real HTTP Office assignment → start → pause → resume → quantities →
finish → incident review/resolution → Admin production completion → Admin OT
closure. Separate tests cover adjustments, repeated/stale requests, exact vs
rounded progress, empty/unweighted scope, cancelled/closed OTs, legacy mutation
bypasses, Admin-only/Oficina-only/multi-role/Almacén, and no Quality/Dispatch gate.
The previously failing “Admin cannot view OTs” assertion was updated to use an
actually ungranted account, retaining negative authorization coverage.

The data-only revision `20260905_0026` was invoked twice on disposable SQLite
via Alembic Operations, with runtime repair disabled afterward. Grants and
API actions worked; user assignments and unrelated permissions were preserved.
This does NOT verify the entire historical PostgreSQL migration chain.

Each test command explicitly selected a newly created `tsm-v1-*` temporary
directory and SQLite `TEST_DATABASE_URL`, after inspecting conftest. No Neon,
Drive, actual OTs or real accounts were touched. Temporary test directories
remain local and disposable. `npm run typecheck` and `npm run build` passed;
the existing login-image warning remains. New lifecycle controls were not
browser-tested in this mission. PostgreSQL concurrency is NOT VERIFIED.

The following sections are the preceding reconstruction's historical results.

## Verificación de reconstrucción — 2026-09-05

Resultado de ejecución completa: **188 passed, 1 skipped** (SQLite desechable).
Baseline inicial: 135 passed, 20 failed, 1 skipped. Los 20 fallos eran contratos
de páginas/formularios retirados; se migraron sus verificaciones a API vigente,
conservando autenticación, permisos, CSRF legacy, límites de reporte, datos de
seguimiento, gestión de usuarios y publicación/lectura de fotos. No se borraron
ni se marcaron skip para obtener verde.

Nuevos tests: `test_execution_api.py`, `test_execution_integrity.py` y ampliación
de `test_api_v1.py`: ciclo de fabricación, asignación, cierre/anulación, ajuste,
incidencias, reintentos, sesiones ajenas, versiones, límites y permisos de todos
los comandos. También RBAC normalizado frente a privilegios legacy retirados y
consistencia login/auth-me respecto del catálogo. La asignación legacy ya creada
no se reemplaza destructivamente: su prueba comprueba rechazo y conservación.

Frontend: `npm run typecheck` y `npm run build` aprobados. Advertencia preexistente
de `/static/images/imglogin.jpg`: Vite deja su resolución para runtime; no se
verificó aquí la disponibilidad de esa imagen en el despliegue.
Verificación visual en navegador con SQLite y OT/persona sintéticas: abrir Real
en Producción → asignar → iniciar → registrar 10/10 → finalizar. Historial y
porcentajes de encabezado/matriz coherentes, sin salir del módulo. No es una
prueba automatizada exhaustiva del frontend.

Comando seguro usado desde `backend` en PowerShell:

```powershell
Remove-Item Env:TEST_DATABASE_URL -ErrorAction SilentlyContinue
$env:APP_ENV = 'test'
..\.venv\Scripts\python.exe -m pytest -q
```

Se inspeccionó previamente `conftest.py`: sin TEST_DATABASE_URL crea su propio
SQLite temporal con PID, lo usa en DATABASE_URL y lo elimina al terminar. No usar
SQLite `:memory:` aquí: la configuración actual de pool lo rechaza. El Python
global no tiene pytest; el entorno del repositorio sí.

La prueba omitida es `test_dashboard_and_catalog_work_against_restored_v4`:
requiere `V4_COMPAT_DATABASE_URL` aislado. No se configuró ni se contactó Neon.
PostgreSQL concurrente, migraciones sobre copia V4 y carga real siguen sin
verificación local. No interpretar el resultado SQLite como prueba de esos casos.

`scripts/preview_execution.py` crea una base temporal nueva, exclusivamente local
y con credenciales sintéticas. La vista de comprobación en puerto 5182 se detuvo
al finalizar; no inicia ni modifica la aplicación configurada contra datos reales.

Los conteos y la imposibilidad de ejecutar mencionados debajo son el registro
histórico del 04-09, reemplazados por esta verificación.

> Status: CURRENT · Last verified: 2026-09-04 — `pytest --collect-only -q`
> run this session (safe, no execution). **Full pass/fail count is NOT
> VERIFIED** in this pass — no confirmed-local `TEST_DATABASE_URL` was
> available, and running the destructive full suite without one is
> forbidden by `CLAUDE.md`.

## Why the suite is destructive

`backend/tests/conftest.py` runs `db.drop_all()` / `db.create_all()`
against whatever `DATABASE_URL` (or `TEST_DATABASE_URL`, if set) resolves
to, at the start of the run. **Never run `pytest -q` locally against a
`DATABASE_URL` you haven't personally confirmed is an isolated, disposable
database.** It may point at a shared Neon instance. CI is always safe
because it provisions a fresh `postgres:16-alpine` service container per
run (`.github/workflows/ci.yml`).

## Safe validation without running tests

```bash
cd backend
python -m pytest --collect-only -q
python -m compileall -q .
```

`--collect-only` imports every test module and lists every test function
without executing any of them — no `conftest.py` fixture that touches the
DB runs during collection. This is the safe default when a confirmed-local
`TEST_DATABASE_URL` isn't available.

**Current collect-only result (2026-09-04): 153 tests collected, 0 collection
errors.** This proves the test suite is structurally valid (importable,
syntactically correct) against the current codebase — it says nothing about
pass/fail.

## Running the real suite (only with a confirmed-disposable database)

```bash
cd backend
export TEST_DATABASE_URL=postgresql://...   # a database you own and can wipe
pytest -q
```

CI's exact invocation (`.github/workflows/ci.yml`, `test` job): fresh
Postgres 16 container → `pip install -r requirements-dev.txt` →
`python -m compileall -q .` → `flask db upgrade` → `pytest -q` →
`pip-audit` → `gitleaks-action`.

## Test inventory (22 files, verified current listing)

| File | Category |
|---|---|
| `test_api_v1.py`, `test_api_v1_production.py`, `test_api_v1_production_order.py`, `test_api_v1_production_tracking.py` | API — `/api/v1` contract tests |
| `test_database_v5_3_models.py`, `test_database_v5_compatibility.py`, `test_database_v5_production.py`, `test_v4_schema_compatibility_integration.py` | Migration/schema compatibility |
| `test_drive_credentials.py`, `test_drive_uploads.py` | Google Drive integration |
| `test_global_tracking.py`, `test_tracking_photos.py`, `test_tracking_schema.py` | Tracking/photos |
| `test_mes_modules.py`, `test_mvp_hardening.py` | Legacy MES module behavior, general hardening |
| `test_production_personnel_period.py`, `test_production_progress_service.py`, `test_production_retrospective_execution.py`, `test_production_v2.py` | Domain/service — production |
| `test_security.py` | Security — auth, RBAC, IDOR-style checks, report limits |
| `test_warehouse_progress_service.py` | Domain/service — warehouse |
| `test_work_order_integrity.py` | Domain — OT/PL versioning and archival integrity |

**Two files present in the last audit of this suite no longer exist:**
`test_ui_consistency.py` (14 tests) and `test_work_order_ux.py` (13 tests) —
both asserted against Jinja-rendered HTML/CSS class names that no longer
apply after the React-only cutover, and were removed rather than rewritten.
This is why the collected-test count (153) is lower than an older baseline
(~187) — it reflects real cleanup, not new breakage. See
[`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
P2-05 for the reconciliation note.

## Known coverage gap worth flagging

Per the (still-accurate) analysis in `IMPLEMENTATION_GAPS.md` §5:
`test_security.py::test_report_image_count_is_limited` and
`test_report_rejects_malformed_image_identifiers` currently exercise the
*legacy* photo-report contract, while the real, actively-used generator is
the `/api/v1` endpoint. This is a real gap in security-relevant coverage —
rewrite these two tests against `POST
/api/v1/production/orders/<id>/photo-report` before removing the legacy
route they currently target.

## Frontend testing

**No frontend test runner exists** (no Vitest/Jest/Testing Library in
`frontend/package.json`, verified). The closest substitute is
`frontend/src/app/contracts.fixture.ts` — a plain TypeScript file
constructing one realistic value of every live API response shape,
type-checked (not executed as a test) by `npm run typecheck`/`npm run
build`. It catches a field being renamed or narrowed out of sync with the
backend; it does not catch a rendering, filtering, or interaction bug. See
[`../architecture/FRONTEND_ARCHITECTURE.md`](../architecture/FRONTEND_ARCHITECTURE.md).

## CI enforcement

`.github/workflows/ci.yml`'s `test` job is the actual source of truth for
"does the suite pass" — re-run it (or read its latest run) rather than
trusting any number in this document, which is explicitly marked NOT
VERIFIED for pass/fail.
