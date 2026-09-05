# TSM Core — Frontend Architecture

> Status: CURRENT · Last verified against source: 2026-09-04
> Primary sources: `frontend/src/**` (verified directory listing),
> `docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md` (the accepted, executed
> plan — this document reports the result), `frontend/package.json`,
> `frontend/vite.config.ts`
>
> Supersedes `docs/FRONTEND_ARCHITECTURE.md` (root) and
> `docs/FRONTEND_MIGRATION_MAP.md`, both marked superseded in place.

## Stack

React 19, TypeScript, Vite. No component framework, no Tailwind, no second
icon family — a small in-house SVG `Icon` component follows Lucide's
line-icon conventions. `frontend/dist/` is what Flask serves in production;
`npm run dev` (Vite, port 5173) is a development-only server that proxies
`/api/v1` and `/reporte` to Flask (`vite.config.ts`).

## Directory structure (verified current)

```
frontend/src/
  main.tsx                    bootstrap + global CSS imports (only place that imports global CSS)
  app/
    App.tsx                   session bootstrap, error boundary, shell mount
    contracts.fixture.ts      cross-feature type-contract canary (see below)
    layouts/AppShell.tsx       header/nav shell — the only file that imports every feature's route
    router/AppRoutes.tsx
    router/NotFoundPage.tsx
  features/
    auth/       LoginPage.tsx · api.ts · login.css
    dashboard/  DashboardPage.tsx · api.ts · dashboard.css
    orders/     OrdersPage.tsx · OrderSummaryPage.tsx · api.ts · types.ts · orders.css
    production/ ProductionExecutionPage.tsx · ProductionOrderPage.tsx · ProductionTrackingPage.tsx
                components/{OperationalMatrix,PackingListRail,LotKpiStrip,ProductionRouteStrip,ProductionQueueRow}.tsx
                api.ts · types.ts · production.css · production-order.css
    reports/    ReportsPage.tsx · components/PhotoReportDialog.tsx · api.ts · reports.css · index.ts
    warehouse/  WarehousePage.tsx · api.ts · warehouse.css
    users/      SettingsPage.tsx · api.ts · settings.css
    profile/    ProfilePage.tsx · api.ts · profile.css
  shared/
    api/client.ts               fetch wrapper: credentials:include, JSON parsing, error normalization
    session/index.tsx           SessionProvider · useSession · useCan(permission)
    ui/                          Icon · PageState (Loading/Error/Empty/Skeleton*) · ProgressBar · StatusBadge · processIdentity
    types/index.ts               ApiErrorBody · CurrentUser · AuthContext · PageMeta · OrderDates (the only truly cross-feature types)
  styles/
    tokens.css      design tokens (colors, spacing, radii) — see ../design/TSM_CORE_DESIGN_SYSTEM.md
    global.css      reset + app shell (topbar/nav) + shared buttons/dropdowns/icon-button
    workspace.css   shared page/panel/table/toolbar/summary-strip vocabulary every feature extends
```

This exactly matches the accepted target tree in
[`FRONTEND_STRUCTURE_MIGRATION.md`](FRONTEND_STRUCTURE_MIGRATION.md) — that
document is the **plan**, this one reports the **now-executed result**;
consult the plan for the reasoning behind each structural decision (why
`processIdentity` lives in `shared/ui`, why `profile`/`users` are separate
features, etc.) rather than duplicating it here.

## Dependency rule (as executed)

```
app        → features (via router only) + shared         allowed
features   → shared                                       allowed
feature A  → feature B (internal)                          forbidden
feature A  → feature B (public barrel, sanctioned only)     one exception
shared     → features                                       never
```

**The one sanctioned cross-feature edge:** `features/production` →
`features/reports` public barrel (`reports/index.ts`) — the Production OT
workspace opens `PhotoReportDialog` from Reports. This is a deliberate,
documented exception (duplicating the dialog was judged worse; moving it to
`shared/` was judged wrong because `shared/` must stay free of business
components). No other cross-feature import exists.

