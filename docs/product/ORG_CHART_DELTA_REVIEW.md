# TSM Core — Delta review del modelo de actores contra el organigrama

> Status: DELTA ANALYSIS (segunda pasada, no rehace la primera) · 2026-09-04
> Entrada nueva: `ORGANIGRAMA - TSM SAC.xlsx` (elaborado por la empresa)
> Base que revisa: [`USE_CASE_ANALYSIS.md`](USE_CASE_ANALYSIS.md),
> [`USE_CASE_CURRENT.md`](USE_CASE_CURRENT.md),
> [`USE_CASE_FUTURE.md`](USE_CASE_FUTURE.md),
> [`ACTOR_USE_CASE_MATRIX.md`](ACTOR_USE_CASE_MATRIX.md)
>
> **Regla que gobierna este documento:** *puesto en el organigrama ≠ actor del
> sistema.* Un cargo sólo se convierte en actor de TSM Core si interactúa
> directamente con el sistema, logra un objetivo mediante él, o hay evidencia
> clara de que debería hacerlo en el alcance futuro. **No se inventa ningún
> caso de uso a partir del nombre de un cargo.**

## Nota sobre datos personales

El organigrama nombra a **31 personas reales**. Este documento registra
**puestos, no nombres**: los nombres no aportan nada al modelado de actores y
no deberían quedar versionados en el repositorio. Las dos observaciones que sí
dependen de la identidad se expresan como hecho estructural («la misma persona
ocupa ambos puestos») sin identificarla. Si el propietario del producto quiere
el padrón nominal en `docs/`, es una decisión suya y explícita.

---

## 1. Estructura leída del organigrama

```
GERENCIA GENERAL
└── GERENCIA DE ADMINISTRACIÓN Y FINANZAS  ← VACANTE
    ├── CONTABILIDAD ─ Asistente Contable
    ├── TESORERÍA ─ Asistente de Tesorería
    ├── RRHH ─ Asistente de RRHH
    ├── COSTOS Y PRESUPUESTOS ─ Analista de Compras
    ├── LOGÍSTICA
    │   ├── Analista de Servicios
    │   ├── Auxiliar Logístico
    │   └── Encargado de Almacén ─ Despacho ─ Almacenero ─ Transportista
    ├── INGENIERÍA ─ Modelador ─ Costos
    ├── COMERCIAL ─ Coord. Comercial ─ Asist. Comercial
    ├── CALIDAD ─ Inspector de Calidad ─ Asistente de Calidad
    ├── PRODUCCIÓN
    │   ├── PCP
    │   ├── Coordinador de Taller ─ Asistente de Producción
    │   ├── Residente de Obra
    │   └── Soldadores · Operarios · Ayudantes
    └── OPERACIONES LÍNEA GRATING
        ├── Asesor Comercial
        ├── Asistente de Producción
        └── Soldadores · Operarios · Ayudantes
```

**10 áreas · ~24 puestos nominados · 1 vacante · 6 cajas de grupo sin nombre.**

---

## 2. ORGANIGRAMA FINDINGS

### ORG-01 — No existe área de Sistemas / TI en toda la organización

Ningún puesto del organigrama tiene responsabilidad informática. El rol
`administrador_sistema` de TSM Core **no tiene dueño organizacional
identificable**.

Es el hallazgo con más consecuencia práctica de esta segunda pasada: antes de
un despliegue de producción hay que saber quién crea usuarios, asigna roles y
desactiva cuentas. Hoy ese puesto no existe en el papel. → **TBD-21**

### ORG-02 — Planeamiento no es un área; PCP vive dentro de Producción

El Word listaba «PLANEAMIENTO — Jefe de Planeamiento» como área propia. El
organigrama **no tiene área de Planeamiento**: tiene **PCP** como puesto
subordinado a Producción.

TSM Core, en cambio, tiene un rol `planeamiento` de primer nivel con tres
permisos propios (`planning.view/edit/schedule.edit`). **Contradicción real
entre organigrama y código.** → §4, **TBD-16**

### ORG-03 — Almacén está dentro de Logística, no a su lado

El primer modelo trataba `Almacén` y `Logística` como actores hermanos, porque
así están los roles en `rbac_catalog.py`. El organigrama los ordena
jerárquicamente: Encargado de Almacén, Despacho, Almacenero y Transportista
son **cuatro puestos bajo Logística**.

**Contradicción real entre organigrama y código.** → §6

### ORG-04 — Compras no pertenece a Logística sino a Costos y Presupuestos

El Analista de Compras cuelga de **Costos y Presupuestos**, no de Logística.
Sin embargo el campo `estado_suministro` de TSM Core cubre los tres estados de
compra. → §6, **TBD-19**

### ORG-05 — Dos puestos los ocupa la misma persona, cruzando áreas

- La Gerencia General **y** la jefatura Comercial son la misma persona.
- La jefatura de Logística **y** el puesto de Analista de Compras (bajo Costos
  y Presupuestos) son la misma persona.

Consecuencia para RBAC: la separación de funciones que el catálogo de roles
presupone **no existe en la práctica** para esas dos personas. No es un
problema del software, pero invalida cualquier control que dependa de que
Compras y Logística sean personas distintas.

### ORG-06 — La estructura de mando está descabezada

