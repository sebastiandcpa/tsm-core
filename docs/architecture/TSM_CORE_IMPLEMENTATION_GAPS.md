# Brechas vigentes de TSM Core

Revisión documental del 7 de octubre de 2026

La lista distingue límites observados en código de verificaciones de entorno que esta sesión no ejecutó. Sustituye el listado de septiembre que mantenía creación de OT, ejecución, tareo y planeamiento como ausentes. El [antecedente](../history/before-2026-10-07/architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) conserva sus hallazgos y resultados originales.

## Límites funcionales observados

| Área | Brecha | Siguiente definición |
| --- | --- | --- |
| Packing Lists y rutas | Versionado integral publicable y supersesión segura no acreditados por el flujo actual. | Identidad, reemplazo de alcance con historial y trazabilidad entre versiones. |
| Calidad | Permisos reservados y consulta de evidencia; falta módulo formal de inspecciones y no conformidades. | Anclaje a procesos, liberación y retrabajo. |
| Almacén | Estado de suministro; falta inventario integral, Kardex y entregas parciales formalizadas. | Movimientos, compensación, saldos y responsables. |
| Despacho y cierre | Finalización y cierre actuales no gobiernan integralmente calidad, material y embarques. | Condiciones de salida y cierre documental con responsables. |
| Reportes | Seis tipos anunciados como próximos. | Reglas, filtros y fuentes por entregable. |
| Portal e integración ampliada | Permisos o propuestas sin superficie completa verificada. | Alcance aprobado y validación de integración. |

## Verificaciones de entorno

Versión desplegada y digest, esquema activo, acceso de usuarios reales, funcionamiento de Drive y terminales, consumidor de cola de fotos, respaldo y restauración requieren comprobación en la instalación correspondiente. La revisión documental no se conectó a esos recursos ni ejecutó pruebas de aplicación. Consulta [verificación de la edición](../launch/VERIFICACION_2026-10-07.md) e [imagen y despliegue](../operations/IMAGE_RELEASES.md).

## Coherencia documental

El paquete vigente y los documentos de producto centrales están conciliados con el código. Las auditorías y referencias técnicas antiguas conservan su fecha y estado de revisión original. Si una decisión anterior se implementó, registrar su resolución con evidencia sin borrar su antecedente.
