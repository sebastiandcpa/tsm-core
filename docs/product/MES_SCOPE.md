# TSM Core — Alcance del MES (V3)

## Decisión vigente: Production V1 — 2026-09-05 (segunda misión)

Esta decisión reemplaza cualquier obligación de integrar otros dominios indicada
en las secciones históricas siguientes. V1 incluye OT, alcance/PL, asignación,
sesiones, avances, incidencias/correcciones justificadas, trazabilidad, terminación
manual de producción y cierre manual administrativo de OT. Se conserva el soporte
actual de Almacén, bajo sus propios permisos. Los roles son acumulables.

FUERA DE V1 / FUTURO: Calidad (sin integración operativa ni gates), lifecycle de
Despacho, planificación avanzada, inventario ERP, contabilidad, tesorería y RRHH.
No hay inspecciones, NC, retrabajo ni liberación QA en este flujo. `lib` y `des`
históricos se conservan, pero no cuentan ni condicionan la fabricación V1.
No se amplía Drive. No se requieren esos módulos para completar o cerrar una OT.

La captura mediada por Oficina ya implementada es el flujo V1 confirmado; no se
añade autoservicio del operario ni se infiere identidad Usuario–Personal.
Reglas de cierre: [OT Lifecycle](OT_LIFECYCLE.md).

> **Decisión del propietario — 2026-09-05:** la carga/actualización del alcance
> interno (Packing List) corresponde a Responsable MES / administrador del
> sistema y Producción Oficina. Almacén consume ese alcance para abastecimiento,
> no lo carga. Esto resuelve el cargador del MES, no cambia la propiedad del
> documento de Ingeniería ni define el PL final por embarque. Quitar el menú PL
> no elimina componentes, revisiones ni rutas. Producción, abastecimiento,
> calidad, PCP y despacho son CORE de producto; la activación técnica/aplicabilidad
> de un módulo no significa que todas sus reglas sean gates obligatorios de OT.

> Status: CANONICAL SCOPE · 2026-09-04 · Tercera pasada
> Evidencia: `TSM_Flujo_Macro_Negocio_v1.docx`, `ORGANIGRAMA - TSM SAC.xlsx`,
> `Matriz de Carpetas y Permisos por OT.xlsx` (3 hojas), código fuente actual.
> Documento hermano de nivel superior:
> [`TSM_CORE_PRODUCT_ROADMAP.md`](TSM_CORE_PRODUCT_ROADMAP.md)
>
> **Este documento es la autoridad de alcance.** Si otro documento sugiere
> construir algo que aquí figura como fuera de alcance, gana este documento.

---

## 1. Definición en una frase

> **TSM Core es el sistema que dice la verdad operativa sobre la fabricación
> de una Orden de Trabajo: qué se debe fabricar, en qué estado está, quién lo
> ejecutó, cuándo, con qué calidad y si está listo para salir.**

Todo lo que no sirva para responder esa pregunta no pertenece al MES.

---

## 2. Dominio primario

**Ejecución de fabricación y control operativo por OT.**

La OT es el núcleo. Todo agregado —componentes, rutas, asignaciones, sesiones,
eventos, avance, calidad, suministro, despacho— cuelga de ella y sólo tiene
sentido dentro de ella.

---

## 3. Mapa de alcance por área

Clasificación **por valor de ejecución de fabricación**, no por jerarquía
organizacional. Un área puede ser importantísima para la empresa y aun así ser
externa al MES.

| Área | Clasificación | Razón | Qué aporta / consume en TSM Core |
|---|---|---|---|
| **Producción** | **CORE MES** | Es el dominio primario | Ejecuta rutas, sesiones, eventos, avance físico, evidencia fotográfica |
| **Almacén** | **CORE MES** | El abastecimiento condiciona la fabricación | Estado de suministro por componente, disponibilidad para producción |
| **Calidad** | **CORE MES** | La liberación es un paso de la ruta (`lib`), no un trámite externo | Inspección, no conformidad, liberación, completitud del dossier |
| **Planeamiento / PCP** | **CORE MES** | Sin fechas objetivo y prioridad, el seguimiento no tiene contra qué comparar | Programa, prioriza, define objetivo; consume avance real |
| **Despacho** | **CORE MES** | Cierra el ciclo físico de la OT; `des` ya es proceso de ruta | Preparación y confirmación operativa de salida |
| **Ingeniería** | **MES COLLABORATOR** | Produce el insumo que la fabricación consume, pero no fabrica | Publica revisión de planos y **es dueña del Packing List** (ver §6) |
| **Logística / Servicios externos** | **MES COLLABORATOR** | Galvanizado, arenado y pintura son procesos de ruta tercerizados | Disponibilidad operativa, estado de servicio externo, referencia de certificado |
| **Compras** | **MES COLLABORATOR (mínimo)** | El MES necesita saber *si llegó*, no *cuánto costó* | Sólo estado de disponibilidad. **Nunca** precios, OC ni proveedores |
| **Comercial** | **MES COLLABORATOR (mínimo)** | Activa la OT y consulta estado; nada más | Activación/registro de OT aceptada + consulta de alto nivel |
| **PM / Jefe de Proyecto** | **TBD — ver §7** | Existe en la matriz de Drive, **no existe en el organigrama** | Cierre operativo y dossier, si el puesto se confirma |
| **Gerencia** | **MES COLLABORATOR (lectura)** | Supervisión; no ejecuta | Consulta transversal |
| **Costos y Presupuestos** | **EXTERNAL BUSINESS AREA** | Precede a la fabricación y no la controla | Nada |
| **Contabilidad** | **OUT OF SCOPE** | Financiero | Nada |
| **Tesorería / Facturación** | **OUT OF SCOPE — frontera dura** | Financiero, y el más sensible | **Nada. Ni siquiera una referencia** (§5) |
| **RRHH** | **OUT OF SCOPE** | Gestión de personas ≠ ejecución de fabricación | Nada |
| **Administración** | **OUT OF SCOPE** | Soporte corporativo | Nada |

