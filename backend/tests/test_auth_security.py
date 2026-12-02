from datetime import timedelta

from werkzeug.security import check_password_hash

from db_config import db
from models.auth_security import (
    AuthLoginState,
    AuthPasswordResetRequest,
    AuthSecurityEvent,
)
from models.usuario import Usuario


def _login(client, username='viewer', password='valid-password'):
    return client.post('/api/v1/auth/login', json={
        'username': username,
        'password': password,
    })


def test_successful_login_records_security_event(client, app):
    response = _login(client)

    assert response.status_code == 200
    assert response.get_json()['data']['authenticated'] is True
    with app.app_context():
        event = AuthSecurityEvent.query.filter_by(event_type='LOGIN_SUCCESS').one()
        assert event.normalized_username == 'viewer'


def test_unknown_user_and_wrong_password_share_response(client):
    unknown = _login(client, 'missing-user', 'wrong-password')
    wrong_password = _login(client, 'viewer', 'wrong-password')

    assert unknown.status_code == wrong_password.status_code == 401
    assert unknown.get_json() == wrong_password.get_json() == {
        'error': {
            'code': 'INVALID_CREDENTIALS',
            'message': 'Usuario o contraseña incorrectos. Te quedan 2 intentos.',
            'remaining_attempts': 2,
        },
    }


def test_failed_attempts_count_down_then_report_lock_time(client):
    first = _login(client, 'viewer', 'wrong-password').get_json()['error']
    second = _login(client, 'viewer', 'wrong-password').get_json()['error']
    locked = _login(client, 'viewer', 'wrong-password')

    assert first['remaining_attempts'] == 2
    assert second['remaining_attempts'] == 1
    assert second['message'] == 'Usuario o contraseña incorrectos. Te queda 1 intento.'
    body = locked.get_json()['error']
    assert body['code'] == 'LOGIN_LOCKED'
    assert 895 <= body['retry_after_seconds'] <= 900
    assert body['message'] == 'Demasiados intentos fallidos. Podrás intentarlo nuevamente en 15 minutos.'
    # Flask-Limiter vuelve a escribir Retry-After redondeando hacia abajo: a
    # veces queda un segundo por debajo del cuerpo. No es una diferencia real.
    assert 0 <= body['retry_after_seconds'] - int(locked.headers['Retry-After']) <= 1

    retry = _login(client, 'viewer', 'valid-password').get_json()['error']
    assert retry['code'] == 'LOGIN_LOCKED'
    assert 0 < retry['retry_after_seconds'] <= body['retry_after_seconds']


def test_failed_attempt_increments_persistent_counter(client, app):
    _login(client, 'viewer', 'wrong-password')

    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        assert state.failed_attempts == 1
        assert state.first_failed_at is not None
        assert state.last_failed_at is not None


def test_third_failure_locks_the_address_not_the_whole_account(client, app):
    responses = [_login(client, 'viewer', 'wrong-password') for _ in range(3)]

    assert [response.status_code for response in responses] == [401, 401, 429]
    assert responses[-1].get_json()['error']['code'] == 'LOGIN_LOCKED'
    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        assert state.failed_attempts == 3
        # Tres fallos de cualquiera ya no bloquean la cuenta entera (TSM-SEC-003).
        assert state.locked_until is None


def test_a_third_party_cannot_lock_the_owner_out_from_another_address(client):
    attacker = {'REMOTE_ADDR': '203.0.113.7'}
    for _ in range(3):
        client.post('/api/v1/auth/login', json={
            'username': 'viewer', 'password': 'wrong-password',
        }, environ_base=attacker)
    still_locked = client.post('/api/v1/auth/login', json={
        'username': 'viewer', 'password': 'valid-password',
    }, environ_base=attacker)

    owner = _login(client, 'viewer', 'valid-password')

    assert still_locked.status_code == 429
    assert owner.status_code == 200


def test_many_addresses_lock_the_account_except_where_the_owner_signs_in(
        client, app, monkeypatch,
):
    from extensions import limiter
    from services import auth_security_service

    monkeypatch.setattr(limiter, 'enabled', False)
    assert _login(client, 'viewer', 'valid-password').status_code == 200
    client.post('/api/v1/auth/logout', headers={'Origin': 'http://localhost'})

    for index in range(auth_security_service.ACCOUNT_LOCK_THRESHOLD):
        client.post('/api/v1/auth/login', json={
            'username': 'viewer', 'password': 'wrong-password',
        }, environ_base={'REMOTE_ADDR': f'198.51.100.{index // 2 + 1}'})

    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        assert state.locked_until is not None
    stranger = client.post('/api/v1/auth/login', json={
        'username': 'viewer', 'password': 'valid-password',
    }, environ_base={'REMOTE_ADDR': '192.0.2.200'})
    owner = _login(client, 'viewer', 'valid-password')

    assert stranger.status_code == 429
    assert stranger.get_json()['error']['code'] == 'LOGIN_LOCKED'
    assert owner.status_code == 200


def test_locked_login_rejects_correct_password(client):
    for _ in range(3):
        _login(client, 'viewer', 'wrong-password')

    response = _login(client, 'viewer', 'valid-password')

    assert response.status_code == 429
    assert response.get_json()['error']['code'] == 'LOGIN_LOCKED'


