"""Pilot defects: HTTP boundaries, revocation, retry receipts and rollback."""
from decimal import Decimal
from io import BytesIO

import pytest
from openpyxl import load_workbook
from sqlalchemy import text

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.soporte import SoporteReporte
from models.usuario import Usuario
from services import notification_service
from services.planning_service import PlanningError, _decimal
from services.work_order_service import WorkOrderValidationError, validate_work_order_payload, lock_work_order_by_id


@pytest.mark.parametrize('body', ['[1]', 'true', '42', '"texto"', 'null', '{"username":'])
def test_login_rejects_non_object_or_malformed_json(client, body):
    response = client.post('/api/v1/auth/login', data=body, content_type='application/json')
    assert response.status_code == 400
    assert response.is_json


def test_account_requests_have_a_small_transport_budget(client):
    response = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': 'x' * 17000})
    assert response.status_code == 413
    assert response.get_json()['error']['code'] == 'REQUEST_TOO_LARGE'


def test_unauthenticated_report_requests_are_denied_before_json_decoding(client, ids, monkeypatch):
    from flask import Request
    def forbid_decoding(*args, **kwargs):
        raise AssertionError('An unauthenticated report must not decode JSON.')
    monkeypatch.setattr(Request, 'get_json', forbid_decoding)
    response = client.post(f"/api/v1/production/orders/{ids['ot']}/photo-report",
        data='{"padding":"' + 'x' * 17000 + '"}', content_type='application/json')
    assert response.status_code == 401


@pytest.mark.parametrize('payload', [
    {'nombre': 'n' * 101, 'username': 'viewer'},
    {'nombre': 'Nombre', 'username': 'u' * 51},
    {'nombre': {'nombre': 'Otro'}, 'username': 'viewer'},
    {'nombre': 'Nombre', 'username': 'otro\tusuario'},
])
def test_profile_rejects_invalid_values_without_writing(app, login, ids, payload):
    response = login('viewer').put('/api/v1/profile', json=payload)
    assert response.status_code == 400
    with app.app_context():
        user = db.session.get(Usuario, ids['users']['viewer'])
        assert user.username == 'viewer' and user.nombre == 'Viewer'


def _login(client, password='valid-password'):
    result = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': password})
    assert result.status_code == 200, result.get_json()


def test_password_change_invalidates_other_sessions_and_keeps_current(app, client):
    other = app.test_client()
    _login(client)
    _login(other)
    changed = client.put('/api/v1/profile/password', json={
        'current_password': 'valid-password', 'new_password': 'new-valid-password',
        'confirmation': 'new-valid-password',
    })
    assert changed.status_code == 200
    assert client.get('/api/v1/profile').status_code == 200
    assert other.get('/api/v1/profile').status_code == 401


def test_logged_out_cookie_cannot_be_replayed(app, client):
    _login(client)
    cookie = client.get_cookie('session').value
    assert client.post('/api/v1/auth/logout').status_code == 200
    replay = app.test_client()
    replay.set_cookie('session', cookie)
    assert replay.get('/api/v1/profile').status_code == 401


def test_failed_session_creation_does_not_record_a_successful_login(app, client, monkeypatch):
    from models.auth_security import AuthSecurityEvent, AuthSession
    from services import auth_sessions
    def fail(*args, **kwargs):
        raise RuntimeError('synthetic binding failure')
    monkeypatch.setattr(auth_sessions, 'start', fail)
    response = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': 'valid-password'})
    assert response.status_code == 503
    with app.app_context():
        assert AuthSecurityEvent.query.filter_by(event_type='LOGIN_SUCCESS').count() == 0
        assert AuthSession.query.count() == 0


def test_password_limits_apply_to_profile(app, login):
    response = login('viewer').put('/api/v1/profile/password', json={
        'current_password': 'valid-password', 'new_password': 'x' * 129,
        'confirmation': 'x' * 129,
    })
    assert response.status_code == 400


