---
primary_target: "frontend/src/features/attendance/AttendancePage.tsx"
related_targets: ["frontend/src/features/attendance/AttendanceNavigation.tsx", "frontend/src/features/attendance/AttendanceViews.tsx", "frontend/src/features/attendance/AttendanceVisuals.tsx", "frontend/src/features/attendance/components/PresenceTable.tsx", "frontend/src/features/attendance/AttendanceTimesheet.tsx", "frontend/src/features/attendance/attendance.css", "frontend/src/features/attendance/attendance-approved.css"]
---

# Control de asistencia

Operate: RR. HH. consulta jornadas, revisa incidencias y prepara el tareo. La referencia vigente es `docs/muestrario-asistencia-propuestas.html`, aprobada el 03/10/2026 con «me gusta realiza el cambio». El dueño fijó cinco áreas independientes en este orden: Jornada, Planilla, Histórico, Incidencias, Configuración. Esta aprobación sustituye el brief anterior A/A/B/A/D/C/B de cuatro áreas y tarjetas de incidencias por persona, únicamente en Asistencia. Se conservan APIs, cálculos, RBAC y las nueve vistas con sus claves de enlace. El móvil conserva barras de reloj, acciones y datos de las hojas. No hay nuevos activos raster de producto.

## Direction contract

THESIS: Distinguir la presencia de un vistazo y revisar una jornada fechada en el lugar donde se selecciona.

OWN-WORLD: Azul TSM, Figtree local, íconos Carbon, controles compactos, fondo mineral claro y grafito oscuro. Superficies operativas neutras con esquinas de 12 px y sombra tenue; colores de estado actuales. Sin cuadrícula de fondo ni valores de producción inventados.

STORY: Encontrar el área, leer presencia sobre un reloj común, abrir una jornada con sus marcaciones originales, registrar la acción autorizada y continuar al tareo de esa fecha o al periodo.

FIRST VIEWPORT: Cinco áreas sin íconos: Jornada (Hoy, Calendario), Planilla (Tareo, Reportes), Histórico, Incidencias y Configuración (Personal, Horarios, Terminales). Las áreas con varias vistas ofrecen una segunda fila con Carbon. Hoy presenta una tira compartida de cinco KPI antes del tablero, búsqueda junto al personal y movimientos a la derecha en escritorio, con los dos finales alineados; en anchos menores los movimientos pasan debajo. La petición vigente reduce a cinco filas completas antes del desplazamiento interno y deja 16 px libres debajo. Incidencias comparte la tira KPI de Histórico antes del panel y presenta seis columnas: Fecha, Personal, Por revisar, Entrada, Salida y Acciones. «Revisar» abre la ventana modal compartida con Histórico, con evidencia original y retorno de foco a la fila.

FORM: La escala de reloj compartida parte de 06:00–18:00 y se amplía para horarios tardíos/nocturnos y la hora actual; las barras representan tramos reales. Hoy conserva escala y barra al pasar a tarjetas móviles. A 601–1100 px la cabecera de su tabla reduce rótulos sin alterar rango ni posiciones. El quinto KPI conserva el filtro real de extras y muestra total en horas/minutos y desglose Terminadas/En curso desde los minutos existentes. Se retienen periodo/grupo/modalidad/empresa/inactivos, paginación, todos los tipos de incidencia, evidencia original y estados de revisión/justificación. Registrar revisión, Justificar y el enlace al día de Tareo siguen permisos y fecha. Tareo reserva 190 px para identidad en escritorio y 144 px en móvil; los días tienen ancho fijo de 96 px (J/H.S. de 48 px) y conserva hoja J/H.S., totales sticky, Excel, estado y siguiente acción. Calendario escribe «nombre — día de mes» en los cumpleaños mensuales. Personal conserva tabla y ficha lateral. Terminales mantiene su permiso de consulta. Traducción del demo aprobada, adaptada al trabajo real.

MOTION: Cabecera, navegación, tablero y cifras entran brevemente (280–480 ms), ya visibles y sin interpolar valores operativos. Selección compartida por transformación (260 ms) al cambiar área con puntero; cambio inmediato con teclado. El detalle seleccionado con puntero usa una entrada breve (180 ms). La política vigente de animaciones siempre activas del dueño, comprobada en `frontend/src/styles/motionPolicy.test.ts`, gobierna esta superficie.

