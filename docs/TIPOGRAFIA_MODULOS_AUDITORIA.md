# Auditoría — Tipografía y textos de módulos (TSM Core)

Fecha: 2026-09-26 · Rama: `redesign/erp-plant-ui`.

Documento de diagnóstico. **No incluye cambios de código.** Las medidas se tomaron en el navegador, con el build actual, a 1440 px (escritorio) y a 768 px (tablet), sobre una base SQLite de prueba. Lo que no se pudo verificar se marca **POR VERIFICAR**. Respeta la política de UI del proyecto: nada de rediseño global, sólo ajustes sobre lo existente.

---

## 1. Resumen

La tipografía está bien construida: jerarquía clara, contraste AA en claro y oscuro, tamaños coherentes. Los problemas son de **texto**, no de letra:

1. En tablet y móvil el nombre del módulo **se repite**: barra superior «Órdenes de trabajo» y, 38 px debajo, el título «Órdenes de trabajo».
2. Tres módulos **se llaman distinto** en el menú y en su título.
3. Cada módulo tiene **dos descripciones distintas** (menú y subtítulo), escritas con voces diferentes.
4. Una pantalla (Comparación de horas) **no tiene título visible**.
5. `DESIGN.md` dice que la letra de interfaz es Inter; la aplicación usa **Outfit**.

---

## 2. Cómo se ve hoy (medido)

| Elemento | Letra | Tamaño / peso | Dónde |
|---|---|---|---|
| Nombre del módulo en la barra | Outfit | 13 px · 600 | Sólo por debajo de 1120 px (`shell.css:407`) |
| Título de página (`.page-title`) | Space Grotesk | 29.9 px en escritorio, 24.5 px en tablet, 24 px en móvil · 600 · tracking −0.025em | `approved-design.css:33` |
| Subtítulo (`.page-subtitle`) | Outfit | 13.5 px · 400 (claro) / 500 (oscuro) · interlineado 1.58 | `approved-design.css:43` |
| Descripción en el menú (`.nav-module small`) | Outfit | — | `AppSidebar.tsx:304` |
| Etiqueta lateral (`.page-header__note`) | Outfit | 10.5 px · 600 · tracking .035em | `approved-design.css:45` |

**Contraste (WCAG):** título 13.4:1 (claro) y 14.9:1 (oscuro); subtítulo 5.0:1 y 7.1:1; descripción del menú 5.6:1 y 6.4:1. Todo cumple AA. No hay que tocar colores.

---

## 3. Hallazgos

### 3.1 El nombre del módulo se repite (el caso que viste)

Por debajo de 1120 px la barra muestra el módulo actual (`AppShell.tsx:153`) y la página vuelve a ponerlo como título:

| Ancho | Barra | Título | Separación |
|---|---|---|---|
| 768 px | «Órdenes de trabajo» (13 px) | «Órdenes de trabajo» (24.5 px) | 38 px |

Pasa igual en 9 de los 12 módulos y en Mi perfil; en los otros tres el título ni siquiera coincide con la barra (ver 3.2). En escritorio no ocurre: la barra oculta ese texto y sólo se resalta el enlace del menú.

Donde **sí** sirve es en las pantallas internas: en `/orders/2026-0121` el título es el número de la OT, y la barra con «Órdenes de trabajo» le dice a la persona en qué módulo está.

### 3.2 Nombres que no coinciden

| Menú y pestaña del navegador | Título de la página | Archivo |
|---|---|---|
| Personal de Producción | **Equipo de planta** | `ProductionPersonnelPage.tsx:414` |
| Reportes | **Reportes operativos** | `ReportsPage.tsx:62` |
| Comparación de horas | *(sin título visible; sólo un `h2` oculto)* | `HoursComparisonPage.tsx:135` |
| Órdenes de trabajo (pestaña en «Nueva OT») | Nueva OT | `AppShell.tsx:14-33` |

Además, las mayúsculas no siguen una regla: «Personal de **P**roducción» frente a «Tareo de **p**roducción» y «Control de **a**sistencia». En español lo habitual es mayúscula sólo al inicio.

