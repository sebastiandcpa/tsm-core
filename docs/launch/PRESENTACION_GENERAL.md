# TSM Core para toda la organización

Edición del 7 de octubre de 2026 · Technology for Smart Manufacturing

TSM Core reúne la información necesaria para preparar, ejecutar y seguir la fabricación de una orden de trabajo. Permite relacionar lo que se debe entregar con sus componentes, procesos, personal, horas, materiales, fotografías y documentos. Las áreas pueden consultar la misma OT y aportar información desde sus responsabilidades.

Esta presentación explica el conjunto de capacidades del producto. La guía por áreas detalla las funciones de cada perfil y el recorrido recomendado para utilizarlas. Los módulos que aparecen en una cuenta dependen de sus permisos y de la configuración del entorno.

## Módulos del producto

| Grupo | Módulos | Trabajo que reúne |
| --- | --- | --- |
| Operación | Dashboard, Órdenes de trabajo, Producción, Producción por OT y Planeamiento | Pedido, preparación, ejecución, avance y fechas. |
| Personal | Personal de producción, Control de asistencia, Tareo de producción, Fotografías de planta y Comparación de horas | Equipo, presencia, horas declaradas y evidencia. |
| Materiales | Almacén y Requerimientos | Estado de suministro y necesidades de compras o servicios. |
| Gestión | Reportes y Administración | Entregables, cuentas y atención del sistema. |

La consulta de documentos, mensajes, incidencias e historial se integra al espacio de la OT. Perfil, avisos, bienvenida y Ayuda acompañan a los módulos.

## Qué permite conocer

Con los registros correspondientes, el equipo puede consultar qué se está fabricando, cuánto ha avanzado cada lote, qué materiales siguen pendientes, quién participó, cuántas horas se declararon y qué evidencia acompaña el trabajo. Las fechas del documento de origen, la programación de fabricación y el despacho se identifican por separado para conservar el contexto del pedido.

La orden de trabajo, o **OT**, es el punto de encuentro de esa información. Desde ella se puede revisar el pedido, consultar el avance y abrir los espacios de trabajo habilitados para cada área.

## Dashboard operativo

El Dashboard ofrece vistas de la situación actual, el avance, el período seleccionado y las OT. Presenta indicadores, alertas y gráficos alimentados por los registros del sistema. Permite revisar la distribución del avance, la actividad por proceso y cliente, y las órdenes que requieren atención.

Los filtros permiten enfocar la consulta. Las horas y los costos de mano de obra se muestran según la autorización de la cuenta. Si falta una fuente o todavía no existen registros, la pantalla informa esa condición.

## Órdenes de trabajo

El catálogo permite buscar y filtrar OT por sus datos y estado. Cada orden reúne cliente, descripción, suministro, cantidad, fechas y contexto operativo. Los usuarios autorizados pueden crearla, editarla y actualizar su nota operativa.

La creación puede partir del registro manual o de la lectura de un PDF de origen. La información extraída se revisa antes de guardarla. El documento conserva referencias, Sub-OT y características del pedido; la programación de fabricación mantiene sus propias fechas.

El espacio de la OT reúne Resumen, Alcance, Avance de producción, Fotografías, Personal asignado, Horas hombre, Planos, Otros documentos, Incidencias e Historial de cambios. Cada sección se presenta cuando corresponde al acceso de la persona.

## Alcance de fabricación

Alcance permite definir qué unidades físicas se entregarán y cómo se relacionan con el pedido. Distingue Sub-OT, tipo de estructura, estructura individual y site o destino. Dos estructuras de un mismo diseño pueden tener identidades y destinos diferentes.

La confirmación del alcance conserva las aclaraciones del responsable. Las estructuras confirmadas sirven como referencia al preparar lotes y declarar tramos de tareo. El sistema conserva el contexto histórico de esos vínculos cuando se modifica la información actual.

## Packing Lists y lotes

Un **Packing List**, o **PL**, reúne los componentes de un lote dentro de una OT. La preparación permite crear lotes, revisar un Excel antes de importarlo y distinguir componentes de fabricación y suministro. En la revisión previa pueden incluirse, excluirse o corregirse filas, con confirmación de los cambios declarados.

Los lotes pueden avanzar por separado. Completar una estructura en un PL conserva pendiente el trabajo que todavía corresponde a otro. El detalle muestra el lote elegido y el consolidado reúne los lotes activos de la OT.

El historial operativo limita el reemplazo del alcance. Cuando ya existe trabajo registrado, el sistema protege las referencias de componentes, avances y horas. El versionado integral de revisiones publicables continúa siendo una evolución del producto.

## Producción por OT