FINISH: Revisión independiente y documentación limitadas a Asistencia. `DESIGN.md` registra la implementación actual bajo Components → Asistencia. El veredicto histórico `ship` cubre las tres correcciones materiales iniciales; el veredicto de `.impeccable/review/attendance-feedback-2026-10-03/finish-review.md` declara `ship` sin correcciones materiales para los siete refinamientos y la posterior petición de diez registros. Ninguno constituye una nueva revisión integral de toda la superficie. No se regeneran el sistema global ni su frontmatter, no se crea sidecar global y no hay raster de producto que documentar.

## Implementación registrada

La implementación vigente concreta el orden **Jornada · Planilla · Histórico · Incidencias · Configuración**, sin padre Revisión. Hoy presenta cinco celdas de resumen en una sola superficie con divisores, cuatro conteos semánticos prominentes y extras en horas/minutos con Terminadas/En curso. El desglose suma minutos del servidor cuando están disponibles, con el cálculo operativo existente como alternativa, y separa a quienes siguen en planta; no agrega reglas de nómina. Los filtros del resumen y el reloj común en las tarjetas móviles permanecen. Incidencias muestra jornadas fechadas con un detalle en ventana modal, marcaciones originales, horario, cifras calculadas/tareo y acciones autorizadas. Tareo, Histórico, Personal, Calendario, Reportes, Horarios y Terminales siguen disponibles con su función real.

Como evidencia histórica, los siete refinamientos pedidos el 03/10/2026 y la posterior corrección de diez registros se registran en `.impeccable/review/attendance-feedback-2026-10-03/contract.md`. Hoy y movimientos comparten una altura de escritorio mínima de 840 px; en el entorno de QA de 1480 px la región de tabla mide 744 px y muestra diez filas completas de 66.15 px, de doce registros ficticios, antes del desplazamiento interno. Entre 601 y 1100 px la tabla puede crecer hasta 740 px y mantiene diez filas completas en la comprobación recibida. Este mínimo se refiere al contenido previo al scroll interno: se permite desplazar la página para llegar a él, sin comprimir diez personas y la cabecera dentro de un viewport de 668 px. En móvil el personal sigue el flujo normal de página.

Calendario presenta «nombre — día de mes» en la lista mensual de cumpleaños, conservando grupo y selección de día. Tareo limita identidad a 190 px en escritorio y 144 px en móvil, con los días absorbiendo el ancho y manteniendo sticky, Excel y acciones originales. Incidencias integra la selección de condiciones con conteos y subrayado activo; las filas cerradas de escritorio medidas son de 58.5 px y empiezan por fecha. Búsqueda de hasta 320 px, Filtros, periodo y un único Actualizar comparten el riel; en móvil se reorganizan y la selección usa dos columnas. Se conservan filtros, paginación, evidencia y permisos.

La revisión inicial pidió tres correcciones: rótulos del reloj a 870 px, dirección de la franja de horas extras y documentación obsoleta. La pasada de veredicto del mismo reviewer, guardada en `.impeccable/review/attendance-implementation/finish-review.md`, confirma **3/3 resueltas, 0 parciales y 0 sin resolver**, con `disposition: ship`. Reabrió y validó las catorce capturas actualizadas; no vio regresiones de esta tanda de correcciones. El veredicto cubre solo esas tres correcciones y no es una nueva aprobación de toda la superficie. El veredicto de la plantilla anterior no acredita esta implementación.

La revisión independiente de la tanda de feedback, guardada en `.impeccable/review/attendance-feedback-2026-10-03/finish-review.md`, declara `disposition: ship` y ninguna corrección material. Inspeccionó fuentes por muestreo y las 21 capturas, incluidas las tres capturas de Hoy reemplazadas tras la corrección de altura. No volvió a ejecutar pruebas ni recorridos sin cambios; su veredicto se limita a estos siete refinamientos y al mínimo de diez registros.

## Verificación y evidencia