### 3.3 Dos descripciones por módulo, con voces distintas

| Módulo | Descripción del menú (`AppSidebar.tsx`) | Subtítulo de la página |
|---|---|---|
| Dashboard | Indicadores y estado general de la operación. | Estado actual de la fabricación |
| Órdenes de trabajo | Consulta las órdenes de trabajo y su información. | Seguimiento de plazos, avance y estado del catálogo operativo |
| Producción | Monitorea el avance de la producción por OT. | Rutas activas, avance físico y bloqueos que requieren atención |
| Planeamiento | Programa fechas, prioridades y carga por proceso. | Prioridades, fechas y capacidad prevista para mantener el taller en secuencia |
| Personal de Producción | Altas, puestos, jornales y disponibilidad del equipo. | Disponibilidad, puestos y asignaciones del personal operativo |
| Control de asistencia | Presencia, últimas marcaciones y alertas de la jornada. | Quién está en planta hoy, desde cuándo y con qué marcación |
| Tareo de producción | Distribuye las horas del turno entre OT y procesos. | Horas de cada trabajador por OT y proceso |
| Comparación de horas | Horas del marcador frente a horas cargadas a OT. | *(no tiene)* |
| Almacén | Saldos, entregas y movimientos de materiales por OT. | Qué se solicitó, qué se entregó y qué sigue pendiente por OT |
| Requerimientos | Compras y servicios pendientes, con su estado actual. | Sigue lo que falta comprar o contratar para cada OT |
| Reportes | Genera entregables con el avance documentado de cada OT. | Convierte el avance registrado en entregables listos para revisar |
| Administración | Accesos, roles, permisos y módulos habilitados. | Controla quién entra, qué puede hacer y qué módulos tiene disponibles |

Lo que se observa:

- **Voces mezcladas.** Unas usan verbo en tú («Consulta», «Sigue», «Controla»), otras son listas de sustantivos («Rutas activas, avance físico…») y otras son preguntas sin signo («Qué se solicitó…»).
- **Largo desparejo.** Los subtítulos van de 31 a 77 caracteres. Los de Planeamiento (77) y Administración (69) pasan de una línea en una tablet.
- **Jerga interna.** «catálogo operativo», «avance físico», «mantener el taller en secuencia», «Avance de flujo». Alguien nuevo no sabe qué significan.
- **Una descripción repite el título.** «Consulta las órdenes de trabajo…» debajo de «Órdenes de trabajo» no agrega nada.
- El recorrido de bienvenida usa las del menú, así que hoy una persona lee tres textos distintos para el mismo módulo.

### 3.4 Etiquetas laterales sin dato

Cuatro módulos tienen una etiqueta a la derecha del título (`.page-header__note`): Producción «Seguimiento de planta», Planeamiento «Plan de fabricación», Almacén «Avance de flujo» y Reportes «1 reporte disponible». Sólo la de Reportes da un dato; las otras tres vuelven a nombrar el módulo con otras palabras. Choca con la regla de `DESIGN.md` de no poner adornos sin información.

### 3.5 Documentación y CSS desalineados

- `DESIGN.md` (§Typography) declara **Inter** para interfaz y datos; la aplicación carga y usa **Outfit** (`tokens.css:313`, `main.tsx:9-12`). El comentario de `notifications.css:1` también dice «Inter en todo». Uno de los dos está mal.
- `.page-title` y `.page-subtitle` están definidos dos veces: `workspace.css:15-16` (23 px/700 y 13 px/400) y `approved-design.css:33-43`, que gana porque carga después. La primera definición no se ve nunca y confunde a quien la edite.

---

## 4. Recomendaciones

Ordenadas de mayor a menor impacto. Ninguna cambia la estructura de las pantallas.

