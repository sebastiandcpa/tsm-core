"""Qué garantiza el rastro de auditoría.

La tabla ``eventos_auditoria`` llevaba desde la revisión 0020 con las columnas
exactas que hacen falta —``antes_json``, ``despues_json``, ``motivo``, actor y
``request_id``— y sin una sola escritura. Estas pruebas fijan el contrato del
servicio que por fin la usa: qué se puede registrar, qué no se puede registrar
sin explicación, y qué no se puede deshacer después.
"""

import pytest

from db_config import db
from models.catalogo_ot import EventoAuditoria
from models.produccion import BitacoraOT
from services import audit_trail
from services.audit_trail import AuditTrailError


@pytest.fixture()
def actor(app, ids):
    from models.usuario import Usuario

    with app.app_context():
        yield db.session.get(Usuario, ids['users']['editor'])


def _events(app):
    with app.app_context():
        return EventoAuditoria.query.order_by(EventoAuditoria.id.asc()).all()


# --- vocabulario -------------------------------------------------------------

def test_an_unknown_action_is_refused_instead_of_stored(app, migrated_schema, ids):
    """Una acción mal escrita debe romper, no crear una fila invisible.

    Si el vocabulario fuera abierto, ``OT_REPOGRAMADA`` se guardaría sin más y
    nadie volvería a encontrar ese evento: no aparece al filtrar por la acción
    correcta y no falla en ninguna parte.
    """
    with app.app_context():
        with pytest.raises(AuditTrailError):
            audit_trail.record(
                'OT_REPOGRAMADA', entidad_tipo='catalogo_ot', ot_id=ids['ot'],
            )

    assert _events(app) == []


def test_every_declared_action_can_actually_be_recorded(app, migrated_schema, ids):
    """El vocabulario y lo que el servicio acepta no pueden divergir."""
    with app.app_context():
        for accion in sorted(audit_trail.ACCIONES):
            audit_trail.record(
                accion,
                entidad_tipo='catalogo_ot',
                entidad_id=ids['ot'],
                ot_id=ids['ot'],
                motivo='motivo de prueba',
            )
        db.session.commit()

    assert {event.accion for event in _events(app)} == audit_trail.ACCIONES


# --- el motivo ---------------------------------------------------------------

@pytest.mark.parametrize('accion', sorted(audit_trail.MOTIVO_OBLIGATORIO))
def test_a_change_that_needs_an_explanation_cannot_be_recorded_without_one(
    app, migrated_schema, ids, accion,
):
    """La columna admite NULL; la regla vive en el servicio.

    El caso que la motiva es la reprogramación: mover la fecha de término sin
    decir por qué convierte el indicador de cumplimiento en un número sin
    historia.
    """
    with app.app_context():
        with pytest.raises(AuditTrailError):
            audit_trail.record(
                accion, entidad_tipo='catalogo_ot', ot_id=ids['ot'], motivo='   ',
            )

    assert _events(app) == []


# --- el delta ----------------------------------------------------------------

def test_only_the_fields_that_changed_are_stored(app, migrated_schema, ids, actor):
    from datetime import date

    with app.app_context():
        audit_trail.record_change(
            'OT_REPROGRAMADA',
            entidad_tipo='catalogo_ot',
            entidad_id=ids['ot'],
            ot_id=ids['ot'],
            before={'fecha_termino': date(2026, 9, 13), 'cliente': 'MORA HOUSE'},
            after={'fecha_termino': date(2026, 9, 16), 'cliente': 'MORA HOUSE'},
            motivo='Ampliación de alcance solicitada por el cliente.',
            actor=actor,
        )
        db.session.commit()

    event = _events(app)[0]
    assert event.antes_json == {'fecha_termino': '2026-09-13'}
    assert event.despues_json == {'fecha_termino': '2026-09-16'}
    assert 'cliente' not in event.despues_json


def test_saving_without_changing_anything_writes_no_event(app, migrated_schema, ids):
    """Un evento que dice «alguien guardó sin modificar» diluye a los que importan."""
    with app.app_context():
        result = audit_trail.record_change(
            'OT_PLAN_MODIFICADO',
            entidad_tipo='ot_produccion_meta',
            ot_id=ids['ot'],
            before={'plan_inicio': '2026-09-12'},
            after={'plan_inicio': '2026-09-12'},
        )
        db.session.commit()

    assert result is None
    assert _events(app) == []