### Refinamientos de feedback del 03/10/2026

- El contrato de esta tanda registra **97 pruebas aprobadas en 15 archivos**, build TypeScript/Vite aprobado y un build posterior aprobado tras corregir la altura. Las pruebas cubren fechas, permisos, revisión, justificación y minutos recibidos del servidor. Esta pasada documental inspeccionó las fuentes y los registros; no volvió a ejecutar pruebas, build, detector ni navegador.
- Una sola pasada de detector devolvió `[]` en `detector.json`. La auditoría de dependencias conserva los dos paquetes con aviso moderado uuid/ExcelJS y dependencias sin cambios. No se tocó la base de datos.
- Las **21 capturas** viven en `.impeccable/review/attendance-feedback-2026-10-03/`: escritorio de 1480 px con página completa y móvil de 390 × 844 con viewport, ambos temas para Hoy, Calendario, Tareo e Incidencias. Calendario móvil, detalle de incidencias y la hoja móvil de Tareo incluyen desplazamientos explícitos. En el ancho normal de Codex de 871 × 668, Hoy e Incidencias son capturas de viewport; la última de Hoy muestra la tabla tras desplazarse, e Incidencias tiene seleccionado Ingreso tardío. No se acredita página completa en móvil ni en 871 px.
- El reviewer abrió y validó todas las capturas conservadas sin regiones negras o vacías; se descartaron las capturas con compositor desfasado y se reabrieron las tres de Hoy reemplazadas. Se comprobaron temas, áreas, búsqueda de Bruno, filtros y detalle fechado, sin desborde horizontal de documento en los tamaños medidos. El entorno local conserva los datos ficticios identificados y bloquea mutaciones: esta evidencia no acredita escrituras en producción ni inspección visual del Excel descargado.

### Implementación inicial: evidencia histórica y límites

- Evidencia recibida del constructor y registrada en `.impeccable/review/attendance-implementation/contract.md`: **96 pruebas aprobadas** en 15 archivos de asistencia y política de movimiento; build TypeScript/Vite final aprobado. Las escrituras, fechas y permisos se comprueban con interceptores de solicitudes. Esta pasada documental no volvió a ejecutar pruebas ni build.
- El entorno de QA `frontend/src/attendance-local-preview.tsx` usa datos ficticios identificados y bloquea todas las mutaciones. Las capturas no acreditan escrituras en producción. No se tocó la base de datos del backend.
- La evidencia visual de esta implementación vive en `.impeccable/review/attendance-implementation/`: escritorio de 1400 px, móvil de 390 px, teléfono de 330 px, tablet de 760 px y ancho real de 870 px, en claro/oscuro. La pasada de veredicto reabrió y validó las doce capturas principales y las dos suplementarias actualizadas, con el encuadre de página completa o viewport/detalle que corresponde a cada una y sin regiones negras. Esta pasada documental inspeccionó código y textos, no imágenes nuevas.
- Solo el escritorio tiene evidencia de página completa. En anchos menores, la captura de página completa del navegador integrado produjo regiones inferiores negras que se descartaron; se conservan capturas de viewport y detalles/acciones tras desplazarse. No se declara una revisión de página completa en móvil.
- El navegador cambió el valor nativo de un campo de fecha sin activar la actualización del informe. Ese recorrido de navegador queda sin verificar; el manejador/API y las pruebas de solicitudes permanecen como evidencia disponible. No se declara inspección visual del Excel descargado.
- Se hizo una sola pasada del detector. Su hallazgo sobre animar ancho/alto de la selección se corrigió dejando únicamente transformación; esta pasada documental no volvió a ejecutar el detector. La auditoría de dependencias recibida informa el aviso moderado existente de uuid/ExcelJS (dos paquetes), con dependencias sin cambios.
- Cambios de esta pasada: solo el apartado Asistencia de `DESIGN.md` y este brief. No se modificaron código de aplicación, datos, detector, frontmatter global, otras superficies ni activos raster; no se creó un sidecar global.


## Ajustes vigentes del 04/10/2026

