# TSM Core — Modelo operativo

**Estado:** fuente de verdad funcional propuesta para revisión de Database V5

**Alcance:** operación MES, responsabilidades, estados, eventos, permisos y read models

**Fuera de alcance:** SQL, migraciones, modelos ORM, API implementada, React y despliegue

## 1. Propósito y lenguaje del documento

La Orden de Trabajo (OT) es el agregado principal de TSM Core. Toda ejecución,
evidencia, requerimiento, conversación y resultado debe poder relacionarse con
una OT cuando el hecho pertenezca a una orden.

Este documento usa tres etiquetas:

- **ACTUAL:** comportamiento comprobado en el repositorio.
- **OBJETIVO:** decisión funcional que deberá guiar Database V5 y la API.
- **BRECHA:** diferencia que no debe ocultarse ni implementarse incidentalmente.

Las propuestas de estructura no afirman que la funcionalidad ya exista. En
particular, hoy no existen lotes de ejecución independientes, sesiones de
trabajo del operador, requerimientos de almacén normalizados, inspecciones de
Calidad ni despachos logísticos formales.

### 1.1 Evidencia revisada del sistema actual

| Área | Fuente actual | Hallazgo principal |
|---|---|---|
| OT | [`models/catalogo_ot.py`](../backend/models/catalogo_ot.py), [`controllers/gestion_ot_controller.py`](../backend/controllers/gestion_ot_controller.py) | Tres estados de texto, concurrencia por versión y archivado lógico |
| PL/Producción | [`models/produccion.py`](../backend/models/produccion.py), [`controllers/produccion_controller.py`](../backend/controllers/produccion_controller.py) | PL múltiple, importación reemplazante, rutas por componente y avance dual normalizado/legacy |
| Progreso | [`services/production_progress.py`](../backend/services/production_progress.py), [`services/production_metrics.py`](../backend/services/production_metrics.py) | Avance OT ponderado por kg; fallback temporal a `*_real` |
| Almacén | [`controllers/mes_controller.py`](../backend/controllers/mes_controller.py), [`services/warehouse_progress.py`](../backend/services/warehouse_progress.py) | Flujo por estados de `PERNERIA`; métrica no equivalente a inventario |
| Personal | [`models/produccion.py`](../backend/models/produccion.py), [`tests/test_production_personnel_period.py`](../backend/tests/test_production_personnel_period.py) | Persona y asignación normalizadas, sin sesión ni evento de trabajo |
| RBAC | [`models/usuario.py`](../backend/models/usuario.py), [`utils/rbac_catalog.py`](../backend/utils/rbac_catalog.py), [`utils/auth.py`](../backend/utils/auth.py) | Roles/permisos normalizados conviven con rol/fallback legacy |
| Evidencia | [`models/documento_seguimiento.py`](../backend/models/documento_seguimiento.py), [`controllers/reporte_fotografico_controller.py`](../backend/controllers/reporte_fotografico_controller.py) | Dominio todavía acoplado a identificadores de Google Drive |
| Módulos futuros | [`controllers/mes_controller.py`](../backend/controllers/mes_controller.py) | Planeamiento, Calidad, Logística y Comercial son páginas conceptuales |

La autorización actual es parcial: varios writes usan permisos atómicos, pero
algunas páginas siguen protegidas solo por sesión y el alta de OT comparte el
guard de edición. El modelo objetivo exige capacidad y contexto en cada ruta;
la navegación nunca será el control de seguridad.

## 2. Principios no negociables

1. La OT es el contexto principal de la operación.
2. `avance_elemento_proceso` será la fuente normalizada del avance productivo.
3. Producción y Almacén son dominios distintos que intercambian hitos.
4. El Packing List conecta la definición técnica importada con la ejecución.
5. Seguimiento y Dashboard son read models; no poseen ni duplican datos.
6. Los eventos operativos son hechos históricos, no estados editables.
7. Auditoría, mensajes y notificaciones tienen semánticas distintas.
8. La seguridad se aplica en backend mediante capacidades.
9. Módulo habilitado y permiso de usuario son decisiones independientes.
10. Procesos y rutas no se codifican de forma fija en la arquitectura objetivo.
11. Ningún concepto de dominio debe depender de una empresa o proveedor de
    almacenamiento concreto.
12. Reportes consumen datos; no son propietarios de ellos.

## 3. Mapa operativo de extremo a extremo

```mermaid
flowchart LR
    A[Crear OT] --> B[Preparar OT]
    B --> C[Crear Packing List]
    C --> D[Importar y revisar archivo]
    D --> E[Validar y confirmar revisión]
    E --> F[Clasificar líneas]
    F --> G1[Fabricación]
    F --> G2[Abastecimiento]
    G1 --> H[Asignar ruta publicada]
    H --> I[Asignar personal]
    I --> J[Ejecutar procesos y registrar eventos]
    G2 --> K[Crear requerimiento de almacén]
    K --> L[Gestionar y preparar material]
    L --> J
    J --> M{Puertas habilitadas cumplidas}
    M -->|Producción| N[Finalización]
    M -->|Almacén opcional| N
    M -->|Calidad opcional| N
    N --> O[Liberar o despachar]
    O --> P[Completar OT]
    P --> Q[Cerrar OT]
    Q --> R[Consultar trazabilidad e informes]
```

### Compatibilidad con el sistema actual

| Etapa | Situación actual | Decisión objetivo |
|---|---|---|
| Crear OT | Código, cliente, fechas, descripción y uno de tres estados | Crear en `BORRADOR`; liberar mediante transición explícita |
| Importar | Preview en cliente y confirmación que reemplaza componentes | Mantener preview; preservar revisiones confirmadas |
| Clasificar | `FABRICACION`, `PERNERIA`, `SUMINISTRO`, `OTRO` | Una clasificación operativa canónica por línea |
| Lotes | La UI denomina lote al Packing List | No crear entidad lote hasta validar necesidad de partición ejecutable |
| Rutas | Ruta mutable asignada al componente | Versión publicada e inmutable asignada al componente |
| Personal | Asignación a avance; texto legacy `operario` | Separar persona, asignación, sesión y eventos de trabajo |
| Ejecución | Edición de cantidades acumuladas por celda | Eventos registran acciones; el estado agregado se deriva |
| Almacén | Estado en componente `PERNERIA` y movimiento de cambio | Requerimiento e ítems explícitos; no afirmar que existe inventario |
| Calidad | Solo navegación conceptual y permisos | Módulo opcional; no imponer puertas hasta implementarlo |
| Logística | Proceso `des` y estado de almacén `Despachado` | Despacho de producción, entrega interna y envío externo separados |
| Cierre | Estado libre `Terminado`; archivado separado | `COMPLETADA` y luego `CERRADA`; archivado continúa ortogonal |

