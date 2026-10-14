# TSM Core — Decisiones pendientes del propietario del producto (V3)

## Aclaración del propietario — 14 de octubre de 2026

Calidad, planeamiento y almacén se mantienen como bases futuras y no deben
bloquear la operación MES actual. Esto no resuelve por suposición las reglas
futuras de inspección, compensación de entregas o inventario.

El despacho actual será manual para Producción Oficina o administrador del
sistema. Con Packing List activo exige fabricación al 100%; las OT sin PL ni
seguimiento pueden conservar su día de despacho declarado sin fabricar avances
históricos. Se implementa en el [contrato de despacho manual](../api/ORDER_DISPATCH.md).
No se adopta un gate de calidad, almacén o planeamiento ni un cierre automático.
Las propuestas históricas siguientes se leen con esta aclaración vigente.

## Clasificación actualizada — misión 2026-09-05

Jerarquía para esta reconstrucción: evidencia de empresa → decisiones/producto
aceptado → arquitectura/dominio aceptado → comportamiento actual → código →
repositorio histórico. No gana un diagrama viejo frente a una decisión del dueño.

| Clasificación | Decisión / alcance |
|---|---|
| CONFIRMED | MES centrado en OT, no ERP; conservar diseño; cada módulo trabaja su dominio |
| CONFIRMED | Responsable MES/sysadmin y Oficina cargan/actualizan PL interno; Almacén no carga alcance. Resuelve sólo esa parte de V3-03 |
| CONFIRMED | Sólo Responsable MES/sysadmin administra usuarios; cargo empresarial ≠ rol técnico ≠ permiso |
| CONFIRMED | No borrar historia para corregir cantidades/revisiones; reutilizar eventos, movimientos y bitácora |
| STRONGLY INFERRED | Vincular Drive por folderId estable evita ruptura al renombrar; no implica permiso para backfill automático ni creación de carpetas |
| STRONGLY INFERRED | `lib` permite partir de una liberación durante ruta; no decide granularidad de inspección/NC |
| OPEN PRODUCT DECISION | V3-06/TBD-14: operario propio, registro mediado o mixto; identidad explícita Usuario–Personal |
| OPEN PRODUCT DECISION | TBD-11: inspección durante/al final/ambas y conservación del avance en retrabajo |
| OPEN PRODUCT DECISION | TBD-05/07/08/19: compensación de entrega, SUMINISTRO histórico, bloqueo material y responsables por tramo |
| OPEN PRODUCT DECISION | V3-02/07/09 y TBD-01/06/16: alta/cierre OT, despacho parcial/readiness, autoridad y programación |

Se preguntó por modo de captura sin bloquear validaciones independientes; no se
recibió una elección. Conservar permisos de Oficina NO convierte esa política
actual en decisión final de autoservicio. Fases F–I permanecen sin migraciones.

> Status: DECISION REGISTER · 2026-09-04 · Tercera pasada
> Registro previo: [`PRODUCT_DECISIONS_TBD.md`](PRODUCT_DECISIONS_TBD.md)
> (TBD-01…21, que **siguen vigentes**)
>
> Este documento recoge las decisiones surgidas de la evidencia de Drive y del
> modelo objetivo del MES. **Ninguna se resuelve aquí.** Cada una registra
> opciones, evidencia real y qué bloquea.

## Índice por urgencia

| Urgencia | Decisiones | Bloquean |
|---|---|---|
| **Bloquea la Fase 1** | TBD-14 *(previo)*, TBD-V3-06 | La siguiente misión de implementación |
| **Bloquea la Fase 2** | TBD-V3-02, TBD-V3-09, TBD-01, TBD-02 | El ciclo de vida de la OT |
| **Bloquea la Fase 3** | TBD-11 *(previo)*, TBD-V3-07, TBD-19 | Calidad y despacho |
| **Bloquea la Fase 4-5** | TBD-V3-01, TBD-V3-03, TBD-V3-04, TBD-V3-05, TBD-V3-08 | Colaboración y documentos |
| **Riesgo externo** | TBD-V3-05 | Puede romper funciones CURRENT |

---

## TBD-V3-01 — ¿Existe el puesto de PM / Jefe de Proyecto?

**Por qué importa:** la matriz de Drive le asigna **Editor en las nueve
carpetas** —el único rol con esa amplitud—, la propiedad de
`08. CIERRE DE PROYECTO`, la validación de la creación del workspace y la firma
del acta de cierre.