La corrección posterior de Incidencias sustituye la selección integrada por la misma tira KPI de Histórico antes del panel: cifra prominente, descripción y filtro con conteos estables. Las filas muestran Fecha, Personal, Por revisar, Entrada, Salida y Acciones; las dos horas ocupan celdas independientes. En móvil conservan etiquetas visibles y acciones debajo. La comprobación final cubre escritorio de 1191 × 668 y móvil de 390 × 844, temas claro/oscuro, búsqueda, selección y retorno a todos los registros, y apertura de evidencia fechada. No hay desborde horizontal del documento en esos tamaños. Capturas locales en review/attendance-feedback-2026-10-03/incidencias-commit/.

Validación final del commit: 97 pruebas aprobadas en 15 archivos de asistencia/política de movimiento; typecheck y build TypeScript/Vite aprobados. El bloqueo ajeno registrado en la pasada anterior ya no se reproduce. npm audit conserva dos avisos moderados de uuid/ExcelJS; no se cambiaron dependencias. Esta comprobación del constructor no añade un veredicto independiente a los cambios del 04/10. No se tocaron APIs, permisos ni datos reales.

### Registro de la pasada de densidad anterior

El dueño sustituyó el mínimo de diez registros por cinco antes del scroll interno. Hoy usa un tablero de 512 px, con cinco filas completas comprobadas en 1280 y 1480 px y 16 px libres bajo la tabla; entre 601 y 1100 px el scroll de tabla se limita a 416 px. Tareo conserva la identidad de 190/144 px y usa días fijos de 96 px (48 por J/H.S.), sin expandirlos al ancho restante. Su botón usa cuatro esquinas hacia fuera/al centro, según ampliar/reducir. Ampliar mantiene las cinco áreas y los submódulos visibles, dentro del flujo de página con navegación adherida; no bloquea el scroll de body. El botón y Esc fueron probados en el navegador. 97 pruebas de asistencia/movimiento pasan. La compilación global está bloqueada por TS2769 en features/labor/OrderLaborTab.test.tsx:72 (propiedad exact), archivo ajeno a esta tanda; no se modificó ese archivo. Las capturas vigentes están en review/attendance-feedback-2026-10-03/ajustes-densidad/. El veredicto anterior permanece histórico y no acredita estos nuevos cambios.

## Correcciones vigentes del dueño — 04/10/2026

Estas instrucciones sustituyen la ampliación en flujo y la evidencia en línea registradas anteriormente, solo en Asistencia. Maximizar Tareo cubre toda la zona de contenido marcada en rojo por el dueño: título, cinco áreas y submódulos quedan cubiertos. La ventana reserva el encabezado global y el lateral existentes según la configuración; es no modal para mantener utilizables esos accesos. Filtros y «Ver solo» conservan sus funciones con tamaños compactos. Esc vuelve a la vista normal; una ventana de edición anidada se cierra primero. Los días mantienen 96 px al ampliar, sin estirarse en periodos cortos. Los totales sticky tienen color y rótulo de periodo: H. normal, H. extras, H. totales y Dominical. H. totales suma los minutos normales, extras y dominicales existentes por persona y por el conjunto visible; no cambia API, nómina ni Excel.

Incidencias usa un botón Revisar sin chevron, que abre el modal de Histórico. Las acciones conservan permisos y fecha y devuelven el foco a la fila de origen. Hoy elimina Ver: el nombre conserva el acceso a la ficha. Cinco columnas alineadas, ingreso/salida centrados y separación discreta; se mantienen las cinco filas antes del scroll y el espacio inferior. El módulo entra con un fundido de 320 ms y Tareo ampliado con 220 ms.

Validación de esta tanda: 99 pruebas de Asistencia/movimiento pasan; typecheck y build pasan. Prueba de límites con encabezado y lateral, navegación global utilizable, Escape anidado, fecha y permisos; prueba de horas totales incluye dominicales y cambio al filtrar. Navegador local: escritorio 1480 × 668 y móvil 390 × 844, claro/oscuro, filtros de estados, ampliar/reducir, evidencia modal y acceso desde nombre. Capturas en `review/attendance-floating-2026-10-04/`. La vista ficticia no tiene el shell global: su reserva se comprueba mediante prueba de componentes, no mediante una captura de la sesión de producción. Auditoría: dos avisos moderados preexistentes de uuid vía ExcelJS; sin cambio de dependencias. Los veredictos independientes anteriores permanecen históricos, no acreditan esta tanda.
## Hoy: orden y densidad refinados — 04/10/2026

