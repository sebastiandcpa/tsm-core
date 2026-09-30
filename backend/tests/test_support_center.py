"""Buzón de soporte y recorrido de bienvenida (revisión 20260926_0071).

Lo que protegen estas pruebas:

* Cualquier sesión reporta; sólo ``support.manage`` (administrador del
  sistema) ve la bandeja y responde.
* El contexto técnico pasa por una lista blanca: sin parámetros de búsqueda,
  sin claves imprevistas, con un máximo de peticiones recientes.
* Un reintento con la misma clave no duplica el reporte.
* Cerrar un reporte exige responder, y la respuesta llega sólo al autor.
* El recorrido de bienvenida queda pendiente sólo para cuentas nuevas.
"""

import importlib.util
from pathlib import Path

import pytest

from db_config import db
from models.notificacion import Notificacion, NotificacionDestinatario
from models.soporte import SoporteReporte, UsuarioRecorrido
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema
from utils.rbac_catalog import ROLE_SEED


ROLES = ('administrador_sistema', 'produccion_oficina', 'produccion_planta', 'recursos_humanos')


def _make_users(app, ids):
    """Un usuario por rol; los tres heredados quedan inactivos para no ensuciar avisos."""
    with app.app_context():
        ensure_production_storage_schema()
        for legacy in ids['users'].values():
            db.session.get(Usuario, legacy).activo = False
        users = {}
        for key in ROLES:
            user = Usuario(
                username=f'u_{key}'[:50], nombre=f'Persona {key}', rol='custom',
                activo=True, password_hash='x',
            )
            user.roles = [RolSistema.query.filter_by(clave=key).one()]
            db.session.add(user)
            db.session.flush()
            users[key] = user.id
        db.session.commit()
    return users


@pytest.fixture()
def world(app, ids, migrated_schema):
    return _make_users(app, ids)