**El organigrama de la empresa no tiene ese puesto.** Ni PM, ni Jefe de
Proyecto, ni PMO.

**Opciones:** (a) el puesto existe de facto y lo ejerce alguien ya listado —
probablemente Producción o Calidad; (b) es un puesto a crear; (c) el rol se
reparte y no hay un dueño único.

**Evidencia:** el manual de creación asigna a PM/PMO los pasos 4 y 7, y
menciona por separado a un «Administrador de Drive / TI» que **tampoco existe
en el organigrama**.

**Bloquea:** el actor de UCT-OT-03 (cierre operativo), la propiedad del dossier
y la Fase 5. **Relacionado con TBD-21** (nadie administra TSM Core): son dos
roles de gobierno que la documentación asume y la organización no ha asignado.

---

## TBD-V3-02 — ¿Cuándo y dónde nace una OT?

**Por qué importa:** determina si TSM Core es el sistema de registro de la OT o
un reflejo de decisiones tomadas fuera.

**Evidencia (contundente):** el manual de creación dice, paso 1: *«Comercial
cierra la venta y registra la OT en el sistema comercial / hoja maestra de OTs»*
y **eso** dispara la creación del workspace de Drive. **Hoy la OT no nace en
TSM Core.** Y aunque los endpoints de alta existen (`POST /catalogo-ot/guardar`),
**ninguna pantalla React los llama**.

**Opciones:**
(a) la OT nace en la hoja maestra y TSM Core la importa;
(b) la OT nace en TSM Core y TSM Core dispara el script de Drive;
(c) nace en la hoja maestra y se activa explícitamente en TSM Core *(dos
momentos distintos)*.

**Recomendación técnica si hay que elegir:** **(c)**. Reconoce la realidad
comercial actual sin renunciar a que el control operativo empiece con un acto
explícito y auditable. Y prepara (b) sin forzarlo ya.

**Bloquea:** UCT-OT-01, UCT-OT-02, la Fase 2, y la matriz de fuente de verdad
del número de OT y del cliente. **Extiende TBD-09.**

---

## TBD-V3-03 — ¿Quién es dueño del Packing List, y cuántos hay?

**Por qué importa:** es la contradicción de propiedad más nítida entre negocio y
código.

**Evidencia de negocio:** matriz de Drive, fila 13 — Packing List, área dueña
**INGENIERÍA**, carpeta `02`, fase «Ingeniería-Despacho», **obligatorio para el
dossier**.

**Evidencia de código:** todo el Packing List está bajo `production.edit`, que
sólo tiene `produccion_oficina`. **No existe rol de Ingeniería** en el catálogo
RBAC.

**Y hay un segundo Packing List:** fila 30 — «Packing List de Despacho»,
dueño **Almacén/Despacho**, carpeta `06`, fase Despacho, «packing list final por
guía/embarque», **también obligatorio**. TSM Core modela **uno solo**.

**Opciones:**
(a) el PL de TSM Core es el de Ingeniería → crear rol Ingeniería y darle
`production.edit` acotado;
(b) el PL de TSM Core es una estructura de fabricación interna, distinta de
ambos documentos → los dos documentos siguen siendo sólo archivos en Drive;
(c) modelar los dos.

**Recomendación técnica si hay que elegir:** **(b) a corto plazo**, porque es lo
que el código ya hace y no obliga a nada; **(a) a medio plazo**, porque el
despiece lo produce Ingeniería y hoy tiene que pedírselo a Producción para
cargarlo.

**Bloquea:** UCT-PL-01, el rol de Ingeniería, la Fase 4.

---

## TBD-V3-04 — ¿Qué carpetas de Drive debe conocer TSM Core?

**Por qué importa:** define la superficie de la integración documental y, con
ella, el riesgo de que TSM Core se convierta en un visor de Drive.

**Opciones:**
(a) sólo la carpeta raíz de la OT *(un enlace)*;
(b) raíz + las carpetas operativas `01`–`06` y `08`;
(c) las 9 áreas menos `07`;
(d) el mapa completo de 39 subcarpetas.

**Evidencia:** hoy TSM Core conoce **dos** carpetas por nombre (`PLANOS`,
`DOCUMENTOS`). La estructura propuesta tiene **39 subcarpetas**.

