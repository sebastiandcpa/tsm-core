---
target: Control de asistencia (frontend/src/features/attendance)
total_score: 25
max_score: 40
na_heuristics:
p0_count: 0
p1_count: 4
target_identity: "file:C:\\Users\\Usuario\\Desktop\\tsm-core-repo\\frontend\\src\\features\\attendance\\AttendancePage.tsx"
target_fingerprint: "sha256:0501616a73782157e49ffab381d081e93083f8a45290773633b677d62b804f71"
target_path: "C:\\Users\\Usuario\\Desktop\\tsm-core-repo\\frontend\\src\\features\\attendance\\AttendancePage.tsx"
timestamp: 2026-10-02T03-07-01Z
slug: rontend-src-features-attendance-attendancepage-tsx
---
# Control de asistencia — auditoría de UI y UX (2026-10-01)

> Auditoría previa al rebranding del módulo. No se cambió código: solo se mapeó y se midió.
> Método: lectura del código de los 9 submódulos, recorrido de la vista local con datos ficticios
> (`frontend/attendance-local-preview.html`) en escritorio a 1440 px y en celular a 390 px, detector
> automático de diseño y medición de desbordes en el navegador.
> Evaluación en un solo contexto: no se usaron subagentes porque no se pidieron.
> Capturas de escritorio: `output/qa/asistencia-2026-10-01/`.

## 1. Resumen

| | Puntaje | Lectura |
|---|---|---|
| Experiencia (10 heurísticas de Nielsen) | **25 / 40** | Aceptable. Necesita trabajo en consistencia y carga visual. |
| Calidad técnica (5 dimensiones) | **14 / 20** | Bueno. Lo débil es la coherencia con el resto de la app. |

El módulo **funciona y es honesto con los datos**. "Hoy" es la mejor pantalla de la app en su tipo. El
problema no es que falten funciones, sino que creció como **una app dentro de la app**:
- tiene su propia paleta de estados, sus propias piezas y sus propios filtros;
- tiene 9 pestañas al mismo nivel, sin jerarquía;
- su flujo más importante, cerrar la quincena, está escondido.

**Los 5 problemas que más pesan**
1. **Colores con otro significado que en el resto del MES.** Una salida normal se pinta en rojo, el
   color de peligro. La tardanza sale en ámbar en Hoy y en cian en Incidencias y Tareo. Además cada
   fila de Personal y Horarios lleva una etiqueta verde de "Activo".
2. **Nueve pestañas planas.** Mezclan lo diario (Hoy), la revisión (Incidencias, Histórico), la
   planilla (Tareo, Reportes) y la configuración (Personal, Horarios, Terminales). En celular solo se
   ven tres.
3. **El cierre de quincena está enterrado.** El estado del periodo es una línea gris chica. La descarga
   está en otra pestaña y tiene dos caminos distintos: "Generar reporte" y "Plantilla de producción".
4. **Muros de filtros y botones repetidos.**
   - Tareo tiene unos 18 controles antes de la tabla.
   - Histórico e Incidencias muestran 8 filtros fijos y "Justificar" (más "Revisar") en cada una de las 50 filas.
5. **Datos que no cuadran en pantalla.**
   - En Calendario, "Por revisar" muestra 2 en las cifras y 9 en la lista.
   - En Terminales hay dos columnas llamadas "Equipo", y la columna "Agente" muestra la conexión del equipo.

## 2. Mapa del módulo

### 2.1 Quién lo usa y con qué permiso

| Permiso | Qué habilita | Quién lo tiene (según la matriz de roles) |
|---|---|---|
| `attendance.view` | Ver todas las vistas, salvo Terminales | Administrador, RR. HH., Gerencia, Administración |
| `attendance.manage` | Editar personal, dar de baja o reactivar, administrar horarios y feriados | Administrador, RR. HH. |
| `attendance.justify` | Justificar jornadas, fijar horas en el Tareo, enviar el periodo a revisión | Administrador, RR. HH. |
| `attendance.approve` | Aprobar y cerrar el periodo del Tareo | Administrador |
| `attendance.devices.manage` | Ver Terminales y pedir la sincronización del padrón | Administrador |

