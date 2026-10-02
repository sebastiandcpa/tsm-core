"""Quién dio, cambió o quitó acceso, y cuándo.

Crear una cuenta, cambiarle roles, desactivarla, restablecerle la contraseña o
eliminarla no dejaba ningún rastro estructurado: sólo el estado final. Ahora
cada cambio deja un evento con el administrador que lo hizo, lo que había y lo
que quedó, en la misma transacción. Ningún evento lleva contraseñas ni hashes.
"""

import json

import pytest

from db_config import db
from models.auth_security import AuthPasswordResetRequest
from models.catalogo_ot import EventoAuditoria
from models.usuario import Usuario
from utils.production_schema import ensure_production_storage_schema

PASSWORD = 'contrasena-temporal-1'


@pytest.fixture()
def admin(app, ids, login):
    with app.app_context():
        ensure_production_storage_schema()
    return login('admin')


def _events(app, user_id):
    with app.app_context():
        return [
            {
                'accion': event.accion, 'usuario_id': event.usuario_id,
                'antes': event.antes_json, 'despues': event.despues_json,
                'metadata': event.metadata_json, 'request_id': event.request_id,
                'raw': json.dumps([event.antes_json, event.despues_json, event.metadata_json]),
            }
            for event in EventoAuditoria.query.filter_by(
                entidad_tipo='usuario', entidad_id=str(user_id),
            ).order_by(EventoAuditoria.id)
        ]


def test_el_ciclo_de_una_cuenta_queda_registrado_sin_secretos(app, ids, admin):
    created = admin.post('/api/v1/users', json={
        'nombre': 'Carla Ruiz', 'username': 'carla.ruiz', 'password': PASSWORD,
        'roles': ['produccion_planta'],
    })
    assert created.status_code == 201
    user_id = created.get_json()['data']['id']

    updated = admin.put(f'/api/v1/users/{user_id}', json={
        'nombre': 'Carla Ruiz', 'username': 'carla.ruiz', 'activo': False,
        'roles': ['produccion_planta', 'almacen'], 'password': 'otra-contrasena-2',
    })
    assert updated.status_code == 200
    assert admin.delete(f'/api/v1/users/{user_id}').status_code == 200

    events = _events(app, user_id)
    assert [event['accion'] for event in events] == [
        'USUARIO_CREADO',
        'USUARIO_MODIFICADO',
        'USUARIO_CONTRASENA_RESTABLECIDA',
        'USUARIO_ELIMINADO',
    ]
    assert {event['usuario_id'] for event in events} == {ids['users']['admin']}
    assert all(event['request_id'] for event in events)
    assert events[0]['despues'] == {
        'username': 'carla.ruiz', 'nombre': 'Carla Ruiz', 'activo': True, 'roles': ['produccion_planta'],
    }
    assert events[1]['antes'] == {'activo': True, 'roles': ['produccion_planta']}
    assert events[1]['despues'] == {'activo': False, 'roles': ['almacen', 'produccion_planta']}
    assert events[2]['metadata'] == {'via': 'edicion_de_cuenta'}
    assert events[3]['antes']['username'] == 'carla.ruiz'
    for event in events:
        assert PASSWORD not in event['raw']
        assert 'otra-contrasena-2' not in event['raw']
        assert 'scrypt' not in event['raw'] and 'pbkdf2' not in event['raw']


def test_guardar_sin_cambios_no_inventa_un_evento(app, ids, admin):
    with app.app_context():
        viewer = db.session.get(Usuario, ids['users']['viewer'])
        payload = {
            'nombre': viewer.nombre, 'username': viewer.username, 'activo': True,
            'roles': ['produccion_planta'],
        }
    admin.put(f"/api/v1/users/{ids['users']['viewer']}", json=payload)
    before = len(_events(app, ids['users']['viewer']))

    assert admin.put(f"/api/v1/users/{ids['users']['viewer']}", json=payload).status_code == 200
    assert len(_events(app, ids['users']['viewer'])) == before


def test_restablecer_desde_una_solicitud_deja_quien_lo_hizo(app, ids, client, login):
    client.post('/api/v1/auth/password-reset-requests', json={'username': 'viewer'})
    with app.app_context():
        request_id = AuthPasswordResetRequest.query.one().id

    login('admin')
    response = client.post(
        f'/api/v1/auth/password-reset-requests/{request_id}/complete',
        json={'password': 'temporary-pass', 'password_confirmation': 'temporary-pass'},
    )

    assert response.status_code == 200
    [event] = _events(app, ids['users']['viewer'])
    assert event['accion'] == 'USUARIO_CONTRASENA_RESTABLECIDA'
    assert event['usuario_id'] == ids['users']['admin']
    assert event['metadata'] == {'via': 'solicitud_de_restablecimiento', 'solicitud_id': request_id}
    assert 'temporary-pass' not in event['raw']


def test_un_cambio_rechazado_no_deja_evento(app, ids, admin):
    response = admin.put(f"/api/v1/users/{ids['users']['viewer']}", json={
        'nombre': '', 'username': 'viewer', 'roles': ['produccion_planta'],
    })

    assert response.status_code == 400
    assert _events(app, ids['users']['viewer']) == []
