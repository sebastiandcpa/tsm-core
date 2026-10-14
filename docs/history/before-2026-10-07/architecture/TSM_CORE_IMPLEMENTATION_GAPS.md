> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Implementation Gaps

## Production V1 handoff — 2026-09-05 (latest owner scope)

Implemented: manual production completion and separate Admin OT closure,
multi-role union, terminal production/scope write guards, explicit status/actions
inside OT and Production workspaces. The existing execution engine is retained.
Quality/Dispatch/advanced planning/ERP are OUT OF V1, not unfinished V1 gates.
See [current lifecycle](../../../product/OT_LIFECYCLE.md) and [tests](../../../operations/TESTING.md).

Next model: do not reopen subsystem expansion or redesign. First verify browser
actions and concurrency on an isolated PostgreSQL copy. Review/apply data-only
RBAC revision `20260905_0026` only through an authorized deployment workflow;
Neon was not migrated. Runtime auto-repair is not a deployment workaround.
No new columns/tables; no recovery/reopening path exists. Historical `estado`
remains separate from V5 lifecycle. Scope revision publication remains a future
improvement: current V1 rejects destructive reimports once history exists.
Changes are left uncommitted; no push or production deployment was performed.

## Actualización de ejecución — 2026-09-05

Esta verificación sustituye las afirmaciones históricas de “cero API/UI” y
“servicio completo” en P0-01/P1-03/P1-04. Se detectaron y probaron fallos de
reintentos/relaciones/estado antes de exponer comandos. Clasificación:

| Gap | Estado actual | Qué queda |
|---|---|---|
| P0-01 | MITIGADO, no cerrado | API y React funcionales para Oficina; autoservicio/identidad/permisos de operario pendientes TBD-14/V3-06 |
| P1-03 | MITIGADO | Reportar/revisar/resolver incidencia por proceso; no NC ni política automática de bloqueo |
| P1-04 | MITIGADO | Asignar/finalizar asignación desde matriz; directorio existente, sin vinculación Usuario–Personal por nombre |
| P1-01/P1-07 | ABIERTO con protección | Importación con historial se rechaza; falta publicar/consultar revisión no destructiva |
| P0-02 | ABIERTO | Lifecycle no se activa por inferencia; autoridades y gates pendientes |
| P2-05 | CERRADO para contratos API actuales | 20 pruebas legacy migradas; suite completa 188 pasan, 1 omitida V4 aislada |
| QA/PCP/despacho formal | MISSING/PARTIAL | Contratos y decisiones en DOMAIN_MODEL, sin entidades especulativas |

Verificación actual reproducible: `test_execution_api.py`,
`test_execution_integrity.py`, pruebas V5/retrospectiva/API existentes,
typecheck/build y vista local sintética. No se cambió el estado de Neon ni Drive.
No declarar este trabajo listo para despliegue sin validar concurrencia en
PostgreSQL aislado y compatibilidad V4 sobre copia. SQLite verde no lo sustituye.

RBAC: se corrigieron listas incompletas de permisos de sesión y la resurrección
de privilegios por fallback legacy/seed de usuarios ya mapeados; pruebas en
`test_api_v1.py`. No se modificaron asignaciones en la base real.

