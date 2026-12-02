"""Toda ruta registrada exige sesión y permiso, salvo las listas explícitas.

Las pruebas de permisos por funcionalidad sólo ven las rutas que alguien
recordó probar. Esta recorre ``app.url_map`` completo: una ruta nueva o
heredada sin ``permission_required`` falla aquí aunque nadie la haya escrito
en otra prueba. Así se escaparon cinco lecturas de producción, una de ellas
con el DNI de todo el personal.

Para añadir una ruta a una lista hay que justificar en el comentario por qué
no necesita permiso.
"""
import re

import pytest
from werkzeug.security import generate_password_hash

from db_config import db
from extensions import limiter
from models.usuario import Usuario


# Rutas que se atienden sin sesión. Las de dispositivo y enlace de invitado
# tienen su propia credencial (token del agente o del enlace).
PUBLIC_ENDPOINTS = frozenset({
    'static',
    'react_assets',
    'index',
    'spa_fallback',
    'favicon',
    'robots_txt_resource',
    'sitemap_xml_resource',
    'tsm_sac_attendance_template',
    'health',
    'health_live',
    'api_v1_bp.api_login',
    'api_v1_bp.api_logout',
    'api_v1_bp.current_session',
    'api_v1_bp.create_password_reset_request',
    # Enlace de invitado al avance: autenticado por el token del enlace.
    'api_v1_bp.open_order_progress_session',
    'api_v1_bp.shared_packing_progress',
    # Agente del marcador de asistencia: autenticado por su token.
    'api_v1_bp.attendance_agent_session',
    'api_v1_bp.attendance_agent_status',
    'api_v1_bp.attendance_ingest_events',
    'api_v1_bp.attendance_ingest_hook',
    'api_v1_bp.attendance_sync_people',
})

# Rutas sobre la propia cuenta: cualquier usuario con sesión las usa, tenga
# o no permisos de módulo.
SELF_SERVICE_ENDPOINTS = frozenset({
    'api_v1_bp.api_presence_heartbeat',
    'api_v1_bp.change_required_password',
    # Segundo factor de la propia cuenta (TSM-SEC-004).
    'api_v1_bp.api_mfa_status',
    'api_v1_bp.api_mfa_setup',
    'api_v1_bp.api_mfa_confirm',
    'api_v1_bp.api_mfa_disable',
    'api_v1_bp.profile_data',
    'api_v1_bp.update_profile',
    'api_v1_bp.change_password',
    'api_v1_bp.onboarding_finish',
    'api_v1_bp.notifications_collection',
    'api_v1_bp.notifications_alerts',
    'api_v1_bp.notifications_alerts_seen',
    'api_v1_bp.notifications_mark_read',
    'api_v1_bp.notifications_mark_unread',
    'api_v1_bp.notifications_summary',
    'api_v1_bp.notifications_subscriptions',
    'api_v1_bp.notifications_subscription_update',
    'api_v1_bp.notifications_subscription_clear',
    'api_v1_bp.support_report_create',
    'api_v1_bp.support_reports_mine',
})

DENIED = {401, 403}
MUTATING = {'POST', 'PUT', 'PATCH', 'DELETE'}
_PARAMETER = re.compile(r'<(?:(\w+)(?:\([^)]*\))?:)?\w+>')


def _concrete_url(rule):
    return _PARAMETER.sub(
        lambda match: '1' if match.group(1) in {'int', 'float'} else 'x',
        rule,
    )


def _requests(app):
    for rule in sorted(app.url_map.iter_rules(), key=lambda item: item.rule):
        for method in sorted(rule.methods - {'HEAD', 'OPTIONS'}):
            yield method, _concrete_url(rule.rule), rule.endpoint


def _status(client, method, url):
    options = {}
    if method in MUTATING:
        # Misma origen: el rechazo debe venir del permiso, no de la defensa
        # contra peticiones cruzadas.
        options = {'json': {}, 'headers': {'Origin': 'http://localhost'}}
    try:
        return client.open(url, method=method, **options)
    except Exception as exc:  # noqa: BLE001 - se informa como fallo de la ruta
        return exc


def _describe(method, url, endpoint, response):
    if isinstance(response, Exception):
        return f'{method} {url} ({endpoint}) -> {type(response).__name__}'
    return f'{method} {url} ({endpoint}) -> {response.status_code}'


@pytest.fixture()
def no_permission_user(app):
    with app.app_context():
        user = Usuario(
            username='sin_permisos',
            nombre='Sin permisos',
            rol='sin_rol',
            activo=True,
            password_hash=generate_password_hash('clave-de-prueba-1'),
        )
        db.session.add(user)
        db.session.commit()
        assert user.roles == []
        assert not user.has_permission('production.view')
        return user.id


@pytest.fixture()
def unlimited(monkeypatch):
    monkeypatch.setattr(limiter, 'enabled', False)


def test_las_listas_solo_nombran_rutas_que_existen(app):
    endpoints = {rule.endpoint for rule in app.url_map.iter_rules()}

    assert PUBLIC_ENDPOINTS - endpoints == set()
    assert SELF_SERVICE_ENDPOINTS - endpoints == set()
    assert PUBLIC_ENDPOINTS & SELF_SERVICE_ENDPOINTS == set()


def test_sin_sesion_ninguna_ruta_privada_responde(app, migrated_schema, unlimited):
    failures = []
    for method, url, endpoint in _requests(app):
        if endpoint in PUBLIC_ENDPOINTS:
            continue
        with app.test_client() as anonymous:
            response = _status(anonymous, method, url)
        if isinstance(response, Exception):
            failures.append(_describe(method, url, endpoint, response))
            continue
        redirected_to_login = (
            response.status_code == 302
            and '/login' in response.headers.get('Location', '')
        )
        if response.status_code not in DENIED and not redirected_to_login:
            failures.append(_describe(method, url, endpoint, response))

    assert failures == []


def test_un_usuario_sin_permisos_solo_alcanza_su_propia_cuenta(
        app, migrated_schema, no_permission_user, unlimited,
):
    failures = []
    for method, url, endpoint in _requests(app):
        if endpoint in PUBLIC_ENDPOINTS | SELF_SERVICE_ENDPOINTS:
            continue
        with app.test_client() as client:
            with client.session_transaction() as session:
                session['_user_id'] = str(no_permission_user)
                session['_fresh'] = True
            response = _status(client, method, url)
        if isinstance(response, Exception) or response.status_code not in DENIED:
            failures.append(_describe(method, url, endpoint, response))

    assert failures == []


def test_las_mutaciones_de_la_matriz_pasan_la_defensa_de_origen(
        app, migrated_schema, no_permission_user, unlimited,
):
    """Control: si el origen se rechazara, todo daría 403 y la matriz mentiría."""
    with app.test_client() as client:
        with client.session_transaction() as session:
            session['_user_id'] = str(no_permission_user)
            session['_fresh'] = True
        response = _status(client, 'PUT', '/api/v1/profile/password')

    assert response.status_code == 400
