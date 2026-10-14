> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Traceability Matrix

## Delta de reconstrucción — 2026-09-05 (prevalece sobre filas históricas)

| Necesidad / evidencia | Dominio y caso | Implementación | Verificación | Estado |
|---|---|---|---|---|
| Word: delegar, ejecutar y reportar; misión: reutilizar servicio | UCT-EXE-01/03/04/05 | `ProductionExecutionService`, adaptador `/api/v1/production/progress/<id>/commands/<command>`, `ExecutionPanel` dentro de Producción | `test_execution_api.py`, `test_execution_integrity.py`, `test_database_v5_production.py` | CURRENT Oficina; autoservicio PARTIAL |
| Misión: no mezclar sesión/persona/componente | Relaciones del agregado y reintentos | Validación de vínculo, cantidad finita, huella del comando, lock + versión | Reintento pausa/resume, key reutilizada, sesión ajena, rollback | CURRENT |
| Drive: NC de planta y misión: incidencias | UCT-EXE-06, NO inspección QA | Incidencia por proceso + BitacoraOT; revisar/resolver | API y servicio; relación OT/componente | CURRENT acotado |
| Misión: preservar alcance e historia | UCT-SCOPE, BR-PL | `scope_integrity.py`, rechazo legacy 409 antes de borrar/reescribir | `test_execution_api.py` | PARTIAL; no publicación de revisión |
| Misión: PL cargado por Responsable MES y Oficina | Capacidad de carga interna ≠ dueño del archivo de Ingeniería | `scope_edit_required` en crear/renombrar/reordenar/importar PL | Pruebas RBAC acotadas | CURRENT API; UI de importación pendiente |
| Misión: producción desde producción, almacén desde almacén | Workspace OT y dominios | `OrderDomainPage`, matriz con detalle operativo, ruta SPA almacén corregida | typecheck/build + verificación local sintética | CURRENT |
| Word / organigrama / matriz Drive | QA, PCP, despacho, lifecycle | Contratos objetivo en `DOMAIN_MODEL.md`, decisiones enlazadas | Auditoría documental, no prueba de funciones inexistentes | MISSING/PARTIAL |

No se reutilizan ni modifican archivos del repositorio histórico: se consulta su
controlador de producción solo como evidencia del origen del adaptador legacy.

> Status: CURRENT · Last verified: 2026-09-04
> Maps business capability → use case → actor/role → API → backend service/
> read model → model/table → frontend feature → tests → status. Prioritizes
> core capabilities over every small helper. Cross-references the detailed
> per-domain docs rather than re-deriving their content.