## 4. Ciclo de vida de la OT

### 4.1 Realidad actual

`catalogo_ot.estado` admite `No Empezado`, `En Proceso` y `Terminado` desde el
controlador. El campo es texto. `archivado`, `fecha_archivado` y
`archivado_por_id` implementan una baja lógica separada. No existen reglas que
deriven automáticamente el estado a partir del Packing List, avance o
Almacén. Las variantes históricas se normalizan solo al calcular algunos KPIs.

### 4.2 Lifecycle objetivo

| Estado | Significado | Condición de entrada | Edición operativa |
|---|---|---|---|
| `BORRADOR` | Identidad y datos básicos aún no liberados | Creación de la OT | Datos maestros y fechas |
| `PREPARACION` | Se preparan PL, clasificación, rutas y requisitos | OT validada y enviada a preparación | Configuración operativa |
| `EN_EJECUCION` | Existe trabajo liberado para planta | Preparación mínima confirmada | Avance, personal, incidencias |
| `EN_FINALIZACION` | Producción terminó; quedan puertas habilitadas | Fabricación completa | Calidad, entrega o documentación pendiente |
| `COMPLETADA` | Todas las puertas aplicables están cumplidas | Validación automática y confirmación responsable | Solo correcciones controladas |
| `CERRADA` | Cierre administrativo formal | OT completada y cierre autorizado | Solo consulta y ajustes extraordinarios auditados |
| `CANCELADA` | La orden no continuará | Cancelación con motivo | Solo consulta |

`BLOQUEADA` no será un estado principal: será una condición paralela con
motivo, responsable, fecha y resolución. Una OT puede estar, por ejemplo,
`EN_EJECUCION` y bloqueada por material. `ARCHIVADA` seguirá siendo una
condición de visibilidad/retención, no un resultado productivo.

Las puertas de finalización dependen de módulos habilitados. El núcleo exige
Producción completa; Almacén, Calidad o Logística solo bloquean el cierre si el
módulo está habilitado y la OT declara esa puerta aplicable.

```mermaid
stateDiagram-v2
    [*] --> BORRADOR: WorkOrderCreated
    BORRADOR --> PREPARACION: validar datos iniciales
    PREPARACION --> EN_EJECUCION: liberar ejecución
    EN_EJECUCION --> EN_FINALIZACION: completar fabricación
    EN_FINALIZACION --> COMPLETADA: cumplir puertas aplicables
    COMPLETADA --> CERRADA: cierre formal
    BORRADOR --> CANCELADA: cancelar con motivo
    PREPARACION --> CANCELADA: cancelar con motivo
    EN_EJECUCION --> CANCELADA: cancelar excepcionalmente
    EN_FINALIZACION --> CANCELADA: cancelar excepcionalmente
    CERRADA --> [*]
    CANCELADA --> [*]
```

### 4.3 Transiciones permitidas

| Estado actual | Acción | Estado siguiente | Capacidad responsable |
|---|---|---|---|
| — | Crear OT | `BORRADOR` | `orders.create` |
| `BORRADOR` | Enviar a preparación | `PREPARACION` | `orders.prepare` |
| `PREPARACION` | Liberar ejecución | `EN_EJECUCION` | `production.release` |
| `EN_EJECUCION` | Completar fabricación | `EN_FINALIZACION` | `production.complete` |
| `EN_FINALIZACION` | Confirmar puertas | `COMPLETADA` | `orders.complete` |
| `COMPLETADA` | Cerrar | `CERRADA` | `orders.close` |
| Estado no terminal | Bloquear/desbloquear | Mismo estado | `orders.block` |
| Estado no terminal | Cancelar con motivo | `CANCELADA` | `orders.cancel` |
| `CERRADA`/`CANCELADA` | Archivar | Mismo estado + archivada | `orders.archive` |

No se permitirá editar el estado con un selector libre: cada transición tendrá
precondiciones, permiso, actor y evento.

## 5. Packing List

### 5.1 Definición

Un Packing List (PL) es un contenedor técnico perteneciente a una OT que
identifica un conjunto ordenado de líneas importadas, normalmente asociado a
un `site`. Una OT puede tener varios PL. El PL no es una OT, no es un componente
y no debe confundirse automáticamente con un lote de ejecución.

### 5.2 Realidad actual

- `packing_lists.ot_id` crea la relación muchos-a-uno con la OT.
- `nombre`, `site` y `orden` identifican y ordenan el PL.
- `version` es un contador de concurrencia, no una revisión histórica.
- una reimportación confirmada elimina los componentes existentes del PL y los
  reemplaza; registra `importaciones_packing_list` y una entrada de auditoría.
- el preview existe en frontend y todavía no constituye una entidad persistida.
- el PL puede archivarse sin eliminar componentes.
- `fecha_inicio_real` y `fecha_termino_real` se muestran hoy como periodo del
  “lote”, porque la UI usa PL y lote como sinónimos.

### 5.3 Flujo y lifecycle objetivo

```mermaid
flowchart TD
    A[PL creado: BORRADOR] --> B[Seleccionar archivo]
    B --> C[Importación candidata transitoria]
    C --> D[Parsear y validar estructura]
    D --> E[Preview: OT, hoja, site, categorías, pesos, advertencias]
    E -->|rechazar| B
    E -->|confirmar| F[Crear revisión confirmada]
    F --> G[Clasificar líneas]
    G --> H[PL ACTIVO]
    H -->|reimportar| C
    H -->|sustituido por revisión| I[Revisión anterior SUPERADA]
    H -->|archivar PL| J[PL ARCHIVADO]
```

| Estado conceptual | Persistencia objetivo | Significado |
|---|---|---|
| `BORRADOR` | PL | Existe el contenedor sin revisión activa |
| `EN_REVISION` | Importación candidata temporal | Archivo parseado, aún sin cambiar ejecución |
| `ACTIVO` | PL + revisión confirmada | Revisión vigente disponible para operación |
| `SUPERADA` | Revisión histórica | Fue vigente y fue reemplazada |
| `ARCHIVADO` | PL | Se retira de operación sin borrar historia |

La confirmación debe ser atómica. Una revisión confirmada conserva archivo,
hoja, OT detectada, advertencias, actor, fecha y líneas normalizadas. Una
reimportación no debe destruir la revisión anterior ni su trazabilidad.

