# Asistencia y editor de referencia · 04/10/2026

## STATUS
Implementado y validado localmente. Publicación por CI/Docker/Azure registrada separadamente en el recibo de release.

## ROOT CAUSE
Asistencia animaba la envolvente antes de recibir la respuesta y todas las cifras empezaban a la vez. El editor daba demasiada superficie a botones/origen y demasiado poco a la fotografía, con rangos sin el tratamiento visual de TSM.

## WHAT CHANGED
| Antes | Después | Motivo |
|---|---|---|
| Entrada durante la consulta | Entrada con el primer conjunto correcto | El movimiento corresponde a la llegada de información |
| Todas las cifras al mismo tiempo | KPI, primeras cinco filas y movimientos en secuencia acotada | Distinguir resumen y registro sin demorar el trabajo |
| Imagen pequeña y controles altos | Vista amplia, fuentes arriba y encuadre lateral de 250 px | La foto es el objeto principal de la edición |
| Encuadre solo con rangos | Arrastre directo, teclado y rangos personalizados | Ajuste rápido, con alternativa precisa y accesible |

Valores reales completos desde la respuesta; no se interpolan ni se retrasan solicitudes. Cinco KPI con retrasos 0–180 ms, cinco filas desde 160–340 ms, cada efecto 280 ms, secuencia antes de 720 ms. Las filas posteriores no animan. La actualización/poll posterior no repite la entrada. Política de movimiento vigente de la aplicación preservada.

## FILES CHANGED
AttendancePage.tsx/test, attendance-approved.css, OrderEditorialHeader.tsx, editorialHeader.css, CoverEditor.test.tsx y contratos de diseño de esas superficies. Sin APIs, migraciones ni dependencias nuevas.

## TESTS EXECUTED / TEST RESULTS
93 pruebas aprobadas en cuatro archivos: AttendancePage, OrderWorkspacePage, CoverEditor y política de movimiento. Typecheck y build aprobados. Nuevas pruebas cubren primera respuesta/actualización/filtro, teclado/centrado/publicación y límites/final del arrastre. Las pruebas existentes conservan permisos, elección de Drive, versión de guardado, errores/reintentos, cancelación y foco. Aviso de bundle ExcelJS mayor de 500 kB preexistente.

## MANUAL/BROWSER QA
CUA sobre los componentes reales en previews locales con datos ficticios, sin escrituras productivas. Ambos temas en escritorio 1280 × 720 y celular 390 × 844; sin desborde horizontal. Cancelar/Publicar permanecen visibles; cuerpo desplazable en celular. Apertura directa desde celular conserva la proporción móvil con alto máximo de 240 px. Drive: búsqueda «revision» seleccionó la foto con tilde, retorno al encuadre, centrado y publicación simulada con resultado y foco en Cambiar foto. Teclado y arrastre modificaron los mismos rangos. Cancelar preserva la foto previa. Capturas adjuntas y muestra del estilo computado en motion-sample.json: retrasos reales, valores finales desde el comienzo, sexta fila sin animación. Actualizar y buscar «Bruno» no reinician movimiento.

## REVIEW
Veredicto de movimiento: aprobado para esta entrada inicial acotada. Solo transformación/opacidad, sin cambio de geometría ni bucles; arrastre sin transición para seguir el gesto. Mantiene la preferencia explícita del producto de animación activa.
Detector ejecutado una vez en los cuatro archivos modificados: un hallazgo heredado de borde semántico en una fila de Asistencia (línea 121), fuera de este cambio, y avisos de escalas locales de cabecera/editor. Los tamaños compactos y esquinas locales se documentan en el contrato de la superficie; no se convierten en reglas globales ni se ocultan mediante ignores. No hay bitmap nuevo: capturas de QA, fotografía ilustrativa ya existente solo en demo.

## RISKS
Se verificó el guardado mediante pruebas de solicitudes y simulación local; no se publicó una foto real ni se descargaron archivos del Drive productivo. Rangos, formatos, límite local 2 MB, versión y permisos existentes permanecen vigentes. La entrada solo afecta Hoy al abrir Control de asistencia.

## GIT STATUS / RECOMMENDED VERDICT
Commits separados para Asistencia y selector de OT, seguidos por publicación del commit exacto validado. output/landing-copy-review/ pertenece a otro trabajo y queda fuera. Aprobado para publicación tras CI completo.
