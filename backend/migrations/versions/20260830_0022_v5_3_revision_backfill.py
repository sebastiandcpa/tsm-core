"""V5.3 idempotent V4 packing-list revision snapshot.

Revision ID: 20260830_0022
Revises: 20260830_0021

Reconciled: this is the only revision in the chain that materializes a full
snapshot of real component data, so it validates the live rows *before* it
mutates anything.  A database that cannot produce a faithful snapshot aborts
with a precise explanation instead of applying a partial backfill.  Existing
components are never deleted, rebuilt or renumbered.
"""

from alembic import op
import sqlalchemy as sa

from utils.migration_introspection import has_column, has_constraint


revision = '20260830_0022'
down_revision = '20260830_0021'
branch_labels = None
depends_on = None


# Each probe returns the number of offending rows plus a sample identifier, so
# the failure message points at real data instead of a generic constraint name.
PREFLIGHT_PROBES = (
    (
        'componentes_ot sin packing list asociado',
        """
        SELECT count(*), min(c.id)
        FROM componentes_ot c
        LEFT JOIN packing_lists pl ON pl.id = c.pl_id
        WHERE pl.id IS NULL
        """,
        'La revisión inmutable exige que todo elemento pertenezca a un '
        'Packing List. Reasigna o depura estos elementos antes de migrar.',
    ),
    (
        'componentes_ot sin marca',
        """
        SELECT count(*), min(id) FROM componentes_ot
        WHERE marca IS NULL OR btrim(marca) = ''
        """,
        'packing_list_revision_items.marca es obligatorio. Completa la marca '
        'de estos elementos antes de migrar.',
    ),
    (
        'componentes_ot con cantidad inválida',
        """
        SELECT count(*), min(id) FROM componentes_ot
        WHERE cantidad IS NULL OR cantidad < 0
        """,
        'packing_list_revision_items.cantidad debe ser un valor >= 0. '
        'Corrige estas cantidades antes de migrar.',
    ),
)


def _preflight(connection):
    failures = []
    for label, query, guidance in PREFLIGHT_PROBES:
        total, sample = connection.execute(sa.text(query)).one()
        if total:
            failures.append(
                f'- {label}: {total} fila(s) (ej. id={sample}). {guidance}'
            )
    if failures:
        raise RuntimeError(
            'La migración 20260830_0022 se detuvo ANTES de modificar datos '
            'porque el estado real no permite construir una revisión fiel:\n'
            + '\n'.join(failures)
            + '\nNo se aplicó ningún cambio. Corrige los datos y reintenta.'
        )


