# OT → fin de fabricación: flujo implementado y condiciones

Revisión: 1 de octubre de 2026. Describe el código disponible en este repositorio, no un proceso de negocio ideal ni una prueba de la instalación en producción. Los números P1–P8 y R1–R8 permiten señalar correcciones concretas.

**Precondición** significa lo que debe cumplirse antes de aceptar una acción. Los rombos son decisiones; las flechas «No» muestran qué corregir o qué queda pendiente.

## Flujo general

```mermaid
flowchart TD
    A([Inicio]) --> B["P1. Crear OT: manual o desde PDF revisado"]
    B --> C{"¿Datos válidos y código único?"}
    C -- No --> B
    C -- Sí --> D["OT guardada y abierta"]
    D --> E["P2. Crear PL y activar ruta de la OT"]
    E --> F{"¿Ruta activa si hay fabricación y datos importables?"}
    F -- No --> E
    F -- Sí --> G["Importar y revisar clasificación del Packing List"]
    G --> H{"¿Categoría del elemento?"}
    H -- Suministro --> I["Seguimiento en almacén: fuera del avance de fabricación"]
    H -- Fabricación --> J{"P3. ¿Cómo registrar el trabajo?"}
    J -- Elemento y proceso --> K["P4A. Asignar personal e iniciar sesión"]
    K --> L{"¿Cantidad válida y precedencia cumplida?"}
    L -- No --> K
    L -- Sí --> M["Registrar avance; finalizar proceso cuando corresponda"]
    J -- Lote de estructuras --> N["P4B. Vincular tipo con PL; elegir proceso y estructuras"]
    N --> O{"¿Vista previa con marcas válidas y sin bloqueos?"}
    O -- No --> N
    O -- Sí --> P["Registrar lote: atribuir avance existente y sumar lo faltante"]
    M --> Q["P5. Recalcular avance físico de la OT"]
    P --> Q
    Q --> R{"P6. ¿OT y cada componente fabricable al 100%, con avance calculable?"}
    R -- No --> J
    R -- Sí --> S{"¿Quedan sesiones físicas abiertas o pausadas?"}
    S -- Sí --> T["Finalizar las sesiones pendientes"]
    T --> S
    S -- No --> U["P7. Marcar producción como terminada: permiso y versión vigente"]
    U --> V(["Fin de fabricación: COMPLETADA; OT sigue abierta"])
    V -. Acción posterior .-> W["P8. Cerrar OT: permiso específico"]
    W --> X(["OT CERRADA"])
```

Crear el PL vacío y preparar la ruta pueden hacerse en distinto orden. Para importar elementos de fabricación desde el gestor actual debe existir una ruta activa. Una OT antigua puede tener una ruta heredada; el dibujo muestra la preparación habitual de una OT nueva.

El alcance, la planificación, el tareo, las fotos y las incidencias se gestionan en paralelo. El alcance con estructuras y plantilla sí se necesita para la vía P4B; no es una barrera general para P4A.

## Condiciones de preparación: P1–P3

| Paso | Acción y precondiciones actuales | Si no se cumplen / resultado |
|---|---|---|
| P1 | Crear con permiso de creación: código único de 3–50 caracteres, cliente e inicio obligatorios; término opcional, igual o posterior al inicio. PDF opcional y revisado antes de guardar. | Rechaza datos inválidos o código repetido. El formulario propone «No Empezado», pero admite otros estados manuales. |
| P1 | Guardar identidad, origen/documento cuando exista y auditoría. | No crea automáticamente un estado operativo BORRADOR, PREPARACION o EN_EJECUCION. |
| P2 | Crear PL con nombre único dentro de la OT; puede haber varios. OT disponible y producción modificable. | Rechaza OT archivada o producción COMPLETADA/CERRADA/CANCELADA. |
| P2 | Preparar ruta: seleccionar procesos, ordenarlos y asignar pesos. Borrador admite suma inferior a 100%; activar exige procesos válidos y suma exactamente 100%. | Sin activación no se confirma la importación habitual con fabricación. La ruta propia activa se aplica a todos los fabricables de la OT. |
| P2 | Importar Excel: primera hoja, encabezado reconocible, componentes válidos y versión del PL vigente. Revisar OT de origen y clasificación. | El lector puede omitir filas sin marca fabricable o con cantidad inválida/decimal. No todo aviso bloquea la importación; revisar la vista previa. |
| P2 | Reimportar un PL sin historial operativo. | Con historial se rechaza el reemplazo. El importador actual reemplaza componentes; no constituye un editor de revisiones preservando sus identidades. |
| P3 | Fabricación recibe ruta y avances por proceso. Pernería, cables, vientos y otros suministros siguen su control de almacén. | Los suministros no suman al porcentaje de fabricación. La clasificación depende de las secciones reconocidas del Excel; debe revisarse. |