## 6. Clasificación de líneas del Packing List

### 6.1 Categorías actuales

| Categoría | Uso actual | Dominio objetivo |
|---|---|---|
| `FABRICACION` | Matriz y avance productivo; requiere ruta | Producción |
| `PERNERIA` | Visible y gestionable en Almacén | Almacén |
| `SUMINISTRO` | Reconocida al importar, pero no aparece en Almacén | Almacén si requiere gestión; brecha actual |
| `OTRO` | Línea no clasificada operativamente | Revisión obligatoria |

`tipo` conserva valores legacy y duplica parcialmente a `categoria`. En el
objetivo, una sola clasificación canónica dirige la responsabilidad. Un ítem
no se duplica físicamente para hacerlo visible en dos módulos; Producción y
Almacén proyectan vistas sobre la misma línea/revisión y sus agregados propios.

```mermaid
flowchart TD
    I[Línea confirmada del PL] --> C{Clasificación}
    C -->|FABRICACION| P[Componente de fabricación]
    C -->|PERNERIA| A[Ítem de requerimiento]
    C -->|SUMINISTRO gestionable| A
    C -->|OTRO| R[Cola de revisión]
    P --> RP[Ruta y avance por proceso]
    A --> WA[Flujo de Almacén]
```

## 7. Producción

Producción es responsable de preparar y ejecutar la fabricación. No es dueña
del ciclo administrativo de la OT, del inventario ni de los reportes.

### 7.1 Responsabilidades

| Capacidad | Supervisor Producción | Operador Producción |
|---|---|---|
| Ver OTs productivas y PL | Sí | Solo asignadas o autorizadas |
| Crear/editar PL | Sí | No |
| Importar y confirmar revisión | Sí | No |
| Clasificar líneas | Sí | No |
| Asignar versión de ruta | Sí | No |
| Configurar/publicar rutas | Con permiso especializado | No |
| Asignar personal | Sí | No |
| Iniciar/pausar/reanudar trabajo | Puede supervisar/corregir | Sí, sobre asignación propia |
| Registrar cantidad | Sí, como ajuste auditado | Sí, como evento operativo |
| Reportar incidencia | Sí | Sí |
| Finalizar proceso | Sí | Sí, si cumple reglas |
| Corregir avance histórico | Sí, con motivo | No |
| Ver KPIs/WIP/retrasos | Sí | Solo contexto necesario |

En términos de capacidad:

- **VER:** ambos consultan la OT y el contexto autorizado; el operador solo ve
  trabajo asignado o liberado para su alcance.
- **CREAR:** el supervisor crea PL, candidatos de importación, asignaciones e
  incidencias de supervisión; el operador crea eventos e incidencias propias.
- **MODIFICAR:** el supervisor configura antes de liberar y realiza ajustes
  posteriores con motivo; el operador no edita configuración ni historia.
- **EJECUTAR:** el operador inicia, pausa, reanuda, registra cantidad y finaliza
  pasos asignados; el supervisor puede ejecutar solo como intervención
  identificada y auditada.

### 7.2 Experiencia del operador

La pantalla del operador se organiza alrededor del siguiente trabajo asignado,
no alrededor de la matriz completa:

1. ver asignaciones activas;
2. abrir componente y proceso;
3. iniciar sesión de trabajo;
4. registrar cantidad o incidencia;
5. pausar/reanudar;
6. finalizar;
7. pasar al siguiente trabajo permitido.

**BRECHA:** el rol actual `produccion_planta` es principalmente de consulta;
no existen endpoints ni entidades para iniciar, pausar o finalizar sesiones.

### 7.3 Experiencia del supervisor

El supervisor necesita OTs activas, WIP, retrasos, personal, bloqueos, avance
por proceso y excepciones. Sus correcciones son acciones excepcionales y
auditadas; no deben confundirse con el trabajo real del operador.

## 8. Packing List, componente y lote

### 8.1 Decisión actual

No se introducirá una entidad `LoteProduccion` solo para reflejar una etiqueta
de interfaz. En el código actual:

```text
OT 1 ── N PackingList 1 ── N Componente
Componente 1 ── N AvanceElementoProceso
```

La pestaña “Avance por lote” agrega componentes por Packing List. Un componente
pertenece a un solo PL mediante `pl_id`; no puede pertenecer a varios “lotes”.
Por PL se registran nombre, site, orden, versión y periodo real; el avance se
deriva de sus componentes. Los procesos pertenecen a cada componente, no al PL.

### 8.2 Regla objetivo

Hasta que el negocio confirme que una misma línea debe dividir cantidades en
varios grupos de ejecución, el término funcional será **Packing List / site**,
no lote. Si el piloto exige división parcial, mezcla de componentes o identidad
de colada/batch, se diseñará una entidad lote y asignaciones de cantidad en una
fase posterior; no se simulará con copias de componentes.

## 9. Procesos y rutas productivas

- **Proceso:** catálogo estable de una operación productiva (`Habilitado`,
  `Armado`, etc.).
- **Ruta:** identidad de una familia de secuencias, por ejemplo galvanizada.
- **Versión de ruta:** definición inmutable y publicada de pasos, orden,
  obligatoriedad y peso.
- **Paso de ruta:** participación de un proceso dentro de una versión.

### 9.1 Realidad actual

Existen catálogos normalizados de procesos, rutas y pasos, y la ruta se asigna
al componente. También persisten nueve columnas `*_real`, JSON de pesos/procesos
en OT y `PROCESS_DEFINITIONS` hardcodeado. Las rutas son mutables y carecen de
versiones históricas.

### 9.2 Lifecycle de ruta objetivo

| Estado | Acción permitida |
|---|---|
| `BORRADOR` | Añadir/reordenar pasos y pesos |
| `PUBLICADA` | Asignar a componentes; contenido inmutable |
| `RETIRADA` | No asignar a nuevos componentes; conservar historia |

Editar una ruta publicada crea otra versión. Cada componente de fabricación
apunta a la versión usada. Un proceso nuevo se crea en catálogo, no como nueva
columna. Los pasos no aplicables se excluyen del denominador de avance.

Flujo de administración: crear identidad de ruta → crear versión borrador →
agregar procesos del catálogo → ordenar, marcar obligatoriedad y asignar pesos
→ validar suma/reglas → publicar. Retirar una versión impide nuevas
asignaciones, pero nunca cambia componentes históricos.

## 10. Avance productivo

### 10.1 Fuente de verdad