El espacio de producción presenta una matriz de componentes y procesos, cantidades, pesos y avance físico. La ruta de fabricación establece la secuencia de trabajo. Los responsables autorizados pueden configurar la ruta manual por OT, preparar los lotes y registrar ejecución.

Las acciones incluyen asignar personal, iniciar, pausar y reanudar sesiones, registrar cantidades, completar procesos y corregir avance con motivo. También existe registro retrospectivo del trabajo declarado, conservando la distinción respecto de una sesión capturada en tiempo real.

La asignación de una persona, su sesión de trabajo, un evento de producción y el tareo son registros distintos. Las fotografías y el tareo pueden aportar contexto para revisar quién participó; la declaración operativa sigue correspondiendo a la persona autorizada.

## Seguimiento e incidencias

La vista de Producción permite revisar el conjunto de OT, sus procesos, avance y condiciones de atención. El espacio de cada OT ofrece una consulta más detallada del trabajo, los participantes y la evidencia publicada.

Las incidencias registran observaciones del trabajo con su descripción y estado. Los responsables pueden reportarlas, revisarlas y resolverlas. Los mensajes de la OT permiten comunicar acuerdos y dejar contexto para las demás áreas.

La producción terminada y la OT cerrada son hitos diferentes. El sistema comprueba las condiciones actuales de fabricación y las sesiones antes de terminar producción; el cierre de la OT es una acción posterior. Terminar producción restringe nuevas modificaciones operativas y del tareo correspondiente.

## Planeamiento

Planeamiento reúne fechas, prioridades, compromisos y programación por proceso. Permite consultar la carga planificada por período, revisar el avance frente al plan y organizar las fechas de las OT.

Los usuarios autorizados pueden modificar el plan general, reprogramar un compromiso con motivo y guardar fechas y kilogramos planificados por proceso. El compromiso original conserva su referencia. La programación por proceso utiliza la ruta y el alcance disponibles.

## Tareo de producción

Tareo registra las horas declaradas por trabajador, OT o centro de costo y proceso. La carga diaria permite guardar varias filas en una operación y reutilizar personas y destinos de un día anterior, dejando las nuevas horas y horarios por completar.

Los detalles permiten declarar desde y hasta, tipo de hora y vínculos opcionales con estructuras y PL. Puede registrarse trabajo antes de contar con un Packing List. Un tramo compartido conserva sus horas oficiales una sola vez; vincularlo con varias estructuras no multiplica el total.

Las correcciones mantienen su historial. La consulta ofrece horas por día, persona y destino, y las diferencias con la evidencia operativa cuando la cuenta tiene autorización. La visualización de costos se controla de forma independiente del registro de horas.

## Fotografías de planta

Fotografías de planta tiene una entrada propia en el menú. Su archivo diario permite subir imágenes o incorporar las que se cargaron directamente en la carpeta de Drive mediante **Sincronizar Drive**. La galería permite buscar, seleccionar un grupo y abrir una fotografía completa junto a sus datos.

Para las fotos de trabajo, la persona responsable identifica a quienes aparecen y revisa la hora de captura. El cruce con los tramos del tareo propone OT, proceso, estructuras y lote cuando existe coincidencia suficiente. Los casos sin contexto suficiente quedan pendientes de revisión.

Las fotos de material pueden recibir una OT explícita sin identificar trabajadores. El envío se revisa antes de confirmar: mueve los archivos a Fotografías de la OT y los retira de la carpeta diaria. La bandeja conserva el registro del envío. El respaldo diario en Drive debe gestionarse por separado.

La identificación de personas es manual. La lectura de la hora original y su corrección permiten revisar el momento de captura; la foto aporta evidencia y no crea horas ni cantidades de producción.

## Control de asistencia

Control de asistencia reúne Jornada, Planilla, Histórico, Incidencias y Configuración. Permite consultar quién está en planta, marcaciones, calendario, historial e incidencias. La integración con terminales Hikvision aporta los eventos de ingreso y salida cuando el equipo y su agente están configurados.

Los perfiles autorizados administran el padrón, turnos y feriados, justifican jornadas y preparan períodos para revisión. La aprobación y el cierre del período tienen un permiso separado. Las exportaciones permiten obtener información en Excel y CSV.

Asistencia es una capacidad complementaria al control de fabricación. Sus horas proceden del marcador y sus ajustes; el tareo de producción declara cómo se distribuyó el trabajo a OT y procesos.

## Comparación de horas

Comparación de horas permite revisar las horas del marcador frente a las horas cargadas en producción. Presenta diferencias por persona y día para identificar registros pendientes, discrepancias o personas sin vínculo entre los dos padrones.

La consulta ayuda a revisar la información. La diferencia no corrige automáticamente las horas ni establece por sí sola su causa. La administración de vínculos exige la autorización correspondiente.

## Personal de producción

