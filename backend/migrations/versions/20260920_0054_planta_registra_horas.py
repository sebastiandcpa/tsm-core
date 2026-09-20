"""Producción Planta puede registrar horas; el administrador, revisar diferencias.

Revision ID: 20260920_0054
Revises: 20260920_0053

El coordinador de planta es quien sabe qué hizo cada trabajador y es quien
llena el tareo a las cuatro de la tarde. Sin estos dos permisos la pantalla no
existe para él y la captura diaria no puede ocurrir.

El costo queda fuera a propósito: registra horas y no ve jornales. Esa
frontera es el motivo de que ``production.labor_cost.view`` viva aparte.

Al administrador le faltaba ``production.labor.audit``, que es el panel de
diferencias entre lo que dice producción y lo que dice el tareo. Es quien
revisa esas alertas.

El catálogo ya declaraba ambas cosas, pero un catálogo sólo gobierna a una
base nueva. Esta revisión las lleva a la que ya existe.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260920_0054'
down_revision = '20260920_0053'
branch_labels = None
depends_on = None


PERMISSION_NAMES = {
    'production.labor.view': 'Consultar tareo de producción',
    'production.labor.manage': 'Registrar y corregir tareo de producción',
    'production.labor.audit': 'Revisar diferencias entre producción y tareo',
}

GRANTS = {
    'produccion_planta': ('production.labor.view', 'production.labor.manage'),
    'administrador_sistema': ('production.labor.audit',),
}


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
                    'INSERT INTO permisos_sistema (clave, nombre) '
                    'VALUES (:clave, :nombre) ON CONFLICT (clave) DO NOTHING'
                ),
                {'clave': key, 'nombre': PERMISSION_NAMES[key]},
            )
            permission_id = connection.execute(
                sa.text('SELECT id FROM permisos_sistema WHERE clave = :clave'),
                {'clave': key},
            ).scalar_one()
            connection.execute(
                sa.text(
                    'INSERT INTO rol_permisos (rol_id, permiso_id) '
                    'VALUES (:rol_id, :permiso_id) ON CONFLICT DO NOTHING'
                ),
                {'rol_id': role_id, 'permiso_id': permission_id},
            )


def downgrade():
    connection = op.get_bind()
    for role_key, keys in GRANTS.items():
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