La fabricación sin peso puede importarse con advertencia. Que la importación se confirme no significa que se haya publicado una revisión del PL: el cierre y la ejecución actuales no exigen ese estado documental.

Planificar fechas y prioridad es opcional para ejecutar. El plan valida término ≥ inicio; cambiar prioridad o reprogramar compromiso exige motivo. Esas fechas son distintas de las fechas reales de fabricación.

## Ejecución por elemento y proceso: P4A

```mermaid
flowchart TD
    A["Seleccionar elemento y proceso de su ruta"] --> B{"¿OT y PL disponibles, fabricación aplicable y producción modificable?"}
    B -- No --> X["No permite operar"]
    B -- Sí --> C["Asignar persona activa: responsable o apoyo"]
    C --> D["Iniciar sesión de su asignación activa"]
    D --> E{"¿Sesión ABIERTA?"}
    E -- No --> F["Reanudar si está pausada"]
    F --> E
    E -- Sí --> G{"¿Delta positivo, total ≤ requerido y precedencia válida?"}
    G -- No --> H["Corregir cantidad o registrar avances anteriores"]
    H --> G
    G -- Sí --> I["Registrar cantidad: proceso EN_EJECUCION"]
    I --> J{"¿Cantidad requerida completa?"}
    J -- No --> E
    J -- Sí --> K{"¿Queda como máximo una sesión abierta o pausada?"}
    K -- No --> L["Finalizar sesiones adicionales"]
    L --> K
    K -- Sí --> M["Confirmar Finalizar proceso: cierra la última sesión si existe"]
    M --> N(["Proceso COMPLETADO"])
```

- Asignar una persona no crea horas ni cantidad. Debe estar activa; no se admite duplicar su asignación vigente ni tener dos responsables vigentes en la misma fila.
- Iniciar exige asignación ACTIVA, sin otra sesión abierta/pausada de esa misma asignación y proceso no COMPLETADO/OMITIDO/BLOQUEADO. No comprueba materiales, planificación, stand-by ni cantidades anteriores en ese momento.
- El registro normal de la pantalla **y de su comando público** exige sesión ABIERTA. El servicio interno también sirve para otros caminos que no usan sesión; eso no elimina la exigencia del comando normal.
- Puede haber varias personas trabajando en el mismo proceso. La cantidad pertenece a una única fila elemento/proceso; no se duplica por trabajador.
- Pausar no finaliza la sesión; reanudar vuelve a abrirla. Finalizar sesión no suma cantidad ni finaliza el proceso. Finalizar asignación tampoco finaliza el proceso.
- Llegar al 100% mediante registro normal deja el proceso EN_EJECUCION. «Finalizar proceso» es una acción separada y confirmada.

### Precedencia: fabricación parcial y solapada

La ruta activa determina qué procesos aplican y su orden. No existe una cadena universal que deba imponerse a todas las OT.

Si un elemento requiere 10 piezas y Habilitado lleva 4, Armado puede llevar hasta 4 aunque Habilitado todavía no haya terminado sus 10 piezas. Armado no puede pasar a 5 hasta que todos sus procesos físicos anteriores permitan esa cantidad. Una corrección de Habilitado tampoco puede bajarlo a 3 si Armado ya tiene 4.

La validación compara contra todos los anteriores/posteriores físicos aplicables; no solo el proceso inmediato. Liberación y Despacho se excluyen de esa secuencia.

### Correcciones y captura retrospectiva

Un ajuste exige motivo, cantidad entre cero y lo requerido, ausencia de sesiones abiertas/pausadas y precedencia válida. No puede restar cantidades ya atribuidas a estructuras. Puede bajar un proceso COMPLETADO y devolverlo a ejecución mientras la fabricación de la OT siga modificable; en ese caso se elimina su fecha de término.

La captura retrospectiva es otra vía disponible en el backend: declara cantidad, fechas y personal, sin crear una sesión ni inventar eventos históricos de inicio. No aparece como un formulario de captura retrospectiva en el recorrido normal revisado. Exige ausencia de sesiones abiertas/pausadas y respeta cantidades y precedencia; declarar término exige cantidad completa.

## Ejecución por lote de estructuras: P4B

