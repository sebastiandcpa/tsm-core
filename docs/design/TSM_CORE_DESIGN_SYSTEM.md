# TSM Core — Design System

> **Origen.** Este sistema **no es una invención**: está extraído del MES histórico, pantalla
> *Avance de Producción* (`templates/produccion.html`, `static/css/produccion.css`, `static/css/base.css`,
> `static/css/mes.css` del repositorio de referencia, **solo lectura**).
> La pantalla Production OT de TSM Core es su implementación de referencia en React.
> **Marca:** TSM Core — Technology for Smart Manufacturing. Nunca restaurar la marca histórica.
>
> **Implementación:** `frontend/src/styles/tokens.css` (tokens) → `workspace.css` (gramática compartida) →
> hojas por módulo (solo geometría e identidad propias).
> Documentos hermanos: [Master Blueprint](../architecture/TSM_CORE_MASTER_BLUEPRINT.md) ·
> [Implementation Gaps](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md).

---

## 1. ADN visual

Superficie industrial de control, no un dashboard. Seis rasgos lo definen:

1. **Paneles blancos planos sobre lienzo gris frío**, borde de 1 px, sombra casi nula.
2. **Micro-tipografía**: 9–12 px sostiene el 90 % de la interfaz. El tamaño es la jerarquía; el espacio en blanco no lo es.
3. **Eyebrows en mayúscula con tracking** sobre un único valor fuerte en cada celda.
4. **El color solo significa** estado, identidad de proceso o excepción. Jamás decora.
5. **La superficie de datos manda**: todo lo que está encima es una banda de contexto comprimida.
6. **Una sola tinta oscura por pantalla** marca el número autoritativo (avance del lote, TOTAL de la fila).

Prohibido: degradados, glassmorphism, tarjetas gigantes, gráficos decorativos, métricas inventadas,
estética SaaS/landing, iconografía ornamental.

---

## 2. Tokens

```css
/* Superficies */
--tsm-canvas:        #f8fafc;   /* lienzo de la app */
--tsm-surface:       #ffffff;   /* panel */
--tsm-surface-soft:  #f8fafc;   /* toolbar / cabecera de tabla */
--tsm-surface-header:#fbfcfe;   /* cabecera de panel */

/* Tinta y texto */
--tsm-ink:       #0f172a;  --tsm-text:      #1e293b;
--tsm-text-soft: #475569;  --tsm-muted:     #64748b;
/* micro-labels #8794a7 · sub-texto #93a0b1 · deshabilitado #94a3b8 */

/* Bordes */
--tsm-line:        #e2e8f0;  /* borde general */
--tsm-line-panel:  #dbe4ef;  /* borde de panel de workspace */
--tsm-line-inner:  #e5eaf1;  /* divisor interno */
--tsm-line-strong: #cbd5e1;  /* borde de control */
/* hairline de tabla #f1f5f9 */

/* Identidad */
--tsm-primary:      #1d4ed8;  --tsm-primary-dark: #1e40af;
--tsm-primary-soft: #eff6ff;  /* referencia OT #1557c5 · barra de avance #135fda
                                 regla activa de navegación #1557b8 · borde activo de rail #2870e5 */

/* Semántica */
--color-positive:#059669 (soft #ecfdf5, borde #a7e7cc) · --color-warning:#d97706 (soft #fffbeb, borde #fde68a)
--color-danger:#dc2626   (soft #fef2f2, borde #fecaca) · fila en alerta #fff1f2 / #fecdd3
verde sobre tinta oscura #34d399

/* Forma */
--tsm-radius-control: 6px;  --tsm-radius-workspace-panel: 9px;  diálogo 12px;  píldora 999px
--control-height: 36px
--tsm-shadow-panel: 0 1px 3px rgba(15,23,42,.05)
--tsm-shadow-popover: 0 10px 24px rgba(15,23,42,.12)
diálogo: 0 28px 80px rgba(15,23,42,.30)
sombra de borde sticky: 2px 0 5px -2px rgba(15,23,42,.18) / -2px 0 8px -3px rgba(15,23,42,.35)
foco: 0 0 0 2px rgba(37,99,235,.10) en controles · 3px rgba(37,99,235,.20) en :focus-visible
```