def test_dates_and_decimals_survive_the_json_column(app, migrated_schema, ids):
    """Son justo los tipos que aparecen en un diff de fechas y pesos.

    El decimal se guarda como texto a propósito: un peso de cuatro decimales
    convertido a ``float`` deja de ser el número que el operador escribió.
    """
    from datetime import date, datetime
    from decimal import Decimal

    with app.app_context():
        audit_trail.record(
            'PL_CORREGIDO',
            entidad_tipo='componentes_ot',
            entidad_id=ids['component'],
            ot_id=ids['ot'],
            motivo='Corrección de peso tras verificación en balanza.',
            antes={'peso': Decimal('448.5000'), 'fecha': date(2026, 9, 11)},
            despues={'peso': Decimal('451.2500'), 'momento': datetime(2026, 9, 12, 8, 35)},
        )
        db.session.commit()

    event = _events(app)[0]
    assert event.antes_json == {'peso': '448.5000', 'fecha': '2026-09-11'}
    assert event.despues_json['peso'] == '451.2500'
    assert event.despues_json['momento'] == '2026-09-12T08:35:00'


# --- actor, petición y evidencia ---------------------------------------------

def test_the_event_records_who_and_which_request(app, migrated_schema, ids):
    """``request_id`` ya lo pone el logging en ``g``; el evento debe recogerlo.

    Es lo que permite atar un cambio de fecha a la petición concreta que lo
    causó cuando hay varias personas trabajando a la vez.
    """
    from models.usuario import Usuario

    with app.test_request_context(headers={'X-Request-ID': 'peticion-conocida'}):
        # `before_request` es quien pone `g.request_id`, y un contexto de
        # prueba no lo ejecuta solo. Invocarlo es lo que hace que esta prueba
        # ejerza la cañería real en vez de un valor puesto a mano.
        app.preprocess_request()
        audit_trail.record(
            'OT_CERRADA',
            entidad_tipo='ot_ciclo_vida',
            entidad_id=ids['ot'],
            ot_id=ids['ot'],
            actor=db.session.get(Usuario, ids['users']['admin']),
        )
        db.session.commit()

    event = _events(app)[0]
    assert event.request_id == 'peticion-conocida'
    assert event.usuario_id == ids['users']['admin']
    assert event.actor_nombre == 'Admin'


def test_evidence_travels_in_the_metadata(app, migrated_schema, ids):
    """El documento que autoriza el cambio es parte del cambio."""
    with app.app_context():
        audit_trail.record(
            'OT_REPROGRAMADA',
            entidad_tipo='catalogo_ot',
            entidad_id=ids['ot'],
            ot_id=ids['ot'],
            motivo='Parada por falta de material.',
            metadata={'documento_id': 'ORD-2026-0133', 'bloqueo_id': 7},
        )
        db.session.commit()

    event = _events(app)[0]
    assert event.metadata_json == {'documento_id': 'ORD-2026-0133', 'bloqueo_id': 7}


# --- un solo escritor para la linea legible ----------------------------------

def test_the_readable_line_comes_from_the_same_call(app, migrated_schema, ids, actor):
    """Mientras mensaje y evento se escriban por separado, puede faltar uno."""
    with app.app_context():
        before = BitacoraOT.query.filter_by(ot_id=ids['ot']).count()
        audit_trail.record(
            'OT_REPROGRAMADA',
            entidad_tipo='catalogo_ot',
            entidad_id=ids['ot'],
            ot_id=ids['ot'],
            motivo='Reprogramación autorizada.',
            actor=actor,
            bitacora='Reprogramó la fecha de término del 13/09/2026 al 16/09/2026.',
        )
        db.session.commit()

        entries = BitacoraOT.query.filter_by(ot_id=ids['ot']).all()

    assert len(entries) == before + 1
    assert entries[-1].tipo == 'audit'
    assert '13/09/2026' in entries[-1].mensaje


# --- append-only -------------------------------------------------------------