### Regla de clasificación aplicada

- **CORE MES** — el MES es el sistema de registro. Si el dato no está aquí, no
  existe.
- **MES COLLABORATOR** — el área **entrega o consume** información operativa,
  pero su sistema de registro está fuera. El MES guarda **estado y referencia**,
  no el artefacto ni el detalle.
- **EXTERNAL BUSINESS AREA** — actividad empresarial real, sin interfaz
  operativa con la fabricación.
- **OUT OF SCOPE** — construirlo dentro del MES sería un error de producto.

---

## 4. En alcance / fuera de alcance (lista dura)

### IN SCOPE

Ciclo de vida operativo de la OT · producción · planeamiento/PCP operativo ·
Packing List y componentes · rutas de fabricación y versionado · asignaciones ·
WorkSessions · ProductionEvents · avance físico · trazabilidad · evidencia
fotográfica de producción · abastecimiento operativo · calidad · preparación y
confirmación de despacho · reportes operativos · **referencias** a documentos
de la OT · usuarios y RBAC · dashboards.

### POTENTIALLY FUTURE

Colaboración operativa de Ingeniería · colaboración operativa de Logística ·
activación comercial de la OT · gobierno documental (completitud, no archivos) ·
servicios externos vinculados a fabricación.

### OUT OF SCOPE — no recomendar, no diseñar, no construir

Contabilidad · teneduría de libros · tesorería · facturación · cobranzas ·
nómina · gestión de RRHH · CRM · oportunidades de venta · gestión financiera ·
ERP de compras completo · impuestos.

---

## 5. Frontera financiera — decisión

La estructura de Drive incluye `07. TESORERIA Y FACTURACION` con cuatro
subcarpetas (adelanto, valorizaciones, saldo final, adicionales). La propia
matriz de permisos la marca como **la carpeta más restringida**, sin acceso
para Ingeniería, Logística, Producción, Calidad, Almacén ni Planeamiento.

### Opciones evaluadas

| | Opción | Veredicto |
|---|---|---|
| A | TSM Core ignora completamente la carpeta | Insuficiente por sí sola: «ignorar» es una política, y las políticas se erosionan |
| B | TSM Core sabe que existe pero no puede leerla ni gestionarla | **Rechazada.** Guardar el ID es el primer paso de la pendiente resbaladiza: primero un enlace, luego «mostrar si está facturado», luego estado de cobro |
| C | La carpeta queda **fuera de toda automatización y de todo mapa gestionado por TSM** | **RECOMENDADA** |

### Recomendación: **C, reforzada estructuralmente**

1. TSM Core **no almacena** el ID de `07`, ni su URL, ni su nombre.
2. `07` **no aparece** en ningún mapa de carpetas, en ninguna vista de
   completitud documental y en ningún cálculo de dossier.
3. La cuenta de servicio de Drive de TSM Core **no debe tener acceso** a `07`.
   La frontera se aplica en **permisos de Drive**, no en código de la
   aplicación. Una frontera que depende de que nadie escriba el `if` equivocado
   no es una frontera.
4. `08. CIERRE DE PROYECTO` **sí** es visible: es dossier de calidad y acta de
   cierre, no financiero.
5. Las **guías de despacho** (`06`) son operativas, no financieras, y sí entran.

> **La distinción no es «documento del cliente sí / no».** Es: *¿el documento
> describe la fabricación o describe el dinero?* Guía de remisión: fabricación.
> Factura por esa misma remisión: dinero.

---

## 6. Contradicción de alcance detectada: el Packing List

**Evidencia de negocio:** en la matriz de Drive, el Packing List es fila 13,
área dueña **INGENIERÍA**, carpeta `02. INGENIERIA`, fase
«Ingeniería-Despacho», **obligatorio para el dossier**.

**Evidencia de código:** en TSM Core, todo el Packing List
(`POST /api/produccion/importar`, CRUD de contenedores, revisiones) está bajo
`production.edit`, permiso que sólo tiene `produccion_oficina`. Ingeniería **no
tiene ningún permiso** sobre el Packing List; ni siquiera existe rol de
Ingeniería en el catálogo RBAC.