**Recomendación técnica:** **(a) ahora**, (b) o (c) más adelante. (d) sólo si se
adopta la completitud documental, y aun así como **catálogo de definiciones**,
no como espejo de carpetas.

**En todas las opciones: `07. TESORERIA` queda excluida.**

**Bloquea:** la Fase 5.

---

## TBD-V3-05 — ¿Se cambia la convención de nombre de carpeta, o se ancla por ID? 🔴

**Por qué importa:** es la única decisión con **riesgo de rotura de funciones
que hoy funcionan**.

**Evidencia:**

| | Convención |
|---|---|
| TSM Core busca | `OT_2026-096` |
| El negocio propone | `OT-2026-109 - Metales del Sur SAC - Estructura Nave Industrial` |

**Incompatibles.** Si el nuevo Drive se despliega antes que un cambio en TSM
Core, el **reporte fotográfico** y los **documentos de seguimiento** dejan de
encontrar sus carpetas. El reporte fotográfico produce un documento
**obligatorio del dossier**.

**Opciones:**
(a) el negocio adopta la convención de TSM Core → frágil, ata el proceso al
software;
(b) TSM Core adopta la del negocio → sigue siendo resolución por nombre, se
rompe otra vez al siguiente cambio;
(c) **TSM Core almacena `drive_folder_id`** y deja de resolver por nombre.

**Recomendación técnica: (c), sin dudarlo.** Una columna, un backfill y un
cambio en el punto de resolución. Elimina la clase de fallo completa y es
prerrequisito de cualquier integración documental seria.

**Bloquea:** nada formalmente — y por eso es peligrosa. **Su plazo lo fija un
evento externo**, no el roadmap.

---

## TBD-V3-06 — ¿Puede el operario iniciar su propio trabajo?

**Por qué importa:** **es la decisión que bloquea la siguiente misión de
implementación.** Determina el modelo de captura de la Fase 1.

**Opciones:**
(a) **autoservicio** — el operario abre su sesión desde un terminal de planta;
(b) **mediado** — el supervisor abre y cierra las sesiones del equipo;
(c) **mixto** — el operario inicia y pausa; el supervisor cierra y valida.

**Evidencia:** `produccion_planta` es **íntegramente de lectura**;
`production.edit` sólo lo tiene `produccion_oficina`. **Aunque los endpoints
existieran mañana, el operario no podría llamarlos.** El servicio soporta
cualquiera de las tres opciones sin cambios.

**Implicaciones de cada opción:**

| Opción | Permiso | UI | Fidelidad del dato |
|---|---|---|---|
| (a) | `production.execute` nuevo | terminal de planta | **Alta** — tiempos reales |
| (b) | ninguno nuevo | escritorio del supervisor | Media — tiempos declarados |
| (c) | `production.execute` acotado | ambas | Alta, con validación |

**Recomendación técnica si hay que elegir:** **(c)**. Da tiempos reales sin
quitar control al supervisor, y es el que mejor encaja con que el organigrama
trate a operarios, soldadores y ayudantes como **grupos**, no como individuos
con cuenta.

**Extiende TBD-14. Debe cerrarse antes de empezar la Fase 1.**

---

## TBD-V3-07 — ¿Qué hace que una OT esté lista para despachar?

**Por qué importa:** cierra el ciclo operativo. Es la pregunta con la que
termina el MES.

**Opciones:**
(a) 100 % de avance productivo;
(b) avance + liberación de calidad;
(c) avance + calidad + suministro completo;
(d) declaración manual del responsable.

**Evidencia:** `des` (Despacho) es proceso de ruta con **peso 0**, deliberadamente
**excluido** del cálculo de avance — el diseño ya distingue fabricar de
despachar. `Despachado` es el séptimo estado de suministro. **No existe ningún
cálculo de readiness.**

**Recomendación técnica:** **(b) como estado derivado**, con (d) como
sobreescritura explícita y auditada. (c) es más estricto de lo que la operación
probablemente tolera: exigiría suministro completo incluso para embarques
parciales.

**Complicación conocida:** el negocio despacha **por embarque** («packing list
final por guía/embarque»), así que el readiness puede no ser por OT sino por
embarque. → se relaciona con TBD-V3-03.

**Bloquea:** UCT-DIS-01, la Fase 3.

---

## TBD-V3-08 — ¿Sigue TSM Core la completitud del dossier?

