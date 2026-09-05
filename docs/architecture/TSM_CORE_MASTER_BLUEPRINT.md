# TSM Core — Master Blueprint

> **Propósito.** Modelo mental único de TSM Core: qué es el producto, quién lo usa, cómo fluye una OT,
> qué conceptos existen y cómo se relacionan los módulos.
> **Fuente primaria:** `docs/diagrams/**` + `docs/TSM_CORE_OPERATING_MODEL.md`.
> **Fuente secundaria:** implementación actual (`controllers/`, `utils/`, `models/`, `frontend/src/`).
> **Regla:** ante conflicto manda el diagrama/Operating Model para *intención*, y el código para *estado actual*.
> Lo que no está respaldado por evidencia se marca `TBD` y **no** se implementa.
>
> Estado del documento: `CURRENT` a la fecha de la última revisión de código (Alembic `20260830_0025`, V5.6).
> Documentos hermanos: [Implementation Gaps](TSM_CORE_IMPLEMENTATION_GAPS.md) · [Design System](../design/TSM_CORE_DESIGN_SYSTEM.md).

---

## 1. Producto

**TSM Core — Technology for Smart Manufacturing** es un **MES** (Manufacturing Execution System) para
operación metalmecánica. No es un ERP, no es un sistema de inventario y no es un CRM.

La **Orden de Trabajo (OT)** es la raíz operativa: todo hecho productivo, material, documental y de
trazabilidad cuelga de una OT. El producto responde tres preguntas operativas:

1. **¿Qué hay que fabricar?** → OT → Packing List → revisión inmutable → líneas → componentes.
2. **¿Cómo va?** → ruta publicada → pasos → avance por componente/proceso → avance físico ponderado por kg.
3. **¿Quién hizo qué y cuándo?** → asignación → sesión de trabajo → evento de producción → auditoría.

### Principios no negociables (heredados del Operating Model)

- Un único servicio de progreso: nadie recalcula avance por su cuenta (`services/production_progress.py`).
- Evidencia separada: asignar ≠ trabajar ≠ mutar ≠ configurar.
- Inmutabilidad de lo publicado: revisión de PL y versión de ruta publicadas no se editan.
- Nunca fabricar historia: no se inventan sesiones, eventos ni timestamps retrospectivos.
- Warehouse es **OPTIONAL**; el CORE no depende de él.

---

## 2. Mapa de módulos

| Clasificación | Módulos | Nota |
|---|---|---|
| **CORE** | RBAC/System, Orders, Packing List, Production, Traceability | Producto mínimo |
| **OPTIONAL V5** | Warehouse (`PLANNED V5.7`), Documents, Messages, Notifications | Instalables; sin dependencia inversa del CORE |
| **FUTURE** | Quality, Planning, External Logistics, Commercial, ERP, Portal, IoT, Multi-tenancy | Sin entidades V5 aprobadas |

> **Contradicción registrada:** el seed V5.1 (`system_modules`) marca Warehouse/Documents/Messages como
> `CORE`, mientras el Design Freeze los define `OPTIONAL`. El contrato funcional aprobado es el Design
> Freeze; la semilla es deuda de implementación (ver Gaps · TD-03).

Dependencias: `Orders → Packing List → Production → Traceability`. `Packing List ⇢ Warehouse` solo para
líneas gestionables. `Warehouse ⇢ Production` solo como handoff de material.

---

## 3. Actores

Actor de negocio ≠ rol de software. La tabla siguiente es responsabilidad funcional; la autorización real
la define RBAC (§8).

| Actor de negocio | Objetivo | Modifica | Solo consulta | Rol(es) actuales más cercanos |
|---|---|---|---|---|
| Administrador del sistema | Acceso y configuración seguros | usuarios, roles, permisos, módulos | operación con permiso | `administrador_sistema` |
| Supervisor de Producción | Preparar, gobernar y cerrar ejecución | PL, clasificación, rutas, asignaciones, ajustes, incidencias | WIP, trazabilidad, KPIs | `produccion_oficina` |
| Operador de Producción | Ejecutar pasos asignados | su sesión y avance permitido | OT/componente asignado | `produccion_planta` (**hoy casi solo lectura**) |
| Responsable de Almacén | Atender necesidades internas | flujo Warehouse (`PLANNED V5.7`) | contexto productivo mínimo | `almacen` |
| Consulta / Gerencia | Decidir con evidencia | nada por defecto | dashboard, estado, reportes | `gerencia`, `administracion`, `comercial` |
| Calidad / Planeamiento / Logística | Capacidades posteriores | no definido en V5 | según RBAC futuro | `calidad`, `planeamiento`, `logistica` |

