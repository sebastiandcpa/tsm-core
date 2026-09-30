# Reajuste de Producción: de la OT a la entrega

**MES TSM CORE · Propuesta funcional y plan de implementación · 28/09/2026**

Estado: propuesta detallada para revisión. Este documento no describe funcionalidades ya implementadas ni autoriza cambios en producción. Se basa en el código inspeccionado y en el caso aportado de la OT 2026-0138. No se ha consultado la base de producción.

## 1. Decisión recomendada

Conservar la OT como raíz, la matriz de producción y los registros existentes de avance, personal, sesiones, tareo y evidencias. Mejorar la preparación del alcance y sus relaciones, incorporando estructuras identificables, sites, revisiones publicadas y entregas parciales.

El resultado buscado es poder responder, sin interpretar nombres de archivos:

- Qué pidió el cliente y qué alcance fue confirmado.
- Qué estructuras hay que fabricar y a qué ubicación irá cada una.
- Qué componentes corresponden a cada estructura y qué revisión los exige.
- Qué se ha realizado, qué sigue siendo válido y qué requiere retrabajo.
- Qué unidades deben salir en cada fecha y qué falta para liberarlas.
- Qué cambió, quién lo decidió y qué evidencia respalda la decisión.

### Hechos confirmados y decisiones propuestas

| Tipo | Contenido |
|---|---|
| Confirmado por el usuario | Site significa ubicación de la torre. |
| Confirmado por el usuario | La subOT 2026-0138-1 dice «20 TAC 21 mts» en la descripción y «40» en Cantidad. |
| Confirmado por el usuario | El correo programa cuatro entregas de cinco torres: 14/10, 19/10, 23/10 y 27/10. |
| Pendiente | Qué representa el 40 y cuál es su unidad; no se debe corregir por inferencia. |
| Propuesto | Identidad estable por estructura; site opcional hasta conocer su destino. |
| Propuesto | Revisiones inmutables del alcance y cambios de producción auditados. |
| Propuesto | Entregas independientes del Packing List de fabricación. |
| Propuesto | Liberación según requisitos configurados por proyecto y ámbito. |

## 2. Qué existe y qué debe cambiar

| Hoy, según el código | Reajuste propuesto |
|---|---|
| PDF → análisis → revisión humana → datos de origen y subOTs | Mantener la revisión humana y añadir confirmación del alcance operativo y referencia al documento fuente. |
| Las subOTs son transcripción documental | Vincularlas de forma estable con el alcance operativo. |
| Al confirmar de nuevo se eliminan y recrean las subOTs | Actualizar por identidad; conservar historial y retirar sin borrar cuando haya relaciones. |
| El PDF utilizado para extracción no queda conservado por ese flujo | Referenciar un archivo preservado con versión, autor, fecha y huella. |
| Packing List con nombre y site libre | Packing List relacionado con estructuras; sites seleccionados desde ubicaciones registradas. |
| Importación que sustituye componentes cuando no hay historial | Primera revisión y posteriores comparaciones de alcance antes de publicar. |
| Reimportación bloqueada cuando existe historial operativo | Mantener la protección hasta disponer de publicación segura de revisiones. |
| Contador `version` utilizado para concurrencia | Mantenerlo internamente y presentar aparte R01, R02… como revisiones del alcance. |
| Producción por componente y proceso | Conservarla; añadir el vínculo a estructura y la asignación comprobable de cantidades. |
| Documentos principalmente asociados a OT | Incorporar aplicabilidad a estructura, entrega y requisito, con estado de revisión. |
| Fecha de despacho planificada a nivel OT | Mantener un resumen derivado y registrar compromisos parciales por entrega. |

La existencia de tablas de revisiones en el repositorio es una base técnica, no una garantía de que el flujo completo esté operativo. La transición no debe desbloquear el reemplazo destructivo como atajo.

## 3. Modelo que debe entender el usuario

| Concepto | Significado y regla |
|---|---|
| OT | Pedido o proyecto que reúne alcance, producción y entregas. Conserva su identidad. |
| SubOT | Parte identificada del alcance documental/contractual. Puede contener varias estructuras y destinos. No representa obligatoriamente un lote. |
| Estructura o unidad de fabricación | Objeto físico identificable: torre T01, poste P03, plataforma PLT02. Su código interno no cambia al cambiar el site. |
| Diseño o tipo | Definición compartida entre unidades similares. Sirve para preparar alcance repetido; no comparte automáticamente avance, inspecciones ni costos. |
| Site | Ubicación de destino. Puede recibir varias estructuras y aparecer en pedidos distintos. El nombre no es una clave única global. |
| Packing List de fabricación | Contenedor estable del alcance de componentes. Puede cubrir una o varias estructuras de la misma OT. |
| Revisión del PL | Fotografía inmutable del alcance aprobado en un momento: R01, R02… Una sola vigente por PL. |
| Componente | Identidad operativa sobre la que existen ejecución y trazabilidad. Una fila de Excel es su representación, no su identidad. |
| Grupo o lote de trabajo | Agrupación opcional para organizar fabricación, tratamiento o inspección. No agrega componentes ni pesos nuevos por sí misma. |
| Entrega programada | Compromiso de unidades/cantidades, destino y fecha; puede reunir alcance de varios PL de la OT. |
| Despacho | Salida efectiva registrada. Puede cumplir total o parcialmente una entrega. |
| Packing List de despacho | Documento emitido para lo que efectivamente sale. No sustituye el alcance de fabricación. |

### Relaciones

```mermaid
flowchart TD
    OT[OT] --> SO[SubOTs opcionales]
    OT --> U[Estructuras identificadas]
    SO --> U
    U --> S[Site asignado y su historial]
    OT --> PL[Packing Lists de fabricación]
    PL --> R[Revisiones del alcance]
    R --> I[Ítems y cantidades por estructura]
    I --> U
    I --> C[Componentes con identidad estable]
    C --> P[Avance por proceso y evidencia]
    OT --> E[Entregas programadas]
    U --> E
    E --> L[Revisión y liberación]
    L --> D[Despachos efectivos]
```

Reglas de cardinalidad:

