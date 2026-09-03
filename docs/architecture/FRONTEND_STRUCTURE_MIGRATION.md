# TSM Core — Frontend Structure Migration

> **Estado:** PLAN. Nada se movió, renombró ni editó al producirlo.
> **Alcance:** `frontend/src` (56 archivos · ~6 850 líneas), derivado del grafo de imports real, no de una plantilla.
> **Restricción:** el sistema visual aceptado no cambia; esta migración es estructural.
> Hermanos: [Master Blueprint](TSM_CORE_MASTER_BLUEPRINT.md) · [Gaps](TSM_CORE_IMPLEMENTATION_GAPS.md) · [Design System](../design/TSM_CORE_DESIGN_SYSTEM.md).

---

## 1. Problemas de la estructura actual

1. **Organización por tipo, no por dominio.** `pages/`, `api/`, `components/`, `types/` obligan a tocar 4 carpetas para un cambio de una sola capacidad.
2. **`types/api.ts` es un archivo global de 219 líneas** con contratos de 3 dominios distintos (Orders, Production, sesión). Cualquier feature ve todos los tipos de las demás.
3. **`features/` existe pero solo a medias**: contiene 5 componentes de Producción y 1 de Reportes, mientras las páginas de esas mismas features viven en `pages/`.
4. **CSS transversal escondido dentro de CSS de feature** — el problema más caro:
   - `styles/orders.css` define `.status-badge*`, que usan Dashboard, Orders, Production, Warehouse, Reports, Settings y Profile.
   - `styles/production-order.css` define `.progress-cell`/`.progress-track`, base del `ProgressBar` que hoy solo consume **OrderSummaryPage** (Orders depende del CSS de Producción).
5. **Dos aristas cruzadas entre features**: `DashboardPage → features/production/processIdentity` y `ProductionOrderPage → features/reports/PhotoReportDialog`.
6. **Código muerto**: `layouts/NavigationSidebar.tsx` y `pages/PlaceholderModulePage.tsx` no tienen ningún consumidor.
7. **Sin alias de imports**: todo es relativo; mover un archivo reescribe rutas `../../` en cadena.
8. **`main.tsx` importa 7 CSS globales** (incluidos `orders.css`, `production*.css`) mientras otras 6 hojas se importan desde su página: el orden de cascada depende de dos mecanismos distintos.

---

## 2. Árbol objetivo

```
frontend/src/
  main.tsx                      # bootstrap + CSS global, único punto
  app/
    App.tsx                     # sesión, error boundary, shell
    contracts.fixture.ts        # canario de contratos (puede importar features)
    layouts/AppShell.tsx
    router/AppRoutes.tsx
    router/NotFoundPage.tsx
  features/
    auth/        LoginPage.tsx · api.ts · login.css
    dashboard/   DashboardPage.tsx · api.ts · dashboard.css
    orders/      OrdersPage.tsx · OrderSummaryPage.tsx · api.ts · types.ts · orders.css
    production/  ProductionExecutionPage.tsx · ProductionTrackingPage.tsx · ProductionOrderPage.tsx
                 components/{OperationalMatrix,PackingListRail,LotKpiStrip,ProductionRouteStrip,ProductionQueueRow}.tsx
                 api.ts · types.ts · production.css · production-order.css · index.ts
    reports/     ReportsPage.tsx · components/PhotoReportDialog.tsx · api.ts · reports.css · index.ts
    warehouse/   WarehousePage.tsx · api.ts · warehouse.css
    users/       SettingsPage.tsx · api.ts · settings.css
    profile/     ProfilePage.tsx · api.ts · profile.css
  shared/
    api/client.ts
    session/index.tsx           # SessionProvider · useSession · useCan
    ui/{Icon,PageState,ErrorBoundary,ProgressBar,StatusBadge,processIdentity}.tsx|ts
    types/index.ts              # ApiErrorBody · CurrentUser · AuthContext · PageMeta · OrderDates
  styles/
    tokens.css · global.css · workspace.css
```

**Decisiones que se apartan del esquema propuesto y por qué**

- **`shared/session/` en vez de `app/providers/`.** Tres features consumen `useCan`; si el contexto vive en `app/`, las features importarían hacia arriba y se rompe la regla de dependencias. El *provider* se monta en `app/App.tsx`, pero el contexto y el hook son infraestructura compartida sin lógica de negocio.
- **`processIdentity` sube a `shared/ui/`.** Es el mapa código-de-proceso → token de color + abreviatura definido en el Design System; lo consumen Producción y Dashboard. Moverlo elimina la arista cruzada sin barriles artificiales.
- **`features/{production,reports}/index.ts`** son las **únicas** superficies públicas necesarias: sancionan la arista `production → reports` (diálogo fotográfico) sin exponer internos.
- **`app/contracts.fixture.ts`**: importa tipos de 6 features; solo la capa `app` puede hacerlo. Es el canario que rompe la compilación si un contrato se desalinea (ver Gaps · P2-06).
- **`profile` y `users` separados** (no un único `account`): distinta capacidad (`users.manage`), distinta ruta y distinto backend.
- **No hay `shared/hooks/` ni `shared/utils/`** todavía: no existe hoy ni un hook ni una util compartida real. Crear esas carpetas vacías sería sobre-ingeniería.

