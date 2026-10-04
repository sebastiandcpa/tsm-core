# Correcciones de asistencia — 3 de octubre de 2026

Alcance: muestrario HTML independiente, sin implementación en la aplicación. Operate. No hay comp aprobado ni aceptación del usuario. Los cierres anteriores no prueban aceptación: el usuario volvió a rechazar la navegación y la composición de Incidencias.

Solicitudes originales: «Puedes regresarle la barra de 6 a 8 q había esta barra de ahora se ve feo arregla eso»; «Separa a incidencias y histórico mejor»; «No me gusta esta parte… como se ve las incidencias cambia de diseño». Aclaración posterior, que prevalece: «te dije q los separes osea que sea jornada, planilla, historico, incidencias y configuracion».

Promesas verificables:
- Cinco módulos principales, en ese orden: Jornada, Planilla, Histórico, Incidencias, Configuración. Primera fila sin íconos. Incidencias e Histórico abren directamente su contenido, sin Revisión como módulo padre ni una fila secundaria redundante. Los otros módulos conservan sus submódulos y permisos.
- Barra sobre reloj compartido de 06:00 a 18:00, como la anterior de docs/muestrario-asistencia.html (AX0=360, AX1=1080), con horario previsto, tramo real y marca de ahora. Las horas siguen como texto. Barra visible en celular.
- Incidencias reemplaza la composición rechazada de lista lateral y tarjeta gigante por filas de casos a ancho completo. Persona, fecha, motivo y marcaciones se comparan juntos; el contexto y la resolución se despliegan dentro de la fila. Se conserva la fecha de cada caso y sus marcaciones originales. Sin registro no se presenta como falta confirmada.

Identidad: Figtree existente, azul TSM para selección y acción principal, Carbon real, fábrica en Producción; verdes/cian/ámbar semánticos; fondo limpio, superficies claras y grafito en oscuro. Los datos son ficticios y están señalados. No hay nuevas imágenes ni materiales simulados.

Responsive: cinco áreas en una fila a 390px; dos filas compactas a 330px, todas con objetivos de 44px. Incidencias se reordena verticalmente y expande contexto debajo del caso, sin carrusel horizontal. Selección compartida y apertura de caso con movimiento breve; teclado inmediato y movimiento desactivable.

Autoridad fuera de estos tres bloques: DESIGN.md global y las funciones actuales; no se aprueba ni se rediseña el resto del MES. No se sobrescribe documentación global.