El catálogo de personal permite gestionar nombres, puestos, estado activo y referencias históricas. Los responsables pueden dar de alta, editar, desactivar o reactivar personas, y revisar sus vínculos antes de eliminarlas.

La configuración del jornal y las horas base tiene un permiso específico. Una persona inactiva conserva el historial relacionado y deja de estar disponible para nuevas asignaciones según las reglas operativas.

## Almacén

Almacén permite consultar el abastecimiento por OT, filtrar órdenes y revisar los componentes de suministro. Presenta pendientes, elementos en proceso y material disponible. Los usuarios autorizados pueden actualizar el estado de suministro con registro del cambio.

Esta versión controla el estado de abastecimiento que acompaña la fabricación. El inventario integral, el Kardex y las entregas parciales formalizadas requieren una ampliación de alcance e implementación.

## Requerimientos

Requerimientos reúne solicitudes de compras y servicios vinculadas con las OT. Permite consultar detalle, estado y contexto, y exportar información a Excel. La creación, edición, cambio de estado y eliminación tienen permisos separados.

Producción puede preparar la solicitud y Logística actualizar su gestión dentro del acceso acordado. El registro conserva la trazabilidad de los cambios. La solicitud es información de apoyo a la fabricación; la gestión contable y financiera corresponde a los sistemas de la organización.

## Documentos y reporte fotográfico

Cada OT puede reunir planos, otros documentos y fotografías publicados para su consulta. Google Drive conserva los archivos, mientras TSM Core conserva su relación con el trabajo y presenta la evidencia disponible. Los responsables autorizados pueden cargar o seleccionar archivos existentes y administrar su publicación.

El estudio del reporte fotográfico permite seleccionar las imágenes de la OT y preparar un entregable agrupado por proceso, listo para imprimir o exportar. Es el tipo de reporte operativo habilitado en el catálogo de Reportes de esta versión. Las exportaciones de asistencia y requerimientos se realizan en sus propios módulos.

## Comunicación y ayuda

La bitácora de la OT conserva mensajes de quienes tienen acceso a escribirlos. El centro de avisos presenta notificaciones y alertas según el perfil y permite entrar al contexto relacionado. Las preferencias de avisos se ajustan dentro de las opciones disponibles.

El recorrido de bienvenida presenta los módulos habilitados para la persona. Ayuda permite reportar un problema o una sugerencia y consultar su seguimiento desde el perfil. La atención del buzón corresponde al administrador autorizado.

## Administración y acceso personal

La administración permite gestionar usuarios, sus roles y módulos habilitados, el estado de las cuentas y las solicitudes de restablecimiento de contraseña. El perfil personal ofrece la actualización de datos, la contraseña y el seguimiento de reportes propios.

El catálogo actual contiene 11 perfiles base: Administrador del sistema, Producción Oficina, Producción Planta, Planeamiento, Almacén, Logística, Calidad, Comercial, Gerencia, Administración y Recursos Humanos. Una cuenta puede reunir varios roles activos. Su acceso efectivo determina tanto el menú como las acciones dentro de cada pantalla.

## Cómo se conectan las áreas

El recorrido habitual parte de una OT, continúa con la confirmación de su alcance y la preparación de lotes, y permite registrar fabricación, materiales, horas y evidencia en sus espacios correspondientes. Planeamiento revisa fechas y carga; las áreas de consulta pueden seguir el pedido y comunicar observaciones.

Las horas y las fotos pueden registrarse antes o después de la preparación de un PL según sus reglas. Asistencia tiene su propio recorrido. Esa independencia permite completar la información de manera gradual sin convertir cada paso en una condición artificial para los demás.

## Evolución prevista

El siguiente alcance de producto puede incorporar inspecciones de calidad, no conformidades y liberación formal; movimientos y entregas de almacén con mayor detalle; coordinación formal de despacho; y completitud documental para el cierre. Su prioridad y diseño requieren decisiones de negocio.

El catálogo de Reportes anuncia como próximos el avance por OT, producción por proceso, atención de requerimientos, trazabilidad de eventos, trabajo por persona y Packing List con revisiones. La consulta de algunos de esos datos ya existe en los módulos; sus entregables específicos siguen previstos.

El versionado integral de Packing Lists y rutas, el portal de cliente y otras integraciones deben describirse con su alcance confirmado cuando se incorporen. La hoja de ruta conserva esas diferencias y evita presentar una intención como una función disponible.

## Sobre esta edición

Esta edición se contrastó con la interfaz, rutas, servicios y catálogo de permisos del repositorio al 7 de octubre de 2026. La disponibilidad efectiva también depende de la versión desplegada, las migraciones, las integraciones y los permisos de la cuenta. La guía por áreas explica el acceso base; el administrador puede adaptarlo a las responsabilidades de cada persona.