### 2.2 Los 9 submódulos

| # | Pestaña | Para qué sirve | Contenido | Acciones | Archivo |
|---|---|---|---|---|---|
| 1 | **Hoy** | Saber quién está en planta ahora | 5 cifras que también filtran, movimientos del día en vivo, tabla de personal con barra de jornada y marca de "ahora" | Buscar, filtrar por grupo, sonido de marcaciones, abrir el cajón de la persona (justificar desde ahí) | `AttendancePage.tsx`, `PresenceTable`, `MovementFeed`, `PersonDrawer` |
| 2 | **Tareo** | Hoja quincenal de pago (J y H.S. por día) | 6 cifras, leyenda que filtra por estado, matriz persona × día agrupada por Planilla y RHP, totales | Elegir periodo y fechas con "Aplicar", editar las horas de un día, dar de baja a una persona, mandar el periodo a revisión, aprobar o cerrar, ampliar la tabla | `AttendanceTimesheet.tsx` |
| 3 | **Histórico** | Una fila por persona y día (hasta 31 días) | 4 o 5 cifras que filtran, tabla con barra de jornada, ingreso, salida, jornal, H. extras y estado | 7 filtros, ver detalle del día, justificar, abrir el día en Tareo | `AttendanceViews.tsx` (`AttendanceReport`) |
| 4 | **Calendario** | Ver el mes: actividad, feriados y cumpleaños | Cuadrícula mensual, panel del día seleccionado con cifras y lista por revisar | Cambiar de mes, ver Asistencia o Cumpleaños, marcar feriado, ir a Incidencias | `AttendanceCalendar.tsx` |
| 5 | **Reportes** | Descargar Excel o CSV | Formulario de rango y tipo; vista previa después de generar; aparte, la plantilla quincenal TSM SAC | Generar, descargar Excel o CSV, descargar la plantilla | `AttendanceExports.tsx`, `attendanceReportExport.ts` |
| 6 | **Personal** | Padrón del marcador | Tabla con documento, grupo, puesto, modalidad, horario, estado y última marcación | Editar ficha, asignar horario con vigencia, dar de baja o reactivar | `AttendanceViews.tsx` (`AttendancePeople`) |
| 7 | **Horarios** | Catálogo de horarios | Tabla con días y horas, personas asignadas y estado | Crear, editar (con fecha de vigencia), desactivar, eliminar | `AttendanceSchedules.tsx` |
| 8 | **Terminales** | Estado del equipo Hikvision y del agente | Una fila por equipo: contacto, última marcación, agente y sincronización | Pedir la sincronización del personal | `AttendanceViews.tsx` (`AttendanceDevices`) |
| 9 | **Incidencias** | Jornadas que no cuadran con el horario | Lo mismo que Histórico, filtrado por incidencia | Justificar, revisar (estado y motivo) | `AttendanceReport` con `incidents` |

### 2.3 Ventanas y paneles (8 modales y 1 cajón)

| Dónde | Qué hace |
|---|---|
| Hoy | Cajón de la persona: marcaciones del día, historial de 5 días, justificar |
| Histórico e Incidencias | Detalle del día (cifras, motivos, incidencias, marcaciones originales); Justificar (`JustifyForm`); Revisar incidencia |
| Tareo | Editar las horas de un día (`DayHoursEditor`); estado de la persona (baja o reactivación) |
| Personal | Editar ficha (identificación, planilla y reportes, horarios con vigencia); dar de baja o reactivar |
| Horarios | Crear o editar un horario (tabla de 7 días con refrigerio y jornal) |

### 2.4 Flujos principales

1. **Mirar la planta (supervisor, vigilancia):** Hoy → cifra "En planta" → tabla filtrada → persona → cajón.
2. **Revisar incidencias (RR. HH.):** Incidencias → filtrar por tipo → Justificar o Revisar → "Abrir este día en Tareo".
3. **Cerrar la quincena (RR. HH. y administrador):**
   1. En Tareo, elegir "Quincena en curso" y corregir celdas.
   2. Pulsar "Enviar a revisión", luego Aprobar y luego Cerrar.
   3. En Reportes, descargar la "Plantilla de producción · TSM SAC".

   Hoy son 2 pestañas y unos 8 pasos sin guía visible.
