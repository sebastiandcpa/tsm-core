# 06 — Rendimiento, caché y optimización de recursos

## Clasificación de la evidencia

| Tipo | Significado |
|---|---|
| **MEDIDO HOY** | Medido en esta auditoría |
| **HISTÓRICO** | Medición anterior registrada en el proyecto; no repetida hoy |
| **ESTIMADO** | Deducido; no medido |

## Línea base

| Indicador | Valor | Tipo |
|---|---|---|
| TTFB landing / login / `/health/live` (Lima → Chile Central) | 177 / 221 / 142 ms | MEDIDO HOY |
| FCP = LCP landing / login (carga en frío) | 1.368 / 1.396 ms | MEDIDO HOY |
| CLS landing / login | 0 / 0 | MEDIDO HOY |
| Peticiones y transferencia (landing / login) | 13 y 461 kB / 11 y 314 kB | MEDIDO HOY |
| `/api/v1/auth/me` | 42 ms | MEDIDO HOY |
| JS inicial (gzip) | 108 kB | MEDIDO HOY (build local) |
| Recursos de la CPU del contenedor | 0,75 vCPU, 1,5 GiB, 1 réplica, 1 proceso × 8 hilos | MEDIDO HOY (az, solo lectura) |
| 10 usuarios a ritmo real: p50 / p95 | 20 ms / ~0,22 s, CPU ~7 % | HISTÓRICO (26/09/2026, imagen de producción con límites de Azure y Postgres desechable, 400 OT) |
| 30 usuarios agresivos: p95 | ~2,6 s, CPU al tope | HISTÓRICO |
| 10 logins en el mismo segundo | ~5 s hasta ver la pantalla (scrypt) | HISTÓRICO |
| p99, throughput máximo, tasa de errores bajo carga | **N/E** | — |
| 50 / 100 / 500 / 1.000 usuarios concurrentes | **No ejecutado**: no existe un entorno de pruebas equivalente (no hay staging) y está prohibido cargar producción. No son escenarios representativos para una planta de unos 10 usuarios. | — |

**Proyección (ESTIMADO):** con la CPU como techo, el sistema actual sirve con holgura entre 10 y 20 usuarios activos. A partir de unos 25-30 usuarios intensivos, el p95 sube por encima de 1-2 s. Escalar verticalmente a 1-2 vCPU es la palanca más barata; el escalado horizontal requiere TSM-OPS-007.

## Dónde está el cuello de botella

1. **CPU del contenedor** (histórico): 0,75 vCPU compartidos entre requests, el hilo de fotos y la generación de reportes/PDF.
2. **Hash de contraseña** en logins simultáneos (por diseño; protege contra fuerza bruta).
3. **Arranque del frontend** con unos 600 ms sin actividad de red antes del primer pintado (TSM-FE-002).
4. **Google Drive** como dependencia externa de fotos: mitigada con caché de listados (60 s) y conteos (300 s) en memoria. N/E bajo caída de Drive.

No hay evidencia de cuellos de botella de base de datos. Tampoco se descartan: los planes de ejecución quedan N/E (ver 04).

## Caché y recursos

| Tema | Estado |
|---|---|
| Recursos con huella | `Cache-Control: public, max-age=31536000, immutable` (`backend/app.py:775-805`) |
| `index.html` | `no-cache` con ETag: siempre revalida, correcto para despliegues |
| API | `private, no-cache` en las rutas sensibles; `no-store` y `Referrer-Policy: no-referrer` en enlaces compartidos |
| Riesgo de caché compartida con datos privados | Bajo: `Vary: Host, Accept-Encoding, Cookie` y sin CDN intermedio (Cloudflare en modo solo DNS) |
| Compresión | gzip propio (`utils/http_compression.py`) aplicado al final de `after_request`; **Brotli no** (aceptable) |
| ETag en API | Sí en componentes de PL (`_packing_list_etag` → 304) |
| Cachés de servidor | 7 cachés en memoria con TTL e invalidación al escribir (CONCURRENCY.md) |
| CDN | No hay. Para unos 10 usuarios en la misma región no hace falta. |
| Deduplicación de peticiones en el cliente | No hay una capa común tipo SWR o React Query. Los componentes usan `AbortController` y estado local. Sin evidencia de peticiones duplicadas en el login (solo 1 llamada `/auth/me`); **N/E** en pantallas autenticadas. |
| Imágenes | WebP con variantes por ancho en la landing (`*-480`, `*-768`, `*-960`, `*-1200`); el logo PNG de 880 kB está excluido de la imagen Docker (`.dockerignore`) |
| Fuentes | woff2, `font-display: swap`, subconjunto latin |

**Qué puede cachearse sin afectar la operación.** Catálogos (rutas, procesos, puestos, sites, centros de costo) pueden llevar `max-age` de minutos con invalidación al escribir. Los avances, el tareo y la asistencia **no** deben cachearse de forma compartida; el TTL de 12-30 s del dashboard es el máximo razonable.

## Optimizaciones de alto impacto y bajo esfuerzo

1. Subir la CPU a 1 vCPU antes de sumar usuarios: 1 h y costo menor (TSM-PERF-001).
2. Perfilar y adelantar el primer pintado del login y la landing: medio día (TSM-FE-002).
3. Podar el CSS de Asistencia y Órdenes: 1-2 días por módulo (TSM-FE-001).

## Puntuación: 72/100

Latencia de servidor y estabilidad visual excelentes para el tamaño actual, con caché HTTP bien diseñada. Restan la falta de mediciones de carga recientes y en entorno representativo, el FCP mejorable y un techo de CPU bajo.
