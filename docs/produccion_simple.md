# Seguimiento simple de producción

Implementación local: 17 de octubre de 2026.

## Uso

Al crear una OT, elegir «Simple · trabajo y cantidades terminadas». Registrar trabajo, cantidad prevista, unidad, código OT y cliente. El documento y el compromiso de entrega son opcionales. El alta lleva directamente a Producción de la OT.

Guardar el responsable y la fecha real de inicio; «Usar hoy como inicio» permite aceptar el día de planta. Registrar el total terminado de cada entregable, o usar «Completar pendiente». Las cantidades admiten hasta tres decimales. Los entregables pueden usar unidades distintas; sus cantidades no se suman entre sí.

Se pueden agregar entregables, corregir su alcance con motivo y retirar los que todavía no tengan producción. Reducir una cantidad ya registrada y corregir fechas reales también exige motivo. Observaciones, fotos, documentos y tareo permanecen disponibles en el contexto de la OT.

Cuando todos los entregables están completos y existen responsable e inicio real, se puede marcar producción como terminada. El término real es el declarado o, si está vacío, el día de planta en que se acepta la finalización. La fecha de la acción se conserva aparte en el ciclo de vida. Después se bloquean cambios productivos y tareo. Cerrar la OT sigue siendo una acción posterior.

«Ver reporte» abre un resumen imprimible del trabajo con cantidades, responsable, fechas y observaciones. Requiere acceso a la producción de una OT y permiso de consultar reportes. Las fotos y horas se consultan en sus pantallas existentes; no se generan a partir de cantidades.

## Integración y límites

- Las OT existentes y las nuevas que elijan el modo detallado conservan el recorrido de packing y procesos.
- El modo se elige al crear la OT. La primera versión no convierte órdenes que ya tienen historial.
- El modelo simple usa tres tablas asociadas a la OT; no agrega columnas a `catalogo_ot` ni crea componentes, kg o procesos ficticios.
- La API valida versiones e identifica cada envío para que un reintento no duplique la operación. Las modificaciones guardan actor, instante y valores anteriores/nuevos.
- El catálogo y Producción muestran entregables terminados. El dashboard incluye su estado y fechas, pero excluye las OT simples del promedio y distribución de avance físico detallado.
- El despacho de una OT simple requiere fabricación explícitamente terminada y una fecha igual o posterior a su término real.
- El personal que figura como responsable no puede eliminarse; se conserva la opción de desactivarlo.

## Base de datos

Migración aditiva: `backend/migrations/versions/20261017_0096_simple_production.py`, sobre `20261014_0095`.

Tablas nuevas: `ot_produccion_simple`, `ot_entregables` y `ot_produccion_simple_eventos`. No hay backfill ni conversión de datos existentes. El downgrade se rechaza si existen OT simples para evitar perder su historial.

La capacidad es opcional: contra el esquema anterior, las lecturas existentes siguen funcionando y el intento de crear una OT simple informa que debe actualizarse la base. La migración se prepara y prueba localmente; no se aplica automáticamente sobre bases remotas ni se despliega desde esta tarea.

## Verificación

- Pruebas de creación y ejecución simple, parciales, validación de cantidades/fechas, permisos, aislamiento entre OT, concurrencia por versión y reintentos.
- Finalización sin packing, cierre posterior, bloqueo de cambios y despacho.
- Migración real sobre SQLite en memoria, preservación de la OT previa, rechazo de downgrade con datos y generación del DDL PostgreSQL sin conexión.
- Regresiones de ciclo de vida detallado, rutas, creación/edición de OT, seguimiento, personal y dashboard.
- Pruebas React de alta, guardado parcial, reintento, protección de borradores y lectura, además de las pantallas existentes afectadas.
- Compilación de frontend y revisión visual a 1440 px y 390 px. Recorrido de navegador en una base temporal: crear OT, asignar responsable, iniciar, registrar 6/8, completar 8/8 y terminar fabricación dejando la OT abierta.

No se ejecutó una base PostgreSQL real para esta función. Los bloqueos de fila se implementan con el bloqueo de OT existente; su concurrencia entre procesos requiere validación de despliegue en el entorno de PostgreSQL aislado habitual.

La auditoría de dependencias de producción encontró dos avisos moderados en la dependencia transitiva `uuid` de ExcelJS. No se cambiaron dependencias en esta implementación. La compilación conserva el aviso de tamaño del paquete ExcelJS.

Resultados ejecutados: 25 pruebas específicas de producción simple; 79 pruebas de integración de producción, rutas, mutaciones y personal; 69 pruebas de producción simple y dashboard en la pasada correspondiente; 23 pruebas de despacho aprobadas y 2 omitidas; 118 pruebas React de las pantallas afectadas, más una pasada final de 28 pruebas del panel y dashboard. Las pasadas se superponen y no deben sumarse como pruebas distintas. Compilación de frontend, compilación de Python y `git diff --check` correctos.