**Regla:** ninguna hoja de módulo escribe un hex nuevo. Si falta un color, se añade como token.

---

## 3. Tipografía

Familia: **Source Sans 3**, fallback `'Segoe UI', system-ui`. Suavizado activado; `letter-spacing` de
cuerpo −0.005em. Iconos: SVG de trazo (`components/Icon.tsx`) a 13/14/15/16/18 px.

| Rol | Tamaño | Peso | Tracking | Uso |
|---|---|---|---|---|
| eyebrow | 9 px | 850 | .09–.12em | etiquetas de panel, strip y tabla, siempre MAYÚSCULA |
| micro | 9.5 px | 650–800 | 0 | sub-texto, contadores, notas |
| data-sm | 10.5 px | 700–800 | 0 | controles de toolbar, celdas secundarias |
| **data** | **11 px** | **600–700** | 0 | **cuerpo de tabla y matriz (tamaño de lectura por defecto)** |
| label | 11.5–12 px | 700–750 | 0 | botones, navegación, buscador |
| title | 12–13 px | 850 | 0 | títulos de panel y diálogo |
| page | 18 px | 850 | −.025em | título de página |
| metric | 19–20 px | 850–900 | −.02em | valores de KPI, número de OT |

Reglas: los numéricos siempre `font-variant-numeric: tabular-nums`; MAYÚSCULA solo en eyebrows, badges y
códigos de proceso, nunca en frases; **piso de legibilidad 10 px** para texto corrido (el histórico usaba
7.5–8 px: se conserva el tracking, no el tamaño).

---

## 4. Espaciado y dimensiones

Escala de 4 px: `2 · 4 · 6 · 7 · 8 · 10 · 12 · 14 · 18 · 24`.

| Elemento | Medida |
|---|---|
| Topbar | 52 px (+3 px de regla superior), interior máx. 1760 px |
| Workspace | máx. 1560 px centrado, gutters 20 px, padding 14 px arriba / 26 px abajo |
| Separación entre bandas | 10 px |
| Banda de contexto | 44 px |
| Cabecera de página | 40 px |
| Strip de resumen / identidad | 66 px |
| Cabecera de panel | 34 px |
| Toolbar de superficie | 56 px (padding 10 px 12 px) |
| Controles | 36 px (input de celda 30 px) |
| Fila de tabla | 44–46 px (cola de producción 48 px, matriz 48 px) |
| Cabecera de tabla | 32 px, sticky |
| Rail lateral | 180 px (165 px < 1450 px) |

---

## 5. Gramática de página

```
BANDA DE CONTEXTO (44px)        · fechas/estado reales + acciones reales
IDENTITY / SUMMARY STRIP (66px) · primera celda oscura = métrica autoritativa
OPERATION / ALERT STRIP         · ruta, procesos, excepciones (opcional)
PANEL DE WORKSPACE
  └─ TOOLBAR ADHERIDA           · búsqueda, filtros, contadores, acciones
  └─ SUPERFICIE DE DATOS        · tabla / matriz / rail + centro
```

Ningún módulo usa todas las bandas: se usan las que su dominio justifica. La superficie de datos debe
dominar el viewport; ni el título ni un estado vacío pueden ocupar la mayor parte de la pantalla.

---

## 6. Componentes

- **Panel** — `1px var(--tsm-line-panel)`, radio 9 px, blanco, `--tsm-shadow-panel`. Cabecera `#fbfcfe`,
  34 px, eyebrow a la izquierda y meta corta a la derecha.
- **Summary strip** — grid de columnas iguales, 66 px, divisores internos, `label / valor / sub`.
  Modificadores: `--dark` (tinta autoritativa), `--primary` (valor azul), `--attention` (valor rojo),
  puntos de estado `is-active/is-positive/is-warning/is-danger`.
