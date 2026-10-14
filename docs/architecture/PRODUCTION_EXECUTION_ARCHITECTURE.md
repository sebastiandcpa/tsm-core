> Nota de revisión documental del 7 de octubre de 2026. Esta referencia conserva el estado técnico, las decisiones y los resultados de su fecha original. Para funciones y permisos vigentes consulte [Estado actual y previsto](../CURRENT_VS_INTENDED.md). No utilizar las ausencias o cifras de esta auditoría como descripción de la versión actual.

# TSM Core — Production Execution Architecture

## Current delta — 2026-09-05

The earlier “fully implemented / only expose” assessment below is superseded:
pause/resume retries checked terminal state before replay, cross-component
sessions were accepted by quantity/completion, non-finite quantities were not
domain errors, and pausing one worker paused the shared process despite others
working. These defects are covered by `test_execution_integrity.py` now.

Current adapter: `controllers/production_execution_controller.py`, registered
on the existing `api_v1_bp`. Reads: `GET /production/progress/<id>/execution`
and `GET /production/personnel`. Writes:
`POST /production/progress/<id>/commands/<command>` under `/api/v1`.

Commands: assign, end-assignment, start, pause, resume, close-session,
annul-session, record, complete, adjust, report-incident, review-incident,
resolve-incident. Every write carries `expected_version` of its PL. Start,
pause, resume, record, complete and adjust additionally carry `idempotency_key`.
Replay is scoped to command + arguments + actor, stored as a digest in the
existing event payload; key conflict is not silently accepted. No new tables.

Events created before command fingerprints existed are not rewritten. A retry
using one of their old keys fails closed for reconciliation; do not automatically
resend the old fact with a new key. Active assignments/sessions/incidents are
prioritized within bounded reads so recent terminal history does not hide them.

React: `ExecutionPanel` opens from the Real cell of `OperationalMatrix`, inside
ProductionPanel in both domain and OT workspaces. Mutations stay in production,
update the matrix and invalidate the dashboard cache. Reader roles see history,
not editing controls. API enforces the actual permissions independently.

Actor policy remains the current Oficina permissions; this does NOT resolve
TBD-14/V3-06 or map a logged-in account to a production person. No new employee
identity link, self-service permission, runtime migration or simulated history.
Full command/precondition/event/failure matrix: [DOMAIN_MODEL](DOMAIN_MODEL.md).

Session closing and assignment changes use existing `BitacoraOT`, not invented
production event types. Quantity corrections use compensating PRODUCTION_ADJUSTED.
Normal quantity updates keep the legacy quantity mirror aligned. Session
timestamps are registration-time evidence, not reconstructed historical dates.
The retrospective path remains separate and rejects active sessions.

Operational scope protection rejects destructive legacy reimport and unsafe
cell overwrite when history exists. This is a guard, NOT immutable revision
publication. Block/unblock, route changes with history and full OT-level trace
remain outside the commands implemented here.

> Status: CURRENT (service inventory) — the surface-exposure findings below
> are the single most important finding of this whole documentation pass.
> Last verified: 2026-09-04, direct inspection of
> `backend/services/production_execution_service.py` (both classes it
> contains) and every controller for a caller.

## What `ProductionExecutionService` actually does today

