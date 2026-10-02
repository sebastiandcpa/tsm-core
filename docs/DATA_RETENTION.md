# Política inicial de retención

Esta política debe ser aprobada por el responsable de cada organización antes
de habilitar un entorno productivo.

| Dato | Retención propuesta | Eliminación |
| --- | --- | --- |
| Órdenes, elementos y avances | Vida del proyecto + 5 años | Aprobación administrativa |
| Bitácora y trazabilidad | 5 años | Proceso programado y auditable |
| Reportes generados | 2 años o vigencia contractual | Revisión trimestral |
| Fotografías en Drive | Según contrato/proyecto | Gestionada por propietario de Drive |
| Logs de aplicación | 90 días | Rotación automática |
| Backups diarios | 30 días | Política del proveedor |
| Backups mensuales | 12 meses | Política del proveedor |

No se eliminan mensajes dentro de una petición de usuario. La limpieza futura
debe ejecutarse mediante un trabajo programado después de aprobar esta matriz.
Los backups deben estar cifrados, con acceso restringido y pruebas de
restauración trimestrales.

## Estado real (verificado el 2 de octubre de 2026)

| Dato | Configurado hoy | Diferencia con la propuesta |
| --- | --- | --- |
| Logs de aplicación en Azure (Log Analytics `workspacergtsmcorestg8bca`) | 30 días (`retentionInDays`, igual que `infra/azure/main.bicep`) | La propuesta dice 90. **Pendiente de decisión:** subir a 90 días (costo por GB retenido) o aprobar 30 y corregir esta tabla. No se cambió nada en Azure. |
| Logs del agente de asistencia (`backend/scripts/attendance_agent*.log`, en la PC del agente) | Rotación antes de cada arranque al pasar 10 MB, 3 generaciones (`supervise_attendance_agent.py`) | Rotación por tamaño, no por días. A ~25 KB/día, 10 MB son más de un año. |
| Historial de auditoría (`eventos_auditoria`) | Sin borrado; protegido contra edición (`docs/operations/AUDIT_HISTORY.md`) | Coherente con «5 años»: la limpieza futura será un procedimiento excepcional documentado. |
| Imágenes publicadas (registro de contenedores) | Sin limpieza automática | Política propuesta en `docs/operations/IMAGE_RELEASES.md`, pendiente de autorización. |