> **Propósito.** Diferencia entre lo que el producto **debe** hacer (`docs/diagrams/**`, Operating Model)
> y lo que **hace hoy** (código en `main` + trabajo no commiteado de esta sesión).
> Complemento de [Master Blueprint](../../../architecture/TSM_CORE_MASTER_BLUEPRINT.md).
>
> **Evidencia:** Alembic hasta `20260830_0025` (V5.6, confirmado head en el re-audit del
> 2026-09-04 — cadena lineal de 25 revisiones, sin ramas) · **153 tests colectados**
> (`pytest --collect-only -q`, 2026-09-04; pass/fail real NO VERIFICADO en este re-audit —
> requiere `TEST_DATABASE_URL` local confirmado, ver
> [`../operations/TESTING.md`](../../../operations/TESTING.md)) · `npm run typecheck` + `npm run build` verdes.
> **Este documento no autoriza** migraciones, DDL/DML, cambios de autorización ni V5.7.
>
> ---
> **Re-auditoría 2026-09-04 — qué cambió desde la última verificación de este documento:**
> - `tests/test_ui_consistency.py` y `tests/test_work_order_ux.py` (los 27 fallos de P2-05
>   atribuidos a contratos Jinja retirados) **ya no existen** en `backend/tests/` — fueron
>   eliminados, no reescritos. El conteo total de tests bajó de ~187 a 153 colectados.
>   P2-05 debe releerse como "parcialmente resuelto por retiro", no como abierto sin cambios.
> - Confirmado por inspección directa: `backend/templates/` no existe y ningún controlador
>   llama `render_template` — el cutover React-only es un hecho verificado, no una
>   declaración de intención.
> - Confirmado por inspección directa: los 42 endpoints legacy bajo `/api/produccion/*`,
>   `/api/mes/*`, `/api/seguimiento/*`, `/api/mensajes/*`, `/catalogo-ot/*`, `/reporte/api/*`
>   **siguen registrados y vivos** (no fueron borrados, solo sus vistas Jinja) — confirma
>   P2-02 exactamente como estaba descrito. Catálogo completo de rutas:
>   [`../api/API_OVERVIEW.md`](../../../api/API_OVERVIEW.md).
> - Corrección menor: `ProductionIncidentService` (P1-03) no es un archivo separado —
>   vive en `backend/services/production_execution_service.py`, junto con
>   `ProductionExecutionService`. Sigue sin tener ningún endpoint que lo llame.
> - Nuevo trabajo visual no relacionado con estos gaps funcionales, ya commiteado: rediseño
>   del header/nav (composición de dos bandas inspirada en el sistema histórico), rediseño
>   del Dashboard (KPIs enriquecidos con datos reales ya existentes en el backend, sin
>   inventar ninguno), pulido de botones/dropdowns/iconos en Orders/Production/Warehouse/
>   Reports/Settings. Ninguno de estos cambios toca los gaps funcionales listados abajo.
> ---

## Leyenda

**Severidad** — `P0` bloquea el uso del producto o miente sobre datos · `P1` capacidad CORE aprobada
ausente · `P2` deuda que frena evolución · `P3` cosmético/ordenado.
**Tipo** — `FUNC` funcional · `VIS` visual · `TD` deuda técnica · `TEST` deuda de pruebas · `LEG` deuda legacy.
**Estado** — `ABIERTO` · `MITIGADO` (parcial en esta sesión) · `CERRADO`.

---

## 0. Resumen ejecutivo

| # | Gap | Tipo | Sev | Estado |
|---|---|---|:--:|---|
| P0-01 | El Operador no tiene superficie de ejecución (start/pause/progress/complete) en `/api/v1` ni en React | FUNC | P0 | ABIERTO |
| P0-02 | El lifecycle V5 de la OT (`estado_operacional`, `bloqueos_ot`) existe en DB/modelo pero **nadie lo usa** | FUNC | P0 | ABIERTO |
| P0-03 | Contrato roto: Warehouse React leía claves en español que la API nunca devuelve | FUNC | P0 | **MITIGADO** |
| P0-04 | Contrato roto: Settings leía `stats.activos/…` y `roles: string[]` inexistentes | FUNC | P0 | **MITIGADO** |
| P0-05 | `updateSupplyState` enviaba `expected_version: 1` fijo → 409 en todo PL con versión > 1 | FUNC | P0 | **MITIGADO** |
| P1-01 | Packing List: importar/validar/clasificar/publicar revisión solo existe en endpoints legacy | FUNC | P1 | ABIERTO |
| P1-02 | Rutas: `ProductionRouteService` (crear/versionar/publicar) sin endpoint ni UI | FUNC | P1 | ABIERTO |
| P1-03 | Incidencias: `ProductionIncidentService` sin endpoint ni UI | FUNC | P1 | ABIERTO |
| P1-04 | Asignación de personal sin superficie React (existe en legacy) | FUNC | P1 | ABIERTO |
| P1-05 | Tareo (read model de trabajo real) inexistente | FUNC | P1 | ABIERTO |
| P1-06 | Reporte fotográfico: API `POST` existe, la UI no lo ofrecía | FUNC | P1 | **MITIGADO** |
| P1-07 | Revisiones de PL no se leen en ninguna vista (la matriz usa componentes legacy) | FUNC | P1 | ABIERTO |
| P2-01 | `produccion_controller.py` (2 647 líneas) concentra lógica de negocio | TD | P2 | ABIERTO |
| P2-02 | Dos superficies HTTP paralelas (`/api/v1` y `/api/produccion·mes·seguimiento`) | TD/LEG | P2 | ABIERTO |
| P2-03 | Catálogo RBAC declara permisos de dominios FUTURE y le faltan los de ciclo de OT | TD | P2 | ABIERTO |
| P2-04 | Seed `system_modules` marca Warehouse/Documents/Messages como CORE (Design Freeze dice OPTIONAL) | TD | P2 | ABIERTO |
| P2-05 | 39 tests fallidos (54 fallos) por contratos Jinja retirados | TEST | P2 | ABIERTO |
| P2-06 | Sin tests de frontend (0 pruebas para React) | TEST | P2 | **MITIGADO parcialmente** (fixture de contrato en compilación) |
| P2-07 | UI no oculta acciones por permiso | FUNC/TD | P2 | **MITIGADO** (hook `useCan` + 3 puntos reales) |
| OPS-01 | El fallback SPA devuelve `index.html` (200) para `/assets/*`: si el servidor arrancó antes del build, la app se ve **en blanco** | FUNC/TD | P1 | ABIERTO (observado en vivo) |
| P3-01 | `NavigationSidebar.tsx` es código muerto | TD | P3 | ABIERTO |
| P3-03 | `docs/AGENT_FILE_OWNERSHIP.md` describe locks de una migración multi-agente ya terminada | LEG | P3 | ABIERTO |
| P3-02 | Micro-labels a 9px en vez de 7.5px históricos (decisión de legibilidad) | VIS | P3 | ACEPTADO |

