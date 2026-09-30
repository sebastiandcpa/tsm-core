"""Presencia de usuarios: activo ahora, pestaña abierta sin uso, desconectado.

El pulso debe ser barato (una fila por usuario, escrituras limitadas) y no
debe mantener viva una sesión olvidada.
"""

from datetime import datetime, timedelta, timezone

from db_config import db
from models.auth_security import AuthUserPresence
from models.usuario import Usuario
from services.user_presence_service import (
    ACTIVE,
    IDLE,
    OFFLINE,
    presence_by_user,
    record_heartbeat,
)


NOW = datetime(2026, 9, 18, 15, 0, tzinfo=timezone.utc)


def _login(client, username='admin', password='valid-password'):
    response = client.post('/api/v1/auth/login', json={
        'username': username,
        'password': password,
    })
    assert response.status_code == 200, response.get_data(as_text=True)


def _user_id(username='admin'):
    return Usuario.query.filter_by(username=username).one().id


def _presence(client, username):
    response = client.get('/api/v1/users')
    assert response.status_code == 200, response.get_data(as_text=True)
    rows = {row['username']: row for row in response.get_json()['data']['users']}
    return rows[username]['presencia']


def test_heartbeat_requires_a_session(client):
    response = client.post('/api/v1/auth/presence', json={'idle_seconds': 0})
    assert response.status_code == 401


def test_heartbeat_marks_the_user_active_and_answers_without_body(client):
    _login(client)
    response = client.post('/api/v1/auth/presence', json={'idle_seconds': 3, 'visible': True})
    assert response.status_code == 204
    assert response.get_data() == b''
    assert _presence(client, 'admin')['estado'] == ACTIVE


def test_account_that_never_sent_a_heartbeat_is_offline(client):
    _login(client)
    presence = _presence(client, 'viewer')
    assert presence == {'estado': OFFLINE, 'desde': None}


def test_open_tab_without_interaction_is_idle(app):
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=40 * 60, visible=False, now=NOW)
        state = presence_by_user([user_id], now=NOW + timedelta(minutes=1))[user_id]
    assert state['estado'] == IDLE
    assert state['desde'] == (NOW - timedelta(minutes=40)).isoformat()


def test_missing_heartbeats_mean_offline(app):
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=0, visible=True, now=NOW)
        still_there = presence_by_user([user_id], now=NOW + timedelta(minutes=4))[user_id]
        gone = presence_by_user([user_id], now=NOW + timedelta(minutes=6))[user_id]
    assert still_there['estado'] == ACTIVE
    assert gone == {'estado': OFFLINE, 'desde': NOW.isoformat()}


def test_hidden_tab_gets_a_longer_grace(app):
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=0, visible=False, now=NOW)
        # 9 min sin pulso: con la pestaña visible ya sería «desconectado»;
        # oculta, el navegador espacia los pulsos y sigue contando como abierta.
        state = presence_by_user([user_id], now=NOW + timedelta(minutes=9))[user_id]
    assert state['estado'] == IDLE


def test_writes_are_throttled_per_user(app):
    with app.app_context():
        user_id = _user_id()
        assert record_heartbeat(user_id, 0, True, now=NOW) is True
        # Otra pestaña 10 s después: no reescribe la fila.
        assert record_heartbeat(user_id, 0, True, now=NOW + timedelta(seconds=10)) is False
        # Cambiar de visibilidad sí se registra, para no esperar al tope.
        assert record_heartbeat(user_id, 0, False, now=NOW + timedelta(seconds=20)) is True
        assert record_heartbeat(user_id, 0, False, now=NOW + timedelta(seconds=70)) is True
        assert AuthUserPresence.query.filter_by(user_id=user_id).count() == 1


def test_forgotten_tab_does_not_erase_recent_use(app):
    """Una pestaña olvidada en segundo plano no pisa a la que está en uso."""
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=0, visible=True, now=NOW)
        # La otra pestaña, sin tocarse desde hace 35 min, avisa 30 s después.
        assert record_heartbeat(
            user_id, idle_seconds=35 * 60, visible=False,
            now=NOW + timedelta(seconds=30),
        ) is True
        state = presence_by_user([user_id], now=NOW + timedelta(minutes=1))[user_id]
        row = db.session.get(AuthUserPresence, user_id)
        last_seen = row.last_seen_at.replace(tzinfo=timezone.utc)
    assert state == {'estado': ACTIVE, 'desde': NOW.isoformat()}
    # La pestaña olvidada sí cuenta como aplicación abierta.
    assert last_seen == NOW + timedelta(seconds=30)


def test_recent_use_is_not_starved_by_another_device(app):
    """Dos equipos visibles: el olvidado no bloquea el pulso del que se usa."""
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=0, visible=True, now=NOW)
        at = NOW
        for _ in range(4):
            # Equipo olvidado (40 min sin uso) y, 20 s después, el equipo en
            # uso con un clic reciente: cae dentro del tope de escrituras.
            record_heartbeat(
                user_id, idle_seconds=40 * 60, visible=True,
                now=at + timedelta(seconds=100),
            )
            assert record_heartbeat(
                user_id, idle_seconds=5, visible=True,
                now=at + timedelta(seconds=120),
            ) is True
            at += timedelta(seconds=120)
        state = presence_by_user([user_id], now=at + timedelta(seconds=30))[user_id]
    assert state == {
        'estado': ACTIVE,
        'desde': (at - timedelta(seconds=5)).isoformat(),
    }


def test_logout_marks_the_user_offline(client, app):
    _login(client)
    assert client.post('/api/v1/auth/presence', json={'idle_seconds': 0}).status_code == 204
    assert client.post('/api/v1/auth/logout').status_code == 200
    with app.app_context():
        user_id = _user_id()
        state = presence_by_user([user_id])[user_id]
    assert state['estado'] == OFFLINE
    assert state['desde'] is not None


def test_heartbeat_does_not_extend_the_session_cookie(client):
    _login(client)
    response = client.post('/api/v1/auth/presence', json={'idle_seconds': 0})
    assert response.status_code == 204
    cookies = ' '.join(response.headers.getlist('Set-Cookie'))
    assert 'session=' not in cookies

    # Una petición normal sí desliza el vencimiento, como siempre.
    normal = client.get('/api/v1/auth/me')
    assert 'session=' in ' '.join(normal.headers.getlist('Set-Cookie'))


def test_presence_is_only_served_to_user_managers(client):
    _login(client, 'viewer')
    denied = client.get('/api/v1/users')
    assert denied.status_code == 403
    assert 'presencia' not in denied.get_data(as_text=True)


def test_negative_or_huge_idle_values_are_clamped(app):
    with app.app_context():
        user_id = _user_id()
        record_heartbeat(user_id, idle_seconds=-50, visible=True, now=NOW)
        row = db.session.get(AuthUserPresence, user_id)
        assert row.last_interaction_at.replace(tzinfo=timezone.utc) == NOW
