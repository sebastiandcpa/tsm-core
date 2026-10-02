"""Una mutación pedida desde otro sitio no usa la sesión de nadie.

``/api/v1`` está exento de Flask-WTF y ya acepta cargas ``multipart``, que un
formulario de otro sitio sí puede enviar. La política es la verificación de
origen: si el navegador dice de dónde viene la petición, tiene que ser este
host. El agente de asistencia y el terminal no son navegadores, no mandan esas
cabeceras y conservan su contrato por token.
"""

from io import BytesIO

import pytest

from utils.request_origin import is_trusted_source, parse_trusted_origins

EVIL = 'https://tsmcore.com.evil.example'


@pytest.fixture()
def production_policy(app):
    previous = app.config['CSRF_ALLOW_LOOPBACK_ORIGINS']
    app.config['CSRF_ALLOW_LOOPBACK_ORIGINS'] = False
    yield
    app.config['CSRF_ALLOW_LOOPBACK_ORIGINS'] = previous


def _requirement():
    return {'numero': 'REQ-ORIGEN', 'fecha': '2026-09-10', 'tipo': 'SERVICIO',
            'detalles': [{'nombre': 'Galvanizado'}]}


@pytest.mark.parametrize('headers', [
    {'Origin': EVIL},
    {'Referer': f'{EVIL}/pagina'},
    # Iframe aislado o file://: no prueba nada y es lo que usaría un ataque.
    {'Origin': 'null'},
    # Otro subdominio del mismo sitio: SameSite=Lax lo dejaría pasar.
    {'Origin': 'https://blog.tsmcore.com'},
])
def test_rechaza_una_mutacion_json_desde_otro_origen(login, production_policy, headers):
    response = login('admin').post('/api/v1/requirements', json=_requirement(), headers=headers)

    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'CROSS_SITE_REQUEST'


def test_rechaza_una_carga_multipart_desde_otro_origen(login, production_policy):
    response = login('admin').post(
        '/api/v1/production/photo-inbox',
        data={'archivo': (BytesIO(b'\xff\xd8\xff'), 'foto.jpg')},
        content_type='multipart/form-data',
        headers={'Origin': EVIL},
    )

    assert response.status_code == 403


def test_login_y_logout_desde_otro_origen_no_tocan_la_sesion(client, login, production_policy):
    forged_login = client.post(
        '/api/v1/auth/login', json={'username': 'viewer', 'password': 'valid-password'},
        headers={'Origin': EVIL},
    )
    assert forged_login.status_code == 403

    session = login('viewer')
    assert session.post('/api/v1/auth/logout', headers={'Origin': EVIL}).status_code == 403
    assert session.get('/api/v1/auth/me').get_json()['data']['authenticated'] is True


def test_el_mismo_sitio_funciona_igual(client, login, production_policy):
    headers = {'Origin': 'http://localhost'}  # el host del cliente de pruebas
    created = login('admin').post('/api/v1/requirements', json=_requirement(), headers=headers)
    assert created.status_code == 201

    logged_out = client.post('/api/v1/auth/logout', headers={'Referer': 'http://localhost/orders'})
    assert logged_out.status_code == 200


def test_sin_cabeceras_de_navegador_pasa_y_decide_su_propia_autenticacion(client, production_policy):
    # El agente y el terminal no mandan Origin ni Referer: su token decide.
    response = client.post('/api/v1/attendance/events', json={'events': []})

    assert response.status_code != 403 or response.get_json()['error']['code'] != 'CROSS_SITE_REQUEST'


def test_las_lecturas_no_se_ven_afectadas(login, production_policy):
    response = login('admin').get('/api/v1/requirements', headers={'Origin': EVIL})

    assert response.status_code == 200


def test_reglas_de_origen():
    trusted = parse_trusted_origins('https://app.tsmcore.com, tsmcore.com')
    assert trusted == {'app.tsmcore.com', 'tsmcore.com'}
    assert is_trusted_source('https://app.tsmcore.com', host='app.tsmcore.com')
    # El esquema llega reescrito por el proxy: se compara el host.
    assert is_trusted_source('https://app.tsmcore.com', host='app.tsmcore.com:443') is False
    assert is_trusted_source('http://app.tsmcore.com', host='app.tsmcore.com')
    assert is_trusted_source('https://tsmcore.com', host='app.tsmcore.com', trusted=trusted)
    assert not is_trusted_source('https://app.tsmcore.com.evil.example', host='app.tsmcore.com')
    assert not is_trusted_source('null', host='app.tsmcore.com')
    assert not is_trusted_source('javascript:alert(1)', host='app.tsmcore.com')
    assert not is_trusted_source('http://localhost:5173', host='127.0.0.1:5000')
    assert is_trusted_source('http://localhost:5173', host='127.0.0.1:5000', allow_loopback=True)
