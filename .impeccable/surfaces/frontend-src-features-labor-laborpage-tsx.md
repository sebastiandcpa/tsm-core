---
version: 1
slug: "frontend-src-features-labor-laborpage-tsx"
primary_target: "frontend/src/features/labor/LaborPage.tsx"
related_targets: ["frontend/src/features/labor/labor.css", "frontend/src/features/labor/api.ts", "docs/PRODUCTION_LABOR_INTERVALS.md", "docs/PHOTO_INBOX.md"]
---

# TSM Core — Tareo Operate surface brief

## Corrección de superposición del 15 de octubre de 2026

La cuadrícula de escritorio reserva tres filas: encabezado, herramientas y espacio restante para la planilla. Corrige la superposición de «Planilla del día» y «Diferencias del día» sobre «Documentos y datos». Validación local con todas las herramientas visibles a 1600, 1100 y 390 px: separación de 12 px, sin desbordamiento horizontal, navegación entre ambas vistas correcta. Pasan 40 pruebas de Tareo y la compilación. Capturas con datos ficticios y guardado bloqueado en `output/tareo-tabs-fix-2026-10-15/`. Cambio pendiente de publicación.

- **Mode:** Operate.
- **Scope:** extensión acotada del tareo existente. `PRODUCT.md` mantiene la verdad de producto y `DESIGN.md` la autoridad visual; este brief registra solamente esta superficie.
- **Audience and job:** personal autorizado de producción registra y revisa el trabajo del día durante el recorrido de tareo de las 4 p. m. La fotografía Timestamp identifica hora y trabajadores al capturar; la OT y el proceso se deciden después mediante los tramos declarados.
- **Delivery:** declaración precisa, corrección, anulación, reintentos seguros y balances sin duplicación. La bandeja fotográfica y su cruce con tramos están implementados localmente mediante la revisión 0077; su brief propio registra el recorrido. No se aplicaron migraciones ni despliegues en producción.

## Direction contract

THESIS: Register workers' daily hours first; optional precise times prepare reliable photo assignment.

OWN-WORLD: Incumbent mineral canvas, paper panels, graphite actions, Figtree, existing tokens and restrained Operate density.

STORY: Choose worker, OT/process and hours; optionally open time and scope details, save, then review or correct the daily records.

FIRST VIEWPORT: Date and registration action above a daily worker sheet on every device. Workers without records appear first, with direct registration actions; each worker's full day is consolidated across OT/process/general activities. Registration and correction open in a floating form above the sheet; differences have their own view. Touch and narrow screens use a guided form and labeled worker rows. Unmigrated databases keep their legacy compatibility form.

FORM: Preserve the incumbent visual world; the latest user request extends the daily-sheet and floating-form design to mobile and tablet, with a simpler guided composition. The user's final direction prioritizes filling the daily worker sheet; OT is a work attribute, never the main navigation. Concept roll and new-world seed are not applicable.

FINISH: unreviewed and undocumented is unfinished; this build ends with the finish review, the verdict, DESIGN.md, and every shipping raster carrying its provenance

## Built contract

