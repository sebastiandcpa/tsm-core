from pathlib import Path

import pytest

import controllers.reporte_fotografico_controller as report_controller
from app import _classify_database_error, _normalize_database_url
from db_config import db
from models.catalogo_ot import CatalogoOT


@pytest.fixture()
def editor(app, ids, login):
    """Quien carga OT y genera reportes: Producción Oficina más Comercial.

    Los permisos salen de los roles de la matriz (utils/rbac_catalog.py); el
    campo ``rol`` heredado del usuario ya no concede nada por sí solo.
    """
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['editor'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one()
            for key in ('produccion_oficina', 'comercial')
        ]
        db.session.commit()
    return login('editor')


def test_health_checks_database(client, migrated_schema):
    response = client.get('/health', headers={'X-Request-ID': 'health-test'})

    assert response.status_code == 200
    assert response.get_json() == {'status': 'ok', 'database': 'available', 'schema': 'current'}
    assert response.headers['X-Request-ID'] == 'health-test'


def test_liveness_does_not_query_database(client, monkeypatch):
    def fail_if_queried(*_args, **_kwargs):
        raise AssertionError('The liveness endpoint must not query PostgreSQL')

    monkeypatch.setattr(db.session, 'execute', fail_if_queried)
    response = client.get('/health/live')

    assert response.status_code == 200
    assert response.get_json() == {'status': 'ok', 'service': 'tsm-core'}


def test_readiness_alias_checks_database(client, migrated_schema):
    response = client.get('/health/ready')

    assert response.status_code == 200
    assert response.get_json() == {'status': 'ok', 'database': 'available', 'schema': 'current'}


def test_missing_asset_returns_404_not_the_spa_shell(client):
    """Regression guard: /assets/* must never fall through to index.html."""
    response = client.get('/assets/does-not-exist.js')

    assert response.status_code == 404


def test_real_built_asset_is_served_with_correct_type(client):
    from app import _REACT_ASSETS

    if not _REACT_ASSETS.is_dir():
        pytest.skip('frontend/dist/assets is not built in this environment')

    asset_files = [entry for entry in _REACT_ASSETS.iterdir() if entry.is_file()]
    if not asset_files:
        pytest.skip('frontend/dist/assets is empty in this environment')

    sample = next((entry for entry in asset_files if entry.suffix == '.js'), asset_files[0])
    response = client.get(f'/assets/{sample.name}')

    assert response.status_code == 200
    if sample.suffix == '.js':
        assert 'javascript' in response.content_type
    elif sample.suffix == '.css':
        assert response.content_type.startswith('text/css')


def test_https_csrf_keeps_request_logging_and_accepts_same_origin_referrer(
    app,
    client,
    login,
    ids,
    editor,
    monkeypatch,
):
    previous_enabled = app.config['WTF_CSRF_ENABLED']
    previous_strict = app.config['WTF_CSRF_SSL_STRICT']
    app.config.update(WTF_CSRF_ENABLED=True, WTF_CSRF_SSL_STRICT=True)
    try:
        login('editor')
        # Legacy mutations remain CSRF-protected even though Jinja token pages
        # are retired. Generate a genuine signed token in an isolated context.
        from flask import session
        from flask_wtf.csrf import generate_csrf
        with app.test_request_context(base_url='https://localhost'):
            csrf_token = generate_csrf()
            raw_token = session['csrf_token']
        with client.session_transaction() as client_session:
            client_session['csrf_token'] = raw_token

        rejected = client.put(
            f'/api/seguimiento/{ids["ot"]}/fotos',
            json={'photos': []},
            headers={'X-CSRFToken': csrf_token},
            base_url='https://localhost',
        )
        assert rejected.status_code == 400
        assert rejected.get_json()['code'] == 'csrf_expired'
        assert rejected.headers['X-Request-ID']

        monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
        monkeypatch.setattr(
            report_controller,
            'get_unique_images_for_ot',
            lambda _service, _ot_code: (True, []),
        )
        accepted = client.put(
            f'/api/seguimiento/{ids["ot"]}/fotos',
            json={'photos': []},
            headers={
                'X-CSRFToken': csrf_token,
                'Referer': 'https://localhost/seguimiento/ot/2026-TEST',
            },
            base_url='https://localhost',
        )
        assert accepted.status_code == 200

        report_request = client.post(
            f"/api/v1/production/orders/{ids['ot']}/photo-report",
            json={'selected_images': []},
            headers={'Referer': 'https://localhost/production/orders/1'},
            base_url='https://localhost',
        )
        assert report_request.status_code == 400
        assert report_request.get_json()['error']['code'] == 'MISSING_SELECTION'
    finally:
        app.config.update(
            WTF_CSRF_ENABLED=previous_enabled,
            WTF_CSRF_SSL_STRICT=previous_strict,
        )