**Brecha estructural (Operating Model §7.2):** el actor *Operador* no tiene hoy superficie de ejecución;
`produccion_planta` es un rol de consulta. Ver Gaps · P0-01.

---

## 4. Ciclo de vida de la OT

### 4.1 Lifecycle canónico (intención)

```
BORRADOR → PREPARACION → EN_EJECUCION → EN_FINALIZACION → COMPLETADA → CERRADA
   ↘            ↘             ↘               ↘
                        CANCELADA (con motivo)
```

Condiciones **ortogonales** (no son estados del enum):

- **Bloqueo**: `bloqueos_ot` — una OT puede estar `EN_EJECUCION` *y* bloqueada por material.
- **Archivo**: `archivado` — solo aplicable a `CERRADA` o `CANCELADA`; es visibilidad/retención, no resultado productivo.

| Transición | Capacidad responsable | Precondición |
|---|---|---|
| crear → `BORRADOR` | `orders.create` | identidad y fechas válidas |
| `BORRADOR` → `PREPARACION` | `orders.prepare` | datos iniciales validados; **transición explícita**, no automática |
| `PREPARACION` → `EN_EJECUCION` | `production.release` | preparación mínima confirmada (PL publicado + ruta asignada) |
| `EN_EJECUCION` → `EN_FINALIZACION` | `production.complete` | fabricación completa |
| `EN_FINALIZACION` → `COMPLETADA` | `orders.complete` | puertas aplicables cumplidas (según módulos habilitados) |
| `COMPLETADA` → `CERRADA` | `orders.close` | cierre autorizado |
| no terminal → `CANCELADA` | `orders.cancel` | motivo obligatorio (constraint DB ya existe) |
| no terminal → bloquear/desbloquear | `orders.block` | mismo estado + condición ortogonal |
| `CERRADA`/`CANCELADA` → archivar | `orders.archive` | — |

`TBD-01`: cancelar desde `COMPLETADA`. El texto dice “cualquier estado no terminal”; el diagrama congelado
no dibuja esa arista. **No implementar hasta decisión del product owner.**

### 4.2 Realidad implementada

`catalogo_ot.estado` es **texto libre** con tres valores admitidos por controlador
(`ALLOWED_OT_STATES = {'En Proceso','No Empezado','Terminado'}`). La columna `estado_operacional` y la
tabla `bloqueos_ot` **existen en el modelo y la migración V5.1 pero ningún controlador ni servicio las
lee o escribe**. No existe un `WorkOrderLifecycleService`. Ver Gaps · P0-02.

**Consecuencia de producto:** hoy “estado de OT” es una etiqueta administrativa manual y **no** deriva del
avance físico ni de las puertas de finalización. Esa separación es correcta conceptualmente
(estado ≠ avance) pero la máquina de estados aprobada no está operando.

---

## 5. Conceptos de dominio

### 5.1 Cadena canónica

```
OT → Packing List → Revisión (inmutable) → Línea de revisión → Componente
   → Versión de ruta publicada → Paso de ruta → Avance (ProcessProgress)
   → Asignación → Sesión de trabajo → Evento de producción
```

### 5.2 Definiciones y separaciones obligatorias

