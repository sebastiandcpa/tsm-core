# Verificación de Control de asistencia · 03/10/2026

Implementación de la propuesta HTML aprobada en la aplicación React. Áreas: Jornada, Planilla, Histórico, Incidencias, Configuración. Se mantienen las nueve vistas, cálculos, APIs, permisos y marcaciones originales.

## Comprobaciones

- TypeScript: aprobado.
- Suite de asistencia y política de movimiento: 96 pruebas aprobadas en 15 archivos; ejecución con dos trabajadores.
- Compilación TypeScript/Vite: aprobada tras las correcciones finales de CSS. Mantiene el aviso existente de tamaño de bundle.
- Comprobación de diferencias de Asistencia, vista local y DESIGN.md: sin errores.
- Navegador: escritorio 1400, móvil 390, teléfono 330, tablet 760 y ancho del usuario 870, en temas claro/oscuro; doce capturas principales y dos de detalle/acciones. Todas fueron abiertas y verificadas.
- A 870 px los rótulos visibles del reloj son 06:00, 12:00 y 21:00, separados; no se modifican posiciones ni rango de las barras. La franja de horas extras tiene dirección horizontal y mide 36 px en escritorio; el mínimo móvil es 44 px.
- Apertura/cierre de ficha y revisión comprobados en móvil; el foco vuelve al botón original. Sin desbordamiento horizontal en las vistas comprobadas.
- Una pasada del detector: corregida su advertencia sobre animar ancho/alto, dejando transformación.

## Límites de la evidencia

- El entorno local usa datos ficticios y bloquea escrituras. No se modificaron datos de asistencia ni la base de datos del backend.
- Solo las capturas de escritorio son de página completa. En móvil se conservan capturas de viewport y de contenido desplazado; se descartaron capturas con regiones negras producidas por la herramienta.
- El recorrido de fecha mediante el navegador quedó sin verificar: la herramienta cambió el valor nativo sin activar la actualización del informe. El manejador/API existentes se mantienen; las solicitudes y permisos están cubiertos en las pruebas.
- La auditoría de dependencias conserva una advertencia moderada previa en uuid/ExcelJS, dos paquetes. No se cambiaron dependencias ni se aplicó la corrección forzada que reduciría la versión de ExcelJS.
- Sin staging, commit ni despliegue. Los cambios ajenos a Asistencia permanecen intactos.

Veredicto independiente: véase [finish-review.md](finish-review.md). Persistencia: apartado Asistencia de DESIGN.md y brief específico de la superficie.
