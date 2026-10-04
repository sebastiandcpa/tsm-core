# Ver actividad · revisión del 2026-10-04

STATUS: PASS local; publicación registrada en el recibo de release del commit.

ROOT CAUSE: El control heredaba el tamaño de texto del capítulo y tenía relleno horizontal cero. La etiqueta tocaba el marco; la flecha y el texto no compartían una línea de alineación explícita.

FILES CHANGED: `orderDetail.css`, DESIGN.md y sidecar locales de Órdenes; contrato de superficie y esta evidencia.

WHAT CHANGED: Control inline-flex con centrado vertical, espacio de 8px entre etiqueta y flecha, relleno 6px 10px, texto 12px, flecha Carbon 16px y radio de control 4px. Conserva la expansión existente, foco y altura táctil de 44px en celular. Solo afecta Personal asignado de Detalle por OT.

TESTS EXECUTED: Build con TypeScript; PersonActivityRow (7 pruebas) y OrderReader (5 pruebas); detector de diseño; revisión agrupada de navegador.

TEST RESULTS: Build y las 12 pruebas pasan. Detector: 0 hallazgos primarios, 35 avisos de escala heredados. No se agregan pruebas que reproduzcan CSS.

MANUAL/BROWSER QA: Escritorio real 1191×668 y celular 390×844, en claro y oscuro. Sin desbordamiento horizontal. Centro del texto y de la flecha coinciden: diferencia 0px. Márgenes de ambos extremos: 10.8px. Alturas: 32px escritorio y 44px celular. Clic abre la actividad. La captura inmediatamente después de Enter registra la animación de cierre todavía en curso (200ms); la siguiente observación del mismo componente confirma cerrado. `metrics.json` conserva los valores observados, sin convertir el estado intermedio en un cierre instantáneo. La revisión se ejecutó en una pestaña temporal sin el inspector de comentarios, que después se cerró.

RISKS: Ajuste de presentación exclusivamente. No modifica datos, asignaciones, permisos ni lógica de sesiones. La página aislada usa datos sintéticos.

GIT STATUS: Cambios propios acotados a Órdenes. Los cambios concurrentes de Asistencia quedan fuera de este commit. El muestrario global de navegación reside fuera del repositorio y no cambia la app hasta la elección del usuario.

RECOMMENDED VERDICT: Listo para publicar tras CI completo del commit exacto.

Provenance: todos los PNG de esta carpeta son capturas de QA de la vista local de datos sintéticos; no son recursos de producto. Figtree, Carbon y colores proceden de los componentes y tokens existentes de TSM Core.
