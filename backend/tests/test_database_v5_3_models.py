from datetime import datetime

import pytest
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.catalogo_ot import (
    BloqueoOT,
    CatalogoOT,
    CatalogoOTV5,
    SystemInstallation,
    SystemModule,
)
from models.produccion import (
    PackingList,
    PackingListV5,
    PackingListRevision,
    PackingListRevisionItem,
)


def test_core_module_cannot_be_disabled(app):
    with app.app_context():
        db.session.add(SystemInstallation(id=1, organization_name='TSM Core Test'))
        db.session.add(SystemModule(
            installation_id=1,
            module_key='core',
            name='Core',
            classification='CORE',
            enabled=False,
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_installation_is_a_singleton(app):
    with app.app_context():
        db.session.add(SystemInstallation(id=2, organization_name='Invalid'))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def _lifecycle(work_order_code='2026-TEST'):
    """Lifecycle row for an OT; catalogo_ot itself stays structurally frozen."""
    order = CatalogoOT.query.filter_by(ot=work_order_code).one()
    row = db.session.get(CatalogoOTV5, order.item)
    if row is None:
        row = CatalogoOTV5(ot_id=order.item)
        db.session.add(row)
        db.session.flush()
    return row


def test_operational_lifecycle_rejects_unknown_values(app):
    with app.app_context():
        _lifecycle().estado_operacional = 'ARCHIVADA'
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_cancelled_work_order_requires_snapshot_and_reason(app):
    with app.app_context():
        _lifecycle().estado_operacional = 'CANCELADA'
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()

        lifecycle = _lifecycle()
        lifecycle.estado_operacional = 'CANCELADA'
        lifecycle.motivo_cancelacion = 'Cancelación sintética de prueba'
        lifecycle.cancelada_por_nombre = 'Usuario de prueba'
        lifecycle.fecha_cancelacion = datetime(2026, 8, 30, 12, 0)
        db.session.commit()


def test_catalogo_ot_stays_structurally_frozen(app):
    """The V5 lifecycle must never reappear as columns on the work order."""
    with app.app_context():
        columns = set(CatalogoOT.__table__.columns.keys())
        assert columns == {
            'item', 'ot', 'cliente', 'fecha_iniciado', 'fecha_termino',
            'descripcion', 'estado', 'version', 'process_weights',
            'active_processes', 'archivado', 'fecha_archivado',
            'archivado_por_id', 'fecha_actualizacion',
        }
        for forbidden in (
            'estado_operacional', 'motivo_cancelacion', 'cancelada_por_id',
            'cancelada_por_nombre', 'fecha_cancelacion',
        ):
            assert forbidden not in columns
        assert CatalogoOTV5.__tablename__ == 'ot_ciclo_vida'


def test_import_revision_requires_an_import_record(app, ids):
    with app.app_context():
        db.session.add(PackingListRevision(
            pl_id=ids['packing_list'],
            origen_revision='IMPORTACION',
            numero_revision=1,
            estado='ACTIVA',
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_only_one_active_revision_is_allowed(app, ids):
    with app.app_context():
        db.session.add_all([
            PackingListRevision(
                pl_id=ids['packing_list'], origen_revision='MIGRACION',
                numero_revision=1, estado='ACTIVA',
            ),
            PackingListRevision(
                pl_id=ids['packing_list'], origen_revision='MANUAL',
                numero_revision=2, estado='ACTIVA',
            ),
        ])
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_only_supply_categories_can_be_warehouse_managed(app, ids):
    with app.app_context():
        revision = PackingListRevision(
            pl_id=ids['packing_list'],
            origen_revision='MIGRACION',
            numero_revision=1,
            estado='ACTIVA',
        )
        db.session.add(revision)
        db.session.flush()
        db.session.add(PackingListRevisionItem(
            revision_id=revision.id,
            linea_numero=1,
            marca='FAB-TEST',
            cantidad=1,
            categoria='FABRICACION',
            gestionable_almacen=True,
            unidad='UND',
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_revision_line_number_is_unique_within_revision(app, ids):
    with app.app_context():
        revision = PackingListRevision(
            pl_id=ids['packing_list'], origen_revision='MIGRACION',
            numero_revision=1, estado='ACTIVA',
        )
        db.session.add(revision)
        db.session.flush()
        for mark in ('LINE-A', 'LINE-B'):
            db.session.add(PackingListRevisionItem(
                revision_id=revision.id,
                linea_numero=1,
                marca=mark,
                cantidad=1,
                categoria='FABRICACION',
                unidad='UND',
            ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_resolved_block_requires_resolution_details(app, ids):
    with app.app_context():
        db.session.add(BloqueoOT(
            ot_id=ids['ot'],
            motivo='Bloqueo sintético',
            resuelto=True,
            fecha_resolucion=datetime(2026, 8, 30, 12, 0),
        ))
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_packing_list_v5_state_is_exposed_without_removing_legacy(app):
    with app.app_context():
        packing_list = PackingListV5.query.filter_by(nombre='PL DE PRUEBA').one()
        assert packing_list.estado == 'BORRADOR'
        assert packing_list.archivado is False
