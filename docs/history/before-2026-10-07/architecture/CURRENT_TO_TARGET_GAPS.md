> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Brechas de lo actual al MES objetivo

> **Delta 2026-09-05:** G-01/G-04/G-08 tienen ahora API + React de ejecución e
> historial por proceso para Oficina. G-02 sigue pendiente: no identidad
> Usuario–Personal ni autoservicio autorizado. G-06 incorpora rechazo del
> reemplazo destructivo con historial, no publicación de revisión. Las tablas y
> conteos del 04-09 siguientes son el baseline, no el estado final.
> Estado detallado: [Implementation Gaps](../../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md).
> El servicio NO era íntegro sólo por tener métodos: reintentos, relación de
> sesiones y estado compartido requirieron correcciones de dominio.

> Status: GAP ANALYSIS · 2026-09-04 · Verificado contra código
> Objetivo: [`../product/USE_CASE_TARGET_MES.md`](../../../product/USE_CASE_TARGET_MES.md) ·
> Secuencia: [`../product/TSM_CORE_PRODUCT_ROADMAP.md`](../../../product/TSM_CORE_PRODUCT_ROADMAP.md)
>
> Complementa —no sustituye— a
> [`TSM_CORE_IMPLEMENTATION_GAPS.md`](../../../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md), que
> conserva los identificadores P0/P1/P2. Aquí se mide contra el **modelo de
> producto objetivo**, no contra la intención documentada.

## Cómo leer las columnas

**BE** backend/servicio · **API** endpoint HTTP · **UI** pantalla React ·
**DB** tablas y restricciones. `✅` completo · `⚠️` parcial o sólo legacy ·
`❌` inexistente.

---

## 1. Tabla maestra de brechas

| # | Capacidad actual | Capacidad objetivo | Brecha | Prio | Depende de | BE | API | UI | DB |
|---|---|---|---|---|---|---|---|---|---|
| G-01 | El avance se edita como celda | El avance **se genera** al ejecutar trabajo real | Sesiones de trabajo sin superficie | **P0** | TBD-14 | ✅ | ❌ | ❌ | ✅ |
| G-02 | Nadie tiene trabajo asignado en el sistema | El operario ve y ejecuta su trabajo | Sin read model del operario ni permiso de ejecución | **P0** | TBD-14 | ⚠️ | ❌ | ❌ | ✅ |
| G-03 | `estado` es texto libre (3 valores) | Máquina de 7 estados gobernada | Sin servicio, sin endpoint, **sin claves RBAC** | **P0** | TBD-01/02, V3-02/09 | ❌ | ❌ | ❌ | **✅** |
| G-04 | Los eventos se escriben y no se leen | Trazabilidad consultable por OT | Falta sólo la lectura | **P1** | G-01 | ⚠️ | ❌ | ❌ | ✅ |
| G-05 | Crear una OT sólo por endpoint legacy | Alta y activación desde el MES | Sin UI React | **P1** | TBD-V3-02 | ✅ | ⚠️ | ❌ | ✅ |
| G-06 | Importación destructiva de Packing List | Revisión inmutable publicada | Tablas migradas y **sin leer** | **P1** | TBD-04, V3-03 | ⚠️ | ⚠️ | ❌ | ✅ |
| G-07 | Rutas fijas sembradas | Rutas versionadas y publicables | Servicio completo, **cero llamadores** | **P1** | — | ✅ | ❌ | ❌ | ✅ |
| G-08 | Incidencias inexistentes para el usuario | Reportar, revisar y resolver | Servicio + tabla, sin endpoint | **P1** | G-01 | ✅ | ❌ | ❌ | ✅ |
| G-09 | `lib` es sólo un paso con peso | Inspección, NC y liberación reales | Dominio de calidad completo por construir | **P2** | **TBD-11**, G-01 | ❌ | ❌ | ❌ | ❌ |
| G-10 | Estado de suministro por componente | Disponibilidad para fabricar | Sin lectura «¿puedo fabricar esto?» | **P2** | — | ⚠️ | ❌ | ❌ | ✅ |
| G-11 | `des` con peso 0 | Preparación de despacho derivada | Sin cálculo de readiness | **P2** | G-09 | ❌ | ❌ | ❌ | ⚠️ |
| G-12 | Sin fechas de planeamiento ni prioridad | Programar y comparar plan vs. real | Sin modelo de prioridad ni de plan | **P2** | G-01 | ❌ | ❌ | ❌ | ⚠️ |
| G-13 | **Carpeta de Drive resuelta por nombre** | Resuelta por **ID estable** | Sin `drive_folder_id` en `catalogo_ot` | **P1** ⚠️ | — | ⚠️ | ⚠️ | — | ❌ |
| G-14 | 2 documentos por OT (`planos`, `otros`) | ~39 referencias con completitud | `UNIQUE(ot_id, categoria)` limita a 2 | **P3** | G-13 | ⚠️ | ⚠️ | ❌ | ⚠️ |
| G-15 | Navegación sin filtro de permiso | Secciones según RBAC | Sólo `users.manage` condiciona | **P2** | — | — | — | ❌ | — |
| G-16 | Sin superficie de Ingeniería | Revisión de plano vigente | **No existe rol de Ingeniería** | **P3** | TBD-V3-03 | ❌ | ❌ | ❌ | ❌ |
| G-17 | Servicios externos invisibles | Estado de galvanizado/pintura/arenado | Sin modelo | **P3** | — | ❌ | ❌ | ❌ | ❌ |
| G-18 | Sin auditoría consultable | Pantalla de auditoría | `audit.view` sin superficie | **P3** | G-04 | ⚠️ | ❌ | ❌ | ✅ |

