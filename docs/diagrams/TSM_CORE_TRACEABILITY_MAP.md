# TSM Core — Mapa de trazabilidad

## Propósito

Mostrar qué evidencia responde cada pregunta operativa y evitar mezclar asignación, sesión, evento, auditoría, mensaje y notificación.

## Alcance y leyenda

CORE hasta Producción está implementado estructuralmente en V5.6. Warehouse es **PLANNED V5.7**; colaboración corresponde a OPTIONAL.

```mermaid
flowchart LR
    QOT[¿Qué OT?] --> OT[catalogo_ot]
    QPL[¿Qué Packing List y revisión?] --> PL[packing_lists + packing_list_revisions]
    QLINE[¿Qué línea?] --> ITEM[packing_list_revision_items]
    QCOMP[¿Qué componente?] --> COMP[componentes_ot]
    QROUTE[¿Qué ruta y versión?] --> ROUTE[rutas_produccion + ruta_versiones]
    QSTEP[¿Qué paso?] --> STEP[ruta_version_procesos + avance_elemento_proceso]
    QASSIGN[¿Quién fue asignado?] --> ASSIGN[asignaciones_personal_proceso]
    QWORK[¿Quién trabajó y cuándo?] --> SESSION[sesiones_personal_proceso]
    QWHAT[¿Qué ocurrió y cuándo?] --> EVENT[eventos_produccion]
    QADJ[¿Qué ajuste hubo?] --> ADJ[PRODUCTION_ADJUSTED: before/after + motivo]
    QISSUE[¿Qué incidencia?] --> ISSUE[incidencias_produccion]
    QAUDIT[¿Quién cambió un dato maestro?] --> AUDIT[eventos_auditoria]
    QREQ[¿Qué material solicitó Warehouse?] -.-> REQ[requerimientos + items - PLANNED V5.7]
    QDEL[¿Qué se entregó?] -.-> DEL[entregas + items - PLANNED V5.7]
    QMSG[¿Qué se conversó?] -.-> MSG[mensajes_ot - OPTIONAL]
    QNOTIF[¿A quién se avisó?] -.-> NOTIF[notificaciones - OPTIONAL]

    OT --> PL --> ITEM --> COMP --> ROUTE --> STEP --> ASSIGN --> SESSION --> EVENT
    EVENT --> ADJ
    OT --> ISSUE
    OT --> AUDIT
    ITEM -.-> REQ -.-> DEL
```

## Diferencias semánticas

| Evidencia | Responde | No debe usarse como |
|---|---|---|
| Assignment | quién debía trabajar y vigencia | prueba de trabajo realizado |
| Work Session | quién trabajó y durante qué intervalo | explicación completa de mutaciones |
| Operational Event | qué comando ocurrió, delta, actor y momento | auditoría genérica de configuración |
| Audit Event | cambio administrativo/maestro, antes y después | evento de producción |
| Message | conversación contextual | hecho operativo ni auditoría |
| Notification | entrega de una señal a un usuario | fuente de verdad del evento |

## Cadena mínima

`OT → PL → revisión → línea → componente → versión de ruta → paso/avance → asignación → sesión → evento` permite reconstruir la ejecución sin depender de texto libre legacy.