---

## 1. Gaps funcionales CORE

### P0-01 · Ejecución del operador sin superficie

- **INTENDED** (`SEQUENCE_OPERATOR_EXECUTION`, Operating Model §7.2): el operador ve su trabajo asignado y
  ejecuta comandos atómicos `start / pause / resume / progress / complete`, cada uno con sesión, evento e
  idempotencia.
- **CURRENT**: `services/production_execution_service.py` implementa **todos** esos comandos (V5.5). De ellos,
  solo `capture_retrospective_execution` está cableado, desde el endpoint legacy
  `PUT /api/produccion/avances/<id>/ejecucion-retrospectiva`. `/api/v1` no expone **ninguna** mutación de
  producción; el SPA es 100 % lectura en Producción.
- **GAP**: el rol `produccion_planta` no puede trabajar en el sistema. La cadena
  `asignación → sesión → evento` no se alimenta desde la aplicación.
- **DEPENDENCIAS**: RBAC (`production.edit`), decisión de UX de operador, `TBD-03` (bloqueo/omisión).
- **ACCIÓN**: exponer en `/api/v1/production/progress/<id>/{start,pause,resume,progress,complete}`
  delegando **sin lógica nueva** al servicio existente; después construir la vista de operador.
  El servicio ya valida estado, cantidades e idempotencia: el controlador debe ser un adaptador delgado.

### P0-02 · Lifecycle de OT no operativo

- **INTENDED**: `BORRADOR → PREPARACION → EN_EJECUCION → EN_FINALIZACION → COMPLETADA → CERRADA`
  (+ `CANCELADA`), con bloqueo y archivo como condiciones ortogonales y una capacidad por transición.
- **CURRENT**: `catalogo_ot.estado_operacional` **no se lee ni se escribe en ningún controlador o servicio**;
  `bloqueos_ot`/`BloqueoOT` tampoco. La aplicación usa `catalogo_ot.estado` con texto libre restringido a
  `{'En Proceso','No Empezado','Terminado'}` (`gestion_ot_controller.ALLOWED_OT_STATES`).
- **GAP**: sin máquina de estados no hay precondiciones, ni puertas de finalización, ni bloqueo con motivo,
  ni evento por transición. El estado es una etiqueta manual.
- **ACCIÓN**: crear `WorkOrderLifecycleService` (transición + validación + evento de auditoría) **antes** de
  tocar la UI. Mantener `estado` legacy sincronizado durante la convivencia; no borrar la columna.
- **BLOQUEADO POR**: `TBD-01`, `TBD-02`, `TBD-06`.

### P1-01 · Packing List (importar → publicar revisión)

- **INTENDED** (`SEQUENCE_PACKING_LIST`): importación candidata → validación → clasificación → publicación
  atómica de revisión inmutable + materialización de componentes.
