# TSM Core — Arquitectura de componentes

## Propósito

Distinguir la arquitectura que ejecuta hoy el producto de la dirección tecnológica futura.

## Alcance y leyenda

El primer diagrama es CURRENT. El segundo es FUTURE y no debe interpretarse como desplegado. Azure es únicamente un objetivo de despliegue futuro.

## Arquitectura actual

```mermaid
flowchart LR
    B[Browser] --> WEB[Flask + Jinja + JavaScript]
    WEB --> CTRL[Controllers / routes]
    CTRL --> APP[Domain and application services]
    APP --> ORM[SQLAlchemy models]
    ORM --> PG[(PostgreSQL)]
    CTRL --> LEGACY[Legacy compatibility paths]
    LEGACY --> ORM
    CTRL -. archivos y fotografías .-> DRIVE[Google Drive integration]

    classDef current fill:#eaf2ff,stroke:#2563eb,color:#0f172a;
    class B,WEB,CTRL,APP,ORM,PG,LEGACY,DRIVE current;
```

Google Drive es infraestructura actual para capacidades documentales específicas; no pertenece al núcleo del modelo de dominio y debe quedar detrás de una abstracción de almacenamiento.

## Arquitectura futura

```mermaid
flowchart LR
    REACT[React + TypeScript + Vite] --> API[/api/v1]
    API --> REST[Flask REST]
    REST --> SERVICES[Application and domain services]
    SERVICES --> ORM[SQLAlchemy]
    ORM --> PG[(PostgreSQL)]
    AZURE[[Azure deployment target]] -. hospeda en el futuro .-> REACT
    AZURE -. hospeda en el futuro .-> REST
    AZURE -. PostgreSQL administrado futuro .-> PG

    classDef future fill:#f8fafc,stroke:#64748b,stroke-dasharray:5 4,color:#334155;
    class REACT,API,REST,SERVICES,ORM,PG,AZURE future;
```

## Regla de evolución

React no debe replicar fórmulas ni reglas de estado. `/api/v1` consumirá servicios centrales, incluida la única fórmula de progreso aprobada.
