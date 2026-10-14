> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Current vs. Intended

## Actualización verificada — 2026-10-02

Código de `redesign/erp-plant-ui` en `3f1eee2` más los cambios locales de la
auditoría de sostenibilidad (`docs/AUDITORIA_SOSTENIBILIDAD_PROGRESO.md`).
Esquema del código: cabeza `20261002_0084`. Producción (Azure) corre `7798e7a`
sobre una base en `20260930_0078`. Verificado: con la base migrada desde cero en
PostgreSQL, cada lectura GET de `/api` responde sin error 500
(`scripts/verify_migrated_schema.py`), y la actualización 0078 → 0084 conserva
datos representativos.

| Capacidad | Código | Producción | Evidencia |
|---|---|---|---|
| Catálogo, alta y edición de OT; documento de origen | CURRENT | CURRENT | `/api/v1/orders`, `test_api_v1_orders_mutations.py` |
| Alcance operativo, estructuras, sites | CURRENT | CURRENT (0073–0074) | `order_scope_controller.py`, `test_order_scope.py` |
| Ejecución, avance por lotes, terminar producción y cerrar OT | CURRENT | CURRENT | `/orders/<id>/commands/{complete-production,close}`, `test_production_lifecycle.py` |
| Planeamiento | CURRENT | CURRENT | `/api/v1/planning/*`, `test_planning_module.py` |
| Tareo diario | CURRENT | **ROTO desde el 30/09** (500 al registrar; corrección local sin desplegar) | `test_postgres_concurrency.py` |
| Tramos de tareo, lotes y alcance en el tareo | CURRENT | MISSING (requiere 0076–0082) | `test_production_labor_intervals.py`, `test_labor_scope.py` |
| Fotografías de planta y su cola | CURRENT | MISSING (requiere 0077–0084) | `test_photo_inbox.py`, `test_photo_queue.py` |
| Control de asistencia y comparación de horas | CURRENT | CURRENT | `test_attendance_*.py`, `test_attendance_labor_comparison.py` |
| Requerimientos con versión e historial | CURRENT | PARTIAL (sin versión ni historial hasta desplegar) | `test_requirements_versions.py` |
| Historial de administración de cuentas | CURRENT | MISSING hasta desplegar | `test_user_admin_audit.py` |
| Almacén | CURRENT como estado declarado | CURRENT | `/api/v1/warehouse/*` |
| Reporte fotográfico | CURRENT | CURRENT | `test_photo_report*.py`; los demás reportes de `ReportsPage` siguen siendo futuros |
| Notificaciones, buzón de soporte, recorrido de bienvenida | CURRENT | CURRENT | `test_notifications.py`, `test_support_center.py` |
| Calidad, despacho formal, planificación avanzada | MISSING | MISSING | Decisiones de alcance pendientes; no se infieren |

El bloque del 05/09 queda como histórico.

## Actualización verificada — 2026-09-05

Este bloque reemplaza las afirmaciones fechadas 04-09 sobre ejecución “completa
pero sin exponer”. El servicio tenía fallos de idempotencia y relación entre
sesión/asignación/avance; se corrigieron antes de conectarlo.

| Capacidad | Clasificación ahora | Evidencia / límite |
|---|---|---|
| Asignar/iniciar/pausar/reanudar/registrar/finalizar/ajustar | CURRENT para permisos de Oficina; PARTIAL para autoservicio | `production_execution_controller.py`, `ExecutionPanel.tsx`; no nuevo permiso de operario |
| Sesiones e historial por proceso | CURRENT, acotado | `execution_read_model.py`; eventos por cursor, sesiones/asignaciones máximo 200 |
| Incidencias de proceso | CURRENT | Reportar/revisar/resolver en API y React; no son NC ni bloqueos automáticos |
| Registro legacy de celda | WRONG como sustituto de ejecución con historial | Se rechazan cantidades/categoría/operario y avance legacy sobre componente con historial |
| Reimportación de PL | PARTIAL | Rechaza reemplazo con historial; aún falta publicar revisión conservando identidad |
| Dos superficies HTTP | DUPLICATED | Se conservan endpoints legacy por compatibilidad; no se oculta esta deuda |
| Lifecycle OT / QA / planificación / despacho formal | MISSING en aplicación | Estados/permisos/tablas parciales NO equivalen a flujos; decisiones pendientes documentadas |
| Abastecimiento operativo | CURRENT como estado declarado; PARTIAL como dominio completo | No stock/reserva/entrega/consumo separado, sin cambios inferidos de históricos SUMINISTRO |
| Drive por ID estable OT | MISSING | Evaluado y recomendado; no columna/backfill/migración aplicada en esta entrega |

Contratos y fases pendientes: [Domain Model](../../architecture/DOMAIN_MODEL.md).
Pruebas iniciales antes de cambios: 135 pasan, 20 fallan, 1 omitida. Tras migrar
las comprobaciones legacy a API vigente: **188 pasan, 1 omitida**, sin retirar
cobertura para ocultar fallos. Ver [Testing](../../operations/TESTING.md).
Los cambios se prueban exclusivamente en SQLite desechable. No se ejecutan
migraciones ni escrituras sobre Neon, Drive o el repositorio histórico.

