# TSM Core — Arquitectura objetivo de producción y escala

> **Corrección de verificación 2026-09-05:** UNIQUE de idempotencia no prueba
> por sí solo reintentos seguros, ni CHECK de estado garantiza lifecycle.
> La ejecución ahora vincula clave a comando/payload/actor y bloquea el agregado;
> las pruebas SQLite no validan bloqueo concurrente PostgreSQL. E-03 se mitiga
> rechazando reimportación con historial, pero sigue faltando revisión publicada
> preservando identidad. E-01 sigue propuesto, sin columna/backfill ejecutado.
> Las conclusiones de integridad/escala del 04-09 siguientes son hipótesis
> arquitectónicas, no pruebas de carga ni garantía de producción.

> Status: TARGET ARCHITECTURE · 2026-09-04 · **No se implementa nada**
> Límites: [`MES_DOMAIN_BOUNDARIES.md`](MES_DOMAIN_BOUNDARIES.md) ·
> Brechas: [`CURRENT_TO_TARGET_GAPS.md`](CURRENT_TO_TARGET_GAPS.md)
>
> Objetivo: que el **modelo de dominio** soporte un volumen mucho mayor sin
> sobredimensionar la infraestructura hoy.

## 1. Postura sobre la escala

> **No se sobredimensiona la infraestructura. Se acierta con los límites del
> dominio.**

La mayoría de los sistemas que fallan al escalar no fallan por falta de
servidores: fallan porque una decisión de modelado —una clave, una unicidad, un
registro mutable que debió ser append-only— hace imposible responder una
pregunta a los tres años.

Este documento separa lo que **debe estar correcto ahora** de lo que **puede
esperar**.

---

## 2. Volumen objetivo asumido

| Dimensión | Hoy | Objetivo del modelo |
|---|---|---|
| OT históricas | decenas | **miles** |
| Componentes por OT | decenas–cientos | **hasta miles** |
| Filas de avance | componentes × procesos | **cientos de miles** |
| Eventos de producción | ~0 | **millones** |
| Sesiones de trabajo | 0 | **cientos de miles** |
| Usuarios concurrentes | unidades | **decenas** |
| Referencias documentales | 2 por OT | **~35 por OT** |

Nada de esto exige arquitectura distribuida. Sí exige **claves e índices
correctos desde el principio**, porque son lo más caro de cambiar después.

---

## 3. Auditoría de escalabilidad del esquema actual

Verificado directamente sobre los modelos, no supuesto.

### Lo que ya está bien — y es mucho

| Elemento | Evidencia | Por qué importa a escala |
|---|---|---|
| `avance_elemento_proceso` | `UNIQUE(componente_id, proceso_id)` | Hace **imposible** duplicar filas de avance por trabajador. La regla de dominio está en la BD, no en el código |
| `eventos_produccion` | `UNIQUE(idempotency_key)` | Reintentos seguros. Imprescindible con red móvil en planta |
| `eventos_produccion` | Índices `(ot_id, fecha_hora)` y `(avance_id, fecha_hora)` | Trazabilidad por OT sigue siendo barata con millones de filas |
| `sesiones_personal_proceso` | Índice de sesión no terminal por asignación | Impide dos sesiones abiertas simultáneas |
| `componentes_ot` | Índices en `pl_id`, `marca`, `(categoria, estado_suministro)`, periodo real | Búsqueda y filtro por marca y por estado no degradan |
| `packing_list_revisions` | `UNIQUE(pl_id, numero_revision)` + índice de revisión activa | El versionado inmutable escala |
| `catalogo_ot` | Índices en `fecha_iniciado`, `estado`, `archivado`; `version` para bloqueo optimista | Listado, filtro y concurrencia resueltos |
| `catalogo_ot` | `CHECK` de 7 estados + `CHECK` de cancelación completa | La integridad del lifecycle **ya está garantizada** |
| `personal_produccion` | Índice `(activo, nombre)` | Selector de personal escala |

> **Conclusión no obvia:** el esquema V5 fue diseñado para escala y está en gran
> parte **sin usar**. El riesgo de este sistema no es que no escale — es que
> nunca llegue a ejercitarse.

### Lo que hay que corregir **antes** de tener volumen

| # | Problema | Por qué ahora | Coste |
|---|---|---|---|
| **E-01** | **No hay `drive_folder_id` en `catalogo_ot`**; se resuelve por nombre | Con miles de OT, un cambio de convención es irreparable a mano. Y la convención **ya va a cambiar** | Bajo |
| **E-02** | `documentos_seguimiento` tiene `UNIQUE(ot_id, categoria)` con 2 categorías | Rehacer la clave con datos vivos es caro; con 39 documentos por OT, imposible de retro-encajar | Bajo hoy |
| **E-03** | La importación de Packing List **sobrescribe** `componentes_ot` | Con historial productivo real, una reimportación destructiva **destruye trazabilidad**. Hoy no duele porque no hay ejecución | Medio |
| **E-04** | Sin paginación por defecto en lecturas legacy | `MAX_TRACKING_RESULTS = 200` acota una vía; otras no | Bajo |
| **E-05** | Sin política de retención/archivado de eventos | Definir **ahora** que los eventos son append-only e inmutables evita que alguien los edite después | Nulo *(es una decisión)* |

**E-01 y E-03 son los únicos con urgencia real.** E-03 pasa de teórico a crítico
**en el momento en que exista ejecución de producción** — es decir, al terminar
la Fase 1.

### Lo que puede esperar sin riesgo

Particionado de tablas · proyecciones materializadas · CQRS formal · bus de
eventos · caché distribuida · búsqueda de texto completo · réplicas de lectura ·
microservicios.

