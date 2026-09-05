# TSM Core — Matriz de fuente de verdad

> Status: TARGET MODEL + CURRENT REALITY · 2026-09-04
> Autoridad de alcance: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md)
> Integración documental:
> [`DOCUMENT_INTEGRATION_ARCHITECTURE.md`](DOCUMENT_INTEGRATION_ARCHITECTURE.md)
>
> Para cada concepto: **quién es el dueño del dato**, quién lo referencia, y
> qué pasa hoy. «Dueño» = el sistema donde el dato se crea y se corrige. Los
> demás sistemas guardan copias o referencias, y **pierden** ante el dueño.

## Leyenda

| Marca | Significado |
|---|---|
| **TSM** | TSM Core es el sistema de registro |
| **DRIVE** | Google Drive es el sistema de registro (el archivo y sus versiones) |
| **EXT** | Sistema externo (hoja maestra comercial / ERP / sistema contable) |
| **TBD** | Sin dueño decidido — decisión del propietario del producto |
| *ref* | El sistema guarda una **referencia o estado**, no el dato |

---

## 1. Identidad y ciclo de vida de la OT

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| Número de OT | **EXT → TSM** | **EXT** | El manual de creación de carpetas dice: «Comercial cierra la venta y registra la OT en el sistema comercial / hoja maestra de OTs». **Hoy la OT no nace en TSM Core.** → TBD-V3-02 |
| Cliente | **EXT → TSM** | EXT + TSM (copia) | `catalogo_ot.cliente` existe y se llena por importación/alta legacy |
| Descripción / alcance | EXT → TSM | TSM (copia) | |
| Sede / `site` | **TSM** | TSM | Lo más cercano a «obra» que existe |
| **Estado operativo de la OT** | **TSM** | TSM *(esquema listo, sin uso)* | `estado_operacional` ya tiene CHECK con los 7 estados y campos de cancelación. **La verdad de estado es del MES, sin discusión** |
| Fechas objetivo | **TSM** | TSM (parcial) | `fecha_termino` existe bajo `ot.edit`, no bajo `planning.*` |
| Prioridad | **TSM** | **no existe** | Capacidad de Planeamiento, aún sin modelo |
| OT firmada / contrato / OC del cliente | **DRIVE** | DRIVE | Carpeta `00. COMERCIAL`. TSM **no** los almacena |
| Cotización / propuesta | **DRIVE** | DRIVE | Fuera de alcance del MES |

## 2. Estructura de fabricación

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| Packing List (estructura de componentes a fabricar) | **TSM** | TSM | **Conflicto de propiedad:** la matriz de Drive lo asigna a **Ingeniería**; el código lo pone bajo `production.edit`. → TBD-V3-03 |
| Packing List (archivo Excel de origen) | **DRIVE** | fuera del sistema | Excel ≠ revisión. Regla ya establecida |
| Revisión inmutable de Packing List | **TSM** | TSM *(tablas migradas, sin usar)* | `packing_list_revisions` existe; la importación sigue escribiendo `componentes_ot` directamente |
| Packing List **de Despacho** (por guía/embarque) | **TBD** | **no existe** | Documento distinto, dueño Almacén/Despacho, obligatorio para dossier. → TBD-V3-03 |
| Componente / marca / cantidad / peso | **TSM** | TSM | Identidad operativa del elemento fabricado |
| Ruta de fabricación y su versión | **TSM** | TSM *(servicio completo, cero endpoints)* | `ProductionRouteService` sin superficie HTTP |
| Paso de ruta y peso | **TSM** | TSM | Catálogo canónico de 9 procesos, sembrado |
| Planos de fabricación | **DRIVE** | DRIVE | TSM guarda *ref* (`documentos_seguimiento`, categoría `planos`) |
| **Revisión de plano** | **DRIVE** *(TSM guarda ref + estado)* | DRIVE | Carpeta `02. INGENIERIA / Control de Cambios`. El MES necesita saber **qué revisión está vigente para fabricar**, no guardar el archivo |
| Memoria de cálculo / planos de montaje | **DRIVE** | DRIVE | Fuera del alcance operativo |
| Requerimiento de materiales (RM/BOM) | **DRIVE** | DRIVE | No confundir con componentes de fabricación |

