---
version: 1
slug: "frontend-src-features-labor-laborpage-tsx"
primary_target: "frontend/src/features/labor/LaborPage.tsx"
related_targets: ["frontend/src/features/labor/labor.css", "frontend/src/features/labor/api.ts", "docs/PRODUCTION_LABOR_INTERVALS.md", "docs/PHOTO_INBOX.md"]
---

# TSM Core — Tareo Operate surface brief

- **Mode:** Operate.
- **Scope:** extensión acotada del tareo existente. `PRODUCT.md` mantiene la verdad de producto y `DESIGN.md` la autoridad visual; este brief registra solamente esta superficie.
- **Audience and job:** personal autorizado de producción registra y revisa el trabajo del día durante el recorrido de tareo de las 4 p. m. La fotografía Timestamp identifica hora y trabajadores al capturar; la OT y el proceso se deciden después mediante los tramos declarados.
- **Delivery:** declaración precisa, corrección, anulación, reintentos seguros y balances sin duplicación. La bandeja fotográfica y su cruce con tramos están implementados localmente mediante la revisión 0077; su brief propio registra el recorrido. No se aplicaron migraciones ni despliegues en producción.

## Direction contract

THESIS: Register workers' daily hours first; optional precise times prepare reliable photo assignment.

OWN-WORLD: Incumbent mineral canvas, paper panels, graphite actions, Figtree, existing tokens and restrained Operate density.

STORY: Choose worker, OT/process and hours; optionally open time and scope details, save, then review or correct the daily records.

FIRST VIEWPORT: Compact header and date, one visible four-field registration table, optional details below each row, then the daily list. Mobile stacks the labeled fields. A side editor appears only during interval correction; unmigrated databases keep their legacy form.

FORM: Preserve existing composition. Narrow extension; concept roll, ordered-form selection and new-world seed are not applicable.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Built contract

- La envolvente conserva un máximo de 1180 px. La entrada principal ocupa el ancho con trabajador, OT/centro de costo, proceso y horas; a 960 px o menos las filas se apilan con etiquetas. «Detalles» abre un panel debajo de la fila. El editor de corrección conserva sus 340–400 px junto a la lista en escritorio y se apila en pantallas menores. La acción principal permanece en el pie de cada formulario.
- El día en palabras es texto independiente, seguido de un único campo nativo de fecha con su borde y foco. En móvil, el texto pasa arriba y el campo ocupa el espacio entre las flechas. La corrección responde al rechazo explícito del usuario de marcos de fecha anidados; no añadir una caja contenedora alrededor del campo.
- «Desde y hasta» usa controles nativos de hora local `HH:MM` y «Termina al día siguiente» explícito. Los relojes tienen un mínimo de 44 px; a 720 px o menos heredan controles de 48 px y texto de 16 px. La adaptación conserva ambos relojes lado a lado y apila los paneles.
- La duración del tramo y su reparto se expresan en horas y minutos: 08:00–08:15 produce `15 min`, sin redondearse a cero. Descansos y cambios de OT/proceso requieren tramos separados.
- «Corregir» tiene tratamiento neutro; «Quitar» usa el tratamiento de peligro y confirmación con trabajador, destino y consecuencia. Durante la corrección, el trabajador queda fijo y las acciones son «Guardar corrección» y «Cancelar corrección».
- Mientras se guarda o retira, el formulario y la navegación de fecha quedan deshabilitados. La misma clave de operación se conserva tras un fallo de respuesta para reintentar; las correcciones/anulaciones comparan versión vigente.
- Cada tramo aparece una vez junto a sus relojes. Las imputaciones se descuentan de la fila agregada para mostrar solamente el saldo manual; los totales oficiales conservan su fuente contable. Una corrección aún sin guardar no modifica la lista persistida.
- «Cantidad de horas» es la entrada predeterminada. «Desde y hasta» se ofrece dentro de «Detalles» solo cuando `supports_intervals` confirma la migración; no se fabrican horarios históricos. Sin esa capacidad se conserva el formulario anterior.
- «Fotografías de planta» enlaza con `/labor/photos` cuando `supports_photo_inbox` confirma disponibilidad. Cambiar tramos solicita revisar las fotos afectadas; los fallos de publicación no revierten las horas guardadas. La cola durable y sus límites se documentan en `docs/PHOTO_INBOX.md`.

La especificación de datos, desfase de planta, límites, concurrencia y activación vive en `docs/PRODUCTION_LABOR_INTERVALS.md`. Este brief no introduce tokens, tema o identidad nuevos ni modifica la composición de otras rutas.

## Finish evidence