La Gerencia de Administración y Finanzas —de la que cuelgan Contabilidad,
Tesorería, RRHH, Costos, Logística y el resto— figura como **VACANTE**.
Se registra como contexto; no cambia ningún caso de uso.

### ORG-07 — Existe un área (Tesorería) que el flujo macro nunca mencionó

Tesorería, con jefatura y asistente, no aparecía en el Word. Igual que
Contabilidad: **cero huella en el repositorio**, BUSINESS ONLY.

### ORG-08 — Presupuestos no tiene analista; Ingeniería sí tiene costos

El Word listaba «Analista de Presupuestos» y «Asistente de Ingeniería».
Ninguno de los dos existe en el organigrama. En su lugar hay un **Analista de
Compras** bajo Costos y Presupuestos, y un **Modelador** más un puesto de
**Costos** bajo Ingeniería.

Hay por tanto **dos funciones de costos en dos áreas distintas**. Ninguna
tiene huella en TSM Core; sigue siendo BUSINESS ONLY, pero la lista de actores
del Word estaba desalineada con el organigrama y conviene dejarlo dicho.

### ORG-09 — «Supervisor de Planta» no existe como puesto

El Word lo listaba y el primer modelo lo arrastró como actor previsto de
«Asignar trabajo». En el organigrama el puesto equivalente es **Coordinador de
Taller**. → §5, **TBD-17**

### ORG-10 — Línea Grating es una unidad operativa con comercial propio

No es sólo un grupo de operarios: tiene jefatura propia, **Asesor Comercial
propio**, Asistente de Producción propio y su propia dotación de
Soldadores/Operarios/Ayudantes. Es una unidad de negocio semi-autónoma en
paralelo a Producción. → §9

### ORG-11 — El personal operativo está modelado como grupos, no como personas

Soldadores, Operarios y Ayudantes son cajas **sin nombres**, repetidas
idénticamente bajo Producción y bajo Línea Grating. La propia empresa los trata
como categorías, no como individuos. → §8

---

## 3. Hallazgos nuevos **del código** que la segunda pasada destapó

Buscar los términos del organigrama en el repositorio produjo tres hallazgos
que la primera pasada no tenía. Corrigen o refuerzan conclusiones anteriores.

### COD-01 — «Liberación» ya es un proceso de la ruta de fabricación

El catálogo canónico de procesos (`backend/utils/production_schema.py`, sembrado
en `20260821_0012_production_v2_base.py`) es:

| Código | Proceso | Orden | Peso |
|---|---|---|---|
| `hab` | Habilitado | 0 | 12 |
| `arm` | Armado | 1 | 24 |
| `sol` | Soldadura | 2 | 28 |
| `lim` | Limpieza | 3 | 12 |
| **`lib`** | **Liberación** | **4** | **6** |
| `gal` | Galvanizado | 5 | 6 |
| `are` | Arenado | 6 | 6 |
| `pin` | Pintado | 7 | 6 |
| `des` | Despacho | 8 | 0 |

Y ambas rutas sembradas (`GALVANIZADO`, `PINTADO`) incluyen `lib`.

**Corrección a la primera pasada.** El análisis anterior afirmó que para
TBD-11 («¿Calidad inspecciona durante, al final, o en ambos momentos?») no
había *ninguna* evidencia. Sí la hay, y apunta en una dirección concreta:
**Liberación está en la posición 4 de 8, después de Limpieza y antes de
Galvanizado/Arenado — es decir, a mitad de ruta, no al final.**

Matiz que impide cerrar el TBD: un paso de ruta con avance y peso **no es un
registro de inspección**. `lib` demuestra que la liberación se contabiliza como
etapa de fabricación, no que exista control de calidad. Pero el diseño futuro
del módulo de Calidad **debe partir de que `lib` ya existe**, en lugar de
inventar un anclaje nuevo.

### COD-02 — «Despacho» ya es un proceso de la ruta, y pesa cero

`des` está en ambas rutas, con **peso 0**, y `production_progress.py` lo
**excluye explícitamente** del cálculo de avance productivo.

Esto separa dos cosas que el organigrama invita a confundir:

- **Despacho-proceso** (`des`): etapa de la ruta de fabricación, ya existe,
  deliberadamente sin peso.
- **Despacho-puesto** (bajo Logística): responsabilidad organizacional de
  entregar, sin ninguna superficie en el sistema.

`UC-LOG-F01 Registrar el despacho de una OT` sigue siendo FUTURE — pero ahora
se sabe que **no parte de cero**: hay un proceso de ruta y un estado de
suministro `Despachado` sobre los que apoyarse.

### COD-03 — `PersonalProduccion` no tiene campo de cargo ni de especialidad

```
personal_produccion: id · nombre · nombre_clave · activo ·
                     fecha_creacion · fecha_actualizacion
```

**El sistema no puede distinguir un Soldador de un Operario ni de un
Ayudante.** Esto decide la pregunta 6 por evidencia y no por gusto: → §8.

### COD-04 — `COMING_MODULES` es código muerto que documenta la intención

`backend/controllers/mes_controller.py:31` define un diccionario con cinco
módulos «próximos» —Planeamiento, Calidad, Logística, Comercial, Reportes—
cada uno con descripción y dependencias. **Ninguna otra línea del repositorio
lo referencia**: es un resto del frontend Jinja retirado.