def test_secret_key_has_no_source_fallback():
    source = Path('app.py').read_text(encoding='utf-8-sig')

    assert "os.environ.get('SECRET_KEY')" in source
    assert 'clave-secreta-tsm-produccion-2026' not in source
    assert 'db.create_all()' not in source


def test_database_url_normalizes_common_dashboard_pastes():
    expected = (
        'postgresql://app_user:example@database.example.com/'
        'tsm_core?sslmode=require&channel_binding=require'
    )

    assert _normalize_database_url(expected) == expected
    assert _normalize_database_url(f"psql '{expected}'") == expected
    assert _normalize_database_url(f'  DATABASE_URL="{expected}"  ') == expected
    assert _normalize_database_url('sqlite:///test.sqlite') == 'sqlite:///test.sqlite'


def test_database_url_rejects_documentation_placeholder():
    with pytest.raises(ValueError, match='valores de ejemplo'):
        _normalize_database_url(
            'postgresql://app_user:password@host-pooler:5432/tsm_core?sslmode=require'
        )


def test_database_error_classification_does_not_expose_details():
    assert _classify_database_error(
        RuntimeError('password authentication failed for user "example"')
    ) == 'authentication_failed'
    assert _classify_database_error(
        RuntimeError('could not translate host name "example.invalid"')
    ) == 'dns_failed'
    assert _classify_database_error(
        RuntimeError('invalid dsn: invalid connection option "channel_binding"')
    ) == 'invalid_connection_option'
    assert _classify_database_error(RuntimeError('unexpected database error')) == 'connection_failed'


def test_logout_requires_post_and_clears_session(client, login):
    login('viewer')

    assert client.get('/api/v1/auth/logout').status_code in (404, 405)
    response = client.post('/api/v1/auth/logout')

    assert response.status_code == 200
    assert client.get('/api/v1/orders').status_code == 401
    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is False


def test_retired_login_post_is_not_a_second_authentication_surface(client):
    responses = [
        client.post('/', data={'username': 'unknown', 'password': 'wrong'})
        for _ in range(6)
    ]

    assert [response.status_code for response in responses] == [405] * 6
    assert client.get('/api/v1/auth/me').get_json()['data']['authenticated'] is False


def test_api_login_is_rate_limited(client):
    responses = [
        client.post('/api/v1/auth/login', json={
            'username': f'unknown-{index}',
            'password': 'wrong',
        })
        for index in range(6)
    ]

    assert [response.status_code for response in responses[:5]] == [401] * 5
    assert responses[5].status_code == 429
    assert 'Retry-After' in responses[5].headers
    assert responses[5].get_json()['success'] is False
    assert responses[5].get_json()['error']['code'] == 'RATE_LIMITED'


