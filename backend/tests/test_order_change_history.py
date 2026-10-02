"""Qué queda registrado cuando una OT nace y cuando se le mueve una fecha.

Antes de esto, crear una OT no dejaba ningún rastro —ni bitácora, ni evento, ni
fecha— y reprogramarla escribía una sola línea de prosa con el valor nuevo:
«Actualizó la fecha de término a 15/09/2026». El valor anterior no quedaba en
ninguna parte, así que desde la primera reprogramación el compromiso original
era irrecuperable y el cumplimiento frente al cliente, incalculable.

Estas pruebas fijan lo contrario: la creación deja fecha y actor, y ninguna
fecha se mueve sin que queden el antes, el después y el autor. El motivo
de una corrección de fabricación es opcional.
"""

import pytest

from db_config import db
from models.catalogo_ot import CatalogoOT, EventoAuditoria, OTOrigen, OTPlanificacion
from models.produccion import BitacoraOT
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def admin(app, ids):
    """Administrador con el rol real, no sólo el usuario de prueba."""
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


def _payload(**overrides):
    body = {
        'ot': '2026-0133',
        'cliente': 'MORA HOUSE CONSTRUCTOR S.A.C.',
        'descripcion': 'ADECUACION EN POSTES DE LUMINARIA H= 8MTS GALV.',
        'fecha_iniciado': '2026-09-11',
        'fecha_termino': '2026-09-13',
        'estado': 'No Empezado',
    }
    body.update(overrides)
    return body


def _events(app, accion=None):
    with app.app_context():
        query = EventoAuditoria.query
        if accion:
            query = query.filter_by(accion=accion)
        return query.order_by(EventoAuditoria.id.asc()).all()


# --- creación ----------------------------------------------------------------

def test_creating_an_order_records_when_and_by_whom(
    app, client, login, ids, admin, migrated_schema,
):
    """``catalogo_ot`` está congelada: la fecha de creación vive en el evento.

    Hasta que exista ``ot_origen``, éste es el único sitio del sistema que
    puede responder «¿cuándo se creó esta OT?».
    """
    session = login('admin')
    response = session.post('/api/v1/orders', json=_payload())
    assert response.status_code in (200, 201), response.get_data(as_text=True)

    created = _events(app, 'OT_CREADA')
    assert len(created) == 1
    event = created[0]
    assert event.usuario_id == admin
    assert event.fecha_creacion is not None
    assert event.metadata_json['ot'] == '2026-0133'
    # La instantánea guarda las fechas documentales tal como se transcribieron.
    assert event.despues_json['fecha_termino'] == '2026-09-13'
    assert event.despues_json['cliente'] == 'MORA HOUSE CONSTRUCTOR S.A.C.'


# --- reprogramación por el formulario que usa la SPA -------------------------

def test_correcting_the_fabrication_end_without_a_reason_is_audited(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'],
            fecha_termino='2026-10-15',
            expected_version=order['version'],
        ),
    )

    assert response.status_code == 200
    with app.app_context():
        assert db.session.get(
            CatalogoOT, ids['ot']
        ).fecha_termino.isoformat() == '2026-10-15'
    assert len(_events(app, 'OT_FABRICACION_FECHAS_CORREGIDAS')) == 1


def test_first_fabrication_end_does_not_require_a_reprogramming_reason(
    app, client, login, ids, admin, migrated_schema,
):
    """La copia del fin documental no cuenta como término de fabricación."""
    with app.app_context():
        order = db.session.get(CatalogoOT, ids['ot'])
        # La OT de la suite nace directo en la tabla, sin el origen que crea
        # el servicio de alta: se le da uno con el fin documental copiado.
        origin = db.session.get(OTOrigen, ids['ot'])
        if origin is None:
            origin = OTOrigen(ot_id=order.item)
            db.session.add(origin)
        origin.comp_termino_original = order.fecha_termino
        db.session.commit()

    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']
    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'], fecha_termino='2026-10-15',
            expected_version=order['version'],
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert _events(app, 'OT_REPROGRAMADA') == []


