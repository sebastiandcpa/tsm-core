"""El origen de una OT: cuándo se creó, qué documento la originó, qué prometió.

Ninguna de las tres cosas existía. ``catalogo_ot`` está congelada, así que
viven en su satélite ``ot_origen``.

Lo que estas pruebas protegen de verdad es ``comp_termino_original``: si se
pudiera reescribir volveríamos al punto de partida —una reprogramación
mejorando por decreto el cumplimiento frente al cliente— con una tabla más.
"""

from datetime import date

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT, OTOrigen
from models.usuario import RolSistema, Usuario
from services import work_order_service
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


def _payload(**overrides):
    """El documento real de la OT 2026-0133, campo por campo."""
    body = {
        'ot': '2026-0133',
        'cliente': 'MORA HOUSE CONSTRUCTOR S.A.C.',
        'descripcion': 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV.',
        'fecha_iniciado': '2026-09-11',
        'fecha_termino': '2026-09-13',
        'estado': 'No Empezado',
        'doc_tipo': 'ORDEN DE TRABAJO',
        'doc_numero': '2026-0133',
        'doc_fecha_emision': '2026-09-11',
        'doc_fecha_inicio': '2026-09-11',
        'doc_fecha_termino': '2026-09-13',
        'area_responsable': 'PRODUCCIÓN',
        'lugar_entrega': 'TOP SOLUTION',
    }
    body.update(overrides)
    return body


def _origin(app, ot_code='2026-0133'):
    with app.app_context():
        order = CatalogoOT.query.filter_by(ot=ot_code).one()
        return db.session.get(OTOrigen, order.item)


# --- el alta -----------------------------------------------------------------

def test_creating_an_order_records_when_it_was_created(
    app, client, login, ids, admin, migrated_schema,
):
    """La pregunta que el sistema no podía responder."""
    session = login('admin')

    assert session.post('/api/v1/orders', json=_payload()).status_code in (200, 201)

    origin = _origin(app)
    assert origin is not None
    assert origin.fecha_creacion_ot is not None
    # La de una OT recién creada es el dato, no una aproximación.
    assert origin.fecha_creacion_estimada is False


def test_the_origin_document_is_no_longer_discarded(
    app, client, login, ids, admin, migrated_schema,
):
    """El formulario «ORDEN DE TRABAJO» traía todo esto y se tiraba entero."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())

    origin = _origin(app)
    assert origin.doc_tipo == 'ORDEN DE TRABAJO'
    assert origin.doc_numero == '2026-0133'
    assert origin.doc_fecha_emision == date(2026, 9, 11)
    assert origin.area_responsable == 'PRODUCCIÓN'
    assert origin.lugar_entrega == 'TOP SOLUTION'


def test_the_original_commitment_is_captured_at_creation(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())

    origin = _origin(app)
    assert origin.comp_termino_original == date(2026, 9, 13)
    assert origin.comp_termino_incierto is False


def test_an_order_can_be_created_without_the_document_at_hand(
    app, client, login, ids, admin, migrated_schema,
):
    """Los datos del documento son opcionales; el alta no depende de tenerlo."""
    session = login('admin')
    response = session.post('/api/v1/orders', json=_payload(
        doc_tipo='', doc_numero='', doc_fecha_emision='',
        area_responsable='', lugar_entrega='',
    ))

    assert response.status_code in (200, 201), response.get_data(as_text=True)
    origin = _origin(app)
    assert origin.doc_numero is None
    assert origin.comp_termino_original == date(2026, 9, 13)


def test_a_malformed_issue_date_is_refused(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    response = session.post(
        '/api/v1/orders', json=_payload(doc_fecha_emision='11/09/2026'),
    )

    assert response.status_code == 400
    assert 'AAAA-MM-DD' in response.get_data(as_text=True)


# --- inmutabilidad, que es el punto ------------------------------------------

def test_the_original_commitment_cannot_be_rewritten(
    app, client, login, ids, admin, migrated_schema,
):
    """Sin esto volveríamos al punto de partida, con una tabla más."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())

    with app.app_context():
        order = CatalogoOT.query.filter_by(ot='2026-0133').one()
        origin = db.session.get(OTOrigen, order.item)
        origin.comp_termino_original = date(2026, 12, 31)
        with pytest.raises(ValueError, match='inmutable'):
            db.session.commit()
        db.session.rollback()

    assert _origin(app).comp_termino_original == date(2026, 9, 13)


