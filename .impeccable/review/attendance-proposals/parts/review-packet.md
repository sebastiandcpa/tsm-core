# Comparador de asistencia por partes · revisión de cierre

Repo: C:/Users/Usuario/Desktop/tsm-core-repo
Artefacto: docs/muestrario-asistencia-propuestas.html
Código legible: output/qa/attendance-parts-{app.css,app.js,chooser.html,chooser.js}; el generador build-attendance-parts.py combina el núcleo de fixtures/dialogs con estos archivos. El JS final completo es attendance-parts-app-syntax.js.

## Encargo del usuario

Muestrario HTML previo a implementar la app MES. Identidad TSM Core, Figtree, colores e íconos Carbon reales, fábrica para Producción. Fondo general limpio. Escritorio y móvil, claro y oscuro, estados y permisos existentes. Cuatro composiciones realmente diferentes y funcionales. Rechazó los muestrarios anteriores: eran feos y poco dinámicos y quiere escoger por partes como en docs/muestrario-login.html. Última corrección: también quiere cuatro diseños para LAS DOS FILAS de navegación de la imagen C:/Users/Usuario/AppData/Local/Temp/codex-clipboard-668f4465-e8d2-4fcc-a50e-e235d922fa98.png. Primera fila Jornada/Revisión/Planilla/Configuración SIN íconos. Segunda con submódulos e íconos, compactas y con espacio para trabajar en móvil.

## Contrato de la versión por partes

Code-led, HTML interactivo solicitado; no comp aprobado, no aplicación de un diseño a producción. El muestrario conserva Actual y A/B/C/D para 14 partes independientes: 1 fila principal, 4 filas de submódulos y 9 vistas. Selector persistente a la izquierda como login, vista viva a la derecha; en móvil selector modal a demanda. Comparar con Actual conserva elecciones. Guardado local y resumen/copiar combinación.

Composiciones: Hoy equipos/diario/inspector/columnas; calendario mes/semana/agenda/matriz; incidencias bandeja/agrupación/fechas/matriz; histórico diario/matriz/persona/grupo; tareo completo/persona/preparación/semanas; reportes preparar/consulta/recetas/documento; personal directorio/grupos/perfil/ficha; horarios semana/24h/reglas/asignaciones; terminales actividad/inspector/log/ruta. A y B de la fila principal desplazan indicador real al navegar; íconos con iluminación discreta, transiciones de vista 180 ms, filtros y controles, reduced-motion y teclado sin animación. Las cuatro variantes de la segunda fila incluyen riel lateral en escritorio ancho y fila en móvil.

Actual reproduce la composición vigente con fixtures, NO es iframe de la aplicación real conectada. Demo explícita y nombres inventados. Fixture al 2/oct/2026, periodo 2Q septiembre. Viewer solo consulta; HR gestión y justificación; admin aprueba/cierra y terminales. Periodo con pendientes no se aprueba, aprobado/cerrado bloquea ajustes. Solo incidencias del periodo bloquean.

## Evidencia

Carpeta .impeccable/review/attendance-proposals/parts. 110 primeras capturas: first-{desktop,mobile}-{today,calendar,incidents,history,timesheet,exports,people,schedules,devices,navigation,area-day}-{0,a,b,c,d}.png. Contactos contact-{vista}.jpg muestran la matriz de 10 capturas para cada parte; los PNG originales se usan para inspección legible. También 10 first-dark-{desktop,mobile}-{calendar-b,incidents-a,timesheet-c,people-d,devices-d}.png. Confirmación tras correcciones: confirm-desktop-dark.png, confirm-mobile-dark.png, user-current.png. Reportes A first-desktop-exports-a.png y first-mobile-exports-a.png fueron actualizados tras corregir su recorrido Definir/Revisar/Descargar. user-860.png se añadirá antes de la revisión. Todos los viewports son requeridos: 1366×900, 1600×900 para riel D, 390×844 y 860×780. Sin capturas vacías ni desbordamiento horizontal del documento. Tablas anchas desplazan dentro de su región. screenshots muestran el comparador y el área superior de una vista; las superficies largas se exploran con scroll, la captura no equivale a cobertura de todo el contenido.

Pruebas reales: cambio de todas las opciones, iconos=0 primera fila, búsquedas con tildes/ñ, ficha, simulación IN que incrementa En planta y reduce Sin registro, feriado, revisión de incidencia, aprobación bloqueada con pendientes, revisar dos incidencias del periodo y aprobar/cerrar, vista previa de marcaciones CSV y click de descarga (evento de descarga de IAB agotó tiempo, archivo no verificado), crear personal, crear horario, restablecer datos, terminal sincronizando, HR sin terminales, viewer sin edición, carga/vacío/desconexión/error/disponible; combinación main-b/sub-a/calendar-c, baseline temporal main-0/sub-0/variant-0 y restitución idéntica tras recarga; navegación con flechas conserva foco y Ctrl+Home conserva vista; selector móvil y copiar elección correctos. Logs sin errores de ejecución.

## Detector y límites

Impeccable detect ejecutado una vez, hook desactivado. Halló texto funcional <11px: corregido a mínimo 11px, badge de revisión visible en móvil. Avisos tiny-text para 11px, edge+shadow del marco, radios/tamaños/colores fuera del DESIGN global son advisories de un prototipo independiente. La identidad MES usa azul #24439a tomado de asistencia; no cambiar DESIGN.md ni PRODUCT.md ni app. No raster generado: logo real preexistente inline. No segundo detector ni nueva auto-pulida. Solo correcciones materiales que determine el revisor.

Revisor: sigue .agents/skills/impeccable/reference/degraded/finish-reviewer.md y craft-floor.md, emite cinco secciones de contrato y disposition ship/fix/rebuild/recapture. Juzga especialmente si las dos filas se descubren y el proceso permite elegirlas por separado, profundidad real de las alternativas y operabilidad móvil. No browser ni mutaciones. Escribe revisión en parts/finish-review.md si útil. No edites artefacto.