def test_order_version_is_not_silently_truncated():
    with pytest.raises(WorkOrderValidationError):
        validate_work_order_payload({
            'ot': 'PILOT-TEST', 'cliente': 'Cliente', 'estado': 'En Proceso',
            'expected_version': 1.9,
        }, mode='edit')


def test_order_lock_reloads_already_loaded_orm_values(app, ids):
    with app.app_context():
        cached = db.session.get(CatalogoOT, ids['ot'])
        version = cached.version
        db.session.execute(text('UPDATE catalogo_ot SET version = :version WHERE item = :id'),
            {'version': version + 1, 'id': ids['ot']})
        assert cached.version == version
        assert lock_work_order_by_id(ids['ot']).version == version + 1
        db.session.rollback()


def test_planned_kg_cannot_overflow_its_numeric_column():
    with pytest.raises(PlanningError):
        _decimal('10000000000', 'kg_planificados')
    assert _decimal('1.23456', 'kg_planificados') == Decimal('1.2346')


def test_support_key_reuse_cannot_hide_another_report(app, login, migrated_schema):
    client = login('viewer')
    payload = {'type': 'DUDA', 'description': 'Primera consulta', 'idempotency_key': 'pilot-support-key'}
    assert client.post('/api/v1/support/reports', json=payload).status_code == 201
    response = client.post('/api/v1/support/reports', json={**payload, 'description': 'Otra consulta'})
    assert response.status_code == 409
    with app.app_context():
        assert SoporteReporte.query.count() == 1


def test_support_notification_failure_rolls_back_the_report(app, login, migrated_schema, monkeypatch):
    def fail(*args, **kwargs):
        raise RuntimeError('synthetic notification failure')
    monkeypatch.setattr(notification_service, 'emit', fail)
    response = login('viewer').post('/api/v1/support/reports',
        json={'type': 'DUDA', 'description': 'Pregunta', 'idempotency_key': 'rollback-support'})
    assert response.status_code == 500
    with app.app_context():
        assert SoporteReporte.query.count() == 0


def test_excel_export_keeps_user_text_as_text(app, login):
    client = login('admin')
    expression = '=HYPERLINK("https://example.invalid","texto")'
    result = client.post('/api/v1/requirements', json={
        'numero': 'PILOT-XLSX', 'tipo': 'SERVICIO', 'fecha': '2026-10-01',
        'detalles': [{'nombre': expression, 'descripcion': '=1+2'}],
    })
    assert result.status_code == 201, result.get_json()
    identifier = result.get_json()['data']['id']
    response = client.get(f'/api/v1/requirements/{identifier}/export')
    assert response.status_code == 200, response.get_json(silent=True)
    workbook = load_workbook(BytesIO(response.data), data_only=False)
    try:
        sheet = workbook.active
        assert sheet['H9'].value == expression and sheet['H9'].data_type == 's'
        assert sheet['I9'].value == '=1+2' and sheet['I9'].data_type == 's'
    finally:
        workbook.close()


@pytest.mark.parametrize('value', [1.9, float('inf'), float('nan')])
def test_component_quantities_are_not_truncated_or_non_finite(value):
    from controllers.produccion_controller import ValidationError, _coerce_int
    with pytest.raises(ValidationError):
        _coerce_int(value, 'cantidad')


def test_extreme_route_weights_return_a_validation_error():
    from services.manual_ot_route_service import ManualOTRouteError, _weight
    with pytest.raises(ManualOTRouteError):
        _weight('1e99')


def test_database_options_honor_the_supplied_environment():
    from utils.database_settings import engine_options
    settings = engine_options('postgresql://u:p@localhost/test', environ={
        'DB_POOL_SIZE': '7', 'DB_CONNECT_TIMEOUT': '3',
    })
    assert settings['pool_size'] == 7
    assert settings['connect_args']['connect_timeout'] == 3
    assert settings['hide_parameters'] is True


