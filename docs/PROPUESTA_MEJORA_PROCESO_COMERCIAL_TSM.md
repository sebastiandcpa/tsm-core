# Propuesta de mejora del proceso comercial de Top Solution Metal S.A.C.

**Tema:** coordinación con el cliente para convertir solicitudes en ventas y activar órdenes de trabajo (OT).  
**Enfoque económico:** captar y atender oportunidades, cerrar más cotizaciones rentables y conservar clientes.  
**Carácter del documento:** análisis académico y propuesta; no describe un sistema comercial ya implementado.

> **Cómo leer el trabajo.** El flujo actual se reconstruye únicamente con el PDF y el flujograma proporcionados. Las actividades no detalladas por esas fuentes se señalan como pendientes de validación. El mapa, la solución, el flujo futuro, los prototipos y la base de datos son una propuesta del equipo.

## Información general de la empresa

| Dato | Información proporcionada |
|---|---|
| Razón social | TOP SOLUTION METAL S.A.C. |
| RUC | 20608985167 |
| Tipo | Sociedad Anónima Cerrada |
| Inicio de actividades | 19 de enero de 2022 |
| Actividades declaradas en la ficha entregada | Fabricación de productos metálicos para uso estructural y venta minorista de artículos de ferretería |
| Dirección legal informada | Mz. G, lote 33, Urb. San Remo II etapa, San Martín de Porres, Lima, Perú |
| Condición y domicilio informados | Activo y habido; datos registrales que conviene confirmar antes de una entrega formal |

La empresa fabrica productos metálicos que requieren presupuesto, definición técnica, materiales, fabricación y entrega. En el flujo compartido, Comercial envía la cotización al cliente y, cuando este la aprueba, genera la OT con el alcance de fabricación. Ingeniería, Logística, Producción, Almacén y otras áreas continúan el proceso.

**Proceso elegido para mejorar:** desde que Comercial recibe una oportunidad de venta hasta que registra la aprobación del cliente y activa la OT. La coordinación posterior para informar hitos relevantes al cliente forma parte de la propuesta. El mecanismo de generación de ingresos es: **más solicitudes atendidas → más cotizaciones oportunas → más aceptaciones con margen → más ventas adjudicadas**. La fabricación y la entrega permiten cumplir esas ventas y favorecer la recompra.

