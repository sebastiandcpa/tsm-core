---
version: 1
slug: frontend-src-features-production-components-productionworkevidence-tsx
primary_target: frontend/src/features/production/components/ProductionWorkEvidence.tsx
related_targets: [frontend/src/features/production/components/ExecutionPanel.tsx, frontend/src/features/production/components/work-evidence.css, frontend/src/features/production/ProductionWorkDemo.tsx, docs/PRODUCTION_WORK_EVIDENCE.md]
---

# Manufacturing dates and suggested people

Mode: Operate. Scoped local extension of the existing production execution panel.
The user's pinned workflow and incumbent DESIGN.md define the world; no concept
seed or image generation applies. No global redesign or production deployment.

## Direction contract

THESIS: Declare manufacturing days, then consult OT workers and photographs to confirm participation in this packing list.

OWN-WORLD: Existing Figtree, mineral and graphite execution surface; native dates, inherited sections and flat person rows.

STORY: Choose element/process and prior dates; consult a period, inspect people/photos, choose one, confirm responsibility and Assign.

FIRST VIEWPORT: Manufacturing dates before suggestions and team operations; paired desktop dates, stacked mobile fields, small evidence thumbnails.

FORM: Narrow user-specified Operate extension. Preserve the execution composition; no concept roll or new-world seed applies.

FINISH: Desktop/mobile captures, functional checks, detector once, fresh finish review and surface documentation. Disposable SQLite/fake Drive only; no production deployment.

## Built contract

- «Fechas de fabricación» aparece primero dentro del panel de ejecución del elemento/proceso. «Personas sugeridas según tareo» sigue antes de Equipo y sus controles. Un único panel de papel contiene secciones transparentes separadas por reglas; formularios desplegables, personas, resumen de cantidades y trazabilidad conservan esa estructura plana, sin tarjetas anidadas. El marco y radio pertenecen al panel exterior y a cada control nativo. `DESIGN.md` conserva la autoridad visual y `PRODUCT.md` la verdad de producto.
- Inicio real y Término real opcional son campos nativos independientes, cada uno con su marco. El formulario usa dos columnas en escritorio y una a 680 px o menos. Campos, acciones principales y acciones de fila mantienen 44 px mínimos y pasan a 48 px a 680 px o menos; los iconos de cabecera conservan 44 px. El tamaño de campo es explícitamente 16 px y el de etiqueta 14 px, también frente a la especificidad del CSS de ejecución heredado. A 680 px o menos el botón de elegir pasa debajo del nombre. Miniaturas de 144 × 108 px envuelven y enlazan con su fecha de captura.
- Las fechas representan días de fabricación de este elemento y proceso, separados de las horas de tareo. Se admiten días anteriores, no futuros; término exige inicio y orden válido, y el servidor requiere cantidad completa. Guardar fechas no crea sesiones, horas, cantidades ni cambia el estado de ejecución. Corregir fechas guardadas pide motivo, versión vigente y clave de reintento; registra valores anteriores/nuevos, autor y momento del registro. Usa los campos existentes, sin nueva migración.
- La consulta usa la OT, proceso y periodo explícito. Inicia con fechas guardadas o el día de planta; cambiar periodo cancela la petición previa y elimina resultados obsoletos. La lista muestra nombre, días, horas sólo si están autorizadas y fotos coincidentes cuando existen. Una persona con tareo sin fotografías sigue disponible. Tareo fuera del periodo declarado genera un aviso para revisar, sin redistribuirlo.
- «Elegir» prepara el formulario existente; requiere confirmar RESPONSABLE o APOYO y pulsar «Asignar» para vincular al elemento/proceso concreto. Elegir no asigna ni crea sesión. Quienes ya están asignados se identifican y no pueden volver a elegirse desde la sugerencia. El salto al formulario usa desplazamiento instantáneo con movimiento reducido y suave en los demás casos.
- La evidencia pertenece a la OT: varios PL de la misma OT pueden mostrar una persona, sin atribuirle horas, fechas o asignaciones automáticamente. Los tramos explican tareo oficial y no se suman otra vez. No se infiere estructura, Sub-OT, piezas terminadas, consumo o avance físico.
- Consultar exige `production.personnel.assign`; las horas exigen además `production.labor.view`, y las fotos `photos.view` con comprobación de OT/proceso y estado. Oficina puede recibir nombres, días y fotos autorizadas sin horas. Comercial queda fuera por el privilegio de asignación. No se exponen costos o jornales. Los límites de 367 días, 200 personas, 500 fotos y 12 miniaturas por persona se declaran al truncar.

La especificación de fechas, auditoría, esquema, consulta y permisos vive en `docs/PRODUCTION_WORK_EVIDENCE.md`. La extensión no sustituye el sistema global ni distribuye automáticamente trabajo entre packing lists.

## Finish evidence

Capturas finales bajo `.impeccable/review/`: `work-dates-desktop.jpg` con viewport configurado 1440 × 1100 (JPEG nativo redimensionado y suave), `work-dates-mobile.jpg` de 390 × 844 y `work-dates-user-532.jpg` de 532 × 668 muestran el inicio del recorrido. `work-dates-mobile-evidence.jpg`, también de 390 × 844, es un suplemento desplazado intencionalmente para mostrar personas, botones y fotografía. Son capturas del viewport, no exportaciones de página completa. La captura móvil inicial inválida se reemplazó; los cuatro archivos finales se abrieron y validaron. Se completaron dos rondas de inspección.

