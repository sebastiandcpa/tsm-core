# Preparación de OT, alcance y Packing Lists: acuerdos de flujo

Estado: acuerdos de preparación y propuesta simplificada de PL separados por lote, con edición previa a importar. Fecha: 1 de octubre de 2026. Este documento describe el comportamiento solicitado y la alternativa recomendada para la primera implementación; no afirma que esté implementado. El recorrido actual está documentado por separado en `docs/diagrams/ot-fabricacion-actual-2026-10-01.md`.

Actualización: los cambios preparados en la rama y sus límites se documentan en [OT_FLUJO_IMPLEMENTADO_2026-10-01.md](OT_FLUJO_IMPLEMENTADO_2026-10-01.md). Las referencias a funciones pendientes más abajo conservan el acuerdo original; la base compartida todavía requiere las nuevas migraciones.

## Reglas confirmadas

1. Crear OT conserva los dos caminos: entrada manual o PDF analizado y revisado.
2. El inicio de fabricación es opcional al crear la OT. Si no se conoce, queda sin fecha; no se sustituye por la fecha de creación, emisión o inicio del documento.
3. Corregir fechas de fabricación no debe exigir una justificación obligatoria. El historial puede conservar el valor anterior, el nuevo, el autor y el momento sin obligar a escribir un motivo.
4. Primero se prepara el alcance general: Sub-OT, cantidades confirmadas, estructuras identificables y distribución en tipos. Después se preparan los PL.
5. La primera opción del gestor debe ser vincular el PL con una o varias estructuras del alcance confirmado. La alternativa explícita «Continuar sin vincular» permite un PL independiente dentro de la OT. La vinculación es recomendable, no obligatoria, y puede realizarse después.
6. Cuando existe vínculo, el gestor del PL debe mostrar ese contexto: OT, Sub-OT, descripción del alcance, cantidad confirmada, tipo y estructuras que cubre. No debe pedir transcribir de nuevo información ya confirmada. Sin vínculo, debe expresar «PL independiente» y no inventar una estructura o un site.
7. El Excel de origen puede incluir cantidades totales de varias estructuras y varias Sub-OT. La propuesta simplificada permite separarlo manualmente antes de importar o cargarlo y editar una tabla de elementos antes de confirmar. La fuente original y los cambios revisados deben ser distinguibles.
8. En la primera implementación recomendada, cada PL operativo importado representa el lote de fabricación que se desea seguir separado. Del Excel con MA = 2 se preparan dos PL operativos: lote A con MA = 1 y lote B con MA = 1. Cada uno tiene sus propias filas de elementos, procesos y avance.
9. La tabla previa permite corregir cantidades y otros datos de los elementos y excluir los que no pertenecen al lote seleccionado. Sus totales se actualizan antes de guardar. No se obliga a repartir automáticamente todo el Excel por un divisor común.
10. La captura aportada ya muestra A = 1 y B = 1. La distribución automática incorrecta comentada antes se considera resuelta por los cambios del usuario; no se presupone que siga fallando.
11. Una estructura es una unidad física independiente; un tipo agrupa diseños compartidos; un site es el destino; un lote identifica un alcance de fabricación que se sigue por separado. Dos mástiles pueden compartir diseño y procesos y estar en etapas distintas. Compartir altura por sí sola tampoco demuestra que sus piezas sean iguales.
12. El suministro comercial de una estructura fabricada no se clasifica automáticamente como compra de almacén solo porque la descripción de la OT diga «Suministro». Se distingue el producto fabricado del requerimiento de materia prima y de los accesorios comprados.
13. Un Excel conjunto puede servir como fuente para varios PL operativos separados y vinculados a sus Sub-OT/estructuras/sites. La fabricación se abre desde el PL del lote elegido. Un PL que deba seguirse con un único avance puede incluir varias estructuras; si se necesita avance independiente, se prepara otro PL operativo.
14. Para la OT 2026-0130, ambos mástiles requieren galvanizado y pintado. «Pintado diferente» se refería a ejecución y avance separados, no a colores o sistemas distintos. Un mástil puede estar en pintado mientras el otro todavía está en galvanizado. Los sites y destinos se toman de lo definido en Alcance.

## Secuencia acordada