- **Botón primario** — 36 px, `#1d4ed8` sobre borde `#1e40af`, texto 11.5 px/700, radio 6 px, icono 15 px.
- **Botón secundario** — blanco, borde `#cbd5e1`; hover borde `#93c5fd`, fondo `#eff6ff`, texto `#1d4ed8`.
- **Icon button** — 36×36, misma piel; variante peligro en `#fef2f2`/`#dc2626`. Siempre `title` + `aria-label`.
- **Search / select** — carcasa de 36 px con icono guía de 15 px e input sin borde; foco = borde primario + anillo de 2 px.
- **Tabs** — píldoras de 36 px con contador real embebido (`<b>`); activa en primario sólido.
- **Chips y badges** — 19–20 px, 9 px/800, MAYÚSCULA; `status-badge` para estado de OT, `chip--danger` para excepciones.
- **Progress** — riel de 5 px (`#e4eaf2`) + relleno `#135fda`; verde `#10b981` al 100 %; 0 % en gris sin relleno.
- **Diálogo** — radio 12 px, cabecera de 46 px, cuerpo desplazable, pie con secundario + primario.
- **Rail** — 180 px, ítems de 65 px, activo con borde `#2870e5` e `inset 3px 0`.

---

## 7. Tablas y matriz

### Tabla estándar (`.data-table`)

Cabecera sticky de 32 px sobre `#f8fafc`, con **regla superior de 3 px en tinta** (`inset 0 3px 0 0 #1e293b`),
9 px MAYÚSCULA con tracking .09em y borde inferior de 2 px. Filas de 44–46 px, cuerpo de 11 px/600,
hairline `#f1f5f9`, hover `#f8fafc` en toda la fila (incluidas celdas fijas). Numéricos a la derecha con
tabular-nums. La referencia (OT/código) es la identidad fuerte: 12.5 px/900 en `#1557c5`, y es **la única
forma de entrar** al registro.

### Matriz de producción (`.production-matrix`)

Contrato heredado literalmente del histórico:

```
ancho mínimo por contenido (histórico: 1900px con 8 procesos)
alto: calc(100vh − 330px) · overscroll contenido · scrollbar-gutter estable
cabecera en dos niveles sticky: grupo (32px, top 0) + campo (28px, top 32px)
bloque de identidad congelado a la izquierda = 496px
   marca 78 · cant 46 · descripción 156 · long 64 · peso U. 68 · peso T. 84
columna TOTAL congelada a la derecha: 84px, fondo #0f172a, texto blanco,
   regla superior #2563eb, 100% → #34d399
grupo de proceso: regla superior de 3px con el color de identidad del proceso
tríada por proceso: Prog | Real | % Av (52px cada una)
fila 48px · cuerpo 11px · sombras de borde solo mientras hay scroll horizontal
modo foco: fixed inset 0, la matriz ocupa toda la ventana (Esc para salir)
```

Estados de celda `% Av`: pendiente `—` en `#cbd5e1` · 0 % en `#94a3b8` · parcial azul sobre `#eff6ff` ·
completo `#047857` sobre `#ecfdf5`. Bajo 1100 px solo permanecen fijas las columnas de identidad reducidas.

---

## 8. Colores de proceso

Identidad estable en todo el producto (`--tsm-process-*`, resueltos por
`features/production/processIdentity.ts`, que acepta código o nombre):

| Código | Proceso | Color |
|---|---|---|
| `hab` | Habilitado | `#ea580c` |
| `arm` | Armado | `#0284c7` |
| `sol` | Soldadura | `#dc2626` |
| `lim` | Limpieza | `#10b981` |
| `lib` | Liberación | `#8b5cf6` |
| `gal` | Galvanizado | `#06b6d4` |
| `are` | Arenado | `#475569` |
| `pin` | Pintado | `#db2777` |
| `des` | Despacho | `#1e293b` |
| — | Fallback | `#64748b` |

