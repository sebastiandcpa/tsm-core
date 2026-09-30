# Auditoría: fotografías, tareo, OT, reporte fotográfico y producción

Fecha: 30 de septiembre de 2026. Fuente: repositorio local, rama `redesign/erp-plant-ui`, commit de referencia `44b1e70`. Estado: auditoría y propuesta; automatización todavía no implementada.

Se revisaron modelos, servicios, permisos, pantallas, migraciones y pruebas. No se inspeccionó el despliegue de app.tsmcore, sus migraciones aplicadas ni su contenido real de Google Drive. Las capacidades descritas como actuales se comprobaron en este código, no en producción. Algunos documentos antiguos aún describen tareo y sesiones como futuros; para esta auditoría prevalece el código actual.

## 1. Decisión propuesta

La idea es viable: una fotografía conserva su fecha y hora de captura y recibe los identificadores de sus participantes. Al registrar después los intervalos de trabajo de esas personas, la aplicación determina la OT y el proceso correspondientes y publica la evidencia automáticamente cuando existe una coincidencia inequívoca.

No hace falta seleccionar la OT al tomar cada foto. Sí hace falta subir la imagen a una bandeja común de la aplicación y guardar las etiquetas como datos asociados a ella. Si la foto permanece únicamente en el teléfono, el servidor no puede procesarla.

La pieza central que falta es el **tramo de trabajo declarado**: persona + inicio + fin + OT + proceso. El tareo actual conoce fecha y cantidad de horas, pero no los intervalos del día. Registrar «4 horas en OT A y 3 en OT B» no permite decidir a cuál pertenece una foto tomada a las 10:35.

```mermaid
flowchart TD
    A[Foto con fecha, hora e IDs de personas] --> B[Bandeja de fotografías pendientes]
    C[Tareo con tramos por persona, OT y proceso] --> D[Buscar coincidencias a la hora de captura]
    B --> D
    D --> E{Destino único y consistente}
    E -->|Sí| F[Publicar una sola referencia en la OT]
    E -->|Faltan datos o hay conflicto| G[Revisión de la excepción]
    F --> H[Preparar reporte agrupado por proceso]
    C --> I[Horas y costo de mano de obra]
    C --> J[Elegir piezas o estructuras trabajadas]
    J --> K[Confirmar cantidades una sola vez]
    K --> L[Avance y trazabilidad de producción]
```

La publicación de evidencia, la imputación de horas y la declaración de cantidad fabricada siguen siendo hechos diferentes, aunque compartan contexto y se capturen desde un mismo flujo.

## 2. Qué existe y qué falta

| Área | Comprobado en el código actual | Brecha para la propuesta |
|---|---|---|
| Identidad del trabajador | `personal_produccion.id`, código de trabajador, documento, puesto y línea | Etiquetar fotos con referencias a esas fichas; no identificar trabajadores por nombres escritos libremente |
| Fotografías por OT | Referencias a Drive, OT, autor, orden y fecha de captura | Falta una fotografía pendiente sin OT, sus participantes y su proceso |
| Fecha de la foto | Lectura de nombres Timestamp y lectura de metadatos de Drive | Unificar la fecha, su zona horaria y su procedencia antes de cruzarla con el tareo |
| Subida de imágenes | Desde la app se puede crear automáticamente la carpeta de OT y `FOTOGRAFIAS` | El flujo exige conocer la OT; todavía no admite una bandeja que la determine después |
| Tareo diario | Persona, fecha, OT/proceso o centro de costo, horas, tipo de hora y costo histórico del registro | No guarda inicio/fin del trabajo ni vínculos a fotos; la pantalla tampoco recibe intervalos |
| Producción | Componentes del packing list, rutas, avances por proceso, responsables, apoyos y sesiones | El tareo diario de planta no selecciona componentes; falta compartir su contexto con la evidencia y la ejecución |
| Avance por estructuras | Servicio para declarar un proceso en varias estructuras y conservar sus cantidades e historia | Falta asociar ese hecho a tramos y fotos; puede reutilizarse al ampliar producción |
| Reporte fotográfico | Selector de fotos de la carpeta de Drive, procesos, descripciones, recortes y varias plantillas | La clasificación de fotos se hace en el reporte; no se hereda del tareo. El borrador está en el navegador |
| Asistencia | Vínculo explícito entre ficha del marcador y ficha de producción; comparación de horas | La marcación de entrada/salida no indica en qué OT estuvo cada persona |
| Costos | Horas y costo de mano de obra por OT/proceso/persona; registros sin tarifa quedan pendientes de valorizar | Esto no constituye todavía el costo completo de planta ni un costo exacto por pieza |