def test_database_errors_do_not_log_sensitive_row_values():
    import logging
    from sqlalchemy.exc import IntegrityError
    from utils.logging_config import JsonFormatter
    secret = 'private-password-hash-and-form-text'
    try:
        raise IntegrityError('INSERT INTO usuarios ...', {'password_hash': secret},
            Exception(f'Failing row contains {secret}'))
    except IntegrityError:
        import sys
        record = logging.LogRecord('pilot', logging.ERROR, __file__, 1, 'write_failed', (), sys.exc_info())
        rendered = JsonFormatter().format(record)
    assert secret not in rendered
    assert 'IntegrityError' in rendered and 'test_database_errors' in rendered


@pytest.mark.parametrize('fetch_site', ['cross-site', 'same-site'])
def test_fetch_metadata_rejects_browser_mutations_without_origin(client, fetch_site):
    response = client.post('/api/v1/auth/login', headers={'Sec-Fetch-Site': fetch_site},
        json={'username': 'viewer', 'password': 'valid-password'})
    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'CROSS_SITE_REQUEST'


def test_secure_runtime_rejects_unbound_old_cookies(app, client, login, monkeypatch):
    monkeypatch.setitem(app.config, 'REQUIRE_BOUND_SESSIONS', True)
    login('viewer')
    assert client.get('/api/v1/profile').status_code == 401
    _login(client)
    assert client.get('/api/v1/profile').status_code == 200


def test_login_does_not_bind_a_cookie_to_a_password_reset_mid_login(app, client, monkeypatch):
    import controllers.api_v1_controller as api
    from werkzeug.security import generate_password_hash
    authenticate = api.authenticate
    def reset_after_check(*args):
        result = authenticate(*args)
        with db.engine.begin() as connection:
            connection.execute(text('UPDATE usuarios SET password_hash = :hash WHERE username = :name'),
                {'hash': generate_password_hash('new-admin-reset-password'), 'name': 'viewer'})
        return result
    monkeypatch.setattr(api, 'authenticate', reset_after_check)
    response = client.post('/api/v1/auth/login', json={'username': 'viewer', 'password': 'valid-password'})
    assert response.status_code == 503
    assert client.get('/api/v1/profile').status_code == 401


def test_failed_logout_does_not_claim_revocation(app, client, monkeypatch):
    from services import auth_sessions
    _login(client)
    def fail():
        raise RuntimeError('synthetic revocation failure')
    monkeypatch.setattr(auth_sessions, 'revoke_current', fail)
    response = client.post('/api/v1/auth/logout')
    assert response.status_code == 503
    assert client.get('/api/v1/profile').status_code == 200


def test_reset_after_password_commit_cannot_authenticate_with_the_reset_password(app, client, monkeypatch):
    from werkzeug.security import generate_password_hash
    _login(client)
    reset_hash = generate_password_hash('new-admin-reset-password')
    commit = db.session.commit
    def reset_after_commit():
        commit()
        with db.engine.begin() as connection:
            connection.execute(text('UPDATE usuarios SET password_hash = :hash WHERE username = :name'),
                {'hash': reset_hash, 'name': 'viewer'})
    monkeypatch.setattr(db.session, 'commit', reset_after_commit)
    response = client.put('/api/v1/profile/password', json={
        'current_password': 'valid-password', 'new_password': 'new-valid-password',
        'confirmation': 'new-valid-password',
    })
    assert response.status_code == 200
    assert client.get('/api/v1/profile').status_code == 401


def test_notification_polling_does_not_keep_an_idle_session_alive(app, client, migrated_schema):
    _login(client)
    # Bootstrap publishes the new CSRF token before periodic header polling.
    assert client.get('/api/v1/auth/me').status_code == 200
    response = client.get('/api/v1/notifications/summary')
    assert response.status_code == 200
    assert 'session=' not in ' '.join(response.headers.getlist('Set-Cookie'))
    assert 'session=' in ' '.join(client.get('/api/v1/profile').headers.getlist('Set-Cookie'))