One file, two classes: `ProductionExecutionService` (11 command methods) and
`ProductionIncidentService` (3 methods — **it exists in the same file**;
earlier gap notes describing it as a missing/separate file are imprecise —
it exists, it's just as unwired as the rest).

### Command catalog — `ProductionExecutionService`

| Command | Input | Precondition (as implemented) | State change | Records produced | `/api/v1`? | Legacy route? |
|---|---|---|---|---|---|---|
| `assign(progress_id, personnel_id, role, user_id, activate)` | progress row, person, `RESPONSABLE`/`APOYO` | progress row exists | Creates/reactivates an `AsignacionPersonalProceso`; closes any prior active `RESPONSABLE` as `CANCELADA` | none (no event) | No | No |
| `finish_assignment(assignment_id, cancel)` | assignment id | assignment exists | Sets assignment `estado` to `FINALIZADA`/`CANCELADA` | none | No | No |
| `open_session(...)` | assignment id, idempotency key, actor | no non-terminal session already open for this assignment (DB-enforced) | Creates `SesionPersonalProceso(estado='ABIERTA')` | `PROCESS_STARTED` event | No | No |
| `pause_session(session_id, idempotency_key, actor_name, ...)` | open session id | session is `ABIERTA` | → `PAUSADA` | `PROCESS_PAUSED` event | No | No |
| `resume_session(session_id, idempotency_key, actor_name, ...)` | paused session id | session is `PAUSADA` | → `ABIERTA` | `PROCESS_RESUMED` event | No | No |
| `close_session(session_id, observation)` | session id | session non-terminal | → `CERRADA`, sets `fin` | none directly (closing ≠ completing the process — BR from Master Blueprint §5.3 invariant 3) | No | No |
| `annul_session(session_id, reason)` | session id | session non-terminal | → `ANULADA`, sets `fin` | none | No | No |
| `record_progress(progress_id, delta, idempotency_key, actor_name, ...)` | progress row, quantity delta | delta keeps `cantidad_completada` within `[0, cantidad_requerida]` (BR-PROD-010) | Updates `cantidad_completada` | `PRODUCTION_PROGRESS_RECORDED` event | No | No |
| `adjust_progress(progress_id, new_value, reason, actor_name, ...)` | progress row, corrected value, **mandatory reason** | supervisor-only in intent (not enforced by this method itself — enforcement is the caller's job, and there is no caller) | Overwrites `cantidad_completada` | `PRODUCTION_ADJUSTED` event | No | No |
| `complete_process(progress_id, idempotency_key, actor_name, ...)` | progress row | quantity/rules satisfied | Sets progress `estado='COMPLETADO'` | `PROCESS_COMPLETED` event | No | No |
| `capture_retrospective_execution(...)` | progress row, real dates, quantity, personnel list | none beyond input validation | Updates progress, reconciles assignments | `PRODUCTION_ADJUSTED` event, `entry_mode=RETROSPECTIVE_MANUAL` | **No** | **Yes** — `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` |

**Result: 1 of 11 commands is reachable at all, and only through the legacy
surface.** The other 10 — including every command an operator would need
for live, minute-by-minute execution (`open_session` through
`complete_process`) — have **zero HTTP exposure of any kind**, legacy or
`/api/v1`.

### Command catalog — `ProductionIncidentService`

| Command | Purpose | `/api/v1`? | Legacy route? |
|---|---|---|---|
| `create(...)` | Report a new `IncidenciaProduccion` | No | No |
| `review(incident_id)` | Mark an incident under review | No | No |
| `resolve(incident_id, resolution, resolver_name, ...)` | Resolve or cancel an incident | No | No |

**All 3 are unreachable from any HTTP route.** No controller anywhere
imports `ProductionIncidentService`.

## Every method's validation, idempotency and transaction behavior

All session/event-producing commands share a pattern (verified in the
source): each accepts an `idempotency_key`; `_existing_event(key)` is
checked first and, if found, the call is a no-op returning the prior result
— genuine idempotency, not just a unique-constraint-on-insert. State mutation
and event append happen inside the same SQLAlchemy transaction (no
intermediate commit between them), matching the append-only/atomic
guarantee `eventos_produccion`'s DB trigger separately enforces at the
storage layer.

## This answers the mission's three questions directly

**What does `ProductionExecutionService` actually do today?** Everything
the intended live-execution model requires — assignment, session
lifecycle, progress recording, completion, adjustment, retrospective
capture — is implemented, validated and transactionally safe.

**Which capabilities are reachable through `/api/v1`?** None. Zero of the
14 combined command methods across both classes has an `/api/v1` route.

**Which are only reachable by legacy routes?** One:
`capture_retrospective_execution`, via
`PUT /api/produccion/avances/<id>/ejecucion-retrospectiva`
(`production.edit` permission, `login_required`).

**Which are not exposed at all?** The other 13: `assign`,
`finish_assignment`, `open_session`, `pause_session`, `resume_session`,
`close_session`, `annul_session`, `record_progress`, `adjust_progress`,
`complete_process`, and all 3 `ProductionIncidentService` methods.

## Recommended exposure order (does not require new business logic)

This mirrors [`../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](TSM_CORE_IMPLEMENTATION_GAPS.md)
P0-01's action plan, restated here with the exact method names now
confirmed:

1. `POST /api/v1/production/progress/<id>/assign`
2. `POST /api/v1/production/progress/<id>/start` → `open_session`
3. `POST /api/v1/production/progress/<id>/pause` → `pause_session`
4. `POST /api/v1/production/progress/<id>/resume` → `resume_session`
5. `POST /api/v1/production/progress/<id>/record` → `record_progress`
6. `POST /api/v1/production/progress/<id>/complete` → `complete_process`
7. `POST /api/v1/production/progress/<id>/adjust` → `adjust_progress`
   (supervisor-only permission gate applied at the controller, since the
   service itself does not enforce it)

Each of these should be a thin adapter: parse input, call
`api_permission_required('production.edit')` (or a future scoped operator
permission — see [TBD-06](../product/PRODUCT_DECISIONS_TBD.md)), call the
existing static method, return its result as JSON. **No new validation,
state machine, or event logic should be written in the controller** — it
all already exists in the service.

## Sequence diagrams

See [`../diagrams/production-execution.md`](../diagrams/production-execution.md)
for the CURRENT (retrospective-only) and INTENDED (full live execution)
flows, kept as two separate diagrams, not merged.