**Ninguno resuelve un problema que exista hoy**, y todos añaden coste operativo
inmediato.

---

## 4. Decisiones de modelado que deben ser correctas ahora

### 4.1 Los eventos son append-only

`eventos_produccion` es el registro de lo que pasó. **Nunca se actualiza ni se
borra.** Corregir se hace con un evento compensatorio, no editando el original.

Ya está bien encaminado: `capture_retrospective_execution` **añade** un evento
`PRODUCTION_ADJUSTED` en vez de modificar historia, y **no** retrofecha
`PROCESS_STARTED`.

> Es la decisión más importante del documento. Un log de eventos mutable no es
> un log de eventos: es una tabla de estado con nombre engañoso, y no se puede
> reconstruir nada a partir de ella.

### 4.2 La identidad del componente debe sobrevivir a las revisiones

Cuando se publique una revisión nueva de Packing List, un componente que
**existía y ya tenía avance** debe conservar su identidad. Si la revisión crea
filas nuevas, el avance histórico queda huérfano.

**Regla:** una revisión nueva puede superseder a otra, pero las referencias
históricas de producción y almacén **deben permanecer intactas**. Ya está
enunciada en las reglas de dominio; **al implementar E-03 hay que hacerla
cumplir en el código**, no sólo documentarla.

### 4.3 El agregado OT no debe cargarse entero

Con miles de componentes, cargar la OT completa para mostrar el resumen es
insostenible. Cada sección del workspace debe pedir **sólo lo suyo**, paginado.

Ya se hace bien: `production_order_read_model.py` está separado del
`order_read_model.py`.

### 4.4 El avance se deriva, no se almacena dos veces

El porcentaje de avance de una OT se **calcula** desde
`avance_elemento_proceso` y los pesos de proceso. Cachearlo en `catalogo_ot`
crearía dos verdades divergentes.

Ya se hace bien: `production_progress.py` calcula, y excluye `des` (peso 0).

### 4.5 El tiempo trabajado se deriva de las sesiones

Si algún día se construye Tareo, **debe derivarse** de
`sesiones_personal_proceso`. Capturar horas por separado crea dos verdades sobre
el mismo hecho y abre la puerta a que el MES se use como fuente de nómina —
explícitamente fuera de alcance.

---

## 5. Consultas objetivo que el modelo debe soportar barato

| Consulta | Soporte hoy | Nota |
|---|---|---|
| «OT atrasadas» | ✅ | Índices de estado y fechas |
| «Avance de la OT X» | ✅ | Calculado |
| «Qué hizo el operario Y esta semana» | ⚠️ | Índice `(asignacion_id, inicio)` existe; falta índice por persona y fecha |
| «Historial completo de la OT X» | ✅ | `(ot_id, fecha_hora)` |
| «Componentes pendientes de galvanizado» | ✅ | `(categoria, estado_suministro)` |
| «OT listas para despachar» | ❌ | Requiere el readiness derivado |
| «Documentos faltantes de la OT X» | ❌ | Requiere el catálogo de definiciones |
| «Buscar por marca de componente» | ✅ | Índice en `marca` |
| «Todos los eventos de un tipo en un rango» | ⚠️ | Falta índice por `(tipo, fecha_hora)` si se vuelve frecuente |

Las dos carencias marcadas `⚠️` son **índices que se añaden cuando la consulta
exista**, no ahora. Añadir índices es barato; cambiar claves primarias no.

---

## 6. Concurrencia

| Escenario | Mecanismo | Estado |
|---|---|---|
| Dos personas editan la misma OT | Bloqueo optimista con `version` | ✅ implementado |
| Dos personas cambian el mismo suministro | `expected_version` contra `packing_lists.version` → 409 | ✅ implementado |
| Reintento de red al iniciar sesión | `idempotency_key` con `UNIQUE` | ✅ implementado |
| Dos sesiones abiertas para una asignación | Índice de sesión no terminal | ✅ implementado |
| Dos responsables activos en un proceso | Índice de asignación activa | ✅ implementado |

**La concurrencia es el aspecto mejor resuelto del sistema actual.** Los cinco
mecanismos ya están, aunque cuatro de ellos aún no se ejerciten porque la
ejecución no está expuesta.

---

## 7. Qué NO hacer al escalar

| Tentación | Por qué no |
|---|---|
| Partir en microservicios | Todo cuelga de un agregado. Se ganarían transacciones distribuidas a cambio de nada |
| Cachear el avance en `catalogo_ot` | Dos verdades que divergen |
| Guardar archivos en la BD | Drive es el sistema documental |
| Desnormalizar preventivamente | Sin métricas reales, es adivinar |
| Añadir un bus de eventos | La tabla de eventos ya cumple ese papel a esta escala |
| Borrar eventos antiguos | Destruye la trazabilidad, que es la razón de ser de un MES |
| Un módulo financiero «porque escala igual» | Frontera dura, no técnica |

---

## 8. Resumen ejecutivo

**El modelo de dominio ya soporta la escala objetivo.** Lo demuestran las
unicidades, los índices compuestos, la idempotencia y el bloqueo optimista que
ya están en el esquema V5.

**Sólo dos cosas deben corregirse antes de tener volumen:**

1. **E-01** — anclar Drive por `folderId` en vez de por nombre *(riesgo con
   fecha externa)*.
2. **E-03** — que publicar una revisión de Packing List deje de ser destructivo
   *(se vuelve crítico en cuanto exista ejecución real)*.

Todo lo demás puede esperar a tener datos y métricas que justifiquen el cambio.
