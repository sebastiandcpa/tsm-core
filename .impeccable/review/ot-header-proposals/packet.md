# Revisión de cuatro cabeceras de OT

Proyecto: `C:/Users/Usuario/Desktop/tsm-core-repo`. Artefacto: `frontend/ot-selected-preview.html`, URL `http://127.0.0.1:5173/ot-selected-preview.html?scenario=full&role=office&header=A&theme=light`.

Pedido actual literal: «No me gusta este KPI. Puedes crear plantillas exclusivamente para solo esto; lo demás está bien». «Chat haz eso». El elemento marcado es la cabecera completa de OT: identidad, acciones y cinco indicadores. El antecedente solicita cuatro alternativas A/B/C/D, movimiento visible al interactuar, iluminación y transiciones suaves, escritorio/celular y claro/oscuro. El usuario aprobó diez composiciones de módulos; ninguna pertenece al alcance de esta nueva revisión.

Es una extensión local precisa y un prototipo, sin elección definitiva. No corresponde concept-seed, comp raster, spec/state, comp-diff ni QUALITY BAR de un mundo nuevo. La autoridad es el pedido actual, los tokens de TSM y `../../surfaces/ot-header-proposals.md`. El DESIGN global tiene deriva preexistente fuera de alcance. No deben reabrirse los diez módulos aprobados ni cambiarse el sistema global.

Fuentes: `frontend/src/preview/ot-header/HeaderProposals.tsx`, `headerProposals.css`, `HeaderProposals.test.tsx`, `frontend/src/ot-selected-preview.tsx`, y el slot opcional `renderHeader` en `frontend/src/features/orders/OrderWorkspacePage.tsx`. Este slot pasa datos y acciones ya autorizados; la app normal conserva la cabecera existente. Las propuestas y su CSS no están en los archivos de producción emitidos. No hay raster nuevo ni dependencia nueva. Figtree, Carbon, colores reales.

## Capturas obligatorias

En esta carpeta, los 16 originales `{A,B,C,D}-{light,dark}-{desktop,mobile}.png`. Escritorio CSS 1440×950, celular 390×844, capturados desde el inicio del documento como página completa. El bloque debajo es Alcance, conservado al alternar todas las variantes. Cada nombre se verificó abriendo sus originales para las hojas `contact-final-desktop.jpg` y `contact-final-mobile.jpg`; las hojas son índices, no reemplazan los originales.

También obligatorias: `user-1191-A.png`, `user-1191-B.png`, `user-1191-C.png`, `user-1191-D.png` (viewport 1191×668), `user-1480-A.png` (1480×668 del comentario recibido). Capturas de viewport: la cabecera entera y la navegación están visibles, sin promesa de página completa. Abiertas en `contact-evidence.jpg`. `deliverable.png` muestra el viewport natural final 1192×668. El navegador redimensiona algunos PNG unos pocos píxeles; las dimensiones CSS están en los JSON.

Se asentaron las animaciones y se renovó la observación antes de las cinco capturas de viewport para evitar estilos del fotograma inicial. `user-sizes.json` confirma `clip:none` y `filter:none`, scroll cero y ausencia de desbordamiento. La matriz de 16 imágenes tiene el progreso correctamente lleno. Ninguna imagen obligatoria contiene regiones negras, nombres equivocados o carga pendiente.

## Pruebas y evidencias funcionales

- `matrix-final.json`: 16 combinaciones sin desbordamiento horizontal ni valores NaN/undefined/tildes dañadas. En las 8 móviles, cada acción mide 44 px y el contenido interno de Alcance es idéntico antes/después del cambio de cabecera.
- `contrast.json`: colores calculados de descripción, inicio, etiquetas y auxiliares; menor relación muestreada 4.95:1. No pretende ser auditoría exhaustiva del producto.
- `motion.json`: Repetir movimiento activa `header-fill` de 0.85 s; recorte medido al inicio `inset(0px 7.35644% 0px 0px)` y al final `none`, con Alcance conservado. C tiene luz sobre el medidor y llenado de 1.1 s; A franja, B separación de planos y D índice escalonado; movimientos finitos.
- `flows.json`: las cuatro cabeceras reciben 0%, elementos 0/0, lotes 0 y personal 0 sin desbordar. Producción Planta oculta Mensajería, fotos y documentos. Avisos abre datos sintéticos y cierra con Escape; Mensajería abre y cierra devolviendo el foco; Volver al catálogo y Abrir detalle completan el regreso.
- Opcionales de contexto funcional: `empty-A-mobile.png`, `flow-avisos-mobile.png`, `flow-mensajeria-mobile.png`, `flow-plant-mobile.png`. La captura Planta es de viewport y puede cortar el último indicador; no es una prueba visual completa de D ni se presenta como tal. La matriz obligatoria sí lo cubre.
- 68 pruebas pasan en WorkspacePage + política de movimiento, incluidas dos nuevas que protegen permisos/callbacks y null frente a error de métricas. Dos pruebas adicionales pasan para guardado local, restauración y almacenamiento denegado. No se eligió una preferencia en el navegador del usuario para probar el guardado.
- Build/TypeScript pasan (`output/qa/ot-header-build.log`), conserva advertencia previa de tamaño de chunks. El encabezado normal y los tests previos se mantienen. No hay backend real; fixtures interceptan todas las llamadas y rechazan escrituras. Nada se envió a un servidor.

Actualización de cierre: suite final conjunta de 70 pruebas/3 archivos y build final pasan, logs `output/qa/ot-header-tests-final.log` y `ot-header-build-final.log`. Se añadió como obligatoria `user-614-A.png` (ancho natural CSS 614×672 de la sesión retomada), página completa desde arriba, cabecera íntegra y clip final none. El revisor recibió esta ampliación antes de su disposición final `ship` e inspeccionó las 22 capturas.

## Detector y límites

Se ejecutó una sola vez, exit 0. `detector.json` contiene una advertencia `side-tab` en CSS línea 56: el pseudo-elemento horizontal de luz ocupa la pista de progreso de 6 px, sin borde lateral ni tarjeta marcada. Evalúa este hallazgo con su contexto; no se silenció ni se ejecutó otro detector.

La política de movimiento existente y el deseo explícito del usuario mantienen movimiento completo: no añadir `prefers-reduced-motion` al producto en esta revisión. No se autentica backend ni se valida PDF/Drive. Las acciones reales conservan permisos; la preferencia solo usa localStorage del prototipo y nunca modifica la app.

Revisar exclusivamente si las cuatro cabeceras difieren materialmente, mantienen datos/acciones, se leen bien y cumplen el contrato. Devolver las cinco secciones del finish reviewer y una disposición exacta `ship`, `fix`, `rebuild` o `recapture`. Guardar el informe en `reviewer.md` de esta carpeta. No editar código ni documentación.