4. **Alta, baja y horario (RR. HH.):** Personal → ⋯ → Editar → Horario con vigencia; o ⋯ → Desactivar con fecha y motivo.
5. **Equipo sin conexión (administrador):** el aviso en Hoy explica la causa → chip "Hikvision" → Terminales → Sincronizar.

Saltos entre vistas que ya existen y conviene conservar: de Histórico e Incidencias a Tareo (por día),
de Calendario a Incidencias (por día) y del chip del equipo a Terminales. Cada pestaña tiene su propio
enlace (`?attendance=`) y cada vista recuerda sus filtros.

### 2.5 Piezas visuales del módulo frente a las de la app

| Pieza | En asistencia | En el resto de la app | Situación |
|---|---|---|---|
| Etiqueta de estado | `StateTag` y `attendance-state` (propios) | `StatusBadge` (escala de 8 estados con forma de punto) | Duplicada |
| Tira de cifras | `summary-strip` en Hoy, `InsightStrip` en las demás | `summary-strip` | Dos versiones |
| Segmentado | `Segmented` propio | Pestañas C (`tablist`) | Duplicado |
| Filtros | Barra de etiquetas y campos siempre visible | Filtros D (búsqueda y botón "Filtros") | Solo Hoy usa el de la app |
| Pestañas del módulo | `<nav>` con botones y un tono por vista | Pestañas C | Propias |
| Barra de jornada (`ShiftBar` y `ShiftScale`) | Propia y buena | No existe | Mantener: es identidad del módulo |

### 2.6 Paleta propia de estados (no coincide con la escala de la app)

| Estado | Color en asistencia | Lo que ese color significa en el MES |
|---|---|---|
| Ingreso, En planta | verde (`success`) | Terminado o completado |
| Fuera de planta | cian (`info`) | Nota informativa |
| **Salida** (movimiento normal) | **rojo (`danger`)** | Error o acción destructiva |
| Sin registro | ámbar (`warning`) | Requiere revisión ✔ |
| Justificada | violeta (`alt`) | Sin significado asignado |
| **Tardanza** | ámbar en Hoy, **cian** en Incidencias y Tareo | Debería ser un solo tono |
| Activo (personal, horario) | verde en cada fila | Color sin dato que lo justifique |

## 3. Puntajes

### 3.1 Experiencia: 25 / 40

| # | Heurística | Puntaje | Hallazgo clave |
|---|---|---|---|
| 1 | Visibilidad del estado del sistema | 3 | "Al día" y "Hace N s", marcas "prov." y "a mano", aviso de equipo caído con causa. El estado del periodo del Tareo se ve poco. |
| 2 | Coincidencia con el mundo real | 3 | Usa el idioma de planta (J, H.S., planilla, RHP). "s/m", "Agente" y "Modalidad" piden explicación. |
| 3 | Control y libertad | 3 | Cancelar, Esc, "Volver a lo calculado", vigencias. "Aplicar" en el Tareo es un paso extra que no se nota. |
| 4 | Consistencia y estándares | **1** | Paleta propia, dos tiras de cifras, filtros distintos por vista, pestañas propias, tardanza en dos colores. |
| 5 | Prevención de errores | 3 | Motivo obligatorio, confirmación de baja, periodo aprobado bloquea la edición, fechas inválidas deshabilitan "Aplicar". |
| 6 | Reconocer en vez de recordar | 2 | 9 pestañas planas; códigos s/m, J y H.S.; leyendas al pie; "Justificar" frente a "Revisar". |
| 7 | Flexibilidad y eficiencia | 2 | Recuerda filtros y tiene enlaces profundos (bien). No hay acciones en lote en Incidencias ni atajos. |
| 8 | Estética y diseño mínimo | 2 | Muros de filtros, botones repetidos por fila, etiquetas "Activo" por todas partes, pantallas medio vacías. |
| 9 | Recuperarse de errores | 3 | Avisos de API con reintento; la causa del equipo caído se explica. |
| 10 | Ayuda y documentación | 3 | "Cómo se calculan las horas", notas y leyendas. Son párrafos largos en gris claro. |