- Una OT puede funcionar sin subOT documental. No inventar códigos de subOT para completar un requisito de pantalla.
- Una estructura pertenece a una OT y puede vincularse a una subOT de esa misma OT. Si hay una reasignación de alcance, queda registrada.
- Una estructura tiene un destino vigente, opcional, y un historial de asignaciones. Cambiarlo no duplica la estructura.
- Una subOT puede tener varias estructuras y varios sites. No imponer un site único a su cabecera.
- Un PL pertenece a una OT. Puede contener alcance de varias estructuras; cada línea o distribución debe declarar a cuáles corresponde.
- Si un PL reúne estructuras de varias subOTs, la pertenencia se obtiene de esas estructuras; no atribuir el PL completo a todas y sumar varias veces.
- Una estructura puede requerir componentes provenientes de varios PL. Su completitud se calcula sobre la unión de su alcance vigente, sin duplicados.
- La pantalla puede ofrecer una subOT o un site común como valor inicial. Si deja de ser común, debe decir «Varios», no elegir el primero.
- Para trabajos de componentes a granel puede utilizarse un alcance por cantidades, sin crear torres ficticias. La granularidad se declara al preparar producción.

## 4. Flujo general propuesto

```mermaid
flowchart TD
    A[Crear OT o abrir una existente] --> B[Adjuntar PDF o registrar origen manual]
    B --> C[Revisar datos y subOTs]
    C --> X{Alcance consistente}
    X -- No --> Y[Guardar borrador y resolver discrepancias]
    Y --> C
    X -- Sí --> D[Confirmar alcance operativo]
    D --> E[Definir estructuras y asignar sites]
    E --> F[Cargar PL y revisar distribución]
    F --> G[Publicar revisión inicial]
    G --> H[Planificar fabricación y entregas]
    H --> I[Registrar producción, tareo y controles]
    I --> J{Nueva revisión del PL}
    J -- Sí --> K[Comparar y resolver impacto]
    K --> I
    J -- No --> L[Preparar entrega y verificar requisitos]
    L --> M{Liberada}
    M -- No --> N[Mostrar faltantes y responsables]
    N --> I
    M -- Sí --> O[Registrar despacho y sus documentos]
    O --> P{Alcance y compromisos atendidos}
    P -- No --> I
    P -- Sí --> Q[Revisar y cerrar OT]
```

Las actividades pueden solaparse: se puede planificar mientras se termina de preparar otro PL, o producir unas estructuras mientras se revisan otras. El bloqueo se aplica al alcance afectado, no a toda la OT por defecto. Antes de ejecutar un alcance deben estar resueltas las contradicciones que lo afectan.

## 5. Paso a paso en la aplicación

### Paso 1. Crear OT y revisar su origen

**Persona principal:** oficina o responsable autorizado de la OT.

La persona carga el PDF, revisa lo extraído y corrige errores. También puede crear la OT manualmente. Se mantiene la separación entre el documento y los datos operativos.

Se registran: código de OT, cliente, descripción, documento de origen, referencias, subOTs, cantidades y unidades documentales, fechas declaradas y alcance técnico detectado. Lo no encontrado queda pendiente, nunca en cero por omisión.

Acciones: **Guardar borrador**, **Confirmar datos**, **Registrar aclaración**.

Cuando descripción, tabla o cronograma no coincidan, se muestra cada valor con su fuente. La aclaración conserva qué se confirmó, responsable, fecha, motivo y referencia que lo respalda. Confirmar 20 torres operativas no borra que el documento original decía 40.

Volver a cargar el PDF produce una comparación. No recrea automáticamente subOTs, estructuras, entregas o PL, ni cambia fechas reales o avances.

El archivo de origen debe conservarse o referenciarse en el almacenamiento documental elegido, preferentemente reutilizando la integración existente. Conservar nombre, huella, versión y permisos; un nombre o una huella sin acceso al archivo no sustituyen la evidencia.

**Salida:** OT guardada con origen revisado y estado de definición del alcance.

### Paso 2. Organizar estructuras y sites

**Persona principal:** oficina técnica/planeamiento, con permisos definidos para el proyecto.

Desde cada subOT se ofrece **Preparar fabricación**. Se elige:

- Estructuras identificables: cantidad de unidades y código o prefijo interno.
- Alcance por cantidades: para piezas o suministros que no requieren identificación por estructura.

Para estructuras repetidas, la acción **Crear varias estructuras** permite generar códigos en lote, revisar la lista y asignar destinos individualmente o en bloque. No requiere veinte formularios separados.

Tabla sugerida: código, tipo/diseño, subOT, site, entrega prevista, estado de preparación. El site puede estar pendiente. Se puede reutilizar un site existente, con contexto de proyecto/cliente para evitar homónimos.

No permitir códigos repetidos dentro de la OT. Los cambios de nombre, destino o agrupación mantienen el identificador interno. Si cambia realmente el producto contratado, utilizar el flujo de cambio de alcance.

**Salida:** unidades identificadas y relación explícita con su alcance.

### Paso 3. Cargar el primer Packing List

**Persona principal:** responsable autorizado de preparación de producción.

Una sola acción **Cargar Packing List** reúne nombre, archivo, estructuras de destino y ruta. Se puede dejar guardado como borrador si falta ruta o distribución; no debe ser necesario crear antes un PL vacío y volver a abrirlo.

Antes de importar, elegir obligatoriamente qué representan las cantidades:

| Modo | Interpretación | Ejemplo |
|---|---|---|
| Por estructura | Cantidades de una unidad del diseño; se aplican a las unidades seleccionadas | 8 piezas × 20 torres = 160 piezas |
| Total del grupo | Cantidades totales ya contenidas en el Excel | 160 piezas para 20 torres; no volver a multiplicar |
| Distribución explícita | El archivo o la revisión asigna cada línea a estructuras concretas | 40 piezas a T01–T05 y 120 a otras unidades |

La opción no se deduce solamente del nombre del archivo. En modo total, una división equitativa puede proponerse únicamente si las estructuras son equivalentes y se confirma; nunca se asume si las cantidades no permiten la distribución o hay diseños distintos.

La vista previa presenta: archivo/hoja, OT detectada, PL, estructuras afectadas, piezas, peso conocido, piezas sin peso, categorías, distribución y ruta. Se validan marcas repetidas, unidades, cantidades, duplicados y relación con alcance ya cargado.

Una estructura puede completarse con varios PL, pero el sistema advierte posibles componentes repetidos. No vuelve a incorporar el mismo alcance por seleccionar un archivo dos veces.

Acciones: **Guardar borrador**, **Corregir distribución**, **Publicar R01**. Publicar crea alcance vigente en una operación íntegra. Un archivo inválido no deja media importación aplicada.

**Salida:** PL estable con primera revisión publicada y componentes operativos identificados.

### Paso 4. Planificar fabricación y entregas

**Personas principales:** planeamiento, producción y logística, según permisos.