1. Registrar estructuras en Alcance, asignarles tipo y vincular el tipo con un PL plantilla de la misma OT. La cobertura fija a qué N estructuras corresponden las cantidades totales del PL.
2. Elegir proceso, estructuras activas y todas o algunas marcas; consultar vista previa.
3. Cada marca debe poder repartirse exactamente: cantidad del PL ÷ N. Si no es divisible, queda excluida de esta vía y se informa; vincular la plantilla no rechaza por sí mismo esas marcas.
4. Una fila BLOQUEADO/OMITIDO no puede avanzar. Se comprueba cantidad requerida y precedencia por fila y por cada estructura. Si queda una marca bloqueada seleccionada, no se registra el lote; puede corregirse o excluirse y volver a revisar.
5. Primero atribuye a estructuras el avance ya registrado que no tenía estructura. Solo suma como producción nueva lo faltante: evita contar dos veces.
6. No exige personal, sesiones ni horas. Si llega a la cantidad requerida y no existen sesiones abiertas/pausadas del proceso, lo marca COMPLETADO automáticamente.

Con avance ya atribuido no se cambia libremente la cobertura del PL. Anular un lote exige motivo y no puede retirar una cantidad de la que ya depende un proceso posterior; deja una compensación auditable.

## Evidencia en paralelo: fechas, tareo y fotos

```mermaid
flowchart TD
    A["Trabajo realizado en la OT"] -. Registro independiente .-> B["Declarar fechas reales del elemento/proceso"]
    A -. Registro independiente .-> C["Registrar tareo: persona, OT, proceso y horas"]
    A -. Evidencia opcional .-> D["Subir fotos a galería diaria"]
    C --> E["Tramos con hora de inicio y fin, si se usa cruce de fotos"]
    D --> F["Identificar participantes y fecha/hora de captura"]
    E --> G{"¿Cada participante tiene un tramo único en la captura y todos coinciden en OT/proceso?"}
    F --> G
    G -- No --> H["Foto pendiente: identificar o revisar datos y tramos"]
    H --> F
    G -- Sí --> I["Foto LISTA: destino propuesto"]
    I --> J["Revisar y enviar explícitamente el lote diario"]
    J --> K["Publicar en OT y mover el mismo archivo en Drive"]
    K -. Si falla almacenamiento .-> L["Pendiente de reintento"]
    E -. Consulta opcional .-> M["Personas sugeridas por OT/proceso y periodo"]
    K -. Evidencia opcional .-> M
    M --> N["Elegir explícitamente a quién asignar al elemento/proceso"]
```

- Las fechas reales no pueden ser futuras; término ≥ inicio; declarar término requiere cantidad completa. Corregir fechas previamente registradas exige motivo. No crea cantidad ni horas.
- El tareo puede registrarse como horas agregadas o tramos. **Las horas agregadas sin horario no bastan para localizar una foto en un tramo.**
- Un tramo identifica persona + OT/proceso, no un elemento del PL. Debe durar más de cero y como máximo 16 horas; no puede solaparse con otro tramo activo de la persona. Los descansos se separan y un tramo nocturno puede terminar al día siguiente.
- El cruce usa inicio ≤ captura < fin. Todos los participantes deben tener un único tramo coincidente y el mismo destino. No elige por mayoría o proximidad.
- En la galería diaria, identificar o proponer destino no publica: se requiere revisar y enviar. Si después cambia el destino, esa autorización no permite publicar automáticamente en otra OT/proceso.
- También existe carga directa de fotos desde el seguimiento de una OT. Esa vía no pasa por el cruce de la bandeja diaria; el diagrama anterior corresponde a la galería diaria.
- Las sugerencias aportan contexto de OT/proceso, no prueban por sí solas qué persona fabricó un elemento concreto. La asignación sigue siendo explícita.

## Avance y fin de fabricación: P5–P8

| Comprobación | Regla actual |
|---|---|
| Avance del proceso | Cantidad completada ÷ cantidad requerida. |
| Avance del elemento | Media de los procesos físicos aplicables ponderada por sus pesos en la ruta. |
| Avance de la OT | Media de los elementos de fabricación ponderada por kg, combinando PL no archivados. |
| Elementos sin kg | Se excluyen del porcentaje agregado, pero el cierre comprueba también su avance individual. Si toda la fabricación carece de kg válidos, el agregado queda en 0 y no permite terminar. |
| Liberación y Despacho | Despacho nunca suma al avance físico. Liberación normalmente queda fuera; una ruta manual de la OT con peso explícito para Liberación puede incluirla. |
| P6: alcance | Debe existir al menos un componente fabricable; cada componente debe tener cantidad positiva y avance individual al 100%; el agregado de la OT también debe ser calculable y estar al 100%. |
| P6: sesiones | No debe haber sesiones ABIERTA/PAUSADA en procesos distintos de Liberación y Despacho, dentro de PL no archivados. |
| P7: acción | Pulsar «Marcar producción como terminada», con permiso production.complete y versión OT vigente. No ocurre automáticamente al alcanzar el 100%. |
| Resultado de P7 | Guarda estado operativo COMPLETADA, fecha de la acción y auditoría; la OT sigue abierta. Se bloquean nuevas modificaciones de producción y tareo. |
| P8: cierre | Acción posterior «Cerrar OT», con permiso ot.close, versión vigente y fabricación explícitamente COMPLETADA. Guarda CERRADA y fecha de cierre. |

