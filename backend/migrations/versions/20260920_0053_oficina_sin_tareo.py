"""Producción Oficina deja de ver el tareo.

Revision ID: 20260920_0053
Revises: 20260920_0052

La coordinación de horas se hace entre quien administra el sistema y el
coordinador de planta. Producción Oficina no participa de eso: no registra
horas, no las consulta y no ve su costo.

El catálogo ya no se los concede, pero un catálogo sólo gobierna a una base
nueva: en la que ya existe, un permiso concedido antes sigue concedido hasta
que alguien lo retire. Eso es lo que hace esta revisión.

Es un no-op si el rol ya no los tenía.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0053'
down_revision = '20260920_0052'
branch_labels = None
depends_on = None


ROLE_KEY = 'produccion_oficina'
REVOKED = (
    'production.labor.view',
    'production.labor.manage',
    'production.labor_cost.view',
    'production.labor.audit',
)


def _revoke(connection, role_key, keys):
    for key in keys:
        connection.execute(
            sa.text(
                'DELETE FROM rol_permisos WHERE '
                '  rol_id IN (SELECT id FROM roles_sistema WHERE clave = :rol) '
                '  AND permiso_id IN '
                '  (SELECT id FROM permisos_sistema WHERE clave = :clave)'
            ),
            {'rol': role_key, 'clave': key},
        )


def upgrade():
    _revoke(op.get_bind(), ROLE_KEY, REVOKED)


def downgrade():
    """Devuelve sólo lo que este proyecto le había dado antes: ver y registrar.

    El costo nunca fue suyo, así que restaurarlo sería inventar un permiso que
    la revisión anterior no encontró.
    """
    connection = op.get_bind()
    role_id = connection.execute(
        sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
        {'clave': ROLE_KEY},
    ).scalar()
    if role_id is None:
        return
    for key in ('production.labor.view', 'production.labor.manage'):
        permission_id = connection.execute(
            sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
            {'clave': key},
        ).scalar()
        if permission_id is None:
            continue
        connection.execute(
            sa.text(
                'INSERT INTO rol_permisos (rol_id, permiso_id) '
                'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
            ),
            {'rol_id': role_id, 'permiso_id': permission_id},
        )