| Concepto | Es | **No** es | Tabla |
|---|---|---|---|
| **OT** | raíz operativa e identidad comercial | contenedor de líneas | `catalogo_ot` |
| **Packing List** | contenedor por site/lote dentro de una OT | la OT; ni el Excel | `packing_lists` |
| **Importación** | archivo candidato parseado y validado | revisión | `importaciones_packing_list` |
| **Revisión de PL** | snapshot inmutable confirmado | contenedor editable | `packing_list_revisions` |
| **Línea de revisión** | ítem congelado con categoría | componente productivo | `packing_list_revision_items` |
| **Componente** | elemento fabricable derivado de una línea `FABRICACION` | línea de PL | `componentes_ot` |
| **Suministro** | línea `PERNERIA`/`SUMINISTRO` gestionable por Almacén | componente productivo | línea + `estado_suministro` (legacy) |
| **Ruta** | identidad de secuencia productiva | ejecución | `rutas_produccion` |
| **Versión de ruta** | definición publicada e inmutable | ruta | `ruta_versiones` + `ruta_version_procesos` |
| **Proceso** | definición de tipo de trabajo (HAB/ARM/SOL/...) | ejecución de ese trabajo | `procesos_produccion` |
| **ProcessProgress** | estado agregado de un componente en un paso | evento ni sesión | `avance_elemento_proceso` |
| **Asignación** | quién *debe* trabajar, con rol y vigencia | prueba de trabajo realizado | `asignaciones_personal_proceso` |
| **Sesión de trabajo** | intervalo real trabajado por una asignación | explicación de la mutación | `sesiones_personal_proceso` |
| **Evento de producción** | qué comando ocurrió, delta, actor, momento (append-only, idempotente) | auditoría de configuración | `eventos_produccion` |
| **Incidencia** | problema operativo reportado | bloqueo de la OT | `incidencias_produccion` |
| **Bloqueo de OT** | condición ortogonal autorizada con motivo | estado del ciclo | `bloqueos_ot` |
| **Evento de auditoría** | cambio administrativo/maestro (antes/después) | evento de producción | `eventos_auditoria` |
| **Tareo** | lectura derivada de sesiones+eventos (quién trabajó, cuánto) | entidad propia | *(read model, no tabla)* |

> **Tareo no es una entidad nueva.** Es el read model construido sobre `sesiones_personal_proceso` +
> `eventos_produccion`. Cualquier futura implementación debe derivarlo, no duplicarlo. Ver §7.

### 5.3 Invariantes de negocio

1. Un componente/proceso = **una** fila de progreso. Varias personas participan vía **asignaciones**, nunca duplicando filas.
2. Solo una sesión no terminal (`ABIERTA`/`PAUSADA`) por asignación.
3. `CERRADA`/`ANULADA` de sesión exigen fecha de fin; cerrar sesión **no** completa el proceso.
4. Los eventos son append-only e idempotentes (`idempotency_key` único; trigger bloquea update/delete).
5. Una revisión publicada no se edita; una nueva supera a la anterior sin borrar historia.
6. Una versión de ruta publicada es inmutable; los cambios generan otra versión.
7. `Despacho` (`des`) **no** cuenta para el avance físico de fabricación.
8. Componentes sin peso válido se **excluyen** del denominador y se reportan como excepción visible (`unweighted_components`), nunca se les inventa un peso.
9. Cambiar responsable no implica completar proceso; personal inactivo conserva historia pero no recibe asignaciones nuevas.
10. Cancelar una OT exige motivo (constraint DB `ck_catalogo_ot_estado_operacional_v5`).

### 5.3-bis Dos "avances" que no deben mezclarse

| Avance | Qué mide | Fuente | Dónde se muestra |
|---|---|---|---|
| **Avance físico de producción** | fabricación real ponderada por kg | `avance_elemento_proceso` vía `production_progress` | OT, cola, seguimiento, dashboard |
| **Avance de abastecimiento** | madurez del flujo de compra/entrega ponderada por cantidad (0/25/50/75/100 % según estado) | `componentes_ot.estado_suministro` vía `warehouse_progress` | Almacén |

El avance de abastecimiento **no es inventario** y **no es producción**. Mostrarlo con la etiqueta del otro
es un error de producto, no de estilo (ocurrió en la UI de Almacén y está corregido).

### 5.4 Fórmula única de avance

```
ratio_paso        = clamp(cantidad_completada / cantidad_requerida, 0, 1)
avance_componente = Σ(ratio_paso × peso_paso) / Σ(peso_paso_aplicable) × 100
avance_agregado   = Σ(kg_componente × avance_componente) / Σ(kg_componente)
```

Peso del paso: `ruta_version_procesos.peso` → `ruta_procesos.peso` → `procesos_produccion.peso_default`.
Fallback legacy (`*_real`, `catalogo_ot.process_weights/active_processes`) solo cuando el componente no
tiene ninguna fila normalizada aplicable. Implementación: `services/production_progress.py` (única fuente).