- Refactorización de escritorio (2026-10-04), revisada tras el rechazo del usuario de la navegación por OT: desde 1100 px, con hover y puntero preciso, el módulo se organiza como planilla diaria. Una fila por trabajador suma su jornada completa, con jornal/extra, trabajo registrado y detalle desplegable de OT, proceso, horario, alcance, PL y acciones. Las personas sin registros aparecen primero; búsqueda por nombre/código y filtros Todos / Sin registros / Con registros permiten continuar el recorrido del día. Fecha y acción principal permanecen arriba. Los totales provienen solamente de registros canónicos, sin duplicar imputaciones; los pendientes de valorizar son visibles.
- Registrar desde una persona la incorpora al formulario sin borrar otros borradores ni duplicar una fila ya abierta de esa persona. La entrada por filas permite varias OT/personas en el mismo día; «Usar equipo del día anterior» conserva su comportamiento. Guardar vuelve a la planilla actualizada. El borrador persiste al consultar la planilla y cambiar entre tablet y escritorio; el cambio de fecha inicia otro borrador. Permisos, corrección, confirmación de retiro y contratos del servidor permanecen. Una auditoría que falla no se muestra como cero. Celular/tablet conservan su recorrido y estilos aprobados. La vista local usa fixtures y bloquea escrituras.
- Validación de esta revisión: 49 pruebas de Tareo y compilación correctas. Revisión visual de planilla y entrada a 1191 × 668 y del recorrido móvil a 390 × 844; sin desbordamiento horizontal. Capturas en `output/labor-local-review/`. Los cambios permanecen locales, sin commit ni despliegue.
- Por petición del usuario, Registrar, Agregar horas y Corregir abren formularios flotantes en escritorio. La planilla permanece montada debajo y conserva filtros y detalles abiertos; cerrar devuelve el foco al control de origen y conserva los borradores. Escape y Tab usan el comportamiento modal compartido. Trabajador ocupa una fila, destino/proceso y Desde/Hasta se agrupan en dos columnas. El área de contenido del formulario completo es la que se desplaza, evitando la contracción de tabla/fieldset que recortaba campos; el pie queda fijo durante el recorrido. Se verificó desplazamiento real hasta la segunda fila con detalles abiertos y hasta el final de Corregir, con acciones visibles. Captura `output/labor-local-review/tareo-formulario-desplazamiento.jpg`; móvil conserva su flujo y recupera el desplazamiento de página.
- Ajuste solicitado de cabecera y densidad: escritorio muestra solamente el campo de fecha nativo, sin flechas de cambio de día ni repetición de la fecha en palabras; «Hoy» permanece como acceso directo en fechas anteriores. Celular/tablet conservan sus controles aprobados. Espaciado superior y resumen de planilla compactados, sin reducir los botones ni las filas: a 1191 × 668 se verifican cinco filas de datos completas antes del total fijo, sin desplazamiento de página ni desbordamiento horizontal. 36 pruebas de página/escritorio y compilación correctas; captura `output/labor-local-review/tareo-fecha-unica-cinco-filas.jpg`.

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


## Adaptación a todos los dispositivos — 2026-10-04

El usuario extendió expresamente el rediseño a celular y tablet y pidió facilidad de llenado para él y sus colaboradores adultos. La planilla diaria, búsqueda, filtros, fecha única y acceso a formularios flotantes se usan en todos los dispositivos con soporte de tramos; las bases sin migrar mantienen la compatibilidad anterior. Escritorio conserva el formulario completo. En pantallas estrechas o con entrada táctil, se completa un registro a la vez: persona, trabajo, horario y revisión. Cada momento presenta una pregunta, ayuda breve y un avance discreto; por corrección explícita del usuario se eliminó la lista numerada y el contador de pasos. Los botones Continuar, Atrás y Guardar permanecen accesibles. No se cambia ningún contrato de datos.

Los controles táctiles miden al menos 48 px y usan texto de 16 px. El resumen muestra persona, destino/proceso, horario normalizado, duración y reparto jornal/extra; permite editar y agregar otro registro. Trabajo general no exige proceso. Los horarios nocturnos requieren marcar el día siguiente. Revisar no envía datos; únicamente Guardar realiza la operación. La validación lleva al registro/campo que falta, sin perder borradores. Al ampliar o reducir la ventana se conserva el mismo estado y las filas. Las personas pendientes se muestran sin columnas vacías de horas en la composición móvil.

Validación: 51 pruebas en los cuatro archivos de Tareo, incluyendo el recorrido guiado, validación por momento, revisión sin guardado, edición, jornadas nocturnas y conservación del borrador; compilación correcta. Comprobación visual y de geometría en IAB a 390 × 844, 820 × 900 y 1191 × 668: sin desbordamiento horizontal, pie accesible y controles táctiles de 48 px. Capturas `output/labor-local-review/tareo-guiado-movil.jpg`, `tareo-guiado-tablet.jpg` y `tareo-adaptativo-escritorio.jpg`. Son fixtures locales, sin guardado en producción ni commit. La emulación no comprueba el teclado de un teléfono físico.

Revisión final de esta adaptación: persistence (borradores y claves idempotentes preservados), fidelity (tokens y mundo aprobados), ceiling (inspección acotada con corrección de ancho del pie y activación prematura de submit), material_fixes (ocultación de campos por momento y revisión sin envío), keep (planilla diaria y detalle completo de escritorio). Veredicto local: listo para revisión del usuario; no constituye una revisión externa.