Como evidencia de intención es valioso y corrobora el modelo FUTURE:

| Módulo | Intención declarada | Dependencias declaradas |
|---|---|---|
| Planeamiento | Programación de carga, prioridades, fechas planificadas, plan vs. avance real | Producción estable · Fechas por proceso · Capacidad de planta |
| Calidad | Liberaciones, inspecciones, observaciones, certificados, trazabilidad por elemento | Rutas productivas · **Liberación por proceso** · Documentos |
| Logística | Programación de despachos, guías, transporte, confirmación de salida por OT y site | **Almacén** · Piezas terminadas · Documentación de salida |
| Comercial | Consulta ejecutiva orientada al cliente, hitos publicados, estado resumido | Dashboard confiable · Contenido publicable · **Portal externo** |
| Reportes | Reportes operativos y ejecutivos desde la misma fuente del MES | Producción V2 · Almacén · Indicadores validados |

Tres corroboraciones directas: Calidad declara depender de **«Liberación por
proceso»**, lo que confirma COD-01; Logística declara depender de **Almacén**,
lo que coincide con la jerarquía del organigrama (ORG-03); y Comercial declara
depender de un **«Portal externo»**, que es exactamente para lo que existen los
tres permisos huérfanos `client_portal.*` (INC-03).

**Debe etiquetarse como código muerto, no como funcionalidad.** Se registra
como nueva incoherencia **INC-09**.

---

## 4. PCP ANALYSIS

**Pregunta:** ¿PCP debe ser actor del sistema, rol de Planeamiento, rol de
Producción, o función organizacional sin interacción CURRENT?

**Evidencia organizacional:** PCP es un puesto **dentro de Producción**,
subordinado a la jefatura de Producción, al mismo nivel que Coordinador de
Taller y Residente de Obra. No existe área de Planeamiento.

**Evidencia de código:** cero coincidencias de «PCP» en todo el repositorio.
Existe un rol `planeamiento` de primer nivel con 10 permisos, tres de ellos
propios (`planning.view`, `planning.edit`, `planning.schedule.edit`) que **no
protegen ningún endpoint**. `COMING_MODULES` describe un módulo de
Planeamiento que no existe.

**Contradicción documentada:** el software modela Planeamiento como **área
paritaria**; la organización lo modela como **función interna de Producción**.

**Veredicto:**

| Dimensión | Clasificación |
|---|---|
| Actor de negocio | **SÍ** — puesto real y ocupado |
| Actor de sistema CURRENT | **SÍ, pero heredado de Producción** — quien ocupe PCP obtiene hoy acceso de consulta a Órdenes, Producción, Seguimiento y Reportes, sea con el rol `planeamiento` o con `produccion_planta`; ambos dan superficie de sólo lectura casi idéntica |
| Actor FUTURE | **SÍ** — es el actor natural de `UC-PLA-F01 Programar la fabricación de una OT` |
| ¿Rol propio nuevo? | **No proponer todavía** |

**Recomendación:** **no crear** un actor «Jefe de Planeamiento» separado en los
diagramas. Usar **PCP** como actor futuro de UC-PLA-F01 y dejar registrado que
el rol `planeamiento` existe con permisos inertes. Si la organización mantiene
PCP dentro de Producción, la pregunta abierta es si `planning.*` debería
fusionarse en el ámbito de Producción o conservarse separado. → **TBD-16**

**Lo que NO se hace:** no se crean casos de uso de planeamiento a partir del
nombre del puesto. UC-PLA-F01 sigue siendo FUTURE con alcance sin decidir.

---

## 5. COORDINADOR DE TALLER ANALYSIS

**Pregunta:** ¿Coordinador de Taller, Coordinador de Producción y Supervisor de
Planta son tres actores o el modelo está duplicando responsabilidades?

**Evidencia:**

| Nombre | Fuente | ¿Existe en el organigrama? |
|---|---|---|
| Jefe de Producción | Word + organigrama | **Sí** — jefatura del área |
| Coordinador de Producción | Word | **No** |
| Supervisor de Planta | Word | **No** |
| **Coordinador de Taller** | **organigrama** | **Sí** — subordinado a Producción |
| Asistente de Producción | organigrama | Sí (y otro en Línea Grating) |
| Residente de Obra | organigrama | Sí |

**Análisis:** el Word nombró dos puestos que la organización no reconoce, y
omitió tres que sí existen. La lectura más plausible —**no confirmada**— es que
«Coordinador de Producción» y «Supervisor de Planta» del Word son la misma
realidad que **Coordinador de Taller**, es decir, el mando intermedio que
coordina la ejecución en planta.

**Evidencia de código:** ninguna. `taller`, `supervisor`, `coordinador` no
aparecen en el repositorio. El sistema sólo distingue `produccion_oficina`
(mutación) y `produccion_planta` (lectura) — **dos** roles para lo que el Word
llamaba tres cargos y el organigrama llama cuatro puestos.

**Veredicto:** el modelo actual **sí está duplicando responsabilidades**, pero
sólo en la capa de negocio: los diagramas ya usan los actores derivados del rol
(Producción Oficina / Producción Planta), así que **ningún diagrama cambia**.
Lo que cambia es la matriz actor↔cargo.