La planificación de fabricación mantiene fechas previstas y rutas. Los compromisos de entrega se registran por separado, con cantidades, unidades, destino, fecha original y fecha vigente cuando exista reprogramación autorizada.

La acción **Dividir en entregas** permite, por ejemplo, cuatro grupos de cinco estructuras con cuatro fechas. Se muestra la suma: comprometido, distribuido y pendiente de distribuir.

No se puede comprometer dos veces la misma unidad completa en entregas vigentes. Para entregas parciales de una estructura, se seleccionan componentes/cantidades identificables; los saldos reservados y despachados no pueden superar el alcance autorizado.

Cambiar una fecha mantiene el compromiso original y registra motivo, autorización y fecha nueva. Una cancelación libera reservas todavía no despachadas, conservando el historial.

**Salida:** cronograma verificable, sin duplicar alcance de fabricación.

### Paso 5. Registrar producción

**Personas principales:** personal autorizado de producción y supervisión.

La matriz existente se conserva. Se añaden filtros por subOT, estructura, site, PL, revisión vigente, proceso y entrega. La persona puede seguir trabajando por componente/proceso como hoy.

Para estructuras repetidas se ofrece registro en bloque, con vista previa de cantidades por unidad. Registrar 40 piezas en un grupo no registra además 40 en cada torre.

Cuando se fabrique en conjunto sin identificar todavía el destino de las piezas, se admite producción común pendiente de asignación. Esa producción cuenta una sola vez en el total del alcance, pero no demuestra que una torre concreta esté completa. Asignarla después distribuye hechos existentes; no genera otro avance. La asignación no puede exceder las cantidades compatibles disponibles y debe conservar la trazabilidad técnica/material necesaria.

El sistema distingue:

- Cantidad ejecutada históricamente.
- Cantidad aceptada y aplicable al alcance vigente.
- Cantidad pendiente de fabricar.
- Cantidad en inspección, retenida, con retrabajo o retirada.
- Cantidad disponible para una entrega concreta.

Las HH siguen saliendo del tareo. Las sesiones no se suman como otro tareo. El tareo actual a OT/proceso continúa siendo válido: si no hay detalle por torre o entrega, ese costo se muestra como no distribuido a ese nivel. No repartirlo por partes iguales y presentarlo como medición real.

**Salida:** avance con alcance y evidencias trazables, sin obligar a registrar información que no se conoce.

### Paso 6. Preparar una entrega

**Personas principales:** producción, calidad, documentación y logística.

La ficha de entrega reúne unidades/cantidades, fecha comprometida, destino, estado de fabricación, inspecciones, documentos requeridos, restricciones y responsables de faltantes.

La disponibilidad de cinco torres requiere demostrar que esas cinco tienen su alcance y controles satisfechos. No se infiere a partir del porcentaje global de la OT.

Un requisito puede ser de OT, subOT, estructura, lote de inspección o entrega. La evidencia se vincula a aquello que realmente cubre: un certificado de una colada o un lote no cubre todos los materiales por el mero hecho de estar adjunto a la OT.

Subir un documento lo deja pendiente de revisión si requiere aprobación. La validez considera versión, cobertura y vigencia cuando correspondan.

**Salida:** entrega lista para revisión o lista explícita de faltantes.

### Paso 7. Liberar y despachar

**Personas principales:** aprobadores configurados y logística.

La liberación comprueba el alcance seleccionado, producción aceptada, requisitos obligatorios, incidencias bloqueantes y autorizaciones aplicables. Se realiza en el servidor, no solo ocultando un botón.

Una aprobación guarda a qué revisión, unidades y evidencias correspondió. Si después cambia una pieza, documento o requisito que la sustentaba, se invalida o exige revisar la liberación afectada. Un cambio no relacionado no bloquea todo el proyecto.

Al registrar el despacho se vuelven a verificar saldos y vigencia de la liberación para impedir dos salidas simultáneas de las mismas unidades. Se registra fecha real, cantidades, destino y documentos emitidos.

El Packing List de despacho es una instantánea de lo que salió. Las revisiones futuras de fabricación no lo reescriben. Un despacho parcial deja saldo pendiente en la entrega; no la marca completa.

Las devoluciones y correcciones se registran como hechos separados. No borran la salida original ni suman automáticamente nueva fabricación.

**Salida:** despacho trazable y saldo actualizado.

### Paso 8. Completar y cerrar

Mantener separados fabricación terminada, entregas atendidas y OT cerrada. El cierre exige revisar obligaciones pendientes según la configuración del proyecto. No ocurre automáticamente al alcanzar 100 % de avance.

Si entra un cambio en una OT completada/cerrada, se requiere un procedimiento explícito de reapertura o ampliación antes de ejecutar ese nuevo alcance. El sistema actual no debe aceptar una revisión para eludir el bloqueo de cierre.

## 6. Nueva revisión del Packing List

### Flujo de revisión

```mermaid
flowchart LR
    A[Cargar archivo nuevo] --> B[Comparar con revisión vigente]
    B --> C[Resolver correspondencias]
    C --> D[Evaluar impacto operativo]
    D --> E[Obtener aprobaciones aplicables]
    E --> F[Publicar revisión nueva]
    F --> G[Conservar historial y actualizar pendientes]
```

La revisión vigente sigue disponible mientras se prepara la candidata. Una retención por riesgo técnico es una decisión explícita sobre las piezas afectadas; no una consecuencia silenciosa de subir un archivo.

### Identidad y correspondencia

Orden de preferencia para relacionar filas:

1. Identificador estable exportado por TSM CORE, si está presente y pertenece al PL/OT.
2. Clave técnica inequívoca dentro del contexto correcto, validada frente a los demás atributos.
3. Correspondencia propuesta para revisión humana cuando existan dudas.

Marca, descripción, posición de fila, nombre de archivo o similitud textual por sí solos no autorizan transferir historial. Reordenar el Excel no debe crear componentes nuevos. Una pieza con la misma marca y otro material exige revisión técnica.

### Tratamiento de cambios

