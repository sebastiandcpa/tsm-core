# Revisión de la implementación elegida

## Pedido y decisiones

El usuario pidió aplicar a la app su combinación elegida del estudio HTML de Detalle por OT: Resumen C Expediente, Alcance C Mesa de trabajo, Producción C Packing Lists, Fotografías D Jornadas, Personal D Actividad, Horas C Procesos, Planos D Índice técnico, Otros D Registro documental, Incidencias B Casos e Historial A Recorrido. Mensajería sigue sin elección. Confirmó iluminación sutil y movimiento visible al interactuar. Usar colores, componentes e íconos existentes; mantener funciones, datos y permisos reales; compactar y adaptar escritorio/celular y claro/oscuro. No es un reemplazo global del sistema ni despliegue.

## Autoridad y límites

Extensión local y precisamente especificada: la excepción de `new-work.md` indica no ejecutar `concept-seed` para una extensión local o petición estrecha precisa. No hay composición raster aprobada ni catálogo QUALITY BAR; las elecciones son implementaciones HTML hechas con código y aprobadas por el usuario. Autoridad: el prototipo `docs/muestrario-detalle-ot/concepts.js`, los tokens reales de `frontend/src/styles/tokens.css`, y la combinación descrita arriba. La tipografía Figtree, íconos Carbon, azul, placa grafito y superficies planas son incumbentes de TSM Core, derivados del perfil/dashboard/landing existentes. El DESIGN.md global registra una versión previa; no hay autorización para repararlo como efecto secundario. Esta extensión tendrá documentación local después de la revisión.

## Entradas

- Contrato: `.impeccable/surfaces/frontend-src-features-orders-orderworkspacepage-tsx.md`.
- Producto: `PRODUCT.md`. Diseño global y tokens: `DESIGN.md`, `frontend/src/styles/tokens.css`.
- Artefactos principales: `frontend/src/features/orders/OrderWorkspacePage.tsx`, `frontend/src/features/orders/orderDetail.css`, `frontend/src/features/orders/components/OrderReader.tsx`, `frontend/src/features/orders/components/OrderLotReader.tsx`, `frontend/src/features/orders/components/OrderIncidentList.tsx`, `frontend/src/features/orders/scope/OrderScopeTab.tsx`, `frontend/src/features/labor/OrderLaborTab.tsx`.
- Piso: `.agents/skills/impeccable/reference/craft-floor.md`.
- Detector: `output/qa/ot-selected-design-detector.json`, ejecutado una vez sobre los cinco objetivos principales, sin hallazgos.

## Capturas requeridas

Todas viven en este directorio. Se capturaron mediante el componente real de la app montado en `frontend/ot-selected-preview.html`, datos expresamente sintéticos y escrituras desactivadas. El backend no se inició. La hoja HTML de la vista aislada permite que el documento crezca para capturas completas; no cambia el marco global de la app.

El conjunto requerido son 40 archivos: cada sección `summary`, `scope`, `production`, `photos`, `personnel`, `labor`, `plans`, `other`, `incidents`, `history` combinada con cada sufijo `desktop-light.jpg`, `desktop-dark.jpg`, `mobile-light.jpg`, `mobile-dark.jpg`. Escritorio 1440×950, celular 390×844, documento completo. Además es obligatorio `user-1280.jpg`, ancho real del navegador de Codex 1280×720, Resumen claro. Las cuatro hojas `contact-{desktop|mobile}-{light|dark}.jpg` sirven de inventario; evaluar las capturas individuales si una región requiere detalle.

Evidencia de interacciones: `personnel-mobile-expanded.jpg`, `labor-mobile-filtered.jpg`, `plans-mobile-viewer.jpg`, `photos-mobile-viewer.jpg`, `production-selected-lot.jpg`, `scope-selected-structure.jpg`, `production-empty.jpg`, `labor-empty.jpg`, `labor-plant-role.jpg`. Los visores son capturas de viewport, las restantes de documento completo. Esas nueve capturas son evidencia adicional requerida.

## Verificación funcional

`browser-checks.json`: 40 controles sin desbordamiento horizontal, sin NaN/undefined, sección correcta y navegación móvil única. `interaction-checks.json`: 17 flujos verificados, incluyendo lectores, teclado, filtros, visores, vacío, permisos de planta y mensajería intacta. `output/qa/ot-selected-tests.log`: 199 pruebas aprobadas en 20 archivos (órdenes, HH y política de movimiento). Typecheck y build aprobados. No integración con datos ni escrituras de un servidor real.

## Recursos

No se crean ni reemplazan imágenes de producción. Las fotografías sintéticas de la vista aislada reutilizan una imagen preexistente de la landing y se nombran «imagen ilustrativa». El PDF de ejemplo vive en la raíz de frontend y no se publica en el build de la app. Las capturas QA tampoco son recursos de producción.

## Revisión

Revisar desde archivos y capturas, sin navegador, sin editar la implementación ni ejecutar otro detector. Adoptar el contrato del rol Impeccable Finish Reviewer. Reportar disposition y las cinco secciones; si falta evidencia obligatoria, recapture. El control de animación por el sistema operativo ya fue sustituido por una política de la app autorizada anteriormente por el usuario: no solicitar añadir `prefers-reduced-motion`, pues lo prohíbe la prueba de política actual.

## Recaptura solicitada

Las seis capturas de Planos/Otros/Historial en celular se repitieron como unión de dos capturas directas de viewport, desde el inicio y el final del documento: la captura automática de página completa no pintaba la región fuera del viewport en Codex. No se cambia tamaño, contenido ni composición entre capturas. `recapture-scrolls.json` registra el scroll exacto y se conservan los PNG de origen `*-{light|dark}-{top|bottom}.png`. La API entrega el viewport reducido a 380×822 para el área CSS de 390×844; el scroll se convierte con esa misma proporción. La unión corresponde a coordenadas reales y muestra todos los registros y el borde inferior.

El PDF nativo quedaba negro en el navegador de Codex aun después de cargar. En la vista aislada se usa una página HTML explícitamente ilustrativa, con `preview_url` separado de `download_url`. `plans-mobile-viewer.jpg` prueba apertura, marco, contenido y cierre del visor; **no prueba el renderizador nativo de PDF ni la integración real con Drive**. El mecanismo de carga y renderizado de producción no se modificó. Esa limitación queda pendiente para una prueba contra el servidor real; no se debe presentar como una prueba de PDF nativo aprobada.

## Correcciones de la ronda 1

Se recapturaron las doce variantes de personal, horas e historial, además de actividad desplegada y visores. El historial móvil usa ahora las coordenadas de `fix-round-1-history-scrolls.json`; los PNG de origen del historial corresponden a esta última ronda. Se mantiene el mismo procedimiento de unión sin cambiar contenido. Los controles actualizados viven en `fix-round-1-layout-checks.json` y la evidencia de propiedades computadas de animación en `fix-round-1-motion-checks.json`. El trazado dura 650 ms; cada proceso se ilumina 650 ms con retraso corto y acotado. Los visores ocultan el rótulo duplicado, conservando nombre, metadatos y controles. El visor documental continúa usando una ficha HTML ilustrativa.

La misma suite de 199 pruebas pasa con `--maxWorkers=2` después de cuatro timeouts con 20 workers; no se aumentaron los límites ni se alteraron las pruebas para hacerlas pasar. Ambos registros se conservan. Build/typecheck aprobados después de esta ronda. No se ejecutó un segundo detector.