**Recomendación:** **no fusionar sin evidencia.** Registrar la posible
equivalencia como TBD y sustituir «Supervisor de Planta» por «Coordinador de
Taller» como *nombre organizacional verificado*, conservando la nota de que la
equivalencia no está confirmada. → **TBD-17** (que absorbe y extiende TBD-13)

---

## 6. LOGÍSTICA / ALMACÉN / COMPRAS / SERVICIOS ANALYSIS

**Pregunta:** separar Compras, Logística, Almacén, Despacho y Servicios
externos, y decidir qué parte es CURRENT de Warehouse y qué parte es FUTURE.

### Las cinco responsabilidades, con su dueño organizacional y su huella real

| Responsabilidad | Puesto en el organigrama | Área | Huella en TSM Core |
|---|---|---|---|
| **Compras** | Analista de Compras | **Costos y Presupuestos** | 3 estados de `estado_suministro`: `No comprado`, `En compra`, `Comprado` |
| **Servicios externos** | Analista de Servicios | Logística | **Ninguna.** `gal` y `pin` existen como procesos de ruta, pero nada modela la tercerización |
| **Logística (coordinación)** | Jefatura de Logística · Auxiliar Logístico | Logística | Rol `logistica` con permisos inertes |
| **Almacén** | Encargado de Almacén · Almacenero | Logística | `En almacén` + `MovimientoAlmacen` + bitácora |
| **Despacho** | Despacho · Transportista | Logística | Estado `Despachado` + proceso de ruta `des` (peso 0) |

### El hallazgo central

Los siete estados de suministro que gobierna **un solo campo** y **un solo
permiso** son:

```
Pendiente · No requerido · No comprado · En compra · Comprado · En almacén · Despachado
                └────── COMPRAS ──────┘   └ALMACÉN┘   └DESPACHO┘
```

**TSM Core colapsa Compras, Almacén y Despacho en una única máquina de estados
controlada por un único permiso** (`warehouse.movements.create`), que sólo
tiene el rol `almacen`.

Organizacionalmente son **tres puestos distintos en dos departamentos
distintos**. Y hay una consecuencia operativa inmediata y verificable:

> El rol `logistica` **no** tiene `warehouse.movements.create` — sólo
> `warehouse.view`. Es decir: **quien organizacionalmente es dueño de Despacho
> (bajo Logística) no puede marcar un componente como `Despachado`** salvo que
> se le asigne además el rol `almacen`. Y quien hace Compras (bajo Costos y
> Presupuestos) tampoco puede mover `No comprado → En compra → Comprado`.

Hoy, en la práctica, **todo el circuito de abastecimiento tiene que ejecutarlo
alguien con el rol `almacen`**, independientemente de quién sea el responsable
real de cada tramo.

Esto **no se resuelve aquí**: es una contradicción documentada entre estructura
organizacional y diseño del sistema. → **TBD-19**

### Reparto CURRENT / FUTURE

| Tramo | Clasificación | Nota |
|---|---|---|
| Consultar abastecimiento por OT (UC-WH-01) | **CURRENT** | Sin cambios |
| Cambiar estado de suministro (UC-WH-02) | **CURRENT** | Sin cambios en el caso; **sí** cambia su lectura: cubre tres responsabilidades organizacionales, no una |
| Requerimiento formal de materiales (UC-WH-F01) | FUTURE (V5.7) | Sin cambios |
| Entrega parcial a producción (UC-WH-F02) | FUTURE | Sin cambios |
| Registrar despacho (UC-LOG-F01) | FUTURE | **Ya no parte de cero**: existen `des` y el estado `Despachado` (COD-02) |
| **Gestionar servicios externos** | **FUTURE nuevo** | Puesto real (Analista de Servicios) con **cero** huella. Galvanizado y pintado externos son procesos de ruta, pero la tercerización no está modelada |
| **Compras** | **BUSINESS ONLY / TBD** | Puesto real, en otra área, y el sistema ya toca tres de sus estados sin reconocerlo como dominio |

**Se propone un caso FUTURE nuevo:** `UC-LOG-F02 Gestionar servicios externos`
— justificado por un puesto real dedicado y por dos procesos de ruta
(`gal`, `pin`) que suelen tercerizarse. **No se propone** ningún caso de
Compras: pertenece a otra área y no hay decisión de alcance.

---

## 7. CALIDAD ANALYSIS

**Novedad organizacional:** Calidad es un área **real y dotada con tres
personas** — responsable, Inspector de Calidad y Asistente de Calidad. Antes
sólo se sabía que existía el rol `calidad` en el seed.

**Qué cambia:**

1. **Sube la prioridad relativa, no el estado.** Sigue siendo **FUTURE**: cero
   endpoints, cero servicios, cero tablas, cero pantallas. Un área dotada no
   convierte en CURRENT lo que el software no implementa.
2. **Deja de ser hipotético.** Antes se podía dudar de si el MES necesitaba
   Calidad; con un área de tres personas, la única duda razonable es *cuándo* y
   *con qué forma*.
