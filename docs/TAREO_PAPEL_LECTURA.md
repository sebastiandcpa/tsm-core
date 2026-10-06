# Hoja de tareo: convención propuesta para lectura asistida

La hoja semanal entregada por planta tiene ocho casillas horarias por día,
almuerzo separado y columnas de horas extras y OT. No tiene una fila de
proceso: se propone escribirlo debajo de la OT dentro del tramo.

Flyer imprimible: `output/pdf/guia_llenado_tareo_A4.pdf`, una página A4.
El formato del papel y la lectura automática todavía deben probarse con hojas
manuscritas reales. Esta entrega no implementa reconocimiento de imágenes.

## Convención para los trabajadores

- Identidad: nombre completo, código de trabajador, turno y semana correcta.
- OT completa: `2026-0124`; debajo, proceso escrito con su nombre.
- Escribir al iniciar cada tramo; extender una línea horizontal con extremos
  visibles sobre las casillas de continuidad, sin repetir texto cada hora.
- Cambiar de OT o proceso inicia otro tramo. Después del almuerzo se vuelve a
  escribir OT y proceso, incluso si siguen iguales. No unir a través del descanso.
- Una casilla vacía sin línea no prueba continuidad, trabajo ni ausencia.
- Cambios dentro de una hora necesitan hora exacta junto al cambio.
- Horas extras necesitan inicio, fin, OT y proceso; la columna original sólo
  de OT no basta para atribuir un tramo real.
- Trabajo general de planta: `SIN OT` más actividad, sin asignar una OT ficticia.

Los horarios de la hoja ejemplo son 07:00-12:00 y 13:00-16:00; son las
cabeceras del documento, no una fuente para inferir asistencia real.

## Requisitos para la futura lectura

Conservar fotografía fuente y coordenadas de lectura. Preparar borradores
para confirmación humana, sin publicar horas automáticamente por reconocer texto.
Resolver personal mediante código estable, consultando nombre como comprobación.
Resolver OT contra el catálogo disponible, conservando el texto manuscrito:
`2026-0124`, `26-0124` y `OT 124` sólo pueden converger cuando año y número
producen una única coincidencia válida. Nunca asumir el año actual para una
hoja histórica, ni convertir la coincidencia incierta en imputación real.

Identificar y validar líneas de continuidad: no basta propagar el último valor
a todas las celdas vacías. Exigir revisión si una línea, proceso, extremo,
horario, fecha o trabajador no se puede determinar. Comprobar duplicados de
hoja/carga, superposiciones y total de horas antes de confirmar. Usar la
asistencia únicamente para señalar diferencias, sin reemplazar la declaración
de OT/proceso por horas de planilla.

## Agujereado

Código de catálogo `agj`, nombre `Agujereado`. La revisión `20261005_0090`
lo agrega activo, con peso predeterminado cero y sin introducir pasos en rutas
existentes. El catálogo local de desarrollo coincide con la migración.
La reversión automática se bloquea para preservar identidades y referencias.
Su publicación exige aplicar la migración mediante el procedimiento de release.
