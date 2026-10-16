# Validación previa a publicación: Tareo y Fotografías

Fecha: 16 de octubre de 2026, America/Lima.

El producto validado parte de `5e6d36db8af13a7782040d7979df6a502666bbbc`. Esta revisión añade únicamente la corrección de una prueba de asistencia y este registro; conserva el código de aplicación, las dependencias, el esquema y la infraestructura de ese commit.

## Resultado

La imagen Linux/amd64 se construyó desde una copia limpia del commit y pasó arranque de producción, migraciones y pruebas de los servicios afectados. Azure y ACR están disponibles. No se ha hecho push, publicación en ACR ni despliegue.

| Comprobación | Evidencia |
| --- | --- |
| Frontend completo en Linux/Node 24 | 866 de 867 casos pasaron; el único fallo fue la prueba de quincena corregida en esta revisión |
| Prueba de quincena corregida en Linux | 1 caso aprobado, con las mismas comprobaciones de fechas, grupo y descarga |
| Frontend completo en Windows/Node 26 | 864 de 867 casos pasaron inicialmente; dos casos de reportes y el de quincena fallaron |
| Repetición de ambos archivos afectados en Windows | 23 de 23 casos aprobados; los 22 de reportes también pasaron en la suite completa de Linux |
| Backend en la imagen Docker y PostgreSQL 16 | 147 de 147 casos aprobados en 14 archivos de tareo, fotografías, almacenamiento, Drive simulado, cola y salud |
| Migraciones desde base vacía | Última revisión `20261014_0095` |
| Esquema realmente migrado | 102 tablas y 51 lecturas de API verificadas |
| Contenedor de producción | `healthy`, UID 100, consumidor de fotografías iniciado |
| HTTP dentro del contenedor | `/health/live`, `/health`, `/labor` y `/labor/photos`: 200; esquema `current` |
| Recursos de ambos módulos | Archivos de producción presentes y servidos correctamente |
| Docker Compose | Configuración válida |
| Bicep | Compila; conserva un aviso preexistente del valor `memory://` del parámetro seguro `rateLimitStorageUri` |
| Auditoría Python | Sin vulnerabilidades conocidas, tanto requirements resueltos como constraints según CI |
| Auditoría npm | Sin altas/críticas; 2 entradas moderadas en ExcelJS/uuid |

Los 867 casos distintos del frontend quedaron comprobados mediante la suite completa y la repetición dirigida; no se afirma que una única ejecución completa terminara en verde después de la corrección. La prueba de asistencia usaba `fireEvent.change` sobre el control personalizado, por lo que no seleccionaba 1Q cuando el día actual pertenecía a 2Q. Ahora pulsa el combobox y su opción real. No se cambiaron expectativas ni límites de tiempo. No se alteró la lógica de asistencia.

La batería de backend es dirigida, no la matriz completa del repositorio. Antes de publicar, el workflow vigente ejecutará la matriz PostgreSQL completa, frontend, auditorías, búsqueda de secretos y ensayo Docker sobre el commit enviado. No se reutiliza como evidencia remota un run de otro commit.

## Azure y reversión

La revisión preparada es `tsm-core-stg--rbe66637` en `tsm-core-stg`, grupo `rg-tsm-core-stg`. Aprovisionamiento y ACR: `Succeeded`. Los endpoints de salud Azure respondieron 200, con base disponible y esquema `current`.

Imagen anterior registrada para rollback:

`tsmcoreac2026.azurecr.io/tsm-core@sha256:daacd72cdd43c752cb2ea1e75698bf488d54e6ac0afb0aac057f2f7f772c0bbd`

La nueva interfaz no añade migraciones. La publicación debe seguir [IMAGE_RELEASES.md](IMAGE_RELEASES.md): imagen asociada al commit y despliegue por digest, conservando la referencia anterior.

## Alcance y límites

Las escrituras de validación se realizaron sólo en PostgreSQL local desechable. Se retiraron los contenedores web/base creados para el ensayo y su volumen temporal; no se modificaron los datos ni los recursos Azure. La imagen candidata local se conserva para revisión.

La revisión visual actual de móvil/tablet sigue pendiente por el control del navegador desactivado. Estas pruebas no sustituyen esa inspección ni acreditan Drive real. Los logs y resultados completos permanecen en `output/release-5e6d36d-validation/`, fuera del commit.