| Capability | Use case(s) | Actor/role | API | Service/read model | Model/table | Frontend feature | Tests | Status |
|---|---|---|---|---|---|---|---|---|
| Login/session | UC-AUTH-01..03 | Any user | `POST/GET /api/v1/auth/*` | Flask-Login directly | `usuarios` | `features/auth` | `test_security.py` (partial, see gap) | CURRENT |
| Browse OT catalog | UC-OT-01 | `ot.view` | `GET /api/v1/orders` | `read_models/order_read_model.py` | `catalogo_ot`, `packing_lists` | `features/orders` | `test_api_v1.py` | CURRENT |
| View OT summary | UC-OT-02 | `ot.view` | `GET /api/v1/orders/<id>` | `order_read_model.py` | `catalogo_ot` | `features/orders` (`OrderSummaryPage`) | `test_api_v1.py` | CURRENT |
| Create/edit/archive OT | UC-OT-03 | `ot.edit`/`ot.archive` | Legacy `POST /catalogo-ot/*` | inline in `gestion_ot_controller.py` | `catalogo_ot` | **none** | `test_work_order_integrity.py` (partial) | BLOCKED (legacy-only) |
| OT lifecycle transition | UC-OT-04 | Named but absent from RBAC | none | none | `catalogo_ot.estado_operacional` (unused) | **none** | **none** | INTENDED, not built |
| Production execution queue | UC-PROD-01 | `production.view` | `GET /api/v1/production/orders` | `production_read_model.py` + `production_progress.py` | `avance_elemento_proceso`, `componentes_ot` | `features/production` (Execution) | `test_api_v1_production.py` | CURRENT |
| Production OT workspace (read) | UC-PROD-02 | `production.view` | `GET /api/v1/production/orders/<id>` | `production_order_read_model.py` | as above + `rutas_produccion` | `features/production` (`ProductionOrderPage`) | `test_api_v1_production_order.py` | CURRENT |
| Production tracking (cross-OT) | UC-PROD-03 | `production.summary.view` | `GET /api/v1/production/tracking` | `production_read_model.py` | as above | `features/production` (Tracking) | `test_api_v1_production_tracking.py` | CURRENT |
| Assign personnel | UC-PROD-04 | `production.personnel.assign` (permission exists, unwired) | none | `production_execution_service.assign` | `asignaciones_personal_proceso` | **none** | `test_production_personnel_period.py` (schema only) | BLOCKED |
| Start/pause/resume/complete a session | UC-PROD-05..06 | `produccion_planta` (no scoped permission exists) | none | `production_execution_service.{open,pause,resume,record_progress,complete_process}` | `sesiones_personal_proceso`, `eventos_produccion` | **none** | none targeting this path | BLOCKED |
| Retrospective execution capture | UC-PROD-07 | `production.edit` | Legacy `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva` | `production_execution_service.capture_retrospective_execution` | as above | **none** (no React UI) | `test_production_retrospective_execution.py` | CURRENT (legacy-only) |
| Define/version/publish route | UC-PROD-08 | `production.process.edit` (adjacent) | none | `production_route_service.py` | `ruta_versiones`, `ruta_version_procesos` | **none** | none | BLOCKED |
| Report/resolve incident | UC-PROD-09 | none scoped | none | `production_execution_service.ProductionIncidentService` | `incidencias_produccion` | **none** | none | BLOCKED |
| Import/publish PL revision | UC-PROD-10 | `production.edit` | Legacy `POST /api/produccion/importar` (destructive, not the revision path) | inline in `produccion_controller.py` | `packing_list_revisions` (unused), `componentes_ot` (used) | **none** | `test_production_v2.py` (partial) | CURRENT (legacy, non-revision path) / BLOCKED (revision path) |
| Consult warehouse catalog/supplies | UC-WH-01 | `ot.view` | `GET /api/v1/warehouse/orders*` | inline in `mes_controller.py` + `warehouse_progress.py` | `componentes_ot.estado_suministro` | `features/warehouse` | none targeting `/api/v1/warehouse` directly | CURRENT |
| Change supply state | UC-WH-02 | `warehouse.movements.create` | Legacy `PUT /api/mes/almacen/componentes/<id>/estado` | inline in `mes_controller.py` | `movimientos_almacen` | `features/warehouse` | `test_warehouse_progress_service.py` (service-level) | CURRENT |
| Formal warehouse requirement | UC-WH-03 | none (V5.7) | none | none | none | none | none | FUTURE |
| Generate photo report | UC-RPT-01 | `reports.generate` | `POST /api/v1/production/orders/<id>/photo-report` + legacy `GET /reporte/api/fotos/<id>` | `photo_report_builder.py` | `fotos_seguimiento` (Drive-linked) | `features/reports` | `test_security.py` (targets legacy contract — needs rewrite, see Testing doc) | CURRENT |
| Other report types | UC-RPT-02 | `reports.view` | none | none | none | `features/reports` (placeholder cards) | none | UI PLACEHOLDER |
| Manage users | UC-USR-01..03 | `users.manage` | `/api/v1/users*` | inline in `api_v1_controller.py` | `usuarios`, `roles_sistema` | `features/users` | `test_security.py` (admin self-protection cases) | CURRENT |
| Manage own profile | UC-USR-04 | authenticated | `/api/v1/profile*` | inline in `api_v1_controller.py` | `usuarios` | `features/profile` | none | CURRENT |
| Dashboard supervision | (cross-cutting, not a single UC) | `ot.view` | `GET /api/v1/dashboard` | inline in `mes_controller.py` + `production_progress.py` + `warehouse_progress.py` | multiple (aggregated) | `features/dashboard` | none targeting `/api/v1/dashboard` directly | CURRENT |

## Reading this table

- **"none" in Frontend feature** means the capability has zero UI, even if
  the API/service exists — cross-reference
  [`product/USE_CASE_CATALOG.md`](../../product/USE_CASE_CATALOG.md) for the
  BLOCKED/INTENDED distinction on why.
- **Tests marked "(schema only)" or "(service-level)"** verify the
  data-model invariant or the service's own logic in isolation, not the
  end-to-end HTTP path — a genuinely different (weaker) guarantee than a
  route-level contract test.
- This table intentionally excludes small helper capabilities (e.g.
  `messages.*`, `documents.*` beyond what's already covered) to keep it
  readable — see the per-domain architecture docs for anything not listed
  here.
