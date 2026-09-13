# Auditoría — Módulo de Planeamiento (TSM Core)

Fecha: 2026-09-13 · Rama: `redesign/erp-plant-ui` · Esquema de referencia: `20260913_0045` (laboratorio). Neon sigue en `20260911_0036`.

Documento de diagnóstico y diseño. **No incluye código.** Todo lo que se afirma como “existe” fue verificado en el repositorio; lo que no se pudo verificar se marca como **POR VERIFICAR**.

---

## 1. Objetivo del módulo

Responder, con datos reales y sin inventar historia, las preguntas de la oficina de producción:

1. ¿Qué OT deben fabricarse, en qué orden y entre qué fechas? (plan de OT)
2. ¿Qué entra a cada proceso (corte, armado, soldadura, galvanizado, pintura, despacho) cada día/semana? (plan por proceso)
3. ¿Llegamos al compromiso? ¿Qué OT van tarde o en riesgo? (plan vs real vs compromiso)
4. ¿Qué frena el plan? (Stand By, incidencias, falta de material)
5. ¿Cuánta carga (kg) cae sobre cada proceso en un periodo? (carga vs capacidad)

Principio rector ya establecido en el proyecto: **plan ≠ real ≠ compromiso**. Cada fecha tiene una sola fuente y nunca se deriva una de otra.

---

## 2. Inventario de lo que YA existe

### 2.1 Datos (tablas)

| Tabla | Migración | Qué guarda | Estado |
|---|---|---|---|
| `ot_origen` | 0039 / 0045 | Documento de origen: tipo, número, emisión, cliente documental, suministro, **inicio documental** (`doc_fecha_inicio`), **término original inmutable** (`comp_termino_original`), área, lugar de entrega, características, pesos, `documento_id` | Operativo (lectura/escritura vía Nueva/Editar OT + PDF) |
| `ot_sub_ot` | 0045 | Sub-OT del documento (número, descripción, cantidad) | Operativo, **sin estado ni plan propio** |
| `ot_planificacion` | 0040 (renombra `ot_produccion_meta`) | `plan_inicio_fabricacion`, `plan_termino_fabricacion`, **`comp_termino_vigente`** (compromiso reprogramado), **`plan_despacho`**, **`prioridad_nivel`** | Tabla lista; **solo las dos fechas de plan tienen endpoint de escritura** |
| `prioridad_niveles` (`PrioridadNivel`) | 0040 | Catálogo de prioridad por entero (10 Crítica, 20 Alta, …), menor ordena primero | Catálogo sembrado; **sin UI ni endpoint** |
| `ot_plan_proceso` | 0042 | Una fila por OT × proceso: `plan_inicio`, `plan_fin`, `kg_planificados` (NULL = todo el alcance); único `(ot_id, proceso_id)` | **Nace vacía a propósito**; solo lectura |
| `ot_ciclo_vida` (`CatalogoOTV5`) | 0041 | Estado operacional, `fecha_produccion_terminada` (fin real), `fecha_cierre` | Operativo |
| `bloqueos_ot` (`BloqueoOT`) | 0038 | Stand By: alcance, motivo, severidad, área solicitante, fecha de bloqueo/resolución | Operativo (endpoints `/orders/<id>/standby`) |
| `avance_elemento_proceso` (V5) | 0024 | Avance real por componente × proceso: `aplica`, `cantidad_completada`, `fecha_inicio`, `fecha_fin`, `origen_fecha` | Operativo — **fuente del “real”** |
| `ruta_procesos` / `ruta_versiones` | 0023 / 0028 | Secuencia de procesos por ruta (`orden`) | Operativo — **fuente de la secuencia** |
| `procesos_produccion` | — | Catálogo de procesos | Operativo |
| `puestos_produccion`, `personal_produccion` | 0027 | Puestos (código, nombre, activo); personal con `horas_base_jornal` | Operativo |
| `registros_tareo_produccion` | 0027 | Horas trabajadas por persona/avance/fecha con costo | Operativo — base para **capacidad histórica** |
| `incidencias_produccion`, `eventos_produccion` | — | Incidencias y eventos de ejecución | Operativo |
| `packing_lists` / revisiones | 0021 | Alcance y peso (kg) por OT | Operativo — **fuente de la carga** |
| `eventos_auditoria` | M0 | Auditoría con antes/después; acciones `OT_PLAN_MODIFICADO`, `OT_PRIORIDAD_CAMBIADA`, `OT_REPROGRAMADA`, `OT_STANDBY_*` ya existen | Operativo |

