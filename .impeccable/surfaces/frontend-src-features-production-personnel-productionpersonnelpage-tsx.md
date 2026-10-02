---
version: 1
slug: "frontend-src-features-production-personnel-productionpersonnelpage-tsx"
primary_target: "frontend/src/features/production-personnel/ProductionPersonnelPage.tsx"
related_targets: ["frontend/src/features/production-personnel/production-personnel.css"]
---

# Personal de producción — formularios completos

Modo: Operate. Refinamiento solicitado el 2026-10-02; conservar el diseño, los campos y las acciones existentes.

Crear y Editar personal comparten un formulario dentro del diálogo. El formulario ahora participa en la columna flex con `min-height: 0`, de modo que el cuerpo puede encogerse y activar su desplazamiento vertical. La cabecera y el pie no se encogen: Cerrar, Cancelar y Guardar quedan disponibles mientras se recorre la lista de puestos. El ancho se limita al espacio disponible de la capa para respetar sus márgenes también en móvil.

Se reprodujo con 12 puestos ficticios: antes el cuerpo medía 965 px y su pie quedaba fuera del diálogo de 720 px; después el cuerpo se limita a 611 px, tiene recorrido interior y el pie queda dentro de la ventana. Se comprobó Crear a 1366 × 768, Editar a 1366 × 657 solicitado (658 px reportados por el navegador) y la adaptación a 390 × 844. Tras ajustar el ancho, el diálogo móvil queda entre x=18 y x=362. La navegación por teclado alcanza Jornal actual y Horas base.

Pasaron las 16 pruebas existentes de Personal y acciones seguras, la compilación y la revisión de espacios del diff. Evidencia local en `output/qa/personnel-create-scroll-desktop.jpg`, `personnel-create-scroll-mobile.jpg` y `personnel-edit-scroll-desktop.jpg`. La cuenta, la persona y los puestos de la prueba pertenecen a la base desechable local; no se editó ningún registro real. Sin cambios de API ni migraciones, commit o despliegue.
