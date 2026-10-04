# Feedback autorizado · Control de asistencia

El usuario solicitó siete cambios sobre la aplicación: Hoy y movimientos con el mismo final; KPI más cuidados, horas legibles y animación de entrada; nombre y fecha completa del cumpleaños; columna de nombres de Tareo estrecha; Incidencias compactas como Histórico; búsqueda limitada y Actualizar alineado; filtros de incidencias coherentes.

THESIS: Más contenido útil en una superficie operativa coherente.
OWN-WORLD: Figtree, Carbon, azul TSM, mineral claro/grafito oscuro. Cinco áreas sin cambios.
STORY: Leer presencia y horas, filtrar, abrir la evidencia fechada, continuar el trabajo.
FIRST VIEWPORT: Indicadores en una tira compartida; tabla y movimientos con altura común en escritorio. Incidencias con filtros integrados, fecha primero y filas compactas.
FORM: Refinamiento de la propuesta ya aprobada. Las horas mantienen el cálculo/API; se distingue la parte de personas aún en planta. Los días del Tareo absorben ancho, no los nombres.
FINISH: Dos rondas de QA como máximo, detector una vez, reviewer fresco y documentación limitada a Asistencia.

No se inventan cifras de producción ni nuevas reglas de nómina. La vista local conserva sus datos ficticios identificados y el bloqueo de mutaciones. La política de movimiento del dueño sigue vigente. Mantener permisos, filtros, nueve vistas, horas exactas, marks originales, revisión/justificación y retorno de foco.

## Validación de esta tanda

97 pruebas aprobadas en 15 archivos de asistencia y política de movimiento. Build TypeScript/Vite aprobado. Una pasada estática de detector sobre los seis objetivos modificados: `detector.json` devuelve `[]`. npm audit sigue señalando dos paquetes con aviso moderado uuid/ExcelJS; las dependencias no se modificaron. No se tocó la base de datos.

Dos rondas agrupadas de inspección. Capturas de página completa en escritorio de 1480 × 668; viewport móvil de 390 × 844, en ambos temas para Hoy, Calendario, Tareo e Incidencias. Las capturas mobile-calendar y mobile-detail muestran un desplazamiento explícito; el resto móvil muestra el inicio. `timesheet-mobile-table-dark.png` complementa la cabecera móvil con la hoja desplazada. En el ancho normal de Codex (871 × 668), `today-user-871.png` e `incidents-user-871.png` son capturas de viewport; la segunda tiene seleccionado Ingreso tardío. No se declara página completa en móvil. Todas las capturas conservadas fueron abiertas y validadas; se descartaron las capturas con compositor desfasado respecto al tema o tamaño.

Medidas DOM finales tras la corrección del dueño: en 1480 px Hoy y movimientos comparten top 422.425 y bottom 1262.425 (840 px de alto). La región de tabla mide 744 px y contiene diez filas completas de 66.15 px, de doce registros de ejemplo, antes del desplazamiento interno. La identidad de Tareo mide 190 px; Incidencias tiene filas de 58.5 px y búsqueda de 320 px. En móvil la identidad usa 144 px. Sin desborde horizontal de documento en los tamaños comprobados. Se comprobaron cambio de áreas/temas, búsqueda de Bruno, apertura de filtros y detalle fechado. Fechas, permisos, revisión, justificación y minutos recibidos del servidor están cubiertos por la suite; la demostración bloquea las escrituras.

La comprobación de entrada detectó `attendance-page-arrive` en la cabecera; las cifras conservan el valor real y usan una entrada breve sin animar valores intermedios. El desglose de extras divide los minutos ya calculados entre personas todavía en planta y personas que salieron; no cambia reglas de nómina.

## Corrección adicional del dueño

Durante la revisión el dueño pidió: «mínimo se deben ver 10 registros en la tabla personal de la jornada luego sí el desplazamiento ... así solo se ven 3 datos». Esta petición reemplaza la altura de 360 px de la primera tanda. El tablero de escritorio tiene ahora un mínimo de 840 px con los dos finales alineados. Entre 601 y 1100 px la tabla puede crecer hasta 740 px; en móvil continúa el desplazamiento normal de página. La página puede desplazarse para alcanzar las diez filas: el mínimo se refiere al contenido de la tabla antes de su scroll interno, sin comprimir ilegiblemente diez personas y toda la cabecera en un viewport de 668 px. Las capturas de Hoy se reemplazan por la altura vigente y el build se vuelve a validar; no se abre un nuevo rediseño ni un segundo detector.