`avance_elemento_proceso` es la fuente normalizada futura. Las columnas
`*_real` son compatibilidad temporal. Seguimiento, Catálogo, Producción,
Almacén y Reportes deben consumir el mismo servicio de progreso.

### 10.2 Fórmulas

Para un paso aplicable:

```text
ratio_paso = min(max(cantidad_completada / cantidad_requerida, 0), 1)
```

Para un componente:

```text
avance_componente = Σ(ratio_paso × peso_paso) / Σ(peso_paso_aplicable) × 100
```

`Despacho` no participa en el avance físico de fabricación. Para un Packing
List/site y para la OT:

```text
avance = Σ(kg_componente × avance_componente) / Σ(kg_componente)
```

- componentes sin peso válido se excluyen del denominador y se reportan como
  excepción visible;
- componentes no productivos se excluyen;
- procesos no aplicables se excluyen;
- una ruta publicada debe tener suma de pesos productivos mayor que cero;
- si no existe peso válido, el avance agregado es 0 y se muestra la brecha, no
  se inventa un peso.

**INCOMPATIBILIDAD ACTUAL:** el avance global ya usa el servicio ponderado por
kg, pero algunos desgloses por PL/proceso todavía se calculan por cantidades y
fallback legacy. Database V5 y la API deberán retirar esa divergencia.

## 11. Eventos de Producción

Un evento operativo es un hecho inmutable que responde qué ocurrió, quién lo
hizo, sobre qué componente/proceso/asignación, cuándo, dónde, cuánto y por qué
si aplica.

| Tipo | Semántica mínima |
|---|---|
| Asignación | Persona vinculada a un paso y responsabilidad |
| Inicio | Comienza una sesión real de trabajo |
| Pausa | Se interrumpe una sesión activa con motivo opcional |
| Reanudación | Continúa una sesión pausada |
| Avance | Se registra un delta de cantidad, no una edición silenciosa |
| Finalización | El paso cumple su cantidad/reglas |
| Ajuste | Supervisor corrige un agregado con motivo obligatorio |
| Bloqueo | La ejecución no puede continuar; motivo y severidad |
| Desbloqueo | Se resuelve el bloqueo y se referencia su causa |

El agregado `cantidad_completada` puede mantenerse para lectura rápida, pero
debe ser reconciliable con eventos confirmados y ajustes.

## 12. Personal, asignación y trabajo real

```mermaid
flowchart LR
    P[Persona] --> A[Asignación a componente/paso]
    A --> S[Sesión de trabajo]
    S --> E1[Inicio]
    S --> E2[Pausa / reanudación]
    S --> E3[Avance de cantidad]
    S --> E4[Finalización]
    E1 --> T[Read model de trabajo real]
    E2 --> T
    E3 --> T
    E4 --> T
```

- varias personas pueden asignarse al mismo paso;
- cada asignación declara `RESPONSABLE` o `APOYO`;
- asignar no prueba que la persona trabajó;
- una sesión tiene inicio, fin, pausas y turno opcional;
- cantidades se atribuyen al evento/sesión que las produjo;
- un cambio de turno cierra o pausa la sesión anterior y crea otra;
- “personal que trabajó en la OT” se obtiene de sesiones/eventos, no solo de
  asignaciones.

La relación actual `asignaciones_personal_proceso → avance → componente → PL →
OT` es válida para asignación, pero carece de rol, estado, sesiones y eventos.

## 13. Almacén

Almacén es un dominio opcional e independiente. Recibe requerimientos
originados por líneas clasificadas; no edita avance productivo y no se presenta
como inventario completo mientras no exista un ledger de existencias.

```mermaid
flowchart LR
    PL[Revisión PL confirmada] --> CL[Líneas PERNERIA/SUMINISTRO]
    CL --> R[Requerimiento borrador]
    R -->|liberar| G[Gestión]
    G --> C[Compra o preparación]
    C --> A[Disponible]
    A --> E[Entrega a Producción]
    E --> F[Requerimiento atendido]
```

### 13.1 Realidad actual

- solo `PERNERIA` aparece en Almacén;
- el componente contiene `estado_suministro`;
- cambiarlo crea `movimientos_almacen` con estado anterior/nuevo;
- no existe cabecera de requerimiento, entrega parcial, ubicación ni saldo;
- un “movimiento” actual es historial de estado, no movimiento de stock.

### 13.2 Requerimiento objetivo

La confirmación de una revisión PL genera o actualiza un requerimiento
**borrador** para líneas `PERNERIA` y `SUMINISTRO` gestionables. El Supervisor de
Producción lo libera; Almacén lo gestiona. Cada requerimiento se vincula a OT y
revisión PL; cada ítem conserva vínculo a la línea/componente origen.

| Concepto | Regla |
|---|---|
| Cabecera | Contexto OT, revisión PL, solicitante, prioridad y estado derivado |
| Ítem | Cantidad requerida, unidad, cantidad preparada/recibida/entregada |
| Entrega parcial | Permitida y registrada como hecho con cantidad |
| Cancelación | Solo saldo pendiente; exige motivo |
| Historial | Inmutable y atribuible a usuario |
| Cambio de revisión | No borra lo ya entregado; reconcilia diferencias |

Estados de cabecera objetivo: `BORRADOR`, `SOLICITADO`, `EN_GESTION`,
`PARCIALMENTE_ATENDIDO`, `ATENDIDO`, `CANCELADO`. El estado se deriva de sus
ítems salvo `BORRADOR` y `CANCELADO`.

Estados de ítem objetivo: `PENDIENTE`, `EN_COMPRA`, `COMPRADO`, `DISPONIBLE`,
`PARCIALMENTE_ENTREGADO`, `ENTREGADO`, `NO_COMPRADO`, `CANCELADO`.
`NO_COMPRADO` es una excepción con motivo y no prueba cumplimiento.

### 13.3 Avance de Almacén

El servicio actual representa madurez del flujo ponderada por cantidad:

| Estado actual | Factor | Interpretación |
|---|---:|---|
| `Pendiente` | 0% | Sin gestión confirmada |
| `No comprado` | 0% | Excepción pendiente de resolución |
| `En compra` | 25% | Gestión iniciada |
| `Comprado` | 50% | Compra confirmada, aún no disponible |
| `En almacén` | 75% | Disponible para entrega |
| `Despachado` | 100% | Entregado dentro del flujo actual |
| `No requerido` | Excluido | No forma parte del denominador |

Estos porcentajes son **avance de flujo**, no cantidad en inventario. En el
objetivo, el 100% significa cantidad requerida entregada o cancelada mediante
regla explícita; el inventario, si se implementa, se derivará de movimientos de
entrada/salida y nunca de este porcentaje.

