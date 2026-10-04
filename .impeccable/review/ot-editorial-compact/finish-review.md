disposition: ship

Verdict pass exclusivo del material fix 1 documental: resolved. Este ship cubre exclusivamente la corrección puntuada, no una nueva revisión de toda la superficie. Las secciones fidelity y ceiling conservan los resultados de la revisión visual original; no hubo cambios de UI reportados y no se recapturó, reabrió la dirección ni ejecutó otro detector. El informe conserva sus cinco secciones por petición del coordinador.

No aplican comp generado, QUALITY BAR de catálogo, spec/diffs ni seed de sorteo: esta es una adaptación de E elegida por el usuario. No inspeccioné las 14 capturas anteriores ni repetí detector o pruebas; sus resultados son evidencia reportada, no verdad visual actual. La revisión usa archivos y capturas, sin navegador.

## persistence

**pass para la corrección documental puntuada.** PRODUCT.md y el contrato de superficie existen. La aprobación humana está registrada y la última corrección conserva E y la combinación C/C/C/D/D/C/D/D/B/A; FORM declara explícitamente adaptación sin sorteo, por lo que no corresponde exigir un seed o una fase comp cerrada.

**Fix 1: resolved.** Se leyeron los archivos actuales frontend/src/features/orders/DESIGN.md y frontend/src/features/orders/.impeccable/design.json. El documento registra superficie por tema, suministro a 24px/21px limitado a dos líneas con texto íntegro accesible, foto móvil de 104px, estado/avance/acciones visibles, Datos de la OT cerrado inicialmente con aria-expanded/aria-hidden/inert, editor móvil con vista previa limitada a 220px y pie fuera del desplazamiento, y movimiento editorial finito. El sidecar actualiza narrativa, snippets de cabecera/datos y metadatos de interacción y movimiento. Se retiraron el snippet de acción de placa y las afirmaciones anteriores sobre cabecera grafito permanente, título 30px/25px y estado móvil oculto. No se detectaron regresiones documentales introducidas por el ajuste. El DESIGN.md global permanece fuera del alcance por contrato.

La fotografía referenciada por el componente existe con sidecar y PROCEDENCIA.md. Su origen reutilizado y carácter conceptual están declarados; la imagen permanece visible y rotulada. La integración llama a la API por OT y respeta edit_header_photo. El paquete reporta pruebas con base temporal; no acredita una migración de la base real. La migración 20261003_0085 pendiente no queda aprobada ni ejecutada por este dictamen visual.

## fidelity

**Evidencia válida:** desktop-light.jpg y desktop-dark.jpg, 1469×900; mobile-light.jpg, 380×822; mobile-dark.jpg, 390×843; mobile-editor-light.jpg, 380×822; small-empty-light.jpg, 310×818; native-dark.jpg y native-expanded-light.jpg, 1148×776. Las ocho muestran contenido, dimensiones coherentes y el estado indicado. Las móviles son capturas de viewport; no se las trata como páginas completas. «Native» identifica aquí el tamaño del panel de una superficie web, no una implementación iOS/Android. La captura humana 1832×772 es la autoridad visual para E antes de la compactación.

Inventario de la referencia humana: identidad OT/cliente y suministro dominante a la izquierda; fotografía industrial a la derecha con cambio de foto y rótulo conceptual; estado y acciones; cantidad, fechas y métricas extensas debajo; navegación de módulos. La última corrección humana autoriza reducir esa presencia y priorizar los módulos.

