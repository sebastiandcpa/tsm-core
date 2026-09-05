# TSM Core — OT como espacio de trabajo operativo digital

> Status: PRODUCT PROPOSAL + CRITIQUE · 2026-09-04
> Arquitectura de información, **no** diseño visual. No se rediseña CSS.
> Alcance: [`MES_SCOPE.md`](MES_SCOPE.md) ·
> Verdad del dato: [`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md)

## 1. La propuesta recibida

```
OT 2026-0100
├── Overview          ├── Supply
├── Engineering refs   ├── Production
├── Packing List       ├── Quality
├── Components         ├── Dispatch
├── Planning           ├── Reports
                       ├── Documents
                       └── Audit / Traceability
```

**Veredicto: la idea es correcta; la lista de pestañas, no del todo.**
Se acepta el concepto y se corrigen cuatro cosas.

---

## 2. Por qué el concepto es correcto

1. **Coincide con cómo el negocio ya piensa.** La empresa está diseñando un
   Drive donde **cada OT es una carpeta con nueve áreas dentro**. El modelo
   mental «la OT es un espacio de trabajo» ya existe fuera del software.
2. **Coincide con el modelo de datos.** `catalogo_ot` es la raíz de packing
   lists, componentes, avances, asignaciones, sesiones, eventos, movimientos de
   almacén, fotos, documentos y bitácora. La OT **ya es** el agregado.
3. **Coincide con el código actual.** `/production/orders/:id` ya es un
   workspace embrionario: identidad, KPIs, ruta, selector de Packing List y
   matriz componente/proceso en una sola página.
4. **Escala mejor que la alternativa.** Con cientos de OT, navegar por módulo
   («ir a Producción y buscar mi OT») obliga a filtrar en cada módulo. Navegar
   por OT resuelve el 90 % de las consultas reales, que son «¿cómo va la
   2026-0100?».

---

## 3. Las cuatro críticas

### Crítica 1 — La lista propuesta calca las carpetas de Drive

Ocho de las pestañas propuestas se corresponden casi 1:1 con las nueve áreas
del Drive. Eso es una señal de alarma: **si el workspace es un espejo de Drive,
TSM Core se convierte en un visor de Drive**, que es exactamente lo que
`MES_SCOPE.md` §9 prohíbe.

**Las pestañas deben seguir el estado operativo, no la estructura documental.**
Un área es dueña de una carpeta; una pestaña debe responder una pregunta
operativa.

### Crítica 2 — «Packing List» y «Components» no son dos pestañas

Un componente **existe dentro de** un Packing List. Separarlos obliga al
usuario a saltar entre dos pantallas para una sola pregunta («¿qué tengo que
fabricar?»). El workspace de producción actual ya los muestra juntos, con un
selector de PL, y funciona.

**Fusionar en una: `Alcance de fabricación`.**

### Crítica 3 — «Engineering references» no merece pestaña propia

Lo que Producción necesita de Ingeniería es **una sola cosa**: qué revisión de
plano está vigente para fabricar. Eso es una fila de metadato, no una sección.

Los planos de montaje, la memoria de cálculo y el RM/BOM **no los consume la
fabricación** — no pertenecen al workspace operativo.

**Degradar a: una tarjeta de «revisión vigente» dentro de `Alcance de
fabricación`, más el enlace a Drive en `Documentos`.**

### Crítica 4 — Falta la pestaña que más se va a usar

No aparece **`Plan vs. Real`**. La matriz de Drive tiene una subcarpeta
dedicada («Seguimiento de Avance vs Plan — curvas S, informes de desviación»,
fila 8) y es la pregunta que hace toda jefatura. El MES es el único sistema que
puede responderla, porque es el único con avance real.

Se integra dentro de `Planeamiento`, que hoy no tiene nada que mostrar.

---

## 4. Arquitectura de información propuesta

Tres anillos, por **propiedad del dato**, no por área organizacional.

### Anillo 1 — Núcleo operativo (TSM Core es dueño)

| Sección | Pregunta que responde | Estado |
|---|---|---|
| **Resumen** | ¿En qué estado está esta OT y qué la bloquea? | **CURRENT** (parcial) |
| **Alcance de fabricación** | ¿Qué hay que fabricar? *(PL + componentes + revisión vigente)* | **CURRENT** |
| **Producción** | ¿Qué se ha fabricado, quién y cuándo? | **CURRENT** (lectura) → **FASE 1** (ejecución) |
| **Abastecimiento** | ¿Está el material para fabricar? | **CURRENT** |
| **Planeamiento** | ¿Vamos en fecha? *(plan vs. real)* | **FASE 3** |
| **Calidad** | ¿Está conforme y liberado? | **FASE 3** |
| **Despacho** | ¿Está listo para salir? | **FASE 3** |
| **Trazabilidad** | ¿Qué pasó exactamente y quién lo hizo? | **FASE 2** |

### Anillo 2 — Referencia (Drive es dueño, TSM muestra estado)

| Sección | Qué muestra | Estado |
|---|---|---|
| **Documentos** | Enlaces a Drive + **completitud del dossier**. Nunca el archivo | **FASE 5** |
| **Reportes** | Reporte fotográfico y reportes operativos generados | **CURRENT** (parcial) |

### Anillo 3 — Excluido

| Sección | Por qué |
|---|---|
| **Tesorería / Facturación** | Frontera dura. No aparece, no se enlaza, no se cuenta |
| Comercial (contrato, OC, cotización) | Documental puro; vive en Drive `00` |
| Ingeniería (montaje, memoria de cálculo, BOM) | No lo consume la fabricación |

---

## 5. Comparación con la propuesta original

| Propuesto | Resolución |
|---|---|
| Overview | ✅ **Resumen** |
| Engineering references | ⚠️ **Degradado** a tarjeta de revisión vigente (crítica 3) |
| Packing List | 🔀 **Fusionado** en Alcance de fabricación |
| Components | 🔀 **Fusionado** en Alcance de fabricación |
| Planning | ✅ **Planeamiento**, ampliado con plan vs. real (crítica 4) |
| Supply | ✅ **Abastecimiento** |
| Production | ✅ **Producción** |
| Quality | ✅ **Calidad** |
| Dispatch | ✅ **Despacho** |
| Reports | ✅ **Reportes** |
| Documents | ✅ **Documentos**, redefinido como referencias + completitud |
| Audit / Traceability | ✅ **Trazabilidad** |
| — | ➕ Plan vs. real (dentro de Planeamiento) |

**De 12 secciones propuestas a 10**, sin perder ninguna capacidad.

---

## 6. Visibilidad por RBAC

**Regla: no mostrar a todos todas las secciones.** Una sección vacía porque el
usuario no tiene permiso es peor que no mostrarla.

| Sección | Permiso de lectura | Quién la ve hoy |
|---|---|---|
| Resumen | `ot.view` | 9 de 10 roles |
| Alcance de fabricación | `production.view` | Producción, Planeamiento, Calidad |
| Producción | `production.view` | ídem |
| Abastecimiento | `warehouse.view` | Almacén, Logística, Gerencia, Administración, Producción Oficina |
| Planeamiento | `planning.view` | Planeamiento, Gerencia, Administración |
| Calidad | `quality.view` | Calidad, Gerencia |
| Despacho | `logistics.view` | Logística, Gerencia, Administración |
| Trazabilidad | `audit.view` *(hoy sólo el administrador)* | **revisar** — el administrador no tiene `ot.view`, así que no puede llegar a la OT |
| Documentos | `documents.view` | 8 de 10 roles |
| Reportes | `reports.view` | 9 de 10 roles |

> **Incoherencia que este diseño destapa:** `audit.view` pertenece sólo a
> `administrador_sistema`, que **no tiene `ot.view`** y por tanto no puede
> abrir ninguna OT. La pestaña de Trazabilidad sería literalmente inalcanzable
> para su único titular. Se registra como **INC-10**.

---

## 7. Completitud documental — ¿pertenece al MES?

La evidencia de negocio identifica **21 documentos obligatorios** de 39 para el
dossier de cierre, con área dueña y fase.

### Propuesta

```
Ingeniería    4/5   ████████░░
Producción    1/1   ██████████
Calidad       3/4   ███████░░░
Despacho      2/3   ██████░░░░
```

### Modelo mínimo

| Entidad | Contenido | Volumen |
|---|---|---|
| `RequiredDocumentDefinition` | Catálogo: área, carpeta, nombre, fase, obligatorio | ~39 filas, **estático** |
| `OTDocumentReference` | `ot_id` + definición + `drive_file_id` + estado + fecha | ~39 por OT |
| `DocumentStatus` | `AUSENTE` · `PRESENTE` · `VENCIDO` *(TBD)* | enum |

### ¿Se justifica la complejidad? **Sí, con dos condiciones**

**A favor:**

1. **Es una pregunta operativa, no documental.** «¿Puedo cerrar esta OT?» es
   exactamente el tipo de pregunta que un MES debe responder. Hoy sólo se
   responde abriendo Drive y contando carpetas a mano.
2. **Ya existe el precedente en el código.** `documentos_seguimiento` guarda
   `drive_file_id` + `drive_folder_id` + estado por categoría. El patrón está
   probado; sólo hay que generalizarlo de 2 categorías a 39 definiciones.
3. **No requiere almacenar archivos.** Es metadato y estado. Coste bajo.
4. **Cierra el ciclo del dossier**, que es lo que se le entrega al cliente.

**Condiciones:**

1. **Nunca antes de la Fase 5.** Sin ejecución real de producción (Fase 1-2), un
   tablero de completitud documental sería el módulo bonito de un sistema que
   todavía no sabe qué se fabricó.
2. **La carpeta `07` queda excluida del catálogo.** Sus cuatro documentos no se
   definen, no se cuentan y no aparecen. Ninguno es obligatorio para el dossier
   —lo dice la propia matriz—, así que excluirlos **no distorsiona** el cálculo.

**Riesgo principal:** que el estado se calcule por *existencia de archivo en la
carpeta*. Un archivo presente no significa documento válido. Empezar por
`AUSENTE / PRESENTE` y **no inventar** `APROBADO` sin una decisión de negocio
sobre quién aprueba. → TBD-V3-08.

---

## 8. Lo que este workspace deliberadamente NO hace

- **No sube archivos.** Los enlaces abren Drive.
- **No previsualiza documentos genéricos.** Hoy hay previsualización limitada
  para los dos documentos de seguimiento; no se generaliza.
- **No gestiona permisos de Drive.** Los gestionan los Grupos de Google.
- **No muestra información financiera.** Ni un enlace.
- **No sustituye a la vista por módulo.** `/production`, `/warehouse` y
  `/orders` siguen existiendo para el trabajo transversal («todas mis OT
  atrasadas»). El workspace responde «esta OT»; los módulos responden «todas
  las OT».

---

## 9. Camino de migración desde lo que ya existe

`/production/orders/:orderId` **ya es** el 40 % de este workspace. La ruta
recomendada **no** es crear una página nueva:

| Paso | Acción | Fase |
|---|---|---|
| 1 | Renombrar conceptualmente la página a *workspace de la OT* | Fase 1 |
| 2 | Añadir ejecución (sesiones, avance) a la sección Producción | Fase 1 |
| 3 | Añadir Trazabilidad leyendo `eventos_produccion` | Fase 2 |
| 4 | Añadir Calidad y Despacho | Fase 3 |
| 5 | Añadir Planeamiento con plan vs. real | Fase 3 |
| 6 | Añadir Documentos con completitud | Fase 5 |

**Ninguna migración de base de datos es necesaria para los pasos 1–3.** El
esquema V5 ya soporta todo lo que se muestra.

---

## 10. Veredicto

**El modelo OT = espacio de trabajo digital es sólido y debe adoptarse**, con
las cuatro correcciones de §3: no calcar Drive, fusionar PL y componentes,
degradar Ingeniería a referencia, y añadir plan vs. real.

Es coherente con la evidencia de negocio, con el modelo de datos y con el
código existente. Y tiene una propiedad valiosa: **se puede construir de forma
incremental sobre una página que ya existe**, sin un rediseño global y sin
migraciones.
