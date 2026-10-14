> ANTECEDENTE HISTÓRICO. Copia de la documentación anterior a la actualización del 7 de octubre de 2026. Las fechas y resultados originales se conservan; para capacidades vigentes consulte el paquete de lanzamiento.

# TSM Core — Roadmap de producto

## Avance de reconstrucción — 2026-09-05

- Auditoría y modelo: contrastados con Word/Excel originales y código actual;
  contratos operativos y gaps actualizados en los documentos canónicos.
- Fase 1: ejecución conectada a API y matriz React bajo permisos de Oficina.
  Se corrigió dominio (idempotencia, relaciones, cantidades, sesiones múltiples),
  no fue sólo cableado. No afirmar que el operario ya puede operar su cuenta.
- Fase 2: mitigación urgente del reemplazo destructivo de alcance y lectura de
  eventos por proceso. Publicación de revisiones, rutas y lifecycle no terminados.
- Fases de abastecimiento formal, calidad, programación y despacho: contratos
  definidos, implementación retenida por decisiones de negocio. La suite global
  ya está verde en SQLite (188 pasan, 1 omitida). No crear tablas para resolver
  TBDs por intuición.
- Próximo paso: resolver modo de captura e identidad de operarios; publicar
  revisiones seguras. Las pruebas legacy se migraron a contratos API vigentes.
  Después validar QA/retrabajo, compensación de entregas y despacho parcial con
  el propietario antes de sus migraciones.

La autorización para continuar no sustituye respuestas de negocio pendientes.
No se aplicaron migraciones, backfills ni despliegue con esta reconstrucción.

> Status: STRATEGIC ROADMAP · 2026-09-04
> **Sin fechas. Ordenado por dependencia.** La prioridad es **PRODUCCIÓN
> PRIMERO**.
> Alcance: [`MES_SCOPE.md`](../../../product/MES_SCOPE.md) ·
> Capacidades: [`MES_CAPABILITY_MAP.md`](../../../product/MES_CAPABILITY_MAP.md) ·
> Brechas: [`../architecture/CURRENT_TO_TARGET_GAPS.md`](../../../architecture/CURRENT_TO_TARGET_GAPS.md)

## Principio rector

> **Ninguna fase construye un módulo cuyos datos aún no existan.**
>
> Ésta es la regla que impide el fallo más caro disponible: un módulo de
> Calidad, de Tareo o de Planeamiento construido antes de que haya ejecución
> real sólo puede demostrarse con datos inventados.

---

## Vista general

| Fase | Nombre | Valor central | Depende de |
|---|---|---|---|
| **0** | Situación actual | Consulta fiable | — |
| **1** | Núcleo de producción | **El sistema sabe qué se fabricó de verdad** | 0 |
| **2** | Control de producción | El sistema explica qué pasó y gobierna la OT | 1 |
| **3** | Calidad + Almacén + Planeamiento | El ciclo operativo cierra | 2 |
| **4** | Colaboración Ingeniería / Logística | Deja de haber información fuera del sistema | 3 |
| **5** | Workspace documental de la OT | La OT es un espacio de trabajo completo | 4 |

**No hay fase de contabilidad, RRHH ni ERP. No la habrá.**

---

## FASE 0 — Situación actual

**Valor:** consulta fiable sobre datos reales, sin métricas inventadas.

| | |
|---|---|
| **Actores** | Producción Oficina, Producción Planta, Almacén, Planeamiento, Calidad, Comercial, Gerencia/Administración, Administrador |
| **Casos** | 15 CURRENT — 13 de consulta, **2 de mutación** (estado de suministro, gestión de usuarios) |
| **Frontend** | Dashboard, Órdenes, Producción (×3), Almacén, Reportes, Perfil, Ajustes |
| **Backend** | 19 endpoints `/api/v1` + 38 legacy, de los cuales React sólo llama 2 |
| **Datos** | Esquema V5 completo y en gran parte **sin usar** |

**Diagnóstico honesto:** excelente sistema de consulta; casi ningún sistema de
ejecución. Y **más función existe en el backend legacy que en la SPA** —
15 superficies LEGACY-ONLY, entre ellas crear una OT.

---

## FASE 1 — Núcleo de producción

> **La única fase que realmente cambia lo que TSM Core *es*.**

**Valor de negocio:** el sistema deja de registrar lo que alguien tecleó y pasa
a registrar **lo que realmente ocurrió en planta**: quién ejecutó qué proceso,
sobre qué componente, cuándo empezó y cuándo terminó.

