"""V5.4 immutable production route versions.

Revision ID: 20260830_0023
Revises: 20260830_0022

Reconciled: objects are created only when missing and the V4 route snapshot is
purely additive.  ``rutas_produccion``, ``ruta_procesos`` and
``componentes_ot.ruta_id`` are preserved untouched.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import (
    has_column,
    has_constraint,
    has_index,
    has_table,
    has_trigger,
)


revision = '20260830_0023'
down_revision = '20260830_0022'
branch_labels = None
depends_on = None


def upgrade():
    bind = op.get_bind()

    if not has_column(bind, 'procesos_produccion', 'cuenta_avance_fisico'):
        op.add_column(
            'procesos_produccion',
            sa.Column(
                'cuenta_avance_fisico',
                sa.Boolean(),
                nullable=False,
                server_default=sa.text('true'),
            ),
        )
        op.execute(
            "UPDATE procesos_produccion "
            "SET cuenta_avance_fisico = false WHERE lower(codigo) = 'des'"
        )

    if not has_table(bind, 'ruta_versiones'):
        op.create_table(
            'ruta_versiones',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('ruta_id', sa.Integer(), nullable=False),
            sa.Column('numero_version', sa.Integer(), nullable=False),
            sa.Column('estado', sa.String(12), nullable=False),
            sa.Column(
                'es_actual',
                sa.Boolean(),
                nullable=False,
                server_default=sa.text('false'),
            ),
            sa.Column('notas', sa.Text(), nullable=True),
            sa.Column('publicada_por_id', sa.Integer(), nullable=True),
            sa.Column('fecha_publicacion', sa.DateTime(timezone=True), nullable=True),
            sa.Column(
                'fecha_creacion',
                sa.DateTime(timezone=True),
                nullable=False,
                server_default=sa.text('now()'),
            ),
            sa.CheckConstraint(
                "estado IN ('BORRADOR','PUBLICADA','RETIRADA')",
                name='ck_ruta_versiones_estado',
            ),
            sa.CheckConstraint(
                'numero_version >= 1', name='ck_ruta_versiones_numero'
            ),
            sa.CheckConstraint(
                "estado <> 'PUBLICADA' OR fecha_publicacion IS NOT NULL",
                name='ck_ruta_versiones_publicacion',
            ),
            sa.CheckConstraint(
                "NOT es_actual OR estado = 'PUBLICADA'",
                name='ck_ruta_versiones_actual_publicada',
            ),
            sa.ForeignKeyConstraint(
                ['ruta_id'], ['rutas_produccion.id'], ondelete='RESTRICT'
            ),
            sa.ForeignKeyConstraint(
                ['publicada_por_id'], ['usuarios.id'], ondelete='SET NULL'
            ),
            sa.UniqueConstraint(
                'ruta_id', 'numero_version', name='uq_ruta_version_numero'
            ),
        )
    if not has_index(bind, 'ruta_versiones', 'uq_ruta_version_actual'):
        op.create_index(
            'uq_ruta_version_actual',
            'ruta_versiones',
            ['ruta_id'],
            unique=True,
            postgresql_where=sa.text('es_actual'),
        )
    if not has_index(bind, 'ruta_versiones', 'ix_ruta_versiones_ruta_estado'):
        op.create_index(
            'ix_ruta_versiones_ruta_estado',
            'ruta_versiones',
            ['ruta_id', 'estado'],
        )

    if not has_table(bind, 'ruta_version_procesos'):
        op.create_table(
            'ruta_version_procesos',
            sa.Column('id', sa.Integer(), primary_key=True),
            sa.Column('ruta_version_id', sa.Integer(), nullable=False),
            sa.Column('proceso_id', sa.Integer(), nullable=False),
            sa.Column('orden', sa.Integer(), nullable=False),
            sa.Column(
                'obligatorio',
                sa.Boolean(),
                nullable=False,
                server_default=sa.text('true'),
            ),
            sa.Column('peso', sa.Numeric(5, 2), nullable=True),
            sa.CheckConstraint('orden >= 0', name='ck_ruta_version_proceso_orden'),
            sa.CheckConstraint(
                'peso IS NULL OR (peso >= 0 AND peso <= 100)',
                name='ck_ruta_version_proceso_peso',
            ),
            sa.ForeignKeyConstraint(
                ['ruta_version_id'], ['ruta_versiones.id'], ondelete='CASCADE'
            ),
            sa.ForeignKeyConstraint(
                ['proceso_id'], ['procesos_produccion.id'], ondelete='RESTRICT'
            ),
            sa.UniqueConstraint(
                'ruta_version_id', 'proceso_id',
                name='uq_ruta_version_proceso',
            ),
            sa.UniqueConstraint(
                'ruta_version_id', 'orden', name='uq_ruta_version_orden'
            ),
        )
    if not has_index(
        bind, 'ruta_version_procesos', 'ix_ruta_version_procesos_version_orden'
    ):
        op.create_index(
            'ix_ruta_version_procesos_version_orden',
            'ruta_version_procesos',
            ['ruta_version_id', 'orden'],
        )

    if not has_column(bind, 'componentes_ot', 'ruta_version_id'):
        op.add_column(
            'componentes_ot',
            sa.Column('ruta_version_id', sa.Integer(), nullable=True),
        )
    if not has_constraint(
        bind, 'componentes_ot', 'fk_componentes_ot_ruta_version'
    ):
        op.create_foreign_key(
            'fk_componentes_ot_ruta_version',
            'componentes_ot',
            'ruta_versiones',
            ['ruta_version_id'],
            ['id'],
            ondelete='RESTRICT',
        )
    if not has_index(bind, 'componentes_ot', 'ix_componentes_ot_ruta_version'):
        op.create_index(
            'ix_componentes_ot_ruta_version',
            'componentes_ot',
            ['ruta_version_id'],
        )

    # V4 route configuration is copied byte-for-byte.  NULL weights remain
    # NULL: the migration must not manufacture a valid 100% configuration.
    op.execute("""
        INSERT INTO ruta_versiones (
            ruta_id, numero_version, estado, es_actual, notas,
            fecha_publicacion, fecha_creacion
        )
        SELECT
            route.id,
            1,
            'PUBLICADA',
            true,
            'V4 migration snapshot; legacy weights preserved without normalization',
            COALESCE(route.fecha_actualizacion, route.fecha_creacion, now()),
            COALESCE(route.fecha_creacion, now())
        FROM rutas_produccion route
        WHERE EXISTS (
            SELECT 1 FROM ruta_procesos step WHERE step.ruta_id = route.id
        )
          AND NOT EXISTS (
            SELECT 1 FROM ruta_versiones existing
            WHERE existing.ruta_id = route.id
              AND existing.numero_version = 1
          );

        INSERT INTO ruta_version_procesos (
            ruta_version_id, proceso_id, orden, obligatorio, peso
        )
        SELECT
            version.id,
            step.proceso_id,
            step.orden,
            step.obligatorio,
            step.peso
        FROM ruta_procesos step
        JOIN ruta_versiones version
          ON version.ruta_id = step.ruta_id
         AND version.numero_version = 1
        ON CONFLICT (ruta_version_id, proceso_id) DO NOTHING;

        UPDATE componentes_ot component
        SET ruta_version_id = candidate.version_id
        FROM (
            SELECT route.id AS route_id, min(version.id) AS version_id
            FROM rutas_produccion route
            JOIN ruta_versiones version
              ON version.ruta_id = route.id
             AND version.estado = 'PUBLICADA'
             AND version.es_actual
            GROUP BY route.id
            HAVING count(*) = 1
        ) candidate
        WHERE component.ruta_id = candidate.route_id
          AND component.ruta_version_id IS NULL;
    """)

    # Database-side protection complements the centralized publication service.
    op.execute("""
        CREATE OR REPLACE FUNCTION tsm_guard_published_route_step()
        RETURNS trigger LANGUAGE plpgsql AS $$
        DECLARE route_state varchar(12);
        DECLARE version_id integer;
        BEGIN
            IF TG_OP = 'DELETE' THEN
                version_id := OLD.ruta_version_id;
            ELSE
                version_id := NEW.ruta_version_id;
            END IF;
            SELECT estado INTO route_state
            FROM ruta_versiones
            WHERE id = version_id;
            IF route_state = 'PUBLICADA' THEN
                RAISE EXCEPTION 'published route versions are immutable';
            END IF;
            IF TG_OP = 'DELETE' THEN
                RETURN OLD;
            END IF;
            RETURN NEW;
        END;
        $$;

        CREATE OR REPLACE FUNCTION tsm_guard_published_route_identity()
        RETURNS trigger LANGUAGE plpgsql AS $$
        BEGIN
            IF OLD.estado = 'PUBLICADA'
               AND (NEW.ruta_id IS DISTINCT FROM OLD.ruta_id
                    OR NEW.numero_version IS DISTINCT FROM OLD.numero_version)
            THEN
                RAISE EXCEPTION 'published route version identity is immutable';
            END IF;
            RETURN NEW;
        END;
        $$;
    """)
    if not has_trigger(bind, 'trg_guard_published_route_step'):
        op.execute("""
            CREATE TRIGGER trg_guard_published_route_step
            BEFORE INSERT OR UPDATE OR DELETE ON ruta_version_procesos
            FOR EACH ROW EXECUTE FUNCTION tsm_guard_published_route_step();
        """)
    if not has_trigger(bind, 'trg_guard_published_route_identity'):
        op.execute("""
            CREATE TRIGGER trg_guard_published_route_identity
            BEFORE UPDATE ON ruta_versiones
            FOR EACH ROW EXECUTE FUNCTION tsm_guard_published_route_identity();
        """)


def downgrade():
    bind = op.get_bind()
    op.execute('DROP TRIGGER IF EXISTS trg_guard_published_route_identity ON ruta_versiones')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_published_route_identity()')
    op.execute('DROP TRIGGER IF EXISTS trg_guard_published_route_step ON ruta_version_procesos')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_published_route_step()')
    if has_index(bind, 'componentes_ot', 'ix_componentes_ot_ruta_version'):
        op.drop_index('ix_componentes_ot_ruta_version', table_name='componentes_ot')
    if has_constraint(bind, 'componentes_ot', 'fk_componentes_ot_ruta_version'):
        op.drop_constraint(
            'fk_componentes_ot_ruta_version', 'componentes_ot', type_='foreignkey'
        )
    if has_column(bind, 'componentes_ot', 'ruta_version_id'):
        op.drop_column('componentes_ot', 'ruta_version_id')
    if has_index(
        bind, 'ruta_version_procesos', 'ix_ruta_version_procesos_version_orden'
    ):
        op.drop_index(
            'ix_ruta_version_procesos_version_orden',
            table_name='ruta_version_procesos',
        )
    if has_table(bind, 'ruta_version_procesos'):
        op.drop_table('ruta_version_procesos')
    for index in ('ix_ruta_versiones_ruta_estado', 'uq_ruta_version_actual'):
        if has_index(bind, 'ruta_versiones', index):
            op.drop_index(index, table_name='ruta_versiones')
    if has_table(bind, 'ruta_versiones'):
        op.drop_table('ruta_versiones')
    if has_column(bind, 'procesos_produccion', 'cuenta_avance_fisico'):
        op.drop_column('procesos_produccion', 'cuenta_avance_fisico')