| Cambio | Resultado requerido |
|---|---|
| Archivo idéntico o sin cambios de alcance | Informar «Sin cambios»; no duplicar componentes ni crear revisión de alcance innecesaria. Registrar la recepción si se necesita. |
| Solo orden de filas | Preservar identidades; no afectar avance. |
| Corrección descriptiva sin efecto técnico | Mantener identidad y dejar el cambio documentado. |
| Elemento nuevo | Crear identidad nueva y alcance pendiente, sin avance heredado. |
| Cantidad aumenta de 10 a 12 y hay 6 válidas | Mantener 6 realizadas; quedan 6 pendientes. |
| Cantidad disminuye de 10 a 8 y hay 6 válidas | Mantener 6 realizadas; quedan 2 pendientes y registrar el retiro de alcance. |
| Cantidad disminuye de 10 a 4 y hay 6 realizadas | No recortar el historial a 4. Resolver dos unidades excedentes y sus compromisos antes de aplicar una disposición coherente. |
| Cambio de material, dimensiones, plano o ruta | Evaluar por proceso qué trabajo sigue siendo válido. Puede requerir reemplazo, reinspección o retrabajo; no copiar todos los porcentajes. |
| Pieza no aparece en el nuevo archivo | Proponer retiro. Mantener ejecución, HH y evidencias; resolver reservas/entregas afectadas. |
| Pieza sustituida por otra | Relacionar sustitución anterior → nueva; la nueva identidad no recibe avance automáticamente. |
| Componente dividido o fusionado | Exigir correspondencia explícita y conservación de cantidades; no duplicar hechos ni perder sus referencias. |
| Cambio sobre elementos ya despachados | Mantener el despacho histórico. Evaluar modificación, retorno o atención posterior con su propio registro. |
| Cambio de site | Actualizar destino e impacto logístico; mantener identidad y producción. Reevaluar liberación si el destino formaba parte de ella. |

### Pantalla de comparación

Resumen: elementos sin cambios, nuevos, modificados, propuestos para retiro y sin correspondencia. Mostrar diferencia de peso y cantidad, horas ya registradas, estructuras afectadas y entregas comprometidas.

En cada línea: valor anterior, nuevo, tipo de cambio, trabajo realizado y decisión requerida. Las unidades se muestran siempre. Un peso desconocido no se presenta como reducción a cero.

Decisiones posibles según el caso: mantener, incorporar, retirar con disposición, sustituir, solicitar aclaración, enviar a revisión técnica. Las aprobaciones son por permisos y por el tipo de cambio; no todas las correcciones requieren la misma autorización.

Acciones: **Guardar candidata**, **Solicitar revisión**, **Rechazar candidata**, **Publicar R02**. No ofrecer «reemplazar todo» cuando existe historial.

### Reglas de publicación

- Cada PL tiene una sola revisión vigente. R01 permanece consultable después de publicar R02.
- Separar versión técnica de concurrencia, número de revisión del sistema y referencia de revisión del archivo externo.
- Publicar verifica la revisión base y el estado operativo actualizado. Si entró nuevo avance desde la comparación, recalcular impacto; no publicar una decisión obsoleta.
- Usar una transacción y bloqueo consistente con el orden OT → PL → componentes. Un fallo deja vigente el estado anterior.
- Reintentar la misma publicación no duplica la revisión, el alcance ni las notificaciones.
- No cambiar filas históricas de avance, sesiones o costos para hacerlas coincidir con el archivo nuevo.
- La compatibilidad con los límites actuales de cantidades debe resolverse antes de reducir el alcance: no basta con actualizar `cantidad` si ya hay hechos superiores al nuevo valor.
- El porcentaje actual puede disminuir al aumentar el alcance. Mostrar «El alcance aumentó en R02»; no representar esa caída como pérdida de trabajo.
- Los reportes históricos deben conservar su base de alcance. Una consulta «al día X» no debe aplicar retroactivamente los pesos y cantidades de hoy.
- Volver a un alcance anterior se hace mediante una nueva revisión y evaluación del impacto; no borrando R02 ni activando silenciosamente R01.

## 7. Caso 2026-0138: aplicación de la propuesta

### Antes de confirmar el alcance

Guardar los datos tal como llegaron:

| Dato | Valor | Estado |
|---|---|---|
| SubOT | 2026-0138-1 | Extraída/revisable |
| Descripción | Suministro de 20 TAC de 21 m, galvanizado y pintado | Declaración documental |
| Cantidad de la tabla | 40 | Unidad/significado por aclarar |
| Cantidad del cronograma | 20 torres | Declaración del correo |
| Sites | No informados en el ejemplo | Pendientes |

Se puede preparar un borrador de distribución de 20 torres, sin convertirlo en alcance confirmado. No ejecutar una generación automática de 40 torres ni suponer que dos tratamientos equivalen a dos unidades.

### Escenario de trabajo, condicionado a confirmar 20 torres

T01–T20 son códigos internos ilustrativos. Si el cliente aporta identificadores, se guardan también. La asignación a sites continúa pendiente hasta recibirlos.

| Entrega | Compromiso aportado | Unidades propuestas | Cantidad |
|---|---|---|---:|
| E01 | 14/10, año por confirmar | T01–T05 | 5 |
| E02 | 19/10, año por confirmar | T06–T10 | 5 |
| E03 | 23/10, año por confirmar | T11–T15 | 5 |
| E04 | 27/10, año por confirmar | T16–T20 | 5 |

Las unidades se pueden reasignar antes del despacho si son técnicamente equivalentes y las autorizaciones del proyecto lo permiten. La reasignación debe conservar el historial y reevaluar los documentos vinculados.

Si son de un mismo diseño, cargar una base una vez y distribuirla. Si un site requiere otra configuración, generar el alcance específico de esa estructura; compartir altura no demuestra identidad técnica.

### Ejemplo de nueva revisión

Supuesto ilustrativo: R02 incorpora un soporte únicamente para T06–T20. T01–T05 ya salieron conforme a R01.

- R02 define expresamente su aplicabilidad a T06–T20.
- Los soportes nuevos quedan pendientes en esas unidades; el resto mantiene su historial y trabajo válido.
- La entrega E01 y su PL emitido conservan la evidencia de R01.
- Si el cambio también debía aplicar a T01–T05, se abre una acción específica sobre unidades entregadas. No se oculta el problema excluyéndolas de la revisión.
- E02–E04 muestran el impacto en fabricación, inspección y fechas; no se reprograman automáticamente.

## 8. Convertir el correo en requisitos operativos

Los valores siguientes son transcripción del ejemplo del usuario, no una validación de normas, especificaciones o exigibilidad contractual. Deben revisarse contra el documento aplicable y sus versiones. No crear reglas universales para todas las OTs con este único ejemplo.

