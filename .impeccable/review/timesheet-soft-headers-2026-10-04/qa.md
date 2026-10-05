# Tareo: totales compactos — 04/10/2026

Petición: quitar «Total periodo» de las cuatro sumas y reducir intensidad del color. Alcance: cuatro cabeceras de AttendanceTimesheet, CSS de totales y actualización de la prueba existente. No se modifican APIs, cálculos, Excel, edición, permisos ni datos operativos.

- Rótulos: H. normal, H. extras, H. totales, Dominical. rowSpan=2 y scope=col conservados. Títulos explicativos preservan el significado.
- Fondos: cuerpo 7 → 3 %, cabecera 17 → 6 %, pie 18 → 8 %. Texto de cabecera neutro. Separadores de 1 px con color mezclado suave.
- 16 pruebas de Tareo pasan; typecheck y build pasan. La prueba de suma incluye dominicales y el conjunto filtrado.
- Escritorio 1480 × 668 y móvil 390 × 844, claro/oscuro. Sin desborde horizontal del documento. Capturas adjuntas y metrics.json.
- Contraste mínimo de texto en totales: 4.83:1 claro, 5.80:1 oscuro.
- Ampliar y Esc comprobados. Búsqueda Bruno: 24 h normales y totales; al limpiar, 144 h del conjunto de producción.
- En móvil, lectura por pares mediante desplazamiento horizontal. La identidad fija puede cubrir el primer par al llegar al extremo derecho; comportamiento preexistente, sin modificación en esta tanda. No se acredita lectura simultánea de las cuatro columnas en móvil.
- Detector dirigido una sola vez: borde semántico de 3 px preexistente en filas, conservado. No hay hallazgos nuevos.

Una revisión agrupada y ninguna reparación adicional necesaria. Evidencia de vista ficticia con cambios operativos desactivados; no prueba una sesión autenticada de producción ni escrituras reales.