- **CURRENT**: `POST /api/produccion/importar` (legacy) importa Excel y escribe componentes; las tablas
  `importaciones_packing_list`, `packing_list_revisions` y `packing_list_revision_items` existen y tienen
  backfill V5.3, pero **ningún read model ni vista las consume** (`grep PackingListRevision` en
  `controllers/` + `utils/` solo devuelve chequeos de capacidad de esquema).
- **GAP**: el SPA no puede importar ni publicar; el concepto "revisión" es invisible para el usuario.
- **ACCIÓN**: primero exponer *lectura* de revisiones en el workspace de la OT (barato, sin riesgo);
  después mover import/publicación a un servicio con frontera transaccional y endpoint `/api/v1`.

### P1-02 · Rutas de fabricación

`ProductionRouteService` implementa `create_draft / create_next_version / add_step / update_step / publish`
con guards de inmutabilidad, pero **no hay endpoint ni pantalla**. Hoy la ruta se elige por Packing List en
el import legacy y se muestra en modo lectura. Acción: endpoints `/api/v1/production/routes*` + panel de
rutas para Supervisor. Sin cambio de dominio.

### P1-03 · Incidencias

`ProductionIncidentService.create/review/resolve` existe y `incidencias_produccion` está migrada. No hay
endpoint ni UI, y la separación incidencia ≠ bloqueo (P0-02) todavía no se puede mostrar.

### P1-04 · Personal y asignaciones

`GET/POST /api/produccion/personal` y la asignación por proceso existen en legacy; el SPA no las expone.
`ProductionExecutionService.assign/finish_assignment` ya cubre el dominio. Acción: endpoints `/api/v1` +
selector de personal por proceso en el workspace de la OT.

### P1-05 · Tareo

No existe read model de trabajo real. La evidencia (`sesiones_personal_proceso`, `eventos_produccion`)
existe desde V5.5 pero está vacía en la práctica porque P0-01 impide generarla.
**Orden correcto: P0-01 → datos reales → Tareo.** Construir Tareo antes sería inventar información.

### P1-06 · Reporte fotográfico — **MITIGADO en esta sesión**

`POST /api/v1/production/orders/<id>/photo-report` (permiso `reports.generate`),
`GET /reporte/api/fotos/<ot_id>` y `services/photo_report_builder.py` ya existían y funcionaban sin ninguna
superficie de usuario. Ahora hay un diálogo real (`features/reports/PhotoReportDialog.tsx`) que lista las
fotografías de la OT, permite agrupar cada una por proceso (decisión del usuario, nada inferido),
respeta el límite de 20 imágenes del backend y abre el HTML devuelto en una pestaña para imprimir/PDF.
Entradas: tabla de **Reports** (columna Reporte) y barra de contexto de **Production OT**; ambas visibles
solo con `reports.generate`.
**Pendiente:** las otras cuatro acciones de reporte siguen deshabilitadas con motivo — no existen generadores.
**Sin verificar:** requiere Google Drive configurado; si no lo está, la API responde 503 y el diálogo lo muestra.

### OPS-01 · Los assets del build pueden servirse como HTML (pantalla en blanco)

**Observado en vivo** en la instancia local durante esta sesión (`http://localhost:5000`, navegador real):

```
GET /assets/index-<hash>.css  → 200 text/html      (debería ser 200 text/css o 404)
consola: "Refused to apply style … MIME type ('text/html')"
consola: "Failed to load module script … MIME type of \"text/html\""
resultado: <div id="root"> vacío → pantalla negra/blanca
```

- **CAUSA**: `app.py` monta WhiteNoise sobre `frontend/dist` **solo si el directorio existe en el import**
  (`if _REACT_DIST.is_dir():`). Si Flask arrancó antes de que existiera el build, WhiteNoise nunca se monta;
  entonces `spa_fallback` atrapa también `assets/…` porque `_is_spa_route()` solo excluye
  `api/`, `static/`, `health` y `reporte/`, y devuelve `index.html` con `200 text/html`.
- **EFECTO**: la aplicación parece rota (pantalla vacía sin error visible) tanto si el servidor es viejo
  como si el `index.html` servido referencia hashes que ya no existen.
- **MITIGACIÓN OPERATIVA HOY**: reiniciar `app.py` **después** de cada `npm run build`.
- **ARREGLO RECOMENDADO** (backend, 1 línea, fuera del alcance de esta misión):
  añadir `'assets/'` a los prefijos excluidos en `_is_spa_route()` para que un asset ausente devuelva
  404 y el fallo sea evidente en lugar de silencioso.