## 3. Ejecución

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| Asignación de personal a proceso | **TSM** | TSM *(servicio sin endpoint)* | |
| WorkSession | **TSM** | TSM *(servicio sin endpoint)* | **Sólo el MES puede saberlo.** No hay otra fuente posible |
| ProductionEvent | **TSM** | TSM *(servicio sin endpoint)* | Con `idempotency_key` único. Registro append-only |
| Avance físico por componente/proceso | **TSM** | TSM | Unique `(componente_id, proceso_id)` a nivel de BD |
| **Horas hombre / Tareo** | **TSM (derivado)** | **no existe** | Carpeta `04. PRODUCCION / Control de Horas Hombre`, **no obligatorio** para el dossier. Debe **derivarse** de WorkSessions, nunca capturarse aparte. **Nunca conectar a nómina** |
| Incidencia de producción | **TSM** | TSM *(servicio sin endpoint)* | La carpeta `04` incluye «No Conformidades de Producción» — Producción, no Calidad |
| Reporte de avance diario/semanal | **TSM (generado)** | parcial | El MES debe generarlo, no almacenarlo como archivo |
| **Evidencia fotográfica de producción** | **DRIVE** *(TSM guarda ref)* | **DRIVE + TSM ref** | `fotos_seguimiento.drive_file_id`. Carpeta `04`, **obligatorio para dossier** — esto eleva el reporte fotográfico de «función útil» a **entregable contractual** |

## 4. Calidad

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| Plan de inspección (ITP) | **DRIVE** | DRIVE | Acordado con el cliente; el MES no lo redacta |
| Resultado de inspección | **TSM** | **no existe** | Evento operativo → pertenece al MES |
| No conformidad | **TSM** | **no existe** | |
| Liberación (`lib`) | **TSM** | TSM *(como paso de ruta, sin acto de calidad)* | `lib` es proceso 4 de 8 con peso 6 |
| Certificados de acero / galvanizado / pernería / servicios | **DRIVE** | DRIVE | Carpeta `03`, dueño **Logística/Compras**, 4 obligatorios. TSM guarda *ref* + estado presente/ausente |
| Dossier de calidad final | **DRIVE** | DRIVE | TSM puede calcular **completitud**, nunca compilar el archivo |
| Planos as-built | **DRIVE** | DRIVE | |

## 5. Suministro y despacho

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| Estado de suministro de un componente | **TSM** | TSM | 7 estados bajo un solo permiso — ver TBD-19 |
| Disponibilidad de material | **TSM** *(estado)* | parcial | El MES necesita *si está*, no cuánto costó |
| Orden de compra a proveedor | **EXT / DRIVE** | DRIVE | **Fuera del MES.** Carpeta `03` |
| Guía de remisión de proveedor (ingreso) | **DRIVE** | DRIVE | TSM puede guardar *ref* |
| Estado de servicio externo (galvanizado/pintura/arenado) | **TSM** *(estado)* | **no existe** | El material sale y vuelve: es estado operativo |
| Certificado de servicio externo | **DRIVE** | DRIVE | *ref* desde TSM |
| Preparación de despacho / readiness | **TSM** | **no existe** | Estado derivable de avance + calidad + suministro |
| **Guía de despacho al cliente** | **DRIVE** *(TSM guarda ref)* | DRIVE | Carpeta `06`, obligatorio. **Operativo, no financiero** |
| Acta de conformidad de entrega | **DRIVE** | DRIVE | Obligatorio |
| Registro fotográfico de despacho | **DRIVE** *(ref)* | DRIVE | |

## 6. Documentos y trazabilidad

