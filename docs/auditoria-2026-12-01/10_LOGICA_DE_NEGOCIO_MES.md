# 10 — Lógica de negocio MES

## Alcance

**Revisión de código y de pruebas existentes.** No se ejecutaron simulaciones con datos reales. La suite del proyecto (ejecutada en CI sobre PostgreSQL y localmente sobre SQLite) es la evidencia funcional principal. **No se cotejaron los datos mostrados con los almacenados en producción** (N/E: requeriría acceso a datos reales).

## Módulos presentes (según rutas, modelos y permisos)

OT (catálogo, alcance, estructuras, sites, despacho y cierre) · Packing List (importación, vista previa, revisión, lotes y corrección) · Avance de producción (por componente/proceso, por estructura y diario de planta) · Rutas y procesos · Personal y asignaciones · Tareo (intervalos, hojas de papel, historial Excel, costos) · Fotografías de planta (bandeja, Drive, reporte fotográfico) · Documentos de OT · Planeamiento · Almacén (estado de suministro) · Requerimientos (compra/servicio con exportación Excel) · Asistencia (Hikvision, turnos, justificaciones, periodos) · Comparación marcador vs. tareo · Reportes (avance PDF TSM-PR-FOR-01, reportes generales) · Notificaciones · Soporte.

No hay módulos de control de calidad, kardex de inventario ni costos de producción completos. Los permisos existen en el catálogo (`quality.*`, `warehouse.kardex.view`), pero no hay implementación; está documentado en `docs/CURRENT_VS_INTENDED.md`.

## Integridad de datos operativos: controles verificados en código

| Riesgo | Control | Dónde |
|---|---|---|
| Avances duplicados por doble clic o reintento de red | Clave de idempotencia; se devuelve el mismo resultado | `production_execution_service`, `structure_progress_service`, `simple_production`, `packing_progress_service` |
| Registros simultáneos inconsistentes | `SELECT … FOR UPDATE` con orden global (persona → foto → OT → filas hijas) | `docs/operations/CONCURRENCY.md`, `test_postgres_concurrency.py` |
| Edición concurrente de OT, plan, alcance, requerimiento o foto | Versión optimista; 409 con `current_version` | 124 referencias |
| Horas registradas después del cierre de la OT | Ambos caminos bloquean la OT | CONCURRENCY.md |
| Tramos de tareo solapados de una misma persona | Rechazo del segundo | `production_labor_intervals` |
| Un componente/proceso duplicado por trabajador | Regla de dominio: una fila de avance por combinación; personas por asignación | CLAUDE.md (reglas de dominio), modelos |
| Fabricar historia retrospectiva | Prohibido inventar marcas de tiempo o eventos `PROCESS_STARTED` | `guardar_ejecucion_retrospectiva`, documentación |
| Packing List | Contenedor ≠ revisión; revisiones confirmadas inmutables; las referencias históricas se conservan | `models/produccion.py`, `packing_source_service.py` |
| Importación de Excel | Límites de tamaño, filas y columnas; sin macros; sin fórmulas ejecutadas; detección del código de OT en el nombre del archivo o la cabecera, y validación contra la OT destino (`_validate_import_ot`) | `packing_source_service.py:24-40`, `labor_history_excel.py` |
| Trazabilidad de modificaciones | Auditoría con actor y antes/después (`PhotoInboxChange`, `audit_trail`, bitácora de OT) | `services/audit_trail.py`, `services/photo_inbox.py:96-100` |
| Responsable identificado | `actor`/`created_by`/`actualizado_por_id` en las escrituras revisadas | varios |
| Personal inactivo | Conserva referencias históricas; no recibe nuevas asignaciones (`active_required`) | `photo_inbox.prepare_upload`, servicios de tareo |

## Cálculos

| Cálculo | Implementación | Observación |
|---|---|---|
| Avance por cantidad | `Decimal(count) * 100 / quantity` | Correcto; se sirve como float (TSM-MES-001) |
| Avance por peso | `kilograms * 100 / weight` en `Decimal`; `None` si el peso total es desconocido (no se inventa 0 %) | Correcto |
| Avance ponderado del componente | `weighted_progress / available_weight * 100` en `Decimal` (`production_progress.py:535`) | Correcto |
| Avance de OT en el workspace | `round(min(completed/quantity, 1) * 100, 1)` en float (`production_order_read_model.py:53`) | Segundo camino de cálculo (TSM-MES-001) |
| Pesos | `peso_unitario_kg × cantidad` o `peso_total_kg`, con valores no finitos filtrados (`_finite_float`) | Correcto |
| Jornal y costo de horas | `Numeric(14,2)` y `Numeric(8,3)`; snapshot del jornal en el tareo (`jornal_snapshot`) para que un cambio de tarifa no reescriba el pasado | Correcto y deseable |
| Zona horaria de planta | `PLANT_UTC_OFFSET` fijo (Perú no tiene horario de verano) | Correcto; ver TSM-DB-001 por la mezcla de convenciones |
| Conversión de unidades | Solo kg y piezas; no hay conversiones entre sistemas | — |

## Reportes exportados

- **Excel de requerimientos:** plantillas propias; texto forzado a celda de texto (sin inyección de fórmulas).
- **PDF de avance TSM-PR-FOR-01** (`services/progress_report_pdf.py`, reportlab) y reportes generales: hay pruebas (`test_general_production_reports.py`). **La exactitud frente a datos reales es N/E.**
- **Excel de asistencia:** se genera en el navegador con exceljs (`attendanceReportExport.ts`), con pruebas en vitest.

## Casos que conviene simular (recomendados; no ejecutados aquí)

En una copia restaurada o con datos sintéticos:
1. Dos celulares registrando el avance diario del mismo PL en el mismo minuto.
2. Reimportar un PL con una revisión nueva cuando ya hay avance registrado.
3. Cantidades 1.999/2.000 y pesos con decimales largos en los dos caminos de porcentaje.
4. Cierre de OT mientras un supervisor carga tareo.
5. Importación de un Excel con la OT equivocada en el nombre.

## Puntuaciones

- **Lógica de negocio: 74/100.** Reglas de dominio explícitas, documentadas y protegidas por pruebas. Penaliza no haber podido cotejar contra datos reales y la complejidad de las funciones que implementan las reglas.
- **Integridad de datos: 76/100.** Idempotencia, bloqueos, versiones, `Decimal` y auditoría son controles de nivel empresarial. Restan la restauración no probada (los controles no protegen contra la pérdida del almacén) y la retención indefinida.