```mermaid
flowchart TD
    A["Crear OT"] --> B{"¿Origen de los datos?"}
    B -- Manual --> C["Completar identidad y datos documentales disponibles"]
    B -- PDF --> D["Analizar PDF y revisar la información detectada"]
    C --> E["Guardar OT: inicio de fabricación opcional"]
    D --> E
    E --> V{"¿Preparación desde el alcance o PL independiente?"}
    V -- Camino habitual --> F["Preparar alcance general por Sub-OT"]
    F --> G["Confirmar cantidades e identificar estructuras"]
    G --> H["Distribuir estructuras entre tipos de diseño"]
    H --> K["Mostrar Sub-OT, tipos, estructuras y sites"]
    V -- Independiente --> W["Crear PL independiente dentro de la OT"]
    W --> I["Crear PL operativo para el lote e indicar su nombre"]
    K --> I
    I --> L["Ofrecer vínculo con Sub-OT y estructuras de Alcance"]
    L --> M{"¿Vincular ahora?"}
    M -- No --> N["Continuar sin vínculo: destino pendiente"]
    M -- Sí --> O["Seleccionar destino del lote y mostrar sus sites"]
    N --> P["Cargar Excel ya separado o archivo original conjunto"]
    O --> P
    P --> Q["Tabla editable: revisar marcas, cantidades y elementos incluidos"]
    Q --> R["Recalcular pesos, áreas y totales del lote"]
    R --> S{"¿Datos válidos y cantidades coherentes con el lote?"}
    S -- No --> Q
    S -- Sí --> T["Confirmar importación del PL de este lote"]
    T --> U(["Lote preparado con seguimiento independiente"])
```

La ruta, los tratamientos y el pintado deben poder distinguir las necesidades de los lotes. Sus compuertas concretas y la liberación a producción se definirán al continuar el flujo. No se trasladan automáticamente las compuertas del flujo antiguo a este recorrido.

## Caso aportado: OT 2026-0130

| Dato documental | Valor |
|---|---|
| Número OT | 2026-0130 |
| Presupuesto | 00552-A-2026 |
| Emisión | 2026-09-08 |
| Cliente | GILAT NETWORKS PERU S.A. |
| Suministro | 02 SOPORTE MASTIL 1.8MT galvanizado y pintado |
| Lugar de entrega | TOP SOLUTION |
| Área responsable | PRODUCCION |
| Inicio documental | 2026-09-08 |
| Término documental | 2026-09-11 |
| Sub-OT | 2026-0130-1 |
| Descripción Sub-OT | Suministro de 02 SOPORTE MASTIL 1.8MT galvanizado y pintado |
| Cantidad de la Sub-OT | 2 |
| Tipo Tratamiento | SI |
| Pintura | SI |
| Peso acero documental | 25.0 kg |

La cantidad general sin información no invalida la cantidad 2 declarada en la Sub-OT. Cantidad general, O/C, RUC Cliente, Accesorios, Perniería, Plantilla, Sistema, Montaje, Transporte y Peso Perniería permanecen sin información; no se completan con suposiciones. Las fechas documentales se conservan como datos documentales, aunque la fabricación todavía no tenga fecha.

En las primeras capturas, el alcance está confirmado en 2 estructuras y su reparto vigente es A = 1, B = 1. Ambos tipos figuran sin plantilla vinculada. El PL existente «MASTIL A» muestra la marca MA con cantidad 2 y peso total 24.2 kg. En la captura del Excel original aparece explícitamente «FABRICAR 2 UNIDADES» y la marca MA con Cant T. = 2, sección EEMM. Esa cantidad documental es correcta como total de los dos mástiles; cada lote individual debe recibir cantidad 1.

**Propuesta simplificada para ese archivo:** crear «Mástil 01 · su site» y «Mástil 02 · su site» como dos PL operativos. En cada uno importar un Excel previamente separado con MA = 1, o cargar el original con MA = 2 y cambiarlo a MA = 1 en la tabla previa. Si el peso por pieza es 12.1 kg, cada lote queda con 12.1 kg y los dos juntos suman 24.2 kg. El archivo original conserva su referencia y cantidad 2; el usuario confirma los cambios del lote antes de guardar.

El peso documental 25.0 kg y el peso del PL no deben sobrescribirse mutuamente ni ajustarse para forzar coincidencia; tienen fuentes diferentes.

### Información adicional del correo y logística