---

## 3. Mapa de movimientos archivo por archivo

### App / infraestructura
| Origen | Acción | Destino |
|---|---|---|
| `main.tsx` | KEEP (edita imports CSS) | `main.tsx` |
| `App.tsx` | MOVE | `app/App.tsx` |
| `routes/AppRoutes.tsx` | MOVE | `app/router/AppRoutes.tsx` |
| `layouts/AppShell.tsx` | MOVE | `app/layouts/AppShell.tsx` |
| `pages/NotFoundPage.tsx` | MOVE | `app/router/NotFoundPage.tsx` |
| `session.tsx` | MOVE | `shared/session/index.tsx` |
| `api/client.ts` | MOVE | `shared/api/client.ts` |
| `api/contracts.fixture.ts` | MOVE | `app/contracts.fixture.ts` |
| `layouts/NavigationSidebar.tsx` | **DELETE LATER** | — (0 consumidores) |
| `pages/PlaceholderModulePage.tsx` | **DELETE LATER** | — (0 consumidores) |

### Shared UI
| Origen | Acción | Destino |
|---|---|---|
| `components/Icon.tsx` | MOVE | `shared/ui/Icon.tsx` |
| `components/PageState.tsx` | MOVE | `shared/ui/PageState.tsx` |
| `components/ErrorBoundary.tsx` | MOVE | `shared/ui/ErrorBoundary.tsx` |
| `components/StatusBadge.tsx` | MOVE | `shared/ui/StatusBadge.tsx` |
| `components/ProgressBar.tsx` | MOVE | `shared/ui/ProgressBar.tsx` |
| `features/production/processIdentity.ts` | MOVE (rompe arista cruzada) | `shared/ui/processIdentity.ts` |

### Tipos — `types/api.ts` se **SPLIT** en cuatro
| Tipos | Destino |
|---|---|
| `ApiErrorBody`, `CurrentUser`, `AuthContext`, `PageMeta`, `OrderDates` | `shared/types/index.ts` |
| `OrderProgress`, `OrderListItem`, `OrderSummary` | `features/orders/types.ts` |
| `ProductionProcessSummary`, `ProductionOrderListItem`, `ProductionQueueSummary`, `ProductionTracking*`, `ProductionOrder{ProcessCell,Component,Workspace}` | `features/production/types.ts` |
| *(sin dueño nuevo)* Dashboard, Reports, Warehouse, Users, Profile ya declaran sus tipos dentro de su `api/*.ts` | quedan en `features/<f>/api.ts` |

> `OrderDates` y `PageMeta` son las únicas piezas realmente transversales (Orders **y** Production las usan). El resto no debe quedar en `shared/`.

### API por feature
| Origen | Acción | Destino |
|---|---|---|
| `api/orders.ts` | MOVE | `features/orders/api.ts` |
| `api/production.ts` + `api/productionTracking.ts` | **MERGE** | `features/production/api.ts` |
| `api/reports.ts` + `api/photoReport.ts` | **MERGE** | `features/reports/api.ts` |
| `api/warehouse.ts` | MOVE | `features/warehouse/api.ts` |
| `api/settings.ts` | MOVE | `features/users/api.ts` |
| `api/profile.ts` | MOVE | `features/profile/api.ts` |
| `api/dashboard.ts` | MOVE | `features/dashboard/api.ts` |
| `api/auth.ts` | MOVE | `features/auth/api.ts` |

### Páginas y componentes de feature
| Origen | Destino |
|---|---|
| `pages/DashboardPage.tsx` | `features/dashboard/DashboardPage.tsx` |
| `pages/OrdersPage.tsx`, `pages/OrderSummaryPage.tsx` | `features/orders/` |
| `pages/ProductionExecutionPage.tsx`, `ProductionTrackingPage.tsx`, `ProductionOrderPage.tsx` | `features/production/` |
| `features/production/{OperationalMatrix,PackingListRail,LotKpiStrip,ProductionRouteStrip,ProductionQueueRow}.tsx` | `features/production/components/` |
| `pages/WarehousePage.tsx` | `features/warehouse/` |
| `pages/ReportsPage.tsx` · `features/reports/PhotoReportDialog.tsx` | `features/reports/` + `features/reports/components/` |
| `pages/SettingsPage.tsx` | `features/users/SettingsPage.tsx` |
| `pages/ProfilePage.tsx` | `features/profile/ProfilePage.tsx` |
| `pages/LoginPage.tsx` | `features/auth/LoginPage.tsx` |