Una foto subida temporalmente dentro del editor de reportes no se almacena en Drive ni en la OT. Por tanto, ese mecanismo no sirve como bandeja duradera de evidencia.

## 3. Hallazgos que condicionan la automatización

### H1 — Faltan intervalos de trabajo

**Prioridad alta.** `RegistroTareoProduccion` guarda `fecha_trabajo` y `horas_trabajadas`, sin inicio y fin. La API diaria acumula una fila por persona, fecha, destino y tipo de hora. Ese acumulado debe conservarse para horas y costos, acompañado por el detalle de los tramos que lo originaron.

Se deben aceptar varios tramos por persona en un día, incluso para la misma OT/proceso. Los tramos de diferentes destinos no pueden superponerse para esa persona. Refrigerios, pausas y turnos que cruzan medianoche necesitan tratamiento explícito; la fecha de trabajo no puede reemplazar el instante de captura.

Fuentes: [modelo de tareo](../backend/models/produccion.py#L1443), [registro diario](../backend/services/production_labor_service.py#L302), [formulario actual](../frontend/src/features/labor/LaborPage.tsx#L278).

### H2 — Las fechas actuales tienen significados y conversiones diferentes

**Prioridad alta.** `capture_datetime` lee EXIF sin zona horaria y, si falta, utiliza la creación del archivo en Drive. En este último camino convierte a la zona del servidor y quita la información de zona. Por otra parte, la publicación de fechas trata los valores sin zona como UTC.

La sonda de auditoría comprobó que un EXIF `2026:09:30 10:35:00` termina publicado como `10:35 UTC`, que en Lima se ve a las `05:35`. Si esa cámara registraba las 10:35 locales, el cruce seleccionaría un tramo equivocado o no encontraría ninguno. La prueba demuestra el comportamiento del código; la zona real de cada cámara no fue inspeccionada.

Además, la fecha efectiva de la galería se obtiene del nombre Timestamp o de la publicación, sin utilizar la columna `fecha_captura` ya almacenada. Una foto con EXIF válido y un nombre convencional puede agruparse por el día de publicación.

La solución debe conservar fecha original, fuente, zona y fecha normalizada. La creación/subida en Drive es una fecha de almacenamiento: no basta para asignar automáticamente una foto a un trabajo anterior. Una fecha visible impresa en los píxeles tampoco es un dato estructurado por sí sola. Si se usa lectura automática de ese texto, debe quedar como dato sugerido hasta verificarlo.

Fuentes: [lectura de Drive](../backend/services/drive_picker.py#L199), [fecha efectiva](../backend/services/photo_dates.py#L82), [publicación del dato](../backend/controllers/gestion_ot_controller.py#L262).

### H3 — La publicación reemplaza toda la selección

**Prioridad alta con dos colaboradores.** La operación borra las filas publicadas de la OT y vuelve a crearlas con la selección recibida. Reproducción local: ambos operadores parten de la foto A; uno publica A+B y el otro envía su selección antigua A+C. El resultado queda A+C: B se retira del seguimiento, aunque su archivo siga en Drive.

Esto también impide usar esas filas como identidad duradera para nuevos vínculos a tareo: se reconstruyen al publicar. Se necesita una identidad estable de la evidencia y operaciones de agregar/retirar referencias individuales, con control de versión para cambios de selección y orden.

Fuentes: [reemplazo del conjunto](../backend/controllers/gestion_ot_controller.py#L533), [cliente de publicación](../frontend/src/features/orders/api.ts#L136).

### H4 — Reintentar una carga puede volver a sumar horas

**Prioridad alta.** La API diaria interpreta una nueva carga como horas adicionales. Reproducción local con el rol de planta: enviar dos veces el mismo pedido de 2 horas termina con 4 horas imputadas. Es coherente con el comportamiento actual de «agregar horas», pero necesita protección al incorporar reintentos automáticos, fallos de conexión y dos personas completando el cierre.

Cada alta de tramo debe tener una clave de operación que haga que su reenvío devuelva el mismo resultado. Editar un tramo requiere su versión actual. Las validaciones de solapamiento y total diario deben serializarse por persona/jornada; el bloqueo actual por OT no asegura esa protección cuando se trabaja en OTs diferentes. La concurrencia real en PostgreSQL no se ensayó en esta auditoría.

Fuente: [acumulación de horas](../backend/services/production_labor_service.py#L302).

### H5 — El rol de planta puede tarear, pero no subir/publicar fotos por las rutas actuales

**Prioridad alta para el acceso previsto.** El catálogo concede a Producción Planta consulta de OT y consulta/gestión de tareo. Las rutas actuales de subida/publicación de fotografías exigen `production.edit`, que ese rol no posee.

La nueva bandeja necesita una capacidad de captura de evidencia para los colaboradores. La publicación automática debe validar el destino en el servidor, con trazabilidad de la operación, sin concederles por ese motivo edición general de producción, gestión de usuarios o tarifas. Los costos permanecen bajo su permiso específico.

Fuentes: [rol de planta](../backend/utils/rbac_catalog.py#L219), [subida actual](../backend/controllers/gestion_ot_controller.py#L310), [API de tareo](../backend/controllers/production_labor_controller.py#L514).

### H6 — Guardar una foto en la OT no clasifica por sí solo el reporte

**Prioridad media.** La galería del reporte consulta la carpeta de Drive. Su respuesta lleva identificador, nombre y enlaces; no lleva participantes ni proceso del tareo. El borrador del reporte guarda las selecciones por proceso en `localStorage`, de modo que no es un borrador compartido entre los dos colaboradores.

El reporte debe consultar también la clasificación validada de la evidencia y preparar su selección por proceso y período. Las fotos históricas sin clasificación conservan selección manual. La revisión editorial, los recortes y la elección de fotos siguen disponibles; el documento final no tiene que incluir todas las imágenes capturadas. El cliente admite 40 fotos por reporte y el servidor usa 40 como límite predeterminado configurable; el valor del despliegue no se verificó.

Si la bandeja usa una carpeta central de Drive, tras resolver la OT hay que adaptar también el almacenamiento y la comprobación de pertenencia: el generador actual exige que el archivo pertenezca a la carpeta de esa OT. Cambiar solamente una referencia en la base no completa el flujo.

Fuentes: [galería del reporte](../backend/controllers/reporte_fotografico_controller.py#L807), [borrador](../frontend/src/features/reports/usePhotoReportDraft.ts#L123), [límite del cliente](../frontend/src/features/reports/api.ts#L80), [generador](../backend/controllers/api_v1_controller.py#L1847).

### H7 — Las fotos y las horas no determinan cantidades ni todo el costo de planta

La evidencia puede heredar quién trabajó, cuándo, OT y proceso. Para registrar producción faltan la marca/componente o estructura y la cantidad trabajada en ese proceso. Una foto de tres personas soldando no demuestra tres piezas terminadas ni prueba que todo el componente terminó.

El costo de mano de obra disponible se calcula con horas × tarifa guardada en el registro. Sin jornal/base configurados queda pendiente de valorizar. Para hablar de costo completo deben incorporarse consumos reales de materiales, servicios externos, consumibles, equipos y el criterio de gastos indirectos que corresponda. No se encontró en los modelos y servicios revisados una consolidación completa de esos conceptos.

La tarifa actual se toma al registrar y se conserva en el registro: las cargas retrospectivas necesitan una política de tarifa vigente en la fecha trabajada si se quiere precisión histórica. Las reglas actuales de jornada, extras y recargo son reglas del producto; esta auditoría no certifica su tratamiento laboral o contable.

Fuentes: [tarifa y costo](../backend/services/production_labor_service.py#L243), [avance por estructuras](../backend/services/structure_progress_service.py#L386), [ejecución](../backend/services/production_execution_service.py#L883).

## 4. Flujo operativo recomendado

1. **Captura.** Tomar la foto con Timestamp o con el flujo futuro de la app. Seleccionar uno o varios trabajadores del directorio, con nombre y código visibles. La app guarda sus IDs como metadatos de la imagen. Se puede reutilizar una cuadrilla mientras siga siendo la misma, manteniendo visibles sus participantes.
2. **Bandeja.** Subir las imágenes a una bandeja de «Pendientes de OT». Esta debe aceptar varias fotos sin exigir elegir una OT ni crear carpetas manualmente. Los originales quedan identificados de forma estable.
3. **Cierre del tareo, a las 16:00.** Para cada persona registrar fecha, desde/hasta, OT y proceso. Permitir copiar un tramo a una cuadrilla, confirmar sus participantes y corregir las diferencias individuales.
4. **Cruce.** Al guardar o modificar los tramos, buscar las fotos pendientes de esas personas y esos instantes. Hacer lo mismo cuando llega una foto después del tareo.
5. **Publicación.** Cuando todos los participantes etiquetados tienen un destino compatible e inequívoco, registrar una sola evidencia en la OT y conservar el proceso. Crear/resolver las carpetas y completar el almacenamiento necesario de forma automática.
6. **Excepciones.** Mostrar solamente lo que no pudo resolverse: falta un tramo, personas en OTs diferentes, procesos incompatibles, fecha dudosa o intervalos superpuestos. La decisión manual conserva motivo y autor.
7. **Reporte.** Preparar las fotos del período agrupadas por proceso. Revisar la selección y generar el documento.
8. **Producción.** Cuando se conozca qué se trabajó, seleccionar la marca del packing list o las estructuras y declarar la cantidad del proceso. Vincular ese hecho con los tramos y la evidencia.

Agregar el ID de las personas al nombre del archivo no es recomendable: la lectura actual de Timestamp exige exactamente 13 dígitos antes de la extensión. Un nombre como `1786980558188_131_208.jpg` ya no cumple ese contrato. La aplicación debe conservar el nombre original y guardar las etiquetas por separado. El nombre escrito sobre la imagen puede ser una presentación adicional, sin convertirse en la clave de integración.

## 5. Reglas del cruce automático

- Usar un instante de captura con procedencia conocida y zona resuelta. La fecha de subida no sustituye la de captura.
- Para cada participante, buscar los tramos donde `inicio <= captura < fin`. El límite final exclusivo evita que una foto a las 12:00 coincida simultáneamente con un tramo que termina y otro que empieza a esa hora.
- Cada participante debe tener un único destino compatible. La suma de horas del día o el cargo habitual no permite deducir una OT.
- Con varias personas, todas deben conducir a la misma OT y al mismo proceso para el camino automático inicial. No elegir por mayoría ni por proximidad horaria. Si las personas sólo aparecen de fondo y no participan del trabajo documentado, sus etiquetas deben poder corregirse.
- Si falta información, conservar la foto pendiente. Las horas pueden registrarse aunque no tengan foto; no todos los trabajos producen evidencia visual.
- Una foto compartida es una sola foto, vinculada a varios participantes/tramos. No se vuelve a subir ni se publica una vez por cada persona.
- Los centros de costo sin OT conservan su propio destino. No asignarlos a una orden para forzar una publicación.
- Corregir o anular un tramo obliga a revisar sus asociaciones. Si el destino deja de estar respaldado, retirar la publicación automática vigente hasta resolverla, conservando archivo e historia del vínculo.
- Una coincidencia temporal valida una asociación operativa bajo datos declarados; no certifica cantidad terminada, calidad ni todas las horas de trabajo a partir de una foto.

**Ejemplo conceptual:** foto tomada a las 10:35 con trabajadores 131 y 208. Ambos tienen un tramo 07:00–12:00 en OT A / Armado. La aplicación la publica una sola vez en OT A y la clasifica como Armado. Si el trabajador 208 figura en OT B a esa hora, la foto queda en revisión. Si sólo se registraron totales de horas, todavía no hay base suficiente para elegir el destino.

## 6. Datos e integración que se necesitan

Estos nombres son conceptuales; no se han creado tablas ni migraciones.

| Entidad | Datos mínimos y función |
|---|---|
| Evidencia fotográfica estable | ID, archivo Drive, nombre original, fecha original, fecha normalizada, fuente/zona, estado, autor de captura/carga cuando se conoce. Puede estar pendiente sin OT |
| Participantes de la evidencia | Vínculo entre foto y `personal_produccion.id`; admite varias personas. Conserva quién etiquetó/corrigió |
| Tramo de tareo | ID, trabajador, inicio/fin, fecha de trabajo, OT/proceso o centro de costo, horas imputadas, clave de operación y versión |
| Relación tramo–tareo | Explica qué parte del tramo alimenta cada registro oficial de horas; contempla que un tramo se divida entre jornal y extras y que varios tramos formen un acumulado |
| Asociación de evidencia | Foto, tramos, OT/proceso, estado, regla aplicada, versión, autor y motivo de cualquier corrección |
| Contexto de producción | Componentes/estructuras, proceso y cantidad confirmada, con referencias al hecho de producción ya existente y a sus evidencias |

Debe haber **una sola fuente para sumar horas y costos**. El detalle de tramos explica el tareo oficial; no agrega un segundo total que se sume al primero. El intervalo físico y las horas imputadas pueden diferir por pausas o reglas de ajuste: hay que conservar esa diferencia y su motivo, sin cambiar el instante de la foto para cuadrar la planilla.

Se recomienda mantener las sesiones MES actuales para medición iniciada realmente por el operador. Los tramos declarados después del turno no deben crear sesiones ficticias ni retrofechar eventos de producción.

El guardado del tareo y la solicitud de asociación pueden formar una transacción de base de datos. Las operaciones de Drive requieren estados duraderos y reintentos: un fallo de almacenamiento no debe hacer perder horas ni anunciar una foto como publicada. Tras resolverse la OT, la primera versión puede trasladar el archivo a `FOTOGRAFIAS` preservando su ID; cualquier cambio posterior de OT requiere la misma comprobación de pertenencia. No se debe habilitar acceso a archivos arbitrarios de Drive para evitar ese paso.

## 7. Conexión con packing list y costos por pieza

La relación buscada es trabajador → tramo → OT/proceso → componente o estructura → hecho de producción, acompañada de fotos. Se reutilizan los componentes y avances existentes: no se crean piezas ni filas de avance por cada trabajador.

La pantalla puede mostrar sólo marcas del packing list de esa OT cuyo proceso sea aplicable. Cuando la actividad cubra estructuras iguales completas, puede reutilizarse el avance por estructuras. Si no se conoce la marca o cantidad, se registra el tareo y queda pendiente ese detalle; no se inventa.

Para varias personas trabajando juntas, la cantidad producida se declara **una sola vez** y se relaciona con todas. Dos personas que trabajan 3 horas aportan 6 horas hombre; si terminan 4 piezas, el avance sigue siendo 4 piezas.

Las horas y el costo por OT/proceso ya se pueden obtener del tareo. Para atribuirlos a piezas, un tramo puede necesitar reparto entre varios componentes. La suma del reparto no puede superar las horas y el costo originales. Un reparto por peso o por cantidad es una estimación y debe presentarse así; el costo directo medido por pieza requiere una asignación de esfuerzo real a esa pieza o lote.

## 8. Orden de implementación

| Etapa | Entrega concreta | Condición de salida |
|---|---|---|
| 1. Base del cruce | Fecha de captura consistente, identidad estable de fotos, operaciones de publicación que no reemplacen aportes ajenos, tramos de tareo e idempotencia | Reenvíos y trabajo de dos colaboradores no duplican horas ni retiran fotos ajenas |
| 2. Automatización principal | Bandeja sin OT, etiquetas de personas, coincidencia por intervalos, almacenamiento y publicación automática, cola de excepciones, permisos de planta | Una foto inequívoca se publica al existir ambos datos, independientemente del orden en que llegaron |
| 3. Reporte | Heredar clasificación por proceso y filtrar por período; conservar selección editorial y compatibilidad con fotos antiguase | Generar el reporte sin volver a clasificar cada foto nueva |
| 4. Producción | Selección de componentes/estructuras, cantidad confirmada y vínculos compartidos | Registrar el hecho una vez y consultar personas, horas y fotos asociadas |
| 5. Costeo ampliado | Reparto de esfuerzo por pieza/lote, tarifas por vigencia y consumos/gastos faltantes | Distinguir costo medido, costo estimado y registros pendientes |

Para el primer uso de las dos cuentas de planta, el rol actual ya permite tarear. La captura de evidencia y la asignación automática requieren implementar las etapas anteriores. Mientras eso ocurra, conviene repartir qué trabajadores completa cada colaborador para reducir cargas repetidas; esa organización no reemplaza los controles técnicos.

## 9. Criterios de aceptación del piloto

1. Foto antes del tareo y foto después del tareo producen el mismo vínculo.
2. Una persona en dos OTs el mismo día se resuelve por intervalo, no por totales diarios.
3. Varias personas con el mismo destino publican una sola foto; destinos distintos quedan pendientes.
4. Foto con fecha dudosa, trabajador sin tramo o trabajo sin OT no se asigna a una orden por suposición.
5. Cambios de OT, proceso o anulación conservan historia y actualizan la asociación vigente.
6. Una foto en el límite de dos tramos se resuelve una vez; refrigerios, pausas y medianoche se prueban explícitamente.
7. Reenviar la misma operación no suma otra vez horas, fotos ni cantidades.
8. Dos colaboradores editando la misma persona reciben un conflicto verificable; trabajando en personas diferentes no se retiran fotos mutuamente.
9. Los registros históricos sin intervalos continúan funcionando y no generan intervalos inventados.
10. Los colaboradores capturan y tarean dentro de sus capacidades; el servidor no les entrega costos o tarifas sin permiso.
11. Un fallo de Drive conserva el tareo y muestra estado pendiente; un reintento completa la publicación una sola vez.
12. El reporte hereda procesos validados; las imágenes antiguas y los recortes conservan su comportamiento.
13. Varios participantes no multiplican cantidades. Las asignaciones de horas por piezas no duplican el costo oficial.

## 10. Verificación realizada

**Pruebas existentes:** 81 aprobadas en 94,69 segundos, sobre un archivo SQLite nuevo y desechable indicado explícitamente como base de pruebas. Archivos: `test_photo_dates`, `test_tracking_photo_payload_dates`, `test_tracking_photos`, `test_drive_uploads`, `test_tareo_diario`, `test_attendance_labor_comparison`, `test_structure_batches` y `test_photo_report_temporary_images`.

**Sondas adicionales:** 2 reproducciones aprobadas en 2,14 segundos sobre otra base local desechable: reenvío de 2 horas produce 4; publicación A+B seguida por selección antigua A+C retira B. Estas sondas comprueban los riesgos existentes; no significan que hayan sido corregidos. El archivo temporal de las sondas se retiró tras verificarlo.

**Fecha:** comprobación directa de EXIF 10:35 sin zona → publicación 10:35 UTC → visualización 05:35 en Lima. La zona de las fotos reales permanece sin verificar.

Las pruebas de publicación emitieron advertencias de SQLAlchemy por reemplazar objetos del mismo identificador durante la reconstrucción de las filas. Refuerzan la necesidad de una identidad estable; no hicieron fallar la suite seleccionada.

**Sin verificar:** estado del despliegue, migraciones reales, contenido y permisos efectivos de Drive, concurrencia en PostgreSQL, cámaras/teléfonos reales y recorrido visual del nuevo flujo. No se modificó código funcional ni se desplegó la propuesta. La auditoría entrega un diseño realizable y evidencia de los puntos que deben resolverse antes de activarlo.

## 11. Seguimiento de implementación local

Después de la auditoría se implementaron las etapas 1 y 2 en el código local: tramos de tareo, identidad estable de publicaciones, protección de reintentos, bandeja con trabajadores y captura, cruce automático y revisión posterior a cambios del horario. Los contratos y límites están documentados en `PRODUCTION_LABOR_INTERVALS.md` y `PHOTO_INBOX.md`. La descripción de riesgos y sondas anteriores conserva su valor como diagnóstico del estado auditado.

Validación de la segunda entrega: 115 pruebas de servidor aprobadas sobre SQLite nuevo y desechable; 88 pruebas de interfaz y compilación aprobadas. Prueba visual en el navegador local: subir la foto de Ana a las 08:45 publica en DEMO-0001 / Armado; guardar el tramo de Carla de 08:00 a 10:00 publica su foto de las 09:00; anular ese tramo vuelve a dejarla pendiente. La revisión visual de fecha y bandeja tuvo disposición `ship` después de retirar la envolvente anidada del selector de fecha.

El almacenamiento de esta demo es simulado. No se migró la base real, no se escribió en Drive real y no se realizó un despliegue. Permanecen pendientes la activación y prueba con la integración real, la concurrencia sobre PostgreSQL y las etapas de reporte por proceso, vinculación con piezas y costeo ampliado.


## 12. Galería diaria y envío revisado por lote — 30/09/2026

Se implementó localmente la evolución solicitada: mes/días con conteos, selección del día independiente del reloj, carga de hasta 50 archivos sin identificación previa, galería con selección múltiple, asignación atómica de trabajadores y revisión de OT/proceso antes del envío. La autorización vuelve a validar el tareo; los incompletos permanecen pendientes. Drive mueve el mismo ID desde mes/día hacia Fotografías de la OT y la vista de origen conserva sus referencias. La demo usa un adaptador simulado.

0079 agrega día estable, carpeta de origen y autorización; sigue a 0077, mientras Comercial 0078 ya está publicado aparte. No hubo commit, push ni despliegue de esta fase. La capacidad de 0078 no se confunde con los tramos/bandeja locales. La documentación vigente está en PHOTO_INBOX.md.

Prueba de UI real: identificar juntas las fotos de Ana a las 08:30 y 10:30, revisar DEMO-0001/Armado y DEMO-0002/Armado, enviar dos y comprobar publicaciones y conteo 3/2. Carla permanece pendiente. Validación automatizada: 51 pruebas backend distintas, 6 de galería y 25 de tareo; compilación correcta. El packing list sigue fuera de esta entrega.