El dueño fijó **Personal · Ingreso · Salida · Jornada · Salida de ayer · Estado**, sustituyendo las cinco columnas anteriores. Estado reemplaza el rótulo Presencia; encabezado y etiquetas centrados al extremo derecho. El nombre conserva la ficha, sin iniciales/ícono por persona. Cabecera con iluminación azul tenue, contador visible, celdas históricas con fondo discreto y acento semántico por fila. La columna de movimientos crece de 250 px a 280–340 px según ancho; cinco filas completas y margen inferior permanecen comprobados en 1280 y 1480 px.

Salida de ayer lee `/attendance/history` para la jornada de calendario anterior, en páginas de 100. Una sola secuencia por día, no una ficha por persona; se cancela al salir de Hoy. No cambia presencia, cálculos ni permisos. Distingue Cargando, Sin salida y No disponible; muestra la fecha real si la salida del turno ocurre al día siguiente. Actualizar permite releer el histórico. La demostración usa las respuestas ficticias existentes, sin escribir registros.

Tareo alinea entradas, fechas, búsqueda, casillas y botones a un mismo borde inferior: 36 px normal, 32 px ampliado, 44 px móvil. Medición de escritorio: todos los controles comparten borde inferior. Móvil 390 × 844: seis datos accesibles en tarjetas, estado centrado, ficha por nombre y sin desbordamiento de página. Pruebas: 101 pasan en asistencia/movimiento, incluyendo paginación del día anterior, salida nocturna y distinción entre error y falta de registro. Typecheck/build pasan. Capturas claras/oscuras de Hoy y filtros en `review/attendance-today-order-2026-10-04/`. Esta validación no es un nuevo veredicto independiente ni una prueba de escritura en producción.

### Entrada de datos solicitada el 04/10/2026

Hoy inicia el movimiento con la primera respuesta correcta, en lugar de agotar la animación durante la consulta. KPI, cinco primeras filas y movimientos se presentan progresivamente, con valores reales completos y sin retrasar la API. Las entradas de 280 ms usan transformación y opacidad; retrasos acotados a 340 ms y secuencia terminada antes de 720 ms. Sondeo, filtro y actualización posterior conservan la lectura estable. La política de movimiento de la aplicación permanece vigente. Evidencia en review/attendance-arrival-cover-editor/motion-sample.json y capturas claro/oscuro de 1280 × 720 y 390 × 844. La prueba protege respuesta inicial, final de entrada y ausencia de repetición al actualizar o filtrar.

## Hoy: compactación al nivel de Histórico e Incidencias — 04/10/2026

La petición más reciente del dueño sustituye la tira alta de Hoy por cinco celdas compactas: cifra de 22 px, primera placa de marca y restantes neutras con puntos semánticos. La quinta integra extras en el mismo riel desde 761 px; cuatro más extras hasta 760 y dos columnas más extras hasta 600. Hoy alinea sus áreas y vistas secundarias desde 801 px y reduce el espacio entre bloques a 12 px. Búsqueda y Filtros comparten una fila de 46 px. Tabla de seis columnas con celdas 5/10 px; tablero de escritorio de 400 px, cinco filas completas antes del scroll y 16 px libres al final. Esta especificación reemplaza los 512 px anteriores, que quedan como evidencia histórica.

En 870 × 668, la tira baja de 186.5 a 98 px, la barra de búsqueda/filtros de 107.6 a 46 px y la fila de 60.15 a 47.75 px: cuatro registros completos se ven al abrir, donde antes no se veía ninguno. En 1280 × 720 se ven cinco completos. En 390 × 844 se conserva la tarjeta legible y el desplazamiento normal: identidad y primeros datos se ven al entrar; no se acredita una tarjeta completa dentro del primer viewport. Ambos temas, sin desborde horizontal de documento. Búsqueda, filtro de grupo, filtro por KPI, ficha por nombre y retorno con Esc comprobados; entrada progresiva conservada, sin repetición tras filtrar.