def test_session_cookie_expiration_is_still_enforced(app, client, monkeypatch):
    from datetime import timedelta
    from itsdangerous.timed import TimestampSigner
    _login(client)
    monkeypatch.setitem(app.config, 'PERMANENT_SESSION_LIFETIME', timedelta(seconds=1))
    original = TimestampSigner.get_timestamp
    monkeypatch.setattr(TimestampSigner, 'get_timestamp', lambda self: original(self) + 2)
    assert client.get('/api/v1/profile').status_code == 401


def test_historical_labor_dates_use_the_plant_day(monkeypatch):
    from datetime import date
    from services import labor_history
    monkeypatch.setattr(labor_history, 'plant_day', lambda: date(2026, 10, 14))
    assert labor_history.day('2026-10-14') == date(2026, 10, 14)
    with pytest.raises(ValueError):
        labor_history.day('2026-10-15')


@pytest.mark.parametrize('field, value', [('modo_costo', []), ('moneda', {}), ('moneda', False)])
def test_history_cost_configuration_rejects_non_text_enums(field, value):
    from types import SimpleNamespace
    from services.labor_history import configuration
    from services.production_labor_service import ProductionLaborError
    file = SimpleNamespace(hojas=[{'nombre': 'Hoja', 'filas': 4, 'columnas': 4}])
    with pytest.raises(ProductionLaborError):
        configuration(file, {'hoja': 'Hoja', 'encabezado': 1,
            'columnas': {'fecha': 0, 'codigo': 1, 'ot': 2, 'horas': 3}, field: value})


def test_excel_entities_are_rejected_as_invalid_input():
    from zipfile import ZipFile
    from openpyxl import Workbook
    from services.labor_history_excel import open_excel
    from services.production_labor_service import ProductionLaborError
    source, malicious = BytesIO(), BytesIO()
    workbook = Workbook()
    workbook.active.append(['fecha', 'trabajador', 'horas'])
    workbook.save(source)
    workbook.close()
    with ZipFile(source) as original, ZipFile(malicious, 'w') as archive:
        for entry in original.infolist():
            data = original.read(entry.filename)
            if entry.filename == 'xl/workbook.xml':
                data = data.replace(b'<workbook ', b'<!DOCTYPE workbook [<!ENTITY marker "blocked">]><workbook ', 1)
                data = data.replace(b'name="Sheet"', b'name="&marker;"', 1)
            archive.writestr(entry, data)
    with pytest.raises(ProductionLaborError):
        open_excel(malicious.getvalue())


def test_required_password_change_clears_states_for_historical_usernames(app, client, ids):
    from models.auth_security import AuthLoginState
    with app.app_context():
        db.session.add_all([AuthLoginState(user_id=ids['users']['viewer'], normalized_username=name,
            must_change_password=True) for name in ('viewer.old', 'viewer')])
        db.session.commit()
    _login(client)
    assert client.get('/api/v1/auth/me').get_json()['data']['credential_change_required'] is True
    response = client.post('/api/v1/auth/password', json={
        'password': 'renewed-password', 'password_confirmation': 'renewed-password',
    })
    assert response.status_code == 200
    assert client.get('/api/v1/auth/me').get_json()['data']['credential_change_required'] is False


@pytest.mark.parametrize('field, value', [('roles', [{}]), ('activo', 'false'), ('password', 'x' * 129)])
def test_admin_account_payloads_are_validated(app, client, ids, login, field, value):
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
        db.session.commit()
    response = login('admin').put(f"/api/v1/users/{ids['users']['viewer']}", json={
        'nombre': 'Viewer', 'username': 'viewer', 'roles': ['produccion_planta'],
        'activo': True, field: value,
    })
    assert response.status_code == 400
    with app.app_context():
        assert db.session.get(Usuario, ids['users']['viewer']).activo is True