### Entrega conjunta autorizada — 04/10/2026

El dueño solicita guardar Tareo en su propio commit y desplegarlo junto con Asistencia y la Landing ya comprometida. Suite frontend conjunta ejecutada: pruebas de Tareo correctas, tipos y build correctos. Revisión visual acotada de planilla diaria a 1440 px y formulario guiado a 390 px, sin desbordamiento horizontal de página. No se escribieron registros operativos. CI completo del commit previo a publicar Docker/Azure.

### Ajuste táctil de Tareo — 05/10/2026

En el recorrido móvil/tablet, la planilla abre Producción Telecom y ofrece Producción Grating y Todos en ese orden. Cada línea filtra personas, pendientes y totales; la búsqueda se aplica dentro de esa línea. Personas sin línea mantienen la compatibilidad de Telecom y registros históricos sin clasificación están disponibles en Todos. El escritorio conserva los filtros de estado existentes.

Los selectores del formulario guiado permanecen abiertos al tocar fuera, perder foco o elegir una opción. El encabezado alterna la lista; abrir otro selector la reemplaza explícitamente. Escape cierra solo la lista y el cambio de paso limpia su apertura. La apertura desplaza el control a una zona visible, con búsqueda, opciones de 48 px y una lista interior de hasta 38dvh/320 px para llegar a los últimos procesos sin cerrar el formulario. Los borradores y el envío conservan sus contratos.

Validación local: 53 pruebas de Tareo y build correctos; detector mecánico sin hallazgos. Revisión en IAB móvil 491 × 668 con fixtures: Telecom/Grating, selección de trabajador y OT, apertura de proceso, desplazamiento a Pintura y toque fuera sin cierre. Evidencia: output/qa/tareo-movil-procesos.png. No es una comprobación en un dispositivo Android físico.

Revisión en el propio hilo: persistence (selección y borradores conservados), fidelity (tokens y composición existentes), ceiling (una pasada visual móvil acotada), material_fixes (cierre accidental eliminado y proceso visible), keep (flujo guiado y escritorio). Veredicto local: listo para revisión del usuario.
## Ajuste de selección móvil — 05/10/2026

OT/centro de costo y Proceso se cierran al elegir una opción en el registro guiado. La selección queda guardada en el borrador, la búsqueda se limpia y el foco vuelve al control. Se conserva la protección frente a toques externos y cambios de foco; el selector de trabajador mantiene su comportamiento anterior. Sin cambios de estilos, datos ni envío. 53 pruebas de tareo y compilación correctas; detector sin hallazgos. La comprobación visual de esta pasada no se pudo realizar porque el navegador rechazó el acceso a la pestaña por su política de URL. Sin despliegue en esta pasada.

## Composición construida: registro escrito y planilla contenida — 2026-10-16

Esta ronda en modo Operate conserva Figtree, papel, mineral y azul de TSM Core. La prioridad confirmada es registrar las horas por escrito; Fotografías complementa ese registro como evidencia. Las reglas de esta sección sustituyen únicamente las decisiones locales de composición que contradigan registros anteriores. No modifican el sistema global ni reescriben la historia del brief.

### Contrato construido de esta superficie

La implementación observada en `frontend/src/features/labor/LaborPage.tsx` y `laborWorkspace.css` reúne título, fecha y acción en una cabecera contenida y coloca la planilla en una superficie propia. El documento usa altura natural y una columna vertical, sin distribuir filas sobre la altura restante; así desaparecen los solapamientos y huecos producidos por las grillas anteriores.

- La cabecera presenta «Tareo de producción», la explicación del registro escrito, «Día de trabajo» y «Registrar tareo». Fecha y acción permanecen agrupadas; hasta 600 px comparten una fila de dos columnas y alcanzan 48 px de altura. El título pasa de 28 px en escritorio a 24 px en móvil; el subtítulo se oculta en móvil para acercar el contenido.
- La navegación entre planilla y diferencias se distingue de las herramientas «Hojas de tareo», «Fotografías de planta» y «Base histórica · Excel». En anchos menores de 1100 px las herramientas se despliegan desde «Documentos y fotografías», sin sustituir la navegación del día.
- La planilla contiene resumen, búsqueda, filtros y tabla. En escritorio el cuerpo se desplaza dentro de su contenedor, con altura máxima `max(280px, calc(100dvh - 480px))`; los totales permanecen mediante el pie `sticky` al fondo. En móvil, trabajador y acción comparten la primera fila, trabajo ocupa la segunda y horas la tercera. Las acciones de la persona conservan al menos 44 px y el resumen ya no desplaza la primera persona fuera del viewport revisado.
- El enlace a Fotografías conserva el día seleccionado mediante `?date=`. La entrada a Tareo acepta la fecha de la query únicamente si cumple `YYYY-MM-DD` y corresponde exactamente a una fecha válida; en otro caso usa el día de negocio actual. Las protecciones existentes de borradores y operaciones pendientes siguen vigentes.