def _backfill_sql():
    return """
        INSERT INTO packing_list_revisions
            (pl_id, importacion_id, origen_revision, numero_revision, estado,
             metadata_json)
        SELECT
            pl.id,
            NULL,
            'MIGRACION',
            COALESCE((SELECT MAX(rn.numero_revision)
                      FROM packing_list_revisions rn
                      WHERE rn.pl_id = pl.id), 0) + 1,
            'ACTIVA',
            jsonb_build_object('v4_snapshot', true)
        FROM packing_lists pl
        WHERE NOT EXISTS (
            SELECT 1
            FROM packing_list_revisions existing
            WHERE existing.pl_id = pl.id
              AND existing.origen_revision = 'MIGRACION'
              AND existing.metadata_json @> '{"v4_snapshot": true}'::jsonb
        );

        WITH ordered_components AS (
            SELECT
                component.*,
                revision.id AS revision_id,
                ROW_NUMBER() OVER (
                    PARTITION BY component.pl_id
                    ORDER BY component.fila_origen NULLS LAST, component.id
                )::integer AS linea_numero
            FROM componentes_ot component
            JOIN packing_list_revisions revision
              ON revision.pl_id = component.pl_id
             AND revision.origen_revision = 'MIGRACION'
             AND revision.metadata_json @> '{"v4_snapshot": true}'::jsonb
        )
        INSERT INTO packing_list_revision_items (
            revision_id, linea_numero, fila_origen, clave_origen,
            marca, cantidad, descripcion, categoria, subcategoria,
            gestionable_almacen, unidad, ubicacion_referencia, perfil, material,
            longitud_mm, area_unitaria_m2, area_total_m2,
            peso_unitario_kg, peso_total_kg, metadata_json
        )
        SELECT
            revision_id,
            linea_numero,
            fila_origen,
            'V4_COMPONENT:' || id,
            marca,
            cantidad::numeric(14,3),
            descripcion,
            CASE
                WHEN upper(coalesce(categoria, '')) IN
                     ('FABRICACION','PERNERIA','SUMINISTRO','OTRO')
                THEN upper(categoria)
                ELSE 'OTRO'
            END,
            subcategoria,
            upper(coalesce(categoria, '')) = 'PERNERIA',
            coalesce(nullif(unidad, ''), 'UND'),
            ubicacion,
            perfil,
            material,
            longitud_mm,
            area_unitaria_m2,
            area_total_m2,
            peso_unitario_kg,
            peso_total_kg,
            jsonb_build_object(
                'source', 'V4_COMPONENT',
                'legacy_component_id', id,
                'legacy_tipo', tipo,
                'legacy_estado_suministro', estado_suministro
            )
        FROM ordered_components
        ON CONFLICT (revision_id, clave_origen) DO NOTHING;

        UPDATE componentes_ot component
        SET revision_item_id = item.id
        FROM packing_list_revision_items item
        JOIN packing_list_revisions revision ON revision.id = item.revision_id
        WHERE revision.pl_id = component.pl_id
          AND revision.origen_revision = 'MIGRACION'
          AND revision.metadata_json @> '{"v4_snapshot": true}'::jsonb
          AND item.clave_origen = 'V4_COMPONENT:' || component.id
          AND component.revision_item_id IS DISTINCT FROM item.id;
    """


def _assert_complete(connection):
    total, sample = connection.execute(sa.text(
        'SELECT count(*), min(id) FROM componentes_ot '
        'WHERE revision_item_id IS NULL'
    )).one()
    if total:
        raise RuntimeError(
            'La migración 20260830_0022 dejó '
            f'{total} elemento(s) sin revisión (ej. id={sample}). '
            'La transacción se revierte completa; no hay aplicación parcial.'
        )


def upgrade():
    bind = op.get_bind()

    # Validate first: nothing below this point runs on unusable data.
    _preflight(bind)

    if not has_column(bind, 'componentes_ot', 'revision_item_id'):
        op.add_column(
            'componentes_ot',
            sa.Column('revision_item_id', sa.Integer(), nullable=True),
        )
    if not has_constraint(
        bind, 'componentes_ot', 'fk_componentes_ot_revision_item'
    ):
        op.create_foreign_key(
            'fk_componentes_ot_revision_item',
            'componentes_ot', 'packing_list_revision_items',
            ['revision_item_id'], ['id'], ondelete='RESTRICT',
        )
    if not has_constraint(
        bind, 'componentes_ot', 'uq_componentes_ot_revision_item'
    ):
        op.create_unique_constraint(
            'uq_componentes_ot_revision_item',
            'componentes_ot', ['revision_item_id'],
        )

    op.execute(_backfill_sql())
    _assert_complete(bind)


def downgrade():
    bind = op.get_bind()
    if has_constraint(
        bind, 'componentes_ot', 'uq_componentes_ot_revision_item'
    ):
        op.drop_constraint(
            'uq_componentes_ot_revision_item', 'componentes_ot', type_='unique'
        )
    if has_constraint(
        bind, 'componentes_ot', 'fk_componentes_ot_revision_item'
    ):
        op.drop_constraint(
            'fk_componentes_ot_revision_item',
            'componentes_ot',
            type_='foreignkey',
        )
    if has_column(bind, 'componentes_ot', 'revision_item_id'):
        op.drop_column('componentes_ot', 'revision_item_id')