---

## 6. Flujos principales

### 6.1 Crear OT
Transacción independiente del Packing List. Resultado: OT en `BORRADOR` + evento de auditoría.
La transición a `PREPARACION` es explícita y autorizada.

### 6.2 Packing List → revisión publicada
`Seleccionar archivo → importación CANDIDATA → validar → clasificar líneas → publicar`.
La publicación es **una sola frontera transaccional**: crear revisión `ACTIVA`, congelar ítems, marcar la
anterior `SUPERADA`, marcar importación `CONFIRMADA` y materializar/actualizar componentes `FABRICACION`.
Categorías: `FABRICACION` (produce componente), `PERNERIA`/`SUMINISTRO` (gestionables por Almacén),
`OTRO` (exige revisión manual).

### 6.3 Preparar producción
Leer ítems inmutables → crear/actualizar componentes → seleccionar **versión de ruta publicada** →
asignar `ruta_version_id` → crear `ProcessProgress` por componente y paso aplicable → crear asignaciones.
**No** se crea ninguna sesión de trabajo en la preparación.

### 6.4 Ejecución del operador (comandos atómicos)
`open_session` · `pause_session` · `resume_session` · `record_progress(delta)` · `complete_process`
· `adjust_progress` (excepcional, con motivo y before/after) · `close/annul_session`.
Cada comando muta el agregado **y** anexa su evento en la misma transacción, con `idempotency_key`.
Implementado en `services/production_execution_service.py` (V5.5).

### 6.5 Incidencia ≠ bloqueo
Reportar incidencia crea `ProductionIssue ABIERTA` y **no** bloquea la OT. Bloquear es una decisión
separada, autorizada y auditada (`bloqueos_ot`).

### 6.6 Warehouse handoff (`PLANNED V5.7`)
`línea gestionable → requerimiento → ítems → gestión/compra/preparación → entrega BORRADOR → CONFIRMADA`.
Confirmar entrega incrementa cantidades entregadas, recalcula ítem y cabecera, y anexa evento — todo atómico.
No crea ni descuenta stock global: **no hay inventario, Kardex ni compras contables en V5**.

---

## 7. Personal, asignación, sesión y tareo (arquitectura objetivo)

```
Persona (personal_produccion)
  └─ Asignación (asignaciones_personal_proceso)   rol: RESPONSABLE | APOYO   estado: PENDIENTE|ACTIVA|FINALIZADA
       └─ Sesión (sesiones_personal_proceso)       estado: ABIERTA|PAUSADA|CERRADA|ANULADA
            └─ Evento (eventos_produccion)         tipo + delta + actor + momento
                 └─ Read model "Tareo"             agregación por persona / OT / proceso / periodo
```

Reglas para cualquier implementación futura de Tareo:

- **Tareo se deriva**, nunca se captura como entidad paralela.
- “Personal que trabajó en la OT” = sesiones/eventos, **no** asignaciones.
- Las cantidades se atribuyen al evento/sesión que las produjo.
- Un cambio de turno cierra o pausa la sesión y abre otra; no se edita la anterior.
- Horas trabajadas = Σ intervalos de sesión menos pausas. Si una sesión no tiene fin, es WIP, no cero.
- Retrospectiva: `capture_retrospective_execution` existe para registrar hechos pasados **sin** fabricar
  timestamps ni sesiones falsas; cualquier ampliación debe mantener esa garantía.

Estado: estructura implementada (V5.5/V5.6), **superficie de usuario inexistente** (Gaps · P0-01, P1-05).

---

## 8. Permisos

Modelo: `usuarios ↔ usuario_roles ↔ roles_sistema ↔ rol_permisos ↔ permisos_sistema`
(catálogo canónico en `utils/rbac_catalog.py`; 45 permisos, 10 roles).
La autorización se aplica con `@api_permission_required(...)` sobre `/api/v1` y con
`current_user.has_permission(...)` en controladores legacy y plantillas de datos.

Permisos efectivamente usados hoy por la API v1: `ot.view`, `production.view`,
`production.summary.view`, `production.edit` (solo como *capability* informativa), `reports.view`,
`reports.generate`, `users.manage`.

