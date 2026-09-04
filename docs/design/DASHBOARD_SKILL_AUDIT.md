# Dashboard — Skill Audit (UI UX Pro Max + Impeccable, advisory)

Scope: `frontend/src/features/dashboard/` only. Visual authority: `TSM_CORE_DESIGN_SYSTEM.md`.
No code changed. No files staged/committed.

## 1. What is already good

- Bands match the §11 spec for **Dashboard** exactly: header · summary strip · alerts · panels,
  with `summary-cell--dark` = **OT en proceso** as the one authoritative dark metric.
- Alerts never rely on color alone: icon shape (`warning`/`timer`/`info`) + text badge
  (`Alta/Media/Baja`) + border-left color all carry the same meaning independently
  (`DashboardPage.tsx:113-126`).
- No invented data: every value traces to `/api/v1/dashboard` via `api.ts`; no charts, gradients,
  or synthetic KPIs — compliant with §1's prohibited list and `CLAUDE.md`'s FAKE_DATA rule.
- Reuses the shared vocabulary (`.data-table`, `.summary-strip`, `.workspace-panel`) instead of
  inventing new surface CSS; `dashboard.css`'s own header comment states this intent and the file
  holds to it.
- Process-identity colors are used only where §8 permits (bar fill in the process panel), never as
  cell background or data-text color.
- Numeric formatting is consistent (`Intl.NumberFormat('es-PE')`, `tabular-nums` throughout).

## 2. Real visual/UX problems

1. **Full-page spinner on load.** `DashboardPage.tsx:57` renders `<LoadingState>` (centered
   loading-dots) for the *entire* page on first load, replacing header, strip, alerts and panels.
   §9 explicitly bans this: *"nunca spinners a pantalla completa"* — skeletons must mirror real
   table/panel geometry. This is a design-system violation, not just a nicety.
2. **Alerts panel has no scroll ceiling.** `.dashboard-scroll` (340px) and `.dashboard-process-list`
   (460px) both cap height and scroll internally; `.dashboard-alert-list` does not
   (`dashboard.css:7-8`). On a real bad day (many alerts — exactly when this panel matters most),
   it grows unbounded and pushes the production/process/supplies grid below the fold, inverting
   §5's rule that the data surface must dominate the viewport.
3. **No heading below `<h1>`.** All panel titles are `<p>` (eyebrow style); the entire page has one
   heading. Accessible name comes from `aria-label` on the `<section>` instead, which screen-reader
   users can reach via landmarks but not via the more common "jump by heading" navigation.
4. **Silent 15s refresh.** `DashboardPage.tsx:49` polls and swaps `data` every 15s with no
   `aria-live`/`role="status"` region. KPI values, delayed-order count, and alert count can change
   mid-session with zero notice to screen-reader or low-vision users.
5. **No retry on fetch failure.** `ErrorState` (`PageState.tsx:84-93`) already supports a `retry`
   button, but `DashboardPage.tsx:58` doesn't pass one — a failed fetch strands the user with no
   in-page recovery besides a manual reload.
6. **Ad-hoc breakpoint.** `dashboard.css:61` adds its own `1180px` breakpoint, outside the
   documented set (1450/1280/1080/760 in §12). Not visually broken, just drift from the shared
   grammar the file claims to extend.

## 3. What both skills agree should improve

- **Loading feedback should reflect real content geometry**, not a generic spinner — this is both
  a UI UX Pro Max best practice (`progressive-loading`) *and* an explicit TSM Core rule (§9),
  making Problem 1 the highest-confidence finding of the audit.
- **Live/async count changes need an atomic status announcement**, not a silent DOM swap —
  UI UX Pro Max's `contextual-live-badge-updates` guidance maps directly onto Problem 4.
- **Heading hierarchy must be sequential and present**, not simulated with styled `<p>` — matches
  Problem 3.
- **Error recovery needs a concrete next step**, not just a message — matches Problem 5.

## 4. Recommendations rejected (conflict with TSM Core)

- **Bulk-select / multi-edit rows** (UI UX Pro Max `Bulk Actions`) — Dashboard is a read-only
  supervision surface; row-level mutation belongs in Orders/Production OT, not here.
- **Trend/line charts for KPIs** — banned outright by §1 ("gráficos decorativos") and by
  `CLAUDE.md`'s UI Policy ("fake dashboards, fake charts").
- **Impeccable's default bias toward bolder color/bigger cards/stronger visual identity** —
  directly conflicts with §1 (flat white panels, color = state only) and §6 (single dark-ink
  authority per screen). Not applicable here.
- **Mobile touch-target/bottom-nav guidance (44×44px targets, card-ified rows)** — TSM Core is
  desktop-first (1440×900 / 1920×1080), density preserved to 1280px per §12; out of scope for this
  surface.

## 5. Top improvements (ranked)

- **P0** — Replace the full-page `LoadingState` with a dashboard-shaped skeleton (strip + panel
  geometry), per §9.
- **P0** — Give `.dashboard-alert-list` a max-height + internal scroll, matching its sibling panels.
- **P1** — Wire `retry` into the dashboard's `ErrorState` call, backed by the existing fetch
  function.
- **P1** — Add a `role="status"` region announcing the delayed-orders/alert counts on refresh
  (or at minimum on count change).
- **P2** — Promote panel titles to real `<h2>` (same eyebrow visual style via CSS); fold the
  dashboard's `1180px` breakpoint into the documented set.

## 6. Files that would need editing

- `frontend/src/features/dashboard/DashboardPage.tsx`
- `frontend/src/features/dashboard/dashboard.css`
- `frontend/src/shared/ui/PageState.tsx` (only if a new skeleton variant is added there for reuse)

## 7. Recommended first implementation batch

Both P0s, same surface, zero visual-identity risk, no data-contract changes:

1. Add a dashboard skeleton (reuse `SkeletonTable`/`SkeletonCards` primitives already in
   `PageState.tsx`, or a small new variant matching the strip + panel layout) and swap it in for
   `LoadingState` on `DashboardPage.tsx:57`.
2. Add `max-height` + `overflow-y: auto` to `.dashboard-alert-list` (or its wrapper), mirroring the
   existing `.dashboard-scroll` / `.dashboard-process-list` pattern.

This batch touches only the dashboard feature folder (plus an optional additive helper in the
shared `PageState.tsx`), introduces no new tokens, colors, or typography, and closes both P0s
without touching the API contract.
