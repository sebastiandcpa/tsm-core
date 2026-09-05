# TSM Core — Arquitectura de componentes

> **Corrección (re-auditado contra código):** la versión original de este
> documento marcaba "Flask + Jinja" como CURRENT y "React + `/api/v1`" como
> FUTURE. El React-only cutover ya ocurrió: `backend/templates/` no existe,
> ningún controlador llama `render_template`, y React es el único frontend
> visible. Las dos etiquetas se intercambiaron abajo para reflejar el código
> actual; ningún nodo ni relación se inventó.

## Propósito

Distinguir la arquitectura que ejecuta hoy el producto de la dirección tecnológica futura.

## Alcance y leyenda

El primer diagrama es CURRENT (verificado: `backend/app.py`, ausencia de `backend/templates/`,
`frontend/src/app/router/AppRoutes.tsx`). El segundo es HISTORICAL — la arquitectura Jinja que
existía antes del cutover — conservado como evidencia, no como estado presente. Azure sigue
siendo únicamente un objetivo de despliegue futuro (ver
[DEPLOYMENT_ARCHITECTURE.md](../architecture/DEPLOYMENT_ARCHITECTURE.md)).

## Arquitectura actual

```mermaid
flowchart LR
    REACT[React + TypeScript + Vite SPA] --> API[/api/v1 JSON]
    API --> REST[Flask controllers]
    REST --> SERVICES[Application and domain services]
    SERVICES --> ORM[SQLAlchemy models]
    ORM --> PG[(PostgreSQL)]
    REST --> LEGACY[Legacy JSON endpoints /api/produccion, /api/mes]
    LEGACY --> SERVICES
    REST -. photos and documents .-> DRIVE[Google Drive integration]
    WN[WhiteNoise] -. serves frontend/dist/assets .-> REACT

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class REACT,API,REST,SERVICES,ORM,PG,LEGACY,DRIVE,WN current;
```

Google Drive es infraestructura actual para capacidades documentales específicas; no pertenece al
núcleo del modelo de dominio y debe quedar detrás de una abstracción de almacenamiento (ver
Operating Model §18). Los endpoints "legacy" (`/api/produccion/*`, `/api/mes/*`) siguen registrados
y siguen siendo Flask real, pero ya no tienen ningún consumidor Jinja — solo React `/api/v1`
sirve la UI actual; ver [IMPLEMENTATION_GAPS.md](../architecture/TSM_CORE_IMPLEMENTATION_GAPS.md) P2-02.

## Arquitectura histórica (pre-cutover, retirada)

```mermaid
flowchart LR
    B[Browser] --> WEB[Flask + Jinja templates + JavaScript]
    WEB --> CTRL[Controllers / routes]
    CTRL --> APP[Domain and application services]
    APP --> ORM[SQLAlchemy models]
    ORM --> PG[(PostgreSQL)]

    classDef retired fill:#f8fafc,stroke:#94a3b8,stroke-dasharray:5 4,color:#64748b;
    class B,WEB,CTRL,APP,ORM,PG retired;
```

## Regla de evolución

React no debe replicar fórmulas ni reglas de estado. `/api/v1` consumirá servicios centrales, incluida la única fórmula de progreso aprobada.