def test_correcting_the_start_date_without_a_reason_is_allowed(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'],
            fecha_iniciado='2026-09-02',
            fecha_termino=order['dates']['end'] or '',
            expected_version=order['version'],
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    with app.app_context():
        assert db.session.get(
            CatalogoOT, ids['ot']
        ).fecha_iniciado.isoformat() == '2026-09-02'
        assert OTPlanificacion.query.filter_by(
            ot_id=ids['ot']
        ).one().plan_inicio_fabricacion.isoformat() == '2026-09-02'


def test_a_reprogramming_keeps_the_previous_date_and_the_reason(
    app, client, login, ids, admin, migrated_schema,
):
    """Es la prueba que hace recuperable el compromiso original."""
    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'],
            fecha_termino='2026-10-15',
            expected_version=order['version'],
            motivo='Ampliación de alcance autorizada por el cliente.',
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    events = _events(app, 'OT_FABRICACION_FECHAS_CORREGIDAS')
    assert len(events) == 1
    assert events[0].antes_json == {'fecha_termino': '2026-09-30'}
    assert events[0].despues_json == {'fecha_termino': '2026-10-15'}
    assert events[0].motivo == 'Ampliación de alcance autorizada por el cliente.'
    assert events[0].usuario_id == admin


def test_the_original_commitment_survives_two_reprogrammings(
    app, client, login, ids, admin, migrated_schema,
):
    """La pregunta que el sistema no podía responder: ¿cuál era el original?

    Se reconstruye leyendo el ``antes_json`` del evento más antiguo, que es
    exactamente lo que la bitácora en prosa no permitía hacer.
    """
    session = login('admin')
    for new_date, reason in (
        ('2026-10-15', 'Falta de material en habilitado.'),
        ('2026-11-02', 'Segunda ampliación de alcance.'),
    ):
        order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']
        response = session.patch(
            f"/api/v1/orders/{ids['ot']}",
            json=_payload(
                ot=order['number'],
                fecha_termino=new_date,
                expected_version=order['version'],
                motivo=reason,
            ),
        )
        assert response.status_code == 200, response.get_data(as_text=True)

    events = _events(app, 'OT_FABRICACION_FECHAS_CORREGIDAS')
    assert len(events) == 2
    original = events[0].antes_json['fecha_termino']
    vigente = events[-1].despues_json['fecha_termino']
    assert original == '2026-09-30'
    assert vigente == '2026-11-02'
    assert [event.motivo for event in events] == [
        'Falta de material en habilitado.', 'Segunda ampliación de alcance.',
    ]


def test_an_edit_that_does_not_move_a_date_needs_no_reason(
    app, client, login, ids, admin, migrated_schema,
):
    """Corregir una descripción no es reprogramar; exigir motivo sería ruido."""
    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'],
            cliente=order['client'],
            estado=order['status'],
            fecha_iniciado=order['dates']['start'],
            fecha_termino=order['dates']['end'],
            descripcion='Descripción corregida',
            expected_version=order['version'],
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert _events(app, 'OT_REPROGRAMADA') == []
    corrections = _events(app, 'OT_DOCUMENTO_CORREGIDO')
    assert len(corrections) == 1
    assert corrections[0].despues_json == {'descripcion': 'Descripción corregida'}


def test_a_correction_and_a_reprogramming_are_two_different_events(
    app, client, login, ids, admin, migrated_schema,
):
    """El formulario las guarda a la vez; no son el mismo hecho.

    Sin separarlas, el conteo de reprogramaciones incluiría cada vez que
    alguien arregla una errata en el cliente.
    """
    session = login('admin')
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    response = session.patch(
        f"/api/v1/orders/{ids['ot']}",
        json=_payload(
            ot=order['number'],
            cliente='MORA HOUSE CONSTRUCTOR S.A.C.',
            fecha_termino='2026-10-15',
            expected_version=order['version'],
            motivo='Reprogramación y corrección del cliente mal transcrito.',
        ),
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert len(_events(app, 'OT_FABRICACION_FECHAS_CORREGIDAS')) == 1
    corrections = _events(app, 'OT_DOCUMENTO_CORREGIDO')
    assert len(corrections) == 1
    assert 'cliente' in corrections[0].despues_json
    assert 'fecha_termino' not in corrections[0].despues_json


# --- la ruta directa de fecha de término -------------------------------------

def test_the_dedicated_end_date_route_also_keeps_the_previous_value(
    app, client, login, ids, admin, migrated_schema,
):
    """Sigue publicada aunque la SPA ya no la use, y destruía lo mismo."""
    session = login('admin')
    with app.app_context():
        version = db.session.get(CatalogoOT, ids['ot']).version

    response = session.put(
        f"/api/produccion/ot/{ids['ot']}/fecha-termino",
        json={
            'fecha_termino': '2026-10-20',
            'expected_version': version,
            'motivo': 'Reprogramación acordada en reunión de obra.',
            'documento': 'ACTA-2026-014',
        },
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    events = _events(app, 'OT_FABRICACION_FECHAS_CORREGIDAS')
    assert len(events) == 1
    assert events[0].antes_json == {'fecha_termino': '2026-09-30'}
    assert events[0].metadata_json['documento'] == 'ACTA-2026-014'


def test_the_dedicated_route_accepts_a_correction_without_a_reason(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    with app.app_context():
        version = db.session.get(CatalogoOT, ids['ot']).version

    response = session.put(
        f"/api/produccion/ot/{ids['ot']}/fecha-termino",
        json={'fecha_termino': '2026-10-20', 'expected_version': version},
    )

    assert response.status_code == 200
    with app.app_context():
        assert db.session.get(
            CatalogoOT, ids['ot']
        ).fecha_termino.isoformat() == '2026-10-20'


def test_saving_the_same_date_is_not_counted_as_a_reprogramming(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    with app.app_context():
        order = db.session.get(CatalogoOT, ids['ot'])
        version, same_date = order.version, order.fecha_termino.isoformat()

    response = session.put(
        f"/api/produccion/ot/{ids['ot']}/fecha-termino",
        json={
            'fecha_termino': same_date,
            'expected_version': version,
            'motivo': 'Confirmación sin cambio.',
        },
    )

    assert response.status_code == 200
    assert _events(app, 'OT_REPROGRAMADA') == []


# --- la linea legible --------------------------------------------------------

def test_the_log_line_now_says_where_the_date_came_from(
    app, client, login, ids, admin, migrated_schema,
):
    """Antes decía sólo el valor nuevo, que es la mitad de la información."""
    session = login('admin')
    with app.app_context():
        before = BitacoraOT.query.filter_by(ot_id=ids['ot']).count()
        version = db.session.get(CatalogoOT, ids['ot']).version

    session.put(
        f"/api/produccion/ot/{ids['ot']}/fecha-termino",
        json={
            'fecha_termino': '2026-10-20',
            'expected_version': version,
            'motivo': 'Reprogramación acordada en reunión de obra.',
        },
    )

    with app.app_context():
        entries = BitacoraOT.query.filter_by(ot_id=ids['ot']).order_by(
            BitacoraOT.id.asc()
        ).all()

    assert len(entries) == before + 1
    assert '30/09/2026' in entries[-1].mensaje
    assert '20/10/2026' in entries[-1].mensaje


# --- los nombres de las fechas -----------------------------------------------

def test_the_api_names_what_each_date_is(app, client, login, ids, admin):
    """`start` y `end` no dicen de qué fecha hablan.

    Las dos son transcripción del documento que originó la OT: su fecha de
    inicio declarada y su compromiso de entrega. Ni son un plan interno ni son
    un hecho, y la tabla las rotulaba «Inicio» y «Término» como si lo fueran.
    Los nombres antiguos se conservan mientras haya clientes que los lean.
    """
    session = login('admin')

    dates = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']['dates']

    assert dates['doc_start'] == dates['start']
    assert dates['doc_commitment'] == dates['end']
    assert dates['doc_commitment'] == '2026-09-30'