3. **El anclaje técnico ya existe** (COD-01): `lib` = Liberación, proceso 4 de
   8, presente en ambas rutas sembradas, y `COMING_MODULES` declara que el
   módulo de Calidad depende de «Liberación por proceso». **Esto corrige la
   primera pasada, que dio TBD-11 por carente de toda evidencia.**
4. **La estructura de tres puestos encaja con la separación de permisos que ya
   existe** — y conviene no sobre-modelarla:

| Puesto | Permiso sembrado | Casos previstos |
|---|---|---|
| Responsable de Calidad | `quality.release` | UC-QA-F04 Liberar · UC-QA-F05 Devolver |
| Inspector de Calidad | `quality.inspect` | UC-QA-F01 Consultar cola · UC-QA-F02 Registrar inspección · UC-QA-F03 No conformidad |
| Asistente de Calidad | `quality.view`, `quality.documents.upload` | Consulta y soporte documental — **no amerita actor propio** |

**Recomendación de modelado:** conservar **dos** actores en el diagrama de
Calidad —Inspector y Responsable— tal como ya están. **No añadir** al Asistente
de Calidad: no tiene ningún caso de uso propio y sólo añadiría una burbuja.
Registrarlo en la matriz como actor de negocio.

**Lo que sigue igual:** UC-QA-F01..F05 siguen FUTURE; UC-QA-F05 conserva su
advertencia de no implementar antes de decidir la regla de retrabajo; TBD-11
sigue abierto, ahora con evidencia parcial a favor de la opción «durante».

---

## 8. PERSONAL OPERATIVO ANALYSIS

**Pregunta:** ¿un actor general con especializaciones (A), o sólo «Personal
Operativo» (B)?

**Respuesta: opción B**, y la decide la evidencia, no la preferencia.

**Evidencia de código (COD-03):** `personal_produccion` tiene `id`, `nombre`,
`nombre_clave`, `activo` y dos marcas de tiempo. **No hay campo de cargo,
especialidad ni categoría.** El sistema es estructuralmente incapaz de
distinguir un Soldador de un Operario o un Ayudante. Modelar tres actores
representaría una distinción que el software no puede hacer.

**Evidencia organizacional (ORG-11):** la propia empresa los dibuja como
**cajas de grupo sin nombres**, repetidas idénticas bajo Producción y bajo
Línea Grating. Los trata como categorías, no como individuos.

**Evidencia de casos de uso:** los tres harían exactamente lo mismo —consultar
trabajo asignado, ejecutarlo, registrar avance, reportar incidencia. Cero casos
diferenciados. Especializar actores cuyos casos coinciden al 100 % es
precisamente el sobre-detalle que el modelado debe evitar.

**Único matiz que merece registro:** existe **un** vínculo real entre
especialidad y sistema, y **no pasa por el actor**: `sol` = Soldadura es un
proceso de la ruta con peso 28 —el más alto de los nueve—. La especialidad del
organigrama se refleja en TSM Core como **proceso de fabricación**, no como
categoría de persona. Ésa es la forma correcta de conectarlas y es la que ya
usa el sistema.

**Veredicto:** mantener **`Operario` / `Personal Operativo`** como actor único
en `use-cases-production-future.md`. **Sin cambios en los diagramas.**
Registrar Soldador/Operario/Ayudante en la matriz como categorías
organizacionales, con la nota de que representarlas exigiría un cambio de
esquema en `personal_produccion` que hoy nadie ha pedido.

Sigue vigente **TBD-14**: el rol `produccion_planta` es íntegramente de
lectura, así que el obstáculo del operario continúa siendo estructural.

---

## 9. GRATING ANALYSIS

**Pregunta:** ¿casos de uso propios, especialización, o sólo estructura?

**Evidencia organizacional (ORG-10):** «Operaciones Línea Grating» es una
unidad **paralela a Producción**, no subordinada, con jefatura propia, **Asesor
Comercial propio**, Asistente de Producción propio y su propia dotación de
Soldadores/Operarios/Ayudantes. Es más que un grupo de operarios: es una
unidad de negocio semi-autónoma con su propia punta comercial.

**Evidencia de código: cero.** «grating» no aparece ni una vez en el
repositorio. No hay línea de producto, ni unidad de negocio, ni site
especializado, ni ruta específica. Las dos rutas sembradas son `GALVANIZADO` y
`PINTADO`, ambas genéricas.

**Veredicto:** por ahora, **estructura organizacional únicamente.** Los casos
de uso de Grating son **los mismos** que los de Producción: sus operarios
ejecutarían UC-PROD-F02..F06, su Asistente de Producción consultaría las mismas
pantallas.

**No se crea ningún módulo, actor ni caso de uso de Grating.** Sería inventar
software a partir de una caja del organigrama — exactamente lo prohibido.

**Lo que sí conviene registrar como pregunta abierta**, porque sí tendría
consecuencia de diseño si la respuesta es afirmativa:

- ¿Las OT de Grating se distinguen hoy de alguna forma (por `site`, por cliente,
  por código)?
- ¿Necesitan rutas de fabricación propias? Sería `UC-PROD-F07` aplicado, no un
  módulo nuevo.
- ¿Su Asesor Comercial necesita ver sólo *sus* OT? Eso sería **segmentación de
  datos por unidad**, que TSM Core **no tiene en absoluto** — hoy todo usuario
  con `ot.view` ve todas las OT.