El cierre actual **no exige** que todas las filas tengan estado COMPLETADO ni fechas reales de término. Tampoco exige directamente materiales disponibles, plan aprobado, fotos, horas de tareo, resolución de incidencias, levantamiento de stand-by, aprobación de calidad o despacho.

Las fechas de fin de fabricación y cierre de OT son las fechas de sus acciones, no una fecha de fin elegida por el usuario. No existe comando de reapertura de fabricación/OT en el controlador revisado.

## Puntos numerados para corregir o confirmar contigo

| ID | Comportamiento comprobado | Regla que queda por acordar |
|---|---|---|
| R1 | Estado manual «No Empezado/En Proceso/Terminado» y estado operativo son distintos. Crear/iniciar trabajo no recorre automáticamente BORRADOR → PREPARACION → EN_EJECUCION. | Qué estado debe mostrar la OT y qué acciones deben cambiarlo. |
| R2 | Se ejecuta sin exigir revisión del PL publicada, alcance confirmado, planificación completa o disponibilidad de material. | Cuáles deben ser precondiciones obligatorias de inicio. |
| R3 | La ruta admite cantidades parciales solapadas entre procesos; iniciar sesión no comprueba precedencia. | Si se permite ese solape y en qué momento debe aplicarse el bloqueo. |
| R4 | Registro normal por elemento exige persona/sesión; lote por estructuras no exige ninguna. | Si ambas vías deben pedir la misma evidencia o conservar requisitos distintos. |
| R5 | La fabricación de la OT puede terminar con filas EN_EJECUCION/PAUSADO, si cantidades están al 100% y no hay sesiones pendientes. | Si terminar fabricación debe exigir finalizar explícitamente cada proceso. |
| R6 | La UI dice que finalizar proceso es terminal, pero un ajuste justificado puede reabrirlo mientras la OT sea modificable. | Si debe cambiarse ese texto o prohibirse/restringirse la corrección. |
| R7 | Liberación puede sumar por peso en ruta manual, pero sus sesiones se excluyen del bloqueo de cierre. | Si Liberación pertenece a fabricación y si debe bloquear el cierre. |
| R8 | P7 bloquea producción y tareo; no exige fotos/horas completas y no hay reapertura de OT. | Qué evidencia debe quedar completa antes de terminar y cómo corregir omisiones posteriores. |

Estos son puntos de revisión del comportamiento; no se ha asumido cuál es tu regla de negocio correcta ni se ha cambiado la aplicación.

## Fuentes del código

- Creación, validación y formulario: [work_order_service.py](../../backend/services/work_order_service.py), [OrderFormPage.tsx](../../frontend/src/features/orders/OrderFormPage.tsx).
- Ruta/importación: [manual_ot_route_service.py](../../backend/services/manual_ot_route_service.py), [produccion_controller.py](../../backend/controllers/produccion_controller.py), [packingListExcel.ts](../../frontend/src/features/production/packingListExcel.ts), [PackingListManager.tsx](../../frontend/src/features/production/components/PackingListManager.tsx).
- Alcance y lotes: [ot_scope_service.py](../../backend/services/ot_scope_service.py), [structure_progress_service.py](../../backend/services/structure_progress_service.py).
- Comandos y ejecución: [production_execution_controller.py](../../backend/controllers/production_execution_controller.py), [production_execution_service.py](../../backend/services/production_execution_service.py), [ExecutionPanel.tsx](../../frontend/src/features/production/components/ExecutionPanel.tsx).
- Fechas, tareo y fotos: [production_work_evidence.py](../../backend/services/production_work_evidence.py), [production_labor_intervals.py](../../backend/services/production_labor_intervals.py), [photo_inbox.py](../../backend/services/photo_inbox.py), [photo_batches.py](../../backend/services/photo_batches.py).
- Porcentaje y cierre: [production_progress.py](../../backend/services/production_progress.py), [production_lifecycle.py](../../backend/services/production_lifecycle.py), [ProductionLifecycleActions.tsx](../../frontend/src/features/orders/ProductionLifecycleActions.tsx).

Verificación: lectura y contraste de frontend, controladores, servicios y pruebas existentes. No se ejecutaron operaciones sobre una OT real ni pruebas con base de datos.
