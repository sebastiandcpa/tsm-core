# ADR-002 — Unified Flask + React Runtime (React-Only Cutover)

**Status:** Accepted, implemented. Verified: `backend/templates/` does not
exist; no controller calls `render_template`; every module (Dashboard,
Orders, Production, Warehouse, Reports, Users, Profile) has a real React
route.

## Context

Once every visible module had a React equivalent with acceptable parity,
maintaining two rendering systems (Jinja + React) indefinitely added cost
without benefit — CLAUDE.md's "React-only Cutover" section documents the
decision as already made.

## Decision

Remove the Jinja templates and their rendering code entirely. React becomes
the **only** visible frontend. Flask's role narrows to: serve the built
`frontend/dist` as the SPA shell (with an explicit allow-listed client-route
fallback, never a catch-all), and expose `/api/v1` (plus the still-live,
now-frozen legacy JSON endpoints — never Jinja) as the only data boundary.

## Consequences

- Simplifies the mental model: one frontend, one API layer to reason about.
- Creates the recurring WhiteNoise/asset-staleness operational issue (see
  [`../operations/TROUBLESHOOTING.md`](../operations/TROUBLESHOOTING.md)),
  since Flask now serves a *build artifact* rather than rendering live.
- Left the legacy JSON endpoints (`/api/produccion/*` etc.) in place rather
  than deleting them — they were never Jinja-only, so removing Jinja didn't
  require removing them, and two of them are still actively used (Warehouse
  mutation, photo gallery). This is a deliberate keep, not an oversight —
  see Gap P2-02.
- Several documents written *during* the incremental phase (`docs/API_V1_FOUNDATION.md`,
  `docs/FRONTEND_ARCHITECTURE.md`, `docs/FRONTEND_MIGRATION_MAP.md`,
  `docs/PRODUCTION_OT_REACT_PARITY_AUDIT.md`) became stale the moment this
  cutover happened, since they describe Jinja-coexistence as current. All
  four were marked SUPERSEDED during this documentation pass.

## Alternatives considered

Keep Jinja indefinitely as a fallback for unmigrated edge cases (rejected —
no unmigrated visible module remained by this point); a hard "big-bang"
rewrite instead of cutover-after-parity (this ADR describes the opposite —
cutover happened only after ADR-001's incremental migration reached
sufficient coverage).