def test_successful_login_clears_previous_failures(client, app):
    _login(client, 'viewer', 'wrong-password')
    _login(client, 'viewer', 'wrong-password')

    response = _login(client, 'viewer', 'valid-password')

    assert response.status_code == 200
    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        assert state.failed_attempts == 0
        assert state.locked_until is None


def test_expired_lock_allows_login_and_clears_state(client, app):
    for _ in range(3):
        _login(client, 'viewer', 'wrong-password')
    with app.app_context():
        # El bloqueo de la dirección se deriva del registro de seguridad:
        # envejecer los fallos equivale a dejar pasar los 15 minutos.
        for event in AuthSecurityEvent.query.filter_by(normalized_username='viewer'):
            event.created_at = event.created_at - timedelta(minutes=16)
        db.session.commit()

    response = _login(client, 'viewer', 'valid-password')

    assert response.status_code == 200
    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        assert state.failed_attempts == 0
        assert state.locked_until is None


def test_login_state_survives_session_recreation(client, app):
    _login(client, 'viewer', 'wrong-password')
    _login(client, 'viewer', 'wrong-password')
    with app.app_context():
        db.session.remove()

    response = _login(client, 'viewer', 'wrong-password')

    assert response.status_code == 429
    with app.app_context():
        assert AuthLoginState.query.filter_by(
            normalized_username='viewer',
            failed_attempts=3,
        ).count() == 1


def test_password_is_never_logged(client, caplog):
    secret = 'never-log-this-password-value'

    _login(client, 'viewer', secret)

    assert secret not in caplog.text


def test_reset_response_is_generic_and_unknown_user_creates_no_request(client, app):
    unknown = client.post('/api/v1/auth/password-reset-requests', json={'username': 'missing-user'})
    existing = client.post('/api/v1/auth/password-reset-requests', json={'username': 'viewer'})

    assert unknown.status_code == existing.status_code == 202
    assert unknown.get_json() == existing.get_json()
    with app.app_context():
        assert AuthPasswordResetRequest.query.count() == 1
        assert AuthSecurityEvent.query.filter_by(event_type='PASSWORD_RESET_REQUESTED').count() == 2


def test_reset_requests_are_only_admin_readable(client, login):
    client.post('/api/v1/auth/password-reset-requests', json={'username': 'viewer'})
    assert client.get('/api/v1/auth/password-reset-requests').status_code == 401

    login('editor')
    assert client.get('/api/v1/auth/password-reset-requests').status_code == 403

    login('admin')
    response = client.get('/api/v1/auth/password-reset-requests')
    assert response.status_code == 200
    assert response.get_json()['data']['requests'][0]['username'] == 'viewer'


def test_admin_reset_enforces_permission_and_requires_password_change(client, app, login):
    client.post('/api/v1/auth/password-reset-requests', json={'username': 'viewer'})
    with app.app_context():
        request_id = AuthPasswordResetRequest.query.one().id

    login('editor')
    denied = client.post(
        f'/api/v1/auth/password-reset-requests/{request_id}/complete',
        json={'password': 'temporary-pass', 'password_confirmation': 'temporary-pass'},
    )
    assert denied.status_code == 403

    login('admin')
    completed = client.post(
        f'/api/v1/auth/password-reset-requests/{request_id}/complete',
        json={'password': 'temporary-pass', 'password_confirmation': 'temporary-pass'},
    )
    assert completed.status_code == 200
    with app.app_context():
        user = Usuario.query.filter_by(username='viewer').one()
        assert check_password_hash(user.password_hash, 'temporary-pass')
        assert AuthLoginState.query.filter_by(user_id=user.id).one().must_change_password is True
        assert AuthSecurityEvent.query.filter_by(event_type='PASSWORD_RESET_ADMIN').count() == 1


def test_temporary_password_session_is_restricted_until_changed(client, app, login):
    client.post('/api/v1/auth/password-reset-requests', json={'username': 'viewer'})
    with app.app_context():
        request_id = AuthPasswordResetRequest.query.one().id
    login('admin')
    client.post(
        f'/api/v1/auth/password-reset-requests/{request_id}/complete',
        json={'password': 'temporary-pass', 'password_confirmation': 'temporary-pass'},
    )
    client.post('/api/v1/auth/logout')

    authenticated = _login(client, 'viewer', 'temporary-pass')
    assert authenticated.status_code == 200
    assert authenticated.get_json()['data']['credential_change_required'] is True
    assert client.get('/api/v1/users').get_json()['error']['code'] == 'PASSWORD_CHANGE_REQUIRED'

    changed = client.post('/api/v1/auth/password', json={
        'password': 'renewed-password',
        'password_confirmation': 'renewed-password',
    })
    assert changed.status_code == 200
    assert client.get('/api/v1/auth/me').get_json()['data']['credential_change_required'] is False


def test_production_session_cookie_flags(client, app):
    previous_secure = app.config['SESSION_COOKIE_SECURE']
    app.config['SESSION_COOKIE_SECURE'] = True
    try:
        response = _login(client)
    finally:
        app.config['SESSION_COOKIE_SECURE'] = previous_secure

    cookie = response.headers.get('Set-Cookie', '')
    assert 'Secure' in cookie
    assert 'HttpOnly' in cookie
    assert 'SameSite=Lax' in cookie
