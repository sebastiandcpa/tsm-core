# 02 — Frontend y UX/UI

## Qué se ejecutó

| Verificación | Resultado |
|---|---|
| `npm ci` (lockfile) | OK, 208 paquetes |
| `npm run typecheck` (`tsc -b`) | **0 errores** |
| `vite build` | **OK**; un aviso de chunk > 500 kB (exceljs, carga diferida) |
| `npm audit` | **0 vulnerabilidades** (252 dependencias) |
| `vitest run --maxWorkers=3` | ver [09_PRUEBAS_Y_QA.md](09_PRUEBAS_Y_QA.md) |
| Métricas reales en producción (navegador integrado, carga en frío) | landing y login medidos (ver abajo) |
| Lighthouse | **No ejecutado** (no instalado; se midió con PerformanceObserver) |
| Pantallas autenticadas en navegador | **N/E**: requieren credenciales reales; no se usaron |

## Métricas web medidas en producción (1 carga en frío, escritorio, red doméstica)

| Página | TTFB | DOMContentLoaded | FCP | LCP | CLS | Peticiones | Transferido |
|---|---|---|---|---|---|---|---|
| `https://tsmcore.com/` (landing) | 177 ms | 420 ms | 1.368 ms | 1.368 ms (`<p>`) | 0 | 13 | 461 kB |
| `https://app.tsmcore.com/login` | 221 ms | 463 ms | 1.396 ms | 1.396 ms (`<h1>`) | 0 | 11 | 314 kB |

- Protocolo h2 y TTFB bajo, desde Lima hacia Chile Central.
- Todos los recursos del login terminan a los 807 ms; el primer pintado llega unos 590 ms después sin actividad de red (TSM-FE-002). La causa más probable es una animación de entrada o un render diferido. Se recomienda perfilar antes de cambiar nada.
- **INP: N/E** (requiere interacción real).
- Es una sola muestra; no sustituye un panel de métricas de campo.

## Bundle (build local del commit auditado)

| Recurso | Tamaño | gzip |
|---|---|---|
| `index.js` (carga inicial) | 335 kB | 108 kB |
| `exceljs.min.js` (diferido con `import()`) | 929 kB | 256 kB |
| `AttendancePage.js` | 184 kB | 48 kB |
| CSS total (todas las rutas) | 1.072 kB | 164 kB |
| `AttendancePage.css` | 208 kB | 29 kB |
| `dist/` completo | 5,4 MB | — |

**Positivo:** 28 rutas con `lazy()`, exceljs bajo demanda, recursos con huella e `immutable` por un año (`app.py`), fuentes woff2 con `font-display: swap` y sólo 4 cargadas en el login.

**Mejorable:**
- CSS sobredimensionado por capas de rediseños (TSM-FE-001).
- 4 paquetes `@fontsource` sin uso (TSM-FE-003).
- El hash del `index.js` en producción (`index-BkJy5O8_.js`) difiere del build local (`index-FUGptNQG.js`) con el mismo commit: el build no es byte a byte reproducible entre Windows y Linux. Es una observación; no afecta la funcionalidad.

## Calidad del código frontend

| Indicador | Valor |
|---|---|
| `any` explícito | 0 |
| `@ts-ignore` / `@ts-expect-error` | 0 |
| `console.log` / `console.debug` en código | 0 |
| `dangerouslySetInnerHTML` | 2 (íconos SVG estáticos de un sprite propio: sin entrada de usuario) |
| `setInterval` | 8, todos con limpieza en el efecto; los de la vista compartida se pausan con `document.hidden` |
| `addEventListener` / `removeEventListener` | 70 / 68 (los 2 restantes usan `{ once: true }` o viven toda la app; revisión puntual) |
| `AbortController` | 97 usos; el cliente HTTP tiene timeout de 130 s (300 s en subidas) y mensajes distintos para GET y mutaciones |
| Gestión de estado | estado local + contexto; sin librería global (adecuado al tamaño) |
| Virtualización de tablas | ninguna (TSM-FE-004, riesgo potencial) |
| Linter | **ninguno configurado** (TSM-CODE-003) |
| Archivos más grandes | `OrderWorkspacePage.tsx` 990, `LaborPage.tsx` 961, `DashboardPage.tsx` 819 líneas |

El cliente HTTP (`shared/api/client.ts`) centraliza CSRF (doble envío con `XSRF-TOKEN`), timeouts, códigos de error y `request_id`, lo que permite citar el identificador de soporte al usuario.

## UX/UI

**Evaluación parcial (N/E en las pantallas autenticadas).** Por las reglas de la auditoría no se ingresó con cuentas reales y no se creó un entorno con datos de prueba navegable en el navegador integrado. Ese navegador no abre servidores `localhost` lanzados desde esta sesión.

Lo verificable:
- **Login y landing:** sin desplazamientos (CLS 0), meta `noindex` y `X-Robots-Tag` correctos en el espacio de trabajo y textos en español llano.
- **Mensajes de error:** el contrato del backend devuelve mensajes en español orientados a la acción. Por ejemplo, «TSM Core no respondió a tiempo. El cambio pudo haberse guardado: recarga y revisa antes de repetirlo.»
- **Prevención de errores humanos:** hay pruebas específicas en el código de formularios con cambios sin guardar (`useUnsavedChanges`, `urgentFormSafety.test.tsx`), conflictos de versión 409 y confirmaciones.
- **Accesibilidad:** las pruebas usan Testing Library por rol accesible, y hay `useTablistKeys` para navegación por teclado en pestañas. **Contraste WCAG: N/E** (no se pudo medir sobre pantallas autenticadas).
- **Modo claro y oscuro:** script de tema en línea autorizado por hash en la CSP, para evitar el destello. El funcionamiento visual queda N/E.
- **Política del proyecto:** existen decisiones de diseño explícitas (estilo claro tipo Odoo, animaciones siempre visibles con interruptor propio). No se proponen rediseños.

Recomendación UX concreta: auditar en una sesión aparte, con un entorno local sembrado con datos de prueba, las pantallas de planta en celular (Producción por OT, avance diario y fotos). Son las de mayor uso operativo y no pudieron verse aquí.

## Puntuaciones

- **Frontend: 78/100.** Tipado estricto limpio, división de código correcta, 105 archivos de prueba y métricas de carga buenas. Restan el CSS pesado, la falta de linter y el FCP mejorable.
- **UX/UI: N/E.** Evidencia insuficiente para puntuar (solo login y landing).
