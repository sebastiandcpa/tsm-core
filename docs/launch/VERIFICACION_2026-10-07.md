# Verificación de la documentación de TSM Core

Edición del 7 de octubre de 2026

> Estado del reemplazo de Word: los dos documentos inicialmente entregados se eliminaron por solicitud del usuario. La revisión visual de 18 páginas descrita abajo corresponde a esa primera edición. Los nuevos documentos sencillos con capturas están pendientes de completar la captura y su propia revisión; los resultados anteriores no los acreditan.

## Alcance comprobado

Se revisaron el menú, rutas React, catálogo base de roles, controles de acceso de sesión, controladores y servicios relacionados. Se generó la matriz mediante lectura estática de las constantes del catálogo, sin importación de la aplicación ni acceso a bases de datos. Se localizaron 11 perfiles base y 14 entradas de módulo; Producción por OT es una entrada especializada y 13 aparecen como accesos del menú principal.

Referencia de código local revisado: `dbe6622a2f34ad4551b2bbb9cb23c23dd2dcf5c5`. La modificación local previa de `backend/models/photo_inbox.py` afecta comentarios y se conservó. La fecha documental es `2026-10-07`, con referencia de calendario America/Lima.

## Qué se actualizó

Presentación general, primeros pasos, guía por áreas, 11 fichas, matriz, demostración y documentos centrales de producto, capacidades y brechas. La referencia de septiembre se conserva en `docs/history/before-2026-10-07` con las fechas originales. Los procedimientos y referencias técnicas detalladas conservan su propia fecha de revisión; se señala su condición cuando podrían confundirse con un inventario actual de funciones.

## Evidencia

La [matriz de trazabilidad](../TRACEABILITY_MATRIX.md) enlaza las interfaces, controladores y cobertura localizada. La [matriz de acceso](MATRIZ_ACCESOS.md) utiliza el catálogo base, los permisos adicionales de Fotografías de planta y las guardas actuales. Se verifican existencia de enlaces locales, coherencia de perfiles y módulos, estructura editable de Word y presentación de sus páginas. Los resultados finales de estas comprobaciones se registran en el informe del paquete entregado.

## Resultado de la revisión

| Comprobación | Resultado |
| --- | --- |
| Perfiles y matriz | 11 perfiles, 14 entradas de módulo y 154 cruces de acceso comprobados contra el catálogo base. |
| Documentos y enlaces | Fuentes actuales del paquete y documentos centrales modificados comprobados, sin enlaces locales rotos en el alcance revisado. |
| Word editable | Dos documentos con títulos, párrafos, tabla y listas editables; las secuencias de pasos reinician en cada perfil. |
| Presentación visual | Revisadas las 18 páginas mediante exportación nativa de Word y visualización de cada página: 5 de presentación general y 13 de guía por áreas. |
| Cambios del repositorio | Revisión de diferencias y formato; se conserva la modificación de código que ya existía. |

Las [copias Word](README.md#copias-word-editables) y las fuentes del paquete comparten la fecha de edición del 7 de octubre de 2026.

## Límites de la revisión

No se ejecutaron pruebas de aplicación, operaciones de fabricación, migraciones ni despliegues. No se consultaron usuarios reales, la base de producción, la versión activa en Azure, Google Drive ni terminales Hikvision. Los resultados de auditorías anteriores no se presentan como pruebas nuevas. Implementado en código significa que existe el flujo revisado; su disponibilidad efectiva depende del entorno y la cuenta.

## Mantener los archivos editables

1. Edita las fuentes de `docs/launch` y el catálogo o matriz cuando cambie la función o permiso.
2. Contrasta la descripción con la interfaz y la autorización del backend.
3. Actualiza las fichas afectadas y conserva una sola fecha de edición coherente.
4. Regenera las copias Word y revisa su contenido y todas las páginas.
5. Comprueba la cuenta de cada persona antes de entregarle su ficha.

Las copias Word son editables y pueden utilizarse para revisión. Para evitar divergencias, incorpora los cambios aprobados de esas copias a las fuentes del repositorio. La personalización nominal requiere la relación real de personas y roles; esta edición entrega fichas por perfil sin inventarla.