Capturas finales: `.impeccable/review/labor-date-desktop.jpg`, `labor-date-mobile.jpg` y `labor-date-user-628.jpg`, para viewports de 1440 × 1000, 390 × 844 y 628 × 668 respectivamente. Son capturas del viewport en IAB, con shell y demo sintética; el ancho de contenido excluye la barra de desplazamiento. No son exportaciones de página completa. Verifican el día en texto independiente y el único marco nativo de fecha, también con foco visible.

La primera revisión resolvió precisión de duración y semántica de corrección. La revisión final conjunta de tareo y bandeja devolvió `ship`, sin cambios materiales, con las cinco secciones persistence, fidelity, ceiling, material_fixes y keep. El detector se ejecutó una sola vez y devolvió `[]`; no hubo una segunda ejecución. Según la validación de la entrega, pasaron 115 pruebas backend, 88 frontend y la compilación. Se conserva la autoridad de `DESIGN.md`; esta extensión no regenera el sistema global ni su sidecar.


## Pre-commit polish direction — 2026-09-30

El usuario pidió pulir con las skills los controles recién creados antes del commit, conservando el mundo vigente y el comportamiento del tareo. Esta pasada mantiene Figtree, lienzo mineral, papel y acciones principales de contorno grafito; no introduce identidad ni tokens globales.

### Built polish

- Los relojes, navegación de día y acciones principales conservan 44 px en escritorio y 48 px a 720 px o menos. Los campos móviles usan 16 px; los controles secundarios conservan sus dimensiones propias, sin convertir esta medida en una regla para todos los enlaces o segmentos.
- Las entradas de tareo son filas planas con separadores inferiores y acciones «Corregir»/«Quitar» de 44 px, o 48 px en teléfono. La corrección conserva tratamiento neutro y el retiro conserva peligro y confirmación; las acciones pueden envolver.
- El formulario fijo comienza debajo de la barra superior mediante su altura vigente, con desplazamiento interior y pie accesible. A 960 px o menos se apila y deja de ser fijo. Se conserva el día en palabras separado del único campo nativo de fecha.
- La navegación «Fotografías de planta» usa ahora el botón secundario compartido, con contorno completo y superficie de papel, como las acciones equivalentes de otros módulos. Conserva 44 px en escritorio y 48 px en teléfono mediante la medida de control del tareo.

### Pre-commit finish evidence

Capturas de esta pasada: `.impeccable/review/polish-labor-desktop.jpg`, `polish-labor-mobile.jpg` y `polish-labor-user-532.jpg`. Los viewports configurados son 1440 × 1100, 390 × 844 y 532 × 668. Son capturas del primer viewport, no páginas completas; el JPEG nativo de escritorio está redimensionado y se ve suave. El coordinador abrió y validó los archivos.

La validación conjunta informada por el coordinador pasó 40 pruebas frontend en cuatro archivos antes de la copia final y 15 pruebas afectadas después de ella; la compilación pasó después del ajuste de cabecera de fabricación. Tras el ajuste final de contorno compartido en navegación y días, volvieron a pasar las 40 pruebas de los cuatro archivos frontend y la compilación. Esta pasada no cambia backend. El detector se ejecutó una sola vez y devolvió `[]` antes de los últimos ajustes de especificidad, copia, cabecera y contornos; no se repitió ni se presenta como inspección de esos cambios posteriores.

La revisión fresca conjunta pidió corregir únicamente el aviso verde anterior a una asignación persistida en fabricación. La corrección informativa se aplicó; el veredicto posterior está pendiente. Los veredictos de la sección anterior pertenecen a la entrega previa. La demo y sus fotografías son inventadas, con SQLite desechable y Drive simulado. No hubo commit ni despliegue. `DESIGN.md`, `PRODUCT.md` y el sidecar conservan su autoridad y contenido.


### Final polish verdict

The fresh reviewer scored the sole requested fix against the thirteen valid final captures: informational cyan now marks prepared assignment, with green reserved for persisted success; no regressions observed after shared outlined navigation and desktop-right return placement. disposition: ship, covering the scored fix. Remaining: clear. Final four-file frontend run passed 40 tests; final build and git diff --check passed. Local demo only, no commit or deployment in this polish pass.

## Tareo unificado — 2026-10-01

El usuario pidió que la entrada rápida sin Packing List fuera el recorrido predeterminado y señaló la deformación de una fila al desplegar Alcance. Esta pasada conserva la identidad y unifica la entrada en «Registrar tareo»: trabajador, OT/centro de costo, proceso y horas. «Detalles» abre una fila completa debajo para horario, tipo de hora y Alcance/PL opcionales. La lista del día y las diferencias existentes quedan debajo; no hay dos formularios de creación simultáneos. El formulario anterior sigue disponible durante la corrección de un tramo y como compatibilidad cuando la base no admite tramos.

