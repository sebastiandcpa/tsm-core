# Muestrario rehecho por partes

Artefacto: `docs/muestrario-asistencia-propuestas.html`. Servidor local: `http://127.0.0.1:5197/muestrario-asistencia-propuestas.html`.

Alcance: comparación autónoma de Actual y A/B/C/D para 14 partes: fila principal, cuatro áreas de submódulos y nueve pantallas. Sin cambios a código de aplicación, PRODUCT.md ni DESIGN.md global. Datos inventados; jornada 2 de octubre de 2026 y quincena 16–30 de septiembre. Actual reproduce la composición vigente con los mismos datos del ejemplo.

Fuentes: instrucciones del repo, DESIGN.md, asistencia actual, login comparador y estilos/código reales de landing, dashboard y perfil. Habilidades: Impeccable, Emil Design Engineering, Redesign Existing Projects y Review Animations. El revisor separado falló por límite de uso; la revisión y documentación se sustituyeron dentro del chat y se registraron localmente. No se ejecutó un segundo detector.

## Comprobación

112 capturas iniciales y registros en checks.json: 36 composiciones de contenido en escritorio y celular; cuatro alternativas de la fila principal y de los cuatro submenús en ambos tamaños. Ninguna anchura de documento superó su viewport; la primera fila contiene cero SVG. Además, ocho capturas oscuras. Los contactos muestran las diferencias; sus zonas de separación intencionales no son contenido de la página.

Pruebas mediante controles visibles: selección móvil y cierre automático, comparación Actual y restitución de clases, persistencia tras recarga, búsqueda «Peña», ficha de jornada, carga/vacío/desconexión/error/disponible, permisos de consulta sin alta, navegación por submódulos, scroll interno con PageDown, reproducción de animación, ingreso simulado 8→9 en planta y 2→1 sin registro, restablecimiento y resumen de elección. La revisión anterior verificó creación de personal/horario, revisión, bloqueo de aprobación y cierre; el núcleo de esos formularios se conserva. Se validó la sintaxis de ambos scripts y los registros del navegador quedaron sin errores.

Las capturas de confirmación prueban solo las correcciones de cierre; no equivalen a una aprobación estética del usuario. Los documentos y tablas largos tienen desplazamiento interno. No se verificó el archivo de descarga en esta pasada, ni conexión con la app ni terminales reales. El API de inspección del navegador no expone getAnimations: la activación se comprobó mediante el comando explícito, el aviso, el contador de ejecución del propio prototipo y revisión del código que utiliza Web Animations.

## Movimiento

La preferencia de movimiento reducido estaba activa en el entorno de revisión. Ver animación permite probar explícitamente los efectos de la demostración, persiste esa preferencia localmente y mantiene el control para desactivarlos. La app real no recibe este ajuste. Navegación del iframe no se vuelve a renderizar desde el comparador; la simulación también evita un segundo render que cortaba el efecto.

## Reproducción

El HTML incluye fuentes e identidad. Su fuente legible está en `output/qa/attendance-parts-{app.css,app.js,chooser.html,chooser.js}` y `attendance-radical.{css,js}`. `build-attendance-parts.py` genera el HTML usando el núcleo conservado de previous-v2.html. Los scripts de migración/fijación son de una sola ejecución; no repetirlos sobre sus resultados. El generador puede volver a ejecutarse tras editar las fuentes legibles.
