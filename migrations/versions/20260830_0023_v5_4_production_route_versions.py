"""V5.4 immutable production route versions.

Revision ID: 20260830_0023
Revises: 20260830_0022
"""

from alembic import op
import sqlalchemy as sa


revision = '20260830_0023'
down_revision = '20260830_0022'
branch_labels = None
depends_on = None


def upgrade():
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
    op.create_index(
        'uq_ruta_version_actual',
        'ruta_versiones',
        ['ruta_id'],
        unique=True,
        postgresql_where=sa.text('es_actual'),
    )
    op.create_index(
        'ix_ruta_versiones_ruta_estado',
        'ruta_versiones',
        ['ruta_id', 'estado'],
    )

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
    op.create_index(
        'ix_ruta_version_procesos_version_orden',
        'ruta_version_procesos',
        ['ruta_version_id', 'orden'],
    )

    op.add_column(
        'componentes_ot',
        sa.Column('ruta_version_id', sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        'fk_componentes_ot_ruta_version',
        'componentes_ot',
        'ruta_versiones',
        ['ruta_version_id'],
        ['id'],
        ondelete='RESTRICT',
    )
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

        CREATE TRIGGER trg_guard_published_route_step
        BEFORE INSERT OR UPDATE OR DELETE ON ruta_version_procesos
        FOR EACH ROW EXECUTE FUNCTION tsm_guard_published_route_step();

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

        CREATE TRIGGER trg_guard_published_route_identity
        BEFORE UPDATE ON ruta_versiones
        FOR EACH ROW EXECUTE FUNCTION tsm_guard_published_route_identity();
    """)


def downgrade():
    op.execute('DROP TRIGGER IF EXISTS trg_guard_published_route_identity ON ruta_versiones')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_published_route_identity()')
    op.execute('DROP TRIGGER IF EXISTS trg_guard_published_route_step ON ruta_version_procesos')
    op.execute('DROP FUNCTION IF EXISTS tsm_guard_published_route_step()')
    op.drop_index('ix_componentes_ot_ruta_version', table_name='componentes_ot')
    op.drop_constraint(
        'fk_componentes_ot_ruta_version', 'componentes_ot', type_='foreignkey'
    )
    op.drop_column('componentes_ot', 'ruta_version_id')
    op.drop_index(
        'ix_ruta_version_procesos_version_orden',
        table_name='ruta_version_procesos',
    )
    op.drop_table('ruta_version_procesos')
    op.drop_index('ix_ruta_versiones_ruta_estado', table_name='ruta_versiones')
    op.drop_index('uq_ruta_version_actual', table_name='ruta_versiones')
    op.drop_table('ruta_versiones')
    op.drop_column('procesos_produccion', 'cuenta_avance_fisico')