| Requisito aportado | Ámbito propuesto | Evidencia/resultado que debe registrarse |
|---|---|---|
| Fechas obligatorias | Entrega | Compromiso original, reprogramaciones autorizadas y salida real |
| Penalidad 1 % diario del lote afectado, tope 20 % de OC | Condición del proyecto/entrega | Texto y fuente; alerta de atraso. Cálculo económico fuera de primera etapa |
| Prearmado de todas las torres | Estructura | Registro de prearmado y revisión; participación del cliente o informe según coordinación confirmada |
| Certificado de acero ASTM | Materiales/unidades cubiertas y entrega | Certificado vinculado al material correspondiente y revisión |
| Certificado de galvanizado | Lote/unidades cubiertas y entrega | Archivo y cobertura de las piezas entregadas |
| Certificado de garantía | Entrega | Documento aplicable y aprobado |
| Packing List | Despacho | Documento emitido con las cantidades efectivas |
| Planos de ensamblaje | Estructura/entrega | Revisión aplicable, accesible y revisada |
| Reportes fotográficos | Estructura/entrega | Evidencia identificable y reporte correspondiente |
| Dossier de calidad | Entrega | Índice de documentos, cobertura, faltantes y aprobación |
| Reporte semanal y estado logístico | OT/periodo | Fecha de corte, responsable, avance, fotos y situación de entregas |
| Subcontratación con aprobación escrita | Trabajo externo | Proveedor/trabajo, autorización, referencia y condiciones |
| Reuniones y actas | OT | Acta, responsables, acuerdos, fechas y evidencia de aprobaciones aplicables |
| Revisión dimensional y defectos indicados | Estructura/componentes | Resultado de inspección e incidencias resueltas o bloqueantes |
| Galvanizado ASTM A123/A123M | Alcance tratado | Referencia técnica validada, inspección visual y mediciones requeridas |
| Pintura SHERWIN Williams; 2 + 5 + 2 mils; mínimo total 9 mils | Especificación y alcance pintado | Sistema validado, mediciones y revisión; conservar unidades originales |
| Colores Rojo RAL 3045 y Blanco RAL 9003 | Estructura/zonas aplicables | Confirmar códigos y distribución contra fuente aprobada; no corregirlos ni asignarlos por inferencia |
| Ausencia de defectos de pintura | Alcance pintado | Inspección, evidencia y resolución de anomalías |
| Almacenamiento sobre tacos, separado del suelo, horizontal y protegido | Unidades almacenadas | Verificación identificable; repetir cuando corresponda a la condición real |

### Ficha de requisito

Campos mínimos: título, tipo, ámbito, descripción, fuente y versión, responsable, momento de cumplimiento, evidencia requerida, si bloquea liberación y quién debe aprobar.

Estados: pendiente, en revisión, aprobado, rechazado, no aplicable justificado. Una exención es una decisión distinta y solo está disponible si el proyecto y el permiso correspondiente la admiten; no existe un botón general de «ignorar requisitos».

Los acuerdos nuevos no sobrescriben una especificación anterior sin dejar su revisión. Si un acta afecta material, alcance o despacho, debe originar el cambio operativo correspondiente y su aprobación. Adjuntar el acta por sí solo no modifica la fabricación.

## 9. Cómo quedaría Producción en pantalla

Modo de uso: operación diaria de oficina y planta. Conservar la identidad visual y densidad actuales; priorizar información y acciones del trabajo.

### Resumen de la OT

Cabecera: OT, cliente, descripción y estado. Debajo: estructuras previstas/confirmadas, alcance vigente, avance físico, próxima entrega y alertas accionables. Si hay contradicción de cantidad, mostrarla aquí.

### Áreas de trabajo

| Área | Contenido principal | Acción principal |
|---|---|---|
| Alcance | SubOTs, estructuras, diseños y sites | Preparar fabricación |
| Packing Lists | PL estables, revisión vigente, cobertura y candidatas | Cargar PL / Nueva revisión |
| Producción | Matriz actual, ejecución, personal e incidencias | Registrar avance |
| Entregas | Fechas, unidades, saldos, estado de liberación | Programar / Preparar entrega |
| Calidad y documentos | Requisitos y evidencias por ámbito | Revisar pendientes |
| Historial | Cambios, publicaciones, aprobaciones y despachos | Consultar trazabilidad |

Integrar estas áreas con las vistas existentes de OT, documentos y producción; no crear copias de la misma información en módulos independientes. Los nombres y la distribución final pueden ajustarse en el diseño de pantalla.

En la matriz, una selección de estructura filtra el mismo alcance, no crea otra lista. Mostrar columnas de identidad congeladas, proceso, cantidad requerida vigente y cantidad válida realizada. Acceder al historial sin reemplazar la operación normal.

### Estados que debe resolver la interfaz

- OT sin PDF: alta manual disponible.
- Sin subOT: preparación directa de estructuras/alcance.
- Site desconocido: «Site pendiente»; no inventar una ubicación.
- Sin PL: acción de carga con contexto precargado.
- Archivo inválido: errores por hoja/fila/campo, sin cambios aplicados.
- Revisión sin cambios: explicar y volver al PL vigente.
- Datos ambiguos: permitir borrador y mostrar qué impide publicar.
- Publicación concurrente: recargar comparación conservando el trabajo de revisión recuperable.
- Sin permisos: lectura de lo permitido, con motivo de acción no disponible.
- Alcance antiguo no distribuido: mostrar cobertura parcial, sin indicadores ficticios por torre.
- Entrega parcialmente despachada: separar realizado, reservado y pendiente.
- Pantalla pequeña: reordenar filtros y conservar acceso a la matriz y al detalle mediante desplazamiento; no ocultar datos esenciales.
- Navegación por teclado: foco visible, tablas identificables y modales con retorno al control que los abrió.

## 10. Cálculos y fuentes de verdad

| Indicador | Fuente y regla |
|---|---|
| Cantidad contractual/documental | Documento y aclaraciones versionadas. No mezclar con cantidad de piezas. |
| Cantidad operativa confirmada | Alcance autorizado con unidad explícita. |
| Peso vigente | Alcance único de fabricación de la revisión vigente; total positivo o unitario × cantidad según regla común. Informar peso faltante. |
| Avance físico | Trabajo válido por componente/proceso, ponderado según ruta y peso aplicables. No equivale a estructuras despachables. |
| Estructuras terminadas | Unidades cuyo alcance de fabricación aplicable está satisfecho; mostrar cobertura desconocida aparte. |
| Estructuras liberadas | Unidades con requisitos y aprobaciones aplicables satisfechos. |
| Entrega atendida | Despachos efectivos válidos frente al compromiso y sus ajustes autorizados. |
| HH | Tareo activo imputado; sesiones y asistencia no son HH adicionales. |
| Costos de mano de obra | Valores registrados en tareo, con permisos y pendientes de valorización visibles. |
| Duración real | Hechos de inicio/fin reales, distinguidos de planificación y de fechas aproximadas. |

