# ADR-003 — Feature-Based Frontend Architecture

**Status:** Accepted, implemented. Verified: `frontend/src/{app,features,shared,styles}`
matches the target tree exactly.

## Context

The frontend had grown to organize code by *type* (`pages/`, `api/`,
`components/`, `types/`) rather than by *domain* — documented in detail in
`docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md`: a 219-line global
`types/api.ts` mixing three domains' contracts, cross-cutting CSS hidden
inside one feature's stylesheet that six other features silently depended
on, two undocumented cross-feature import edges, and dead code with zero
consumers.

## Decision

Restructure into `app/` (routing/shell/session bootstrap),
`features/{auth,dashboard,orders,production,reports,warehouse,users,profile}/`
(each owning its own page, API client, types and CSS), `shared/`
(cross-cutting UI primitives, API client, session context — never
business-specific), `styles/` (design tokens + shared visual vocabulary).
Enforce a strict dependency direction (`app → features → shared`, `shared`
never imports `features`, at most one sanctioned cross-feature edge). Full
plan, including a batch-by-batch migration sequence and risk table:
`docs/architecture/FRONTEND_STRUCTURE_MIGRATION.md`.

## Consequences

- A change to one capability now touches one feature folder, not four
  type-based folders.
- The one sanctioned cross-feature edge (`production → reports`, for the
  photo report dialog) is explicit and documented rather than accidental.
- `app/contracts.fixture.ts` became possible as a single canary importing
  every feature's types — this wasn't achievable cleanly under the old
  structure.
- CSS cascade order became load-bearing in a new way: `tokens.css → global.css
  → workspace.css` must load before any feature CSS, and reordering this
  silently changes which rule wins on a specificity tie (documented as a
  known risk, not eliminated).

## Alternatives considered

Leave the type-based structure and just split the oversized `types/api.ts`
file (rejected — would not have fixed the CSS cross-dependency problem,
judged the more expensive issue); a monorepo-style package-per-feature setup
with separate `package.json`s (rejected — over-engineering for the current
team/deploy size, explicitly noted in the migration plan's "no
`shared/hooks/` or `shared/utils/` yet — would be over-engineering").