La tercera es la única con potencial de cambiar la arquitectura, y por eso se
registra. → **TBD-20**

---

## 10. COMERCIAL — reevaluación

**Novedad organizacional:** Comercial tiene tres puestos confirmados —Gerencia
Comercial, Coordinación Comercial, Asistencia Comercial— más un **cuarto**
fuera del área: el Asesor Comercial de Línea Grating.

**Qué cambia:** nada en el estado, algo en la lectura.

| Puesto | Actor CURRENT | Nota |
|---|---|---|
| Gerencia Comercial | **Sí**, sólo consulta | Rol `comercial`. La ocupa la misma persona que la Gerencia General (ORG-05) |
| Coordinación Comercial | **No** | Sin `messages.write`. Sigue siendo el TBD-10 de la primera pasada, **ahora confirmado como puesto real y ocupado** |
| Asistencia Comercial | **No** | Sin caso de uso propio; actor de negocio |
| Asesor Comercial (Grating) | **No** | Ver §9 — su necesidad real sería segmentación por unidad, no CRM |

**TBD-10 se refuerza pero no se resuelve.** El organigrama confirma que la
Coordinadora Comercial existe y tiene dedicación específica a coordinación;
no dice si esa coordinación debe ocurrir dentro de TSM Core. La decisión
mínima sigue siendo la misma: exponer en React el hilo de mensajes por OT que
ya existe y conceder `messages.write` al rol `comercial`.

**No se propone CRM.** Sigue sin haber una sola línea de evidencia.
`COMING_MODULES` describe el módulo Comercial como **«consulta ejecutiva
orientada al cliente»** con dependencia de un **portal externo** — es decir,
lectura publicada hacia el cliente, no gestión comercial. Eso encaja con los
permisos huérfanos `client_portal.*` y **refuerza** la conclusión anterior.

---

## 11. CONTABILIDAD / TESORERÍA / RRHH — clasificación

| Área | Puestos | Huella en TSM Core | Clasificación |
|---|---|---|---|
| Contabilidad | Jefatura + Asistente Contable | **cero** | **BUSINESS ONLY** (facturación/cobranza: TBD-12) |
| Tesorería | Jefatura + Asistente | **cero** | **BUSINESS ONLY** — área nueva, no estaba en el Word |
| RRHH | Responsable + Asistente | **cero** | **BUSINESS ONLY** |

**Sin cambios respecto de la primera pasada.** Que el organigrama confirme su
existencia **no** las acerca al MES: confirma que son áreas reales, no que
deban interactuar con TSM Core.

**Distinción que hay que seguir repitiendo:** el rol `administracion` de TSM
Core (9 permisos de sólo lectura sobre OT, dashboard, almacén y reportes) **no
corresponde a ninguna de estas tres áreas**. Y ahora, además, se sabe que la
Gerencia de Administración y Finanzas —la única caja que podría reclamarlo—
está **vacante** (ORG-06). El rol `administracion` sigue sin dueño
organizacional claro. → refuerza **TBD-15**

---

## 12. RESIDENTE DE OBRA ANALYSIS

**Pregunta:** ¿pertenece al flujo MES —ejecución, seguimiento, proyectos/obra—
o está fuera del alcance actual?

**Evidencia organizacional:** puesto real bajo Producción, al mismo nivel que
PCP y Coordinador de Taller.

**Evidencia de código: cero.** «residente» y «obra» no aparecen. Y algo más
revelador: **TSM Core no modela obra ni montaje en absoluto.** Las nueve etapas
de ruta terminan en `des` (Despacho). No hay etapa de montaje, instalación ni
obra en sitio. El sistema modela **fabricación en taller y su salida**, no lo
que ocurre después.

**Veredicto:** el Residente de Obra opera **aguas abajo de donde termina el
modelo de TSM Core**. Su trabajo empieza donde la ruta de fabricación acaba.

| Dimensión | Clasificación |
|---|---|
| Actor de negocio | **SÍ** |
| Actor de sistema CURRENT | **Consulta, si se le asigna un rol** — con `produccion_planta` o `gerencia` vería el avance de fabricación de las OT de su obra, que es información legítimamente útil para él |
| Actor FUTURE de casos de ejecución | **NO** — no ejecuta procesos de la ruta |
| Dominio de obra/montaje en el MES | **FUERA DE ALCANCE**, salvo decisión explícita |

**Recomendación:** clasificarlo como **consumidor de consulta**, no como actor
de ejecución. **No crear** ningún caso de uso de obra, montaje o proyecto: sería
extender el MES a un dominio nuevo a partir del nombre de un puesto.

El campo `site` de las OT es lo más cercano a una noción de obra que existe.
Si en el futuro se quisiera dar seguimiento por obra, el camino sería explotar
`site`, no crear un dominio de proyectos. → **TBD-18**

---

## 13. ACTORES NUEVOS DETECTADOS

Puestos que el organigrama revela y el modelo anterior no nombraba:

