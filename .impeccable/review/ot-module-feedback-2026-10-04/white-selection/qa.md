# Selección de módulos · 04/10/2026

STATUS: PASS local. La publicación se acredita con el recibo del último commit conjunto.

ROOT CAUSE: El usuario rechaza la placa negra de la pestaña activa y muestra una referencia blanca.

FILES CHANGED / WHAT CHANGED: `orderDetail.css` sustituye únicamente el fondo y texto de la pestaña activa por superficie y texto del tema, con sombra tenue. DESIGN.md local y contrato documentan la instrucción. La ruta global conserva su diseño; las propuestas A/B/C/D quedan descartadas por ahora.

TESTS EXECUTED / RESULTS: TypeScript y build pasan. Comprobación agrupada de navegador 1191×668 y 390×844, claro y oscuro. Detector registrado una vez en detector.json.

MANUAL/BROWSER QA: Seleccionar «Avance de producción» funciona. En claro la pestaña activa computa rgb(251,252,252) y texto rgb(28,38,46); en oscuro rgb(29,33,40) y rgb(231,234,240). En celular permanece el selector de sección accesible existente. No hay desbordamiento de página en los cuatro casos. Se conservan foco, permisos, módulos y acciones.

RISKS: Cambio exclusivamente visual en Detalle por OT. Datos sintéticos para QA; no se alteran OTs reales.

GIT STATUS / RECOMMENDED VERDICT: Commit específico de Órdenes; Asistencia se guarda por separado por petición del usuario. Publicar ambos tras CI exacta satisfactoria. PNG: capturas locales de QA, no recursos publicados.