Las casillas tienen 18 × 18 px dentro de etiquetas amplias; dejan de heredar el ancho de los campos de texto. La fila de datos observada en escritorio mide 88,2 px incluso con Alcance abierto. En móvil, los controles principales y relojes miden 48 px y usan texto de 16 px; las filas se apilan desde 960 px y el horario/Alcance desde el mismo umbral. El formulario mantiene una única confirmación de guardado y el reparto entre jornal/extra, horas extra explícitas, horario nocturno y reintento idempotente. La entrada principal conserva su borrador oculta durante la corrección de un tramo; corregir o cancelar no reemplaza su OT inicial ni borra las filas aún sin guardar.

Evidencia de una revisión conjunta de escritorio y móvil: `output/qa/tareo-unificado-desktop.jpg`, `tareo-unificado-detalles-desktop.jpg`, `tareo-unificado-mobile.jpg` y `tareo-unificado-detalles-mobile.jpg`, con viewports de 1480 × 668 y 390 × 844. El ancho de contenido medido fue 1470 y 380 px respectivamente, sin desbordamiento horizontal. Las capturas usan personas y OT ficticias; la fila mostrada es un borrador sin guardar. Las pruebas comprueban una única confirmación de guardado. La comprobación en navegador de la versión final no encontró errores de consola. Se restauró el tamaño normal del navegador y se preservó la pestaña del usuario.

Pasaron 34 pruebas frontend en los tres archivos de tareo y la compilación. El primer intento simultáneo con la compilación alcanzó el límite de 5 segundos en siete pruebas; la ejecución final secuencial con un límite de 20 segundos completó las 34 sin fallos. Esta pasada no cambia backend, migra la base compartida ni despliega; la demo local queda ejecutándose. Los veredictos históricos anteriores no son una revisión externa de este cambio.

## Tareo móvil aprobado para revisión — 2026-10-02

El usuario reportó los diálogos nativos de Android demasiado extensos y pidió introducir el horario mediante números. La entrada principal comienza ahora con «Desde» y «Hasta» visibles, con teclado numérico, normalización a HH:MM y aclaraciones como «4 de la tarde» para 16:00. El total se calcula automáticamente. Cada descanso se excluye mediante tramos separados; se conservan los turnos nocturnos, el reparto jornal/extra y la entrada alternativa «Cantidad de horas» dentro de Detalles. La corrección usa los mismos campos de horario; no cambian los contratos ni cálculos del servidor.

Trabajador, destino y proceso usan el selector existente con una variante compacta: búsqueda, lista desplazable de hasta 220 px (28dvh en ventanas más bajas), cierre al elegir o salir, y navegación por teclado. Abrir la lista no invoca automáticamente el teclado móvil. Producción aparece primero con códigos en orden numérico ascendente, seguida de Grating con su propio orden; las personas sin código quedan al final de su grupo, sin perderse. Se conservan nombres completos. El título, subtítulo y enlace de fotografías están centrados, con el subtítulo inmediatamente después del título.

El campo de fecha centra su valor, también mediante los seudoelementos nativos de WebKit. Por instrucción posterior del usuario, Fotografías de planta exige tanto `production.labor.view` como `photos.view`: se aplica a la navegación, búsquedas, perfil, ruta y los nueve endpoints de la bandeja. Se reutilizan los permisos existentes; Producción Planta conserva Órdenes de trabajo y Tareo y recibe 403 si intenta entrar directamente a la bandeja. El administrador conserva su acceso. No se cambian las asignaciones de roles ni se requieren migraciones.

Validación local final: 80 pruebas frontend de Tareo, fotografías y navegación, 60 pruebas backend de bandeja, lotes, cola y matriz de permisos, tipos y compilación correctos. Revisión en IAB a 390 × 844 y 1440 × 1000, sin desbordamiento horizontal; la lista de procesos mide 220 px y los campos de horario son de texto con inputmode numérico. Capturas en `output/qa/tareo-produccion-movil-mejorado.jpg`, `tareo-horario-movil-mejorado.jpg`, `tareo-selector-movil.jpg` y `tareo-movil-desktop.jpg`. La vista del navegador usa datos locales desechables y el horario ilustrado es un borrador sin guardar. La emulación de tamaño no verifica el teclado de un Android físico. Sin commit ni despliegue en esta pasada.