| Puesto | Clasificación | ¿Cambia algún diagrama? |
|---|---|---|
| PCP | Actor de negocio · sistema CURRENT heredado · FUTURE de UC-PLA-F01 | No — sustituye a «Jefe de Planeamiento» en la matriz |
| Coordinador de Taller | Actor de negocio · sistema CURRENT vía rol de Producción | No — sustituye a «Supervisor de Planta» en la matriz |
| Residente de Obra | Actor de negocio · consulta CURRENT si se le asigna rol | No |
| Asistente de Producción (×2) | Actor de negocio · consulta CURRENT | No |
| Analista de Compras | **BUSINESS ONLY**, aunque el sistema toque 3 de sus estados | No |
| Analista de Servicios | **BUSINESS ONLY** hoy · FUTURE de UC-LOG-F02 | No |
| Auxiliar Logístico | BUSINESS ONLY | No |
| Encargado de Almacén | **Precisa** a «Jefe de Almacén» — mismo actor de sistema | No |
| Almacenero · Despacho · Transportista | Actores de negocio; **hoy sin permiso** para su propio tramo (§6) | No |
| Modelador (Ingeniería) | BUSINESS ONLY | No |
| Costos (Ingeniería) | BUSINESS ONLY | No |
| Jefatura y Asistente de Tesorería | BUSINESS ONLY | No |
| Asistente de Calidad | Actor de negocio; **sin caso propio** | No |
| Asesor Comercial (Grating) | Actor de negocio | No |
| Asistente Comercial | Actor de negocio | No |
| **Administrador de TSM Core** | **Actor de sistema sin dueño organizacional** | No — pero es el hallazgo ORG-01 |

**Ningún actor nuevo entra a ningún diagrama.** Todos son o bien precisiones de
nombre sobre actores ya modelados, o bien BUSINESS ONLY.

---

## 14. Actores que cambian

### CURRENT que cambian

| Actor | Cambio | Alcance |
|---|---|---|
| Almacén | Se precisa como **Encargado de Almacén + Almacenero**, y se documenta que está **dentro de Logística**, no a su lado | Matriz. El actor de sistema no cambia |
| Logística | Se documenta que **posee** Almacén, Despacho y Transporte, y que **no puede** cambiar estados de suministro | Matriz + nota en el diagrama de Almacén |
| Planeamiento | Se sustituye «Jefe de Planeamiento» por **PCP**, y se documenta que **no es un área** | Matriz |
| Producción | «Supervisor de Planta» → **Coordinador de Taller** (nombre verificado, equivalencia no confirmada) | Matriz |
| Comercial | Se confirman tres puestos + uno en Grating | Matriz |
| Administrador del Sistema | **Sin dueño organizacional** | Matriz + ACTORS_AND_ROLES |

### FUTURE que cambian

| Actor | Cambio |
|---|---|
| Inspector de Calidad · Responsable de Calidad | **Confirmados como puestos reales y dotados.** Sube la prioridad; el estado sigue FUTURE. Se añade el Asistente de Calidad como actor de negocio sin caso propio |
| Operario | **Confirmado como categoría, no como individuo.** Se ratifica el actor único (§8) |
| PCP | **Nuevo** actor previsto de UC-PLA-F01, en lugar de «Jefe de Planeamiento» |
| Analista de Servicios | **Nuevo** actor previsto de UC-LOG-F02 (caso propuesto en §6) |

### BUSINESS ONLY (confirmados o nuevos)

Contabilidad (jefatura + asistente) · **Tesorería (jefatura + asistente)** ·
RRHH (responsable + asistente) · Analista de Compras · Auxiliar Logístico ·
Modelador · Costos de Ingeniería · Asistente Comercial · Asesor Comercial de
Grating · Asistente de Calidad · Gerencia de Administración y Finanzas
(vacante) · Cliente.

### Posibles actores duplicados

| Duplicación | Estado |
|---|---|
| Coordinador de Producción ≡ Supervisor de Planta ≡ **Coordinador de Taller** | **Probable**, no confirmada → TBD-17 |
| Jefe de Almacén ≡ **Encargado de Almacén** | **Confirmada** — mismo puesto, nombres distintos en Word y organigrama |
| Asistente de Almacén ≡ **Almacenero** | **Probable** — el Word decía «Asistente», el organigrama «Almacenero» |
| Jefe de Planeamiento ≡ **PCP** | **Probable**, con la diferencia de que no es jefatura de área → TBD-16 |
| Jefe de Costos y Presupuestos ≡ jefatura de Costos y Presupuestos | Confirmada; el «Analista de Presupuestos» del Word **no existe** |
| Gerencia General ≡ jefatura Comercial | **Confirmada** — misma persona (ORG-05) |
| Jefatura de Logística ≡ Analista de Compras | **Confirmada** — misma persona, dos áreas (ORG-05) |
| `gerencia` ≡ `administracion` (roles del sistema) | Sigue abierta desde la primera pasada → TBD-15 |

---

## 15. Cambios recomendados a los casos de uso

**Ningún caso CURRENT cambia de estado. Ningún diagrama se rehace.**

