"""Nombre TSM GROUP en el padrón de asistencia.

Revision ID: 20261004_0087
Revises: 20261004_0086

TSMG SAC y TSM GROUP identifican la misma empresa, confirmado por el dueño.
Solo cambia el nombre en attendance_people.report_company. Los grupos guardan
códigos estables: sus rótulos Producción Telecom y Producción Grating pertenecen
a la interfaz. No se reasignan personas ni se editan marcaciones, horas,
contratos o snapshots históricos de tareos aprobados.

Downgrade vuelve a usar TSMG SAC para toda esta empresa, incluidos los registros
creados con el nombre TSM GROUP después de upgrade; no restaura grafías por fila.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261004_0087'
down_revision = '20261004_0086'
branch_labels = None
depends_on = None


def upgrade():
    op.get_bind().execute(sa.text(
        "UPDATE attendance_people SET report_company = :new WHERE report_company = :old"
    ), {'new': 'TSM GROUP', 'old': 'TSMG SAC'})


def downgrade():
    op.get_bind().execute(sa.text(
        "UPDATE attendance_people SET report_company = :old WHERE report_company = :new"
    ), {'new': 'TSM GROUP', 'old': 'TSMG SAC'})
