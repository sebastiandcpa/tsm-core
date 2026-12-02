"""Segundo factor TOTP al entrar (TSM-SEC-004)."""
import base64
from datetime import datetime, timezone

import pytest

from db_config import db
from models.auth_security import AuthMfaFactor, AuthSecurityEvent
from models.usuario import Usuario
from services import mfa_service

# El segundo factor existe desde la migración 20261202_0107: la base de prueba se declara migrada.
pytestmark = pytest.mark.usefixtures('migrated_schema')


def _login(client, username='admin', password='valid-password'):
    return client.post('/api/v1/auth/login', json={'username': username, 'password': password})


def _enable_mfa(app, username='admin'):
    with app.app_context():
        user = Usuario.query.filter_by(username=username).one()
        secret = mfa_service.generate_secret()
        db.session.add(AuthMfaFactor(
            user_id=user.id,
            secret=secret,
            created_at=datetime.now(timezone.utc),
            confirmed_at=datetime.now(timezone.utc),
        ))
        db.session.commit()
        return secret


def _code(secret, offset=0):
    return mfa_service.code_at(secret, mfa_service.current_step() + offset)


def test_totp_matches_rfc_6238_reference_vector():
    # RFC 6238, apéndice B: clave ASCII "12345678901234567890", T=59 s.
    # Se codifica aquí y no como literal: es un vector público, no una credencial.
    secret = base64.b32encode(b'12345678901234567890').decode()
    assert mfa_service.code_at(secret, 59 // 30) == '287082'
    assert mfa_service.code_at(secret, 1111111109 // 30) == '081804'


def test_account_without_mfa_logs_in_with_password_alone(client):
    body = _login(client).get_json()['data']

    assert body['authenticated'] is True
    assert body['mfa_enrollment_required'] is False


def test_password_alone_does_not_open_a_session_when_mfa_is_on(client, app):
    _enable_mfa(app)

    body = _login(client).get_json()['data']

    assert body == {'authenticated': False, 'mfa_required': True, 'user': None}
    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is False
    with app.app_context():
        kinds = [event.event_type for event in AuthSecurityEvent.query.all()]
    assert 'LOGIN_SUCCESS' not in kinds
    assert 'LOGIN_MFA_PENDING' in kinds


def test_valid_code_completes_login_and_cannot_be_replayed(client, app):
    secret = _enable_mfa(app)
    _login(client)
    code = _code(secret)

    response = client.post('/api/v1/auth/mfa/verify', json={'code': code})

    assert response.status_code == 200
    assert response.get_json()['data']['authenticated'] is True
    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is True

    client.post('/api/v1/auth/logout')
    _login(client)
    replay = client.post('/api/v1/auth/mfa/verify', json={'code': code})
    assert replay.status_code == 401
    assert replay.get_json()['error']['code'] == 'INVALID_MFA_CODE'


def test_code_from_the_neighbouring_step_is_accepted(client, app):
    secret = _enable_mfa(app)
    _login(client)

    response = client.post('/api/v1/auth/mfa/verify', json={'code': _code(secret, -1)})

    assert response.status_code == 200


def test_verify_without_password_step_is_rejected(client, app):
    secret = _enable_mfa(app)

    response = client.post('/api/v1/auth/mfa/verify', json={'code': _code(secret)})

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'MFA_SESSION_EXPIRED'


def test_five_wrong_codes_lock_the_factor_in_the_database(client, app):
    secret = _enable_mfa(app)
    _login(client)
    responses = [client.post('/api/v1/auth/mfa/verify', json={'code': '000000'}) for _ in range(5)]

    assert [response.status_code for response in responses[:4]] == [401] * 4
    assert responses[4].status_code == 429
    assert responses[4].get_json()['error']['code'] == 'MFA_LOCKED'

    # El bloqueo vive en la base, no en la cookie: ni un código correcto
    # pasa mientras dure.
    with app.app_context():
        factor = AuthMfaFactor.query.one()
        assert factor.locked_until is not None
        assert mfa_service.verify(factor, _code(secret)) == 'locked'
        db.session.rollback()
        assert AuthSecurityEvent.query.filter_by(event_type='LOGIN_MFA_FAILED').count() == 5


def test_enrollment_needs_a_valid_code_before_it_is_enforced(client, app, login):
    login('viewer')
    setup = client.post('/api/v1/auth/mfa/setup').get_json()['data']
    assert setup['otpauth_uri'].startswith('otpauth://totp/TSM%20Core%3Aviewer?secret=')

    assert client.post('/api/v1/auth/mfa/confirm', json={'code': '000000'}).status_code == 400
    assert client.get('/api/v1/auth/mfa').get_json()['data']['enabled'] is False

    confirmed = client.post('/api/v1/auth/mfa/confirm', json={'code': _code(setup['secret'])})
    assert confirmed.get_json()['data'] == {'enabled': True}
    assert client.get('/api/v1/auth/mfa').get_json()['data']['enabled'] is True
    assert client.post('/api/v1/auth/mfa/setup').status_code == 409


def test_disable_requires_password_and_current_code(client, app, login):
    secret = _enable_mfa(app, 'viewer')
    login('viewer')

    wrong_password = client.post('/api/v1/auth/mfa/disable', json={'password': 'nope', 'code': _code(secret)})
    assert wrong_password.status_code == 400

    done = client.post('/api/v1/auth/mfa/disable', json={'password': 'valid-password', 'code': _code(secret)})
    assert done.get_json()['data'] == {'enabled': False}
    with app.app_context():
        assert AuthMfaFactor.query.count() == 0


def test_required_flag_keeps_admin_inside_enrollment(client, app, monkeypatch):
    monkeypatch.setenv('MFA_REQUIRED_FOR_ADMINS', 'true')

    body = _login(client).get_json()['data']
    assert body['authenticated'] is True
    assert body['mfa_enrollment_required'] is True

    blocked = client.get('/api/v1/orders')
    assert blocked.status_code == 403
    assert blocked.get_json()['error']['code'] == 'MFA_ENROLLMENT_REQUIRED'

    secret = client.post('/api/v1/auth/mfa/setup').get_json()['data']['secret']
    client.post('/api/v1/auth/mfa/confirm', json={'code': _code(secret)})

    assert client.get('/api/v1/orders').status_code == 200
    assert client.get('/api/v1/auth/me').get_json()['data']['mfa_enrollment_required'] is False
    refused = client.post('/api/v1/auth/mfa/disable', json={'password': 'valid-password', 'code': _code(secret, 1)})
    assert refused.get_json()['error']['code'] == 'MFA_REQUIRED'


def test_required_flag_does_not_touch_non_admins(client, monkeypatch):
    monkeypatch.setenv('MFA_REQUIRED_FOR_ADMINS', 'true')

    body = _login(client, 'viewer').get_json()['data']

    assert body['mfa_enrollment_required'] is False


def test_operator_reset_script_removes_factor_and_leaves_a_trace(app):
    from scripts.reset_user_mfa import reset

    _enable_mfa(app, 'viewer')
    with app.app_context():
        assert reset(db.session, 'viewer') == 'reset'
        assert AuthMfaFactor.query.count() == 1  # simulación
        assert reset(db.session, 'viewer', apply=True) == 'reset'
        db.session.commit()
        assert AuthMfaFactor.query.count() == 0
        assert AuthSecurityEvent.query.filter_by(event_type='MFA_RESET_BY_OPERATOR').count() == 1
        assert reset(db.session, 'viewer') == 'no_factor'
        assert reset(db.session, 'nadie') == 'no_user'