Se conservan los formularios de escritorio y guiados, los cálculos y contratos de registro. Esta ronda no modifica APIs, RBAC, backend ni movimientos de Drive. `DESIGN.md`, `PRODUCT.md` y `.impeccable/design.json` quedan fuera de este registro; las dimensiones anteriores son decisiones de esta superficie.

### Evidencia y límites de cierre

La autoridad de evidencia de esta ronda es `.impeccable/review/labor-photo-2026-10-16/README.md`. Incluye `tareo-user-1832.png` a 1832 × 926 y `tareo-mobile.png` a 390 × 844; `tareo-formulario.png` y `tareo-diferencias.png` son estados complementarios anteriores al último ajuste móvil. Las vistas usan personas y datos ficticios, Drive simulado y registro de Tareo desactivado en la fixture; no hubo escrituras operativas.

Las comprobaciones responsive usan un iframe del mismo origen. La captura móvil final es una composición técnica de dos capturas nativas del mismo iframe, sin desplazar su contenido interno: página exterior a `scrollY` 0 y 176, viewport exterior 1191 × 668, exportaciones 1176 × 659 normalizadas a coordenadas CSS, recorte de 390 px y unión de 668 más 176 filas. Se conservan los originales `*-mobile-top.jpg` y `*-mobile-bottom.jpg`. Texto, controles y posiciones se mantuvieron íntegros. Esta evidencia acredita presentación responsive en el entorno revisado, sin comprobar un teléfono físico.

Validación conjunta informada: tipos y compilación final correctos; 93 pruebas dirigidas de LaborPage, LaborDesktop, LaborBulkEntry, LaborScopeFlow y PhotoInboxPage correctas. Una nueva guarda del enlace al tareo añadió un caso: pasaron las 39 pruebas de PhotoInboxPage, con 94 casos distintos acumulados. Dos timeouts iniciales de Alcance pasaron en ejecución sin competencia entre workers. El detector se ejecutó una vez y devolvió `[]`.

La primera revisión independiente puntuó Tareo 8,6 y Fotografías 8,7 y pidió tres correcciones móviles. La segunda marcó las tres resueltas y puntuó ambas superficies 9,1/10, con disposición `ship` limitada a las correcciones puntuadas y a esta evidencia. No acredita toda la integración, Drive real ni un despliegue. En esta ronda no hubo commit, push ni despliegue. Se preservaron los cambios preexistentes de `labor.css` y del brief de Tareo.

Detalle final de disponibilidad: el grupo «Documentos y fotografías» se omite por completo cuando no hay herramientas autorizadas o disponibles, evitando un menú vacío. Las fixtures revisadas conservan sus tres herramientas; por ello las capturas anteriores siguen describiendo esos estados. Este ajuste usa las capacidades y permisos existentes.

### Revisión adaptable previa al commit — 16/10/2026

El usuario aprobó el acabado final de escritorio de ambos módulos. Se revisó la cascada de móvil/tablet y se ajustaron objetivos táctiles, el encabezado del tareo en anchos menores de 381 px y el ancho del botón de selección de fotografías. Pasaron las 127 pruebas de los 11 archivos del área labor y la compilación de producción. El detalle de alcance y limitaciones está en `.impeccable/review/labor-photo-2026-10-16/responsive-validation.md`.

La herramienta de navegador sigue desactivada en Work. No se acredita revisión visual actual de móvil/tablet ni nuevas capturas; queda pendiente habilitar ese acceso. La aprobación del usuario se limita al escritorio, sin inferir aprobación móvil/tablet a partir de las capturas antiguas.