| | |
|---|---|
| **Actores** | Coordinador de Taller *(asigna)*, **Personal Operativo** *(nuevo actor real)*, Producción Oficina |
| **Casos** | UCT-EXE-01 asignar · UCT-EXE-02 consultar trabajo asignado · UCT-EXE-03 ejecutar · UCT-EXE-04 registrar avance |
| **Frontend** | Panel del operario *(nuevo, mínimo)* + bloque de asignación y ejecución en el workspace de la OT |
| **Backend** | **Adaptadores `/api/v1` delgados** sobre `ProductionExecutionService` — la lógica **ya está escrita y probada** |
| **Datos** | **Ninguna migración.** `asignaciones_personal_proceso`, `sesiones_personal_proceso`, `eventos_produccion` y `avance_elemento_proceso` ya existen con sus índices y restricciones |
| **Dependencias** | **TBD-14** (¿el operario recibe permiso de ejecución?) y **TBD-V3-06** (¿puede autoiniciar?) |
| **Riesgo** | **Medio-bajo técnicamente, alto en adopción.** El código existe; lo difícil es que planta lo use |
| **Migración** | **No** |

**Cómo mejora el control de la OT:** por primera vez el avance tiene autor,
marca de tiempo y sesión verificable, en vez de ser una celda editada.

> **Ésta es la fase que hay que hacer primero. Todo lo demás depende de que
> existan datos de ejecución reales.**

---

## FASE 2 — Control de producción

**Valor:** el sistema **explica** lo que pasó y **gobierna** el estado de la OT.

| | |
|---|---|
| **Actores** | Supervisor, Producción Oficina, Gerencia |
| **Casos** | UCT-TRZ-01 trazabilidad · UCT-EXE-05 ajustar con motivo · UCT-EXE-06 incidencias · **UCT-OT-02 lifecycle** · UCT-RUT-01 rutas · UCT-PL-01/02 revisiones de PL |
| **Frontend** | Pestaña Trazabilidad; gestión de incidencias; transiciones de estado en el workspace |
| **Backend** | Lectura de `eventos_produccion`; `WorkOrderLifecycleService` **(nuevo)**; exponer `ProductionRouteService` |
| **Datos** | Sin migración para trazabilidad, incidencias ni rutas. **El lifecycle tampoco la necesita**: `estado_operacional` ya tiene el `CHECK` de los 7 estados y los campos de cancelación |
| **Dependencias** | Fase 1 · TBD-01, TBD-02, TBD-V3-02, TBD-V3-09 · **6 claves RBAC nuevas** |
| **Riesgo** | Medio — el lifecycle toca todas las áreas |
| **Migración** | **Sólo para el catálogo de permisos** (`orders.*`, `production.release`) |

**Cómo mejora el control:** la OT deja de tener un `estado` de texto libre y
pasa a tener una máquina de estados gobernada y auditable.

---

## FASE 3 — Calidad + Almacén + Planeamiento

**Valor:** el ciclo operativo **cierra**. Se puede responder «¿está listo para
salir?».

| | |
|---|---|
| **Actores** | Inspector y Responsable de Calidad, Almacén, PCP |
| **Casos** | UCT-QA-01/02/03 · UCT-SUP-01 · **UCT-DIS-01 preparación de despacho** · plan vs. real |
| **Frontend** | Pestañas Calidad, Despacho y Planeamiento en el workspace |
| **Backend** | Servicio de calidad **anclado a `lib`**; readiness derivado; comparación plan vs. real |
| **Datos** | **Migración necesaria**: inspección y no conformidad. Prioridad y fecha objetivo de planeamiento |
| **Dependencias** | Fase 2 · **TBD-11 bloquea todo Calidad** · TBD-19 (reparto del abastecimiento) |
| **Riesgo** | Medio-alto — Calidad mal anclada obliga a rehacerla |
| **Migración** | **Sí** |

**Regla de anclaje:** la inspección se ancla a `lib` (proceso 4 de 8, ya
sembrado en ambas rutas). **No inventar un anclaje nuevo**: crearía dos
verdades sobre la liberación del mismo elemento.

**Cómo mejora el control:** despachar deja de ser una decisión de pasillo y
pasa a ser un estado derivado de avance + calidad + suministro.

---

## FASE 4 — Colaboración Ingeniería / Logística

**Valor:** deja de haber información operativa crítica fuera del sistema.

| | |
|---|---|
| **Actores** | Ingeniería *(actor nuevo — **no existe rol RBAC hoy**)*, Analista de Servicios, Compras *(mínimo)* |
| **Casos** | UCF-ING-01 revisión vigente · UCF-LOG-01 disponibilidad · UCF-LOG-02 servicio externo · UCF-LOG-03 referencia de certificado |
| **Frontend** | Tarjeta de revisión vigente en Alcance de fabricación; estado de servicios externos |
| **Backend** | Estado de servicio externo; referencias de documento |
| **Datos** | **Migración**: rol Ingeniería, estado de servicio externo, referencias |
| **Dependencias** | Fase 3 · TBD-V3-03 (dueño del Packing List) |
| **Riesgo** | **Alto de alcance.** Es aquí donde el MES se convierte en ERP si nadie vigila |
| **Migración** | **Sí** |