- El correo de solicitud propone inicio 2026-09-07 y fin «jueves 10/09», distintos del inicio 2026-09-08 y término 2026-09-11 de la OT aportada. Conservar la fuente y sus valores; no elegir uno por inferencia ni copiarlo como inicio real de fabricación.
- El correo declara SAI 483, presupuesto 00552--A-2026 y peso 25 kg. La OT formal escribe presupuesto 00552-A-2026. Son referencias de sus respectivas fuentes, no datos que deban normalizarse destruyendo el original.
- El mensaje de envío del PL dice «2 mástiles de 1.8 mt», galvanizado y pintado.
- Acabado indicado: primera capa de primer de 2 mils; segunda y tercera capas de epóxico, 3 mils cada una; RAL pendiente de consulta. Guardar estas especificaciones y pendientes como información técnica, sin inventar el RAL ni completar un proceso por recibir el correo.
- El REQ declara tubo redondo 2-1/2", A36, 1 unidad; barra redonda 1/2", A36, 0.5 unidad. Es requerimiento de materiales, no confirmación de compra/entrega ni cantidad de estructuras o de marcas fabricadas. La fracción 0.5 es válida como dato de material; no se confunde con piezas fabricadas fraccionarias resultantes de una conversión del PL.

## Propuesta recomendada: separar manualmente antes de importar

El usuario precisó que los dos mástiles se fabrican como lotes diferentes y pueden estar en distintos procesos aunque tengan el mismo galvanizado/pintado. Propuso simplificar el manejo separando el Excel fuera del sistema o editando sus elementos al importar. Se recomienda admitir ambos caminos y representar cada lote separado como un PL operativo:

- **Fuente:** Excel original enviado por ingeniería/logística, que puede contener los dos mástiles juntos.
- **Estructuras:** Mástil 01 y Mástil 02, con identidades independientes. Sus sites son distintos y pueden quedar pendientes mientras no se conozcan.
- **PL operativo del lote:** contiene solo las marcas y cantidades que se fabricarán en ese lote. Se vincula a su destino del alcance cuando se conozca. La separación puede ser desigual y no se deduce de dividir por el número de Sub-OT.
- **Ejecución:** los elementos de cada PL operativo tienen ruta aplicable, fechas, responsables, sesiones, incidencias y avance por proceso independientes de los del otro PL.
- **OT:** consolida resultados de sus PL operativos. El Excel de origen conservado como referencia documental no se cuenta como un tercer lote productivo.

```mermaid
flowchart TD
    A["Excel original: MA = 2, fabricar 2 unidades"] --> B["Separar en Excel o editar cantidades antes de importar"]
    B --> C["PL del lote A: MA = 1, Mástil 01 y su site"]
    B --> D["PL del lote B: MA = 1, Mástil 02 y su site"]
    C --> E["Ejemplo: galvanizado completo y pintado en curso"]
    D --> F["Ejemplo: galvanizado en curso y pintado pendiente"]
    E --> G["OT y Sub-OT: consolidar resultados"]
    F --> G
```

Ejemplo: se registra Habilitado en el PL del Mástil 01 y queda completo para ese lote; el PL del Mástil 02 sigue pendiente. El consolidado muestra 1 de los 2 mástiles habilitados.

| Fuente | PL operativo / lote | Destino de alcance | Cantidad de MA | Acabado y ejecución |
|---|---|---|---:|---|
| Excel conjunto, MA = 2 | A | Sub-OT 2026-0130-1 → Mástil 01 → su site | 1 | Propios del lote A |
| Excel conjunto, MA = 2 | B | Sub-OT 2026-0130-1 → Mástil 02 → su site | 1 | Propios del lote B |
| Total distribuido | | | 2 | Consolidado, sin mezclar los avances |

Los nombres Mástil 01/02 y Lote A/B son identificadores de la propuesta, no registros creados en la aplicación. No se han informado los nombres de los sites ni colores/RAL específicos; no se presume que los acabados difieran.

### Seguimiento que debe mostrar la pantalla

Ejemplo solicitado, no estado real consultado en la base de datos:

| Lote | Estructura/site de Alcance | Cantidad MA | Galvanizado | Pintado |
|---|---|---:|---|---|
| A | Mástil 01 → su site | 1 | Completo | En curso |
| B | Mástil 02 → su site | 1 | En curso | Pendiente |

El consolidado de la OT se deriva de los dos PL operativos. No debe copiar el avance de uno al otro. Terminar el lote A no completa el lote B.

La precedencia se comprueba dentro del lote y del destino físico correspondiente: el galvanizado registrado para el Mástil 02 no habilita por sí solo el pintado del Mástil 01. Si la ruta del Mástil 01 exige galvanizado antes de pintar, debe tener su propio galvanizado registrado. Tampoco necesita esperar que se galvanicen los dos mástiles del PL para pintar el primero que ya está listo.