RBAC corregido: login y auth-me serializan permisos efectivos desde el catálogo.
Los roles normalizados prevalecen sobre `rol` legacy; no se restauran privilegios
retirados/inactivos ni se vuelven a sembrar roles de usuarios ya mapeados.

> Status: CURRENT · Last verified: 2026-09-04
> One row per major capability area. This document exists so a future agent
> cannot confuse a plan with reality — every "Current implementation" cell
> is evidence-backed, not summarized from another document's conclusion.

| Capability | Intended behavior | Current implementation | Status | Gap | Next step |
|---|---|---|---|---|---|
| OT lifecycle | 7-state governed machine (`BORRADOR`→…→`CERRADA`/`CANCELADA`), gated transitions, events | Free-text `estado`, 3 controller-allowed values, no derivation, no events | **INTENDED not built** | P0-02 | Build `WorkOrderLifecycleService`; add 6 missing RBAC capabilities |
| Production execution | Operator starts/pauses/records/completes real work sessions | Data model complete (V5.5/5.6); 1 of 11 service commands reachable, only via a legacy route | **INTENDED not built (surface)** | P0-01 | Expose the other 10 commands via thin `/api/v1` adapters — no new logic needed |
| Packing List revisions | Immutable, confirmed, versioned snapshots | Schema complete (V5.2/5.3); legacy import still overwrites `componentes_ot` directly, revision tables unread | **INTENDED not built (surface)** | P1-01/P1-07 | Read revisions in the OT workspace first (cheap), then move import/publish behind `/api/v1` |
| Route versioning | Immutable, publishable route versions | Schema + service complete (V5.4); zero endpoint | **INTENDED not built (surface)** | P1-02 | Add `/api/v1/production/routes*` |
| Personnel assignment | Supervisor assigns responsible/support personnel via UI | Service complete; legacy endpoints exist; zero React UI | **BLOCKED** | P1-04 | Endpoint + selector UI on the OT workspace |
| Incident reporting | Report/review/resolve production incidents, independent of blocking | Service complete (`ProductionIncidentService`, in the same file as execution); zero endpoint | **BLOCKED** | P1-03 | Endpoint + UI |
| Tareo (labor hours) | Derived read model from real sessions/events | Not implemented — and correctly so, since sessions/events aren't populated yet | **INTENDED, correctly deferred** | P1-05 | Build only after P0-01 produces real data — building it now would invent data |
| Warehouse requirement/delivery | Formal header+items+partial-delivery entity | Only a state column + audit trail exists | **FUTURE (V5.7)** | — | Blocked on TBD-05/07/08 |
| Warehouse mutation | Change a supply item's state | **Fully real** — the one working production mutation outside Users/Profile | **CURRENT** | none | — |
| Dashboard | Real-data supervision surface, no fake metrics | Real, actively iterated this session (KPI expansion, no invented values) | **CURRENT** | none | — |
| Photo report | Generate a print-ready OT photo report | Fully real, rate-limited, capped at 20 images | **CURRENT** | none | — |
| Other 4 report types | Avance/faltantes/galvanizado/abastecimiento reports | UI placeholders, honestly labeled "Próximamente" | **UI PLACEHOLDER** | — | Build when data sources are stable (Operating Model §16) |
| User/role administration | CRUD users, assign roles from a fixed catalog | Fully real | **CURRENT** | none | — |
| RBAC — lifecycle capabilities | `orders.prepare/complete/close/cancel/block`, `production.release` | Absent from the 44-permission catalog | **INTENDED not built** | — | Add alongside P0-02 |
| RBAC — FUTURE-domain permissions | Quality/Planning/Logistics/client-portal capabilities | Present in the catalog, gate nothing (no modules exist) | **Dormant, not a bug** | P2-03 | Leave as-is until those modules are built, or explicitly mark reserved |
| Module classification (Warehouse/Documents/Messages) | OPTIONAL per Design Freeze | `system_modules` DB seed marks them `CORE` | **Contradiction, unresolved** | P2-04 | Product-owner decision, then fix the seed in an authorized migration |
| React-only frontend | Single visible frontend, no Jinja | **Fully complete** — `backend/templates/` doesn't exist | **CURRENT** | none | — |
| `/api/v1` as the only API surface | All new functionality behind one versioned, consistent boundary | 42 of 62 routes are still the pre-cutover legacy surface, 2 of them actively used | **Partially achieved** | P2-02 | Freeze legacy (no new functionality there — already the stated policy); migrate the 2 live legacy endpoints (Warehouse mutation, photo gallery) to `/api/v1` opportunistically |
| Test coverage of retired Jinja contracts | N/A | Two obsolete test files (27 tests) were deleted, not rewritten, since the last gap audit | **Resolved by removal** | — | Verify no *behavioral* coverage was lost, not just contract coverage — see [`operations/TESTING.md`](../../operations/TESTING.md) |
| Cloud deployment | Azure Container Apps (named, not committed) | No cloud deployment evidence anywhere in this repository | **FUTURE** | — | Not started; do not claim deployed status |

## How to keep this document honest

Any time a gap in this table is closed, update **both** this row and the
corresponding entry in
[`architecture/TSM_CORE_IMPLEMENTATION_GAPS.md`](../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md)
— they must never drift apart. If you're unsure whether something counts as
"closed," it isn't — verify against the actual route/service/table, not
against a comment or a variable name that merely suggests it.