### 3.2 Calidad técnica: 14 / 20

| Dimensión | Puntaje | Hallazgo clave |
|---|---|---|
| Accesibilidad | 3 | Nombres accesibles, `aria-pressed` en filtros, foco que vuelve al cerrar modales, anuncio en vivo de cada marcación. Texto de 8 a 9 px en el celular; dos columnas "Equipo". |
| Rendimiento | 3 | Memoización amplia; la consulta se pausa con la pestaña oculta. El reloj vuelve a dibujar la página cada segundo (los cálculos sí están limitados por minuto). |
| Adaptación a pantallas | 3 | Sin desbordes a 390 px en las 9 vistas (medido). La navegación esconde 6 de 9 pestañas en celular; hay 15 cortes de pantalla distintos. |
| Temas | 3 | 613 usos de tokens, 1 color fijo (en CSS muerto); el tema oscuro funciona por tokens. El problema es el significado de los colores, no los colores fijos. |
| Coherencia de implementación | **2** | 1.996 líneas de CSS, 23 `!important`, 19 tamaños de letra, 9 clases sin uso y componentes paralelos a los de la app. |

**Detector automático:** 1 aviso, la raya lateral de color en los cumpleaños del calendario
(`attendance.css:1780`). Es un patrón válido de calendario, así que es un falso positivo parcial. El
patrón sí se repite donde no aporta: las filas por revisar del Tareo y la raya roja o verde de cada
movimiento.

## 4. Hallazgos por prioridad

No hay P0: nada impide trabajar.

### P1 — Graves (antes del rebranding hay que decidirlos)

**[P1-1] Paleta de estados propia y contradictoria**
- **Dónde:** `attendance.css:12-28` (tokens `--att-*`), `MovementFeed.tsx`, `.attendance-tag--late` (líneas 1960 y 1518), `StateTag` en Personal y Horarios.
- **Impacto:** el rojo en cada salida enseña a ignorar el rojo. Cuando haya una alarma real ya no se va a notar. La tardanza no se reconoce entre vistas.
- **Arreglo:** usar `StatusBadge` y la escala de la app.
  - Salida: neutro con ícono de sentido.
  - Tardanza: ámbar en todas las vistas.
  - "Activo": sin color; solo marcar lo inactivo.
  - Justificada: definir si entra en la escala (por ejemplo, neutro con contorno).

**[P1-2] Arquitectura plana de 9 pestañas**
- **Dónde:** `AttendanceViews.tsx:21` (`ATTENDANCE_VIEWS`), `AttendancePage.tsx` (`attendance-nav`).
- **Impacto:** la supervisora de planta y la encargada de RR. HH. ven las mismas 9 opciones aunque usan 2 o 3. En celular solo se ven 3 sin scroll.
- **Arreglo:** agrupar por trabajo. Propuesta a validar:
  - **Jornada:** Hoy, Calendario.
  - **Revisión:** Incidencias, Histórico.
  - **Planilla:** Tareo, Reportes.
  - **Configuración:** Personal, Horarios, Terminales.

**[P1-3] El cierre de quincena no se ve como un flujo**
- **Dónde:** `AttendanceTimesheet.tsx` (línea de "Periodo: Borrador" y botón "Enviar a revisión"), `AttendanceExports.tsx` (dos caminos de descarga).
- **Impacto:** es el trabajo con más consecuencia, porque es el pago. Hoy depende de saber de memoria que hay que ir a otra pestaña y cuál de los dos botones usar.
- **Arreglo:** una cabecera de periodo con los pasos Borrador → En revisión → Aprobado → Cerrado.
  - Muestra cuántas celdas faltan revisar, la siguiente acción y la descarga de la plantilla TSM SAC en el mismo lugar.
  - Reportes queda para descargas ad hoc.