- **NO SE MODIFICÓ** nada de esto: la misión prohíbe tocar el backend.

### OPS-02 · El servidor de desarrollo no proxyaba la galería de fotografías

`vite.config.ts` solo redirigía `/api`; el diálogo de reporte fotográfico consulta además
`GET /reporte/api/fotos/<ot_id>` (ruta legacy). Sin ese proxy la función solo servía en el build de
producción. **Corregido** añadiendo `/reporte` al proxy de desarrollo (cambio de tooling de frontend).

---

## 2. Gaps de contrato Frontend ↔ API (auditoría completa)

Se comparó cada tipo de `frontend/src/api/*.ts` con el payload real del endpoint.

| Endpoint | Contrato | Resultado |
|---|---|---|
| `GET /api/v1/auth/me` | `CurrentUser` | ✅ |
| `GET /api/v1/orders` · `/orders/<id>` | `OrderListItem` · `OrderSummary` | ✅ |
| `GET /api/v1/production/orders` | `ProductionOrderListItem` | ✅ |
| `GET /api/v1/production/orders/<id>` | `ProductionOrderWorkspace` | ✅ |
| `GET /api/v1/production/tracking` | `ProductionTrackingData` | ✅ |
| `GET /api/v1/reports/orders` | `ReportOrder` | ✅ |
| `GET /api/v1/profile` | `ProfileData` | ✅ |
| `GET /api/v1/dashboard` | `DashboardData` | ⚠️ corregido: faltaba `id`; sobraban `production_url`/`warehouse_url` (nunca existieron) |
| `GET /api/v1/warehouse/orders/<id>/supplies` | `SupplyItem`, `WarehouseKPIs` | ❌→✅ **6 de 8 campos y los 6 KPIs no existían** |
| `GET /api/v1/users` | `SettingsStats`, `roles` | ❌→✅ 4 de 5 stats y el tipo de `roles` no existían |
| `PUT /api/mes/almacen/componentes/<id>/estado` | `expected_version` | ❌→✅ enviaba `1` fijo |

### P0-03 · Warehouse (corregido)

El payload real es `{id, ot_id, ot, cliente, pl_id, pl, site, code, category, subcategory, description,
quantity, unit, weight_kg, state, pl_version}`; el SPA leía `{codigo, descripcion, cantidad, unidad, peso,
estado}`. Efectos en producción: tabla de suministros con columnas vacías, `<select>` sin valor, filtro por
estado que no coincide nunca y **excepción al buscar** (`s.codigo.toLowerCase()` sobre `undefined`).
Los KPIs (`{total, pendiente, en_compra, comprado, en_almacen, despachado}`) tampoco existían: el payload
real es `{requirements, pending, in_purchase, purchased, not_purchased, available, dispatched, in_progress,
eligible_quantity, advanced_quantity, progress}`.
**Corregido** en `api/warehouse.ts` + `pages/WarehousePage.tsx` (solo frontend). Además la lista de OTs
ahora distingue **avance de abastecimiento** (`progress`) de **avance de producción** (`production_progress`),
que antes se mostraban con la etiqueta equivocada, y usa `warehouse_state` para el badge.

### P0-05 · Bloqueo optimista roto (corregido)

`updateSupplyState(..., expectedVersion = 1)` enviaba siempre `1`; el backend compara contra
`packing_lists.version` y responde `409 «Otra persona actualizó esta OT»`. Cualquier PL editado alguna vez
era inmutable desde el SPA. Ahora se envía `supply.pl_version` (dato que el payload ya traía).

### P0-04 · Settings (corregido)

`stats` real: `{total, active, admins, office, plant}`. `roles` real: `[{clave, nombre}]`, no `string[]`;
las casillas de rol comparaban objeto contra clave, de modo que **no se podía asignar ningún rol** desde el
modal. Corregido en `api/settings.ts` + `pages/SettingsPage.tsx`.

---

## 3. RBAC — contradicciones

