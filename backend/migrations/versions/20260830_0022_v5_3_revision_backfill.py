"""V5.3 idempotent V4 packing-list revision snapshot.

Revision ID: 20260830_0022
Revises: 20260830_0021
"""

from alembic import op
import sqlalchemy as sa


revision = '20260830_0022'
down_revision = '20260830_0021'
branch_labels = None
depends_on = None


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

        DO $$
        BEGIN
            IF EXISTS (
                SELECT 1 FROM componentes_ot WHERE revision_item_id IS NULL
            ) THEN
                RAISE EXCEPTION 'V5.3 backfill left components without revision items';
            END IF;
        END $$;
    """


def upgrade():
    op.add_column(
        'componentes_ot',
        sa.Column('revision_item_id', sa.Integer(), nullable=True),
    )
    op.create_foreign_key(
        'fk_componentes_ot_revision_item',
        'componentes_ot', 'packing_list_revision_items',
        ['revision_item_id'], ['id'], ondelete='RESTRICT',
    )
    op.create_unique_constraint(
        'uq_componentes_ot_revision_item',
        'componentes_ot', ['revision_item_id'],
    )
    op.execute(_backfill_sql())


def downgrade():
    op.drop_constraint('uq_componentes_ot_revision_item', 'componentes_ot', type_='unique')
    op.drop_constraint('fk_componentes_ot_revision_item', 'componentes_ot', type_='foreignkey')
    op.drop_column('componentes_ot', 'revision_item_id')
