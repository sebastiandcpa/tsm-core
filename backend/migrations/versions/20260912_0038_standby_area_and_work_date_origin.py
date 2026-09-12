"""Área solicitante de una parada, y origen de la fecha de un avance.

Revision ID: 20260912_0038
Revises: 20260911_0037

Aditiva y no destructiva: dos columnas nullable, sin índices, sin CHECK y sin
tocar una sola fila existente.

``bloqueos_ot.area_solicitante``
    La tabla ya tenía motivo, severidad, alcance, actor en los dos extremos y
    las dos fechas; le faltaba únicamente quién pide la parada. Sin eso, el
    análisis de causas puede decir «falta de material» pero no si lo reportó
    Almacén, Calidad o Producción, que es lo que convierte una lista de
    incidencias en algo accionable.

``avance_elemento_proceso.origen_fecha``
    ``fecha_inicio`` y ``fecha_fin`` las escriben dos caminos con semánticas
    distintas: la captura retrospectiva guarda el día que declara el operador,
    y la matriz guardaba el día del servidor. La fila no decía cuál la escribió.

    Los valores son ``DECLARADA`` (alguien indicó el día), ``ASUMIDA`` (la
    interfaz ofreció hoy y se aceptó) y ``DERIVADA`` (la puso un evento de
    ejecución a partir de su instante). Las filas anteriores quedan en NULL a
    propósito: su origen es honestamente desconocido y ponerles una etiqueta
    sería inventar una precisión que no existe.

    Sin CHECK deliberadamente: añadirlo obligaría a decidir hoy qué hacer con
    las filas NULL, y el valor de la columna está en distinguir lo nuevo, no en
    reescribir el pasado.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260912_0038'
down_revision = '20260911_0037'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column(
        'bloqueos_ot',
        sa.Column('area_solicitante', sa.String(length=60), nullable=True),
    )
    op.add_column(
        'avance_elemento_proceso',
        sa.Column('origen_fecha', sa.String(length=12), nullable=True),
    )


def downgrade():
    op.drop_column('avance_elemento_proceso', 'origen_fecha')
    op.drop_column('bloqueos_ot', 'area_solicitante')