**Además hay dos Packing Lists distintos en el negocio:**

| | Dueño | Carpeta | Fase | Contenido |
|---|---|---|---|---|
| **PL de Ingeniería** (fila 13) | Ingeniería | `02` | Ingeniería-Despacho | Lista de empaque / **despiece por embarque** |
| **PL de Despacho** (fila 30) | Almacén / Despacho | `06` | Despacho | Packing list **final por guía/embarque** |

TSM Core modela **uno solo**, y lo trata como estructura de fabricación
(componentes a producir), que conceptualmente es más cercano al primero.

**No se resuelve aquí.** → `TBD-V3-03` en
[`PRODUCT_OWNER_DECISIONS_V3.md`](PRODUCT_OWNER_DECISIONS_V3.md).

---

## 7. Contradicción de alcance detectada: PM / Jefe de Proyecto

La matriz de Drive asigna a **PM / Jefe de Proyecto**:

- propiedad de `08. CIERRE DE PROYECTO` (5 subcarpetas, 3 obligatorias);
- **Editor en las nueve carpetas** — el único rol con esa amplitud;
- responsabilidad del cierre, del acta y del envío del dossier al cliente;
- propiedad del proceso de creación de carpetas (paso 4 y 7 del manual).

**El organigrama de la empresa no tiene ese puesto.** Ni PM, ni Jefe de
Proyecto, ni PMO.

Es la segunda vez que aparece un rol sin dueño organizacional: la primera fue
el Administrador de TSM Core (TBD-21). Ambos son roles de gobierno que la
documentación asume y la organización no ha asignado.

→ `TBD-V3-01`.

---

## 8. NON-GOALS — qué NO es TSM Core

Sección deliberadamente explícita para impedir la expansión de alcance por
inercia, por agentes de IA futuros o por lectura literal de la estructura de
Drive.

**TSM Core NO es, y no debe convertirse en:**

| No es | Por qué se aclara |
|---|---|
| Un **ERP** | Es la deriva más probable. Cada área tiene procesos; sólo la fabricación pertenece aquí |
| Un sistema **contable** | `07. TESORERIA` está en la evidencia de negocio y **no** es una invitación |
| Un sistema de **tesorería** | Ídem |
| Un sistema de **facturación** o **cobranza** | Ídem. Adelanto, valorizaciones, saldo y adicionales quedan fuera |
| Un sistema de **nómina** | «Control de Horas Hombre» es control operativo interno, **no** insumo de nómina. Si se construye Tareo, no se conecta a remuneraciones |
| Un **HRIS** | El organigrama es evidencia de modelado, no un requisito de módulo |
| Un **CRM** | Comercial, como máximo, activa una OT y consulta estado |
| Un sistema de **compras**/proveedores | El MES necesita *si llegó*, no *a quién se compró ni a cuánto* |
| Un sistema **tributario** | — |
| **Un gestor documental genérico** | Drive ya lo es. Duplicarlo es el error de arquitectura más caro disponible (§9) |
| Un **gestor de proyectos/obra** | Las rutas terminan en `des`. Montaje y obra están aguas abajo |

### La regla de oro contra la expansión

> Antes de añadir una capacidad, responder: **¿esto cambia lo que sabemos sobre
> la fabricación física de una OT?** Si la respuesta es no, no pertenece al MES,
> por muy útil que sea para la empresa.

---

## 9. Por qué «no duplicar Drive» es una decisión de arquitectura, no de gusto

La estructura propuesta tiene **39 subcarpetas** y **21 documentos
obligatorios** para el dossier de cierre. Construir eso dentro de TSM Core
significaría:

- versionado de archivos, previsualización, control de acceso por carpeta,
  papelera, búsqueda de contenido, cuotas y respaldo;
- reimplementar lo que Drive ya hace, peor;
- convertir el MES en el sistema donde la gente sube archivos, que es
  exactamente donde deja de ser el sistema donde la gente ejecuta fabricación.

**Separación adoptada:**

```
TSM CORE   = verdad OPERATIVA   (estado, avance, quién, cuándo, conformidad)
GOOGLE DRIVE = verdad DOCUMENTAL (el archivo, sus versiones, su permiso)
```

TSM Core guarda **referencias y estado**, nunca el archivo. Detalle en
[`../architecture/SOURCE_OF_TRUTH.md`](../architecture/SOURCE_OF_TRUTH.md) y
[`../architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md`](../architecture/DOCUMENT_INTEGRATION_ARCHITECTURE.md).

---

## 10. Lo que esta pasada NO decide

- No decide si el Packing List cambia de dueño (TBD-V3-03).
- No decide si PM entra al MES (TBD-V3-01).
- No decide cuándo nace la OT en TSM Core (TBD-V3-02).
- No implementa nada. No toca base de datos, Azure, Cloudflare ni Drive.
