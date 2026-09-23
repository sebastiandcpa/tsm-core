"""Datos de reporte, turnos con vigencia y calendario explícito."""
from alembic import op
import sqlalchemy as sa
from datetime import date

revision = '20260922_0058'
down_revision = '20260922_0057'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.add_column(sa.Column('report_company', sa.String(120), nullable=True))
        batch.add_column(sa.Column('report_contract', sa.String(80), nullable=True))
    op.create_table(
        'attendance_shift_assignments',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column('person_id', sa.Integer(), sa.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False),
        sa.Column('shift_code', sa.String(20), nullable=False),
        sa.Column('starts_on', sa.Date(), nullable=False),
        sa.Column('ends_on', sa.Date(), nullable=True),
        sa.CheckConstraint("shift_code IN ('NIGHT_19_04', 'NIGHT_18_03')", name='ck_attendance_shift_code'),
        sa.CheckConstraint('ends_on IS NULL OR ends_on >= starts_on', name='ck_attendance_shift_dates'),
    )
    op.create_index('ix_attendance_shift_person_dates', 'attendance_shift_assignments', ['person_id', 'starts_on', 'ends_on'])
    op.create_table(
        'attendance_report_holidays',
        sa.Column('day', sa.Date(), primary_key=True),
        sa.Column('name', sa.String(120), nullable=False),
    )
    # Fechas que la herramienta anterior trataba expresamente como feriado.
    op.bulk_insert(sa.table('attendance_report_holidays', sa.column('day', sa.Date()), sa.column('name', sa.String())), [
        {'day': date(2026, 4, 2), 'name': 'Feriado del reporte anterior'},
        {'day': date(2026, 4, 3), 'name': 'Feriado del reporte anterior'},
    ])


def downgrade():
    op.drop_table('attendance_report_holidays')
    op.drop_index('ix_attendance_shift_person_dates', table_name='attendance_shift_assignments')
    op.drop_table('attendance_shift_assignments')
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_column('report_contract')
        batch.drop_column('report_company')
