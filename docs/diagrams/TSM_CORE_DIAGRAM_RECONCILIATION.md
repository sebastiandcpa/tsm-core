# TSM Core — Reconciliación de diagramas

## Propósito

Registrar diferencias entre el diseño congelado, la implementación V5.1–V5.6 y capacidades aún planificadas. Este archivo evita que los diagramas conviertan supuestos en hechos.

## Alcance

Comparación documental y de código/migraciones hasta Alembic `20260830_0025`. No se ejecutó DDL/DML ni se inspeccionó/modificó una base externa.

## Diseño congelado vs implementación

| Tema | Diseño congelado | Implementación observada | Tratamiento en diagramas |
|---|---|---|---|
| Foundations | instalación, módulos, ciclo OT, bloqueos y auditoría | V5.1 implementado; `estado_operacional` permanece nullable por compatibilidad | CORE implementado, transición aditiva indicada |
| Clasificación de módulos | Warehouse/Documents/Messages son OPTIONAL | seed V5.1 los marca `CORE`; Notifications/Reports son OPTIONAL | se mantiene clasificación del Design Freeze y se documenta contradicción |
| Packing List | candidato ≠ revisión; revisión/ítems inmutables | V5.2 crea estructuras; no existe trigger general de inmutabilidad para revision/items | se documenta inmutabilidad como regla de servicio/dominio, no garantía DB completa |
| Backfill V4 | snapshot conservador | V5.3 crea revisión MIGRACION e ítem por cada componente legacy | se conserva convivencia legacy; no se presenta como corte destructivo |
| Categoría Warehouse | PERNERIA y SUMINISTRO pueden ser gestionables | backfill V5.3 marca automáticamente solo `PERNERIA`; `SUMINISTRO` queda false | no se infiere SUMINISTRO histórico; requiere revisión explícita |
| Componentes | destino: componentes productivos derivados de FABRICACION | backfill vincula todos los componentes legacy, incluso categorías no productivas | ERD muestra vínculo 0..1 y anota compatibilidad, no pureza completada |
| Rutas | versiones publicadas inmutables | V5.4 crea versiones/pasos, guards DB y servicio de publicación | implementado; pesos legacy NULL se conservan sin inventar normalización |
| Ejecución | progreso, asignación, sesión, evento e incidencia separados | V5.5 implementa tablas/modelos y servicios centrales | representado como CORE implementado estructuralmente |
| Eventos | append-only e idempotentes | trigger bloquea update/delete; `idempotency_key` único | representado como evidencia operacional append-only |
| Backfill producción | preservar hechos sin fabricar historia | V5.6 enlaza pasos, migra solo valores válidos, crea snapshots y asigna solo coincidencias inequívocas | ambigüedades no se muestran como sesiones/eventos reales inventados |
| Warehouse | OPTIONAL con requerimientos, ítems, eventos y entregas | no existen migraciones/modelos V5.7 | siempre `PLANNED V5.7` |
| Colaboración | `archivos_ot`, `mensajes_ot`, `notificaciones` OPTIONAL | existen soluciones legacy con otros nombres/semánticas; modelo V5 objetivo aún no consolidado | representado como OPTIONAL objetivo, no como implementación V5 cerrada |
| FUTURE | Calidad, Planificación, Logística externa, Comercial, ERP, Portal, IoT, multi-tenancy | placeholders/UI pueden existir, pero no dominio V5 congelado | solo boundaries conceptuales, sin entidades V5 |

## Relaciones aún no implementadas

- `PackingListRevisionItem → WarehouseRequirementItem → WarehouseDelivery`: **PLANNED V5.7**.
- Modelos normalizados de archivos, mensajes y notificaciones: OPTIONAL pendiente de reconciliación/migración posterior.
- Integración end-to-end de controllers/UI actuales con todos los servicios V5.4/V5.5: parcial; la existencia del servicio no demuestra adopción completa por cada ruta legacy.
- Un servicio canónico completo de lifecycle de OT no fue identificado como frontera única equivalente a `ProductionExecutionService`.

## Contradicciones y ambigüedades

1. **Cancelación desde COMPLETADA:** el texto permite “no terminal”, pero el diagrama congelado enumera cancelación solo hasta `EN_FINALIZACION`. `TBD`.
2. **Crear OT “en preparación”:** el estado inicial congelado es `BORRADOR`; pasar a `PREPARACION` debe ser una transición explícita. `TBD` si la UI debe encadenarla automáticamente.
3. **Restaurar proceso bloqueado:** el dominio indica volver al estado activo previo, pero no hay campo dedicado para persistirlo. `TBD` de comando/payload.
4. **Inmutabilidad de revisiones PL:** existe semántica inmutable y restricciones de unicidad, pero no un guard DB equivalente al de rutas/eventos. La aplicación debe imponerla hasta una decisión posterior.
5. **Warehouse:** no se definieron equivalencias seguras con `estado_suministro`/`movimientos_almacen`; V5.8 deberá clasificar hechos inequívocos y aislar ambigüedad.
6. **Anulación de entrega confirmada y cancelación posterior a compra:** requieren política compensatoria V5.7; se marcan `TBD`.
7. **RACI:** ownership propuesto debe traducirse a permisos concretos antes de considerarse autorización efectiva.

## Decisiones pendientes

- Resolver las ambigüedades anteriores antes de implementar controllers o V5.7.
- Mantener Warehouse opcional y sin dependencia inversa del CORE.
- No eliminar `*_real`, `usuarios.rol`, tablas legacy ni snapshots hasta completar backfills, reconciliación y autorización de cleanup.
- No derivar sesiones reales desde datos legacy que solo prueban un snapshot de cantidad u operario textual.