### Estilos
| Origen | Acción | Destino |
|---|---|---|
| `styles/tokens.css` | KEEP | `styles/tokens.css` |
| `styles/workspace.css` | KEEP (recibe reglas transversales) | `styles/workspace.css` |
| `styles/base.css` + `styles/app.css` | **MERGE** | `styles/global.css` (reset/`.icon`/`.surface`/`.eyebrow` + shell) |
| `styles/orders.css` | **SPLIT**: `.status-badge*` → `workspace.css`; resto → | `features/orders/orders.css` |
| `styles/production-order.css` | **SPLIT**: `.progress-cell`/`.progress-track` → `workspace.css`; resto → | `features/production/production-order.css` |
| `styles/production.css` | MOVE | `features/production/production.css` |
| `styles/dashboard.css` · `warehouse.css` · `reports.css` · `settings.css` · `profile.css` · `login.css` | MOVE | `features/{dashboard,warehouse,reports,users,profile,auth}/` |

---

## 4. Archivos que se quedan como están

`main.tsx` (solo cambian rutas de import), `styles/tokens.css`, `styles/workspace.css`, `vite.config.ts`, `tsconfig.json` (salvo el alias opcional del §7), `index.html`, y todo el contenido de `public/`. Ningún selector CSS se renombra: las reglas transversales se **mueven de archivo**, no se reescriben.

---

## 5. Archivos a retirar

| Archivo | Motivo | Cuándo |
|---|---|---|
| `layouts/NavigationSidebar.tsx` | 0 consumidores; el shell usa topbar desde el cutover | BATCH 5 |
| `pages/PlaceholderModulePage.tsx` | 0 consumidores; no está en `AppRoutes` | BATCH 5 |
| `types/api.ts` | queda vacío tras el SPLIT del §3 | BATCH 3 |
| `api/` (carpeta) | vacía tras mover el último cliente | BATCH 5 |
| `components/`, `pages/`, `routes/`, `layouts/` | vacías al final | BATCH 5 |

> Retirar en un batch propio y revisable, nunca junto a un movimiento grande.

---

## 6. Reglas de dependencia

```
app        → features (barriles públicos) + shared        ✅
features   → shared                                       ✅
feature A  → feature B (interno)                           ❌
feature A  → feature B (barril público)                    ⚠️ solo las aristas sancionadas
shared     → features                                      ❌ nunca
shared     → shared                                        ✅
```

**Aristas cruzadas sancionadas (única lista permitida):**

1. `features/production` → `features/reports` (barril): `ProductionOrderPage` abre `PhotoReportDialog`.
   La alternativa —duplicar el diálogo— es peor; la de moverlo a `shared/` violaría "sin componentes de negocio en shared".
2. *(ninguna otra)*. `dashboard → production` desaparece al mover `processIdentity` a `shared/ui`.

**Invariantes adicionales**

- `shared/session` no importa nada de `features/`.
- `app/contracts.fixture.ts` es el único módulo que importa tipos de varias features a la vez.
- Ninguna feature importa `app/`.
- Sin ciclos: hoy no existe ninguno; el grafo objetivo es un DAG con `shared` como hoja.

---

## 7. Batches de migración

Cada batch es un commit revisable que deja el árbol compilando. Ninguno mezcla mover con refactorizar.

**BATCH 0 — preparación (opcional pero recomendado)**
Añadir alias `@/*` → `src/*` en `tsconfig.json` (`baseUrl` + `paths`) y en `vite.config.ts` (`resolve.alias`). Sin mover archivos. Reduce a la mitad la reescritura de rutas de los batches siguientes y hace los diffs legibles.

**BATCH 1 — fundación `app/` + `shared/`**
Mover `App.tsx`, `AppRoutes`, `AppShell`, `NotFoundPage`, `session.tsx`, `client.ts`, los 5 componentes de `components/` y `processIdentity`. Split de `types/api.ts` en `shared/types/index.ts` + los dos `types.ts` de feature (los archivos de feature pueden crearse ya, aunque las páginas sigan en `pages/`). Extraer `.status-badge*` y `.progress-cell/.progress-track` a `workspace.css`. Fusionar `base.css` + `app.css` → `global.css`. **Este batch toca casi todos los archivos por sus imports: hacerlo primero y solo.**