102 pruebas de asistencia/movimiento y compilación pasan. Evidencia en review/attendance-today-compact-2026-10-04/. Detector dirigido: solo identifica el borde semántico de 3 px preexistente en las filas, conservado por la identidad aprobada; ningún patrón nuevo. Esta validación usa datos ficticios, sin escrituras operativas ni un nuevo veredicto independiente.

## Tareo: cabeceras breves y color suave — 04/10/2026

La última petición elimina «Total periodo» de las cuatro sumas. H. normal, H. extras, H. totales y Dominical conservan dos filas de cabecera, orden, anchos y cálculos; sus títulos accesibles explican el periodo y la composición de H. totales. Fondos semánticos al 3 % en celdas, 6 % en cabeceras y 8 % en pie; rótulos principales neutros y separadores de 1 px. Sustituye únicamente la intensidad y el rótulo de periodo anteriores.

16 pruebas de Tareo y compilación pasan. Una revisión agrupada cubre 1480 × 668 y 390 × 844, claro/oscuro, ampliar y Esc, desplazamiento horizontal y búsqueda: 144 → 24 → 144 horas visibles. Contraste mínimo medido de texto de totales: 4.83:1 en claro y 5.80:1 en oscuro. En móvil se leen los pares de totales por desplazamiento; la identidad fija conserva su comportamiento previo. Sin desborde horizontal del documento. Capturas y mediciones en review/timesheet-soft-headers-2026-10-04/. Detector ejecutado una vez: solo borde semántico de fila preexistente; sin patrón nuevo. Datos ficticios, sin escrituras operativas. No constituye un nuevo veredicto independiente.


## Comentarios del dueño — 04/10/2026, cambios pendientes de validación

Se retiran íntegramente los bloques introductorios de Histórico e Incidencias; Actualizar queda junto a los filtros. Personal muestra el encabezado Acciones y los botones Editar y Desactivar/Reactivar directamente, conservando los mismos formularios, permisos, motivo y fecha de baja. Anchos de columnas estables y alineación compartida evitan partir documentos y palabras; en escritorio las acciones quedan fijas a la derecha, y en móvil ocupan el ancho de la tarjeta con controles de 44 px. Las cuatro sumas de Tareo ya conservan únicamente H. normal, H. extras, H. totales y Dominical, sin Total periodo; se refresca la vista local del dueño para cargar los cambios guardados.

El dueño pidió detener validaciones y publicación para comentar más cambios. Esta tanda no ejecuta pruebas, compilación, detector ni recorrido de QA y no se publica. La evidencia anterior no acredita esta nueva tanda.


### Incidencias y alineación de Acciones — pendiente de validación

Se añaden Horario previsto (schedule de la jornada) y Horas calculadas (jornal_minutes + overtime_minutes, formateados como el resto de Asistencia) a Incidencias. Son datos existentes: no se introducen reglas de nómina ni cambios de API. Las jornadas en curso conservan la marca provisional. El registro pasa a ocho columnas; bajo 981 px muestra datos rotulados en filas adaptadas. Acciones de Personal, Horarios y Terminales se centra en cabecera/celda; Editar y Desactivar/Reactivar se centran juntos dentro de la columna fija de Personal. Se mantiene la pausa de pruebas, detector, compilación, publicación y recorrido de QA solicitada por el dueño.


### Hoy: Grupo junto a la búsqueda — pendiente de validación

Se elimina ContextFilterPanel de Personal de la jornada. El selector existente de Grupo queda visible dentro del mismo encabezado, inmediatamente junto a Buscar; Limpiar conserva el restablecimiento de grupo, indicador y búsqueda. Se mantiene el desplegable propio del selector para elegir una opción, sin el menú flotante intermedio de Filtros. En escritorio los controles comparten fila; en móvil refluyen en dos filas y mantienen 44 px. Sin cambio de datos, permisos, sondeo o contratos. Continúa la pausa de validaciones y publicación solicitada por el dueño.


### Grupo sin halo al hacer clic; navegación estable de Jornada — pendiente de validación

