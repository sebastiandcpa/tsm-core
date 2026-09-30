# Despliegue pendiente de MES y presencia — 30/09/2026

Repositorio local: `C:\Users\Usuario\Desktop\tsm-core-repo`.
Rama: `redesign/erp-plant-ui`. Los cambios de esta etapa siguen locales, sin commit ni publicación.

## Estado y alcance

- Azure ya recibió Comercial en `0554858`, imagen `tsmcoreac2026.azurecr.io/tsm-core:0554858`, aplicación `tsm-core-stg`. Ese despliegue no incluye este MES.
- Pendiente: tramos de tareo, galería de fotografías por mes/día, identificación y envío por lote, fechas reales de fabricación y sugerencias de trabajadores por packing list. Las horas pertenecen al tareo y la selección del packing list sigue siendo explícita.
- Se integraron localmente los cinco archivos de presencia de `d52bbe4`, preservando la interfaz actual. No se necesita volver a aplicar ese parche en esta copia.
- Se corrigieron la expectativa de notificaciones de Comercial y su contrato, manteniendo el acceso restringido al tareo.
- Validaciones recientes: 40 pruebas de interfaz MES, 18 de presencia/AppShell y 66 de servidor de presencia/notificaciones aprobadas; compilación frontend correcta. Son comprobaciones dirigidas, no una nueva ejecución de toda la suite.
- El diseño fue revisado en escritorio y móvil. El botón Volver a fotografías tiene borde y queda a la derecha en escritorio.

## Migraciones

Cadena exacta: `20260929_0075 → 20260930_0078 → 20260930_0076 → 20260930_0077 → 20260930_0079`.

Azure quedó en `20260930_0078`. Para esta entrega faltan:

1. `backend/migrations/versions/20260930_0076_production_labor_intervals.py`.
2. `backend/migrations/versions/20260930_0077_photo_inbox.py`.
3. `backend/migrations/versions/20260930_0079_photo_daily_batches.py`.

Presencia y fechas de fabricación utilizan las estructuras existentes; no agregan otra migración en esta etapa. Alembic aplica las tres pendientes en el orden de dependencias, aunque sus números no estén ordenados.

## Secuencia para retomar

1. Revisar y crear el commit de los archivos de aplicación, migraciones, pruebas y documentación de esta etapa; conservar trabajos ajenos. Enviar la rama a GitHub. No basta con descargar la rama: esta entrega aún está en la copia local.
2. Construir una imagen desde ese commit y subirla al registro existente.
3. Guardar un respaldo de la base de destino y verificar su revisión actual.
4. Ejecutar las migraciones con la imagen nueva y la configuración de la base Azure.
5. Actualizar la aplicación existente para usar esa misma imagen.
6. Verificar salud, revisión de base `20260930_0079`, permisos de Comercial y flujo MES con una OT de prueba controlada. El movimiento de fotos debe usar el Drive y la carpeta raíz configurados para la instalación real.

Comandos PowerShell, desde la raíz del repositorio y después de crear el commit:

```powershell
$mesTag = git rev-parse --short HEAD
$mesImage = "tsmcoreac2026.azurecr.io/tsm-core:$mesTag"
az acr login --name tsmcoreac2026
docker build -t $mesImage .
docker push $mesImage
```

Usar un archivo local de configuración del contenedor que apunte a la base Azure correcta, con sus credenciales existentes y `FLASK_APP=app.py`. El ejemplo siguiente espera `.env.deploy`; no incluye ni crea credenciales. `MIGRATIONS_DATABASE_URL` permite usar la conexión directa de migraciones.

```powershell
docker run --rm --env-file .env.deploy --workdir /app/backend $mesImage python -m flask db current
docker run --rm --env-file .env.deploy --workdir /app/backend $mesImage python -m flask db upgrade 20260930_0079
docker run --rm --env-file .env.deploy --workdir /app/backend $mesImage python -m flask db current
```

Consultar el grupo real antes de actualizar la aplicación, usando la cuenta y suscripción Azure del despliegue existente:

```powershell
$mesResourceGroup = az containerapp list --query "[?name=='tsm-core-stg'].resourceGroup | [0]" -o tsv
if (-not $mesResourceGroup) { throw 'No se encontró tsm-core-stg en la suscripción actual.' }
az containerapp update --name tsm-core-stg --resource-group $mesResourceGroup --image $mesImage
```

Comprobar `https://app.tsmcore.com/health/live` y `https://app.tsmcore.com/health`, la revisión activa y su tráfico. No publicar la imagen anterior pensando que contiene los cambios locales.

Dockerfile: `Dockerfile` en la raíz. El proceso de arranque no ejecuta migraciones automáticamente.
Antecedente del despliegue real de Comercial: `docs/COMERCIAL_SIN_TAREO.md`.
