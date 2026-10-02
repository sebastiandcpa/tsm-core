---
primary_target: "frontend/src/features/attendance/AttendancePage.tsx"
related_targets: ["frontend/src/features/attendance/AttendanceTimesheet.tsx", "frontend/src/features/attendance/AttendanceViews.tsx", "frontend/src/features/attendance/attendance.css"]
---

# Control de asistencia

Operate: RR. HH. consulta jornadas, revisa incidencias y prepara el tareo. User-approved reference: `docs/muestrario-asistencia.html`, selections A/A/B/A/D/C/B (identity/states/navigation/today/timesheet/incidents/people). Extend the current MES; retain API arithmetic, RBAC, Today and Hours comparison. Mobile retains all actions and scrollable sheet data. No new raster assets.

## Direction contract

THESIS: Organize attendance by four tasks, with a payroll sheet and person-level review.

OWN-WORLD: Current MES blue, Figtree, compact controls, mineral canvas, existing attendance state colors.

STORY: Find the area, review a person's days, correct authorized hours, download or advance the period.

FIRST VIEWPORT: Current heading above four area tabs and their sub-tabs; sheet title, status, Excel and next action above daily J/H.S. columns.

FORM: User-selected prototype B navigation, D sheet, C incident cards, B personal table and right drawer. Seed: user-selected, no randomization.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Implementación registrada

Las elecciones aprobadas **A/A/B/A/D/C/B** se concretaron en identidad azul MES y estados actuales; cuatro áreas (Jornada, Revisión, Planilla y Configuración); Hoy conservado; Tareo como hoja con J/H.S., totales, estado, Excel y acción del periodo; Incidencias agrupadas por persona con acciones por jornada y «Más filtros»; Personal en tabla con ficha a la derecha e historial horario. La selección azul usa los tokens compartidos en claro y oscuro. Figtree, cálculos, permisos y comparación de horas se conservan.

La implementación se registra en `DESIGN.md`, bajo Components → Asistencia, con alcance local. La revisión independiente devolvió `disposition: fix` con un único `material_fixes`: persistir estas elecciones. Ese punto se atendió mediante el merge de documentación; no se modificó la interfaz para documentarla. El veredicto posterior resolvió esa corrección con `disposition: ship`, registrado en `output/qa/attendance-finish-review.md`. No se cambió la identidad global, el frontmatter, las reglas de otros módulos ni se creó un sidecar global (`.impeccable/design.json` no existe).

## Verificación y evidencia

- Ajustes solicitados el 02/10: Jornada, Revisión, Planilla y Configuración quedan sin íconos; las vistas secundarias los conservan. La barra gana presencia con fondo de superficie, borde fino, cuatro opciones ajustadas al contenido y relleno azul con texto inverso en el activo. Comprobado en 1366 px y 375 px: cuatro etiquetas visibles, sin desbordamiento horizontal, cero SVG en áreas y dos en Hoy/Calendario. Las 29 pruebas de AttendancePage/AttendanceViews y el build pasan. Se incluye en la entrega general.

- Verificaciones recibidas del constructor: **93 pruebas relevantes aprobadas**, correspondientes a 92 de la suite completa más la nueva prueba de «Más filtros»; el grupo AttendanceViews suma **17 pruebas aprobadas**. Build TypeScript/Vite y comprobación de diferencias aprobados. Esta pasada de documentación no volvió a ejecutar pruebas ni build.
- Vista local usada para QA: `http://localhost:5191/attendance-local-preview.html?attendance=timesheet&example_from=2026-09-16&example_to=2026-09-30`. Usa datos ficticios y bloquea mutaciones; las capturas no acreditan escrituras en producción.
- Capturas inspeccionadas: `.impeccable/review/attendance/desktop-tareo.png`, `desktop-incidencias.png`, `desktop-personal.png`, `user-1270-personal.png`, `mobile-tareo.png`, `mobile-incidencias-detail.png` y `mobile-personal.png`. Documentan hoja, agrupación por persona, ficha lateral y adaptación móvil de esta plantilla. No son raster publicados dentro del producto.
- Generación de Excel corroborada por el aviso del navegador y las pruebas reales de exportación. **No se inspeccionó el archivo descargado**: el navegador integrado no entregó el archivo. No se declara verificación visual de ese libro.
- Esta pasada inspeccionó `AttendancePage.tsx`, `AttendanceTimesheet.tsx`, `AttendanceViews.tsx`, `attendance.css`, `components/PersonHistory.tsx` y `components/PersonDrawer.tsx`, además de las capturas anteriores. No cambió código de aplicación, detectores, navegación del navegador ni datos, y no creó nuevos raster de producto.
