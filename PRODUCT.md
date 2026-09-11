# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

Inferred from the approved brief and repository: production-office staff, shop-floor production staff, planners, warehouse staff, quality staff, managers, and system administrators use TSM Core while coordinating metalworking operations.

## Product Purpose

TSM Core is a Manufacturing Execution System for managing work orders, Packing Lists, manufacturing routes and processes, materials, personnel assignments, production evidence, and operational traceability. Success means that users can understand an OT's current state and complete their authorized work without losing operational context.

## Positioning

The work order is the operational root. Packing List revisions define component scope, and production is tracked at the normalized component/process level while assignments, sessions, production events, and personnel history remain distinct records.

## Operating Context

Inferred from the approved brief and repository: the product is primarily used as a desktop web application in data-dense office and plant workflows. Production users scan wide matrices, compare process progress, manage element execution, and move between dashboard, OT, production, personnel, warehouse, reports, and administration surfaces. Mobile access must preserve core actions and horizontal access to dense tables.

## Capabilities and Constraints

- React 19, TypeScript, and Vite form the only visible frontend.
- Flask exposes the existing API and cookie/session authentication; the visual redesign must not change endpoints, contracts, RBAC, authentication, production calculations, or database behavior.
- The Production Packing List matrix retains process groups, frozen identity columns, its sticky kebab action immediately before Avance total, scrolling, and the existing execution flow.
- Production Personnel retains edit, deactivate/reactivate, delete, history/in-use semantics, modal behavior, and hourly-rate configuration.
- Desktop operational density is intentional. Responsive adaptation may collapse navigation and reflow supporting content, but it must not hide core operational functionality.

## Brand Commitments

- Product name: TSM Core.
- Never expose “Top Solution Metal”.
- The product should feel industrial, precise, serious, modern, technical, calm, and intentional rather than like a generic ERP, landing page, AI dashboard, or spreadsheet clone.
- Industrial blue may remain as a restrained action and selection accent, supported by neutral operational surfaces and clear semantic colors.
- Design variance is moderate, motion is low, and visual density is high.

## Evidence on Hand

The repository contains the working React interface, application routes, RBAC-aware controls, dashboard analytics, OT workspace, Production Packing List matrix, Production Personnel management, loading/error/empty states, and responsive CSS. No approved corporate logo, photography, illustration system, testimonials, or commercial claims were supplied; future work must not fabricate them.

## Product Principles

1. Preserve operational truth and workflows before visual expression.
2. Make state, hierarchy, and authorized action immediately scannable.
3. Keep dense manufacturing data calm and legible rather than visually sparse.
4. Use one coherent interaction and component vocabulary across modules.
5. Let brand emerge from precise structure and details, not decoration.

## Accessibility & Inclusion

Maintain visible focus, keyboard navigation, meaningful accessible names, modal and menu focus behavior, WCAG-appropriate contrast, clear disabled states, reduced-motion support, and usable controls at 1440px, 1024px, and 390px.