| Hallazgo | Evidencia | Severidad | Acción propuesta |
|---|---|:--:|---|
| Permisos de dominios FUTURE en el catálogo (`quality.*`, `logistics.*`, `planning.*`, `client_portal.*`, `warehouse.kardex.view`, `warehouse.adjust`) | `utils/rbac_catalog.py` vs Module Map | P2 | Marcarlos como reservados o retirarlos del seed cuando exista decisión; **no tocar sin autorización** |
| Faltan las capacidades de ciclo del Operating Model (`orders.prepare`, `production.release`, `orders.complete`, `orders.close`, `orders.cancel`, `orders.block`) | Operating Model §4.3 vs catálogo | P1 | Añadirlas junto con P0-02, no antes |
| Endpoints Warehouse de `/api/v1` protegidos con `ot.view` en lugar de `warehouse.view` | `api_v1_controller.warehouse_*` | P2 | Cambiar solo con prueba que lo respalde (hoy `almacen` tiene ambos, así que no hay exposición nueva) |
| La mutación de Warehouse vive en `/api/mes/...` (legacy) y no en `/api/v1` | `mes_controller.update_supply_state` | P2 | Migrar a `/api/v1` manteniendo permiso `warehouse.movements.create` y `expected_version` |
| La UI no oculta el `<select>` de estado a quien no tiene `warehouse.movements.create` | `WarehousePage` | P2 | Gatear por permiso (el backend ya rechaza con 403; hoy el usuario ve una acción que fallará) |
| Gating de UI casi inexistente (solo `users.manage` en el shell y `capabilities.view_tracking` en OT) | `frontend/src` | P2 | Introducir un helper `useCan(permission)` cuando se agreguen acciones mutantes |

**No se modificó ninguna autorización en esta sesión.** No se detectó ninguna fuga de datos: el fallback SPA
sirve `index.html` para cualquier ruta no-API (200 sin sesión), pero **todos** los datos pasan por `/api/v1`
con `@api_permission_required`.

---

## 4. Deuda técnica de arquitectura

| Id | Hallazgo | Evidencia | Acción incremental segura |
|---|---|---|---|
| P2-01 | Lógica de negocio en controlador | `produccion_controller.py` 2 647 líneas: import Excel, cálculo de celdas, configuración de procesos, mensajes | Extraer **por caso de uso** hacia `utils/*_service.py` a medida que cada capacidad se exponga en `/api/v1`. Nunca en bloque |
| P2-02 | Dos superficies HTTP | `/api/v1/*` (React) y `/api/produccion·mes·seguimiento/*` (legacy) | Congelar la legacy: sin funcionalidad nueva ahí. Migrar endpoint por endpoint con test de contrato |
| P2-03 | Servicios V5 sin adopción | `ProductionRouteService`, `ProductionIncidentService` sin llamadores; `ProductionExecutionService` con 1 de 12 métodos usados | Cablearlos vía `/api/v1` (P1-02/03, P0-01) |
| P2-04 | Clasificación de módulos contradictoria | seed V5.1 `system_modules` vs Design Freeze | Decisión de producto; corregir seed en la próxima migración autorizada |
| P2-05 | Convivencia legacy deliberada | `schema_capabilities`, modelos `*V5`, columnas `*_real` | Mantener hasta completar backfill y reconciliación. **No** limpiar todavía |
| P3-01 | Código muerto en frontend | `layouts/NavigationSidebar.tsx` no lo renderiza nadie (el shell usa topbar) | Eliminar cuando el owner confirme que no se volverá al sidebar |

---

## 5. Deuda de pruebas

`pytest -q` → **132 passed · 54 failed · 1 skipped**. Los fallos se concentran en 4 archivos:

| Archivo | Fallos | Clasificación | Acción |
|---|:--:|---|---|
| `tests/test_ui_consistency.py` | 14 | `RETIRE_OBSOLETE_CONTRACT` — afirma sobre plantillas Jinja y `static/css|js` eliminados | Retirar o reescribir contra el DOM de React (requiere test runner de frontend) |
| `tests/test_work_order_ux.py` | 13 | `RETIRE_OBSOLETE_CONTRACT` / `MIGRATE_FRONTEND` — busca `class="tsm-ot-link"`, menús y textos servidos por Jinja | Igual que arriba; algunos casos son *product rules* que conviene conservar como tests de API |
| `tests/test_security.py` | 11 | Mixto (ver abajo) | **Revisar caso por caso; es el único grupo sensible** |
| `tests/test_tracking_photos.py` | 1 | `RETIRE_OBSOLETE_CONTRACT` — espera texto renderizado en servidor | Reescribir contra el endpoint de fotos |

### Análisis de `test_security.py` (verificado)