Capacidades en `utils/schema_capabilities.py`: `supports_ot_planificacion` (0040), `supports_ot_fechas_de_cierre` (0041), `supports_ot_plan_proceso` (0042), `supports_ot_documento_origen` (0045).

### 2.2 Servicios y read models

| Pieza | Qué hace |
|---|---|
| `services/process_plan.py` → `process_plan(order_id)` | Devuelve el alcance real de la OT por proceso (secuencia desde la ruta, kg desde el PL) con el plan encima; marca `kg_origen = PLANIFICADO/ALCANCE` y `complete` si todos los procesos tienen fecha |
| `services/process_plan.py` → `order_scope(order_id)` | Kg de alcance por proceso con la misma suma del avance ponderado |
| `read_models/order_read_model.py` → `_lifecycle_extras` | Fechas del ciclo en grupo sin N+1: creación, inicio real, fin real, término documental, despacho planificado/real |
| `read_models/dashboard_read_model.py` | Usa `ot_planificacion.plan_inicio/termino_fabricacion` para filtrar OT por periodo |
| `services/standby_service.py` | Abrir/resolver Stand By con auditoría |
| `services/work_order_service.py` | Alta/edición de OT; reprogramación con motivo obligatorio (`OT_REPROGRAMADA`) |

### 2.3 Endpoints existentes relacionados

| Método | Ruta | Permiso | Nota |
|---|---|---|---|
| GET | `/production/orders/<id>/plan-dates` (alias `fabrication-dates`) | `ot.view` | Lee `ot_planificacion` |
| PATCH | `/production/orders/<id>/plan-dates` | **`production.edit`** | Escribe solo `plan_inicio/termino_fabricacion`, audita `OT_PLAN_MODIFICADO`, bloquea OT cerradas |
| GET | `/production/orders/<id>/process-plan` | `ot.view` | Plan por proceso (solo lectura) |
| GET/POST | `/api/v1/orders/<id>/standby`, `…/resolve` | — | Stand By |
| GET | `/api/v1/orders` | `ot.view` | Listado con fechas del ciclo (`fechas`) |

### 2.4 Permisos y roles

* Permisos sembrados en `utils/rbac_catalog.py`: `planning.view`, `planning.edit`, `planning.schedule.edit`.
* El comentario del catálogo dice: *“Planeamiento no es un módulo de la matriz: sus permisos propios se conservan”*.
* Existe el rol **`planeamiento`** (etiqueta en `AppShell.tsx`). **POR VERIFICAR:** qué roles tienen hoy concedidos `planning.*` en `ROLE_SEED` y en Neon.
* **Ningún endpoint usa todavía `planning.*`**: la escritura de plan exige `production.edit`.

### 2.5 Frontend

* **No existe** `features/planning`, ni ruta `/planning`, ni ítem de navegación.
* Piezas reutilizables ya hechas: tabla de Órdenes con fechas del ciclo (`OrdersPage`), `DateCell`/`DispatchCell`, nota operativa, detalle de OT con “Fechas clave”, KPIs, `ProgressBar`, `StatusBadge`, `DrivePicker`, patrón de pestañas y cajón lateral.

---

## 3. Brechas y riesgos detectados