**Guardarraíl explícito:** disponibilidad **sí**; orden de compra, proveedor y
precio **no**. Si un caso empieza a necesitar el precio, se salió del MES.

---

## FASE 5 — Workspace documental de la OT

**Valor:** la OT es un espacio de trabajo completo; se puede responder «¿puedo
cerrar esta OT?».

| | |
|---|---|
| **Actores** | Todos los operativos + PM *(si el puesto se confirma, TBD-V3-01)* |
| **Casos** | UCF-DOC-01 ID de carpeta · UCF-DOC-02 enlace al workspace · UCF-DOC-03 completitud · UCT-OT-03 cierre operativo |
| **Frontend** | Pestaña Documentos con completitud por área |
| **Backend** | `RequiredDocumentDefinition`, `OTDocumentReference`; integración Drive por **ID** |
| **Datos** | **Migración**: catálogo de ~39 definiciones + referencias por OT |
| **Dependencias** | Fase 4 · TBD-V3-01, TBD-V3-04, TBD-V3-08 |
| **Riesgo** | **Alto de alcance** — es donde se puede acabar duplicando Drive |
| **Migración** | **Sí** |

**Guardarraíl:** metadato y estado, **nunca archivos**. `07. TESORERIA` queda
excluida del catálogo; ninguno de sus 4 documentos es obligatorio para el
dossier, así que excluirla no distorsiona el cálculo.

---

## Excepción: un ítem que no espera a su fase

**Guardar `drive_folder_id` en `catalogo_ot`.**

Formalmente pertenece a la Fase 5, pero debe adelantarse por una razón concreta:
TSM Core resuelve la carpeta de la OT **por nombre** (`OT_2026-096`), y la
convención que el negocio propone (`OT-2026-109 - Cliente - Descripción`) es
**incompatible**. Si el nuevo Drive se despliega antes que el cambio, el reporte
fotográfico y los documentos de seguimiento dejan de encontrar sus carpetas — y
el reporte fotográfico produce un **documento obligatorio del dossier**.

Es una columna, un backfill y un cambio de resolución. **Coste mínimo, riesgo
evitado alto.** Ver [`../architecture/SOURCE_OF_TRUTH.md`](../../../architecture/SOURCE_OF_TRUTH.md) §8.

---

## Tabla maestra por capacidad

| Capacidad | CURRENT | NEXT | LATER | OUT OF SCOPE |
|---|---|---|---|---|
| Consulta de OT y producción | ✅ | | | |
| Estado de suministro | ✅ | | | |
| Reporte fotográfico | ✅ | | | |
| Gestión de usuarios | ✅ | | | |
| Crear OT desde React | | **F1–F2** | | |
| Asignar trabajo | | **F1** | | |
| Ejecutar trabajo (sesiones) | | **F1** | | |
| Registrar avance físico | | **F1** | | |
| Trazabilidad por evento | | **F2** | | |
| Ciclo de vida de la OT | | **F2** | | |
| Rutas versionadas | | **F2** | | |
| Revisiones de Packing List | | **F2** | | |
| Incidencias | | **F2** | | |
| Calidad (inspección, NC, liberación) | | | **F3** | |
| Preparación de despacho | | | **F3** | |
| Planeamiento y plan vs. real | | | **F3** | |
| Tareo (derivado) | | | **F3+** | |
| Revisión de plano vigente | | | **F4** | |
| Servicios externos | | | **F4** | |
| Completitud documental | | | **F5** | |
| Cierre operativo de la OT | | | **F5** | |
| Portal de cliente | | | evaluar | |
| Contabilidad · tesorería · facturación · cobranza | | | | ❌ |
| Nómina · RRHH | | | | ❌ |
| CRM · oportunidades | | | | ❌ |
| Compras completo · proveedores · precios | | | | ❌ |
| Gestor documental genérico | | | | ❌ |
| Gestión de proyectos / obra | | | | ❌ |

---

## Qué se hace inmediatamente después de esta misión

**Siguiente misión de implementación: FASE 1, y sólo la Fase 1.**

Concretamente: exponer `ProductionExecutionService` mediante adaptadores
`/api/v1` delgados y construir la superficie mínima del operario.

Tres razones:

1. **Es la única fase que cambia la naturaleza del producto.** Todo lo demás
   mejora un sistema de consulta; esto lo convierte en un MES.
2. **Es la de menor riesgo técnico.** La lógica de negocio ya está escrita,
   con transacciones, idempotencia y restricciones a nivel de BD. No hay
   migración.
3. **Desbloquea todo lo demás.** Calidad, Tareo, plan vs. real y preparación de
   despacho necesitan datos de ejecución reales. Sin la Fase 1, cualquiera de
   ellos sería un módulo alimentado con datos inventados.

**Antes de empezar hay que cerrar TBD-14** (si el Personal Operativo recibe un
permiso de ejecución propio). Es la única decisión que bloquea la Fase 1.
