"""Add V1 manual completion/closure grants to the existing Admin role.

Revision ID: 20260905_0026
Revises: 20260830_0025
Data-only, additive; no user role assignment or operational data changes.
"""
from alembic import op
import sqlalchemy as sa

revision = '20260905_0026'
down_revision = '20260830_0025'
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    # Frozen migration payload: do not import the mutable runtime RBAC catalog.
    for key, name in (
        ('ot.view', 'Consultar órdenes de trabajo'),
        ('ot.create', 'Crear órdenes de trabajo'),
        ('ot.edit', 'Editar órdenes de trabajo'),
        ('ot.archive', 'Archivar órdenes de trabajo'),
        ('ot.close', 'Cerrar OT manualmente'),
        ('production.complete', 'Marcar producción como terminada'),
    ):
        connection.execute(sa.text(
            'INSERT INTO permisos_sistema (clave, nombre) VALUES (:key, :name) '
            'ON CONFLICT (clave) DO NOTHING'), {'key': key, 'name': name})
        connection.execute(sa.text(
            'INSERT INTO rol_permisos (rol_id, permiso_id) '
            'SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p '
            "WHERE r.clave = 'administrador_sistema' AND p.clave = :key "
            'ON CONFLICT (rol_id, permiso_id) DO NOTHING'), {'key': key})


def downgrade():
    # Cannot distinguish grants created here from previously authorized grants.
    # Preserve them; revocation requires an explicit administrator decision.
    pass