## 14. Handoff Producción ↔ Almacén

```mermaid
sequenceDiagram
    participant PS as Supervisor Producción
    participant MES as TSM Core
    participant WH as Almacén
    participant OP as Operador
    PS->>MES: Confirma revisión PL y clasificación
    MES-->>PS: Crea requerimiento borrador
    PS->>MES: Libera requerimiento
    MES-->>WH: WarehouseRequirementRequested
    WH->>MES: Registra gestión/compra/preparación
    MES-->>PS: MaterialPrepared / excepción
    WH->>MES: Registra entrega de cantidad
    MES-->>OP: MaterialDelivered disponible en contexto
    OP->>MES: Continúa proceso
```

Hitos de integración:

1. revisión PL confirmada;
2. requerimiento liberado;
3. gestión iniciada o `NO_COMPRADO` con motivo;
4. material disponible;
5. entrega parcial/total;
6. bloqueo o desbloqueo productivo relacionado.

Mensajes permiten coordinación humana, pero no sustituyen ninguno de estos
hitos estructurados.

## 15. Dominios adyacentes

### Calidad — OPTIONAL

**ACTUAL:** página “próximamente”, permisos declarados y un proceso productivo
llamado Liberación. No existe inspección normalizada. “Liberación” actual no se
considerará automáticamente una aprobación de Calidad.

**OBJETIVO:** cuando se habilite, una regla de ruta puede exigir inspección. El
resultado mínimo será `APROBADO`, `OBSERVADO` o `RECHAZADO`, con inspector,
fecha, alcance y evidencia. Hasta implementarlo no será puerta de cierre.

### Planeamiento — OPTIONAL

**ACTUAL:** fechas objetivo de OT y una página conceptual.

**OBJETIVO:** prioridad, secuencia, fechas objetivo y programación. Planeamiento
decide qué/cuándo; Producción ejecuta y registra lo real.

### Logística — OPTIONAL

**ACTUAL:** página conceptual, proceso productivo `des` y estado de Almacén
`Despachado`.

**OBJETIVO:** comenzar con producto liberado para salida y terminar con despacho
externo confirmado. La entrega interna de Almacén a Producción no es despacho
al cliente. El paso productivo `des` deberá renombrarse o definirse sin
ambigüedad antes de Database V5.

### Comercial — OUT OF SCOPE del core MES

No existe workflow comercial real. Consulta ejecutiva o portal de cliente puede
ser integración futura, pero Comercial no permanecerá como módulo solo por
tener un botón. Los datos comerciales maestros pertenecen al sistema origen o
a una extensión futura claramente delimitada.

## 16. Reportes, Seguimiento y resumen integral

### Reportes — OPTIONAL

Reportes consume OT, Producción, Almacén, Calidad, archivos y eventos. Tipos
conceptuales:

- reporte integral de OT;
- reporte de producción;
- reporte de almacén;
- reporte fotográfico;
- trazabilidad/auditoría exportable.

El reporte fotográfico existe actualmente. Los demás se incorporarán cuando
sus fuentes sean estables. Un reporte guarda parámetros/artefacto generado si
es necesario, no una copia de los datos operativos.

### Seguimiento

- Seguimiento de Producción: vista dentro de Producción.
- Seguimiento de Almacén: vista dentro de Almacén.
- Resumen integral: vista dentro de la OT.

No existe un tercer motor de progreso. El resumen integral es un read model que
responde qué es la OT, estado, avances, proceso activo, bloqueos, faltantes y
actividad reciente.

## 17. Trazabilidad, mensajes, auditoría y notificaciones

```mermaid
flowchart LR
    A[Acción operacional] --> E[Evento de dominio]
    E --> R[Read models / progreso]
    E --> AU[Auditoría técnica cuando cambia estado]
    E --> NR[Regla de notificación]
    NR --> N[Notificación a destinatario]
    M[Mensaje humano] --> C[Conversación de la OT]
    C -. no modifica .-> R
```

| Concepto | Propósito | Ejemplo | ¿Mutable? |
|---|---|---|---|
| Evento operativo | Hecho de negocio | Operador registró 3 unidades | No |
| Auditoría | Evidencia de cambio del sistema | Cantidad 10 → 12 por usuario | No |
| Mensaje | Conversación humana asociada a OT | “Esperando ingeniería” | Sí, según política |
| Notificación | Aviso derivado de evento/regla | Material disponible | Lectura/archivo; hecho origen no cambia |

`bitacora_ot` actualmente mezcla mensajes `manual` y auditoría `audit`. Esa
tabla es una adaptación transitoria. Las notificaciones no existen todavía.

La trazabilidad debe reconstruir actor, acción, entidad, fecha/hora, cantidad,
estado anterior/posterior y motivo. Un nombre de usuario snapshot se conserva
cuando sea necesario, aunque la cuenta se desactive.

### Mensajes

Los mensajes pertenecen a una OT, tienen autor y visibilidad. Inicialmente la
visibilidad será `OT_INTERNA`: usuarios con `messages.view` y acceso a la OT.
Mensajes privados, menciones o canales externos quedan fuera de la primera
versión del modelo.

### Notificaciones

```text
Evento de dominio → regla habilitada → destinatarios por capacidad/contexto
                  → notificación → leída/archivada
```

Ejemplos iniciales: OT bloqueada, requerimiento no comprado, material
disponible, proceso finalizado y OT lista para cierre.

## 18. Documentos y fotografías

El dominio será neutral al proveedor:

```text
Documento/Evidencia
├── OT y contexto opcional (PL, componente, proceso, inspección)
├── categoría
├── nombre, MIME, tamaño
├── storage_provider
└── storage_key
```

Google Drive es infraestructura actual, no identidad funcional. `drive_file_id`
y `drive_folder_id` deberán migrar a referencias neutrales antes de cambiar a
Azure Blob u otro proveedor. Publicar una fotografía en Seguimiento es una
decisión de visibilidad, distinta de subir el archivo.

## 19. Roles y permisos

### 19.1 Roles iniciales

| Rol conceptual | Responsabilidad |
|---|---|
| Administrador del sistema | Identidad, roles, módulos y configuración; no asume ejecución |
| Supervisor Producción | Preparación, liberación, asignación y control de fabricación |
| Operador Producción | Ejecutar y registrar trabajo asignado |
| Responsable Almacén | Gestionar requerimientos, disponibilidad y entregas |
| Planeamiento | Priorizar y programar cuando el módulo esté habilitado |
| Calidad | Inspeccionar/liberar cuando el módulo esté habilitado |
| Logística | Gestionar despacho externo cuando el módulo esté habilitado |
| Consulta/Gerencia | Ver read models y reportes autorizados |

