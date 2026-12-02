# 07 — Infraestructura, DevOps y observabilidad

## Estado real verificado (lectura de Azure con valores secretos omitidos)

| Elemento | Valor |
|---|---|
| Suscripción | **«Azure for Students»** (TSM-OPS-001) |
| Servicio | Azure Container Apps `tsm-core-stg`, perfil Consumption, Chile Central |
| Imagen | `tsmcoreac2026.azurecr.io/tsm-core@sha256:4f894e8e1263…`, igual al build del commit auditado |
| Escala | `minReplicas=1`, `maxReplicas=1`; modo de revisiones Single |
| Recursos | 0,75 vCPU, 1,5 GiB, 4 GiB efímeros |
| Sondas | Liveness y Startup en `/health/live`; Readiness en `/health/ready` (comprueba BD y revisión de esquema) |
| Ingress | Externo, HTTPS (`allowInsecure=false`), **sin restricción de IP** |
| Secretos | `secret-key`, `database-url` y `google-credentials` como `secretRef` (no en texto plano) |
| Identidad | SystemAssigned; registro ACR propio |
| Variables relevantes | `APP_ENV=production`, `AUTO_REPAIR_PRODUCTION_SCHEMA=False`, `CHECK_DATABASE_ON_STARTUP=True`, `WEB_CONCURRENCY=1`, `MAX_CONTENT_MB=50` |
| DNS | Cloudflare solo DNS (nube gris); certificados gestionados por Azure |
| Alertas de métricas en el grupo de recursos | **Ninguna** (`az monitor metrics alert list` vacío) (TSM-OPS-005) |
| Plantilla `infra/azure/main.bicep` | Declara «TEMPLATE, NOT DEPLOYED» y no describe el despliegue real (TSM-DOC-001) |

## Contenedor (`Dockerfile`)

**Bien:**
- Build en dos etapas e instalación con `-c constraints.txt` (las 73 versiones fijadas).
- `pip` desinstalado en la imagen final, usuario no root `tsmcore` y `HEALTHCHECK`.
- gunicorn con `--max-requests 5000` más jitter, timeouts explícitos y `--no-control-socket`.
- `.dockerignore` excluye `.env*`, credenciales, pruebas, `output/` y `.impeccable`.

**Mejorable:** imágenes base por etiqueta, sin digest (TSM-SEC-008).

## CI/CD

```mermaid
flowchart LR
  P[push a origin/redesign/erp-plant-ui] --> V[ci.yml: frontend<br/>typecheck · 966 pruebas · build · npm audit]
  V --> T[4 shards pytest en PostgreSQL 16<br/>pip-audit · manifiestos · compileall<br/>migración vacía + upgrade desde revisión de prod]
  T --> D[docker build de verificación]
  D --> B[build y push al ACR<br/>tags sha-COMMIT y v1 · registro de digest]
  B -. manual desde PC .-> M[flask db upgrade con credencial de propietario]
  B -. manual .-> U[az containerapp update --image @digest]
```

| Aspecto | Estado |
|---|---|
| Puertas de calidad antes de publicar | **Fuertes**: no se publica imagen sin frontend, backend en PostgreSQL, migraciones probadas y docker verde |
| Último run (46805679536, commit auditado) | **Verde**: frontend 105 archivos / 966 pruebas; backend 572 + 430 + 565 + 428 = **1.995 aprobadas, 1 omitida** |
| Trazabilidad | Etiqueta `sha-<commit>` y `image-record.json` con digest, revisión de esquema y run de evidencia (90 días) |
| Despliegue | **Manual** por digest; `deploy-azure.yml` es un esqueleto sin secretos (TSM-OPS-004) |
| Migraciones durante el despliegue | **Manuales** desde el PC del dueño; el contenedor no migra al arrancar (correcto) pero no hay paso automatizado (TSM-OPS-004) |
| Rollback | Por digest anterior; documentado en el esqueleto y en IMAGE_RELEASES.md; un rollback de esquema con migraciones con pérdida depende del respaldo (TSM-DB-003) |
| Entornos | Local, Docker local (`tsm-core-lab`) y producción. **Sin staging.** |
| Rama de publicación | `redesign/erp-plant-ui`, no `main` (TSM-OPS-006) |
| Credenciales del pipeline | ACR por usuario y contraseña (TSM-SEC-007) |
| Dependabot | Configurado, pero sus PR apuntan a `main`, que no es el código vivo |

## Observabilidad

| Capacidad | Estado |
|---|---|
| Logs estructurados JSON con `request_id` | Sí (`utils/logging_config.py`); el SPA muestra el `request_id` al usuario en los errores |
| Redacción de datos sensibles | Sí (excepciones sin valores de formulario; `<token>` redactado) |
| Auditoría de acciones de negocio | Sí (`services/audit_trail.py`, historial por OT, eventos de seguridad) |
| Métricas y APM | No (sin Application Insights ni OpenTelemetry) |
| Alertas | **No** (TSM-OPS-005) |
| Monitoreo externo de disponibilidad | No verificado; nada en el repositorio |
| Retención de logs | La de Log Analytics del entorno; **N/E** |
| Protección contra manipulación de registros | Los registros de auditoría viven en la misma BD que administra el rol de la aplicación; sin almacenamiento WORM (P4, aceptable a esta escala) |

**¿Se puede encontrar rápido el origen de un fallo?** Sí, *si alguien avisa*: el `request_id` visible al usuario permite ubicar la traza en los logs. No hay forma de enterarse proactivamente.

## Costos (ESTIMADO, no verificado en facturación)

Un Container App de 0,75 vCPU siempre activo, un PostgreSQL Flexible Server pequeño y un ACR Basic pueden cubrirse hoy con el crédito estudiantil. La migración a una suscripción de pago (TSM-OPS-001) tendrá costo mensual propio, que debe presupuestarse con alertas de gasto (`docs/operations/CLOUD_COST_GUARDS.md`).

## ¿Se puede desplegar de forma segura, reproducible y confiable?

- **Seguro:** sí en cuanto a la imagen (digest, no root, secretos por referencia).
- **Reproducible:** parcialmente (dependencias fijadas, imágenes base no fijadas, build del frontend no idéntico byte a byte entre sistemas).
- **Confiable:** no del todo (manual, sin staging, sin alertas y dependiente de una persona y de una suscripción académica).

## Puntuaciones

- **Infraestructura: 55/100.** Contenedor y pipeline de verificación de muy buen nivel. Penaliza la suscripción académica, la réplica única sin alertas, el despliegue y las migraciones manuales y la falta de staging.
- **Observabilidad: 55/100.** Logs y auditoría buenos; sin alertas ni métricas.
