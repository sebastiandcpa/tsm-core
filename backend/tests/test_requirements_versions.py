"""Requerimientos frente a ediciones desactualizadas, y su historial.

Dos personas abren el mismo requerimiento. La primera añade un detalle y
guarda; la segunda guarda después desde su copia vieja. Antes, ese segundo
guardado borraba el detalle nuevo —``_sync_details`` elimina lo que no llega—
sin que nadie lo notara. Ahora recibe 409 y nada de lo guardado se pierde.
"""

from db_config import db
from models.catalogo_ot import EventoAuditoria
from models.requerimiento import Requerimiento


def _payload(numero='REQ-V01', ot=None):
    return {
        'numero': numero, 'fecha': '2026-09-10', 'tipo': 'COMPRA', 'ot_id': ot,
        'detalles': [
            {'nombre': 'Plancha 3mm', 'cantidad': '2.5', 'unidad': 'm2'},
            {'nombre': 'Electrodo 7018', 'cantidad': '10', 'unidad': 'kg'},
        ],
    }


def _create(client, **kwargs):
    response = client.post('/api/v1/requirements', json=_payload(**kwargs))
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']


def _rows(detalles):
    return [{'id': d['id'], 'nombre': d['nombre'], 'cantidad': str(d['cantidad']), 'unidad': d['unidad']}
            for d in detalles]


def _events(app, requirement_id):
    with app.app_context():
        return [
            {
                'accion': event.accion, 'usuario_id': event.usuario_id,
                'antes': event.antes_json, 'despues': event.despues_json,
                'metadata': event.metadata_json, 'request_id': event.request_id,
            }
            for event in EventoAuditoria.query.filter_by(
                entidad_tipo='requerimiento', entidad_id=str(requirement_id),
            ).order_by(EventoAuditoria.id)
        ]


def test_un_guardado_desde_una_copia_vieja_no_borra_lo_que_otro_agrego(app, login, ids):
    client = login('admin')
    abierto = _create(client, ot=ids['ot'])

    # Primera persona: añade un detalle.
    primera = client.put(f"/api/v1/requirements/{abierto['id']}", json={
        'expected_version': abierto['version'],
        'detalles': [*_rows(abierto['detalles']), {'nombre': 'Disco de corte', 'cantidad': '5', 'unidad': 'und'}],
    })
    assert primera.status_code == 200
    assert primera.get_json()['data']['version'] != abierto['version']

    # Segunda persona: guarda lo que abrió antes, sin el detalle nuevo.
    segunda = client.put(f"/api/v1/requirements/{abierto['id']}", json={
        'expected_version': abierto['version'],
        'observaciones': 'Desde la copia vieja',
        'detalles': _rows(abierto['detalles']),
    })

    assert segunda.status_code == 409
    assert segunda.get_json()['error']['code'] == 'REQUIREMENT_VERSION_CONFLICT'
    with app.app_context():
        stored = db.session.get(Requerimiento, abierto['id'])
        assert {d.nombre for d in stored.detalles} == {'Plancha 3mm', 'Electrodo 7018', 'Disco de corte'}
        assert stored.observaciones is None


def test_guardar_sin_version_se_rechaza_sin_tocar_nada(app, login, ids):
    client = login('admin')
    created = _create(client, ot=ids['ot'])

    response = client.put(f"/api/v1/requirements/{created['id']}", json={'detalles': []})

    assert response.status_code == 428
    assert response.get_json()['error']['code'] == 'REQUIREMENT_VERSION_REQUIRED'
    with app.app_context():
        assert len(db.session.get(Requerimiento, created['id']).detalles) == 2


def test_cambiar_un_estado_mueve_la_version_y_una_copia_vieja_no_completa_todo(app, login, ids):
    client = login('admin')
    created = _create(client, ot=ids['ot'])
    first = created['detalles'][0]['id']

    status = client.patch(
        f"/api/v1/requirements/{created['id']}/details/{first}",
        json={'estatus': 'EN_PROCESO', 'expected_version': created['version']},
    )
    assert status.status_code == 200
    after_status = status.get_json()['data']
    assert after_status['version'] != created['version']

    stale_complete = client.post(
        f"/api/v1/requirements/{created['id']}/complete",
        json={'expected_version': created['version']},
    )
    assert stale_complete.status_code == 409
    with app.app_context():
        estados = sorted(d.estatus for d in db.session.get(Requerimiento, created['id']).detalles)
        assert estados == ['EN_PROCESO', 'PENDIENTE']

    fresh = client.post(
        f"/api/v1/requirements/{created['id']}/complete",
        json={'expected_version': after_status['version']},
    )
    assert fresh.status_code == 200
    assert {d['estatus'] for d in fresh.get_json()['data']['detalles']} == {'ENTREGADO'}


def test_cada_cambio_deja_quien_que_habia_y_que_quedo(app, login, ids):
    client = login('admin')
    admin_id = ids['users']['admin']
    created = _create(client, numero='REQ-HIST', ot=ids['ot'])
    first = created['detalles'][0]['id']

    edited = client.put(f"/api/v1/requirements/{created['id']}", json={
        'expected_version': created['version'], 'observaciones': 'Urgente',
        'detalles': _rows(created['detalles']),
    }).get_json()['data']
    status = client.patch(
        f"/api/v1/requirements/{created['id']}/details/{first}", json={'estatus': 'ENTREGADO'},
    ).get_json()['data']
    client.post(f"/api/v1/requirements/{created['id']}/complete", json={'expected_version': status['version']})
    assert client.delete(f"/api/v1/requirements/{created['id']}").status_code == 200

    events = _events(app, created['id'])
    assert [event['accion'] for event in events] == [
        'REQUERIMIENTO_CREADO',
        'REQUERIMIENTO_MODIFICADO',
        'REQUERIMIENTO_DETALLE_ESTADO_CAMBIADO',
        'REQUERIMIENTO_COMPLETADO',
        'REQUERIMIENTO_ELIMINADO',
    ]
    assert {event['usuario_id'] for event in events} == {admin_id}
    assert all(event['request_id'] for event in events)
    assert events[1]['antes'] == {'observaciones': None}
    assert events[1]['despues'] == {'observaciones': 'Urgente'}
    assert events[2]['antes'] == {'estatus': 'PENDIENTE'}
    assert events[2]['despues'] == {'estatus': 'ENTREGADO'}
    assert events[2]['metadata'] == {'numero': 'REQ-HIST', 'detalle_id': first, 'detalle': 'Plancha 3mm'}
    # Eliminado: lo que había queda en el historial aunque las filas ya no estén.
    assert events[4]['antes']['numero'] == 'REQ-HIST'
    assert [d['nombre'] for d in events[4]['antes']['detalles']] == ['Plancha 3mm', 'Electrodo 7018']
    assert edited['version'] != created['version']


def test_un_cambio_rechazado_no_deja_historial(app, login, ids):
    client = login('admin')
    created = _create(client, ot=ids['ot'])

    response = client.put(f"/api/v1/requirements/{created['id']}", json={
        'expected_version': created['version'],
        'detalles': [{'nombre': 'Inválido', 'cantidad': '-5', 'unidad': 'und'}],
    })

    assert response.status_code == 400
    assert [event['accion'] for event in _events(app, created['id'])] == ['REQUERIMIENTO_CREADO']
