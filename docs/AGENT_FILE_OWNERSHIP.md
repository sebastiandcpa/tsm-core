# AGENT FILE OWNERSHIP

This document establishes strict ownership rules to prevent collisions during the multi-agent HTML-to-React migration. 
No agent is allowed to write to a file unless they are listed as the OWNER NODE.

| FILE/PATTERN | OWNER NODE | READERS ALLOWED | WRITE LOCK |
| --- | --- | --- | --- |
| `app.py` | NODE 2 | NODE 1, NODE 11 | LOCKED |
| `controllers/api_v1_controller.py` | NODE 2 | NODE 1, NODE 11 | LOCKED |
| `frontend/src/App.tsx` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/main.tsx` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/layouts/AppShell.tsx` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/pages/LoginPage.tsx` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/api/auth.ts` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/styles/app.css` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/styles/login.css` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/styles/tokens.css` | NODE 3 | NODE 11 | LOCKED |
| `frontend/src/pages/OrdersPage.tsx` | NODE 4 | NODE 11 | LOCKED |
| `frontend/src/pages/OrderSummaryPage.tsx` | NODE 4 | NODE 11 | LOCKED |
| `frontend/src/styles/orders.css` | NODE 4 | NODE 11 | LOCKED |
| `frontend/src/api/orders.ts` | NODE 4 | NODE 11 | LOCKED |
| `frontend/src/pages/DashboardPage.tsx` | NODE 5 | NODE 11 | LOCKED |
| `frontend/src/api/dashboard.ts` | NODE 5 | NODE 11 | LOCKED |
| `frontend/src/styles/dashboard.css` | NODE 5 | NODE 11 | LOCKED |
| `frontend/src/pages/ProductionExecutionPage.tsx` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/pages/ProductionTrackingPage.tsx` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/pages/ProductionOrderPage.tsx` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/features/production/*` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/api/production*.ts` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/styles/production*.css` | NODE 6 | NODE 11 | LOCKED |
| `frontend/src/pages/WarehousePage.tsx` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/pages/ReportsPage.tsx` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/pages/ProfilePage.tsx` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/pages/SettingsPage.tsx` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/api/warehouse.ts`, `reports.ts`, `profile.ts`, `settings.ts` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/styles/warehouse.css`, `reports.css`, `profile.css`, `settings.css` | NODE 7 | NODE 11 | LOCKED |
| `frontend/src/routes/AppRoutes.tsx` | NODE 8 | ALL READ | LOCKED |
| `templates/*` | NODE 10 | ALL READ | LOCKED |
| `static/css/*`, `static/js/*` | NODE 10 | ALL READ | LOCKED |
