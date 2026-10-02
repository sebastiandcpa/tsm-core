# Imágenes publicadas: de dónde salen y cómo se despliegan

Vigente desde el 2 de octubre de 2026 (auditoría de sostenibilidad, A02).

## Qué cambia

`build-azure-staging.yml` ya no publica directamente. Primero llama a `ci.yml`
sobre el mismo commit: suite frontend, tipos, build, suite backend en
PostgreSQL, migraciones desde una base vacía, actualización desde la revisión
de producción con datos sembrados, verificación del esquema migrado,
`pip-audit`, `npm audit`, búsqueda de secretos y arranque del contenedor. Si
algo falla, no se publica ninguna imagen.

Para corregir únicamente la preparación del CI, un despacho manual puede
indicar `validated_run`. Se exige una ejecución de menos de 24 horas con el
frontend y los cuatro grupos PostgreSQL aprobados, y Git comprueba que desde
ella sólo cambiaron los workflows y los registros de esta validación. Deben
ser idénticos todos los archivos de aplicación, pruebas, dependencias y
Dockerfile. Se reutilizan esas suites ya aprobadas; Docker se reconstruye,
migra la base desechable y verifica arranque, health y consumidor de fotos.
El registro de imagen y las etiquetas OCI incluyen ambas ejecuciones. Un
push ordinario sigue ejecutando todas las suites.

La base Docker de prueba es local y no ofrece TLS: sólo ese contenedor recibe
`DB_SSLMODE=disable`. La imagen y el despliegue Azure mantienen su configuración
por omisión y los secretos existentes.

Cada imagen publicada lleva:

| Dato | Dónde |
| --- | --- |
| Etiqueta permanente `sha-<commit>` | Registro `tsmcoreac2026.azurecr.io/tsm-core` |
| Etiqueta `v1` (se mueve en cada push) | Sólo por compatibilidad con el procedimiento anterior |
| Digest `sha256:…` | Resumen del run y `image-record.json` (artefacto, 90 días) |
| Commit, revisión de esquema esperada, run de verificación | Etiquetas OCI de la imagen y el mismo registro |

## Desplegar

Siempre por digest, nunca por etiqueta. `v1` puede moverse entre que se elige y
que se despliega, y `az containerapp revision restart` no baja una imagen nueva
(el contenedor está anclado a un digest).

1. Abrir el run del commit en Actions → resumen «Imagen publicada».
2. Copiar la fila «Desplegar (inmutable)»: `tsmcoreac2026.azurecr.io/tsm-core@sha256:…`.
3. Anotar la imagen activa antes de cambiarla (es el rollback):
   `az containerapp show -n tsm-core-stg -g rg-tsm-core-stg --query "properties.template.containers[0].image" -o tsv`
4. Si la revisión de esquema esperada es más nueva que la de la base, migrar
   primero (respaldo previo, `flask db upgrade` con la misma imagen) y sólo
   después actualizar la aplicación.
5. `az containerapp update -n tsm-core-stg -g rg-tsm-core-stg --image <referencia por digest>`.
6. Verificar `https://app.tsmcore.com/health`: debe responder `"schema": "current"`
   (o `"behind"` si se desplegó antes de migrar a propósito). `"incompatible"`
   con 503 significa que la base está por debajo del mínimo que soporta el
   código; Azure mantiene la revisión anterior sirviendo.

El workflow manual `deploy-azure.yml` exige ya una referencia por digest y
escribe en su resumen la imagen anterior.

## Rollback

Repetir el paso 5 con la imagen anotada en el paso 3. Las migraciones son
aditivas: una imagen anterior sobre una base más nueva responde
`"schema": "ahead"` y sigue lista. No se revierten migraciones como parte de un
rollback.

## Limpieza del registro (pendiente de decisión)

El plan Basic incluye 10 GB. Las etiquetas `sha-*` se acumulan y cada push que
mueve `v1` deja el manifiesto anterior sin etiqueta. Política propuesta, a
ejecutar sólo con autorización:

```bash
az acr run --registry tsmcoreac2026 --cmd "acr purge --filter 'tsm-core:sha-.*' --ago 60d --keep 20 --untagged" /dev/null
```

Conserva siempre las 20 imágenes más recientes y la que esté desplegada debe
estar entre ellas; antes de ejecutarla, confirmar el digest activo.

## Lo que no está verificado

- Ninguno de estos workflows se ha ejecutado todavía en GitHub con estos
  cambios: se validó su sintaxis y cada paso localmente, no el run remoto.
- Los secretos `ACR_USERNAME` y `ACR_PASSWORD` siguen siendo los existentes.
