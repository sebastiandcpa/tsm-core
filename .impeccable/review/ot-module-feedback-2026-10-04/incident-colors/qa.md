# Énfasis semántico de Incidencias

STATUS: Ajuste solicitado después de la revisión anterior, implementado y verificado. El recibo de despliegue identifica el commit exacto finalmente publicado.

ROOT CAUSE: El estado ABIERTA no estaba contemplado por el clasificador genérico y se mostraba neutro; MEDIA no tenía señal naranja. El contenido conservaba el mismo tratamiento plano que datos informativos, sin relevancia suficiente para el usuario.

FILES CHANGED: OrderIncidentList.tsx, orderDetail.css, OrderReader.test.tsx, documentación local y capturas de este apartado.

WHAT CHANGED: Sólo la presentación de casos usa los estados reales del contrato de producción. Descripción e ícono reciben naranja para MEDIA, rojo para ALTA/CRITICA; severidad se identifica por texto. ABIERTA es roja, EN_REVISION naranja, RESUELTA verde. La descripción pasa a neutral al resolver o cancelar; la resolución se presenta en verde. El índice y la estructura comunes se conservan. No cambia estados, acciones, orden de registros ni permisos ni la presentación list en otras superficies.

TESTS EXECUTED / RESULTS: 92 pruebas correctas entre Workspace, Reader, LaborDetail y LaborTab; build y tipos correctos. La primera ejecución completa del commit anterior 5e97fdb detectó una prueba ambigua: T04 aparecía correctamente en el índice y el contexto, pero la prueba exigía un único resultado global. Se corrigió consultando el artículo seleccionado y comprobando además su estado y severidad. Se ejecuta una nueva CI completa para el commit con este ajuste; la ejecución anterior fallida no se utiliza para publicar. Advertencia existente de paquetes grandes.

MANUAL / BROWSER QA: Ronda agrupada en 1191×668 y 390×844, claro y oscuro, caso MEDIA/ABIERTA y BAJA/RESUELTA con resolución. Sin desbordamiento de página ni truncamiento de descripción. Ancho de aviso móvil 314.4px. El aviso naranja se distingue de la información del contexto; el estado abierto rojo y la resolución verde conservan texto visible. Contraste medido: naranja 5.04:1 claro y 8.81:1 oscuro; rojo 5.15:1 claro y 7.49:1 oscuro. Evidencia de colores calculados y ratios en color-contrast.json. Las opciones ALTA/CRITICA y EN_REVISION se aplican directamente a los valores de severidad/estado registrados, sin inferirlos por tipo o descripción.

FINISH REVIEW / RECOMMENDED VERDICT: Cumple la petición de dar relevancia con rojo y naranja, usa la paleta real y mantiene la jerarquía compacta aprobada. La selección sigue siendo explícita y no depende sólo de color. Una ejecución del detector sobre los dos archivos visuales: 0 hallazgos principales, 35 consultivos heredados. Apto para publicar cuando la nueva CI completa del commit exacto sea correcta; la elección estética final corresponde al usuario.

RISKS / NOT VERIFIED: Capturas con datos sintéticos de la vista aislada. Sin cambios en registros reales. No se probaron teléfono físico, otros navegadores ni lector de pantalla externo.

GIT STATUS: Commit adicional de color y corrección de la prueba ambigua; sólo rutas de OT y su revisión. Cambios ajenos de asistencia fuera del commit.

RASTER PROVENANCE: Capturas locales sin edición tomadas por el navegador de Codex. No son recursos publicados de la app. Foto ilustrativa de la demo con procedencia existente en media/PROCEDENCIA.md; no asigna referencia predeterminada a ninguna OT real.