Los roles opcionales solo se crean/usan si el módulo correspondiente está
habilitado. Una persona puede poseer varios roles.

### 19.2 Capacidades objetivo

```text
orders.view/create/edit/prepare/block/complete/close/cancel/archive
packing_lists.view/edit/import/review/confirm/archive
production.view/release/assign/execute/adjust/complete
production.routes.manage/publish
production.incidents.create/resolve
warehouse.view/request/manage/deliver/cancel
quality.view/inspect/release
planning.view/schedule
logistics.view/dispatch
messages.view/write/moderate
documents.view/upload/publish
reports.view/generate/export
users.manage / roles.manage / modules.manage / audit.view
```

El backend decide el acceso. `if rol == "admin"` y `usuarios.rol` son fallback
legacy, no arquitectura futura.

### 19.3 RACI/Light

R = ejecuta, A = responde por el resultado, C = consultado, V = visualiza.

| Área | Admin | Supervisor Prod | Operador | Almacén | Planeamiento | Calidad | Logística | Consulta |
|---|---|---|---|---|---|---|---|---|
| Configuración OT | V | A/R | V | V | C | V | V | V |
| Packing List | V | A/R | V | V | C | C | V | V |
| Clasificación | V | A/R | V | C | V | C | V | V |
| Rutas | V | A/R | V | V | C | C | V | V |
| Asignación personal | V | A/R | V | V | C | V | V | V |
| Ejecución | V | A | R | V | V | C | V | V |
| Ajuste de avance | V | A/R | — | — | V | C | V | V |
| Requerimientos | V | C | V | A/R | C | V | V | V |
| Entrega interna | V | C | C | A/R | V | V | V | V |
| Inspección | V | C | V | V | V | A/R | V | V |
| Despacho externo | V | C | V | C | C | C | A/R | V |
| Cierre OT | V | A/R | V | C | C | C | C | V |
| Reportes | V | V | V | V | V | V | V | V |
| Usuarios/permisos | A/R | — | — | — | — | — | — | — |

## 20. Módulos y enablement

### 20.1 Clasificación

| Capacidad | Clasificación | Justificación |
|---|---|---|
| Identidad/RBAC/auditoría | CORE | Seguridad y atribución transversal |
| Órdenes de Trabajo | CORE | Agregado principal |
| Packing List y clasificación | CORE | Entrada técnica del modelo actual |
| Producción y progreso | CORE | Ejecución MES principal |
| Resumen/seguimiento integral | CORE read model | Visibilidad sin duplicación |
| Dashboard | CORE experience | Composición de datos autorizados |
| Almacén | OPTIONAL, habilitado en piloto | Dominio independiente; no todas las instalaciones lo usan |
| Documentos y fotografías | OPTIONAL | Evidencia útil, desacoplada de ejecución mínima |
| Mensajes/notificaciones | OPTIONAL platform capability | Coordinación, no fuente operativa |
| Reportes/exportación | OPTIONAL | Consume el core; trazabilidad consultable sigue en core |
| Planeamiento | OPTIONAL | Hoy no implementado |
| Calidad | OPTIONAL | Hoy no implementado |
| Logística | OPTIONAL | Hoy no implementado |
| Comercial | OUT OF SCOPE | No es workflow MES implementado |
| Inventario/Kardex completo | FUTURE | El estado actual no representa stock |
| ERP/portal cliente/IoT/mantenimiento | FUTURE | Integraciones/extensiones no necesarias para el core inicial |

### 20.2 Regla de visibilidad

```text
módulo habilitado en la instalación
AND capacidad efectiva del usuario
AND acceso al contexto/OT
= ruta y navegación disponibles
```

Ocultar navegación no sustituye la autorización. Un módulo deshabilitado no
debe exponer sus rutas; un módulo habilitado sin permiso devuelve 403; una OT
fuera del alcance contextual no se muestra ni se consulta.

### 20.3 Sidebar derivado

```text
Dashboard
Órdenes de trabajo
Producción
  Trabajo activo / Panel
  Mi trabajo (solo operador)
Almacén                  [si módulo + permiso]
Planeamiento             [si módulo + permiso]
Calidad                  [si módulo + permiso]
Logística                [si módulo + permiso]
Reportes                 [si módulo + permiso]
Administración           [si capacidad]
```

Seguimiento no es un módulo superior independiente: aparece dentro del dominio
o del contexto de la OT. Comercial no aparece en el core.

## 21. Dashboard por experiencia

| Experiencia | Preguntas principales |
|---|---|
| Admin/Supervisor | ¿Qué OTs están activas, atrasadas, bloqueadas o sin preparar? ¿Dónde está el WIP? |
| Operador | ¿Qué debo ejecutar ahora? ¿Está listo el material? ¿Cuál es la siguiente acción válida? |
| Almacén | ¿Qué requerimientos están pendientes, bloqueados, disponibles o por entregar? |
| Consulta/Gerencia | ¿Cuál es el estado global y qué excepciones requieren decisión? |

No es obligatorio crear cuatro aplicaciones. El mismo dashboard puede componer
widgets por permiso y rol, siempre que el operador no herede complejidad
administrativa.

## 22. Matrices de estados adicionales

### Packing List

| Estado | Acción | Siguiente | Capacidad |
|---|---|---|---|
| `BORRADOR` | Cargar archivo | `EN_REVISION` transitorio | `packing_lists.import` |
| `EN_REVISION` | Confirmar | `ACTIVO` | `packing_lists.confirm` |
| `EN_REVISION` | Rechazar | `BORRADOR`/`ACTIVO` previo | `packing_lists.review` |
| `ACTIVO` | Reimportar | `EN_REVISION` | `packing_lists.import` |
| `ACTIVO` | Archivar | `ARCHIVADO` | `packing_lists.archive` |

### Proceso de componente

| Estado | Acción | Siguiente | Quién |
|---|---|---|---|
| `PENDIENTE` | Cumplir precedencias | `LISTO` | Sistema |
| `LISTO` | Iniciar | `EN_EJECUCION` | Operador/Supervisor |
| `EN_EJECUCION` | Pausar | `PAUSADO` | Operador/Supervisor |
| `PAUSADO` | Reanudar | `EN_EJECUCION` | Operador/Supervisor |
| Estado activo | Bloquear | `BLOQUEADO` | Operador reporta; Supervisor confirma según severidad |
| `BLOQUEADO` | Resolver | Estado activo anterior | Supervisor/responsable |
| `EN_EJECUCION` | Completar | `COMPLETADO` | Operador/Supervisor |
| `PENDIENTE`/`LISTO` | Marcar no aplicable | `OMITIDO` | Supervisor, si la ruta lo permite |

