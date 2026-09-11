"""Sincronizar los permisos de rol con la matriz de acceso por módulo.

Revision ID: 20260911_0034
Revises: 20260910_0033

La matriz de acceso del proyecto (hoja "Matriz de acceso" de
TSM_CORE_Permisos_Detallados_Completados) define qué módulo ve cada rol. El
catálogo del código se había separado de esa matriz, y dos módulos ni siquiera
podían distinguirse porque compartían permiso:

* Dashboard usaba ``ot.view``, así que era imposible dar Órdenes de trabajo a
  Producción Planta sin darle también el Dashboard.
* El espacio de trabajo de producción de una OT usaba ``production.view``, el
  mismo del seguimiento de planta, así que los siete roles de consulta que sólo
  deben mirar el seguimiento podían entrar al detalle editable.

Esta revisión crea ``dashboard.view`` y ``production.order.view`` y alinea
``rol_permisos`` con ``ROLE_SEED``.

Alcance deliberado: sólo se conceden o retiran las llaves de
``MANAGED_PERMISSIONS``, que son las que la matriz describe. Lo que pertenece a
dominios que la matriz no cubre —planeamiento, logística, calidad, portal de
cliente y el costo de mano de obra— se deja exactamente como estaba, igual que
cualquier permiso que un administrador haya concedido a mano fuera de ese
conjunto.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260911_0034'
down_revision = '20260910_0033'
branch_labels = None
depends_on = None


# ---------------------------------------------------------------------------
# Snapshot histórico congelado del catálogo RBAC tal como existía cuando esta
# migración fue creada y aplicada por primera vez (Neon, 2026-09-11).
#
# IMPORTANTE: estas constantes NO deben actualizarse jamás. Son un registro
# inmutable de lo que la migración hizo originalmente. Los cambios posteriores
# al catálogo (por ejemplo ``production.tracking.view``, añadido en 0036) van
# en sus propias migraciones y no deben contaminar esta.
# ---------------------------------------------------------------------------

PERMISSION_SEED = (
    ('dashboard.view', 'Consultar el dashboard'),
    ('ot.view', 'Consultar órdenes de trabajo'),
    ('ot.create', 'Crear órdenes de trabajo'),
    ('ot.edit', 'Editar órdenes de trabajo'),
    ('ot.archive', 'Archivar órdenes de trabajo'),
    ('ot.close', 'Cerrar OT manualmente'),
    ('production.complete', 'Marcar producción como terminada'),
    ('production.view', 'Consultar producción'),
    ('production.order.view', 'Abrir la producción de una OT'),
    ('production.summary.view', 'Consultar resumen de producción'),
    ('production.edit', 'Registrar avances de producción'),
    ('production.process.edit', 'Configurar procesos y rutas'),
    ('production.personnel.assign', 'Asignar personal de producción'),
    ('production.labor.view', 'Consultar tareo de producción'),
    ('production.labor.manage', 'Registrar y corregir tareo de producción'),
    ('production.labor_cost.view', 'Consultar costos de mano de obra'),
    ('production.personnel.rate.manage',
     'Configurar jornal y horas base del personal'),
    ('production.incident.create', 'Registrar incidencias de producción'),
    ('production.progress.view', 'Consultar avance operativo de producción'),
    ('messages.view', 'Consultar mensajes de órdenes de trabajo'),
    ('messages.write', 'Registrar mensajes de órdenes de trabajo'),
    ('planning.view', 'Consultar planeamiento'),
    ('planning.edit', 'Editar planeamiento'),
    ('planning.schedule.edit', 'Editar programación'),
    ('warehouse.view', 'Consultar almacén'),
    ('warehouse.movements.create', 'Registrar movimientos de almacén'),
    ('warehouse.kardex.view', 'Consultar Kardex'),
    ('warehouse.adjust', 'Ajustar existencias de almacén'),
    ('logistics.view', 'Consultar logística'),
    ('logistics.dispatch.create', 'Crear despachos'),
    ('logistics.dispatch.edit', 'Editar despachos'),
    ('quality.view', 'Consultar calidad'),
    ('quality.inspect', 'Registrar inspecciones'),
    ('quality.release', 'Liberar elementos'),
    ('quality.documents.upload', 'Subir documentos de calidad'),
    ('documents.view', 'Consultar documentos'),
    ('documents.upload', 'Subir documentos'),
    ('documents.publish', 'Publicar documentos'),
    ('photos.view', 'Consultar fotografías'),
    ('photos.upload', 'Subir fotografías'),
    ('photos.publish', 'Publicar fotografías'),
    ('reports.view', 'Consultar reportes'),
    ('reports.generate', 'Generar reportes'),
    ('reports.export', 'Exportar reportes'),
    ('client_portal.create', 'Crear enlaces de portal cliente'),
    ('client_portal.publish', 'Publicar en portal cliente'),
    ('client_portal.revoke', 'Revocar enlaces de portal cliente'),
    ('requirements.view', 'Consultar requerimientos'),
    ('requirements.create', 'Crear requerimientos'),
    ('requirements.edit', 'Editar requerimientos'),
    ('requirements.status', 'Actualizar estado de requerimientos'),
    ('requirements.export', 'Exportar requerimientos a Excel'),
    ('requirements.delete', 'Eliminar requerimientos'),
    ('users.manage', 'Gestionar usuarios'),
    ('roles.manage', 'Gestionar roles'),
    ('permissions.manage', 'Gestionar permisos'),
    ('settings.manage', 'Gestionar configuración técnica'),
    ('audit.view', 'Consultar auditoría'),
)

_SEGUIMIENTO_VER = (
    'production.view', 'production.summary.view', 'production.progress.view',
    'messages.view', 'documents.view', 'photos.view',
)
_SEGUIMIENTO_CONSULTA = _SEGUIMIENTO_VER + ('messages.write',)

ROLE_SEED = (
    ('administrador_sistema', 'Administrador del sistema', (
        'dashboard.view',
        'ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive',
        'production.view', 'production.summary.view', 'production.progress.view',
        'production.edit', 'production.complete', 'production.incident.create',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
        'production.order.view', 'production.process.edit',
        'production.personnel.assign',
        'production.labor.view', 'production.labor.manage',
        'production.personnel.rate.manage',
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
        'reports.view', 'reports.generate', 'reports.export',
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export', 'requirements.delete',
        'users.manage', 'roles.manage', 'permissions.manage',
        'settings.manage', 'audit.view',
    )),
    ('produccion_oficina', 'Producción Oficina', (
        'dashboard.view',
        'ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive',
        'production.view', 'production.summary.view', 'production.progress.view',
        'production.edit', 'production.complete', 'production.incident.create',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
        'production.order.view', 'production.process.edit',
        'production.personnel.assign',
        'production.labor.view', 'production.labor.manage',
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export',
    )),
    ('produccion_planta', 'Producción Planta', (
        'ot.view',
    )),
    ('planeamiento', 'Planeamiento', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'planning.view', 'planning.edit', 'planning.schedule.edit',
    )),
    ('almacen', 'Almacén', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
    )),
    ('logistica', 'Logística', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'requirements.view', 'requirements.edit',
        'requirements.status', 'requirements.export',
        'documents.upload',
        'logistics.view', 'logistics.dispatch.create', 'logistics.dispatch.edit',
    )),
    ('calidad', 'Calidad', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'documents.upload', 'photos.upload',
        'quality.view', 'quality.inspect', 'quality.release',
        'quality.documents.upload',
    )),
    ('comercial', 'Comercial', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'reports.view', 'reports.generate', 'reports.export',
    )),
    ('gerencia', 'Gerencia', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
        'production.labor.view', 'production.labor_cost.view',
    )),
    ('administracion', 'Administración', _SEGUIMIENTO_CONSULTA + (
        'dashboard.view', 'ot.view',
    )),
)

_MODULE_PERMISSIONS = {
    'dashboard': ('dashboard.view',),
    'orders': ('ot.view', 'ot.create', 'ot.edit', 'ot.close', 'ot.archive'),
    'production': (
        'production.view', 'production.summary.view', 'production.progress.view',
        'production.edit', 'production.complete', 'production.incident.create',
        'messages.view', 'messages.write',
        'documents.view', 'documents.upload', 'documents.publish',
        'photos.view', 'photos.upload', 'photos.publish',
    ),
    'production_order': (
        'production.order.view', 'production.process.edit',
        'production.personnel.assign',
        'production.labor.view', 'production.labor.manage',
    ),
    'production_personnel': (
        'users.manage', 'production.personnel.rate.manage',
    ),
    'warehouse': (
        'warehouse.view', 'warehouse.movements.create',
        'warehouse.kardex.view', 'warehouse.adjust',
    ),
    'reports': ('reports.view', 'reports.generate', 'reports.export'),
    'requirements': (
        'requirements.view', 'requirements.create', 'requirements.edit',
        'requirements.status', 'requirements.export', 'requirements.delete',
    ),
    'settings': (
        'users.manage', 'roles.manage', 'permissions.manage',
        'settings.manage', 'audit.view',
    ),
}

MANAGED_PERMISSIONS = frozenset(
    key for keys in _MODULE_PERMISSIONS.values() for key in keys
)

# ---------------------------------------------------------------------------
# Fin del snapshot histórico.
# ---------------------------------------------------------------------------


# Permisos que esta revisión introduce. El resto ya existe.
NUEVOS = ('dashboard.view', 'production.order.view')


def _permission_ids(connection):
    filas = connection.execute(
        sa.text('SELECT clave, id FROM permisos_sistema')
    ).all()
    return {clave: pid for clave, pid in filas}


def sincronizar(connection):
    """Deja ``rol_permisos`` igual a ROLE_SEED dentro del alcance gestionado."""
    nombres = dict(PERMISSION_SEED)
    for clave in NUEVOS:
        connection.execute(
            sa.text(
                'INSERT INTO permisos_sistema (clave, nombre) '
                'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
            ),
            {'clave': clave, 'nombre': nombres[clave]},
        )

    permisos = _permission_ids(connection)
    resumen = {}

    for rol_clave, _nombre, concedidos in ROLE_SEED:
        rol_id = connection.execute(
            sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
            {'clave': rol_clave},
        ).scalar()
        if rol_id is None:
            # Una instalación que no tenga ese rol no se toca: crearlo aquí
            # sería inventar una organización que no existe.
            continue

        actuales = {
            clave
            for (clave,) in connection.execute(
                sa.text(
                    'SELECT p.clave FROM rol_permisos rp '
                    'JOIN permisos_sistema p ON p.id = rp.permiso_id '
                    'WHERE rp.rol_id = :rol_id'
                ),
                {'rol_id': rol_id},
            ).all()
        }

        objetivo = set(concedidos) & MANAGED_PERMISSIONS
        vigentes = actuales & MANAGED_PERMISSIONS
        anadir = sorted(objetivo - vigentes)
        quitar = sorted(vigentes - objetivo)

        for clave in anadir:
            connection.execute(
                sa.text(
                    'INSERT INTO rol_permisos (rol_id, permiso_id) '
                    'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
                ),
                {'rol_id': rol_id, 'permiso_id': permisos[clave]},
            )
        for clave in quitar:
            connection.execute(
                sa.text(
                    'DELETE FROM rol_permisos '
                    'WHERE rol_id = :rol_id AND permiso_id = :permiso_id'
                ),
                {'rol_id': rol_id, 'permiso_id': permisos[clave]},
            )

        if anadir or quitar:
            resumen[rol_clave] = {'anadidos': anadir, 'retirados': quitar}

    return resumen


def upgrade():
    sincronizar(op.get_bind())


def downgrade():
    # Los permisos que tenía cada rol antes de sincronizar no se guardan en
    # ninguna parte, así que revertir significaría reconstruir un estado que ya
    # no consta. Las dos llaves nuevas sí se pueden retirar, pero hacerlo sin
    # devolver las concesiones anteriores dejaría a todo el mundo sin Dashboard.
    raise RuntimeError(
        'La sincronización de permisos no es reversible automáticamente: '
        'restaura rol_permisos desde una copia de seguridad si hace falta.'
    )
