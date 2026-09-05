# TSM Core — Arquitectura de integración documental (Google Drive)

> **Evaluación 2026-09-05:** conviene guardar `drive_folder_id` estable en la OT
> y tratar nombre/URL como metadatos, con validación de carpeta y acceso al
> vincular. Backfill sólo desde coincidencias verificadas, nunca búsqueda
> ambigua por nombre; sin ID confirmado mostrar “sin vincular”, no crear
> carpetas duplicadas. El renombrado no debe romper referencias. Esta entrega
> NO añade columna, no aplica backfill y no consulta/modifica Drive. Para la
> implementación hace falta decidir quién vincula y cuál es la carpeta oficial;
> creación/permisos de estructura y automatización financiera siguen fuera del
> alcance. No se registra ni automatiza `07. TESORERIA Y FACTURACION`.

> Status: CONCEPTUAL DESIGN · 2026-09-04 · **No se implementa nada**
> Fuente de verdad: [`SOURCE_OF_TRUTH.md`](SOURCE_OF_TRUTH.md) ·
> Alcance: [`../product/MES_SCOPE.md`](../product/MES_SCOPE.md)

## 1. Principio

```
TSM CORE      = verdad OPERATIVA    (estado, avance, quién, cuándo, conformidad)
GOOGLE DRIVE  = verdad DOCUMENTAL   (el archivo, sus versiones, su permiso)
```

**TSM Core nunca almacena bytes.** Guarda referencias y estado. Drive nunca
sabe si un proceso está completo.

---

## 2. Punto de partida: la integración **ya existe** y es más frágil de lo que parece

Hallazgo verificado en código, no supuesto:

| Componente | Estado |
|---|---|
| Cuenta de servicio de Drive | ✅ `get_drive_service()` con credenciales |
| Resolución de la carpeta de la OT | ⚠️ **por nombre**, dentro de una raíz anual configurable |
| Convención de nombre esperada | `OT_<código>` — p. ej. `OT_2026-096` |
| Referencias a archivos | ✅ `documentos_seguimiento.drive_file_id` + `drive_folder_id` |
| Referencias a fotos | ✅ `fotos_seguimiento.drive_file_id`, `UNIQUE(ot_id, drive_file_id)` |
| **ID de carpeta de la OT** | ❌ **no se almacena** |
| Categorías documentales | ⚠️ **2**: `planos`, `otros`, con `UNIQUE(ot_id, categoria)` |

> El patrón de integración **ya está probado en producción** a escala pequeña.
> Lo que falta no es la técnica: es el anclaje estable y la generalización.

---

## 3. Riesgo inmediato: colisión de convenciones de nombre

| | Convención |
|---|---|
| **TSM Core espera** | `OT_2026-096` |
| **El negocio propone** | `OT-2026-109 - Metales del Sur SAC - Estructura Nave Industrial` |

Difieren en el separador (`_` vs `-`) y en el sufijo (cliente + descripción).
**No hay compatibilidad posible por normalización.**

### Impacto si el nuevo Drive se despliega antes que el cambio

| Función | Resultado |
|---|---|
| Reporte fotográfico (CURRENT) | `get_ot_drive_folder` → `(None, None)` → galería vacía |
| Documentos de seguimiento (legacy) | Ídem |

Y el reporte fotográfico produce **«Registro Fotográfico de Avance»**, uno de
los 21 documentos obligatorios del dossier. El fallo no sería cosmético.

### Mitigación

**Almacenar `drive_folder_id` en `catalogo_ot` y resolver por ID.** Un ID de
Drive sobrevive a renombrados, movimientos y cambios de convención. Un nombre
no.

Coste: una columna, un backfill, un cambio en el punto de resolución.
**Es el cambio de mejor relación valor/coste de todo el modelo.**

---

## 4. Ciclo de vida propuesto

```mermaid
sequenceDiagram
    autonumber
    participant C as Comercial
    participant HM as Hoja maestra / ERP
    participant GAS as Apps Script
    participant D as Google Drive
    participant T as TSM Core

    C->>HM: registra la OT (Nº, cliente, descripción)
    HM->>GAS: trigger onEdit
    GAS->>D: crea carpeta raíz + 9 áreas + subcarpetas
    GAS->>D: aplica permisos a los Grupos de Google
    Note over GAS,D: la carpeta 07 se crea con acceso restringido
    GAS-->>T: notifica OT activada + folderId
    T->>T: guarda drive_folder_id en catalogo_ot
    Note over T: TSM Core NO guarda el ID de 07
    T-->>C: la OT queda bajo control operativo
```

**Nota sobre el orden real de hoy:** el paso 1 ocurre en una hoja maestra
externa, **no** en TSM Core. Mientras eso siga así, TSM Core refleja decisiones
tomadas fuera. → TBD-V3-02.

---

## 5. Quién debe crear las carpetas — tres opciones

### Opción 1 — Apps Script mantiene la propiedad *(estado actual propuesto)*

| A favor | En contra |
|---|---|
| Ya diseñado por el negocio y recomendado en su propio manual | La lógica de negocio vive en un script fuera del repositorio |
| Cero trabajo de backend | Sin control de versiones ni pruebas |
| Los permisos por Grupos de Google se aplican de forma nativa | TSM Core se entera tarde, o no se entera |
| Funciona aunque TSM Core esté caído | Dos fuentes de verdad sobre «qué OT existe» |

### Opción 2 — TSM Core llama a la API de Drive directamente

