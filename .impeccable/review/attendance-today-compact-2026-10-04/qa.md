# Hoy compacto — 04/10/2026

STATUS: Validado localmente. Publicación se registra por separado en output/qa.

ROOT CAUSE: La quinta celda de extras ocupaba una segunda fila a 870 px y búsqueda/filtros se apilaban. KPI y celdas de personal eran más altos que Histórico e Incidencias.

SCOPE: Solo attendance-approved.css y documentación. Preserva datos, permisos, API, animación aprobada y todas las áreas. Primera placa de marca y cifras neutras de 22 px; extras integrado; navegación de Hoy en una línea desde 801 px; búsqueda/filtros juntos; tabla compacta; tablero escritorio de 400 px.

| Medida en 870 × 668 | Antes | Después |
|---|---:|---:|
| Altura de KPI | 186.5 px | 98 px |
| Barra de búsqueda y filtros | 107.6 px | 46 px |
| Altura de fila | 60.15 px | 47.75 px |
| Inicio de la primera fila | 688.075 px | 460.475 px |
| Registros completos visibles al abrir | 0 | 4 |

BROWSER QA: Capturas de viewport, scroll de página en cero, sin recorte: 870 × 668, 1280 × 720 y 390 × 844, cada uno claro/oscuro. En 1280 se ven cinco filas completas antes del scroll interno. En móvil se ve identidad y primeros datos; la tarjeta completa requiere el desplazamiento normal de página. Sin desborde horizontal del documento. metrics.json conserva medidas y recorridos.

INTERACTIONS: KPI En planta filtra 8 y vuelve a 12; Bruno encuentra 1; Oficina SAC muestra 3; Ana Torres abre ficha; Esc cierra y devuelve foco; Limpiar devuelve 12. La entrada no se repite al filtrar. Datos ficticios y mutaciones desactivadas.

TESTS: 102 pruebas / 15 archivos pasan (asistencia y política de movimiento). Build/typecheck pasan. Advertencia de tamaño de paquetes preexistente, sin error. git diff --check pasa.

DETECTOR: Una pasada dirigida al CSS final. Solo reporta border-inline-start de 3 px en filas, preexistente y semántico, conservado por el diseño aprobado; no es un borde de tarjeta introducido.

LIMITS: No pruebas de escrituras en producción, exportaciones o dispositivos físicos. El número de filas iniciales depende del tamaño real, zoom y datos. La evidencia local no acredita por sí sola despliegue.

VERDICT: Cambio solicitado completado y validado; no se amplía el rediseño de otras vistas.