El modelo sirve para torres, monopolos, plantillas y EEMM: un Excel conjunto puede tener algunas marcas destinadas a una Sub-OT y otras a otra, o cantidades repartidas entre varias. En cada PL operativo se seleccionan las filas y cantidades de ese lote antes de confirmar. Un tipo de diseño compartido no obliga a compartir el mismo PL operativo si se requiere fabricación separada.

### Validaciones de la separación manual

1. La tabla previa muestra al menos marca, descripción, cantidad original, cantidad del lote, peso por pieza y peso total; permite incluir/excluir elementos. Deben acordarse los otros campos editables al implementar.
2. Cambiar cantidad recalcula pesos y áreas totales a partir de valores unitarios válidos. Si faltan esos valores, solicita revisar el total; no mantiene silenciosamente un peso calculado para una cantidad distinta.
3. Se confirma explícitamente qué cantidades se importarán al lote. Para el caso de MA = 2, el resultado esperado es 1 en A y 1 en B, nunca 2 en ambos.
4. Se comprueba coherencia con el alcance y las necesidades de piezas de cada destino. Cantidad de estructuras y cantidad de una marca no se comparan sin saber cuántas piezas necesita cada estructura.
5. La comprobación cruzada del reparto se hará cuando existan referencias de origen y destino suficientes. Dos archivos separados manualmente no permiten reconstruir por sí solos un total original desconocido; no se promete detección automática completa de duplicados.
6. Una pieza indivisible no se redondea ni se omite silenciosamente. Esto no afecta al REQ de materias primas expresado en fracciones de unidad.
7. Cambiar un PL con fabricación registrada exige preservar trazabilidad; la edición inicial de la vista previa no autoriza reemplazar posteriormente su historial. El procedimiento concreto se definirá al revisar correcciones durante ejecución.

## Aspectos que se definirán al continuar el flujo

- Galvanizado y pintado aplican a ambos mástiles de la OT 130; la diferencia solicitada es su etapa y avance independientes. El sistema podrá representar especificaciones distintas en otros casos sin asumirlas aquí.
- El usuario confirmó que la primera opción debe ser vincular al alcance y que el vínculo es opcional. Queda por revisar la ejecución y los totales de un PL que permanezca independiente.
- La vista previa debe mostrar cantidades originales y las que se importarán al PL operativo, con totales recalculados y destino visible.
- No se deduce el divisor a partir de la cantidad de una sola marca: una estructura puede llevar dos o más piezas iguales.

No se interpretará «plantilla para una estructura» como «todas las marcas deben tener cantidad 1». Una plantilla puede necesitar, por ejemplo, cuatro placas para una sola estructura. La unidad de la plantilla y la cantidad de piezas de cada marca son conceptos distintos.

## Tareo diario relacionado con fabricación

El usuario solicita que el tareo tenga relación con la fabricación, que las horas se carguen más rápido que recorriendo elementos del PL y que esté disponible primero para el registro de fabricación de cada día. No solicita que registrar horas complete automáticamente una cantidad fabricada.

Se propone una tabla diaria con fecha y cuadrilla, donde cada fila indique trabajador, horas y OT/proceso o centro de costo. Admitir pegar varias filas y reutilizar cuadrilla/destinos del día anterior, revisando las horas reales antes de guardar. No copiar ni confirmar horas de un día nuevo automáticamente.

- Puede registrarse el tareo desde que existe la OT, antes de importar un PL. Las horas se guardan una sola vez por su destino y se controlan los totales del trabajador en todos sus destinos del día.
- Si se conoce el lote, repartir las horas entre los PL/lotes correspondientes. Si no se conoce, conservarlas como pendientes de reparto. La suma del reparto debe coincidir con el registro original: 8 horas pueden ser 5 en A y 3 en B, no 8 en cada lote.
- El registro de fabricación del día selecciona OT, PL/lote, proceso y marcas; propone personal desde el tareo del día, con selección explícita. Las cantidades pertenecen al lote/elemento y proceso; no se repiten por cada trabajador.
- Las sesiones no crean otra copia de las horas de tareo. El tareo aporta horas y costos; el avance físico aporta cantidades producidas. La relación permite consultarlos juntos sin confundir ambos hechos.
- La validación actual exige personal activo, horas positivas, un puesto habilitado, destino modificable y ausencia de duplicados; controla un máximo de 16 horas por persona/día. El formulario en bloque y el reparto por PL/lote son propuestas, no funciones que se afirmen implementadas.
- Si se usa el cruce de fotos por hora de captura, las horas agregadas no sustituyen los tramos de inicio/fin. La publicación de fotos sigue requiriendo revisión y envío explícitos; no completa fabricación.