def test_a_recorded_event_cannot_be_edited(app, migrated_schema, ids):
    with app.app_context():
        audit_trail.record(
            'OT_CREADA', entidad_tipo='catalogo_ot', entidad_id=ids['ot'], ot_id=ids['ot'],
        )
        db.session.commit()

        event = EventoAuditoria.query.one()
        event.motivo = 'otra cosa'
        with pytest.raises(ValueError, match='append-only'):
            db.session.commit()
        db.session.rollback()

    assert _events(app)[0].motivo is None


def test_a_recorded_event_cannot_be_deleted(app, migrated_schema, ids):
    with app.app_context():
        audit_trail.record(
            'OT_CREADA', entidad_tipo='catalogo_ot', entidad_id=ids['ot'], ot_id=ids['ot'],
        )
        db.session.commit()

        db.session.delete(EventoAuditoria.query.one())
        with pytest.raises(ValueError, match='append-only'):
            db.session.commit()
        db.session.rollback()

    assert len(_events(app)) == 1


# --- esquema antiguo ---------------------------------------------------------

def test_without_the_revision_label_the_event_is_still_written(app, ids):
    """Lo que decide es que la tabla exista, no la etiqueta de Alembic.

    Una base creada con ``create_all`` —como la de esta suite— tiene la tabla
    sin ``alembic_version``. Antes el evento se descartaba con una advertencia
    y el cambio se guardaba igual: historial perdido en una base que podía
    guardarlo.
    """
    with app.app_context():
        evento = audit_trail.record('OT_CREADA', entidad_tipo='catalogo_ot', ot_id=ids['ot'])
        db.session.commit()

    assert evento is not None
    assert len(_events(app)) == 1


def test_without_the_table_the_change_is_refused_not_saved(app, ids, login):
    """Sin dónde registrar el historial, el cambio no se guarda.

    Se escucha al logger de la aplicación directamente porque tiene
    ``propagate = False`` y su manejador tomó ``sys.stderr`` al construirse la
    aplicación, así que ni ``caplog`` ni la captura de pytest lo alcanzan.
    """
    import logging

    from models.requerimiento import Requerimiento
    from utils.production_schema import ensure_production_storage_schema

    recogidos = []

    class _Escucha(logging.Handler):
        def emit(self, record):
            recogidos.append(record.getMessage())

    with app.app_context():
        ensure_production_storage_schema()
        EventoAuditoria.__table__.drop(db.engine)
    escucha = _Escucha(level=logging.ERROR)
    app.logger.addHandler(escucha)
    try:
        with app.app_context(), pytest.raises(audit_trail.AuditTrailError):
            audit_trail.record('OT_CREADA', entidad_tipo='catalogo_ot', ot_id=ids['ot'])
        response = login('admin').post('/api/v1/requirements', json={
            'numero': 'REQ-SIN-HISTORIAL', 'fecha': '2026-09-10', 'tipo': 'SERVICIO',
            'detalles': [{'nombre': 'Galvanizado'}],
        })
    finally:
        app.logger.removeHandler(escucha)

    assert response.status_code == 500
    with app.app_context():
        assert Requerimiento.query.filter_by(numero='REQ-SIN-HISTORIAL').count() == 0
    assert any('audit_event_refused_schema_too_old' in line for line in recogidos), recogidos


# --- lectura -----------------------------------------------------------------

def test_the_history_of_an_order_comes_back_newest_first(app, migrated_schema, ids):
    with app.app_context():
        for accion in ('OT_CREADA', 'OT_REPROGRAMADA', 'OT_CERRADA'):
            audit_trail.record(
                accion,
                entidad_tipo='catalogo_ot',
                entidad_id=ids['ot'],
                ot_id=ids['ot'],
                motivo='motivo',
            )
        db.session.commit()

        history = audit_trail.events_for_order(ids['ot'])
        filtered = audit_trail.events_for_order(
            ids['ot'], acciones=['OT_REPROGRAMADA'],
        )

    assert [event.accion for event in history] == [
        'OT_CERRADA', 'OT_REPROGRAMADA', 'OT_CREADA',
    ]
    assert [event.accion for event in filtered] == ['OT_REPROGRAMADA']
