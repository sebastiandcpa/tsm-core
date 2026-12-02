# 01 — Arquitectura general

## Alcance verificado

- **Commit auditado:** `01a12bce` («build: reportlab también en pyproject.toml»), en la rama local `codex/produccion-release`, publicado en `origin/redesign/erp-plant-ui`.
- **Producción ejecuta exactamente este commit.** El digest del Container App (`sha256:4f894e8e1263…`) coincide con el del run 46805679536 de este commit, y `last-modified` del `index.html` en producción coincide con la hora del build.
- `main` (`4eaf81ec`, 28/08/2026) es una base Flask/Jinja anterior al sistema actual y **no** se auditó como producto (ver TSM-OPS-006).

## Tecnologías y versiones (leídas de manifiestos y lockfiles)

| Capa | Tecnología | Versión |
|---|---|---|
| Backend | Python / Flask / Werkzeug | 3.12 / 3.1.3 / 3.1.9 |
| ORM y migraciones | SQLAlchemy / Flask-SQLAlchemy / Alembic (Flask-Migrate) | 2.0.54 / 3.1.1 / 4.0.7 |
| Sesión y seguridad | Flask-Login / Flask-WTF / Flask-Limiter | 0.6.3 / 1.2.1 / 3.8.0 |
| Base de datos | PostgreSQL (Azure Flexible Server) | 16 |
| Servidor | gunicorn (1 proceso, 8 hilos) | 26.0.0 |
| Documentos | openpyxl / pypdf / reportlab / Pillow | 3.1.5 / 6.21.4 / 4.4.4 / 13.0.0 |
| Integraciones | Google Drive API (cuenta de servicio) | google-api-python-client 2.128.0 |
| Frontend | React / React Router / TypeScript / Vite | 19.2 / 7.18.7 / 7.0 / 8.2 |
| Pruebas | pytest / vitest + Testing Library | 9.0.3 / 5.0 |
| Contenedor | node:24-slim (build), python:3.12-slim (runtime) | por etiqueta |
| Infraestructura | Azure Container Apps (Consumption, Chile Central), ACR Basic | — |

## Tamaño

| Área | Archivos | Líneas |
|---|---|---|
| backend/controllers | 26 | 14.219 |
| backend/services | 71 | 22.525 |
| backend/models + utils + read_models | 44 | 11.617 |
| backend/migrations | 106 revisiones | 10.638 |
| backend/tests | 150 | 35.502 |
| frontend/src (código) | ≈340 | 41.729 TS/TSX + 19.694 CSS |
| frontend/src (pruebas) | 105 | 18.627 |

## Diagrama de componentes

```mermaid
flowchart LR
  subgraph Clientes
    B[Navegador escritorio / celular de planta]
    G[Invitado con enlace de OT]
    T[Terminal Hikvision / agente de asistencia]
  end
  subgraph Azure["Azure Container Apps · 1 réplica · 0,75 vCPU"]
    direction TB
    W[gunicorn · Flask app.py]
    SPA[frontend/dist servido por Flask]
    API["/api/v1 + blueprints heredados /api/produccion, /api/seguimiento, /reporte"]
    Q[Hilo consumidor de cola de fotos]
    C[(Cachés en memoria del proceso)]
    W --> SPA
    W --> API
    API --> C
    W --> Q
  end
  PG[(PostgreSQL 16 · Flexible Server · sin HA · PITR 7 días)]
  GD[(Google Drive · fotos y documentos)]
  B -- HTTPS cookie de sesión --> W
  G -- token de invitación + nombre --> W
  T -- token de dispositivo --> W
  API --> PG
  API --> GD
  Q --> GD
```

## Flujo de datos de una mutación

```mermaid
sequenceDiagram
  participant U as SPA
  participant F as Flask (before_request)
  participant C as Controlador
  participant S as Servicio de dominio
  participant DB as PostgreSQL
  U->>F: POST JSON + cookie + X-CSRFToken
  F->>F: límite de tamaño, verificación Origin/Referer, JSON objeto
  F->>C: login_required + permiso
  C->>S: validación y reglas
  S->>DB: SELECT … FOR UPDATE (orden de bloqueos documentado)
  S->>DB: escritura + auditoría + clave de idempotencia
  DB-->>C: commit
  C-->>U: 200 con versión, o 409 con current_version
```

## Evaluación

**Fortalezas verificadas**

- Monolito modular apropiado al tamaño del negocio: una planta y unos 10 usuarios. Capas `controllers → services/read_models → models` reconocibles. No se recomienda partirlo en microservicios.
- Un único frontend (React) y una frontera `/api/v1` versionada con contrato de errores JSON uniforme (`backend/app.py:514-560`).
- Las decisiones operativas están documentadas: orden de bloqueos, cachés por proceso y límites de escalado (`docs/operations/CONCURRENCY.md`).
- `schema_capabilities` permite que el código funcione degradado ante una base atrasada, y `/health/ready` rechaza un esquema incompatible.

**Debilidades**

- **Doble superficie de API.** Conviven `/api/v1` y los blueprints heredados (`/api/produccion`, `/api/seguimiento`, `/catalogo-ot`, `/reporte/api`). Todas las fallas de autorización encontradas (TSM-SEC-001/002/005) están en la superficie heredada.
- **Controladores de 2.500–3.000 líneas** con funciones de complejidad 85–99 (TSM-CODE-001). Son violaciones claras de SRP en los puntos más críticos: importación de Excel, reporte fotográfico y registro de avance.
- **Acoplamiento circular por importaciones locales.** Por ejemplo, `services/packing_source_service.py` importa `controllers.produccion_controller` dentro de una función, y `utils/auth.py` importa `utils.production_schema` para evitar un ciclo. Funciona, pero indica dependencias de servicio hacia controlador.
- **Estado en memoria del proceso** (7 cachés y el rate limit). Es correcto con un proceso, pero impide el escalado horizontal (TSM-OPS-007).
- **Puntos únicos de fallo:** una réplica, PostgreSQL sin HA, Google Drive como único almacén de archivos y una sola persona con capacidad de desplegar y migrar (TSM-OPS-003/004).

**Incorporación de módulos nuevos.** El patrón `register_*_routes(api_v1_bp)` más un permiso en `rbac_catalog.py` más una entrada en `MODULE_CATALOG` permite añadir módulos sin tocar los existentes. Falta la prueba de matriz de autorización (TSM-QA-001) para que un módulo nuevo no nazca abierto.

**Sobreingeniería.** No se detecta sobreingeniería relevante en la arquitectura de ejecución. Sí hay exceso en el repositorio: 1.317 archivos de revisión de diseño, 399 archivos de skills de agentes, previews HTML y un perfil de navegador (TSM-REPO-001).

## Puntuación: 74/100

Monolito bien elegido, documentado y probado. Restan puntos la doble superficie de API, los controladores gigantes y los puntos únicos de fallo.