El selector de Grupo de Hoy conserva su borde neutro al recibir foco por clic; abrir la lista no crea contorno azul ni sombra de foco. El teclado conserva un contorno visible mediante focus-visible. La colocación de Hoy/Calendario depende ahora de data-area=day, no de la presencia del KPI de Hoy: desde 801 px ambos permanecen a la derecha de las áreas en las dos vistas. En tamaños menores se conserva el reflujo existente. Sin cambios de filtros, permisos o datos. No se ejecutan validaciones ni se publica mientras el dueño sigue comentando.


### Jornada: separación constante bajo el encabezado — pendiente de validación

La separación de 12 px depende del área Jornada (data-area=day), no de que exista la tira KPI de Hoy. Calendario deja de recuperar los 18 px generales que bajaban la navegación 6 px al cambiar de vista. Se conserva el subtítulo aprobado de Hoy y el resto de la composición. Continúa la pausa de validaciones y publicación solicitada por el dueño.


### Hoy: hora a la derecha y controles breves — pendiente de validación

La hora/fecha ocupa el extremo derecho del encabezado. A su izquierda se sitúa Actualizar, solo con el icono Carbon de refresco, nombre accesible y tooltip; después el estado breve del terminal: punto y En línea/Desconectado, sin la marca ni una placa. El control de sonido se conserva antes del estado. Las acciones y permisos existentes no cambian, y los detalles del equipo siguen en título/ficha. Se envía al dueño el copy de desconexión existente para su revisión, sin editarlo todavía. Continúa la pausa de validaciones y publicación.


### Sin sonido, contorno de estado y separación común — pendiente de validación

El dueño retira completamente el sonido: se eliminan control, estados, preferencia, desbloqueo y reproducción de Web Audio, módulo exclusivo y pruebas de la función retirada. Los movimientos visibles, su resaltado y anuncios accesibles permanecen. Estado del terminal recupera un borde neutro de 1 px, manteniendo punto y En línea/Desconectado. Todas las áreas usan separación de 12 px para alinear su navegación bajo el encabezado como Jornada.

Se elimina el título del aviso de terminal desconectado. Su texto conserva las tres ramas existentes: al perder conexión termina en «Revisa el equipo de planta»; al no haberse conectado dice «El agente nunca se ha conectado desde el equipo en planta. Revisa que esté instalado y corriendo con el token de este equipo»; la rama sin emparejar conserva el copy aprobado. Reintentar y las consultas existentes no cambian. Estas instrucciones sustituyen la conservación del sonido y el estado sin contorno anotados anteriormente. No se ejecutan validaciones ni se publica durante los comentarios del dueño.

### Incidencias e Histórico: alineación de encabezados y datos — pendiente de validación

Entrada, Salida y Horas calculadas de Incidencias comparten alineación centrada entre rótulos y valores, también para los guiones de datos ausentes. En Histórico se centran Ingreso, Salida, Jornal y H. extras bajo sus encabezados; Estado y sus etiquetas ocupan el centro de su columna para separarse de horas y Acciones. Fecha y Personal conservan lectura a la izquierda. Acciones también comparte centro entre encabezado y botones. No cambia ningún cálculo, registro, permiso ni acción. Continúa la pausa de validaciones y publicación solicitada por el dueño.

### Histórico e Incidencias: filtros visibles y aplicación de fechas — pendiente de validación

Ambas vistas comparten una barra compacta de Desde, Hasta, Aplicar, Buscar personal, Grupo, Modalidad, Empresa, Incluir inactivos y refresco solo con icono y nombre accesible. Se eliminan los menús Filtros y Más filtros del reporte. Las fechas se editan como borrador y solo consultan/persisten el nuevo rango al pulsar Aplicar; el resto conserva su filtrado existente. A partir de 981 px todos los controles comparten fila; en espacios menores refluyen manteniendo todos los filtros visibles. Sin cambios de contratos, permisos o cálculos. Continúa la pausa de validaciones y publicación del dueño.

### Búsqueda legible y desplegables unificados — pendiente de validación