def test_the_creation_date_cannot_be_rewritten(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())
    before = _origin(app).fecha_creacion_ot

    with app.app_context():
        order = CatalogoOT.query.filter_by(ot='2026-0133').one()
        origin = db.session.get(OTOrigen, order.item)
        origin.fecha_creacion_ot = None
        with pytest.raises(ValueError, match='inmutable'):
            db.session.commit()
        db.session.rollback()

    assert _origin(app).fecha_creacion_ot == before


def test_the_rest_of_the_origin_can_still_be_corrected(
    app, client, login, ids, admin, migrated_schema,
):
    """Una transcripción mal hecha del documento debe poder arreglarse."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload(doc_numero='2026-0313'))

    with app.app_context():
        order = CatalogoOT.query.filter_by(ot='2026-0133').one()
        origin = db.session.get(OTOrigen, order.item)
        origin.doc_numero = '2026-0133'
        db.session.commit()

    assert _origin(app).doc_numero == '2026-0133'


# --- reprogramar no toca el original -----------------------------------------

def test_reprogramming_leaves_the_original_commitment_alone(
    app, client, login, ids, admin, migrated_schema,
):
    """La comprobación de extremo a extremo de todo el diseño."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())
    with app.app_context():
        created_id = CatalogoOT.query.filter_by(ot='2026-0133').one().item

    response = session.patch(
        f'/api/v1/orders/{created_id}',
        json=_payload(
            fecha_termino='2026-09-20',
            expected_version=1,
            motivo='Ampliación de alcance autorizada por el cliente.',
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    with app.app_context():
        assert db.session.get(
            CatalogoOT, created_id
        ).fecha_termino == date(2026, 9, 20)
        commitment = work_order_service.original_commitment(created_id)
    assert commitment['fecha'] == date(2026, 9, 13)
    assert commitment['incierto'] is False


# --- esquema anterior --------------------------------------------------------

def test_without_the_table_creation_still_works(app, client, login, ids, admin):
    """Sin la revisión 0039 no hay dónde escribir, y el alta no puede romperse."""
    session = login('admin')

    response = session.post('/api/v1/orders', json=_payload())

    assert response.status_code in (200, 201), response.get_data(as_text=True)
    with app.app_context():
        assert CatalogoOT.query.filter_by(ot='2026-0133').one() is not None
        assert work_order_service.original_commitment(ids['ot']) is None


# --- completar lo que faltaba ------------------------------------------------

def test_a_later_edit_fills_in_what_the_document_was_missing(
    app, client, login, ids, admin, migrated_schema,
):
    """El origen sólo se escribía en el alta, y ese hueco sería permanente."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload(doc_numero='', lugar_entrega=''))
    with app.app_context():
        created_id = CatalogoOT.query.filter_by(ot='2026-0133').one().item

    response = session.patch(
        f'/api/v1/orders/{created_id}',
        json=_payload(expected_version=1),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    origin = _origin(app)
    assert origin.doc_numero == '2026-0133'
    assert origin.lugar_entrega == 'TOP SOLUTION'


def test_an_edit_never_overwrites_an_already_transcribed_value(
    app, client, login, ids, admin, migrated_schema,
):
    """Corregir una transcripción es otra cosa y necesita su propio motivo."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())
    with app.app_context():
        created_id = CatalogoOT.query.filter_by(ot='2026-0133').one().item

    session.patch(
        f'/api/v1/orders/{created_id}',
        json=_payload(expected_version=1, doc_numero='OTRO-NUMERO'),
    )

    assert _origin(app).doc_numero == '2026-0133'


# --- lo que ve el formulario -------------------------------------------------

def test_the_order_resource_publishes_the_origin(
    app, client, login, ids, admin, migrated_schema,
):
    """Sin esto el formulario de edición mostraría los campos vacíos."""
    session = login('admin')
    session.post('/api/v1/orders', json=_payload())
    with app.app_context():
        created_id = CatalogoOT.query.filter_by(ot='2026-0133').one().item

    origin = session.get(f'/api/v1/orders/{created_id}').get_json()['data']['origin']

    assert origin['doc_numero'] == '2026-0133'
    assert origin['comp_termino_original'] == '2026-09-13'
    assert origin['comp_termino_incierto'] is False
    assert origin['fecha_creacion_estimada'] is False
