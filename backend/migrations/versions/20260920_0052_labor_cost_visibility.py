"""Quién ve el tareo y su costo.

Revision ID: 20260920_0052
Revises: 20260920_0051

El costo de mano de obra estaba reservado a Gerencia. La decisión operativa lo
amplía a quienes lo necesitan para trabajar:

- **Administrador del sistema** registra las horas en planta y responde por lo
  que cuestan; no podía ver el resultado de lo que él mismo carga.
- **Planeamiento** y **Comercial** cotizan y programan. Sin saber cuántas horas
  costó una OT parecida, presupuestan a ciegas.

**Producción Planta** queda como estaba: registra horas y no ve un sol. Esa
frontera es el motivo de que el costo viva en su propio permiso.

Los demás roles no reciben nada. El que ya tenía un permiso lo conserva: esta
revisión sólo concede.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0052'
down_revision = '20260920_0051'
branch_labels = None
depends_on = None


PERMISSION_NAMES = {
    'production.labor.view': 'Consultar tareo de producción',
    'production.labor_cost.view': 'Consultar costos de mano de obra',
    'production.labor.audit': 'Revisar diferencias entre producción y tareo',
}

GRANTS = {
    'administrador_sistema': ('production.labor_cost.view',),
    'planeamiento': (
        'production.labor.view', 'production.labor_cost.view',
        'production.labor.audit',
    ),
    'comercial': (
        'production.labor.view', 'production.labor_cost.view',
        'production.labor.audit',
    ),
}


def _permission_id(connection, key):
    connection.execute(
        sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) '
            'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
        ),
        {'clave': key, 'nombre': PERMISSION_NAMES[key]},
    )
    return connection.execute(
        sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
        {'clave': key},
    ).scalar_one()


def upgrade():
    connection = op.get_bind()
    for role_key, keys in GRANTS.items():
        role_id = connection.execute(
            sa.text('SELECT id FROM roles_sistema WHERE clave = :clave'),
            {'clave': role_key},
        ).scalar()
        if role_id is None:
            continue
        for key in keys:
            connection.execute(
                sa.text(
                    'INSERT INTO rol_permisos (rol_id, permiso_id) '
                    'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
                ),
                {'rol_id': role_id, 'permiso_id': _permission_id(connection, key)},
            )


def downgrade():
    """Se retira lo concedido aquí, y sólo a los roles nombrados aquí.

    Gerencia conserva el costo: lo tenía antes de esta revisión y quitárselo
    sería deshacer una decisión que esta migración nunca tomó.
    """
    connection = op.get_bind()
    for role_key, keys in GRANTS.items():
        for key in keys:
            connection.execute(
                sa.text(
                    'DELETE FROM rol_permisos WHERE permiso_id IN '
                    '  (SELECT id FROM permisos_sistema WHERE clave = :clave) '
                    '  AND rol_id IN '
                    '  (SELECT id FROM roles_sistema WHERE clave = :rol)'
                ),
                {'clave': key, 'rol': role_key},
            )