### Asignación

| Estado | Acción | Siguiente | Quién |
|---|---|---|---|
| `PENDIENTE` | Activar | `ACTIVA` | Supervisor |
| `ACTIVA` | Reasignar/cancelar | `CANCELADA` | Supervisor |
| `ACTIVA` | Concluir responsabilidad | `COMPLETADA` | Supervisor/Sistema |

Pausas pertenecen a sesiones, no al estado de asignación.

### Requerimiento de Almacén

| Estado | Acción | Siguiente | Quién |
|---|---|---|---|
| `BORRADOR` | Liberar | `SOLICITADO` | Supervisor Producción |
| `SOLICITADO` | Iniciar gestión | `EN_GESTION` | Almacén |
| `EN_GESTION` | Entrega parcial | `PARCIALMENTE_ATENDIDO` | Almacén |
| Estado abierto | Entrega total | `ATENDIDO` | Sistema según cantidades |
| Estado abierto | Cancelar saldo | `CANCELADO` o estado derivado | Responsable autorizado |

### Ítem de Almacén

| Estado | Acción | Siguiente | Quién |
|---|---|---|---|
| `PENDIENTE` | Iniciar compra | `EN_COMPRA` | Almacén |
| `EN_COMPRA` | Confirmar compra | `COMPRADO` | Almacén |
| `PENDIENTE`/`EN_COMPRA` | Declarar no comprado | `NO_COMPRADO` | Almacén + motivo |
| `COMPRADO` | Confirmar disponibilidad | `DISPONIBLE` | Almacén |
| `DISPONIBLE` | Entregar parcial | `PARCIALMENTE_ENTREGADO` | Almacén |
| Estado entregable | Completar cantidad | `ENTREGADO` | Sistema |
| Estado abierto | Cancelar saldo | `CANCELADO` | Responsable autorizado |

## 23. Catálogo de eventos de dominio

| Evento | Hecho representado | Contexto mínimo |
|---|---|---|
| `WorkOrderCreated` | Se creó una OT | OT, actor, fecha |
| `WorkOrderPrepared` | OT pasó a preparación | OT, actor |
| `WorkOrderReleased` | Trabajo liberado | OT, actor, puertas |
| `WorkOrderBlocked` / `Unblocked` | Bloqueo creado/resuelto | OT, motivo, severidad |
| `WorkOrderCompleted` | Puertas cumplidas | OT, resumen |
| `WorkOrderClosed` | Cierre formal | OT, actor |
| `PackingListCreated` | Contenedor PL creado | OT, PL |
| `PackingListImportReviewed` | Candidato validado | PL, archivo, advertencias |
| `PackingListRevisionConfirmed` | Revisión vigente confirmada | PL, revisión, actor |
| `PackingListClassified` | Líneas clasificadas | revisión, conteos |
| `ProductionRouteAssigned` | Versión de ruta vinculada | componente, versión |
| `OperatorAssigned` | Persona asignada | avance/paso, persona, rol |
| `WorkSessionStarted` / `Paused` / `Resumed` / `Ended` | Sesión cambió | asignación, fecha, motivo |
| `ProductionProgressRecorded` | Se registró delta | paso, cantidad, sesión |
| `ProductionProgressAdjusted` | Supervisor corrigió | anterior, nuevo, motivo |
| `ProcessCompleted` | Paso finalizado | componente, paso, actor |
| `ProductionIncidentReported` | Incidencia creada | alcance, tipo, severidad |
| `WarehouseRequirementCreated` | Borrador originado | OT, revisión PL |
| `WarehouseRequirementRequested` | Requerimiento liberado | requerimiento, actor |
| `MaterialPurchaseStarted` / `Purchased` | Compra avanzó | ítem, cantidad |
| `MaterialMarkedUnavailable` | No se compró/consiguió | ítem, motivo |
| `MaterialPrepared` | Cantidad disponible | ítem, cantidad |
| `MaterialDelivered` | Entrega registrada | ítem, cantidad, receptor |
| `QualityInspectionRecorded` | Resultado de inspección | alcance, resultado |
| `ShipmentDispatched` | Salida externa confirmada | OT, despacho |
| `DocumentPublished` / `PhotoPublished` | Evidencia visible | OT, archivo, actor |
| `MessagePosted` | Mensaje humano creado | OT, autor |

No se exige event bus en la primera implementación. Sí se exige que los
servicios de aplicación emitan/registren estos hechos de manera consistente.

## 24. DATABASE V5 IMPACT

Esta clasificación expresa intención; no autoriza migraciones.

### KEEP

| Concepto actual | Razón |
|---|---|
| `catalogo_ot` como identidad de OT | Núcleo y relaciones existentes |
| `packing_lists` como contenedor técnico | Relación OT–PL, site y orden válidos |
| ficha técnica de `componentes_ot` | Línea operativa importada |
| `procesos_produccion` | Catálogo extensible |
| identidad de `rutas_produccion` | Familia reutilizable |
| `avance_elemento_proceso` | Fuente normalizada de progreso |
| `personal_produccion` | Directorio operativo |
| `importaciones_packing_list` | Linaje de importaciones, ampliable a revisiones |
| `usuarios`, roles, permisos y relaciones | Base RBAC ya disponible |

### CHANGE

| Concepto actual | Cambio requerido |
|---|---|
| `catalogo_ot.estado` | Lifecycle controlado y transiciones; bloqueo/archivado ortogonales |
| `packing_lists.version` | Mantener concurrencia y añadir revisiones históricas reales |
| reimportación destructiva | Confirmar nueva revisión sin borrar historia ejecutada |
| `componentes_ot.ruta_id` | Referenciar versión publicada de ruta |
| `ruta_procesos` mutable | Pasos versionados e inmutables al publicar |
| `avance_elemento_proceso` | Referenciar paso versionado y reforzar cantidades/fechas |
| `asignaciones_personal_proceso` | Añadir rol, estado y periodo de asignación |
| `movimientos_almacen` | Separar historial de estado de movimientos cuantitativos reales |
| fotos/documentos | Identificadores de almacenamiento neutrales |
| read models de progreso | Unificar kg y fuente normalizada en todas las vistas |

### ADD