**Por qué importa:** decide si el MES responde «¿puedo cerrar esta OT?».

**Evidencia:** 21 documentos obligatorios de 39, con área dueña y fase, ya
definidos por el negocio. TSM Core ya guarda `drive_file_id` + estado para dos
categorías: **el patrón existe, sólo hay que generalizarlo**.

**Opciones:**
(a) no seguirla — Drive y las personas se encargan;
(b) seguir sólo presencia/ausencia (`AUSENTE`/`PRESENTE`);
(c) seguir presencia + validez/aprobación.

**Recomendación técnica:** **(b), y no antes de la Fase 5.** (c) exige decidir
quién aprueba cada documento, que es una decisión de negocio nueva y sin
evidencia. Un archivo presente no significa documento válido: **no inventar
`APROBADO`.**

**Condición:** excluir `07`. Sus 4 documentos **no son obligatorios** para el
dossier, así que excluirlos no distorsiona el cálculo.

---

## TBD-V3-09 — ¿Quién cierra operativamente la OT, y qué significa?

**Por qué importa:** sin esto la OT nunca sale del control operativo y el
sistema acumula OT vivas indefinidamente.

**Distinción necesaria:** **cierre operativo ≠ cierre de proyecto.** El Drive
tiene `08. CIERRE DE PROYECTO` (dossier, acta, as-built, lecciones aprendidas,
encuesta), propiedad de PM/Calidad. El MES cierra la **fabricación**; el cierre
documental y contractual ocurre después y fuera.

**Opciones:** (a) Producción cierra al terminar la fabricación; (b) Calidad
cierra al liberar; (c) Despacho cierra al confirmar la salida; (d) PM cierra
tras el dossier.

**Evidencia:** `catalogo_ot` ya distingue `COMPLETADA` de `CERRADA` en su
`CHECK`. **El esquema ya anticipó que son dos momentos distintos** — falta
decidir quién ejecuta cada uno.

**Recomendación técnica:** `COMPLETADA` por Despacho al confirmar salida;
`CERRADA` por PM/Calidad tras el dossier. Encaja con el esquema existente y con
el paso 7 del manual (bloquear la carpeta a sólo lectura al cerrar).

**Extiende TBD-06. Bloquea** UCT-OT-03 y la Fase 5.

---

## TBD-V3-10 — ¿Tiene Comercial acceso de sólo lectura al MES?

**Por qué importa:** determina si Comercial es actor CURRENT o sólo de negocio.

**Evidencia:** el rol `comercial` **existe y está sembrado** con 7 permisos de
lectura (`ot.view`, `production.summary.view`, `reports.view/export`,
`documents.view`, `photos.view`, `messages.view`). En la matriz de Drive,
Comercial es `X` (sin acceso) en `03`, `04`, `05` y `07`.

**Tensión:** en TSM Core, Comercial **puede ver** el resumen de producción; en
Drive **no puede entrar** a la carpeta de Producción. No es contradictorio
—resumen operativo ≠ documentos internos— pero conviene decidirlo, no heredarlo.

**Opciones:** (a) sólo estado de alto nivel; (b) acceso de lectura amplio como
hoy; (c) sin acceso, sólo informes exportados.

**Recomendación técnica:** **(a)**, alineando el permiso con la matriz de Drive.
Y **no construir CRM** en ninguna opción.

**Relacionado con TBD-10** (¿la Coordinadora Comercial escribe mensajes en la
OT?), que sigue abierto y se resolvería con **un permiso, no un módulo**.

---

## Resumen para el propietario del producto

**Si sólo puede decidir tres cosas, que sean éstas:**

| # | Decisión | Por qué primero |
|---|---|---|
| 1 | **TBD-V3-06 / TBD-14** — ¿puede el operario iniciar su trabajo? | **Bloquea la Fase 1**, la única fase que cambia lo que TSM Core es |
| 2 | **TBD-V3-05** — anclar Drive por ID | Único riesgo con **plazo externo**; puede romper funciones que hoy sirven |
| 3 | **TBD-V3-02** — ¿dónde nace la OT? | Define si TSM Core es sistema de registro o espejo |

**Decisiones que pueden esperar sin coste:** TBD-V3-04, TBD-V3-08, TBD-V3-10.
Ninguna bloquea nada hasta la Fase 4-5.
