# TSM Core — Claude Engineering Rules

## Project

TSM Core = Technology for Smart Manufacturing.

Manufacturing Execution System initially focused on metalworking operations.

The Work Order (OT) is the operational root of the system.

Do not treat this project as a generic ERP or generic CRUD application.

## Repository

Local repository:

C:\Users\Usuario\Desktop\tsm-core-repo

GitHub:

https://github.com/sebastiandcpa/tsm-core

The old `tsm-mes-piloto` repository is historical only.
Do not modify it.

The local repository and Git state are the source of truth.

Before significant work inspect:

git status
git branch --show-current
git log -5 --oneline
git diff
git diff --cached

Do not assume the working tree is clean.

`.env.example` may contain legitimate pre-existing local changes.
Never discard, overwrite, stage or commit them automatically.

## Current Architecture

Frontend:
- React
- TypeScript
- Vite

Backend:
- Flask
- REST API primarily under `/api/v1`
- Flask-Login
- cookie/session authentication

Persistence:
- PostgreSQL
- SQLAlchemy
- Alembic

## Physical Repository Layout

The repository is physically split:

backend/
- `app.py`, `db_config.py`, `extensions.py`
- `controllers/`, `models/`, `utils/`, `database/`
- `migrations/`, `scripts/`, `tests/`, `static/`
- `requirements.txt`, `requirements-dev.txt`, `pyproject.toml`, `pytest.ini`

frontend/
- React + TypeScript + Vite SPA (feature-folder structure; the F1–F6
  frontend structural migration is complete — do not redo it)

There is no `app.py`, `controllers/`, `models/`, `utils/`, `migrations/` or
`tests/` at the repository root anymore. Do not assume a root-level Flask
entry point; the app only boots correctly with `backend/` as the working
directory (relative `static/` mount, pytest `rootdir`, Alembic
`script_location`, etc. all resolve from there).

Target runtime:

Browser
→ React SPA
→ /api/v1
→ Flask
→ services/read models/models
→ PostgreSQL

## React-only Cutover

The visible Jinja frontend was intentionally removed.

React is now the only visible frontend.

Normal runtime:

cd backend
..\.venv\Scripts\python.exe app.py

Application:

http://localhost:5000

`frontend/dist` is served by Flask.

`npm run dev` / localhost:5173 are development tools only.

DO NOT restore Jinja templates to make legacy tests pass.

## Authentication Contract

GET /login
→ React SPA

POST /api/v1/auth/login
→ Flask-Login

POST /api/v1/auth/logout
→ logout_user()

GET /api/v1/auth/me
→ JSON authentication state

Rules:

- keep Flask-Login;
- keep cookie/session authentication;
- no JWT unless explicitly authorized;
- API unauthorized responses should be JSON 401;
- React handles frontend unauthenticated navigation;
- do not recreate Jinja login pages.

## Current Mission

The current priority is POST-CUTOVER STABILIZATION.

Order:

A. Stabilize React-only runtime
B. Repair/migrate legacy tests
C. Audit functional parity after Jinja deletion
D. Stabilize Production OT + Packing List
E. Warehouse V5.7/V5.8 later
F. Tareo/reporting later

Do not skip ahead.

Do not redesign the global UI.

Do not implement Warehouse or Tareo unless explicitly requested.

## Test Debt

Before the React-only cutover the suite was approximately:

186 passed
1 skipped

After removing Jinja approximately:

132 passed
~54 failed

Many failures may test deleted Jinja/HTML contracts.

Do NOT restore obsolete Jinja functionality just to satisfy tests.

Classify failures as:

- REAL_REGRESSION
- MIGRATE_API
- MIGRATE_FRONTEND
- MIGRATE_E2E
- RETIRE_OBSOLETE_CONTRACT
- UNKNOWN

The goal is a trustworthy green suite for the current architecture.

## Validation

Backend (run from `backend/`):

cd backend
..\.venv\Scripts\python.exe -m pytest -q

Compile (from `backend/`):

..\.venv\Scripts\python.exe -m compileall -q .

Frontend:

cd frontend
npm run typecheck
npm run build
npm audit