| # | Qué | Esfuerzo |
|---|---|---|
| R1 | **Quitar la repetición en tablet y móvil**: la barra muestra el nombre del módulo sólo en pantallas internas (detalle de OT, formularios, detalle de requerimiento), donde el título es otra cosa. En la pantalla principal del módulo, el título basta. | Bajo |
| R2 | **Un solo nombre por módulo** en menú, pestaña del navegador y título. Decidir: «Personal de producción» o «Equipo de planta»; «Reportes» o «Reportes operativos». | Bajo |
| R3 | **Una sola descripción por módulo**, usada en el menú, el subtítulo y el recorrido. Frase nominal, sin punto final, de 60 caracteres como máximo, sin jerga. Propuesta en §5. | Bajo |
| R4 | **Comparación de horas con título y subtítulo** como las demás; el párrafo actual queda como nota del panel. | Bajo |
| R5 | **Quitar las tres etiquetas sin dato**; dejar la de Reportes, que cuenta algo. | Bajo |
| R6 | La pestaña del navegador dice «Nueva OT» y «Editar OT» en los formularios. | Bajo |
| R7 | Mayúscula sólo al inicio: «Personal de producción». | Bajo |
| R8 | Corregir `DESIGN.md` para que diga Outfit (lo que corre de verdad), o decidir volver a Inter. Recomiendo corregir el documento: cambiar la letra mueve todos los anchos de la aplicación. | Bajo |
| R9 | Borrar la definición duplicada de título y subtítulo en `workspace.css`. | Bajo |

---

## 5. Propuesta de textos (para aprobar)

Un nombre y una descripción por módulo. Frase nominal, sin punto, de 60 caracteres como máximo.

| Nombre | Descripción propuesta | Caracteres |
|---|---|---|
| Dashboard | Estado actual de la fabricación y sus alertas | 45 |
| Órdenes de trabajo | Plazos, avance y estado de cada OT | 34 |
| Producción | Avance por proceso y bloqueos de cada OT | 40 |
| Planeamiento | Fechas, prioridades y carga por proceso | 39 |
| Personal de producción | Altas, puestos, jornales y disponibilidad del equipo | 52 |
| Control de asistencia | Quién está en planta, marcaciones y alertas del día | 51 |
| Tareo de producción | Horas del turno por trabajador, OT y proceso | 44 |
| Comparación de horas | Horas del marcador frente a horas cargadas a OT | 47 |
| Almacén | Lo solicitado, lo entregado y lo pendiente por OT | 49 |
| Requerimientos | Compras y servicios pendientes por OT, con su estado | 52 |
| Reportes | Entregables con el avance documentado de cada OT | 48 |
| Administración | Usuarios, roles, módulos y reportes de soporte | 46 |
| Mi perfil | Tus datos, tu contraseña y tus reportes | 39 |

«Dashboard» se deja como está: es el término que el equipo ya usa. Cambiarlo es decisión del dueño.

---

## 6. Decisiones del dueño (2026-09-26) y estado

| Decisión | Estado |
|---|---|
| R1: quitar la repetición en tablet y móvil | **Hecho.** La barra queda vacía en la pantalla principal de cada módulo y en Mi perfil; en las internas (detalle de OT, formularios) sigue nombrando el módulo. `AppShell.tsx`, `isModuleRoot` en `AppSidebar.tsx`. |
| R2: nombres «Personal de producción» y «Reportes» | **Hecho** en menú, pestaña, título, recorrido y catálogo del backend. |
| R3: textos de §5 | **Hecho.** Una sola fuente: `NavItem.description`; los subtítulos la leen con `moduleDescription()`. Una prueba impide descripciones de más de 60 caracteres, con punto final o que repitan el nombre. |
| R4: título en Comparación de horas | **Hecho**, como parte de R3 (el subtítulo necesitaba encabezado). |
| R7: mayúscula sólo al inicio | **Hecho** para «Personal de producción»; una prueba lo exige en todos los nombres. |
| R5, R6, R8, R9 | **Pendientes**: no se pidieron. |

Nota: Control de asistencia conserva un subtítulo propio en sus pestañas de gestión («Jornadas, personal y conexión de los equipos de asistencia»); en la vista de hoy usa la descripción única.

## 7. Por verificar

- Cómo se ven los subtítulos largos en la tablet real de planta (tamaño y zoom del navegador).
- Si hay capturas, manuales o capacitaciones que citen los nombres actuales («Equipo de planta», «Reportes operativos»); cambiarlos las dejaría desactualizadas.