| Elemento | Estado | Evidencia y fundamento |
|---|---|---|
| TYPE · Figtree y jerarquía | adaptation | Mantiene la familia y el peso editorial. 24px en escritorio y 21px en móvil con dos líneas; la reducción responde a «mucha carga visual de texto» y «priorizar los módulos». El suministro íntegro sigue disponible en Información y Datos de la OT. |
| MATERIAL · fotografía industrial | match | La misma escena de acero continúa como fotografía real en pantalla; no es sustitución por CSS, vector o un raster enterrado. |
| GROUND · superficies TSM | match | El oscuro conserva el campo frío neutral de E y el claro usa el lienzo mineral del sistema. Muestreo JPEG del campo actual: aproximadamente #14171c oscuro y #ecf0f1 claro; no aparece una nueva crema o una paleta ajena. |
| Identidad OT/cliente | match | La clave OT permanece visible. Es identificación operativa de la orden, no un rótulo editorial decorativo. El cliente abrevia por ancho en móvil. |
| Topología texto/foto | adaptation | Mantiene izquierda/derecha y focalidad fotográfica; disminuye altura y usa columna de foto de 104px en celular, conforme al brief compacto. |
| Estado, avance y acciones | match | Permanecen visibles. Avisos, Mensajería y retorno conservan su jerarquía; la envoltura adicional a 320px conserva las acciones. |
| Fechas, cantidad y contadores | adaptation | Se reúnen bajo Datos de la OT, colapsado inicial. La captura expandida muestra los mismos datos; aria-expanded, aria-hidden e inert acompañan el estado en el componente. Adaptación autorizada para reducir copia visible. |
| Foto administrada por OT | match | Cambio de imagen, posición y zoom existen; el editor móvil mantiene encuadre compacto, cuerpo desplazable y Cancelar/Guardar accesibles en el pie. Permiso aplicado en la integración. |
| Resumen C y acceso a módulos | match | El expediente conserva índice y lectura. La navegación horizontal de escritorio y el selector móvil mantienen acceso a secciones; no se detecta overflow del documento en las capturas. Las otras presentaciones se conservan en la integración muestreada y no se reabren como dirección. |
| Iluminación y transición | match | El código conserva llegada editorial, revelado fotográfico, luz finita y despliegue de datos con ease-out; el movimiento parte de contenido visible. Las capturas estáticas no certifican sus fotogramas intermedios. |
| THESIS | match | La cabecera identifica; el expediente recibe el peso de consulta. |
| OWN-WORLD | match | Figtree, Carbon, fotografía de fabricación, selección azul y superficies TSM reconocibles en ambos temas. |
| STORY | match | Orden/estado → sección → registro → consulta o acción autorizada. |
| FIRST VIEWPORT | adaptation | El escritorio muestra el expediente completo; el celular muestra el índice y comienzo de lectura. La barra de configuración visible pertenece a la prueba aislada y no se cuenta como arquitectura de producción. |
| FORM | match | E compacta, datos bajo demanda, foto por OT y módulos aprobados; no hay mundo nuevo ni sorteo que validar. |
| Verdad de demostración | match | La página rotula Datos de ejemplo y la imagen Visual conceptual. Los valores pendientes dicen Por definir. El guardado observado pertenece a fixtures con POST simulado; no demuestra persistencia en la base real. |

## ceiling

**reached** para la adaptación aprobada de E. El medio fotográfico, la relación texto/foto, la tipografía y la jerarquía de acción mantienen su carácter después de reducir presencia. El expediente tiene profundidad tonal y separación interna sin tarjetas elevadas anidadas. No hay QUALITY BAR de catálogo aplicable: inventar ornamentación, otra materialidad o más escala para compensar la compactación contrariaría la corrección humana.

El piso visual no añade otra corrección material: no se observan gradient text, sombras duras, franjas laterales, falsa materialidad, emojis como íconos ni kicker decorativo. Los avisos mecánicos reportados son 22 advisories de documentación/sistema y cero hallazgos primarios; no se ejecutó un segundo detector.

## material_fixes

1. **Check 1 · persistence / FINISH: resolved.** DESIGN.md local y .impeccable/design.json documentan E compacta y sustituyen las afirmaciones anteriores; clear para este material fix. No quedan ajustes abiertos dentro de este pase documental. La migración real 20261003_0085 y el despliegue siguen pendientes y no están certificados.

## keep

Conservar E con la fotografía industrial administrada por OT y su rótulo conceptual, la compactación aprobada, Figtree/Carbon, estado y acciones visibles, datos completos bajo demanda y los módulos C/C/C/D/D/C/D/D/B/A; documentar lo construido sin volver a cambiar la dirección.