| # | Hallazgo | Impacto | Recomendación |
|---|---|---|---|
| B1 | **Dos parejas de fechas de “fabricación”**: el formulario Nueva/Editar OT escribe `catalogo_ot.fecha_iniciado/fecha_termino` (etiquetadas ahora “Inicio/Término de fabricación”), mientras el Dashboard y el endpoint de plan usan `ot_planificacion.plan_*_fabricacion`. | Dos verdades para el mismo concepto; el Dashboard puede no ver lo que se escribe en el formulario. | **Decisión obligatoria antes de construir.** Recomendado: el plan vive solo en `ot_planificacion`; `catalogo_ot.fecha_*` queda como legado/compromiso vigente y el formulario pasa a escribir el plan. Sin backfill automático (ver §6). |
| B2 | `ot_plan_proceso` sin endpoint de escritura ni UI. | No se puede planificar por proceso. | Endpoint PUT por OT (lote de procesos) con auditoría. |
| B3 | `prioridad_nivel`, `plan_despacho`, `comp_termino_vigente` sin escritura. | Prioridad y despacho planificado siempre `—`. | Endpoints dedicados con auditoría (`OT_PRIORIDAD_CAMBIADA`, `OT_REPROGRAMADA`). |
| B4 | `planning.*` no se usa; plan protegido por `production.edit`. | El rol Planeamiento no puede planificar sin permisos de producción. | Migrar a `planning.edit` / `planning.schedule.edit` (0036 pattern, lab primero). |
| B5 | No hay capacidad declarada por proceso/puesto (horas o kg/día). | No se puede comparar carga vs capacidad. | Fase 3: tabla de capacidad o derivar histórico del tareo (solo como referencia, marcada como estimada). |
| B6 | Sub-OT sin estado ni plan. | La captura de detalle pedía “Estado” por Sub-OT. | Fuera del MVP; decidir si una Sub-OT se planifica o solo se documenta. |
| B7 | Neon en 0036. | Nada de 0037–0045 existe en producción. | El módulo debe degradar con `SCHEMA_REQUIRED` hasta migrar. |
| B8 | Datos reales escasos (lab: 0 plan, 0 despacho planificado, 1 inicio real). | Pantallas vacías al inicio. | Mostrar `—` y estados vacíos honestos; **nunca** rellenar plan con lo ocurrido. |

---

## 4. Modelo conceptual propuesto

```
OT (catalogo_ot)
 ├─ ot_origen           → compromiso ORIGINAL (inmutable) + inicio documental
 ├─ ot_planificacion    → PLAN de OT (inicio/fin fabricación, despacho),
 │                        compromiso VIGENTE, prioridad
 ├─ ot_plan_proceso     → PLAN por proceso (inicio/fin, kg)
 ├─ avance_elemento_proceso → REAL por componente×proceso
 ├─ ot_ciclo_vida       → fin REAL de producción, cierre
 └─ bloqueos_ot         → Stand By (desvíos explicados)
```

Reglas:

1. **Secuencia** = `ruta_procesos.orden` (no se copia).
2. **Carga (kg)** = alcance del Packing List; `kg_planificados` solo si se planifica distinto (margen).
3. **Plan por proceso** debe caer dentro del plan de OT (advertencia, no bloqueo).
4. **Real** nunca se escribe desde Planeamiento.
5. **Compromiso original** no se toca; reprogramar escribe `comp_termino_vigente` con motivo obligatorio.
6. Todo cambio de plan/prioridad/compromiso → `eventos_auditoria` con antes/después.

Indicadores derivados (solo lectura, calculados al leer):

| Indicador | Cálculo |
|---|---|
| Atraso de inicio | `hoy > plan_inicio` y sin inicio real |
| Riesgo de término | avance ponderado vs % de tiempo transcurrido del plan |
| Cumplimiento | fin real vs `comp_termino_vigente` (o original si no hubo reprogramación) |
| Desvío por proceso | `plan_fin` del proceso vs MAX(`fecha_fin`) real del proceso |
| Carga semanal por proceso | Σ kg de `ot_plan_proceso` cuyo rango cae en la semana |

---

## 5. Cómo construirlo — fases

### Fase 0 — Decisiones (sin código)
* D1: resolver **B1** (fuente única del plan de fabricación).
* D2: quién planifica (roles con `planning.edit` / `planning.schedule.edit`).
* D3: granularidad: OT + proceso (recomendado); componente/Sub-OT después.
* D4: calendario laboral (días hábiles, feriados) — ¿se usa ya en el MVP?
* D5: ¿capacidad declarada o solo carga? (recomendado: solo carga en MVP).

