# Despliegue real de TSM Core

**Vigente. Verificado el 01/12/2026** leyendo Azure, sin valores secretos
(auditoría `docs/auditoria-2026-12-01/07_INFRAESTRUCTURA_Y_DEVOPS.md`).
Esta página manda sobre cualquier otro documento que describa un despliegue
«futuro» o «no realizado».

## Qué corre hoy

| Elemento | Valor |
|---|---|
| Sitio | `tsmcore.com`, en producción y abierto a Internet (HTTPS) |
| Suscripción | «Azure for Students» (riesgo TSM-OPS-001: hay que migrar a una suscripción de la empresa) |
| Aplicación | Azure Container Apps `tsm-core-stg` (grupo `rg-tsm-core-stg`, Chile Central, perfil Consumption). El nombre dice «stg» por historia, pero **es producción** |
| Escala | 1 réplica fija (`min=max=1`), 1 worker de gunicorn con 8 hilos, 0,75 vCPU y 1,5 GiB |
| Imagen | `tsmcoreac2026.azurecr.io/tsm-core@sha256:…`, desplegada **por digest** |
| Base de datos | Azure Database for PostgreSQL Flexible Server 16 (`tsm-core-pg-2026`), respaldo PITR de 7 días, sin HA ni geo-redundancia |
| Archivos | Google Drive (fotos y documentos); la base sólo guarda el `drive_file_id` |
| Sondas | Liveness y Startup en `/health/live`; Readiness en `/health/ready` |
| Secretos | `secret-key`, `database-url` y `google-credentials` como `secretRef` |
| DNS | Cloudflare sólo DNS; certificado gestionado por Azure |
| Alertas | Ninguna configurada (TSM-OPS-005) |

## Cómo se publica

1. Push a `redesign/erp-plant-ui` (esta rama, **no** `main`, es la que se
   publica: TSM-OPS-006).
2. `ci.yml` (frontend, 4 shards de pytest sobre PostgreSQL, migraciones,
   contenedor) y `build-azure-staging.yml` construyen y suben la imagen al
   ACR con la etiqueta `sha-<commit>` y dejan `image-record.json` (y desde
   el 02/12/2026 el SBOM) como artefacto del run.
3. **Manual:** respaldo y `flask db upgrade` desde el PC del dueño, si el
   commit trae migraciones ([DATABASE_MIGRATIONS.md](DATABASE_MIGRATIONS.md)).
4. **Manual:** `az containerapp update --image <imagen>@<digest>`. `revision
   restart` no descarga una imagen nueva; hay que actualizar el digest
   ([IMAGE_RELEASES.md](IMAGE_RELEASES.md)).

`deploy-azure.yml` es todavía un esqueleto sin secretos (TSM-OPS-004).

## Lo que **no** describe el despliegue real

- `infra/azure/main.bicep` es una plantilla de diseño que nunca se ejecutó;
  los recursos de arriba se crearon a mano.
- [AZURE_CONTAINER_APPS.md](AZURE_CONTAINER_APPS.md) y
  [CLOUD_READINESS_GAPS.md](CLOUD_READINESS_GAPS.md) son el diseño y las
  brechas previos a la puesta en producción; conservan su fecha.
