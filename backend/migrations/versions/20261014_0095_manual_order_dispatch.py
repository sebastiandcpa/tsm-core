"""Explicit manual dispatch day without fabricating production history.

No backfill and no dependency on Quality, Planning or Warehouse operation.
"""
from alembic import op
import sqlalchemy as sa

revision = '20261014_0095'
down_revision = '20261014_0094'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('ot_despacho',
        sa.Column('ot_id', sa.Integer(), nullable=False),
        sa.Column('fecha_despacho', sa.Date(), nullable=False),
        sa.Column('modo_registro', sa.String(32), nullable=False),
        sa.Column('registrado_por_id', sa.Integer(), nullable=False),
        sa.Column('registrado_por_nombre', sa.String(160), nullable=False),
        sa.Column('fecha_registro', sa.DateTime(timezone=True), nullable=False),
        sa.Column('fecha_actualizacion', sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint('ot_id'),
        sa.ForeignKeyConstraint(['ot_id'], ['catalogo_ot.item'], ondelete='RESTRICT'),
        sa.ForeignKeyConstraint(['registrado_por_id'], ['usuarios.id'], ondelete='RESTRICT'),
        sa.CheckConstraint("modo_registro IN ('CON_PACKING_LIST','SIN_PACKING_LIST')", name='ck_ot_despacho_modo'),
    )
    op.create_index('ix_ot_despacho_fecha', 'ot_despacho', ['fecha_despacho'])
    op.execute(sa.text("INSERT INTO permisos_sistema (clave,nombre) VALUES ('ot.dispatch','Registrar y corregir el día real de despacho') ON CONFLICT (clave) DO NOTHING"))
    op.execute(sa.text("""INSERT INTO rol_permisos (rol_id,permiso_id)
        SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p
        WHERE r.clave IN ('administrador_sistema','produccion_oficina')
        AND p.clave='ot.dispatch' ON CONFLICT DO NOTHING"""))


def downgrade():
    # Never let a rollback silently discard declared historical dispatches.
    if op.get_bind().execute(sa.text('SELECT count(*) FROM ot_despacho')).scalar():
        raise RuntimeError('No se pueden perder las fechas de despacho registradas.')
    op.execute(sa.text("DELETE FROM rol_permisos WHERE permiso_id IN (SELECT id FROM permisos_sistema WHERE clave='ot.dispatch')"))
    op.execute(sa.text("DELETE FROM permisos_sistema WHERE clave='ot.dispatch'"))
    op.drop_index('ix_ot_despacho_fecha', table_name='ot_despacho')
    op.drop_table('ot_despacho')