Uso permitido: regla de 3 px en la cabecera de grupo de la matriz, círculo del stepper de ruta, relleno de
la barra por proceso y borde superior de la tarjeta KPI de proceso. **Nunca** como fondo de celda ni como
color de texto de datos. Rutas conocidas: `GALVANIZADO = hab→arm→sol→lim→lib→gal`,
`PINTADO = hab→arm→sol→lim→lib→are→pin`. `des` no cuenta para el avance físico.

---

## 9. Estados vacío / carga / error

Bloque único de tres partes, **compacto** (mínimo 112 px, nunca media pantalla): icono de 30 px en
`#e2e8f0`, título de 12.5 px/850 y una línea de 10.5 px en `#94a3b8`, más una acción opcional. Dentro de una
tabla se renderiza como fila a ancho completo, conservando la cabecera para no perder el contexto.
Carga: skeletons con la geometría real de la tabla (nunca spinners a pantalla completa).
Cuando falta un dato se escribe `—`, `Sin fecha`, `Sin site`, `Sin ruta asignada`, `Sin datos`:
**jamás un cero inventado**.

---

## 10. Interacción

Edición in situ en la celda con recálculo inmediato y guardado explícito (badge de borrador + confirmación
con recuento y guardia de concurrencia). Popovers cerrables con Esc. Foco visible obligatorio.
Toda acción de arrastre necesita equivalente de teclado. Las acciones que el backend rechazará por permiso
deben ocultarse o deshabilitarse con motivo, nunca ofrecerse en falso.

---

## 11. Aplicación por módulo

| Módulo | Bandas | Superficie principal | Métrica oscura |
|---|---|---|---|
| **Dashboard** | header · strip · alertas · paneles | tablas densas (producción / abastecimiento) + avance por proceso | OT en proceso |
| **Orders** | header · strip · panel+toolbar | tabla del catálogo (46 px), OT como identidad | Total de órdenes |
| **Production Queue** | header · strip · panel+toolbar | tabla de cola (48 px) con chips de proceso | Órdenes disponibles |
| **Production Tracking** | header · strip · workspace 2 columnas | lista de OTs activas + panel de procesos y alertas | OTs en proceso |
| **Production OT** *(referencia)* | contexto 44 px · identidad 8 celdas · ruta · rail 180 px · KPI strip · toolbar | matriz operativa | Avance del lote |
| **Warehouse** | header · strip · panel+filtros | tabla de requerimientos por OT | Avance de abastecimiento |
| **Reports** | header · panel+toolbar | tabla de OTs; acciones no soportadas deshabilitadas con motivo | — |
| **Settings** | header+acción · strip · panel+toolbar | tabla de usuarios + diálogo denso | Total de usuarios |
| **Profile / estados** | header · tarjetas | formularios densos de 36 px | — |
| **Operador** *(futuro, dep. P0-01)* | contexto · trabajo asignado | tarjetas de paso con objetivos táctiles grandes — **única excepción permitida a la densidad** | — |

---

## 12. Reglas de responsive

Desktop primero (1440×900 y 1920×1080 como objetivos). Puntos de quiebre: **1450 px** rail a 165 px y strip
a 4 columnas; **1280 px** strips a 3 columnas; **1080 px** toolbars apiladas y strip de operación a una
columna; **760 px** rail horizontal, strips a 2 columnas, y en la matriz solo las columnas de identidad
permanecen fijas. La densidad se conserva hasta 1280 px: en escritorio **no** se convierte una fila en tarjeta.

---

## 13. Qué NO copiar del sistema histórico

Marca y logotipo antiguos, favicon externo y tipografía de logo. jQuery, `onclick` en línea, configuración
global por `window.*`, plantillas Jinja y CDN de `xlsx`. Clases utilitarias tipo Tailwind mezcladas con CSS
propio. Paletas triplicadas y hex por componente. Texto de 7.5–8.5 px, `opacity:.42` como único indicador de
deshabilitado, `z-index: 999999`, cascadas con `!important` y cache-busting `?v=`. Entradas de navegación
"Próximamente" y enlaces que no llevan a ninguna parte. `backdrop-filter`, fondo *blueprint* y reordenamiento
solo por arrastre.