## Routing (`app/router/AppRoutes.tsx`)

| Route | Feature | Permission gate |
|---|---|---|
| `/login` | auth | none (public) |
| `/dashboard` | dashboard | `ot.view` |
| `/orders`, `/orders/:id` | orders | `ot.view` |
| `/production`, `/production/tracking`, `/production/orders/:id` | production | `production.view` / `production.summary.view` |
| `/warehouse` | warehouse | `ot.view` |
| `/reports` | reports | `reports.view` |
| `/profile` | profile | authenticated only |
| `/settings` | users | `users.manage` |
| anything else | `app/router/NotFoundPage.tsx` | — |

Client-side gating (`useCan`) hides navigation and disables/hides controls
for missing permissions, but is **never** the actual security boundary —
every route re-checks permission server-side via `/api/v1`. See
[`SECURITY_AND_RBAC.md`](SECURITY_AND_RBAC.md) "frontend gating vs backend
enforcement."

## The contract-fixture canary (`app/contracts.fixture.ts`)

There is **no frontend test runner** (no Vitest/Jest/Testing Library
installed — verified against `frontend/package.json`). In its place,
`contracts.fixture.ts` is a plain TypeScript file that constructs one
realistic value of every live API response type, imported from every
feature's `types.ts`/`api.ts`. It is never imported by application code (it
does not enter the production bundle) but `tsc -b` type-checks it on every
`npm run typecheck`/`npm run build`. Renaming or narrowing a field in a
backend-facing type breaks this file's compilation, which is the only
automated signal today that a frontend type has drifted from what the
backend actually returns. This is a real, if partial, substitute for
contract tests — documented so a future agent doesn't delete it as
"unused code."

## Shared UI primitives (`shared/ui/`)

- **`StatusBadge`** — one component renders every module's status pill
  (order state, warehouse state, user active/inactive), tone-mapped by a
  small keyword regex against the status string (not an enum — the backend
  returns free text for `catalogo_ot.estado`).
- **`ProgressBar`**/the `.table-progress`/`.progress-cell` CSS pair — shared
  between Orders and Production's progress cells.
- **`processIdentity(code, name)`** — the single source of process→color/
  abbreviation mapping (route stepper, matrix header, queue chips, dashboard
  process panel all call this one function).
- **`PageState`** — `LoadingState`, `ErrorState` (with optional retry),
  `EmptyState`, and `Skeleton*` primitives. Design system rule: full-page
  spinners are banned in favor of geometry-matching skeletons — enforced by
  convention, not by lint.

## CSS cascade order (load-bearing, not incidental)

`main.tsx` imports, in this fixed order: `tokens.css` → `global.css` →
`workspace.css`. Each feature's own CSS is imported from its page component,
not from `main.tsx`. This order means workspace-level rules always lose a
specificity tie to a feature's own override, and a feature's CSS is only
ever loaded once its route actually renders (code-split by Vite along with
the feature's JS). Reordering this import chain silently changes which rule
wins on any selector tie — this bit an earlier version of the app (see the
`R1`/`R2`/`R3` risk table in `FRONTEND_STRUCTURE_MIGRATION.md` §9) and is
worth re-reading before touching global CSS load order.

## Viewport/scroll contract

One inset frame; the document itself never scrolls. Each data-heavy screen
owns exactly one scrolling region (its own table/matrix container), sized
via `calc(100vh - <chrome-height>px)`. **This is height-sensitive to the
shell's own chrome:** the topbar/nav shell currently occupies 128px (a
76px identity band + a 52px sticky module-nav band); every feature's
`calc(100vh - Npx)` table-height constant was tuned against that total and
must be revisited together if the shell's height ever changes again (this
happened once already this session — six constants across four files had to
move by the same 76px delta when the shell went from one row to two).
