"""Ficha de personal y ajustes del tareo.

Revision ID: 20260924_0062
Revises: 20260924_0061

- ``attendance_people``: modalidad de pago (planilla o recibo por
  honorarios), categoría (obrero, empleado, vigilante) y fecha de nacimiento.
  Las tres nacen vacías; las llena RR. HH. o el script de carga, nunca una
  suposición.
- ``attendance_timesheet_adjustments``: horas del tareo fijadas a mano por
  persona y día, con lo que decía el cálculo, quién las cambió y cuándo. No
  modifica ninguna marcación.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260924_0062'
down_revision = '20260924_0061'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('attendance_people') as batch:
        batch.add_column(sa.Column('payroll_type', sa.String(10), nullable=True))
        batch.add_column(sa.Column('worker_category', sa.String(12), nullable=True))
        batch.add_column(sa.Column('birth_date', sa.Date(), nullable=True))
        batch.create_check_constraint(
            'ck_attendance_people_payroll', "payroll_type IS NULL OR payroll_type IN ('PLANILLA', 'RHP')",
        )
        batch.create_check_constraint(
            'ck_attendance_people_category',
            "worker_category IS NULL OR worker_category IN ('OBRERO', 'EMPLEADO', 'VIGILANTE')",
        )

    op.create_table(
        'attendance_timesheet_adjustments',
        sa.Column('id', sa.Integer(), primary_key=True),
        sa.Column(
            'person_id', sa.Integer(),
            sa.ForeignKey('attendance_people.id', ondelete='RESTRICT'), nullable=False,
        ),
        sa.Column('day', sa.Date(), nullable=False),
        sa.Column('jornal_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('overtime_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('calculated_jornal_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('calculated_overtime_minutes', sa.Integer(), nullable=False, server_default='0'),
        sa.Column('note', sa.String(500), nullable=False, server_default=''),
        sa.Column(
            'updated_by', sa.Integer(),
            sa.ForeignKey('usuarios.id', ondelete='SET NULL'), nullable=True,
        ),
        sa.Column('created_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.Column('updated_at', sa.DateTime(), nullable=False, server_default=sa.func.now()),
        sa.UniqueConstraint('person_id', 'day', name='uq_attendance_timesheet_adjustment_day'),
        sa.CheckConstraint(
            'jornal_minutes >= 0 AND jornal_minutes <= 1440 '
            'AND overtime_minutes >= 0 AND overtime_minutes <= 1440',
            name='ck_attendance_timesheet_adjustment_minutes',
        ),
    )
    op.create_index('ix_attendance_timesheet_adjustments_day', 'attendance_timesheet_adjustments', ['day'])


def downgrade():
    op.drop_index('ix_attendance_timesheet_adjustments_day', table_name='attendance_timesheet_adjustments')
    op.drop_table('attendance_timesheet_adjustments')
    with op.batch_alter_table('attendance_people') as batch:
        batch.drop_constraint('ck_attendance_people_category', type_='check')
        batch.drop_constraint('ck_attendance_people_payroll', type_='check')
        batch.drop_column('birth_date')
        batch.drop_column('worker_category')
        batch.drop_column('payroll_type')
