"""Presencia de usuarios para Administración.

Revision ID: 20260918_0048
Revises: 20260917_0047

Tabla nueva y aislada: una fila por usuario con su último pulso, su última
interacción y si la pestaña estaba visible. No modifica ``usuarios`` ni ninguna
tabla existente y no copia ni inventa datos: arranca vacía y se llena sola
cuando cada persona abre la aplicación.
"""

from alembic import op
import sqlalchemy as sa


revision = '20260918_0048'
down_revision = '20260917_0047'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'auth_user_presence',
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('last_seen_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('last_interaction_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'tab_visible',
            sa.Boolean(),
            nullable=False,
            server_default=sa.text('true'),
        ),
        sa.Column('signed_out_at', sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(['user_id'], ['usuarios.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('user_id'),
    )


def downgrade():
    op.drop_table('auth_user_presence')