---

## 2. El hallazgo que reordena la lectura del backlog

### La base de datos está **por delante** de la aplicación

| Tabla / restricción | Estado | Consecuencia |
|---|---|---|
| `catalogo_ot.estado_operacional` | **`CHECK` con los 7 estados exactos** ya en el esquema | G-03 **no necesita migración de esquema** — sólo servicio, endpoints y 6 claves RBAC |
| `catalogo_ot` cancelación | `CHECK` que exige motivo + responsable + fecha si `CANCELADA` | La integridad de la cancelación ya está garantizada |
| `avance_elemento_proceso` | `UNIQUE(componente_id, proceso_id)` | «Una combinación componente/proceso = una fila» **es imposible de violar**, aunque el código lo intentara |
| `eventos_produccion` | `UNIQUE(idempotency_key)` + índices `(ot_id, fecha_hora)` y `(avance_id, fecha_hora)` | La idempotencia y la trazabilidad ya están soportadas |
| `packing_list_revisions` | `UNIQUE(pl_id, numero_revision)` + índice de revisión activa | El circuito inmutable existe y **no se lee** |
| `sesiones_personal_proceso` | Índice de sesión no terminal por asignación | Impide dos sesiones abiertas |

**Lectura correcta:** de las 18 brechas, **10 tienen la columna DB en `✅`**.
El trabajo pendiente dominante es **exponer**, no **inventar**.

### Y el servicio también

| Servicio | Comandos | Con llamador HTTP |
|---|---|---|
| `ProductionExecutionService` | 11 | **1** (`capture_retrospective_execution`) |
| `ProductionIncidentService` | 3 | **0** |
| `ProductionRouteService` | 5 | **0** |
| **Total** | **19** | **1** |

**18 de 19 comandos de dominio no tienen ninguna superficie HTTP.** Ésa es, en
una cifra, la brecha entre el producto actual y el MES objetivo.

---

## 3. Atención especial: `ProductionExecutionService`

**Ubicación:** `backend/services/production_execution_service.py`

| Comando | Caso objetivo | HTTP | Fase |
|---|---|---|---|
| `assign` | UCT-EXE-01 | legacy parcial | **1** |
| `finish_assignment` | UCT-EXE-01 | ❌ | **1** |
| `open_session` | UCT-EXE-03 | ❌ | **1** |
| `pause_session` | UCT-EXE-03 | ❌ | **1** |
| `resume_session` | UCT-EXE-03 | ❌ | **1** |
| `close_session` | UCT-EXE-03 | ❌ | **1** |
| `annul_session` | UCT-EXE-03 (alt) | ❌ | **1** |
| `record_progress` | UCT-EXE-04 | ❌ | **1** |
| `complete_process` | UCT-EXE-04 | ❌ | **1** |
| `adjust_progress` | UCT-EXE-05 | ❌ | 2 |
| `capture_retrospective_execution` | UCT-EXE-07 | ✅ legacy | ya |