**Fuentes:** “Creación de orden de trabajo y flujo de información TSM & TSM_GROUP” y flujograma adjuntos por el usuario; datos generales entregados por el usuario y cotejados con la [ficha pública de la empresa](https://www.universidadperu.com/empresas/top-solution-metal.php). Como contexto de arquitectura, el repositorio del proyecto indica que la cotización y el dato comercial son externos a TSM Core, mientras este conserva la verdad operativa de la OT ([matriz de fuente de verdad](architecture/SOURCE_OF_TRUTH.md), [alcance del MES](product/MES_SCOPE.md)).

## 1. Lista de procesos

La siguiente clasificación organiza las actividades para el mapa; no afirma que la empresa use formalmente estas tres categorías.

| Tipo | Procesos identificados o propuestos | Relación con la venta |
|---|---|---|
| Estratégicos | Dirección general; definición de metas y criterios de rentabilidad comercial **(propuesto)** | Fijar objetivos de ventas y decidir qué ofertas son rentables. |
| Misionales | Atención de solicitudes y cotización; aceptación del cliente; generación de OT; ingeniería; abastecimiento; fabricación; entrega | Transformar una necesidad del cliente en un pedido y en un producto entregado. |
| De apoyo | Costos y presupuestos; logística y compras; almacén; administración y finanzas; gestión de información **(propuesta)** | Calcular costos, disponer de recursos y dar soporte al cumplimiento de la oferta. |

**Detalle del proceso comercial seleccionado:** (1) conocer el requerimiento, (2) preparar costos y alcance, (3) emitir cotización, (4) coordinar dudas o cambios, (5) registrar aceptación, (6) generar la OT y (7) mantener al cliente informado. Las fuentes confirman de forma expresa los pasos 2, 3, 5 y 6; los demás son actividades que la propuesta debe ordenar y cuya práctica actual debe verificarse con Comercial.

## 2. Mapa de procesos

```mermaid
flowchart TB
    N["Necesidad del cliente"] --> C
    subgraph E["Procesos estratégicos"]
      G["Gerencia general"]
      M["Metas y criterios de rentabilidad comercial · propuesto"]
      G --> M
    end
    subgraph V["Procesos misionales: generación de valor"]
      C["Comercial: solicitud, cotización y cierre"] --> OT["Activación de OT"]
      OT --> I["Ingeniería: planos y materiales"]
      I --> P["Producción: fabricación"]
      P --> D["Almacén y despacho: entrega"]
    end
    subgraph A["Procesos de apoyo"]
      CP["Costos y presupuestos"]
      L["Logística y compras"]
      AF["Administración y finanzas"]
    end
    CP -.-> C
    L -.-> I
    L -.-> P
    AF -.-> D
    M -.-> C
    D --> R["Producto entregado y cliente atendido"]
```

Comercial es el punto en el que la demanda puede convertirse en una venta. Ingeniería y Producción cumplen la promesa hecha al cliente; la propuesta hace visible su estado para que Comercial pueda coordinar con información confiable.

## 3. Flujograma As-Is: situación actual documentada

```mermaid
flowchart TD
    A(["Inicio: oportunidad comercial"]) --> B["Comercial prepara presupuesto y cotización"]
    B --> C["Comercial envía cotización al cliente"]
    C --> D{"¿Cliente aprueba?"}
    D -- "Sí" --> E["Comercial genera OT con alcance mediante macro"]
    D -- "No / pide cambios" --> X["El documento no detalla registro ni seguimiento de este caso"]
    E --> F["Ingeniería elabora planos y requerimiento de materiales"]
    F --> G["Logística gestiona compra; Producción solicita servicios"]
    G --> H["Continúa fabricación y posterior entrega"]
    H --> Z(["Fin del tramo analizado"])
```

**Lectura del As-Is.** El PDF afirma que la cotización lleva un presupuesto de materiales, mano de obra y servicios; tras la aprobación del cliente, Comercial crea la OT mediante una macro. El ejemplo de OT contiene cliente, alcance, fechas, cantidad y subórdenes. El material no explica cómo se registra una solicitud inicial, cuántas versiones puede tener la oferta, dónde queda la aceptación, qué seguimiento se hace si el cliente no responde ni cómo recibe Comercial los avances de planta. Por ello, el bloque “no / pide cambios” representa una **laguna documental**, no una afirmación de que la empresa no atiende esos casos.

## 4. Realidad problemática

**Problema central:** para que Comercial pueda generar más ventas rentables necesita ver cada oportunidad desde la solicitud hasta la aceptación y saber cuándo debe actuar. El flujo entregado explica la cotización y la OT, pero no documenta una trazabilidad integral de esa coordinación con el cliente.

| Evidencia disponible | Riesgo para el negocio (hipótesis a comprobar) | Dato que permitiría validarlo |
|---|---|---|
| La OT se genera con una macro después de aprobar la cotización. | Reingreso o revisión manual de datos entre oferta y OT; una diferencia de alcance puede consumir tiempo o margen. | OTs con correcciones de cliente, alcance o precio. |
| El material muestra formularios separados de OT y requerimientos. | Dificultad para encontrar rápidamente la versión comercial aprobada y responder al cliente. | Tiempo empleado en localizar documentos de una venta. |
| No se describe un registro de seguimiento de cotizaciones pendientes. | Oportunidades que tardan en recibir respuesta o no vuelven a contactarse. | Cotizaciones sin siguiente contacto y días desde el último contacto. |
| No se describe una vista comercial del estado de la OT. | Respuestas tardías o imprecisas sobre fecha y avance; menor confianza para compras repetidas. | Consultas de estado, tiempo de respuesta y reclamos. |

**Efecto económico esperado de resolverlo:** más cotizaciones atendidas a tiempo y mayor tasa de cierre; además, menos retrabajo comercial y mejor protección del margen. Es un efecto **esperado**, no una mejora ya medida en Top Solution Metal.

**Línea de base que debe levantarse durante 4 a 8 semanas:** solicitudes recibidas, cotizaciones emitidas, cotizaciones aceptadas, importe adjudicado, margen estimado, tiempo hasta cotizar, tiempo hasta respuesta del cliente y oportunidades sin seguimiento. Sin estos datos no corresponde atribuir una cifra de ventas adicionales al sistema.

## 5. Solución propuesta: sistema de gestión comercial de ventas

Se propone un **módulo comercial separado del sistema de producción**, con integración en el momento en que una oferta aprobada activa la OT. La pantalla principal debe mostrar qué ventas están por cerrar, quién es responsable y cuál es la siguiente acción. El objetivo es que ninguna oportunidad rentable quede sin atención y que cada OT nazca de una oferta aceptada y verificable.

| Capacidad | Acción concreta | Cómo ayuda a ganar dinero |
|---|---|---|
| Registro de oportunidades | Guardar cliente, contacto, producto, cantidad, alcance, fecha requerida, origen y responsable. | Permite atender más solicitudes sin perderlas. |
| Cotización versionada | Calcular materiales, mano de obra y servicios; guardar precio, vigencia y versiones. | Acelera la respuesta y evita ofrecer precios con información desactualizada. |
| Control de rentabilidad | Mostrar costo estimado, precio y margen de contribución estimado; escalar descuentos fuera del criterio definido por la empresa. | Ayuda a cerrar ventas que sí aportan margen. |
| Seguimiento comercial | Registrar llamadas, correos o reuniones; asignar fecha de siguiente contacto y alertar vencimientos. | Aumenta la probabilidad de recuperar cotizaciones pendientes. |
| Aprobación trazable | Adjuntar correo, orden de compra u otra evidencia y vincularla con la versión exacta aceptada. | Evita desacuerdos que retrasan el inicio del pedido. |
| Activación de OT | Transferir cliente, alcance, cantidad y fechas de la cotización aprobada a la OT; usar un identificador único. | Reduce tiempo de preparación y errores que afectan margen y plazo. |
| Estado para Comercial | Mostrar hitos operativos validados por Producción/Almacén y compromisos con el cliente. | Permite responder mejor y favorece recompra, sin que Comercial invente avances. |
| Reportes | Medir embudo, ventas adjudicadas, tiempo de cotización, clientes recurrentes y margen estimado. | Permite priorizar actividades con mayor potencial de ingresos. |

**Reglas esenciales.** No se crea una OT sin aceptación de una versión de cotización. Una versión enviada no se sobreescribe: una corrección crea otra versión. El importe adjudicado no se presenta como ingreso facturado ni como dinero cobrado. La numeración de OT debe conservar el dueño de dato acordado con la empresa y evitar altas duplicadas en TSM Core.

**Indicadores de éxito:**

1. **Tasa de conversión** = cotizaciones aceptadas / cotizaciones enviadas.
2. **Ventas adjudicadas** = suma de importes de cotizaciones aceptadas, separada de facturación y cobro.
3. **Tiempo de respuesta** = horas o días entre solicitud completa y envío de primera cotización.
4. **Cobertura de seguimiento** = cotizaciones pendientes con responsable y próxima acción / cotizaciones pendientes.
5. **Margen de contribución estimado** = (precio de venta sin IGV - costos variables estimados) / precio de venta sin IGV.
6. **Recompra** = clientes con una nueva venta en el periodo / clientes con ventas previas.

Para demostrar la relación con ingresos al profesor, puede usarse este cálculo **sin inventar cifras de la empresa**:  
`ventas adjudicadas adicionales = (cotizaciones posteriores × conversión posterior × ticket posterior) - (cotizaciones iniciales × conversión inicial × ticket inicial)`.  
Después se calcula el margen de contribución adicional y se restan el costo de operar el sistema y otros costos incrementales. La mejora debe medirse comparando periodos equivalentes y revisando también cambios en demanda, precios y capacidad de producción.

## 6. Flujograma To-Be: situación propuesta

```mermaid
flowchart TD
    A(["Cliente solicita producto o servicio"]) --> B["Comercial registra oportunidad y requerimiento"]
    B --> C{"¿Datos completos?"}
    C -- "No" --> C1["Solicitar información faltante al cliente"] --> C
    C -- "Sí" --> D["Costos y Comercial preparan presupuesto y cotización"]
    D --> E{"¿Cumple criterio de margen?"}
    E -- "No" --> E1["Revisar alcance/precio o pedir autorización"] --> D
    E -- "Sí" --> F["Enviar versión de cotización y programar seguimiento"]
    F --> G{"¿Respuesta del cliente?"}
    G -- "Sin respuesta" --> H["Alerta y siguiente contacto"] --> G
    G -- "Solicita cambio" --> I["Crear nueva versión; conservar historial"] --> D
    G -- "Rechaza" --> J["Cerrar oportunidad con motivo"] --> Z(["Fin"])
    G -- "Acepta" --> K["Registrar evidencia y versión aceptada"]
    K --> L["Activar OT sin duplicar datos"]
    L --> M["Ingeniería y Producción reciben alcance aprobado"]
    M --> N["Hitos operativos validados llegan a Comercial"]
    N --> O["Comercial informa al cliente y registra respuesta"]
    O --> P["Entrega y oportunidad de recompra"]
```

El flujo futuro conecta cierre de venta y ejecución. La actualización de hitos es informativa para Comercial: Producción/Almacén siguen siendo responsables de registrar el avance real.

## 7. Prototipos conceptuales de pantallas

Son bocetos de baja fidelidad para discutir funciones, no capturas de un software ya implementado. Los datos mostrados son rótulos ilustrativos; no representan cifras reales.

### Pantalla A: tablero comercial

```text
┌────────────────── GESTIÓN COMERCIAL ──────────────────────────┐
│ Periodo: [seleccionar]       Responsable: [todos]  [+ Nueva] │
├───────────────────────────────────────────────────────────────┤
│ Solicitudes  —   Cotizadas  —   Pendientes  —   Aceptadas     │
│ Ventas adjudicadas: dato del periodo  |  Conversión: dato    │
├───────────────────────────────────────────────────────────────┤
│ PRIORIDAD HOY                                                 │
│ Cliente | Cotización | Importe | Próximo contacto | Acción   │
│ [filas ordenadas por fecha y vencimiento]                     │
├───────────────────────────────────────────────────────────────┤
│ Embudo por etapa        Motivos de rechazo       Recompra     │
└───────────────────────────────────────────────────────────────┘
```

**Decisión que facilita:** a qué cliente llamar hoy y cuánto valor está pendiente de cierre. Un dato no disponible se muestra como “sin datos”, nunca como cero.

### Pantalla B: oportunidad y requerimiento

```text
┌────────────────── NUEVA OPORTUNIDAD ──────────────────────────┐
│ Cliente [buscar/crear]       Contacto [seleccionar]          │
│ Producto o servicio [_______________________________]         │
│ Cantidad [____]             Fecha requerida [__/__/____]     │
│ Alcance técnico [___________________________________]         │
│ Adjuntos [subir o vincular]   Responsable [__________]       │
│ Próximo contacto [__/__/____]                                 │
│ [Guardar borrador]                  [Solicitar presupuesto]  │
└───────────────────────────────────────────────────────────────┘
```

**Decisión que facilita:** verificar que existe información suficiente antes de prometer precio o plazo.

### Pantalla C: cotización y negociación

```text
┌──────────────── COTIZACIÓN · VERSIÓN 02 ──────────────────────┐
│ Cliente / oportunidad / vigencia / moneda / responsable      │
├───────────────────────────────────────────────────────────────┤
│ Partida           Cantidad       Costo est.      Precio      │
│ Materiales        [...]          [...]           [...]       │
│ Mano de obra      [...]          [...]           [...]       │
│ Servicios         [...]          [...]           [...]       │
├───────────────────────────────────────────────────────────────┤
│ Total ofertado: [dato]   Margen estimado: [dato]             │
│ Alerta: [sin alerta / revisión requerida]                    │
│ [Guardar versión]  [Enviar al cliente]  [Registrar respuesta]│
└───────────────────────────────────────────────────────────────┘
```

**Decisión que facilita:** cerrar una venta con precio defendible y mantener el historial de cambios.

### Pantalla D: venta aprobada y coordinación de OT

```text
┌────────────── VENTA APROBADA · OT [número] ───────────────────┐
│ Cotización aceptada: [versión]  Evidencia: [ver documento]    │
│ Alcance y fecha pactados: [resumen visible]                   │
├───────────────────────────────────────────────────────────────┤
│ Hitos confirmados: Ingeniería → Fabricación → Despacho       │
│ Última actualización operativa: [fecha / sin datos]          │
│ Compromiso comunicado al cliente: [fecha]                    │
│ [Registrar comunicación]   [Ver OT operativa]                 │
└───────────────────────────────────────────────────────────────┘
```

**Decisión que facilita:** responder al cliente con información confirmada y detectar oportunidades de una nueva venta al concluir la entrega.

## 8. Historias de usuario

| ID | Historia | Criterio de aceptación principal |
|---|---|---|
| HU-01 | Como asesora comercial, quiero registrar cada solicitud con cliente, alcance y responsable para no perder oportunidades. | No se puede marcar “lista para cotizar” si faltan cliente, alcance o cantidad. |
| HU-02 | Como analista de costos, quiero desglosar materiales, mano de obra y servicios para ofrecer un precio que preserve margen. | El total y el margen estimado se recalculan al cambiar una partida. |
| HU-03 | Como asesora comercial, quiero generar nuevas versiones de una cotización para negociar sin borrar lo ya enviado. | Cada versión conserva fecha, precio y archivo enviado; la anterior queda consultable. |
| HU-04 | Como asesora comercial, quiero programar un siguiente contacto para recuperar ofertas pendientes. | El tablero muestra cotizaciones sin respuesta y contactos vencidos por responsable. |
| HU-05 | Como gerente comercial, quiero revisar ofertas bajo el margen mínimo definido para decidir si autorizarlas. | Una oferta fuera del criterio requiere autorización registrada antes de enviarse. |
| HU-06 | Como asesora comercial, quiero adjuntar la aceptación del cliente a la versión exacta aprobada para activar la OT correcta. | El sistema exige evidencia, versión aceptada y fecha antes de habilitar la activación. |
| HU-07 | Como responsable de Ingeniería, quiero recibir en la OT el alcance aprobado para comenzar con información consistente. | La OT conserva referencia a la cotización aceptada y no se crea dos veces para la misma aceptación. |
| HU-08 | Como asesora comercial, quiero ver hitos operativos confirmados para informar con precisión al cliente. | La vista indica fuente y fecha del último hito; si no hay actualización, lo declara. |
| HU-09 | Como gerente comercial, quiero ver conversión, ventas adjudicadas y margen estimado por periodo para evaluar si el proceso genera valor. | El reporte separa adjudicación de facturación/cobro y permite filtrar por responsable y periodo. |

## 9. Modelo de base de datos propuesto

El modelo cubre la venta hasta la activación de la OT. Los detalles de fabricación siguen perteneciendo al sistema operativo de producción. **PK** = clave primaria; **FK** = clave foránea.

```mermaid
erDiagram
    CLIENTE ||--o{ CONTACTO : tiene
    CLIENTE ||--o{ OPORTUNIDAD : solicita
    USUARIO ||--o{ OPORTUNIDAD : atiende
    OPORTUNIDAD ||--o{ ACTIVIDAD_COMERCIAL : registra
    OPORTUNIDAD ||--o{ COTIZACION : versiona
    COTIZACION ||--|{ COTIZACION_ITEM : contiene
    COTIZACION ||--o| ACEPTACION : recibe
    ACEPTACION ||--o| ORDEN_TRABAJO_REF : activa
    ORDEN_TRABAJO_REF ||--o{ HITO_OT : consulta
```

| Tabla | Campos principales | Finalidad |
|---|---|---|
| `cliente` | `id` PK, `ruc` único cuando exista, `razon_social`, `telefono`, `correo` | Identificar al comprador sin duplicarlo. |
| `contacto` | `id` PK, `cliente_id` FK, `nombre`, `cargo`, `correo`, `telefono` | Identificar a la persona con la que coordina Comercial. |
| `usuario` | `id` PK, `nombre`, `rol`, `activo` | Asignar responsables y permisos. |
| `oportunidad` | `id` PK, `cliente_id` FK, `responsable_id` FK, `descripcion`, `cantidad`, `fecha_requerida`, `etapa`, `creada_en` | Mantener el embudo desde la solicitud. |
| `actividad_comercial` | `id` PK, `oportunidad_id` FK, `usuario_id` FK, `tipo`, `fecha_programada`, `fecha_realizada`, `resultado`, `siguiente_accion` | Registrar coordinación y seguimiento. |
| `cotizacion` | `id` PK, `oportunidad_id` FK, `numero`, `version`, `estado`, `moneda`, `vigencia_hasta`, `subtotal_sin_igv`, `igv`, `total`, `costo_variable_estimado`, `enviada_en` | Conservar cada propuesta comercial enviada y separar impuesto de venta. |
| `cotizacion_item` | `id` PK, `cotizacion_id` FK, `tipo_partida`, `descripcion`, `cantidad`, `costo_unitario`, `precio_unitario` | Desglosar materiales, mano de obra y servicios. |
| `aceptacion` | `id` PK, `cotizacion_id` FK único, `fecha_aceptacion`, `medio`, `evidencia_url`, `registrada_por` FK | Probar qué versión aceptó el cliente. |
| `orden_trabajo_ref` | `id` PK, `aceptacion_id` FK único, `numero_ot_externo` único, `estado_sincronizacion`, `creada_en` | Vincular la venta aprobada con la OT del sistema operativo sin duplicar su dueño. |
| `hito_ot` | `id` PK, `orden_trabajo_ref_id` FK, `tipo`, `estado`, `fecha_hito`, `fuente`, `actualizado_en` | Mostrar a Comercial avances validados. |

**Reglas de integridad:** `UNIQUE(oportunidad_id, version)` en `cotizacion`; importes y cantidades no negativos; `precio_unitario` y `costo_unitario` con tipo decimal, nunca flotante; una `aceptacion` solo para una cotización vigente y enviada; una OT por aceptación. El margen se calcula con el subtotal sin IGV. Los cambios relevantes guardan usuario y fecha. Los documentos se almacenan en el repositorio documental autorizado y la base conserva su referencia y permisos, no copias innecesarias.

## Conclusión

La mejora propuesta conecta la necesidad del cliente con la venta aprobada y la OT. Su valor económico se probaría si Comercial responde más rápido, da seguimiento a todas las oportunidades relevantes, mejora la conversión y protege el margen. La medición debe realizarse con datos reales antes y después de implantar el proceso; así se podrá demostrar cuánto dinero adicional ayuda a generar, sin confundir pedidos ganados con ingresos cobrados.