def test_ot_payload_is_fully_validated(client, login, editor):
    login('editor')
    invalid_payloads = [
        None,
        {'modo': 'remove'},
        {
            'modo': 'create',
            'ot': '<script>',
            'cliente': 'Cliente',
            'fecha_iniciado': '2026-07-30',
            'fecha_termino': '2026-08-30',
            'descripcion': '',
            'estado': 'En Proceso',
        },
        # Una OT sin fecha de término es válida desde e2b1de5: las fechas de
        # fabricación se configuran después. Lo inválido es que termine antes.
        {
            'modo': 'create',
            'ot': '2026-0100',
            'cliente': 'Cliente',
            'fecha_iniciado': '2026-07-30',
            'fecha_termino': '2026-07-01',
            'descripcion': 'Término antes del inicio',
            'estado': 'En Proceso',
        },
        {
            'modo': 'create',
            'ot': '2026-0100',
            'cliente': '',
            'fecha_iniciado': '2026-02-30',
            'fecha_termino': '2026-03-30',
            'descripcion': '',
            'estado': 'Finalizada',
        },
    ]

    first = client.post('/catalogo-ot/guardar', data='null', content_type='application/json')
    assert first.status_code == 400

    for payload in invalid_payloads[1:]:
        response = client.post('/catalogo-ot/guardar', json=payload)
        assert response.status_code == 400, (payload, response.get_json())
        assert response.get_json()['success'] is False


def test_duplicate_ot_is_rejected(client, login, editor):
    login('editor')
    response = client.post('/catalogo-ot/guardar', json={
        'modo': 'create',
        'ot': '2026-TEST',
        'cliente': 'Cliente',
        'fecha_iniciado': '2026-07-30',
        'fecha_termino': '2026-08-30',
        'descripcion': '',
        'estado': 'En Proceso',
    })

    assert response.status_code == 409
    assert 'existe' in response.get_json()['error'].lower()


def test_valid_ot_can_be_created(app, client, login, editor):
    login('editor')
    response = client.post('/catalogo-ot/guardar', json={
        'modo': 'create',
        'ot': '2026-0100',
        'cliente': 'Cliente válido',
        'fecha_iniciado': '2026-07-30',
        'fecha_termino': '2026-08-30',
        'descripcion': 'Estructura de prueba',
        'estado': 'No Empezado',
    })

    assert response.status_code == 200
    with app.app_context():
        created = CatalogoOT.query.filter_by(ot='2026-0100').one()
        assert created.cliente == 'Cliente válido'
        assert created.fecha_termino.isoformat() == '2026-08-30'


def test_photo_count_is_deduplicated_and_cached(client, login, ids, editor, monkeypatch):
    import controllers.reporte_fotografico_controller as report_controller

    login('editor')
    report_controller._photo_count_cache.clear()
    calls = {'count': 0}

    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())

    def fake_images(_service, ot_code):
        calls['count'] += 1
        assert ot_code == '2026-TEST'
        return True, [{'id': 'a'}, {'id': 'b'}, {'id': 'c'}]

    monkeypatch.setattr(report_controller, 'get_unique_images_for_ot', fake_images)
    url = f"/reporte/api/fotos/{ids['ot']}/conteo"

    first = client.get(url)
    second = client.get(url)

    assert first.status_code == 200
    assert first.get_json()['count'] == 3
    assert first.get_json()['cached'] is False
    assert second.get_json()['cached'] is True
    assert calls['count'] == 1


def test_report_image_is_compressed_to_rendered_budget(monkeypatch):
    from PIL import Image
    import controllers.reporte_fotografico_controller as report_controller

    monkeypatch.setattr(report_controller, 'REPORT_OUTPUT_MAX_WIDTH', 640)
    monkeypatch.setattr(report_controller, 'REPORT_OUTPUT_JPEG_QUALITY', 70)
    monkeypatch.setattr(
        report_controller,
        'MAX_REPORT_RENDERED_IMAGE_BYTES',
        80 * 1024,
    )
    image = Image.effect_noise((1400, 1050), 80).convert('RGB')

    encoded, encoded_size = report_controller._prepare_report_image(image)

    assert encoded
    assert encoded_size <= 80 * 1024