Si un componente pertenece a varias agrupaciones, el peso de OT se suma una sola vez. La distribución por estructuras debe conservar la cantidad total. Para progreso por site, cada cantidad tiene un destino vigente o queda sin asignar; no multiplicar el total del PL por el número de sites.

La producción común no distribuida debe mostrarse como tal. La suma de hechos originales, asignaciones y vistas agregadas no debe duplicar producción ni HH. Una distribución de costos debe conservar el total original y declararse como distribución, no como nuevo costo.

Fijar fecha de corte y revisión al emitir reportes. No dar el mismo nombre a peso contractual, peso fabricado equivalente, peso terminado y peso despachado.

## 11. Responsabilidades y permisos propuestos

Los nombres son funciones del negocio; no constituyen una asignación automática a los roles actuales. La implementación deberá mapear permisos existentes y añadir los necesarios sin ampliar acceso por accidente.

| Función | Responsabilidad |
|---|---|
| Oficina / responsable de OT | Revisar origen, registrar aclaraciones y administrar identificación del pedido |
| Ingeniería / preparación | Confirmar definición técnica, correspondencias y efectos de cambios |
| Planeamiento | Estructurar alcance, programar fabricación y compromisos |
| Producción | Ejecutar, registrar avances y comunicar restricciones |
| Calidad | Revisar controles y evidencias; aprobar/rechazar según competencia |
| Logística | Preparar salidas y registrar despachos autorizados |
| Gerencia / responsable autorizado | Aprobar excepciones y cambios contractuales según reglas del proyecto |

Separar permisos para cargar candidata, publicar revisión, aceptar un cambio técnico, reprogramar compromiso, aprobar evidencia, liberar entrega, despachar y consultar costos. Si se exige aprobación del cliente, un permiso interno no la sustituye: debe existir referencia a la autorización externa.

Validar permisos también en consultas, exportaciones, cachés e historial. Los controles del navegador no son la frontera de acceso.

## 12. Reajuste técnico propuesto

### Modelo de datos

Nombres orientativos; no constituyen migraciones listas para ejecutar.

| Entidad/cambio | Propósito |
|---|---|
| Origen documental versionado | Preservar archivos/referencias, extracción y datos confirmados de cada revisión |
| SubOT estable | Mantener IDs, estado y antecedentes; retirar en lugar de eliminar si tiene vínculos |
| Alcance confirmado y aclaraciones | Separar cantidad documental de definición operativa, con unidad y autorización |
| Estructura OT | Identidad física, tipo/diseño, subOT opcional y estado |
| Site y asignación histórica | Identificar destino sin utilizar texto libre como identidad |
| Revisión y sus ítems | Reutilizar/evolucionar tablas existentes para instantáneas publicadas y trazabilidad |
| Candidata y decisiones de comparación | Guardar archivo normalizado, revisión base, conflictos e impacto antes de publicar |
| Vínculo ítem de revisión ↔ componente estable | Permitir que la misma identidad aparezca en varias revisiones históricas |
| Distribución de alcance/producción | Relacionar cantidades con estructuras, sin duplicar el hecho original |
| Disposición de trabajo afectado | Excedente, retiro, retrabajo, sustitución y aceptación para el alcance actual |
| Entrega y líneas | Compromiso, unidades/cantidades y reservas |
| Despacho y líneas | Hecho de salida y saldo, con instantáneas de documentos |
| Requisito, evidencia y revisión | Cobertura, estado y aprobación verificable |
| Liberación | Aprobación sobre un conjunto y una base concretos; invalidación por cambios relevantes |

El modelo actual tiene `ComponenteOT.revision_item_id` único. Esa referencia aislada no resuelve una identidad operativa presente en R01 y R02 con historial completo. Diseñar el vínculo histórico explícito; no sobrescribir el ítem anterior ni clonar el componente para simularlo.

Evitar añadir toda la funcionalidad a `catalogo_ot`, cuya estructura tiene restricciones históricas en el repositorio. Preferir entidades relacionadas y una transición compatible.

### Servicios y contratos

Separar responsabilidades: origen y aclaraciones; estructuras/sites; alcance y revisiones; ejecución existente; entregas; requisitos y liberación. Los endpoints deben ser adaptadores de esas reglas, no el lugar de cálculos duplicados.

Operaciones mínimas a diseñar bajo la API existente:

| Operación | Entrada relevante | Resultado |
|---|---|---|
| Preparar alcance | OT/subOT, unidades y cantidad confirmada | Borrador y validaciones |
| Crear estructuras en bloque | Alcance, códigos y distribución opcional | Unidades estables sin duplicados |
| Asignar site | Estructura, destino, motivo y versión esperada | Asignación e historial |
| Analizar importación | PL/OT, archivo, modo de cantidades, revisión base | Candidata, correspondencias y errores |
| Resolver comparación | Decisiones por ítem y aprobaciones | Impacto actualizado |
| Publicar revisión | Candidata, versión base e identificador de operación | Nueva revisión vigente o conflicto, íntegramente |
| Programar entrega | Unidades/cantidades, destino y fecha | Compromiso y reservas |
| Revisar requisito | Evidencia, cobertura, decisión y base revisada | Estado aprobado/rechazado trazable |
| Liberar | Entrega y base vigente | Liberación o faltantes concretos |
| Registrar despacho | Liberación, cantidades y datos de salida | Despacho único y saldo actualizado |

Versiones esperadas e identificadores de operación se verifican en servidor. Aplicar unicidad y restricciones de integridad en base de datos, incluyendo una sola revisión vigente y reservas que no excedan lo disponible. Los errores deben ser accionables y no dejar cambios parciales.

Reutilizar `production_execution_service`, servicios de tareo, auditoría y cálculo de avance. Extender sus contratos de alcance antes de cambiar las pantallas. No sustituir todo el módulo de ejecución para añadir estas relaciones.

## 13. Migración sin perder lo que existe

### Etapa A. Inventario y respaldo verificado

En un entorno autorizado, medir OTs, PL, componentes, revisiones existentes, eventos, asignaciones, sesiones, tareos, documentos y despachos que puedan tener equivalentes externos. Identificar PL con historial, sites libres, subOTs ambiguas y registros sin correspondencia. No inferir relaciones únicamente por nombres parecidos.

Preparar respaldo y comprobar restauración en un entorno aislado antes de la migración. Registrar conteos, sumas de HH/costos y referencias que se compararán después.

### Etapa B. Ampliar sin sustituir