| Concepto | Dueño objetivo | Hoy | Nota |
|---|---|---|---|
| El archivo en sí | **DRIVE** | DRIVE | **Siempre. Sin excepción** |
| Versiones del archivo | **DRIVE** | DRIVE | |
| Permiso sobre el archivo | **DRIVE** *(Google Groups)* | DRIVE | Las áreas se gestionan como Grupos de Google |
| Metadato / referencia de documento | **TSM** | TSM *(muy limitado)* | `documentos_seguimiento` admite **2 documentos por OT** (`planos`, `otros`), unique `(ot_id, categoria)`. La estructura de negocio tiene **39 subcarpetas** |
| **ID de carpeta de la OT en Drive** | **TSM** | **no existe** | Hoy se resuelve **por nombre**. Fragilidad crítica → §8 |
| Completitud del dossier | **TSM (calculada)** | **no existe** | 21 documentos obligatorios de 39 |
| Historial de auditoría operativa | **TSM** | TSM *(bitácora + movimientos)* | |

## 7. Financiero — frontera dura

| Concepto | Dueño | Regla |
|---|---|---|
| Factura de adelanto | **EXT / DRIVE `07`** | **TSM Core no lo conoce** |
| Factura de avance / valorización | EXT / DRIVE `07` | ídem |
| Factura final / saldo | EXT / DRIVE `07` | ídem |
| Adicionales de obra | EXT / DRIVE `07` | ídem |
| Estado de cobro | EXT | ídem |
| Costos, presupuesto, precios | EXT | ídem |

> **La frontera se aplica en permisos de Drive, no en código.** La cuenta de
> servicio de TSM Core no debe tener acceso a `07`. Una frontera que depende de
> que nadie escriba el `if` equivocado no es una frontera.

---

## 8. Hallazgo crítico: la resolución de carpeta por nombre está a punto de romperse

**Lo que hace el código hoy** (`reporte_fotografico_controller.py:192-215`):

```
canonical_drive_ot_folder_name(ot_code)  →  "OT_2026-096"
get_ot_drive_folder(...)                 →  busca esa carpeta EXACTA
                                            dentro de la raíz anual configurada
```

**Lo que propone el negocio** (Manual de Creación, §1):

```
[Nº OT] - [Cliente] - [Descripcion corta]
Ejemplo: OT-2026-109 - Metales del Sur SAC - Estructura Nave Industrial
```

**Las dos convenciones son incompatibles.** `OT_2026-096` ≠
`OT-2026-109 - Metales del Sur SAC - ...` — difieren en el separador y en el
sufijo.

### Consecuencia

Si la empresa despliega la estructura de Drive propuesta tal cual, **dos
funciones CURRENT de TSM Core dejan de encontrar sus carpetas**:

| Función | Impacto |
|---|---|
| Reporte fotográfico (UC-RPT-01) | `get_ot_drive_folder` devuelve `(None, None)` → la galería queda vacía |
| Documentos de seguimiento (UC-DOC-01, legacy) | Ídem |

Y el reporte fotográfico produce **un documento obligatorio del dossier**
(fila 21, «Registro Fotográfico de Avance»), así que el fallo no sería
cosmético.

### Recomendación estructural

**Almacenar `drive_folder_id` en `catalogo_ot`** y dejar de resolver por
nombre. Un ID de Drive es estable ante renombrados, movimientos y cambios de
convención; un nombre no lo es.

Es un cambio pequeño con un retorno desproporcionado: elimina de raíz toda una
clase de fallo y es prerrequisito de cualquier integración documental seria.
**Es el candidato más fuerte a «lo mínimo que debe estar estructuralmente
correcto ahora».**

> Esto **no se implementa en esta misión.** Se registra como el primer ítem del
> backlog de integración documental.

---

## 9. Reglas permanentes

1. **El archivo vive en Drive. Siempre.** TSM Core guarda referencia y estado.
2. **El estado operativo vive en TSM Core. Siempre.** Drive no sabe si un
   proceso está completo.
3. **Lo financiero no entra**, ni como referencia.
4. **Ante conflicto, gana el dueño.** Si el nombre del cliente difiere entre la
   hoja maestra y TSM Core, la hoja maestra manda hasta que se decida
   TBD-V3-02.
5. **Un dato copiado es deuda.** Cada copia necesita una regla de
   sincronización; si no la tiene, divergirá.
6. **Referenciar por ID, nunca por nombre.** §8 explica el precio de la
   alternativa.
