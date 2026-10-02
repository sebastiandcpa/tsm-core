# Historial de auditoría: qué lo protege y cómo se repara

Vigente desde la revisión `20261002_0083` (auditoría de sostenibilidad, A09–A10).

## Qué se registra

`eventos_auditoria` guarda cambios de atributos con actor, antes/después,
motivo y `request_id`, en la misma transacción que el cambio:

- OT: fechas, estados, prioridad, planificación, alcance, cierre y reapertura.
- Administración de cuentas: `USUARIO_CREADO`, `USUARIO_MODIFICADO` (nombre,
  usuario, roles, activo), `USUARIO_CONTRASENA_RESTABLECIDA` (sólo la vía, nunca
  la contraseña ni su hash) y `USUARIO_ELIMINADO`.
- Requerimientos: creación, edición (incluidos los detalles), cambio de estado
  de un detalle, completar todo y eliminación (con lo que había).

Consulta típica, sólo lectura:

```sql
SELECT fecha_creacion, actor_nombre, accion, antes_json, despues_json, request_id
FROM eventos_auditoria
WHERE entidad_tipo = 'usuario' AND entidad_id = '42'
ORDER BY fecha_creacion DESC;
```

## Qué lo protege

1. **Si no se puede registrar, no se guarda.** Antes, sin la tabla, el evento se
   descartaba con una advertencia y el cambio seguía. Ahora `audit_trail.record`
   lanza `AuditTrailError` y la transacción se deshace.
2. **El ORM** rechaza actualizar o borrar un evento.
3. **PostgreSQL** (trigger `trg_eventos_auditoria_append_only`) rechaza
   `UPDATE` y `DELETE` directos o masivos desde cualquier rol que no deshabilite
   el trigger. La única actualización permitida es la que hace la propia base
   por `ON DELETE SET NULL` al eliminar una OT o una cuenta sin historia: la
   fila conserva `actor_nombre` y todo su contenido.

No impide la actuación de un administrador de base de datos, que puede
deshabilitar el trigger. Ése es el punto del procedimiento siguiente.

## Procedimiento excepcional (retención o reparación)

Sólo con autorización explícita del responsable del sistema, sobre una copia
verificada y con respaldo reciente:

```sql
BEGIN;
ALTER TABLE eventos_auditoria DISABLE TRIGGER trg_eventos_auditoria_append_only;
-- operación revisada y acotada, p. ej. retención por fecha
ALTER TABLE eventos_auditoria ENABLE TRIGGER trg_eventos_auditoria_append_only;
COMMIT;
```

Dejar constancia fuera de la base (quién, cuándo, qué filas y por qué). El
`ENABLE` va dentro de la misma transacción: si algo falla, el trigger no queda
deshabilitado.

## Pendiente de decisión

Separar el rol que usa la aplicación del dueño de las tablas (para que no pueda
deshabilitar el trigger) es un cambio de infraestructura en Azure; no se hizo.
