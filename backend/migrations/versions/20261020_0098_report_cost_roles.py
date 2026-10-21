"""Separate report generation, Commercial and Costs/Budgets consultation."""
from alembic import op
import sqlalchemy as sa

revision = '20261020_0098'
down_revision = '20261019_0097'
branch_labels = None
depends_on = None

REPORT_ROLES = ('administrador_sistema', 'produccion_oficina')
COST_ROLE = 'costos_presupuestos'
COST_GRANTS = (
    'dashboard.view', 'dashboard.labor.view', 'ot.view',
    'production.view', 'production.summary.view', 'production.progress.view',
    'messages.view', 'messages.write', 'documents.view', 'photos.view',
    'reports.view', 'reports.export', 'production.labor_cost.view',
)
COMMERCIAL_REVOKED = (
    'dashboard.labor.view', 'production.labor.view', 'production.labor.manage',
    'production.labor.audit', 'production.labor_cost.view',
    'production.personnel.rate.manage',
)


def _grant(connection, role, key):
    connection.execute(sa.text(
        'INSERT INTO rol_permisos (rol_id, permiso_id) '
        'SELECT r.id, p.id FROM roles_sistema r CROSS JOIN permisos_sistema p '
        'WHERE r.clave = :role AND p.clave = :key ON CONFLICT DO NOTHING'
    ), {'role': role, 'key': key})


def _revoke(connection, role, key):
    connection.execute(sa.text(
        'DELETE FROM rol_permisos WHERE '
        'rol_id IN (SELECT id FROM roles_sistema WHERE clave = :role) '
        'AND permiso_id IN (SELECT id FROM permisos_sistema WHERE clave = :key)'
    ), {'role': role, 'key': key})


def upgrade():
    connection = op.get_bind()
    connection.execute(sa.text(
        'INSERT INTO permisos_sistema (clave, nombre) '
        "VALUES ('dashboard.labor.view', 'Consultar horas hombre en el dashboard') "
        'ON CONFLICT (clave) DO NOTHING'
    ))
    # Preserve the existing dashboard for other roles; Commercial loses HH.
    connection.execute(sa.text(
        'INSERT INTO rol_permisos (rol_id, permiso_id) '
        'SELECT rp.rol_id, p.id FROM rol_permisos rp '
        'JOIN permisos_sistema visible ON visible.id = rp.permiso_id '
        'JOIN roles_sistema r ON r.id = rp.rol_id '
        'CROSS JOIN permisos_sistema p '
        "WHERE visible.clave = 'dashboard.view' AND r.clave <> 'comercial' "
        "AND p.clave = 'dashboard.labor.view' ON CONFLICT DO NOTHING"
    ))
    connection.execute(sa.text(
        'DELETE FROM rol_permisos WHERE '
        'rol_id IN (SELECT id FROM roles_sistema '
        "WHERE clave NOT IN ('administrador_sistema', 'produccion_oficina')) "
        'AND permiso_id IN (SELECT id FROM permisos_sistema '
        "WHERE clave IN ('reports.generate', 'reportes.generar'))"
    ))
    for key in COMMERCIAL_REVOKED:
        _revoke(connection, 'comercial', key)
    for role in REPORT_ROLES:
        for key in ('reports.view', 'reports.generate', 'reports.export'):
            _grant(connection, role, key)
    connection.execute(sa.text(
        'INSERT INTO roles_sistema (clave, nombre, activo) '
        "VALUES (:role, 'Costos y presupuestos', true) "
        'ON CONFLICT (clave) DO NOTHING'
    ), {'role': COST_ROLE})
    for key in COST_GRANTS:
        _grant(connection, COST_ROLE, key)


def downgrade():
    connection = op.get_bind()
    if connection.execute(sa.text(
        'SELECT 1 FROM usuario_roles ur JOIN roles_sistema r ON r.id = ur.rol_id '
        'WHERE r.clave = :role LIMIT 1'
    ), {'role': COST_ROLE}).scalar():
        raise RuntimeError('Reasigna los usuarios de Costos y presupuestos antes de retirar el rol.')
    connection.execute(sa.text(
        'DELETE FROM rol_permisos WHERE rol_id IN '
        '(SELECT id FROM roles_sistema WHERE clave = :role)'
    ), {'role': COST_ROLE})
    connection.execute(sa.text('DELETE FROM roles_sistema WHERE clave = :role'), {'role': COST_ROLE})
    for key in ('reports.view', 'reports.generate', 'reports.export'):
        _revoke(connection, 'produccion_oficina', key)
    for key in ('reports.generate', 'production.labor_cost.view'):
        _grant(connection, 'comercial', key)
    connection.execute(sa.text(
        'DELETE FROM rol_permisos WHERE permiso_id IN '
        "(SELECT id FROM permisos_sistema WHERE clave = 'dashboard.labor.view')"
    ))
    connection.execute(sa.text("DELETE FROM permisos_sistema WHERE clave = 'dashboard.labor.view'"))
