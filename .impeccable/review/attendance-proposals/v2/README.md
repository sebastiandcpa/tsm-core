# Muestrario de asistencia · v2

Artefacto: [muestrario-asistencia-propuestas.html](../../../../docs/muestrario-asistencia-propuestas.html).
Prototipo autónomo UTF-8 para comparar propuestas; contiene 14 personas ficticias y cambios locales de demostración, sin API ni implementación en la app.
La elección estética del usuario sigue pendiente. Este registro no convierte las propuestas en reglas del sistema de diseño.

## Base compartida

- Figtree, logo TSM Core e iconos IBM Carbon reales, incorporados en el archivo; fábrica para Producción.
- Azul MES de `DESIGN.md`, fondo limpio y temas claro/oscuro; logo blanco en oscuro.
- Primera fila sin iconos: Jornada, Revisión, Planilla y Configuración.
- Nueve submódulos con iconos: Hoy, Calendario, Incidencias, Histórico, Tareo, Reportes, Personal, Horarios y Terminales.

## Propuestas y controles

| Opción | Composición e interacción principal |
| --- | --- |
| A · Pulso de planta | Placa de jornada, tabla del personal y movimientos del día. |
| B · Personas primero | Fichas con detalle persistente en escritorio y panel deslizable en móvil. |
| C · Ruta de revisión | Casos desplegables con acciones de revisión y justificación. |
| D · Línea de jornada | Consulta de 06:00 a 10:24; el rango actualiza presencia y estados, y los puntos abren fichas. |

- A/B/C/D permiten comparar; Combinar permite elegir una propuesta por área.
- Simular marcación actualiza presencia, incidencias y movimientos del ejemplo.
- Probar permite cambiar roles, cinco estados de consulta, movimiento y restablecer datos.
- El movimiento corto comunica cambios de vista, selección y conteos; respeta teclado y movimiento reducido.

## Evidencia y verificación

- Se abrieron las 16 capturas finales: `final-{desktop,mobile}-{light,dark}-{a,b,c,d}.png`; muestran la opción, tamaño y tema indicados, sin imágenes vacías ni zonas sin cargar.
- [measurements.json](measurements.json) registra las 16 combinaciones: etiquetas completas, cero iconos en la primera fila y ancho de documento igual al disponible (1430 escritorio; 380 móvil).
- [navigation-checks.json](navigation-checks.json) conserva 72 recorridos: cuatro propuestas × nueve submódulos × escritorio/móvil.
- Ese registro histórico contiene un desbordamiento inicial en A/Tareo móvil. Se corrigió en el lote final y se comprobó 380 = 380; no se presenta el registro inicial como una pasada sin fallos.
- La verificación del artefacto cerró con sintaxis JavaScript y comprobación de diferencias correctas.

## Alcance del cierre

El reviewer final devolvió **ship** en un pase de veredicto sobre cinco correcciones, todas resueltas:

1. Carmen conserva «Justificada» en la línea temporal D.
2. La simulación de entrada sustituye la incidencia por «Ingreso tardío».
3. El logo se muestra blanco en el tema oscuro.
4. El brillo de la placa se omite con teclado o movimiento reducido.
5. Restablecer recupera en D la hora 10:24 y el conteo del ejemplo.

Este veredicto acredita esas cinco correcciones; no equivale a aprobación estética del usuario ni a una auditoría general nueva. No se modificaron `DESIGN.md`, sidecars, `PRODUCT.md` ni fuentes de la app para documentar el muestrario.