Agregar entidades y relaciones compatibles mediante migraciones versionadas. Mantener IDs de OT, PL, componentes y avances existentes. No recrear componentes para asignarles una estructura.

Para cada PL existente, reconocer la revisión válida si ya la tiene; si no, preparar una revisión inicial de migración que represente el estado conocido. Su fecha de registro es la migración y su fuente es el estado existente: no atribuirle una aprobación histórica inexistente.

### Etapa C. Relacionar el histórico

Proponer correspondencias revisables entre PL, subOTs y sites. Los casos no resueltos quedan como alcance heredado sin distribución. Esto conserva la operación actual, pero impide presentar una trazabilidad por torre que nunca se registró.

Convertir sites libres en referencias con contexto y revisión de homónimos. No fusionar todas las ubicaciones que compartan un nombre. No mover trabajo de una OT a otra por compartir site.

Si solo se conoce avance agregado, conservarlo agregado hasta contar con evidencia para asignarlo. No fabricar fechas, aprobaciones, números de serie o repartos de HH.

### Etapa D. Piloto controlado

Habilitar la nueva preparación y revisión en una OT o alcance de prueba seleccionado por el responsable. Utilizar datos sintéticos o una copia aislada para validar publicaciones, concurrencia y despacho. Comparar métricas con los servicios actuales y explicar diferencias de definición.

Activar gradualmente con una bandera de funcionalidad y compatibilidad explícita. Cada hecho tiene un único camino de escritura; no escribir dos veces en modelos viejo y nuevo sin una estrategia transaccional definida.

### Etapa E. Corte y seguimiento

Una vez que un alcance utiliza revisiones nuevas, impedir que el endpoint anterior lo reemplace. Mantener consultas e historial. Conciliar por OT el alcance, HH, costos, eventos y cantidades despachadas, y registrar los casos pendientes de distribución.

La reversión operativa consiste en desactivar nuevas escrituras y mantener acceso al historial mientras se corrige. No hacer una migración inversa que borre hechos registrados. Restaurar respaldo solo corresponde a un procedimiento controlado que contemple los datos posteriores.

## 14. Orden de implementación

| Fase | Entrega concreta | Condición para pasar |
|---|---|---|
| 1. Base de alcance | Definiciones, origen conservado, subOT estable, estructura/site y correspondencias de legado | Identidades preservadas y cantidades ambiguas visibles; operación anterior sigue funcionando |
| 2. Revisiones seguras | R01/R02, comparación, decisiones, publicación y matriz compatible | Reimportación con historial conserva hechos; concurrencia e impacto resueltos |
| 3. Preparación repetitiva | Carga por estructura/grupo, distribución y edición en bloque | No hay multiplicaciones ni doble conteo; cobertura por estructura verificable |
| 4. Entregas | Programación, reservas, saldos, despachos y PL de salida | Se conoce qué sale, cuándo y de qué alcance; parciales y reintentos correctos |
| 5. Requisitos y liberación | Evidencia aplicable, aprobaciones y bloqueos configurados | No se despacha por una aprobación vencida o ajena al alcance |
| 6. Analítica | Resúmenes por OT, estructura, site y entrega; calidad de datos visible | Cifras conciliadas y definiciones únicas |

La fase 1 incluye solo la mínima base de estructuras necesaria para las revisiones; las facilidades de repetición masiva se completan en la fase 3. Para proyectos como 2026-0138 que exigen documentación antes de salir, las fases 4 y 5 deben estar listas conjuntamente antes de habilitar el despacho real en el nuevo flujo.

No estimar plazos de desarrollo antes de revisar cobertura de datos y decidir el tratamiento técnico del alcance histórico. La primera implementación útil debe resolver identidad y revisión; un cambio solo de pestañas no arreglaría la lógica.

## 15. Criterios de aceptación

| ID | Caso | Resultado exigido |
|---|---|---|
| A01 | OT manual sin PDF ni subOT | Puede preparar producción sin códigos documentales inventados |
| A02 | Descripción 20 y columna 40 | Guarda borrador y discrepancia; no genera automáticamente alcance confirmado |
| A03 | Reanalizar PDF de una OT vinculada | Mantiene identidades y relaciones; propone cambios revisables |
| A04 | Dos torres iguales, distinto site | Mantiene avance e inspecciones independientes |
| A05 | Dos estructuras comparten site | Se permite sin fusionarlas |
| A06 | Cambio de site | Conserva IDs, avance y trazabilidad; registra destino anterior |
| A07 | Excel de 8 piezas por torre para 20 torres | Confirma 160 piezas y muestra la multiplicación |
| A08 | Excel con 160 piezas totales | Conserva 160, nunca 3.200 |
| A09 | Repetir la misma importación | No duplica revisión ni alcance |
| A10 | Reordenar filas | No pierde correspondencias ni avance |
| A11 | Marca repetida o material distinto | No transfiere avance sin resolución válida |
| A12 | R02 agrega elementos | Mantiene hechos previos y agrega pendientes |
| A13 | R02 retira pieza con HH y avance | Conserva hechos y costos, con disposición explícita |
| A14 | Cantidad nueva menor a lo ejecutado | No recorta historial ni viola restricciones; exige resolver excedente |
| A15 | Un usuario registra avance mientras otro revisa | Publicación detecta el cambio y reevalúa el impacto |
| A16 | Falla durante publicación | No hay revisión vigente parcial ni alcance mezclado |
| A17 | 25 % global de producción | No declara automáticamente cinco torres listas |
| A18 | Producción común asignada después a torres | Conserva el total sin registrar otro avance |
| A19 | HH solo a nivel OT | No muestra HH reales por torre inventadas |
| A20 | Entrega de cinco, despacho de tres | Quedan dos pendientes; evidencia del despacho inmutable |
| A21 | Intentar reservar/despachar dos veces lo mismo | Servidor rechaza el exceso, incluso con concurrencia |
| A22 | Falta documento obligatorio o cobertura | Liberación muestra faltante y responsable; impide salida según regla |
| A23 | Cambio relevante después de liberar | Exige revisión de la liberación afectada |
| A24 | R02 posterior a un despacho R01 | Conserva exactamente lo documentado en el despacho |
| A25 | Usuario sin permiso de costos | No recibe costos por ninguna vista, exportación o historial nuevo |
| A26 | Migración del legado | Conserva IDs, eventos, HH y costos; reporta lo no distribuible |
| A27 | Intentar nueva ejecución en OT cerrada | Requiere reapertura/ampliación explícita; no elude el ciclo de vida |
| A28 | Revisión aumenta peso y baja porcentaje | Explica el cambio de alcance y preserva la lectura histórica |

