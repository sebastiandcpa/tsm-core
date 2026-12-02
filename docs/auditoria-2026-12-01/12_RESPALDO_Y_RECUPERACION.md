# 12 — Respaldo, recuperación y continuidad operativa

## Estado

| Elemento | Estado | Evidencia |
|---|---|---|
| Respaldo automático de PostgreSQL | Existe (proveedor, PITR) | `docs/BACKUP_RESTORE.md:70-79`, leído en Azure el 02/10/2026 por otra sesión; **no re-verificado hoy** |
| Retención | **7 días** | Mismo documento |
| Geo-redundancia | **No** | Mismo documento |
| Alta disponibilidad | **No** | Mismo documento |
| Respaldos lógicos manuales | Antes de cada migración (`pg_dump` cifrado con DPAPI en el PC del dueño) | Procedimiento operativo registrado; los archivos no están en el repositorio (correcto) |
| Almacenamiento independiente del proveedor | **Parcial**: solo esos dumps locales en un PC | — |
| Fotos y documentos (Google Drive) | **Sin respaldo propio.** La base guarda solo `drive_file_id`. | `docs/BACKUP_RESTORE.md` |
| Prueba de restauración | **Nunca ejecutada.** El simulacro está escrito y el script `verify_restored_database.py` existe. | `docs/BACKUP_RESTORE.md:56-60, 81-108` |
| RPO / RTO definidos | **No (TBD)** | `docs/BACKUP_RESTORE.md:45-66` |
| Plan de recuperación ante desastres | Parcial: runbook y troubleshooting; sin plan para la pérdida de la suscripción | `docs/operations/RUNBOOK.md` |
| Recuperación tras un despliegue fallido | Imagen anterior por digest (inmediata); esquema solo por restauración si la migración tenía pérdida | 07, TSM-DB-003 |

**Conclusión:** existen copias, pero **no hay evidencia de que se pueda restaurar**. Según la regla de esta auditoría, la estrategia de respaldo **no se considera confiable** todavía (TSM-OPS-002, P1).

## Escenarios de fallo

| Escenario | Hoy | Pérdida estimada (ESTIMADO) |
|---|---|---|
| Reinicio o caída de la réplica | Azure la reinicia; minutos sin servicio; sin alerta | Ninguna (transacciones confirmadas) |
| Fallo del servidor PostgreSQL | Sin HA: indisponibilidad hasta que Azure recupere o se restaure | Minutos de datos (PITR) si la restauración funciona; **desconocido** porque no se ha probado |
| Borrado accidental o error lógico detectado en menos de 7 días | Restauración PITR a un servidor nuevo y extracción selectiva | Bajo, si se ejecuta bien (no ensayado) |
| Error lógico detectado después de 7 días | **Irrecuperable** salvo un dump manual reciente | Alta |
| Suspensión de la suscripción Azure for Students | Todo el sistema y sus respaldos de proveedor quedan inaccesibles | Hasta el último dump manual |
| Revocación o pérdida de la cuenta de servicio de Drive | Fotos y documentos inaccesibles desde TSM Core | Depende de la propiedad de la carpeta en Drive |
| Interrupción de Internet en planta | Sin modo sin conexión | Operación detenida mientras dure |
| PC del dueño no disponible | No se puede migrar ni desplegar; se pierden los dumps locales si el disco falla | Capacidad operativa |

## Plan mínimo recomendado (en orden)

1. **Simulacro de restauración** según `BACKUP_RESTORE.md` sobre un servidor temporal. Medir el RTO y el RPO reales y guardar los recibos. Requiere autorización por el costo de unas horas de servidor.
2. **Definir el RPO y el RTO por escrito.** Propuesta a validar con el dueño: RPO ≤ 1 h y RTO ≤ 4 h en horario de planta.
3. **Dump lógico programado** (semanal o mensual) cifrado, en un almacenamiento **fuera** de la suscripción actual. Así se cubre la suspensión de la cuenta y el error lógico detectado tarde.
4. **Drive:** confirmar que la carpeta raíz pertenece a una cuenta de la empresa (no personal) y activar una copia periódica (exportación o una segunda unidad compartida).
5. **Migrar la suscripción** (TSM-OPS-001) después de tener el paso 1 resuelto.
6. Repetir el simulacro cada 6 meses y después de cada cambio de proveedor.

## Puntuación de continuidad operativa: 35/100

Hay copias del proveedor y procedimientos escritos. Pesan más la restauración nunca probada, los 7 días de retención sin geo-redundancia ni HA, los archivos sin respaldo propio, la dependencia de una sola persona y la suscripción académica.