### Fase 1 — Backend de escritura (MVP)
1. Migración de permisos: conceder `planning.*` a `planeamiento` y `administrador_sistema` (patrón 0036, `ON CONFLICT DO NOTHING`), **solo laboratorio**.
2. `PUT /api/v1/planning/orders/<id>` → `plan_inicio_fabricacion`, `plan_termino_fabricacion`, `plan_despacho`, `prioridad_nivel` (permiso `planning.edit`, bloqueo optimista, auditoría).
3. `POST /api/v1/planning/orders/<id>/reprogram` → `comp_termino_vigente` + motivo obligatorio (`OT_REPROGRAMADA`).
4. `PUT /api/v1/planning/orders/<id>/processes` → lote de `ot_plan_proceso` (permiso `planning.schedule.edit`), validando que el proceso pertenezca a la ruta y fechas coherentes.
5. Mantener `…/plan-dates` como alias de compatibilidad, cambiando el permiso de forma controlada.

### Fase 2 — Read models de lectura
1. `GET /api/v1/planning/orders?desde&hasta&prioridad&estado` — tablero de OT con plan, compromiso original/vigente, real, avance, Stand By activo e indicadores; **agrupado sin N+1** (mismo patrón que `_lifecycle_extras`).
2. `GET /api/v1/planning/load?desde&hasta&granularidad=semana` — carga kg por proceso y periodo desde `ot_plan_proceso` + alcance.
3. `GET /api/v1/planning/orders/<id>` — detalle: plan de OT + `process_plan` + desvíos por proceso.

### Fase 3 — Frontend
1. `features/planning/` con ruta `/planning` (permiso `planning.view`) e ítem de menú en Operaciones.
2. **Tablero de OT**: tabla densa (mismo estilo que Órdenes) con prioridad, plan inicio/fin, compromiso, real, avance, semáforo de riesgo, Stand By; edición en línea o panel lateral.
3. **Plan por proceso** (panel de OT): filas por proceso en orden de ruta, fechas y kg, advertencias fuera del plan de OT.
4. **Carga por proceso**: tabla/heatmap semana × proceso en kg (sin capacidad en MVP).
5. **Gantt** (opcional, fase posterior): barras plan vs real por OT/proceso.

### Fase 4 — Capacidad y alertas (posterior)
* Capacidad por proceso/puesto (declarada) y comparación con carga.
* Alertas: OT sin plan con fecha de compromiso próxima, procesos atrasados, Stand By largo.

---

## 6. Datos y migración — reglas de seguridad

* Migraciones **solo contra `tsm_core_v5_migration_test`** hasta autorización explícita para Neon.
* **Sin backfill que invente plan.** Si se decide B1 a favor de `ot_planificacion`, copiar `catalogo_ot.fecha_*` al plan solo con aprobación y marcándolo como “migrado desde fechas de OT”, nunca como plan original.
* `ot_plan_proceso` sigue vacío hasta que alguien planifique.
* Todo endpoint nuevo degrada con `409 SCHEMA_REQUIRED` si falta la revisión.

---

## 7. Pruebas mínimas por fase

| Fase | Pruebas |
|---|---|
| 1 | permisos (403 sin `planning.*`), auditoría antes/después, reprogramar sin motivo → 422, compromiso original intacto, proceso fuera de ruta → 422, OT cerrada → 409, conflicto de versión |
| 2 | mismo número de consultas para 1 y N OT, fechas `—` sin dato, indicadores con fechas límite, carga semanal con rangos parciales |
| 3 | tablero renderiza sin datos, edición envía payload correcto, errores visibles, sin desplazamiento horizontal |
| Rendimiento | listado de planeamiento < ~150 ms por página en laboratorio (referencia actual del listado de Órdenes: 143 ms) |

---

## 8. Fuera de alcance del MVP

Gantt interactivo, capacidad por puesto, planificación por componente o Sub-OT, optimización automática de secuencia, calendario de feriados, Almacén/abastecimiento.

---

## 9. Pendientes abiertos antes de empezar

1. Decisión **B1** (fuente única de fechas de plan).
2. Roles que planifican (y verificar grants actuales de `planning.*`).
3. Si el formulario Nueva/Editar OT debe seguir mostrando fechas de fabricación o delegarlas a Planeamiento.
4. Cambios aún **sin commit** en la rama (tabla de Órdenes, nota, formulario con PDF, Sub-OT 0119, rediseño del detalle) y ajustes de diseño del detalle pedidos y todavía no aplicados (Resumen a ancho completo, Incidencias/Historial a ancho completo, Mensajería solo con mensajes).
