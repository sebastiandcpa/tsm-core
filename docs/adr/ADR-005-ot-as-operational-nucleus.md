# ADR-005 — OT as the Operational Nucleus

**Status:** Accepted, foundational — this is the deepest, most consistently
enforced decision in the entire product. Verified across every model,
service and document consulted this session.

## Context

An MES needs one aggregate every operational fact can be reached from, or
traceability, permissions, and reporting all become ad-hoc per-feature
concerns. TSM Core's domain (metalworking fabrication against customer work
orders) makes the Work Order the natural candidate.

## Decision

The **OT (`catalogo_ot`)** is the root every production, material,
document and traceability fact must be reachable from, directly or
transitively. Stated explicitly in `CLAUDE.md` ("The Work Order (OT) is the
operational root of the system"), the Operating Model ("todo hecho
productivo, material, documental y de trazabilidad debe poder relacionarse
con una OT"), and the Master Blueprint. Verified structurally: every
production/warehouse/document table in the schema foreign-keys into
`catalogo_ot` either directly or via `packing_lists`/`componentes_ot`.

## Consequences

- Every read model, every dashboard metric, every report scopes to OT(s) —
  there is no cross-OT "global" data model.
- RBAC's current gap (no per-OT ACL — `ot.view` grants visibility to every
  OT, not a scoped subset) is a direct consequence of this design not yet
  having a context-scoping layer, called out explicitly in
  [`../architecture/SECURITY_AND_RBAC.md`](../architecture/SECURITY_AND_RBAC.md).
- The intended lifecycle, the progress formula, the warehouse formula — all
  are defined *per OT* or *per OT's components*, never as a standalone
  global calculation.

## Alternatives considered

Not documented — this predates any recorded alternative-weighing discussion
in available sources; the codebase and every product document treat it as
a settled, non-negotiable premise rather than an open decision.
