"""Operate the durable photo queue: retries with backoff and consumer status.

Revision ID: 20261002_0084
Revises: 20261002_0083

The queue itself already exists: ``bandeja_fotografias.revisar_pendiente``,
written in the same transaction as the labor change. What was missing is how
it is consumed. A photo whose Drive move kept failing was retried every 30
seconds forever, nothing recorded how many times or why, and no one could
tell whether a consumer was running at all.

Two side tables, so ``bandeja_fotografias`` and its ORM mapping stay as they
are:

* ``reintentos_fotografia_bandeja``: attempts, next attempt and last error per
  photo; ``detenida`` parks a photo after the last automatic attempt so a
  permanent failure stops consuming Drive calls and becomes visible.
* ``consumidores_cola``: the last pass of each consumer, so its status is
  readable from any process.

No row is written or changed by this migration.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import has_table


revision = '20261002_0084'
down_revision = '20261002_0083'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()
    if not has_table(bind, 'reintentos_fotografia_bandeja'):
        op.create_table(
            'reintentos_fotografia_bandeja',
            sa.Column('foto_id', sa.Integer(),
                      sa.ForeignKey('bandeja_fotografias.id', ondelete='CASCADE'), primary_key=True),
            sa.Column('intentos', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('proximo_intento', sa.DateTime(), nullable=False),
            sa.Column('ultimo_error', sa.String(120), nullable=True),
            sa.Column('detenida', sa.Boolean(), nullable=False, server_default=sa.false()),
            sa.Column('fecha_actualizacion', sa.DateTime(), nullable=False),
            sa.CheckConstraint('intentos >= 0', name='ck_reintentos_foto_intentos'),
        )
        op.create_index('ix_reintentos_foto_proximo', 'reintentos_fotografia_bandeja',
                        ['detenida', 'proximo_intento'])
    if not has_table(bind, 'consumidores_cola'):
        op.create_table(
            'consumidores_cola',
            sa.Column('nombre', sa.String(60), primary_key=True),
            sa.Column('ultima_vuelta', sa.DateTime(), nullable=False),
            sa.Column('ultima_vuelta_ok', sa.DateTime(), nullable=True),
            sa.Column('procesadas', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('errores', sa.Integer(), nullable=False, server_default='0'),
            sa.Column('ultimo_error', sa.String(200), nullable=True),
            sa.Column('proceso', sa.String(120), nullable=True),
        )


def downgrade():
    bind = op.get_bind()
    if has_table(bind, 'consumidores_cola'):
        op.drop_table('consumidores_cola')
    if has_table(bind, 'reintentos_fotografia_bandeja'):
        op.drop_index('ix_reintentos_foto_proximo', table_name='reintentos_fotografia_bandeja')
        op.drop_table('reintentos_fotografia_bandeja')
