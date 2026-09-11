"""Último acceso de cada cuenta de usuario.

Es el inicio de sesión del usuario en el sistema, no la sesión de fabricación
de un operario (`SesionPersonalProceso`), que no se toca aquí.

Se deriva del registro de seguridad que el propio login ya escribe: sólo hay
`LOGIN_SUCCESS` después de verificar la contraseña, de modo que un intento
fallido, un usuario inexistente o una petición normal de la API no pueden
mover esa fecha.
"""

from datetime import datetime, timedelta, timezone

from db_config import db
from models.auth_security import AuthSecurityEvent
from models.usuario import Usuario
from services.auth_security_service import (
    last_successful_login,
    last_successful_logins,
)


def _login(client, username='admin', password='valid-password'):
    return client.post('/api/v1/auth/login', json={
        'username': username,
        'password': password,
    })


def _users_payload(client):
    response = client.get('/api/v1/users')
    assert response.status_code == 200, response.get_data(as_text=True)
    return {row['username']: row for row in response.get_json()['data']['users']}


def test_successful_login_records_the_last_access(client, app):
    before = datetime.now(timezone.utc) - timedelta(seconds=5)
    assert _login(client).status_code == 200

    with app.app_context():
        user_id = Usuario.query.filter_by(username='admin').one().id
        moment = last_successful_login(user_id)
    assert moment is not None
    assert moment >= before


def test_failed_login_does_not_record_an_access(client, app):
    assert _login(client, 'admin', 'contraseña-incorrecta').status_code == 401

    with app.app_context():
        user_id = Usuario.query.filter_by(username='admin').one().id
        assert last_successful_login(user_id) is None


def test_unknown_user_records_nothing(client, app):
    assert _login(client, 'no-existe', 'valid-password').status_code == 401

    with app.app_context():
        assert last_successful_logins() == {}


def test_browsing_the_application_does_not_move_the_last_access(client, app, login):
    session = login('admin')
    with app.app_context():
        user_id = Usuario.query.filter_by(username='admin').one().id
        # Un acceso registrado ayer, como el de una cuenta que ya venía usándose.
        yesterday = datetime.now(timezone.utc) - timedelta(days=1)
        db.session.add(AuthSecurityEvent(
            user_id=user_id, normalized_username='admin',
            event_type='LOGIN_SUCCESS', created_at=yesterday,
        ))
        db.session.commit()

    assert session.get('/api/v1/users').status_code == 200
    assert session.get('/api/v1/auth/me').status_code == 200

    with app.app_context():
        moment = last_successful_login(user_id)
    # Sigue siendo el de ayer: navegar no es iniciar sesión.
    assert moment is not None
    assert (datetime.now(timezone.utc) - moment) > timedelta(hours=23)


def test_only_the_latest_access_is_reported(client, app, login):
    with app.app_context():
        user_id = Usuario.query.filter_by(username='admin').one().id
        base = datetime.now(timezone.utc) - timedelta(days=3)
        for offset in (0, 1, 2):
            db.session.add(AuthSecurityEvent(
                user_id=user_id, normalized_username='admin',
                event_type='LOGIN_SUCCESS',
                created_at=base + timedelta(days=offset),
            ))
        db.session.commit()

        latest = last_successful_login(user_id)
    assert latest is not None
    assert abs((latest - (base + timedelta(days=2))).total_seconds()) < 1


def test_administration_reports_the_last_access_per_user(client, app, login):
    assert _login(client).status_code == 200  # admin entra de verdad
    session = login('admin')

    users = _users_payload(session)
    assert users['admin']['ultimo_acceso'] is not None
    # Una cuenta que nunca inició sesión viaja como null, no como una fecha
    # inventada: el frontend la muestra como «Nunca».
    assert users['viewer']['ultimo_acceso'] is None


def test_last_access_is_an_utc_instant_with_offset(client, app, login):
    assert _login(client).status_code == 200
    session = login('admin')

    value = _users_payload(session)['admin']['ultimo_acceso']
    parsed = datetime.fromisoformat(value)
    assert parsed.tzinfo is not None
    assert parsed.utcoffset() == timedelta(0)


def test_last_access_is_only_visible_to_user_administration(client, login):
    """Sin `users.manage` el endpoint no responde: no basta con ocultar la columna."""
    assert client.get('/api/v1/users').status_code == 401

    for role in ('viewer', 'editor'):
        denied = login(role).get('/api/v1/users')
        assert denied.status_code == 403, role
        assert 'ultimo_acceso' not in denied.get_data(as_text=True)

    assert login('admin').get('/api/v1/users').status_code == 200


def test_login_and_logout_keep_working(client, app):
    """El registro del acceso no puede alterar el contrato de autenticación."""
    logged = _login(client)
    assert logged.status_code == 200
    body = logged.get_json()['data']
    assert body['authenticated'] is True
    assert body['user']['display_name']
    assert 'permissions' in body['user']

    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is True
    assert client.post('/api/v1/auth/logout').status_code == 200
    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is False


def test_production_work_sessions_are_untouched(app):
    """El último acceso no tiene relación con las sesiones de fabricación."""
    from models.produccion import SesionPersonalProceso
    with app.app_context():
        assert SesionPersonalProceso.query.count() == 0
        assert not hasattr(Usuario, 'sesiones_personal_proceso')