Validar estas situaciones con pruebas de servicios/API y los recorridos principales en interfaz. Las pruebas destructivas del repositorio solo se ejecutan contra una base desechable confirmada. Esta propuesta no ejecutó pruebas ni migraciones.

## 16. Decisiones pendientes antes de implementar reglas definitivas

1. Aclaración documental del 40 frente a las 20 torres y unidad correspondiente.
2. Año y condiciones exactas de las cuatro entregas; códigos reales de sites y estructuras cuando existan.
3. Nivel real de identificación en planta: por torre, grupo o piezas comunes. El sistema debe aceptar la verdad disponible sin simular precisión.
4. Formato habitual de Excel y disponibilidad de una clave estable; posibilidad de incluirla en futuras exportaciones.
5. Responsables y permisos para confirmar alcance, aprobar cambios, liberar y despachar; aprobaciones externas aplicables.
6. Definiciones técnicas aprobadas de prearmado, controles, cobertura documental y aceptación, incluidas unidades y códigos de pintura.
7. Reglas de reapertura y cambios sobre estructuras ya entregadas.

Estas decisiones no impiden revisar el flujo ni preparar su base técnica; sí condicionan la publicación de alcance real y las reglas de aceptación del proyecto.

## 17. Archivos del repositorio involucrados

Inventario orientativo para implementación; contrastar nuevamente antes de editar.

- `backend/services/ot_origin_document_service.py`: extracción/confirmación, preservación del origen y actualización estable de subOTs.
- `backend/models/catalogo_ot.py`: subOT documental y relaciones nuevas fuera de la tabla OT congelada.
- `backend/models/produccion.py`: PL, componentes, revisiones, relaciones y restricciones de cantidades.
- `backend/controllers/produccion_controller.py`: importación actual y protección contra sustitución con historial.
- `backend/services/scope_integrity.py`: guardas que deben mantenerse hasta disponer de revisiones seguras.
- `backend/services/production_execution_service.py`: identidad de ejecución y comandos existentes.
- `backend/services/production_labor_service.py`: HH/costos como hechos conservados.
- `backend/services/production_progress.py`: fuente común para pesos y avance vigente.
- `backend/read_models/dashboard_read_model.py`: métricas y cobertura tras la evolución del alcance.
- `frontend/src/features/orders/components/OriginDocumentField.tsx`: revisión de datos documentales y discrepancias.
- `frontend/src/features/production/components/PackingListManager.tsx`: carga inicial y flujo de nuevas revisiones.
- `frontend/src/features/production/components/PackingListRail.tsx`: navegación de PL y contexto de estructuras/sites.
- `frontend/src/features/orders/OrderWorkspacePage.tsx`: integración de alcance, documentos y entregas.

El objetivo de este reajuste es mantener lo que el MES ya registra bien y dar una relación explícita a sus datos. La IA puede añadirse después para consultar esos hechos; no es un requisito para implementar este flujo.

## 18. Estado de implementación

### Fase 1 — base de alcance (revisión `20260928_0073`)

Implementado:

- Sub-OT estable: al volver a confirmar el documento se actualiza por `id` o número exacto; la que deja de figurar se borra solo si nada la referencia y, si no, queda `RETIRADA` (A03).
- Alcance operativo por Sub-OT o directo sobre la OT, por estructuras o por cantidades, que nace en borrador (A01).
- Aclaraciones append-only que conservan el valor documental junto al confirmado; confirmar exige cantidad, unidad, motivo y referencia (A02).
- Estructuras con identidad estable, creadas en serie o por lista con vista previa, con código único en la OT (también si está retirada) y límite en la cantidad confirmada (A04).
- Sites registrados con contexto de cliente, código único por cliente y confirmación explícita de homónimos; asignación en bloque con historial append-only y motivo al reasignar (A05, A06).
- Bloqueo por ciclo de vida: una OT cerrada, cancelada o archivada no cambia su alcance, y una completada no lo amplía (A27).
- Permisos `ot.scope.edit` y `ot.scope.confirm` para `administrador_sistema` y `produccion_oficina`.
- Pestaña «Alcance» en el detalle de la OT. El `site` en texto libre de los Packing List se muestra como referencia, sin convertirlo.

Pendiente, fuera de esta fase:

- Revisiones R01/R02 seguras del Packing List (fase 2).
- Correspondencia revisable de los sites de texto libre de los PL con los sites registrados (§13, etapa C).
- Edición y desactivación de sites; asignar `planeamiento` a los permisos nuevos si el negocio lo decide (§11).
- Entregas, requisitos y liberación (fases 4 y 5).

### Avance por estructuras (revisión `20260928_0074`)

Decisiones del dueño (28/09/2026): las cantidades del PL plantilla son el total de las estructuras que cubre; un lote puede mezclar tipos si es el mismo proceso; el lote se registra en Producción de la OT; una fila que llega al total sin sesiones abiertas queda COMPLETADO.

Implementado:

- Tipos de estructura (A, B…) con su plantilla: un Packing List de la misma OT. Varias estructuras y tipos pueden compartir plantilla.
- Cobertura del PL: al vincular la plantilla se fija qué estructuras cubren sus cantidades (N). Cantidad por estructura = cantidad del PL ÷ N; las marcas que no se reparten exacto se informan y quedan fuera. La cobertura se congela en cuanto hay avance atribuido.
- Avance por lote en Producción: proceso, estructuras (chips y atajos por tipo o pendientes), estructura completa o marcas elegidas, vista previa automática. La fila de avance por componente y proceso sigue siendo el total único; el desglose por estructura vive en un libro append-only. Primero se atribuye el avance que ya existía sin estructura, después se registra lo nuevo. Precedencia por fila y por estructura. Un lote = un evento de auditoría. Sin sesiones ni horas inventadas.
- Anulación de un lote con motivo, mediante ajustes compensatorios; bloqueada si un proceso posterior depende de ese avance.
- Estado por estructura y proceso («Armado 2/4 · falta T03–T04»).
- Pestaña Alcance rediseñada: riel de resumen, alcance confirmado en tabla, tipos y plantillas, estructuras agrupadas por tipo y site con selección múltiple y acciones en bloque.

Pendiente:

- Más de una plantilla por estructura (p. ej. torre + pernería común).
- Atribuir a estructuras, de forma explícita, avance antiguo cargado sin estructura sin registrar un proceso nuevo.
- Cambios de cobertura con avance ya atribuido: requieren la revisión del PL (fase 2).
