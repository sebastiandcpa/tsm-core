# Frontend Architecture

> **SUPERSEDED — historical record only.** This document describes the frontend
> mid-migration, before the React-only cutover and the F1–F6 structural
> migration (`frontend/src/{app,features,shared,styles}`). The `api/ components/
> layouts/ pages/ routes/ types/` structure and the "Dashboard, Warehouse and
> Reports remain explicit Flask links" statement below are no longer true.
> Current canonical doc: [`docs/architecture/FRONTEND_ARCHITECTURE.md`](architecture/FRONTEND_ARCHITECTURE.md).
> Kept for historical record of the incremental-migration phase.

## Why React, TypeScript and Vite

The `frontend/` workspace establishes a typed client boundary without a risky
rewrite of the working Flask/Jinja product. React 19 handles interactive
verticals, TypeScript describes API contracts, and Vite provides a fast local
server plus a reproducible production build. The bundle is not served by Flask
in Phase 1.

## Structure

```text
frontend/src
├── api/          HTTP client and endpoint functions
├── components/   reusable states, icons, badges and progress
├── layouts/      compact rail and contextual application shell
├── pages/        route-level screens
├── routes/       React route composition
├── styles/       tokens, shell and feature CSS
└── types/        API-contract types
```

Feature code consumes the small client in `api/client.ts`; components do not
scatter raw `fetch()` calls. `credentials: include`, JSON parsing and error
normalization are centralized. Frontend types describe JSON contracts and are
not generated from SQLAlchemy.

## Routing and migrated screens

- `/` redirects to `/orders`.
- `/orders` is the migrated real-data Orders list.
- `/orders/:id` reloads an Order Summary from the API; it does not rely on
  router state from the list.
- `/production` is the migrated read-only fabrication queue. It uses real
  server-side search, status filtering and pagination, while each OT opens the
  existing Flask operational workspace.
- `/production/tracking` is the migrated read-only supervisor workspace. It
  reuses the canonical production snapshot for active-order, process and alert
  monitoring while each OT still opens the Flask operational workspace.
- Unknown React routes render a readable local 404.

Dashboard, Warehouse and Reports remain explicit Flask links when the session
has the corresponding permission. Production Tracking is a React route and is
hidden without `production.summary.view`; its OT links still open the
authoritative Flask Production workspace. No fake React pages stand in for
unmigrated modules.

## Visual system

The new system uses local CSS and a small token layer for canvas/surface colors,
borders, text hierarchy, radius, spacing, controls, focus and shadow. The single
approved visual reference informed its light layered workspace, pill controls,
soft surfaces, restrained depth and deliberate gutters. TSM Core uses a compact
desktop rail and contextual topbar to preserve horizontal room for industrial
matrices.

No component framework, Tailwind installation or second icon family was added.
The small SVG component follows Lucide's line-icon conventions. Desktop uses an
operational table; mobile converts each row into a semantic compact card without
global horizontal overflow.

### Viewport and scroll contract

The React shell is one inset frame sized from `100dvh`, with a 64 px desktop
rail and a 58 px contextual topbar. The document and workspace never become the
desktop scroll container. Each data-heavy screen owns exactly one scrolling
region: the Orders table, Production execution queue, Production tracking list,
or Order Summary body. At the mobile breakpoint the rail is removed and the
workspace becomes the single vertical scroller; document-level horizontal
overflow remains prohibited.

Browser acceptance at 1440×900 and 1024×768 measured the frame above 98% of
both viewport dimensions, with document scroll dimensions equal to client
dimensions. At 390×844 the workspace scrolls vertically without widening the
document.

## Authentication and environment

Run Flask on `127.0.0.1:5000` and Vite on `127.0.0.1:5173`. Sign in through
Flask first; the host-scoped session cookie is then sent through the Vite proxy.
Only public development origins belong in `VITE_*`. Secrets must never enter a
Vite variable because Vite embeds them in the browser bundle.

## Commands

```powershell
# backend
.\.venv\Scripts\python.exe app.py

# frontend
cd frontend
npm ci
npm run dev
npm run typecheck
npm run build
```

## Migration strategy

Each future vertical should ship API contract, tests, React screen and legacy
coexistence together. Production Execution provides the actionable work queue;
Production Tracking now provides a distinct supervisor monitoring workspace
from the same canonical snapshot/progress service. Production OT remains the
next candidate only after the versioned read and mutation contracts listed in
`PRODUCTION_OT_REACT_PARITY_AUDIT.md` reach full parity. The legacy OT workspace
remains authoritative until then; a partial React replacement is not allowed.

Warehouse React starts only after V5.7/V5.8 stabilizes its canonical workflow.
Reports React depends on the V5.11 reporting contract/read models. Dashboard
remains legacy until its final supervisor contract is agreed. Tareo is future.