Buscar personal de Histórico e Incidencias reserva al menos 205 px en la fila de escritorio para mostrar «Nombre, documento o código» completo; en móvil ocupa la fila. Los quince selectores de Calendario, Tareo, Reportes, Histórico, Incidencias y los formularios de Personal, Horarios y Justificación usan ahora AttendanceSelect, que reutiliza FilterMenu y la presentación de Grupo de Hoy elegida por el dueño. Conserva opciones, valores y callbacks; el horario obligatorio conserva validación de selección. El clic mantiene el borde neutro y el teclado conserva foco visible. Los menús despliegan sus opciones con el lenguaje compartido y cierre/navegación existentes. Continúa la pausa de validaciones, pruebas y publicación mientras el dueño comenta.

### Grupos y empresas separados — pendiente de validación

Los rótulos compartidos de grupo son Oficina SAC, Oficina GROUP, Producción Telecom (valor PRODUCTION) y Producción grating (GRATING). Sin asignar conserva su función para registros pendientes de clasificación; no es una quinta área operativa. Empresa de Histórico e Incidencias pasa de texto libre a selector Todas, TSM SAC y TSM GROUP. El dueño confirma que TSM GROUP es la empresa guardada como TSMG SAC: esa opción consulta el valor existente y no modifica registros. Se conserva una preferencia antigua distinta si la hubiera para no cambiar silenciosamente el filtro del usuario. No se infiere empresa a partir del grupo, ni se modifican asignaciones, contratos, cálculos o datos reales. Continúa la pausa de validaciones y publicación.

### Demostración de las cuatro poblaciones — pendiente de validación

El dueño confirma la asociación para los ejemplos: TSM SAC contiene Oficina SAC y Producción Telecom; TSM GROUP contiene Oficina GROUP y Producción grating. La demostración local pasa de 12 a 24 personas ficticias: 3 Oficina SAC, 9 Telecom, 6 Oficina GROUP y 6 grating. Se agregan marcaciones variadas, horarios de oficina/planta y casos de revisión para las nuevas personas. El simulador filtra por empresa guardada, grupo, modalidad, nombre/documento/código y mantiene escenarios estables al filtrar. Personal y su ficha muestran el nombre TSM GROUP para TSMG SAC, sin editar el valor guardado. Todas las escrituras siguen bloqueadas en la demostración. No se reclasifican personas reales ni se ejecutan validaciones o publicación.

### Producción Grating y migración del nombre de empresa — pendiente de ejecución y validación

El rótulo definitivo es Producción Grating, con G mayúscula. Los códigos de grupo PRODUCTION y GRATING permanecen estables: son identificadores, no nombres de pantalla. La migración 20261004_0087 cambia únicamente attendance_people.report_company de TSMG SAC a TSM GROUP; no cambia las asociaciones de grupo/empresa, contratos, marcaciones, cálculos ni snapshots aprobados. El filtro de empresa consulta ambos alias durante la transición; las nuevas escrituras de TSMG SAC se normalizan a TSM GROUP. Preferencias anteriores y datos ficticios quedan compatibles. Downgrade vuelve al alias TSMG SAC para toda esa empresa, no restaura grafías individuales. El dueño pide el comando para ejecutarlo él mismo y mantiene prohibidos despliegue y validaciones por el trabajo paralelo en otro módulo. Migración preparada, no ejecutada.

### Publicación conjunta autorizada — 04/10/2026

El dueño levanta la pausa y autoriza commits separados y despliegue junto con Tareo y Landing. Compilación y tipos correctos; suite conjunta: 768 pruebas correctas y dos expectativas antiguas corregidas, con las 30 pruebas de esos dos archivos correctas al repetir. Backend: 87 pruebas de Asistencia en SQLite aislado y cinco de nombres/ejecutor, incluida ejecución Alembic 0086 a 0087 e idempotencia. Revisión local a 1440 y 390 px: filtros legibles, sin desbordamiento horizontal de página, empresa TSM GROUP limita resultados a Oficina GROUP y Producción Grating; tema oscuro conserva legibilidad. Validación completa PostgreSQL e imagen Docker quedan a cargo del CI del commit antes del despliegue. Migración real 0087 pendiente del ejecutable entregado al dueño; no se ejecutó en producción.