| Concepto | Justificación |
|---|---|
| versiones y pasos versionados de ruta | Preservar historia productiva |
| revisiones confirmadas de Packing List | Reimportación trazable |
| bloqueos/incidencias | Condición transversal con resolución |
| sesiones y eventos de Producción | Diferenciar asignación de trabajo real |
| requerimientos e ítems de Almacén | Ownership, cantidades y entregas parciales |
| entregas/movimientos cuantitativos | Hechos de Almacén sin afirmar stock ficticio |
| mensajes, auditoría y notificaciones separados | Semántica y retención independientes |
| habilitación de módulos por instalación | Navegación y rutas coherentes |
| abstracción de archivos | Reemplazar dependencia de Drive |

### DEPRECATE después de backfill y reconciliación

| Concepto actual | Sustituto |
|---|---|
| `componentes_ot.*_real` | `avance_elemento_proceso` + eventos |
| `componentes_ot.operario` | asignaciones/sesiones normalizadas |
| `componentes_ot.tipo` | clasificación canónica |
| `componentes_ot.estado_suministro` | ítem de requerimiento de Almacén |
| `catalogo_ot.process_weights/active_processes` | versión de ruta |
| `usuarios.rol` y fallback | `usuario_roles` + permisos |
| `bitacora_ot` mixta | mensajes + auditoría/eventos |
| `drive_file_id`/`drive_folder_id` como dominio | `storage_provider` + `storage_key` |
| vista/cálculos legacy de avance | servicio/vista canónica ponderada por kg |

No se eliminan columnas legacy antes de backfill, comparación de resultados,
periodo de compatibilidad y aprobación explícita.

## 25. Impacto API v1

Los recursos propuestos reflejan agregados; no un endpoint RPC por botón.

```text
/api/v1/work-orders
/api/v1/work-orders/{id}
/api/v1/work-orders/{id}/transitions
/api/v1/work-orders/{id}/summary
/api/v1/work-orders/{id}/packing-lists
/api/v1/packing-lists/{id}
/api/v1/packing-lists/{id}/import-candidates
/api/v1/packing-lists/{id}/revisions
/api/v1/packing-list-revisions/{id}/lines
/api/v1/production/processes
/api/v1/production/routes
/api/v1/production/route-versions
/api/v1/production/assignments
/api/v1/production/work-sessions
/api/v1/production/progress-events
/api/v1/production/incidents
/api/v1/warehouse/requirements
/api/v1/warehouse/requirement-items
/api/v1/warehouse/deliveries
/api/v1/work-orders/{id}/messages
/api/v1/work-orders/{id}/documents
/api/v1/work-orders/{id}/audit-events
/api/v1/notifications
/api/v1/dashboards/operations
```

Las transiciones complejas pueden representarse como recursos de transición o
eventos con idempotencia y versión esperada. Todos los writes validan permiso,
estado actual, precondiciones y concurrencia en backend. React consume fórmulas
resueltas; no conoce pesos ni reconstruye lifecycle.

## 26. Incompatibilidades que Database V5 debe resolver

1. Estado OT libre y no derivado frente al lifecycle objetivo.
2. `version` de PL como contador frente a revisión histórica.
3. Reimportación que elimina componentes y avances anteriores.
4. PL usado visualmente como lote sin entidad ni semántica de batch.
5. `SUMINISTRO` clasificado pero excluido del flujo de Almacén.
6. Rutas mutables y procesos todavía duplicados en columnas/JSON/código.
7. Desgloses de seguimiento por cantidad frente al avance OT ponderado por kg.
8. Operador asignado frente a ausencia de trabajo real/sesiones.
9. Estado de Almacén presentado como avance sin requerimiento ni inventario.
10. `Despacho` con tres significados posibles: paso productivo, entrega interna
    y envío externo.
11. Calidad, Planeamiento, Logística y Comercial visibles sin workflow real.
12. `bitacora_ot` compartida por chat y auditoría.
13. Identidad de archivos acoplada a Google Drive.
14. RBAC normalizado coexistiendo con `usuarios.rol` y fallbacks.
15. Protección de rutas heterogénea: algunas vistas conceptuales y de
    seguimiento solo requieren sesión, y crear OT comparte permiso de edición.

## 27. Decisiones diferidas que requieren validación de negocio

No bloquean el modelo base, pero deben resolverse antes de su entidad asociada:

- si una línea de componente puede dividirse en varios lotes de ejecución;
- si los `SUMINISTRO` siempre pertenecen a Almacén o requieren una bandera;
- qué puertas exactas cierran cada tipo de OT;
- cuándo un ítem `NO_COMPRADO` se cancela, sustituye o mantiene bloqueada la OT;
- quién recibe material en Producción y qué evidencia exige la entrega;
- retención de eventos, auditoría, mensajes y archivos;
- si `Despacho` productivo debe convertirse en hito de Logística.

Hasta resolverlas, no se añadirán tablas para simular respuestas.

## 28. Referencias conceptuales

- [OpenMES — README](https://github.com/Mes-Open/OpenMes/blob/main/README.md):
  work orders, batches, pasos secuenciales, experiencia de operador, eventos y
  módulos opcionales.
- [OpenMES — Hooks](https://github.com/Mes-Open/OpenMes/blob/main/HOOKS.md):
  catálogo de hechos de dominio y extensiones que observan sin poseer el core.
- [OpenMES — Roadmap](https://github.com/Mes-Open/OpenMes/blob/main/ROADMAP.md):
  entradas por rol orientadas a decisiones.
- [OpsMavix — Production tracking](https://opsmavix.com/manufacturing-production-tracking/):
  visibilidad de trabajos, etapa, fecha y riesgo desde una sola vista.
- [Referencia WIP proporcionada](https://workshop.opsmavix.com/wip/): referencia
  visual/conceptual; no se copió implementación.

TSM Core conserva su dirección Flask + API REST versionada + React/Vite. Las
referencias se usan para semántica y organización, no para copiar arquitectura
o código.

## 29. Secuencia posterior autorizable

```text
Aprobar modelo operativo
→ reconciliar DATABASE_V5_PROPOSAL.md contra este documento
→ diseñar migración aditiva y backfills
→ actualizar modelos SQLAlchemy
→ pruebas de invariantes y permisos
→ diseñar /api/v1
→ implementar React por experiencia
→ habilitar módulos y despliegue
```

Este documento no autoriza el inicio de Database V5. Primero deben aprobarse
el lifecycle, la semántica de Packing List, el alcance de Almacén y las
decisiones diferidas.
