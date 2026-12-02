# 04 — Bases de datos

## Relacional (PostgreSQL 16)

### Qué se verificó y qué no

| Verificación | Estado |
|---|---|
| Modelos ORM, restricciones y tipos | Revisado en código |
| Cadena de migraciones | 106 revisiones, **una sola cabeza** (`20261201_0106`), todas con `downgrade()` |
| Migraciones sobre base vacía y actualización desde la revisión de producción con datos sembrados | **Ejecutado en CI** sobre PostgreSQL 16 (run 46805679536: `flask db upgrade`, `verify_migrated_schema.py`, `seed_upgrade_fixture.py`) |
| `EXPLAIN` / planes de ejecución / consultas lentas | **N/E**: no se consultó la base de producción (regla de solo lectura y protección de datos reales) |
| Registros huérfanos o duplicados en datos reales | **N/E**, por el mismo motivo |
| Copias de seguridad y restauración | Ver [12_RESPALDO_Y_RECUPERACION.md](12_RESPALDO_Y_RECUPERACION.md) |

### Fortalezas verificadas

- **Precisión numérica:** no hay ninguna columna `Float`. Pesos, jornales y horas usan `Numeric` (p. ej. `jornal_actual Numeric(14,2)`, `horas_base_jornal Numeric(8,3)`) y se serializan como texto decimal (`_decimal_string`, `models/produccion.py:478`).
- **Restricciones CHECK** de dominio, como `ck_personal_jornal_nonnegative` y `ck_tareo_jornal_nonnegative`, y categorías de documentos validadas por CHECK (migración 0104).
- **Unicidad e idempotencia** a nivel de base (claves `idempotency_key` con `ON CONFLICT DO NOTHING` en el backfill).
- **Bloqueos pesimistas** con orden global documentado y versionado optimista.
- **Separación de credenciales:** `DATABASE_URL` (rol de ejecución) y `MIGRATIONS_DATABASE_URL` (propietario). `sslmode` se aplica por defecto (`utils/database_settings.py`).
- **Pruebas que se niegan a tocar una base no desechable** (`utils/disposable_database.py`): solo aceptan PostgreSQL local con «test» en el nombre, distinto de las bases configuradas.
- **Esquema verificado antes de recibir tráfico:** `/health/ready` devuelve 503 si el esquema es incompatible.

### Debilidades

| ID | Resumen |
|---|---|
| TSM-DB-001 | 133 columnas `DateTime` sin zona y 24 con zona; `utc_now` definido 8 veces |
| TSM-DB-002 | Sin purga de `auth_security_events`, `auth_sessions`, `order_progress_sessions` ni notificaciones |
| TSM-DB-003 | Migraciones con `DELETE` en `upgrade()` y `downgrade()` irreversible (0104) |
| TSM-OPS-002 | Restauración no probada, 7 días de PITR, sin geo-redundancia |

### Pool de conexiones

`engine_options()` dimensiona el pool, y existe `DB_CONNECTION_BUDGET` validado por la readiness cuando hay varias réplicas. Con 1 proceso y 8 hilos, el pool por defecto es suficiente. **N/E:** conexiones activas reales en el servidor.

### Crecimiento previsible

El volumen de OT es de cientos por año. Las tablas que crecen más rápido son las de eventos (avance, tareo, notificaciones, auditoría, seguridad y fotos). Con índices por OT, millones de filas siguen siendo manejables en PostgreSQL sin particionar. **No se recomienda particionamiento** hasta medir. La prioridad es la retención (TSM-DB-002) y medir `pg_stat_statements` una vez al trimestre.

### Recomendación de medición (requiere autorización)

Sobre una **copia restaurada** (nunca producción), activar `pg_stat_statements` y ejecutar `EXPLAIN (ANALYZE, BUFFERS)` de:
- el resumen del dashboard (`read_models/dashboard_read_model.py`, 1.315 líneas);
- el espacio de trabajo de OT (`get_production_order_workspace`, complejidad 63);
- la búsqueda de marcas (`buscar_codigo`, `LIKE` con prefijo sobre `lower(marca)`: verificar que use el índice funcional de la migración `20260731_0003_tracking_brand_index`).

## No relacional

**No aplica.** El sistema no usa MongoDB, Redis (solo como opción futura para el rate limit), Firebase ni Elasticsearch. Google Drive actúa como almacén de objetos de fotos y documentos. La base guarda solo `drive_file_id`, así que la consistencia entre ambos depende de la aplicación y Drive no tiene respaldo propio (ver 12).

## Puntuación: 72/100

Esquema con buena precisión decimal, restricciones y migraciones probadas en CI sobre PostgreSQL. Restan puntos la convención de fechas mezclada, la falta de retención y la ausencia de evidencia de planes de ejecución y de restauración.