**BATCH 2 — orders** · páginas, `api.ts`, `types.ts`, `orders.css` (ya sin `.status-badge`).
**BATCH 3 — production** · 3 páginas + `components/` + merge de las dos APIs + `types.ts` + sus 2 CSS + `index.ts`. El batch más grande de negocio; hacerlo aislado.
**BATCH 4 — warehouse + reports** · incluye el barril de `reports` y la arista sancionada desde `production`.
**BATCH 5 — users + profile + auth + limpieza** · `SettingsPage`, `ProfilePage`, `LoginPage` y borrado de los archivos y carpetas del §5.

---

## 8. Validación después de cada batch

Obligatorio, en este orden:

```bash
cd frontend && npm run typecheck      # debe quedar sin salida
cd frontend && npm run build          # debe compilar
git diff --check                      # sin espacios/conflictos
git status --short                    # solo los archivos del batch
```

Comprobaciones específicas del batch, además de las anteriores:

1. **Sin rutas huérfanas:** `grep -rn "from '\.\./\(api\|components\|pages\|types\)/" frontend/src` no debe devolver nada al terminar BATCH 5.
2. **Orden de cascada CSS intacto:** comparar el tamaño y el orden de reglas del CSS construido antes/después (`dist/assets/index-*.css`). Una diferencia de orden entre `workspace.css` y un CSS de feature **cambia el diseño en silencio**: es el único riesgo que `typecheck` no ve.
3. **Canario de contratos:** `app/contracts.fixture.ts` debe seguir compilando sin editar valores; si obliga a cambiar un campo, el movimiento alteró un contrato.
4. **Humo visual** con sesión iniciada sobre las rutas del batch (hoy no hay test runner de frontend — ver Gaps · P2-06).

---

## 9. Movimientos de alto riesgo

| # | Movimiento | Riesgo | Mitigación |
|---|---|---|---|
| R1 | `.status-badge*` de `orders.css` → `workspace.css` | 7 módulos dependen de esas reglas; si `orders.css` deja de cargarse globalmente antes que el resto, los badges pierden estilo | Mover las reglas **antes** de mover `orders.css` (BATCH 1 vs 2) y verificar el CSS construido |
| R2 | `.progress-cell`/`.progress-track` de `production-order.css` → `workspace.css` | `ProgressBar` (Orders) hoy depende del CSS de Producción sin saberlo | Igual que R1; después `production-order.css` puede moverse sin arrastrar Orders |
| R3 | Orden de imports de CSS en `main.tsx` | La cascada actual es tokens → global → workspace → feature; invertirla altera especificidades empatadas | Mantener el CSS global en `main.tsx` y el de feature importado desde su página; no introducir `@import` |
| R4 | Split de `types/api.ts` | `OrderSummary extends OrderListItem` y `ProductionTrackingData` incrusta `ProductionOrderListItem`: separar mal crea imports circulares | Herencias se quedan dentro de su feature; solo `OrderDates`/`PageMeta` suben a `shared` |
| R5 | Merge `production.ts` + `productionTracking.ts` | Nombres de export duplicados o colisión de tipos | Merge con revisión de exports, sin renombrar funciones |
| R6 | Mover `session.tsx` | 3 páginas + `App.tsx` lo consumen; un import roto deja `useCan` siempre `false` (acciones ocultas, sin error visible) | Verificar manualmente que Almacén muestra el selector de estado con `warehouse.movements.create` |
| R7 | Referencia `url('/static/images/tsm_core_logo.png')` en el CSS del shell | Si `global.css` se mueve de carpeta la URL absoluta sigue válida, pero un `@import` relativo no | Mantener la URL absoluta; no convertirla en asset de Vite en esta migración |

---

## 10. Primera misión de implementación

> **MISSION ARCH-F1 — Frontend foundation (`app/` + `shared/`)**
> Ejecutar **BATCH 0 y BATCH 1** de este documento y nada más.
> Mover con `git mv` (preserva historia), actualizar únicamente rutas de import y no modificar ninguna línea de lógica, JSX ni selector CSS.
> Extraer `.status-badge*` y `.progress-cell`/`.progress-track` a `workspace.css` conservando su orden relativo; fusionar `base.css` + `app.css` en `global.css` respetando el orden actual.
> Dividir `types/api.ts` según el §3 sin renombrar ningún tipo.
> Prohibido: mover páginas de feature, borrar archivos, renombrar componentes, tocar backend, `git reset`, staging o commit.
> Validación: los cuatro comandos del §8 más la comparación del CSS construido (§8.2) y el canario de contratos (§8.3).
> Entregable: reporte corto con archivos movidos, rutas de import tocadas y diff del CSS construido.