**[P1-4] Muros de filtros y acciones repetidas en cada fila**
- **Dónde:** barras `attendance-register__filters--bar` de Tareo, Histórico, Incidencias y Reportes; columna de acciones de `AttendanceReport`.
- **Impacto:**
  - Tareo tiene unos 18 controles antes del primer dato.
  - Histórico tiene 50 botones "Justificar" iguales.
  - "Empresa" es texto libre ("Empresa exacta"): si se escribe distinto, desaparecen filas sin aviso.
- **Arreglo:**
  - Usar el patrón de filtros de la app: búsqueda más el botón "Filtros", con chips de lo activo.
  - Pasar las acciones de fila al menú ⋯ o mostrarlas al elegir la fila.
  - Convertir Empresa en una lista.

### P2 — Molestias con solución alternativa

**[P2-5] Incidencias es una copia de Histórico.** No tiene identidad de bandeja de trabajo:
- no agrupa por persona;
- no tiene acciones en lote;
- la diferencia entre "Justificar" y "Revisar" no se explica en pantalla.

Propuesta: bandeja agrupada por tipo y persona, con resolución en lote.

**[P2-6] La misma etiqueta muestra datos distintos.** En el panel del día del Calendario, "Por revisar"
dice 2 en las cifras y 9 en la lista. La lista suma "sin registro" e incidencias; las cifras no
(`AttendanceCalendar.tsx`, panel `attendance-calendar__detail`).

**[P2-7] Etiquetas cruzadas en Terminales.**
- Hay dos columnas "Equipo".
- "Agente" muestra la conexión del equipo y la segunda "Equipo" muestra el diagnóstico del agente.
- "Personal del equipo" muestra el estado de la sincronización.

(`AttendanceViews.tsx`, `AttendanceDevices`.)

**[P2-8] Los horarios habituales dicen "—" personas asignadas.** Son los que rigen a casi todo el
personal (`AttendanceSchedules.tsx:226`). Debería decir "Todo el grupo sin horario propio (N)".

**[P2-9] Pantallas que se ven inacabadas.**
- Reportes es un formulario y nada más hasta generar.
- Horarios y Terminales son tablas de 1 o 2 filas en un lienzo vacío.
- El Tareo semanal ocupa la mitad del ancho y deja un hueco a la derecha.

**[P2-10] El encabezado no orienta.** El título siempre dice "Control de asistencia" y el subtítulo de
las vistas 2 a 9 es el mismo texto genérico. La pestaña es la única pista de dónde se está.

**[P2-11] No hay ficha de persona.** RR. HH. pidió cumpleaños, modalidad, empresa y categoría. Hoy
existen el cajón (solo desde Hoy) y el modal de edición; desde Personal no se puede ver a alguien sin
entrar a editarlo.

**[P2-12] Hoy en celular.** Los movimientos van antes que la tabla de personal, con su propio scroll
dentro de la página. La quinta cifra queda sola en la grilla de 2 columnas. El sonido solo existe con
mouse, lo cual está bien: es para el tablero fijo.

### P3 — Pulido y deuda

- **[P3-13] Tipografía fuera de escala:** 19 tamaños distintos, incluidos 8, 9 y 9,5 px (eje del histórico en el celular, días del calendario). El mínimo del sistema es 11,5 px para etiquetas.
- **[P3-14] Deuda de CSS:**
  - 1.996 líneas, 15 cortes de pantalla distintos (la app usa 1120 y 520) y 23 `!important`.
  - 9 clases sin uso, entre ellas una banda con degradado azul y violeta que ya no se pinta: `attendance-calendar__band` y `attendance-calendar__summary`.
- **[P3-15] Componentes paralelos:** `StateTag`, `InsightStrip` y `Segmented` duplican piezas de la app.
- **[P3-16]** `AttendanceViews.tsx` reúne 3 vistas en 691 líneas; conviene separarlas al rediseñar.
- **[P3-17] Raya lateral de color** en movimientos, filas del Tareo y cumpleaños: es el patrón que el detector marca como "hecho con IA".

## 5. Qué le pasa a cada usuario

