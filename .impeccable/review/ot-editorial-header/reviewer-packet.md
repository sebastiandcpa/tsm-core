# Finish review — cabecera editorial y fotografía de administrador

Project: C:/Users/Usuario/Desktop/tsm-core-repo

Original request: el usuario pide tomar el encabezado adjunto porque le gusta y poder, como administrador, elegir su fotografía. Había aprobado las diez secciones y pidió variar exclusivamente la cabecera. Prefiere iluminación sutil, transiciones fluidas y movimiento visible al interactuar, en celular/escritorio y ambos temas. La fase sigue siendo muestrario local.

Reference supplied by user: C:/Users/Usuario/AppData/Local/Temp/codex-clipboard-b11b6589-532c-4cef-a64c-9b97f2fa0cc0.png. Inspeccionarla. Dos mitades, suministro grande a la izquierda, foto de taller a la derecha, identidad factual, destino, cantidad/estado y fechas debajo. Esa elección expresa prevalece sobre recomendaciones genéricas de otras composiciones. No se trata de una comp generada: extensión estrecha guiada por referencia existente, sin concept-seed ni nuevo mundo. La línea factual OT/cliente respeta la captura, no es un kicker promocional.

Artifact: frontend/ot-selected-preview.html?scenario=full&role=admin&header=E. The existing A–D are retained; E is the user-selected Editorial. This review covers E and its photo workflow, not the whole pre-existing app.

Source: frontend/src/preview/ot-header/EditorialHeader.tsx, editorialHeader.css, HeaderProposals.tsx, headerProposals.css; frontend/src/ot-selected-preview.tsx; additive OrderHeaderPresentation slot fields in frontend/src/features/orders/OrderWorkspacePage.tsx. Ten previously approved modules are unchanged. Photo controller held above replay/remount; keyed local storage per OT; no backend writes. Role admin is explicit demo role, existing production permissions untouched. Cover feature clearly marked proposal. Image defaults illustrative with caption; file JPG/PNG/WebP up to 2 MB, decoding verified before applying. Crop editor preview uses the actual header photo aspect ratio. Cancel/close/Escape discard draft and restore focus. Quota failure explicitly warns of non-persistence.

Direction contract: .impeccable/surfaces/ot-editorial-header.md

Craft floor: .agents/skills/impeccable/reference/craft-floor.md. Inherit TSM tokens/Carbon/Figtree. Previous user motion policy forbids reduced-motion branches in app source; this surface keeps finite motion, and motionPolicy tests verify incumbent policy. No new dependencies or global redesign.

Required screenshot paths, all in this packet directory (all inspected viewports included):

- desktop-light.png; desktop-dark.png — CSS 1280×900, actual captures exclude 10px scrollbar.
- editor-desktop-light.png; editor-desktop-dark.png — same desktop dimensions, corrected modal width and matching crop ratio.
- mobile-light.png; mobile-dark.png — CSS 390×844, full content capture.
- editor-mobile-light.png; editor-mobile-dark.png — CSS 390×844, corrected modal bounds left 18/right 362 within client width 380; footer save button 44px high.
- user-1480-light.png — CSS 1480×900, reference desktop width, actual capture 1470×894.
- mobile-320-dark.png; mobile-320-empty-plant-dark.png — CSS 320×740, full content; baseline html min-width 320 and reserved scrollbar cause a 10px scrollWidth/clientWidth difference, horizontal scrolling disabled by incumbent CSS. Inspect actual control containment.
- mobile-no-photo-dark.png — CSS 390×844, full content, placeholder state.

Validation evidence: output/qa/ot-editorial-tests.log — 75 passed across 4 suites (workspace permissions/callbacks/null metrics/date sources, local choice, cover role gates/persistence/cancel/Escape/upload validation/storage failure, motion policy). output/qa/ot-editorial-build.log — build success, existing chunk warning. Browser verified file chooser upload of repository demonstration image, crop x60/y40/zoom130 and reload persistence; restored illustrative example for delivery. Reader and plant have no edit controls; plant has no messaging. Switched scope and opened/closed messaging and returned through catalog successfully. Clip-path progress/photo animations end at none; finite light opacity reaches 0. New and previous UI remain visible throughout.

Detector ran once on six changed UI targets. Output detector.json: 67 advisories against previous local documentation, plus one warning in unchanged A variant: the finite 6px progress-track light is read as a side-tab accent stripe. That track is actual progress illumination rather than a card accent; previous header review also treated it as such. E has no stripe. Pass remaining findings to review rather than restyling the selected reference. Local documentation will be updated after review. Asset provenance exists at docs/muestrario-detalle-ot/plancha-conceptual.webp.json, copied unchanged from existing landing visual. No raster created or modified this turn.

Return required: disposition ship/fix/rebuild/recapture at exact reviewed scope, five review contract sections, material findings only, and evidence limits. Save report as finish-review.md here. No browser available to reviewer; do not modify implementation. If evidence is invalid, name exact recapture list rather than approving it.
