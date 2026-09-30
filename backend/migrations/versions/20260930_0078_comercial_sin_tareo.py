"""Comercial conserva costos por OT y deja de acceder al tareo global."""
from alembic import op
import sqlalchemy as sa

revision = '20260930_0078'
down_revision = '20260929_0075'
branch_labels = None
depends_on = None

REVOKED = ('production.labor.view', 'production.labor.manage', 'production.labor.audit')


def upgrade():
    connection = op.get_bind()
    for key in REVOKED:
        connection.execute(sa.text(
            'DELETE FROM rol_permisos WHERE '
            'rol_id IN (SELECT id FROM roles_sistema WHERE clave = :role) '
            'AND permiso_id IN (SELECT id FROM permisos_sistema WHERE clave = :key)'
        ), {'role': 'comercial', 'key': key})


def downgrade():
    # Sólo restaura los permisos concedidos antes por 0052; nunca escritura.
    connection = op.get_bind()
    for key in ('production.labor.view', 'production.labor.audit'):
        connection.execute(sa.text(
            'INSERT INTO rol_permisos (rol_id, permiso_id) '
            'SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p '
            'WHERE r.clave = :role AND p.clave = :key ON CONFLICT DO NOTHING'
        ), {'role': 'comercial', 'key': key})