| # | Cambio | Tipo |
|---|---|---|
| 1 | **Añadir `UC-LOG-F02 Gestionar servicios externos`** (FUTURE) | Caso nuevo |
| 2 | **Reinterpretar UC-WH-02**: cubre Compras + Almacén + Despacho bajo un permiso; añadir la nota de que Logística no puede ejecutar su propio tramo | Nota, no cambio de estado |
| 3 | **Corregir la evidencia de TBD-11**: `lib` = Liberación existe como proceso 4 de 8 y sugiere inspección *durante* | **Corrección** de la primera pasada |
| 4 | **Anclar el módulo de Calidad a `lib`** en lugar de a un anclaje por inventar | Precisión de diseño |
| 5 | **UC-LOG-F01 ya no parte de cero**: existen `des` y el estado `Despachado` | Precisión |
| 6 | **Actor de UC-PLA-F01: PCP**, no «Jefe de Planeamiento» | Renombrado |
| 7 | **Ratificar `Operario` como actor único** por imposibilidad de esquema (COD-03) | Confirmación |
| 8 | **No crear nada de Grating** | Confirmación |
| 9 | **Residente de Obra: consumidor de consulta**, no actor de ejecución | Clasificación |
| 10 | **Registrar INC-09** (`COMING_MODULES` es código muerto) | Incoherencia nueva |
| 11 | **Registrar ORG-01** (el rol administrador no tiene dueño organizacional) | Hallazgo nuevo |
| 12 | **Añadir TBD-16 a TBD-21** | Decisiones nuevas |

### Nuevo caso propuesto

**UC-LOG-F02 — Gestionar servicios externos**
- **Estado:** FUTURE. **Actor previsto:** Analista de Servicios (Logística).
- **Objetivo:** controlar los procesos tercerizados de una OT —galvanizado,
  pintura externa y otros— desde su envío hasta su retorno conforme.
- **Evidencia a favor:** puesto real y dedicado en el organigrama; `gal` y
  `pin` ya son procesos de ruta con peso; el flujo macro de negocio los nombra
  explícitamente.
- **Evidencia en contra de construirlo ya:** cero huella en el repositorio;
  ninguna tabla, servicio ni permiso. `logistics.*` existe pero apunta a
  despachos, no a servicios.
- **Advertencia:** un proceso tercerizado tiene salida y retorno físico de
  material, lo que lo acerca más a Almacén que a Producción. **Decidir el
  modelo antes de escribir nada.**

---

## 16. Incoherencia nueva

| ID | Incoherencia | Evidencia | Gravedad |
|---|---|---|---|
| **INC-09** | `COMING_MODULES` (5 módulos con descripción y dependencias) está definido y **no se referencia desde ninguna otra línea del repositorio**. Es un resto del frontend Jinja retirado que documenta intención de producto en un lugar donde nadie la busca. | `backend/controllers/mes_controller.py:31`, sin más coincidencias | Baja técnicamente · **Media documentalmente** — su contenido debería vivir en `docs/`, no en un diccionario muerto |

---

## 17. Contradicciones organigrama ↔ código (documentadas, no resueltas)

| # | Organigrama dice | Código dice | Registro |
|---|---|---|---|
| 1 | Planeamiento no es un área; PCP está dentro de Producción | Rol `planeamiento` de primer nivel con 3 permisos propios | TBD-16 |
| 2 | Almacén está dentro de Logística | `almacen` y `logistica` son roles hermanos | TBD-19 |
| 3 | Compras pertenece a Costos y Presupuestos | 3 de los 7 estados de suministro son de compra, bajo el permiso de Almacén | TBD-19 |
| 4 | Despacho es un puesto de Logística | `logistica` no tiene `warehouse.movements.create`; `des` es además un proceso de ruta | TBD-19 |
| 5 | No existe área de Sistemas/TI | Existe el rol `administrador_sistema`, el único con mutación de usuarios | TBD-21 |
| 6 | Existe «Coordinador de Taller»; no existe «Supervisor de Planta» | Sólo `produccion_oficina` y `produccion_planta` | TBD-17 |
| 7 | Línea Grating es una unidad paralela con comercial propio | Cero coincidencias; ninguna segmentación de datos por unidad | TBD-20 |
| 8 | Soldador, Operario y Ayudante son categorías distintas | `personal_produccion` no tiene campo de cargo | Resuelto: actor único (§8) |

**Ninguna se resuelve inventando.** Todas quedan como decisión del propietario
del producto.

---

## 18. VERDICT

**El organigrama no invalida ninguna conclusión de la primera pasada.**
Confirma la mayoría, precisa nombres y añade tres cosas que sí importan:

1. **Nadie es dueño de la administración de TSM Core** (ORG-01). Es lo primero
   que hay que resolver antes de un despliegue de producción, y no es un
   problema de software.
2. **El circuito de abastecimiento está mal repartido respecto de la
   organización** (§6): un solo permiso cubre tres responsabilidades que
   pertenecen a tres puestos en dos departamentos, y el departamento que las
   posee organizacionalmente no tiene ese permiso.
3. **Calidad tiene un anclaje técnico que ya existe** (COD-01): `lib` =
   Liberación. Esto **corrige** la afirmación de la primera pasada de que no
   había evidencia alguna para TBD-11.

Todo lo demás son precisiones de nomenclatura y confirmaciones. **Ningún caso
CURRENT cambia de estado, ningún diagrama se rehace, y no se crea ni un módulo
a partir de una caja del organigrama** — salvo un caso FUTURE propuesto
(UC-LOG-F02 Gestionar servicios externos) que se apoya en un puesto dedicado
real y en dos procesos de ruta ya sembrados.