La demo `/production/local-demo` usa SQLite desechable, dos PL inventados de DEMO-0001 y Drive simulado. El recorrido funcional guardó inicio 28/09/2026, consultó Ana/Bruno, eligió Ana y confirmó asignación; el segundo PL permaneció sin fechas ni asignaciones. No se crearon sesiones ni cambió 0/4. Tras el reinicio final, el primer PL conserva inicio 2026-09-28 y sugerencias disponibles, sin asignaciones, y el segundo conserva fechas/asignaciones vacías para repetir el recorrido.

La fotografía ilustrativa procede de los assets de IA de landing reutilizados en la demo sin cambios; no acredita actividad fabril ni corresponde a un raster nuevo de esta extensión. No se conectó Drive real ni se desplegó o migró producción.

El detector corrió una vez: marcó un borde en pestaña lateral, retirado mecánicamente en el CSS final. La revisión completa fresca no encontró otros problemas materiales y pidió únicamente respetar movimiento reducido al desplazar hacia la asignación. La corrección se aplicó; la pasada posterior de veredicto devolvió `ship` para ese hallazgo. Ese veredicto acotado no es una segunda revisión completa. Según la validación entregada, pasaron 46 pruebas backend, nueve frontend y la última compilación. Este brief documenta el resultado sin modificar `DESIGN.md`, `PRODUCT.md`, sidecar o código de aplicación.


## Pre-commit polish direction — 2026-09-30

El usuario pidió pulir con las skills los controles recién creados antes del commit y después colocar «Volver a fotografías» a la derecha en escritorio, con un contorno alrededor del botón. También pidió comparar las nuevas pestañas y acciones con otros módulos. La pasada preserva Figtree, el lienzo mineral y las acciones de contorno grafito del mundo vigente; no regenera el sistema global.

### Built polish

- Fabricación usa un panel de papel con reglas y secciones planas. Los formularios de fechas y consulta carecen de marco exterior; asignación y ajustes desplegables comienzan con una regla superior. El resumen Planificado/Realizado/Pendiente queda abierto en la misma superficie, sin tarjeta de cantidades.
- Las secciones usan títulos de 16 px, etiquetas de 14 px y campos de 16 px. Notas de apoyo usan 14 px, peso regular y altura de línea 1,5. Las acciones principales y de fila tienen 44 px mínimos en escritorio y 48 px en teléfono a 680 px o menos; conservan hover, foco y deshabilitado heredados.
- Los días mostrados junto a personas y fotografías usan `DD/MM/YYYY`; las capturas incluyen el reloj. Si el primer y último día coinciden se muestra una sola fecha. Las notas declaran que las horas pertenecen a la OT y que elegir todavía requiere confirmar el packing list y pulsar «Asignar».
- La selección de una persona y la petición de un motivo usan aviso informativo. El aviso de éxito «Operación guardada.» queda reservado a la operación persistida. Las insignias de ejecución conservan texto y tonos semánticos del sistema.
- En la demo, «Volver a fotografías» usa el botón secundario compartido, con contorno completo e icono Carbon de regreso, siguiendo «Volver al catálogo» en el módulo de órdenes. Mantiene 44 px mínimos en escritorio y 48 px en teléfono. Ocupa la columna derecha junto al título a partir de 681 px; el texto explicativo ocupa la fila inferior. A 680 px o menos conserva el flujo original encima del título. El selector de elemento y packing list ocupa el ancho disponible, con campo de 16 px y foco visible.

### Pre-commit finish evidence

Capturas bajo `.impeccable/review/`: `polish-work-desktop.jpg`, `polish-work-mobile.jpg` y `polish-work-user-532.jpg`, con viewports configurados de 1440 × 1100, 390 × 844 y 532 × 668. Son primeros viewports, no páginas completas; el JPEG nativo de escritorio está redimensionado y suave. `polish-work-assignment.jpg` y `polish-work-mobile-evidence.jpg` son suplementos desplazados deliberadamente para mostrar asignación y evidencia. El coordinador abrió y validó todos los archivos de esta pasada.

La validación conjunta informada por el coordinador pasó 40 pruebas frontend en cuatro archivos antes de la copia final y 15 pruebas afectadas después; la compilación pasó tras colocar el enlace a la derecha. Tras el ajuste final de contorno compartido en navegación y días, volvieron a pasar las 40 pruebas de los cuatro archivos frontend y la compilación. Esta pasada no cambia backend. El detector se ejecutó una sola vez y devolvió `[]` antes de los últimos ajustes de especificidad, copia, cabecera y contornos. No se repitió ni se trata como comprobación de los cambios posteriores.

La revisión fresca completa devolvió `fix` exclusivamente por el aviso verde de confirmación antes de persistir la asignación. Se aplicó la separación entre aviso informativo y éxito; el veredicto posterior de esa corrección está pendiente. Los veredictos de la sección anterior corresponden a la entrega previa. Las fotografías siguen siendo rasters ilustrativos de IA de landing ya reutilizados, sin alteración ni nueva generación. La demo continúa explícitamente inventada, con SQLite desechable y Drive simulado. No hubo commit, migración o despliegue; `DESIGN.md`, `PRODUCT.md`, sidecar y código de aplicación quedan fuera del alcance de esta documentación.


### Final polish verdict

The fresh reviewer scored the sole requested fix against the thirteen valid final captures: informational cyan now marks prepared assignment, with green reserved for persisted success; no regressions observed after shared outlined navigation and desktop-right return placement. disposition: ship, covering the scored fix. Remaining: clear. Final four-file frontend run passed 40 tests; final build and git diff --check passed. Local demo only, no commit or deployment in this polish pass.
