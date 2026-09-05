# Frontend Components — TSM Core

> Status: CURRENT · Verified: 2026-09-04. Narrative:
> [`../architecture/FRONTEND_ARCHITECTURE.md`](../architecture/FRONTEND_ARCHITECTURE.md).

```mermaid
flowchart TB
    subgraph APP[app/]
      SHELL[AppShell — header/nav]
      ROUTES[AppRoutes]
      FIXTURE[contracts.fixture.ts\ntype canary]
    end

    subgraph FEATURES[features/]
      AUTH[auth]
      DASH[dashboard]
      ORD[orders]
      PROD[production]
      WH[warehouse]
      RPT[reports]
      USR[users]
      PROF[profile]
    end

    subgraph SHARED[shared/]
      API[api/client.ts]
      SESSION[session — useCan, useSession]
      UI[ui — Icon, StatusBadge,\nProgressBar, processIdentity, PageState]
    end

    ROUTES --> AUTH & DASH & ORD & PROD & WH & RPT & USR & PROF
    SHELL --> SESSION
    AUTH & DASH & ORD & PROD & WH & RPT & USR & PROF --> API
    AUTH & DASH & ORD & PROD & WH & RPT & USR & PROF --> SESSION
    AUTH & DASH & ORD & PROD & WH & RPT & USR & PROF --> UI
    PROD -. sanctioned barrel import .-> RPT
    FIXTURE -. type-checks against .-> ORD
    FIXTURE -. type-checks against .-> PROD
    FIXTURE -. type-checks against .-> DASH
    FIXTURE -. type-checks against .-> WH
    FIXTURE -. type-checks against .-> RPT
    FIXTURE -. type-checks against .-> USR

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class SHELL,ROUTES,FIXTURE,AUTH,DASH,ORD,PROD,WH,RPT,USR,PROF,API,SESSION,UI current;
```

`shared/` never imports from `features/` — the only arrow direction shown
above from `shared` outward is features consuming it. The one
`feature → feature` edge (`production → reports`, for the photo report
dialog) is the single sanctioned exception documented in
[`FRONTEND_STRUCTURE_MIGRATION.md`](../architecture/FRONTEND_STRUCTURE_MIGRATION.md) §6.
