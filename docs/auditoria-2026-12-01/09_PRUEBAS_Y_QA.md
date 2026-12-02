# 09 — Pruebas y QA

## Resultados ejecutados en esta auditoría

| Suite | Dónde | Resultado | Notas |
|---|---|---|---|
| Backend (pytest), suite completa | Local, **SQLite temporal desechable** (sin `DATABASE_URL`) | **1.971 pasan · 21 omitidas · 4 fallan** · 31 min 36 s | Los 4 fallos eran de `test_asset_caching.py`: la suite arrancó antes de que terminara `npm run build` (`frontend/dist/index.html` se escribió a las 23:27, la prueba corrió a las 23:20). Repetido con el build presente: **11/11 pasan**. No es un defecto del producto. |
| Frontend (vitest, jsdom), `--maxWorkers=3` | Local | **964 pasan · 2 fallan** (105 archivos) · 218 s | Los 2 fallos son timeouts de 5 s (`OrderFormReason.test.tsx`, `PlanningPage.test.tsx`; 7,1 s y 12,7 s). Repetidos aislados: **10/10 pasan**. Es lentitud de esta laptop, ya conocida. |
| Typecheck frontend (`tsc -b`) | Local | OK | — |
| Build frontend (`vite build`) | Local | OK | — |
| CI del mismo commit `01a12bce` (run 46805679536) | GitHub Actions, **PostgreSQL 16** | Backend **572 + 430 + 565 + 428 = 1.995 pasan, 1 omitida** (4 shards) · Frontend **966/966** (105 archivos) | Es la evidencia principal: base real y entorno limpio |
| `pip-audit` / `npm audit` | Local | 0 vulnerabilidades | Ver 05 |

La diferencia de omitidas (21 local frente a 1 en CI) viene de las pruebas que exigen PostgreSQL (`test_postgres_concurrency.py` y similares). En SQLite se saltan, como está previsto.

No se usó ninguna base real. pytest corrió sin `DATABASE_URL`, `TEST_DATABASE_URL` ni `MIGRATIONS_DATABASE_URL` en el entorno.

## Inventario

- Backend: 147 archivos `test_*.py` con 1.568 funciones de prueba, que se expanden a ~1.996 casos por la parametrización.
- Frontend: 105 archivos `*.test.ts(x)` con 966 casos (Testing Library + jsdom).
- CI (`.github/workflows/ci.yml`): 4 shards disjuntos sobre PostgreSQL 16, verificación de manifiestos de dependencias, migraciones desde la revisión de producción, y arranque del contenedor real con migraciones antes de publicar la imagen.

## Cobertura por tipo de prueba

| Tipo | Estado | Evidencia |
|---|---|---|
| Unitarias | Sí, amplias | Servicios, cálculo `Decimal`, validadores, utilidades del frontend |
| Integración (API + BD) | Sí, mayoritarias | Cliente Flask contra la base de prueba; en CI, PostgreSQL |
| Funcionales de negocio MES | Sí | `test_production_lifecycle.py`, `test_execution_integrity.py`, `test_audit_trail.py`, tareo, avance, Packing List |
| Regresión | Sí, implícita | Toda la suite corre en cada push; varias pruebas nombran el incidente que cubren |
| Concurrencia | Sí, solo en PostgreSQL | `test_postgres_concurrency.py`, `test_tracking_photo_concurrency.py`, `test_drive_transport_concurrency.py` |
| Migraciones | Sí | Pruebas por migración (`*_migration.py`), `test_schema_authority.py`, y la CI migra desde la revisión de producción |
| Seguridad | Parcial | `test_security.py`, `test_security_headers.py`, `test_auth_security.py`, `test_tracking_upload_csrf.py`, `test_rbac_final_matrix.py`, `test_rbac_module_matrix.py`. **Ninguna recorre todas las rutas registradas**; por eso 5 rutas heredadas sin permiso pasaron inadvertidas (TSM-QA-001, TSM-SEC-001/002) |
| Extremo a extremo en navegador | **No** | Sin Playwright ni Cypress (TSM-QA-002) |
| Rendimiento / carga | **No en la suite** | Solo una medición manual histórica (26/09/2026, TSM-PERF-001) |
| Accesibilidad | Mínima | Las consultas por rol y etiqueta de Testing Library dan algo de cobertura indirecta; no hay axe ni auditoría de contraste |
| Visual / UX | **No** | — |
| Medición de cobertura de código | **No** | Sin `pytest-cov` ni cobertura de vitest (TSM-QA-002) |

## Calidad de la suite

**A favor:**
- Las pruebas describen reglas de negocio en español del dominio, por ejemplo «el coordinador de planta no ve las diferencias».
- Fijan los contratos de error (409 con versión, idempotencia).
- La CI se ejecuta contra PostgreSQL real, no solo SQLite. Esto importa: SQLite ya escondió un 500 en producción.
- El reparto en shards es exhaustivo y comprobado.

**En contra:**
- `test_asset_caching.py` depende de que `frontend/dist` esté construido. En CI se garantiza; en local falla si se corre antes del build. El mensaje de error es claro, pero conviene marcarlo con `skipif` o documentarlo. Es una observación menor, sin hallazgo propio.
- Los timeouts de vitest dependen del equipo: hay que correrlo con `--maxWorkers=3` en esta laptop.
- Advertencias de SQLAlchemy (`SAWarning: RolSistema not in session`) en dos pruebas de RBAC. No son fallos, pero indican fixtures que añaden roles fuera de la sesión.
- La suite local tarda unos 32 minutos en SQLite. Nadie la corre completa antes de cada cambio, así que la red de seguridad real es la CI.

## Brechas y recomendaciones

1. **Prueba de matriz de autorización generada desde `app.url_map`** (TSM-QA-001). Debe recorrer todas las rutas con un usuario sin permisos y exigir 401/403 salvo en una lista blanca explícita. Hoy habría detectado las 5 rutas abiertas.
2. **Cobertura informativa** (`pytest-cov`, `vitest --coverage`), sin umbral al principio, para ver qué módulos no se ejercitan (TSM-QA-002).
3. **3 a 5 flujos e2e** con Playwright contra la imagen del contenedor ya arrancada en CI: login, crear/editar OT, importar Packing List, registrar avance y generar reporte (TSM-QA-002).
4. **Prueba de carga controlada** en un staging efímero, nunca contra producción (TSM-PERF-001, TSM-OPS-004).

## Puntuación de pruebas: 75/100

Una suite grande, verde y ejecutada sobre PostgreSQL en CI, con buenas pruebas de negocio, concurrencia y migraciones. Pierde puntos por tres cosas: no hay matriz de autorización exhaustiva (la brecha ya produjo un P1), no hay e2e en navegador y no se mide la cobertura.
