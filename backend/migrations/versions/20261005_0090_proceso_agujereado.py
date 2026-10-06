"""Agujereado disponible para imputar horas de producción.

Revision ID: 20261005_0090
Revises: 20261005_0089

El catálogo alimenta todos los selectores de tareo. Se añade un proceso activo
con peso cero, sin incorporarlo a rutas ni modificar avances existentes.
"""

from alembic import op
import sqlalchemy as sa


revision = '20261005_0090'
down_revision = '20261005_0089'
branch_labels = None
depends_on = None


def upgrade():
    op.get_bind().execute(sa.text(
        'INSERT INTO procesos_produccion '
        '(codigo, nombre, orden, peso_default, controla_cantidad, activo, '
        ' fecha_creacion, fecha_actualizacion) '
        'SELECT :codigo, :nombre, 1, 0, true, true, '
        '       CURRENT_TIMESTAMP, CURRENT_TIMESTAMP '
        'WHERE NOT EXISTS ('
        ' SELECT 1 FROM procesos_produccion WHERE codigo = :codigo)'
    ), {'codigo': 'agj', 'nombre': 'Agujereado'})


def downgrade():
    # La identidad de catálogo puede estar en tramos, auditorías y planes,
    # además de las filas oficiales. No se destruye para revertir una versión.
    raise RuntimeError(
        'Agujereado es un catálogo operativo; su reversión automática '
        'está bloqueada para conservar las referencias de producción.'
    )
