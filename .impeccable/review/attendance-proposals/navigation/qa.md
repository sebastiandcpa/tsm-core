# Validación de la navegación

- JavaScript generado: revisión sintáctica correcta.
- Detector de layout del nuevo CSS, una ejecución: `[]`.
- Selección de las cuatro áreas; Histórico, Reportes, Calendario, Horarios y Terminales abren la vista correspondiente.
- ArrowRight en Horarios selecciona Terminales; Home desde Configuración selecciona Jornada/Hoy y conserva el foco.
- Botones de las dos filas: 44px de alto en la vista móvil.
- Cliente de escritorio 1565px: ancho del documento 1565px. Cliente móvil 380px y estrecho 320px: sin desbordamiento horizontal del documento.
- En 320px, el último submódulo de Configuración termina en el mismo borde que el grupo (300,16px); no invade el margen derecho.
- Indicador seleccionado: superficie compartida; transformación correcta (`translateX(5px)` en Jornada de escritorio). CSS sin transición con teclado y movimiento apagado.
- Capturas finales abiertas y comprobadas: escritorio claro/oscuro, móvil claro/oscuro, Configuración móvil y Horarios en pantalla estrecha. La captura anterior es una referencia de rechazo, no una aprobación.
- Se restableció el tamaño normal del navegador y quedó Jornada/Hoy en tema claro, tab marcado como entrega.

Alcance: presentación y uso del bloque #navigation. Esta comprobación no es una nueva auditoría del resto de las nueve pantallas ni una prueba de integración de la app.
