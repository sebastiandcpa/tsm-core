disposition: ship

Aplicabilidad: extensión local de una cabecera Operate; comp, seed, QUALITY BAR, spec/state y comp-diff no corresponden al contrato. Fuentes primarias muestreadas; no leídos: cola del DESIGN global, código fuera del slot de cabecera, capturas opcionales de flujos y log de build. Ninguna captura obligatoria quedó sin abrir.

## persistence

pass. PRODUCT.md existe. El contrato está persistido en `.impeccable/surfaces/ot-header-proposals.md`; fija alcance, tokens, cuatro composiciones, interacción y aislamiento del prototipo. DESIGN.md global existe y presenta deriva preexistente expresamente excluida por el packet; no impone una sustitución del sistema en esta extensión. La documentación local posterior al review corresponde al padre.

pass de evidencia. Se inspeccionaron los 16 originales A/B/C/D × light/dark × desktop/mobile, los cuatro `user-1191-{A,B,C,D}.png`, `user-1480-A.png` y el nuevo `user-614-A.png` comunicado durante esta revisión: 22 capturas. Coinciden con variante y tema, muestran el inicio, carecen de regiones vacías o negras de carga y contienen la cabecera íntegra. Las cinco capturas originales de ancho del usuario son viewports; las 16 de matriz y la adicional de 614 son páginas completas. Las pequeñas diferencias entre dimensiones PNG y CSS están declaradas y son coherentes con las medidas entregadas. La captura de 614 muestra Resumen en vez de Alcance, válido porque esa evidencia adicional acredita la cabecera y el ancho actual.

## fidelity

| Elemento o promesa | Estado | Evidencia y juicio |
| --- | --- | --- |
| THESIS: cuatro alternativas de la misma cabecera | match | A distribuye identidad, renglón y avance; B separa dos planos; C sitúa el medidor graduado entre identidad y cantidades; D abre la identidad sobre el lienzo y concentra los datos en un índice vertical. Difieren en topología, orden y peso, además de color. |
| A · Franja | match | Identidad y acciones arriba, situación y cantidades en un renglón, avance a todo el ancho. Íntegra en ambas paletas y en 1191/1480/614. |
| B · Doble plano | match | Orden y acciones en plano de acento, producción en plano de papel; al apilar conserva la separación y todos los valores. |
| C · Tramos | match | Banda de medición, graduación 0–100%, valor 62.5% y cantidades agrupadas. El llenado corresponde al porcentaje, incluida su fracción de tramo. |
| D · Ficha lateral | match | Identidad abierta, estado e inicio, acciones y columna de avance/cantidades; en móvil el índice sigue entero debajo. |
| TYPE | match | Figtree y Carbon del contrato; escala de OT, porcentaje, cifras y auxiliares distinguible. Cifras tabulares en CSS, tracking mínimo −.03em. No aparecen caras de sistema como voz de display ni glifos usados como iconos. |
| MATERIAL | match | Superficies digitales limpias, divisiones y barras de medición; sin material físico fingido. No existe promesa raster ni recurso nuevo que deba hacerse visible. |
| GROUND / OWN-WORLD | match | Fondo mineral claro y papel; oscuro y acento provienen de tokens TSM. La matriz registra, entre otros, lienzo claro rgb(237,240,241), papel rgb(251,252,252) y superficie oscura rgb(29,33,40); coinciden con lo observado. La autoridad local es el contrato y los tokens reales, no la deriva global. |
| Identidad y datos | match | Todas muestran 2026-0138, cliente, descripción, En Proceso, inicio ausente, avance 62.5%, elementos 5/8, lotes 2 y personal 2. Los componentes leen la misma presentación; los errores de lotes/personal conservan null y se muestran como ausencia, sin convertirlos en cero. |
| Acciones y permisos | match | `data.actions` se reutiliza íntegro. El slot recibe las acciones ya autorizadas y sigue siendo opcional; la cabecera normal conserva su rama. `flows.json` registra ocultación de Mensajería para Planta y regreso de foco/catálogo. El log final confirma 70 pruebas en tres archivos, incluidos callbacks y permisos. |
| STORY: comparar, repetir y elegir | match | Selector A/B/C/D con estado pressed, replay limitado a la cabecera, guardado local con aviso y recuperación si almacenamiento falla. El fixture se anuncia arriba como datos de ejemplo con cambios desactivados. |
| FIRST VIEWPORT y ancho del usuario | match | En 1191 y 1480 se leen cabecera completa y navegación. En 614 y 390 las acciones y datos conservan lectura sin desbordamiento; la evidencia de página completa permite revisar la cabecera apilada. No hay promesa de que todo el prototipo móvil quepa sin scroll. |
| Reflujo móvil | adaptation | Apilamiento y cambio de navegación autorizados por FIRST VIEWPORT y por Preserve-the-Instrument del contexto de producto. En C se retiran solo auxiliares redundantes; las etiquetas, el denominador y los valores se conservan. La matriz acredita acciones de 44 px y contenido de Alcance idéntico antes/después. |
| FORM: movimiento visible y finito | match | Fuentes definen franja/luz A, separación B, medidor/luz C e índice escalonado D, con easing exponencial y 420–1100 ms. `motion.json` mide replay A de 0.85 s y recorte que termina en none, con Alcance conservado. Las capturas están asentadas; esta revisión no observó una reproducción en vivo. Se respeta la política explícita de movimiento completo del packet. |
| Floor y advertencia `side-tab` | match | El hallazgo permanece evaluado: CSS línea 56 es un pseudo-elemento horizontal de 6 px sobre la pista real de progreso, con luz finita que desaparece. No es borde lateral de tarjeta ni marca de selección. La geometría y semántica observadas no cumplen el patrón rechazado de border-left/right. C usa tramos en un instrumento de medición real. No se silenció el aviso ni se ejecutó otro detector. |
| Verdad y legibilidad | match | Datos de demostración identificados, ausencia honesta y sin claims comerciales. Las capturas no exhiben texto roto. `contrast.json` registra mínimo muestreado 4.95:1; es evidencia de estas etiquetas y auxiliares, no una auditoría global. |
| Alcance aprobado | match | Propuestas y CSS se importan desde la entrada de preview. El componente normal solo aporta el slot opcional. Los diez módulos aprobados quedan fuera de este juicio y no se reabren. |

## ceiling

reached para el contrato local: variantes reconocibles por estructura, medida y ritmo; luz, separación y escalonado acotan el movimiento a la cabecera. El carácter Operate procede de Figtree, Carbon, cantidades comparables y superficies TSM. No hay un QUALITY BAR de mundo nuevo aplicable ni un dispositivo nativo prometido pendiente.

## material_fixes

ninguno.

## keep

Conservar las cuatro topologías, los mismos datos y acciones autorizadas, el movimiento finito visible, ambos temas y el aislamiento del prototipo; preservar íntegros los diez módulos aprobados.