**Encargada de RR. HH. (cierre quincenal, en oficina)**
- Entra al Tareo y ve 18 controles antes de la tabla.
- No sabe si el periodo ya está aprobado sin leer una línea gris.
- Para descargar va a otra pestaña y elige entre "Generar reporte" y "Plantilla de producción" sin saber cuál es la buena.
- "s/m" en rosa y ámbar en media tabla se siente como error, aunque es "pendiente de verificar".

**Supervisor de planta en tablet (Hoy)**
- Las cifras-filtro son excelentes.
- Con guantes: las pestañas hacen scroll lateral y Incidencias queda fuera de la vista.
- Cada salida aparece en rojo y parece un problema.

**Administrador del sistema (Terminales y Horarios)**
- Lee "Agente: En línea" y "Equipo: Equipo conectado" y no sabe cuál es cuál.
- Ve que el horario de planta tiene "—" personas, cuando lo usa casi todo el personal.

**Gerencia (solo lectura)**
- Ve las 9 pestañas, incluidas Horarios y Personal, que no le sirven.
- No tiene un resumen del periodo: tendría que armarlo desde Histórico.

## 6. Lo que funciona (conservar en el rebranding)

- **Hoy:**
  - las cifras son a la vez el filtro (mismo gesto que en Órdenes);
  - la barra de jornada por persona, con la marca de "ahora";
  - los movimientos agrupados por hora, con resaltado de lo nuevo y anuncio para lector de pantalla.
- **Honestidad de datos:** "Sin registro no es una falta confirmada", "prov.", "a mano", la causa del equipo caído y el mes futuro sin cifras inventadas.
- **Calendario:** vista de cumpleaños y feriados en el mismo lugar; del día se salta a Incidencias.
- **Memoria y enlaces:** cada vista recuerda sus filtros y tiene su propio enlace; los saltos por día entre vistas.
- **Base técnica:** casi todo con tokens, tema oscuro funcional, 13 archivos de pruebas en el módulo.

## 7. Insumos para la plantilla (cuando des la orden)

**Pantallas y estados que la plantilla debe cubrir**
- Las 9 vistas.
- 8 modales y 1 cajón.
- Estados vacío, cargando, error y equipo sin conexión.
- Celular para Hoy y Tareo.
- El periodo del Tareo en sus 4 estados.

**Decisiones que te voy a pedir**
1. **Agrupar las pestañas:** las 4 áreas propuestas (Jornada, Revisión, Planilla, Configuración), otra agrupación, o dejarlas planas.
2. **Paleta de estados:** adoptar la escala del MES (propuesta) o mantener colores propios del módulo.
3. **Tareo como flujo de quincena,** con pasos y la descarga en el mismo lugar.
4. **Ficha de persona** (página o cajón) desde Personal.
5. **Reportes:** unificar las dos descargas o dejar la plantilla TSM SAC solo en el Tareo.

**Lo que no se toca**
- Reglas de cálculo: tolerancia de 15 minutos, conteo desde la hora del horario, redondeos.
- API, permisos, marcaciones guardadas.
- La honestidad de "sin registro".
- La barra de jornada, que es la identidad del módulo.

## 8. Verificación y límites

- **Revisado:** las 9 vistas en escritorio a 1440 px (capturas en `output/qa/asistencia-2026-10-01/`); las 9 a 390 px, medidas sin desbordes en el navegador del panel.
- **Falso positivo descartado:** las capturas automáticas a 390 px de Edge sin ventana salían recortadas. Era un límite de ancho mínimo de ese navegador, no de la app.
- **Datos:** ficticios. Algunas cifras raras de la vista local son artefactos del ejemplo y no se cuentan como hallazgos, por ejemplo 52 h de extras a las 22:00 o tardanzas sin aviso en Histórico.
- **No verificado:**
  - comportamiento con datos reales de Azure;
  - tablets táctiles reales;
  - el modo oscuro vista por vista (solo Hoy, en celular).
- **Deuda fuera de este módulo, solo reportada:** `DESIGN.md` sigue describiendo el acento grafito y el botón principal de contorno. Desde hoy la app usa azul plano y botón relleno, así que hay que actualizarlo.