| A favor | En contra |
|---|---|
| Una sola fuente de verdad | Requiere permisos de escritura amplios sobre Drive |
| Versionado y pruebas del código | Gestionar Grupos de Google desde el backend es trabajo real |
| El `folderId` se conoce en el momento de crearlo | Acopla el alta de OT a la disponibilidad de Drive |
| Auditable | Si Drive falla, ¿la OT no se crea? |

### Opción 3 — Híbrida ⭐

**Apps Script sigue creando y permisionando. TSM Core recibe y almacena el
`folderId`.**

```
TSM Core  ──"OT activada"──►  Apps Script  ──crea+permisiona──►  Drive
    ▲                                                              │
    └──────────────── folderId ────────────────────────────────────┘
```

### Recomendación

| Horizonte | Opción | Razón |
|---|---|---|
| **AHORA** | **3 (híbrida)**, y aun así lo primero es sólo **guardar el `folderId`** | Elimina el riesgo de §3 sin tocar el proceso que el negocio ya diseñó. Respeta que Apps Script y Google Groups hacen bien lo suyo |
| **MÁS ADELANTE** | **3, invirtiendo el disparador** | Cuando la OT nazca en TSM Core (TBD-V3-02), sea TSM quien avise al script, no la hoja maestra |
| **Nunca por defecto** | 2 | Sólo si Apps Script se vuelve inmantenible. Gestionar Grupos de Google desde el backend es un dominio entero que no aporta valor de fabricación |

**Punto clave:** incluso la opción mínima —*guardar el `folderId` que ya
existe*— captura la mayor parte del beneficio. No hace falta decidir la
integración completa para eliminar el riesgo.

---

## 6. Qué almacena TSM Core

### Nivel OT

| Campo | Uso |
|---|---|
| `drive_folder_id` | Ancla estable. **Reemplaza la resolución por nombre** |
| `drive_folder_url` *(opcional)* | Enlace directo desde el workspace |
| `drive_provisioned_at` | Saber si el workspace se creó |

### Nivel documento *(generalización de lo que ya existe)*

| Campo | Uso |
|---|---|
| `ot_id` + definición | A qué documento requerido corresponde |
| `drive_file_id` | Referencia estable |
| `estado` | `AUSENTE` · `PRESENTE` |
| `fecha_verificacion`, `verificado_por` | Auditoría |

**No se almacena:** el archivo, su contenido, sus versiones, sus permisos, su
miniatura.

---

## 7. Frontera financiera aplicada

| Regla | Cómo se aplica |
|---|---|
| TSM Core no conoce `07. TESORERIA Y FACTURACION` | No se guarda su ID, ni URL, ni nombre |
| No aparece en completitud | Sus 4 documentos **no se definen** en el catálogo |
| No distorsiona el cálculo | **Ninguno de los 4 es obligatorio** para el dossier según la propia matriz |
| **La frontera se aplica en Drive** | La cuenta de servicio **no debe tener acceso** a `07` |

> Una frontera que depende de que ningún desarrollador escriba el `if`
> equivocado no es una frontera. Se aplica en permisos.

**Sí entra:** `06. ALMACEN Y DESPACHO` (guías de remisión, actas de
conformidad) y `08. CIERRE DE PROYECTO` (dossier, acta, as-built). Son
operativos y contractuales, no financieros.

---

## 8. Alineación de permisos

La matriz de Drive usa **Editor / Lector / Sin acceso** por área, aplicados a
**Grupos de Google**. TSM Core usa 44 permisos granulares por rol.

**No se copian E/L/X a roles de aplicación.** Son dos sistemas de control con
propósitos distintos:

| | Drive | TSM Core |
|---|---|---|
| Controla | acceso al **archivo** | acceso a la **capacidad operativa** |
| Granularidad | carpeta | acción |
| Sujeto | Grupo de Google | rol |

**Lo que sí se toma prestado son los principios** — ver
[`../diagrams/rbac-business-concept.md`](../diagrams/rbac-business-concept.md).

**Alineación mínima recomendada:** si un área es `X` (sin acceso) en Drive,
TSM Core no debería mostrarle enlaces a esa carpeta. Ejemplo verificado:
Producción es `X` en `00. COMERCIAL` y en `07`; el workspace de la OT no debe
ofrecer esos enlaces a Producción.

---

## 9. Completitud del dossier — dónde encaja

| Elemento | Dueño |
|---|---|
| El archivo | **Drive** |
| Saber si existe | **TSM Core** |
| Saber si es obligatorio | **TSM Core** *(catálogo de definiciones)* |
| Compilar el dossier | **Drive + persona** |
| Enviar al cliente | **Fuera del sistema** |

**21 obligatorios de 39.** Excluyendo `07` (0 obligatorios), el catálogo del MES
tendría **35 definiciones, 21 obligatorias**.

**Condición:** no antes de la Fase 5. Un tablero de completitud documental sobre
un sistema que aún no sabe qué se fabricó sería un adorno.

---

## 10. Modos de fallo y respuesta

| Fallo | Respuesta correcta |
|---|---|
| Drive no configurado | Degradar con elegancia — **hoy ya devuelve 503** y el diálogo lo muestra |
| Carpeta no encontrada | Con `folderId` almacenado, deja de ocurrir por renombrado |
| Carpeta movida o renombrada | **Irrelevante** si se resuelve por ID |
| Archivo borrado en Drive | La referencia queda huérfana → estado `AUSENTE`, no error |
| **Drive caído** | **La fabricación continúa.** Ningún módulo operativo depende de Drive |
| Sin permiso sobre la carpeta | Ocultar el enlace, no mostrar un error |

**Regla:** Drive es una dependencia **periférica**. Si su caída detiene la
ejecución de producción, el límite se trazó mal.
