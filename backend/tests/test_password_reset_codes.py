"""«¿Olvidaste tu contraseña?» con código enviado al correo (20261210_0109)."""
import re

import pytest
from werkzeug.security import check_password_hash

from db_config import db
from models.auth_security import AuthLoginState, AuthPasswordResetCode, AuthSecurityEvent, AuthUserEmail
from models.usuario import Usuario
from services import mail_service, password_reset_codes
from utils.clock import utc_now_aware

pytestmark = pytest.mark.usefixtures('migrated_schema')

NEW_PASSWORD = 'otra-clave-2027'


@pytest.fixture
def sent(monkeypatch):
    """Correos «enviados»: lista de (para, asunto, texto)."""
    monkeypatch.setenv('CORREO_USUARIO', 'notificaciones@ejemplo.pe')
    monkeypatch.setenv('CORREO_CLAVE', 'abcd efgh ijkl mnop')
    outbox = []
    monkeypatch.setattr(mail_service, 'send', lambda to, subject, text: outbox.append((to, subject, text)) or True)
    return outbox


def _set_email(app, username, email):
    with app.app_context():
        user = Usuario.query.filter_by(username=username).one()
        db.session.add(AuthUserEmail(user_id=user.id, email=email, updated_at=utc_now_aware()))
        db.session.commit()


def _code(outbox):
    return re.search(r'\b(\d{6})\b', outbox[-1][2]).group(1)


def _confirm(client, code, username='viewer', password=NEW_PASSWORD):
    return client.post('/api/v1/auth/password-reset-code/confirm', json={
        'username': username, 'code': code, 'password': password, 'password_confirmation': password,
    })


def test_not_offered_without_mail_account(client, monkeypatch):
    monkeypatch.delenv('CORREO_USUARIO', raising=False)
    monkeypatch.delenv('CORREO_CLAVE', raising=False)

    body = client.get('/api/v1/auth/password-reset-code').get_json()

    assert body == {'data': {'available': False}}


def test_code_from_the_mail_sets_the_new_password(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')
    assert client.get('/api/v1/auth/password-reset-code').get_json()['data']['available'] is True

    requested = client.post('/api/v1/auth/password-reset-code', json={'username': 'Viewer'})
    confirmed = _confirm(client, _code(sent))

    assert requested.status_code == 202
    assert sent[-1][0] == 'viewer@ejemplo.pe'
    assert confirmed.status_code == 200
    with app.app_context():
        user = Usuario.query.filter_by(username='viewer').one()
        assert check_password_hash(user.password_hash, NEW_PASSWORD)
        assert AuthSecurityEvent.query.filter_by(event_type='PASSWORD_RESET_CODE_USED').count() == 1
    login = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': NEW_PASSWORD})
    assert login.get_json()['data']['authenticated'] is True


def test_can_be_requested_with_the_email(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')

    client.post('/api/v1/auth/password-reset-code', json={'username': 'VIEWER@ejemplo.pe'})

    assert [to for to, _s, _t in sent] == ['viewer@ejemplo.pe']


def test_response_is_the_same_for_unknown_or_without_email(client, app, sent):
    unknown = client.post('/api/v1/auth/password-reset-code', json={'username': 'nadie'})
    without_email = client.post('/api/v1/auth/password-reset-code', json={'username': 'editor'})

    assert unknown.status_code == without_email.status_code == 202
    assert unknown.get_json() == without_email.get_json()
    assert sent == []


def test_code_works_once(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')
    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})
    code = _code(sent)

    assert _confirm(client, code).status_code == 200
    again = _confirm(client, code, password='tercera-clave-99')

    assert again.status_code == 400
    assert again.get_json()['error']['code'] == 'INVALID_RESET_CODE'


def test_five_wrong_codes_burn_the_code(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')
    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})
    code = _code(sent)
    wrong = '000000' if code != '000000' else '111111'

    for _ in range(password_reset_codes.ATTEMPTS_PER_CODE):
        assert _confirm(client, wrong).status_code == 400

    assert _confirm(client, code).status_code == 400


def test_a_second_request_within_a_minute_sends_nothing(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')

    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})
    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})

    assert len(sent) == 1
    with app.app_context():
        assert AuthPasswordResetCode.query.count() == 1


def test_new_password_follows_the_usual_rules(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')
    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})

    response = _confirm(client, _code(sent), password='corta')

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'VALIDATION'


def test_reset_with_code_unlocks_and_clears_pending_change(client, app, sent):
    _set_email(app, 'viewer', 'viewer@ejemplo.pe')
    # Tres fallos bloquean la dirección (LOCK_THRESHOLD).
    for _ in range(3):
        client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': 'equivocada'})
    locked = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': 'valid-password'})
    assert locked.status_code != 200
    with app.app_context():
        state = AuthLoginState.query.filter_by(normalized_username='viewer').one()
        state.must_change_password = True
        db.session.commit()
    client.post('/api/v1/auth/password-reset-code', json={'username': 'viewer'})

    assert _confirm(client, _code(sent)).status_code == 200

    response = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': NEW_PASSWORD})
    assert response.status_code == 200, response.get_json()
    body = response.get_json()['data']
    assert body['authenticated'] is True
    assert not body.get('credential_change_required')


def test_admin_sets_and_lists_the_email(client, app, login):
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
    login('admin')

    created = client.post('/api/v1/users', json={
        'nombre': 'Carla Ruiz', 'username': 'carla.ruiz', 'password': 'contrasena-temporal-1',
        'roles': ['produccion_planta'], 'email': 'Carla@Ejemplo.pe',
    })
    assert created.status_code == 201, created.get_json()
    user_id = created.get_json()['data']['id']
    listed = {u['username']: u for u in client.get('/api/v1/users').get_json()['data']['users']}
    assert listed['carla.ruiz']['email'] == 'carla@ejemplo.pe'

    payload = {'nombre': 'Carla Ruiz', 'username': 'carla.ruiz', 'roles': ['produccion_planta'], 'activo': True}
    bad = client.put(f'/api/v1/users/{user_id}', json={**payload, 'email': 'no-es-correo'})
    assert bad.status_code == 400
    cleared = client.put(f'/api/v1/users/{user_id}', json={**payload, 'email': ''})
    assert cleared.status_code == 200, cleared.get_json()
    listed = {u['username']: u for u in client.get('/api/v1/users').get_json()['data']['users']}
    assert listed['carla.ruiz']['email'] is None


def test_mail_password_spaces_are_ignored(monkeypatch):
    monkeypatch.setenv('CORREO_USUARIO', 'a@b.pe')
    monkeypatch.setenv('CORREO_CLAVE', 'abcd efgh ijkl mnop')
    assert mail_service._account() == ('a@b.pe', 'abcdefghijklmnop')