def as_user(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True
    return client


def _report(client, user_id, **overrides):
    payload = {
        'type': 'PROBLEMA',
        'description': 'La lista de OT no carga desde la mañana.',
        'context': {'module': 'Órdenes de trabajo', 'path': '/orders'},
    }
    payload.update(overrides)
    return as_user(client, user_id).post('/api/v1/support/reports', json=payload)


def _recipients(app, tipo):
    with app.app_context():
        return {
            row.usuario_id
            for notification in Notificacion.query.filter_by(tipo=tipo).all()
            for row in NotificacionDestinatario.query.filter_by(notificacion_id=notification.id)
        }


# ------------------------------------------------------------------ reportar

def test_reporting_requires_a_session(client):
    response = client.post('/api/v1/support/reports', json={'type': 'DUDA', 'description': 'x'})
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


@pytest.mark.parametrize('role', ROLES)
def test_every_role_can_report(app, client, world, role):
    response = _report(client, world[role])
    assert response.status_code == 201, response.get_json()
    data = response.get_json()['data']
    assert data['state'] == 'NUEVO'
    assert data['type'] == 'PROBLEMA'
    assert data['module'] == 'Órdenes de trabajo'
    # El autor no recibe el contexto técnico de vuelta: no le sirve de nada.
    assert 'context' not in data


def test_the_context_is_whitelisted_and_paths_lose_their_query(app, client, world):
    requests = [
        {
            'method': 'GET', 'path': f'/api/v1/orders?search=cliente{n}', 'status': 500,
            'code': 'X', 'request_id': f'req-{n}', 'duration_ms': 4200, 'at': '2026-09-26T10:00:00Z',
            'body': 'no debe guardarse',
        }
        for n in range(15)
    ]
    response = _report(client, world['produccion_planta'], context={
        'module': 'Órdenes de trabajo',
        'path': '/orders/2026-0121?section=photos#top',
        'user_agent': 'Mozilla/5.0',
        'viewport': {'width': 390, 'height': 844},
        'theme': 'dark',
        'online': True,
        'password': 'secreto',
        'form': {'campo': 'valor'},
        'recent_requests': requests,
        'error': {'code': 'NETWORK_ERROR', 'status': 0, 'request_id': 'abc', 'stack': 'x'},
    })
    assert response.status_code == 201, response.get_json()
    with app.app_context():
        report = db.session.get(SoporteReporte, response.get_json()['data']['id'])
        context = report.contexto
        assert report.ruta == '/orders/2026-0121'
        assert context['path'] == '/orders/2026-0121'
        assert 'password' not in context and 'form' not in context
        assert len(context['recent_requests']) == 10
        assert context['recent_requests'][-1]['request_id'] == 'req-14'
        assert all('?' not in entry['path'] for entry in context['recent_requests'])
        assert all('body' not in entry for entry in context['recent_requests'])
        assert context['error'] == {'code': 'NETWORK_ERROR', 'status': 0, 'request_id': 'abc'}
        assert context['viewport'] == {'width': 390, 'height': 844}
        # La petición que lo registró, para encontrarla en el log del servidor.
        assert context['server_request_id']
        assert report.autor_nombre == 'Persona produccion_planta'


@pytest.mark.parametrize('payload, code', [
    ({'type': 'OTRO', 'description': 'x'}, 'INVALID_TYPE'),
    ({'type': 'DUDA', 'description': '   '}, 'DESCRIPTION_REQUIRED'),
    ({'type': 'DUDA', 'description': 'x' * 4001}, 'DESCRIPTION_TOO_LONG'),
])
def test_invalid_reports_are_rejected(app, client, world, payload, code):
    response = as_user(client, world['produccion_oficina']).post(
        '/api/v1/support/reports', json=payload,
    )
    assert response.status_code == 400
    assert response.get_json()['error']['code'] == code
    with app.app_context():
        assert SoporteReporte.query.count() == 0


def test_retrying_with_the_same_key_does_not_duplicate(app, client, world):
    first = _report(client, world['produccion_oficina'], idempotency_key='k-1')
    again = _report(client, world['produccion_oficina'], idempotency_key='k-1')
    assert first.status_code == 201
    assert again.status_code == 200
    assert again.get_json()['data']['id'] == first.get_json()['data']['id']
    with app.app_context():
        assert SoporteReporte.query.count() == 1


def test_a_new_report_notifies_only_who_attends(app, client, world):
    response = _report(client, world['produccion_planta'])
    assert response.status_code == 201
    assert _recipients(app, 'SUPPORT_REPORT_CREATED') == {world['administrador_sistema']}
    notice = as_user(client, world['administrador_sistema']).get('/api/v1/notifications').get_json()['data'][0]
    assert notice['title'] == 'Nuevo reporte de soporte'
    assert notice['body'] == 'Algo no funciona'
    assert notice['link'] == {'path': '/settings', 'section': 'support'}
    assert notice['actor'] == {'name': 'Persona produccion_planta'}


def test_mine_lists_only_my_reports(app, client, world):
    _report(client, world['produccion_planta'], description='Mío')
    _report(client, world['produccion_oficina'], description='Ajeno')
    mine = as_user(client, world['produccion_planta']).get('/api/v1/support/reports/mine')
    assert mine.status_code == 200
    assert [item['description'] for item in mine.get_json()['data']] == ['Mío']


# ------------------------------------------------------------------ atender

@pytest.mark.parametrize('role', ['produccion_oficina', 'produccion_planta', 'recursos_humanos'])
def test_only_support_manage_sees_the_inbox(app, client, world, role):
    report_id = _report(client, world['produccion_planta']).get_json()['data']['id']
    user = as_user(client, world[role])
    assert user.get('/api/v1/support/reports').status_code == 403
    assert user.patch(
        f'/api/v1/support/reports/{report_id}', json={'state': 'EN_REVISION'},
    ).status_code == 403


def test_the_inbox_filters_and_counts(app, client, world):
    _report(client, world['produccion_planta'], type='MEJORA', description='Idea')
    _report(client, world['produccion_oficina'], type='LENTITUD', description='Lento')
    admin = as_user(client, world['administrador_sistema'])
    response = admin.get('/api/v1/support/reports')
    assert response.status_code == 200
    body = response.get_json()
    assert [item['description'] for item in body['data']] == ['Lento', 'Idea']
    assert body['meta']['counts']['NUEVO'] == 2
    assert body['data'][0]['author'] == {
        'id': world['produccion_oficina'], 'name': 'Persona produccion_oficina',
    }
    assert body['data'][0]['context']['path'] == '/orders'
    only_ideas = admin.get('/api/v1/support/reports?type=MEJORA').get_json()['data']
    assert [item['description'] for item in only_ideas] == ['Idea']
    assert admin.get('/api/v1/support/reports?state=RARO').status_code == 400


def test_closing_requires_a_response_that_reaches_only_the_author(app, client, world):
    author = world['produccion_planta']
    report_id = _report(client, author).get_json()['data']['id']
    _report(client, world['produccion_oficina'])  # otro autor, no debe enterarse
    admin = as_user(client, world['administrador_sistema'])

    refused = admin.patch(f'/api/v1/support/reports/{report_id}', json={'state': 'RESUELTO'})
    assert refused.status_code == 400
    assert refused.get_json()['error']['code'] == 'RESPONSE_REQUIRED'

    done = admin.patch(f'/api/v1/support/reports/{report_id}', json={
        'state': 'RESUELTO', 'response': 'Ya carga: era la conexión del servidor.',
    })
    assert done.status_code == 200, done.get_json()
    data = done.get_json()['data']
    assert data['state'] == 'RESUELTO'
    assert data['responded_by'] == {'name': 'Persona administrador_sistema'}
    assert data['responded_at']

    assert _recipients(app, 'SUPPORT_REPORT_ANSWERED') == {author}
    notice = as_user(client, author).get('/api/v1/notifications').get_json()['data'][0]
    assert notice['title'] == 'Respondieron tu reporte'
    assert notice['body'] == 'Resuelto'
    assert notice['link'] == {'path': '/profile', 'section': 'support'}
    mine = as_user(client, author).get('/api/v1/support/reports/mine').get_json()['data'][0]
    assert mine['response'] == 'Ya carga: era la conexión del servidor.'


def test_a_taken_report_does_not_go_back_to_new(app, client, world):
    report_id = _report(client, world['produccion_planta']).get_json()['data']['id']
    admin = as_user(client, world['administrador_sistema'])
    assert admin.patch(
        f'/api/v1/support/reports/{report_id}', json={'state': 'EN_REVISION'},
    ).status_code == 200
    # Tomarlo sin responder avisa al autor, pero no dice que le respondieron.
    notice = as_user(client, world['produccion_planta']).get('/api/v1/notifications').get_json()['data'][0]
    assert (notice['title'], notice['body']) == ('Tu reporte cambió de estado', 'En revisión')
    admin = as_user(client, world['administrador_sistema'])
    back = admin.patch(f'/api/v1/support/reports/{report_id}', json={'state': 'NUEVO'})
    assert back.status_code == 400
    assert back.get_json()['error']['code'] == 'INVALID_STATE'
    assert admin.patch('/api/v1/support/reports/999999', json={}).status_code == 404


def test_without_the_migration_the_api_says_so(app, client, ids):
    users = _make_users(app, ids)
    response = _report(client, users['produccion_planta'])
    assert (response.status_code, response.get_json()['error']['code']) == (
        409, 'SUPPORT_SCHEMA_REQUIRED',
    )
    me = as_user(client, users['produccion_planta']).get('/api/v1/auth/me').get_json()
    assert me['data']['user']['onboarding'] is None


# ---------------------------------------------------------------- recorrido

def _create_account(client, admin_id, username):
    response = as_user(client, admin_id).post('/api/v1/users', json={
        'nombre': 'Cuenta Nueva', 'username': username,
        'password': 'Temporal-2026', 'roles': ['produccion_planta'],
    })
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']['id']


def test_only_new_accounts_get_the_welcome_tour(app, client, world):
    existing = as_user(client, world['produccion_oficina']).get('/api/v1/auth/me').get_json()
    assert existing['data']['user']['onboarding'] == {
        'bienvenida': {'pending': False, 'version': 1},
    }
    new_id = _create_account(client, world['administrador_sistema'], 'cuenta.nueva')
    fresh = as_user(client, new_id).get('/api/v1/auth/me').get_json()
    assert fresh['data']['user']['onboarding'] == {
        'bienvenida': {'pending': True, 'version': 1},
    }


@pytest.mark.parametrize('outcome, column', [
    ('completed', 'completado_en'), ('skipped', 'omitido_en'),
])
def test_finishing_the_tour_clears_it_for_good(app, client, world, outcome, column):
    new_id = _create_account(client, world['administrador_sistema'], f'cuenta.{outcome}')
    user = as_user(client, new_id)
    response = user.post('/api/v1/onboarding/bienvenida', json={'outcome': outcome})
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data'] == {'bienvenida': {'pending': False, 'version': 1}}
    # Repetirlo después no lo reabre ni cambia cómo terminó.
    other = 'skipped' if outcome == 'completed' else 'completed'
    assert user.post('/api/v1/onboarding/bienvenida', json={'outcome': other}).status_code == 200
    with app.app_context():
        row = db.session.get(UsuarioRecorrido, (new_id, 'bienvenida'))
        assert getattr(row, column) is not None
        assert (row.omitido_en if column == 'completado_en' else row.completado_en) is None


def test_replaying_from_help_never_leaves_it_pending(app, client, world):
    user = as_user(client, world['produccion_oficina'])
    assert user.post('/api/v1/onboarding/bienvenida', json={'outcome': 'completed'}).status_code == 200
    assert user.get('/api/v1/auth/me').get_json()['data']['user']['onboarding'] == {
        'bienvenida': {'pending': False, 'version': 1},
    }
    assert user.post('/api/v1/onboarding/otro', json={'outcome': 'completed'}).status_code == 404
    assert user.post('/api/v1/onboarding/bienvenida', json={'outcome': 'x'}).status_code == 400


def test_a_new_account_with_a_pending_tour_can_still_be_deleted(app, client, world):
    """Una cuenta creada por error tiene el recorrido pendiente y aun así se borra."""
    new_id = _create_account(client, world['administrador_sistema'], 'cuenta.error')
    admin = as_user(client, world['administrador_sistema'])
    preview = admin.get(f'/api/v1/users/{new_id}/deletion-preview').get_json()['data']
    assert preview['deletable'] is True, preview
    assert admin.delete(f'/api/v1/users/{new_id}').status_code == 200
    with app.app_context():
        assert UsuarioRecorrido.query.filter_by(usuario_id=new_id).count() == 0


# ---------------------------------------------------------------- permisos

def test_support_manage_belongs_only_to_the_system_administrator():
    holders = {key for key, _name, permissions in ROLE_SEED if 'support.manage' in permissions}
    assert holders == {'administrador_sistema'}


def test_the_migration_grants_the_permission_to_the_administrator_only():
    path = (Path(__file__).resolve().parent.parent / 'migrations' / 'versions'
            / '20260926_0071_soporte_y_recorridos.py')
    spec = importlib.util.spec_from_file_location('support_0071', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    assert module.revision == '20260926_0071'
    assert module.down_revision == '20260925_0070'
    assert module.PERMISO_CLAVE == 'support.manage'
    assert module.ROLES_PERMITIDOS == ('administrador_sistema',)