Do not claim PASS without executing relevant validation.

If something cannot be verified, report NOT VERIFIED.

Safe DB rule for pytest: `backend/tests/conftest.py` runs `db.drop_all()` /
`db.create_all()` against whatever `DATABASE_URL` (or `TEST_DATABASE_URL`,
if set) resolves to. Never run the full suite against `DATABASE_URL` from
`.env` without first confirming it is an isolated local database — it may
point to Neon V4. Require an explicit, confirmed-local `TEST_DATABASE_URL`
before executing destructive pytest setup; otherwise validate structurally
only (`pytest --collect-only -q`) and report the full run as NOT VERIFIED.

## Git Safety

Never without explicit authorization:

- git reset --hard
- force push
- force-with-lease
- delete branches
- rewrite history
- discard unknown local changes
- mass revert/checkout

Do not commit unrelated pre-existing changes.

Commit messages must be technical.

Never mention AI, Claude, Codex, Gemini, bot or agent in commit messages.

## Database Safety

DATABASE_URL may point to Neon V4.

A separate local migration laboratory exists.

NEVER without explicit authorization:

- run migrations against Neon;
- alter Neon schema;
- run destructive SQL;
- drop or truncate tables;
- delete real data;
- destructive backfills;
- modify Azure;
- deploy database changes.

If database mutation safety is ambiguous: STOP.

## Protected Data

Preserve real:

- OT IDs and numbers;
- catalogo_ot;
- clients;
- descriptions;
- sites;
- dates;
- states;
- relationships;
- users;
- roles;
- permissions;
- sessions;
- operational history.

Never replace real information with mock data.

Never invent historical operational information.

FAKE_DATA_CREATED=0
FAKE_METRICS_CREATED=0
FAKE_CHARTS_CREATED=0

## Production Domain Rules

Assignment != WorkSession != ProductionEvent != Tareo.

One component/process combination = one progress row.

Multiple people participate through assignments.

Never duplicate components or progress rows per worker.

Retrospective production must not fabricate historical timestamps,
fake WorkSessions or fake PROCESS_STARTED events.

Changing responsible personnel does not imply process completion.

Inactive personnel may retain historical references but cannot receive
new assignments.

For detailed domain rules inspect:

docs/TSM_CORE_OPERATING_MODEL.md
docs/API_V1_FOUNDATION.md
docs/FRONTEND_ARCHITECTURE.md
docs/FRONTEND_MIGRATION_MAP.md
docs/PRODUCTION_OT_REACT_PARITY_AUDIT.md
docs/PRODUCTION_LABOR_INTEGRATION.md

Read relevant existing documentation before inventing architecture.

## Packing List

Packing List belongs to an OT.

Flow:

OT
→ import
→ preview
→ validate
→ classify
→ immutable confirmed revision

Packing List container != revision.
Excel != revision.

A newer revision may supersede an older revision, but historical
production/warehouse references must remain intact.

## UI Policy

Do not perform global redesigns.

Current strategy:

LEGACY VIEW
→ REACT VISUAL PARITY
→ gradual improvements later

Avoid:

- generic ERP redesign;
- fake dashboards;
- giant cards;
- fake metrics;
- fake charts;
- unnecessary navigation changes.

## Scope Discipline

One task = one principal writer.

Do not opportunistically refactor unrelated code.

If unrelated technical debt is discovered, report it instead of
automatically fixing it.

Other agents may exist.
Do not assume exclusive ownership outside the assigned scope.

## Work Procedure

For non-trivial work:

1. Inspect.
2. Diagnose root cause.
3. Define minimum scope.
4. Implement smallest coherent solution.
5. Run validation.
6. Inspect diff.
7. Report results.

Before finishing inspect:

git diff --check
git diff
git status --short

Final report format:

STATUS
ROOT CAUSE
FILES CHANGED
WHAT CHANGED
TESTS EXECUTED
TEST RESULTS
MANUAL/BROWSER QA
RISKS / NOT VERIFIED
GIT STATUS
RECOMMENDED VERDICT

Claude does not make the final PASS/FIX/STOP decision.
The project owner decides after reviewing the evidence.