| Test | Síntoma | Veredicto |
|---|---|---|
| `test_only_admin_can_open_user_management` | `GET /admin/usuarios` → 200 para no-admin | **No es fuga**: el fallback SPA devuelve `index.html`; los datos exigen `users.manage` en `/api/v1/users`. El test codifica el contrato server-rendered |
| `test_viewer_cannot_modify_production_or_generate_reports` | obtiene `{403, 405}` | 405 = ruta legacy retirada; sin exposición |
| `test_viewer_cannot_open_photographic_report` | 404 vs 403 esperado | ruta retirada |
| `test_report_routes_require_authentication` | 404 vs 302 | ruta retirada |
| `test_report_image_count_is_limited`, `test_report_rejects_malformed_image_identifiers` | 405 | los límites siguen implementados en el endpoint `/api/v1` de reporte fotográfico; **falta reescribir la prueba contra él** ⚠️ |
| resto (chat/tracking/editor/catalog) | esperan HTML o `static/js/*.js` | contratos Jinja retirados |

> **Riesgo real detectado:** al retirar las rutas legacy quedaron **sin cobertura** los límites de tamaño y
> validación de identificadores del reporte fotográfico. Es la prueba de seguridad que conviene reescribir
> primero contra `POST /api/v1/production/orders/<id>/photo-report`.

**Verificación en navegador.** Se abrió la instancia local real (solo lectura, sin credenciales). No fue
posible validar visualmente los módulos autenticados; el único hallazgo fue OPS-01. La verificación visual
completa sigue pendiente y requiere una sesión iniciada por el propietario.

**P2-06 · Sin pruebas de frontend.** No hay Vitest/Testing Library y añadir un runner exige instalar
dependencias (fuera del alcance de esta sesión). Mitigación implementada sin dependencias nuevas:
`frontend/src/api/contracts.fixture.ts` fija la **forma** de los 11 payloads vivos, cada uno anotado con el
serializador de backend que refleja. No se importa en ninguna parte (no entra al bundle) pero `tsc -b`
lo verifica, de modo que renombrar un campo del tipo rompe la compilación en un archivo que apunta
explícitamente al serializador correspondiente.
**Sigue pendiente:** pruebas de comportamiento (render, filtros, estados) y una comparación automática
contra respuestas reales del backend — para eso sí hace falta un runner.

---

## 6. Gaps visuales (tras el trabajo de esta sesión)

| Id | Hallazgo | Sev | Estado |
|---|---|:--:|---|
| VIS-01 | Módulos alineados al sistema histórico de Producción (shell, strip 66px, panel 34px, tabla 44–48px, control 36px) | P1 | **CERRADO** en esta tanda |
| VIS-02 | Micro-labels a 9px en vez de los 7.5px históricos | P3 | ACEPTADO (legibilidad) |
| VIS-03 | Falta la vista de operador (pantalla táctil, objetivos grandes) — no existe diseño porque no existe la capacidad | P1 | Depende de P0-01 |
| VIS-04 | La matriz no muestra alertas por fila (`row-alert` histórico) porque la API no expone `alerta` | P2 | Requiere decisión de dominio, no CSS |
| VIS-05 | Sin estados de "sin permiso" en la UI (el usuario ve acciones que el backend rechazará) | P2 | Ligado a P2-07 |

---

## 7. Orden recomendado

1. **P0-01** — exponer los comandos de ejecución en `/api/v1` (adaptador delgado sobre el servicio V5.5) y
   construir la vista de operador. Desbloquea Tareo, WIP real y la utilidad del MES.
2. **P1-06** — conectar el reporte fotográfico existente a la UI de Reports (valor inmediato, riesgo bajo).
3. **P0-02** — `WorkOrderLifecycleService` + capacidades RBAC de ciclo; luego transiciones en Orders.
4. **P1-01/P1-07** — lectura de revisiones de PL en el workspace; después import/publicación en `/api/v1`.
5. **P1-02/P1-03/P1-04** — rutas, incidencias y personal sobre servicios ya existentes.
6. **P2-05** — reescribir primero las pruebas de seguridad del reporte fotográfico; luego retirar los
   contratos Jinja obsoletos en bloque documentado.
7. **P1-05** — Tareo, solo cuando existan sesiones y eventos reales.
8. **V5.7 Warehouse** — únicamente tras decisión sobre `TBD-05`, `TBD-07` y `TBD-08`.
