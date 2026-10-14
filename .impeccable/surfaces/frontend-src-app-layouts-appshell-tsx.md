---
version: 1
slug: "frontend-src-app-layouts-appshell-tsx"
primary_target: "frontend/src/app/layouts/AppShell.tsx"
related_targets: ["frontend/src/styles/tokens.css","frontend/src/styles/shell.css","frontend/src/styles/workspace.css","frontend/src/styles/data.css","frontend/src/styles/approved-design.css","frontend/src/app/layouts/AppSidebar.tsx"]
---

# TSM Core — visual rebranding surface brief

Actualización solicitada el 2026-10-02: el lienzo general usa el color mineral liso de `--tsm-bg-canvas`, sin la cuadrícula decorativa. Se retiraron la imagen de fondo y sus dos tokens; los módulos mantienen sus superficies y composición.

Preferencias, 2026-10-02: el cambio entre Arriba y Al costado aplica `data-nav` después del marcado de React y antes de pintar, mediante un efecto de layout. Las etiquetas del riel se ocultan inmediatamente al cambiar de disposición; la transición de 120 ms se reserva para hover o foco de teclado. Se conserva el nombre accesible y la preferencia guardada. La prueba de sincronización falló con el código previo y pasa con la corrección; pasaron 33 pruebas de navegación y Preferencias y la compilación. La revisión local confirmó las siete etiquetas con opacidad cero y sin transición al seleccionar Al costado. Sin commit ni despliegue.

Rebrand the existing authenticated MES shell and shared operational surfaces as calm plant metrology: precise, technical, compact, and non-generic. Preserve routes, permission filters, API contracts, workflows, and data hierarchy.

- Reference world: calibration certificates, inspection benches, instrument rails, measurement datum lines.
- Palette: mineral canvas, paper-white surfaces, graphite ink, operational selection blue, semantic colors only when data-bearing.
- Type: Figtree for UI, headings, tables, and KPI figures, matching tokens.css and DESIGN.md; no second display family.
- Shape: 3–6 px radii, hairline borders, very low shadows, compact controls with primary/secondary/utility hierarchy.
- Navigation: light three-bay instrument rail, dark wordmark plate, text-only modules, contained active state, compact account utilities.
- Motion: no entrance choreography; feedback under 180 ms; reduced motion removes transforms.
- Production must retain process groups, sticky identity columns, sticky kebab immediately before Avance total, scrolling, and execution behavior.
- Personnel, Dashboard, Orders, and OT Workspace keep their existing functions and information architecture.
- No backend, database, auth, RBAC, API, endpoint, or domain-state changes.

Reconciliación del 2026-10-14: conserva Figtree, azul operativo y botones primarios rellenos de la implementación vigente. Las rutas cargan sus páginas y CSS por demanda; las reglas compartidas aprobadas mantienen prioridad estable. Los controles táctiles usan un mínimo de 44 px. No se modifica la identidad ni los contratos del producto.