La captura diaria asistida debe revisarse frente a la exigencia de sesión abierta del registro normal actual y al registro retrospectivo. Queda por definir si un tareo completo o su reparto por lote serán obligatorios para terminar producción y cómo corregir horas después del cierre. El sistema actual bloquea producción y tareo cuando se marca fabricación COMPLETADA.

### Fotos relacionadas automáticamente con el tareo

El usuario solicita incorporar expresamente las fotos en la etapa 4. Cada foto debe contar con fecha y hora de captura y personal identificado. El destino de la foto se obtiene cruzando esos datos con los tramos del tareo de cada persona y el proceso que realizó.

- Para cada persona identificada, la fecha/hora de captura debe encontrar un único tramo del tareo. Las horas agregadas del día por sí solas no permiten determinar qué proceso se hacía a una hora concreta.
- Los participantes deben coincidir en OT y proceso. Si faltan fecha/hora, identidad, tramos o hay destinos distintos/ambiguos, la foto queda pendiente para revisar sus datos y el tareo; no se adivina un destino ni se elige por mayoría.
- Con coincidencia inequívoca, el diagrama muestra la distribución automática a OT/proceso. El lote solo se puede asignar automáticamente si el tareo o la relación explícita lo identifican; no se copia la misma foto a todos los PL de una OT.
- Relacionar una foto no crea cantidades fabricadas, horas adicionales ni prueba por sí solo la terminación de un proceso. La autorización de publicación/envío se mantiene como una operación distinta del cálculo del destino; este diagrama no modifica ese mecanismo en la aplicación.

El usuario solicita reemplazar el formato anterior por un diagrama tradicional de columnas, como su referencia: acciones cortas, documentos, rombos, flechas conectadas y ramas Sí/No, para que todos entiendan el proceso. La versión actual está en `output/pdf/flujo_ot_fabricacion_fotos_carriles_A3.png`, con versión vectorial `output/pdf/flujo_ot_fabricacion_fotos_carriles_A3.pdf`, en **A3 vertical**. Es un flujo de revisión; no afirma que las propuestas estén implementadas. La versión anterior con cinco paneles se conserva como antecedente.

## Acuerdo original: cambios requeridos antes de la implementación

- Fecha opcional de extremo a extremo: formulario, validación, almacenamiento y consultas. Actualmente `catalogo_ot.fecha_iniciado` no admite NULL; quitar únicamente la marca de obligatoriedad del formulario no resolvería el problema.
- Separación consistente entre fechas del documento y fechas de fabricación. El recurso de lectura actual todavía reutiliza `fecha_iniciado` en ambos contextos.
- Motivo de corrección de fechas no obligatorio tanto en pantalla como en servidor; mantener historial automático. La reprogramación del compromiso documental es otra operación y no debe confundirse con corregir la fabricación.
- El gestor actual del PL solo envía OT y nombre al crearlo. Debe ofrecer primero el vínculo al alcance, mostrar Sub-OT/tipo/estructuras cuando se vincule, y admitir «Continuar sin vincular» dentro de la OT.
- La vista previa actual muestra solo conteos, advertencias y peso agregado. Incorporar tabla editable de elementos, inclusión/exclusión de filas, recálculo de totales y validación de los datos revisados antes de confirmar.
- Crear dos PL operativos con componentes distintos ya proporciona identidades separadas para sus filas de avance elemento/proceso. La propuesta simplificada aprovecha esa separación; debe completar el vínculo de cada PL con su destino concreto de Alcance y conservar los consolidados correctos.
- La relación actual de plantilla por tipo no debe asignar automáticamente todos los miembros del tipo a cada PL operativo. Los dos PL de un mismo diseño deben poder vincularse a estructuras diferentes sin sobrescribir el vínculo del otro.
- El término «lote» también se usa para registrar avance en bloque. En esta propuesta un PL operativo representa un lote de fabricación; una acción de registro en bloque sigue siendo un hecho diferente.
- Dar tratamiento explícito a los PL existentes con cantidades totales. No convertir silenciosamente datos ni alterar avance ya registrado.

La siguiente etapa del diálogo debe cubrir los casos de varias Sub-OT, diseños compartidos, suministro sin fabricación propia, servicios/alcance por cantidades y cambios de cobertura después de empezar. Se tratarán por rondas para no imponer una regla antes de conocer el caso.