**Calidad del servicio (verificada, no asumida):**

- `open_session` crea sesión **y** evento `PROCESS_STARTED` en una transacción.
- Idempotencia por `idempotency_key`, respaldada por un `UNIQUE` de BD.
- `capture_retrospective_execution` **no** crea `WorkSession` ni retrofecha
  `PROCESS_STARTED` — la regla de no fabricar historia ya está implementada.
- El cambio de responsable cierra la asignación previa como `CANCELADA`.

**Conclusión:** la Fase 1 es **trabajo de adaptador**, no de dominio. Nueve
comandos ya escritos y probados esperando un endpoint. Es la razón por la que
la Fase 1 es simultáneamente la de mayor valor y la de menor riesgo técnico.

---

## 4. Brechas de RBAC

### Permisos que faltan por completo

```
orders.prepare · orders.complete · orders.close · orders.cancel
orders.block   · production.release
```

Ninguno está entre los 44 sembrados. Bloquean G-03.

### Permiso que probablemente falta

`production.execute` (o equivalente acotado) para el Personal Operativo.
Hoy `produccion_planta` es **íntegramente de lectura**, así que **exponer los
endpoints de la Fase 1 no bastaría**: el operario seguiría sin poder llamarlos.
→ TBD-14. **Es la única decisión que bloquea la Fase 1.**

### Rol que no existe

**Ingeniería.** El negocio le asigna la propiedad del Packing List (matriz de
Drive, fila 13) y no tiene rol en el catálogo. Bloquea G-16.

### Permisos inertes

19 de 44 (43 %) no gobiernan ninguna superficie alcanzable, incluidos 3
huérfanos (`client_portal.*`) sin rol asignado.

---

## 5. Riesgo activo con fecha de vencimiento

**G-13 no es una brecha ordinaria: es una rotura pendiente.**

| | |
|---|---|
| **Hoy** | `get_ot_drive_folder` busca la carpeta `OT_<código>` por **nombre** dentro de una raíz anual |
| **El negocio propone** | `[Nº OT] - [Cliente] - [Descripción corta]` |
| **Compatibilidad** | **Ninguna** — difieren en separador y sufijo |
| **Si el nuevo Drive se despliega primero** | El reporte fotográfico y los documentos de seguimiento **dejan de encontrar sus carpetas** |
| **Agravante** | El reporte fotográfico produce «Registro Fotográfico de Avance», **documento obligatorio del dossier** |
| **Coste de arreglarlo** | Una columna `drive_folder_id`, un backfill, un cambio de resolución |

Es la única brecha del listado cuya prioridad la fija un evento externo y no el
roadmap.

---

## 6. Brechas que **no** deben cerrarse

Se listan explícitamente para que nadie las «descubra» como pendientes:

| Falsa brecha | Por qué no se cierra |
|---|---|
| TSM Core no almacena archivos | Drive es el sistema documental. **Por diseño** |
| TSM Core no conoce facturas ni cobros | Frontera dura |
| TSM Core no gestiona órdenes de compra | El MES necesita *si llegó*, no *a cuánto* |
| TSM Core no distingue Soldador de Operario | `personal_produccion` no tiene campo de cargo, y no debe tenerlo |
| TSM Core no compila el dossier | Calcula completitud; no compila archivos |
| TSM Core no tiene Gantt | Herramienta de proyecto, no de ejecución |
| TSM Core no gestiona permisos de Drive | Los gestionan los Grupos de Google |

---

## 7. Orden recomendado de cierre

```
G-13  (riesgo externo, coste mínimo)
  │
G-01 · G-02  ── FASE 1 ── el sistema empieza a saber qué se fabricó
  │
G-04 · G-03 · G-07 · G-06 · G-08 · G-15  ── FASE 2
  │
G-09 · G-10 · G-11 · G-12  ── FASE 3
  │
G-16 · G-17  ── FASE 4
  │
G-14 · G-18  ── FASE 5
```

**Nada por encima de G-01/G-02 tiene sentido antes que ellas**, porque
Calidad, plan vs. real, readiness de despacho y Tareo consumen datos de
ejecución que hoy no se producen.
