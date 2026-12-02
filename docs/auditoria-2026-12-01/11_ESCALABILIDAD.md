# 11 — Escalabilidad y preparación para el crecimiento

> Todo este documento es **proyección** salvo donde se cita una medición. No se ejecutaron pruebas de carga en esta auditoría (sin staging, y prohibidas contra producción).

## Límites actuales de la arquitectura

| Dimensión | Límite actual | Origen |
|---|---|---|
| Usuarios concurrentes | ~20 activos con holgura; p95 > 2 s cerca de 30 usuarios intensivos | Histórico 26/09 (TSM-PERF-001) |
| Procesos / réplicas | 1 / 1 | Cachés y rate limit en memoria (TSM-OPS-007) |
| CPU | 0,75 vCPU | Container App |
| Archivos | Google Drive (cuota y API de Google) | Diseño |
| Organizaciones | 1 (sin multitenencia) | Diseño |
| Despliegue | 1 persona, 1 PC | TSM-OPS-004 |

## Escenarios

| Escenario | Comportamiento esperado | Qué hacer y cuándo |
|---|---|---|
| Más usuarios (20 → 50) | La CPU se satura en los cambios de turno y en los reportes | Subir a 1-2 vCPU; luego Redis y 2 réplicas |
| Más empresas o sucursales | **No soportado**: no hay aislamiento por organización (`tenant_id`) | Decisión de producto. Si llega, es un cambio estructural (columna de organización en todas las tablas raíz y filtros por consulta). No adelantarlo sin necesidad. |
| Más OT por año | Cientos → miles: sin problema con índices por OT | Medir con `pg_stat_statements` anualmente |
| Millones de registros históricos | Las tablas de eventos crecen sin purga (TSM-DB-002); los listados sin paginación ni virtualización se degradan linealmente (TSM-FE-004) | Retención primero; paginación en servidor de historiales; archivado por año si alguna tabla supera ~10 M filas |
| Importaciones grandes | Acotadas por diseño: 25 MB, 100.000 filas, 60 MB expandidos; se procesan en la petición web con timeout de 120 s | Si se necesitan archivos más grandes, mover a un job asíncrono |
| Reportes simultáneos | El PDF y el reporte fotográfico consumen la CPU del único proceso; límite de tasa por usuario (`REPORT_RATE_LIMIT`) | Cola o job dedicado si se generan más de 5 reportes al mismo tiempo |
| Operaciones concurrentes | Correctas por diseño (bloqueos ordenados, idempotencia, 409) | — |
| Nuevos módulos | Patrón de registro de rutas más permisos más catálogo de módulos | Añadir antes la prueba de matriz de autorización (TSM-QA-001) |
| Más documentos y fotos | Drive escala, pero no hay respaldo propio ni control de cuota | Política de respaldo de Drive (ver 12) |

## Recomendaciones proporcionales

1. **No** introducir microservicios, Kubernetes ni otra base de datos: no hay necesidad técnica demostrada.
2. Escalar en vertical primero (CPU), que es lo más barato y sin cambios de código.
3. Redis solo cuando haga falta más de un proceso; ya es dependencia y la readiness lo exige.
4. Jobs programados (Container Apps Jobs) para purgas, `pg_dump` mensual y, si crece, reportes pesados.
5. Reducir el tamaño de las funciones del núcleo antes de añadir reglas nuevas (TSM-CODE-001).

## Puntuación: 55/100

Diseño correcto para una planta. Escalar más allá requiere trabajo conocido y documentado, pero hoy hay una réplica fija, estado en memoria y ninguna prueba de carga reciente.
