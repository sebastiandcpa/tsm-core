# Personal, horas hombre y densidad de módulos

Revisión del 2026-10-04. Modo Operate; correcciones explícitas del usuario sobre espacio, menús, margen de nombres y títulos demasiado grandes. Código real en la vista aislada con respuestas sintéticas; no se guardó información operativa real.

## Resultado

- Ficha → indicadores y indicadores → módulos: 12px medidos a 1480×900; avance, lotes, elementos y personal conservan orden y datos.
- Personal: Resumen general, procesos provenientes del workspace y consulta sin proceso informado. Coincidencias exactas normalizadas; no se infiere proceso por puesto. Estado y actividad corresponden a toda la OT. Armado muestra a Rosa, Soldadura a Luis; procesos vacíos muestran ausencia explícita. Ver actividad abre registros existentes.
- Horas: resumen, procesos y costos, personas y costos, tareo. Filtro Solo extras: cuatro asignaciones, 20 HH y S/ 284.00; conserva el filtro al ir al resumen y volver. Planta no muestra importes ni rótulos de costo.
- Títulos de todos los módulos: 16px comprobados en Resumen, Alcance, Packing Lists, procesos, fotografías, personal, horas, planos, documentos, incidencias e historial. Menús y relleno compactos; información completa disponible.
- Escritorio 1480×900, intermedio 820×1000 y celulares 390×844/320×740 en claro/oscuro. Sin desbordamiento de la página. Tabla de personas a 320px: envolvente 254px y tabla 640px, con desplazamiento interno. Menús móviles 56px y Ver actividad 44px.
- Estados vacíos de personal y horas conservan sus consultas. La automatización del navegador perdió sincronización al regresar a administrador, después de guardar las capturas vacías; se recuperó la misma pestaña y se comprobó la distribución final de módulos.

## Validación

111 pruebas en ocho archivos aprobadas: workspace, lectores, personal, alcance, resumen, horas y detalle del tareo. Build y tipos aprobados después de corregir la opción de un test. Advertencia previa de tamaño de bundle. Detector: 57 avisos informativos de tamaños/radios heredados o locales y color, cero hallazgos obligatorios; una única pasada. No se canonizan estilos residuales de la placa antigua.

## Capturas y procedencia

PNG capturados mediante el navegador de Codex en la vista local. Son evidencia de QA; no se importan en producción. La foto visible fue seleccionada en el editor simulado, no asignada automáticamente; usa la ilustración de ejemplo de procedencia ya documentada.

Las capturas sin «compacto» reflejan la primera revisión de menús; las siguientes corresponden a la petición de menor altura:

- [Personal compacto oscuro](personal-compacto-oscuro.png)
- [Personal intermedio claro](personal-intermedio-claro.png)
- [Personal móvil claro](personal-movil-claro.png)
- [Resumen compacto](resumen-compacto.png)
- [Alcance compacto](alcance-compacto.png)
- [Horas por proceso móvil claro](horas-procesos-movil-claro.png)
- [Horas por persona 320px](horas-personas-320-oscuro.png)
- [Tareo 320px](tareo-320-oscuro.png)
- [Planta sin costos](horas-planta-sin-costo.png)
- [Personal vacío](personal-sin-registros.png)
- [Horas vacías](horas-sin-registros.png)

## Veredicto

Apto para revisar y publicar con los controles remotos del commit exacto. Esta evidencia local no certifica despliegue Azure ni selección de una foto real desde la sesión del usuario.
