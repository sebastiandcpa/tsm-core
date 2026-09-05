# Backup y restauración de PostgreSQL

## Antes de una migración

1. Identifique la base y confirme que la URL no apunte a un entorno equivocado.
2. Genere un backup en formato custom:

   ```bash
   pg_dump --format=custom --no-owner --no-acl --file=tsm_core.backup "$MIGRATIONS_DATABASE_URL"
   ```

3. Verifique el archivo:

   ```bash
   pg_restore --list tsm_core.backup
   ```

4. Guárdelo cifrado fuera del servidor de la aplicación y registre fecha,
   entorno, commit y responsable.

`MIGRATIONS_DATABASE_URL` debe ser una conexión PostgreSQL directa con los
permisos necesarios. No utilice un proxy transaccional incompatible con
migraciones, `pg_dump` o `pg_restore`.

## Prueba de restauración

Restaure siempre sobre una base temporal, nunca sobre producción:

```bash
createdb tsm_core_restore_test
pg_restore --clean --if-exists --no-owner --no-acl \
  --dbname=tsm_core_restore_test tsm_core.backup
```

Compruebe conteos de `usuarios`, `catalogo_ot`, `packing_lists`,
`componentes_ot` y `bitacora_ot`; luego arranque la aplicación apuntando a la
base temporal y valide login, catálogo y una OT.

## Recuperación

Si una migración falla, detenga nuevos despliegues, conserve los logs y restaure
en una base nueva. Cambie `DATABASE_URL` y `MIGRATIONS_DATABASE_URL` solo después
de verificar la copia. No
sobrescriba la base fallida hasta entender la causa.

## Responsabilidad y objetivos (agregado para preparación de producción Azure)

> Status: TBD — ninguno de los valores de esta sección está decidido; se deja
> documentado el hueco en vez de inventar un número.

- **Responsable del backup:** TBD — el proveedor de PostgreSQL elegido
  (ver [`operations/AZURE_CONTAINER_APPS.md`](operations/AZURE_CONTAINER_APPS.md)
  "What stays external") puede ofrecer backups automáticos gestionados; si
  se mantiene un proveedor externo (p. ej. Neon), confirmar su política real
  de backup antes de asumir que este documento es la única capa de
  protección. Si se migra a Azure Database for PostgreSQL, el dueño del
  producto debe asignar explícitamente quién ejecuta/verifica los backups.
- **Prueba de restauración:** el procedimiento de arriba está documentado
  pero **no se ha ejecutado en este ciclo de trabajo** contra una base real
  — requiere que exista primero un proveedor de base de datos de producción.
  Ver [`operations/CLOUD_READINESS_GAPS.md`](operations/CLOUD_READINESS_GAPS.md) (P1).
- **Retención:** TBD — decisión del dueño del producto, dependiente del
  proveedor elegido.
- **RPO (Recovery Point Objective) / RTO (Recovery Time Objective):** TBD —
  no hay evidencia en este repositorio de un objetivo acordado. No inventar
  un número aquí; documentarlo explícitamente en cuanto el dueño del
  producto lo defina.