**Contradicciones detectadas** (detalle y severidad en Gaps · RBAC):

- El catálogo declara permisos de dominios `FUTURE` (quality.*, logistics.*, planning.*, client_portal.*,
  warehouse.kardex.view, warehouse.adjust) que **no** corresponden a capacidades V5 aprobadas.
- El Operating Model nombra capacidades de ciclo (`orders.prepare`, `production.release`,
  `orders.complete`, `orders.close`, `orders.cancel`, `orders.block`) que **no existen** en el catálogo.
- `warehouse.view` / `warehouse.movements.create` existen, pero los endpoints de Warehouse de `/api/v1`
  se protegen con `ot.view`, y la mutación de estado de suministro vive en un endpoint legacy `/api/mes/...`.

---

## 9. Arquitectura

**Actual:** `React + TypeScript + Vite → /api/v1 → Flask → servicios/read models → SQLAlchemy → PostgreSQL`,
conviviendo con controladores legacy que exponen JSON (`/api/produccion/*`, `/api/mes/*`, `/api/seguimiento/*`)
y con integración Google Drive para documentos/fotografías.

**Capas observadas:**

| Capa | Ejemplos | Salud |
|---|---|---|
| Read models | `order_read_model`, `production_read_model`, `production_order_read_model` | buena, sin lógica de escritura |
| Servicios de dominio | `production_execution_service`, `production_route_service`, `production_progress`, `warehouse_progress` | buenos, pero poco adoptados por controladores |
| Controladores | `produccion_controller` (2 647 líneas), `gestion_ot_controller`, `mes_controller` | **lógica de negocio dentro del controlador** |
| Compatibilidad | `schema_capabilities`, modelos `*V5`, columnas `*_real` | intencional y documentada |

**Regla de evolución:** React nunca replica fórmulas ni reglas de estado; `/api/v1` consume los servicios
centrales, incluida la única fórmula de progreso.

---

## 10. Módulos de la aplicación React (propósito, no diseño)

| Módulo | Pregunta que responde | Superficie hoy |
|---|---|---|
| Dashboard | ¿Qué requiere atención ahora? | KPIs reales, alertas, producción/abastecimiento por OT (solo lectura) |
| Orders | Encontrar, entender y entrar a una OT | catálogo paginado con búsqueda/estado (solo lectura) |
| Production Queue | ¿En qué debe trabajar producción ahora? | cola con preparación, ruta, avance, peso, fecha, alertas (solo lectura) |
| Production Tracking | Supervisión transversal de OTs activas | resumen, lista activa, avance por proceso, alertas (solo lectura) |
| Production OT | Workspace maestro de una OT | contexto, identidad, ruta, rail de PL, KPIs, matriz (solo lectura) |
| Warehouse | Atender suministros por OT | listado + suministros + cambio de estado (**única mutación operativa del SPA**) |
| Reports | Consultar y generar reportes | listado de OTs; reporte fotográfico existe en API pero no está expuesto en la UI |
| Settings | Gestión de accesos | usuarios, roles, alta/edición (mutación real) |
| Profile | Datos propios y contraseña | mutación real |

---

## 11. Puntos abiertos (`TBD`) que requieren decisión del product owner

| Id | Tema | Impacto |
|---|---|---|
| `TBD-01` | ¿Se puede cancelar una OT `COMPLETADA`? | máquina de estados |
| `TBD-02` | ¿La UI encadena `BORRADOR → PREPARACION` automáticamente? | UX de creación |
| `TBD-03` | Restaurar proceso `BLOQUEADO` al estado activo previo (no hay columna que lo persista) | comando/payload |
| `TBD-04` | ¿Inmutabilidad de revisiones PL con guard de base de datos o solo de servicio? | integridad |
| `TBD-05` | Política compensatoria al anular una entrega confirmada / cancelar ítem comprado | V5.7 |
| `TBD-06` | Autoridad final para crear/cerrar/cancelar OT por instalación | RBAC |
| `TBD-07` | ¿`SUMINISTRO` histórico es gestionable por Almacén? (el backfill solo marcó `PERNERIA`) | datos |
| `TBD-08` | ¿Una entrega pendiente condiciona un paso productivo? | V5.7 |
