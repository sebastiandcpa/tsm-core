from sqlalchemy import select, text

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AsignacionPersonalProceso,
    AvanceElementoProceso,
    ComponenteOT,
    ImportacionPackingList,
    PackingList,
    ProcesoProduccion,
)
from utils.schema_capabilities import (
    get_schema_capabilities,
    reset_schema_capabilities,
)


def _compiled_select(model):
    return str(select(model).compile(compile_kwargs={'literal_binds': True}))


def test_legacy_entity_reads_defer_columns_that_do_not_exist_in_v4(app):
    with app.app_context():
        statements = {
            CatalogoOT: _compiled_select(CatalogoOT),
            PackingList: _compiled_select(PackingList),
            ImportacionPackingList: _compiled_select(ImportacionPackingList),
            ComponenteOT: _compiled_select(ComponenteOT),
            ProcesoProduccion: _compiled_select(ProcesoProduccion),
            AvanceElementoProceso: _compiled_select(AvanceElementoProceso),
            AsignacionPersonalProceso: _compiled_select(
                AsignacionPersonalProceso
            ),
        }
        for column in (
            'estado_operacional', 'motivo_cancelacion', 'cancelada_por_id',
            'cancelada_por_nombre', 'fecha_cancelacion',
        ):
            assert f'catalogo_ot.{column}' not in statements[CatalogoOT]
        assert 'packing_lists.estado' not in statements[PackingList]
        for column in (
            'estado', 'site_detectado', 'checksum', 'payload_normalizado',
            'motivo_rechazo', 'fecha_resolucion',
        ):
            assert (
                f'importaciones_packing_list.{column}'
                not in statements[ImportacionPackingList]
            )
        assert (
            'componentes_ot.revision_item_id'
            not in statements[ComponenteOT]
        )
        assert 'componentes_ot.ruta_version_id' not in statements[ComponenteOT]
        assert (
            'procesos_produccion.cuenta_avance_fisico'
            not in statements[ProcesoProduccion]
        )
        assert (
            'avance_elemento_proceso.ruta_version_proceso_id'
            not in statements[AvanceElementoProceso]
        )
        assert (
            'avance_elemento_proceso.estado'
            not in statements[AvanceElementoProceso]
        )
        for column in ('rol_trabajo', 'estado', 'vigente_desde', 'vigente_hasta'):
            assert (
                f'asignaciones_personal_proceso.{column}'
                not in statements[AsignacionPersonalProceso]
            )


def test_v4_serialization_uses_legacy_fields_without_loading_v5(app):
    with app.app_context():
        capabilities = get_schema_capabilities()
        assert capabilities.supports_v5_foundations is False
        assert capabilities.supports_v5_packing_list_revisions is False
        assert capabilities.supports_v5_production_route_versions is False
        assert capabilities.supports_v5_production_execution is False
        assert capabilities.supports_v5_production_backfill is False

        work_order = CatalogoOT.query.filter_by(ot='2026-TEST').one()
        packing_list = PackingList.query.filter_by(nombre='PL DE PRUEBA').one()
        assert not hasattr(work_order, 'estado_operacional')
        assert not hasattr(packing_list, 'estado')

        assert 'estado_operacional' not in work_order.to_dict()
        assert 'estado_v5' not in packing_list.to_dict()
        assert not hasattr(work_order, 'estado_operacional')
        assert not hasattr(packing_list, 'estado')


def test_capabilities_are_derived_from_alembic_revision_once(app):
    with app.app_context():
        db.session.execute(text(
            'CREATE TABLE alembic_version '
            '(version_num VARCHAR(32) NOT NULL PRIMARY KEY)'
        ))
        db.session.execute(text(
            "INSERT INTO alembic_version VALUES ('20260830_0025')"
        ))
        db.session.commit()
        reset_schema_capabilities()
        try:
            capabilities = get_schema_capabilities()
            assert capabilities.alembic_revision == '20260830_0025'
            assert capabilities.supports_v5_foundations is True
            assert capabilities.supports_v5_packing_list_revisions is True
            assert capabilities.supports_v5_production_route_versions is True
            assert capabilities.supports_v5_production_execution is True
            assert capabilities.supports_v5_production_backfill is True
            assert get_schema_capabilities() is capabilities
        finally:
            db.session.execute(text('DROP TABLE alembic_version'))
            db.session.commit()
            reset_schema_capabilities()
