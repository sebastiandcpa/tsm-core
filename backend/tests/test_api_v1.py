from models.catalogo_ot import CatalogoOT


def test_auth_context_matches_effective_catalog_permissions(app, client, login, ids):
    from db_config import db
    from models.usuario import Usuario, RolSistema
    from utils.production_schema import ensure_production_storage_schema
    from utils.rbac_catalog import PERMISSION_SEED
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['editor'])
        user.roles.append(RolSistema.query.filter_by(clave='almacen').one())
        db.session.commit()
        expected = {key for key, _ in PERMISSION_SEED if user.has_permission(key)}
    login('editor')
    session_permissions = set(client.get('/api/v1/auth/me').get_json()['data']['user']['permissions'])
    assert session_permissions == expected
    assert {'production.personnel.assign', 'production.incident.create',
            'warehouse.movements.create'} <= session_permissions
    # Producción Oficina aporta generación; Almacén conserva sus accesos.
    assert 'reports.generate' in session_permissions
    client.post('/api/v1/auth/logout')
    authenticated = client.post('/api/v1/auth/login', json={'username': 'editor', 'password': 'valid-password'})
    assert set(authenticated.get_json()['data']['user']['permissions']) == expected


def test_normalized_roles_do_not_inherit_removed_legacy_privileges(app, ids):
    from db_config import db
    from models.usuario import Usuario, RolSistema
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        plant_role = RolSistema.query.filter_by(clave='produccion_planta').one()
        user.roles = [plant_role]
        db.session.commit()
        assert user.rol == 'admin'  # A stale compatibility string must not re-grant access.
        assert not user.has_permission('users.manage')
        assert not user.has_role('admin', 'administrador_sistema')
        # Producción Planta sólo trabaja en Producción (revisión 20261201_0105):
        # es lo que su rol concede y lo único que concede.
        assert user.has_permission('production.view')
        assert not user.has_permission('ot.view')
        assert not user.has_permission('production.edit')
        from utils.production_schema import reset_production_schema_state
        reset_production_schema_state()
        ensure_production_storage_schema()
        db.session.expire_all()
        assert user.role_keys == {'produccion_planta'}
        assert not user.has_permission('users.manage')
        plant_role.activo = False
        db.session.flush()
        assert not user.has_permission('production.view')


def test_auth_context_is_safe_when_unauthenticated(client):
    response = client.get('/api/v1/auth/me')

    assert response.status_code == 200
    assert response.get_json() == {
        'data': {'authenticated': False, 'user': None},
    }
    assert response.headers['Cache-Control'] == 'no-store'


def test_auth_context_exposes_only_frontend_context(client, login):
    login('viewer')
    response = client.get('/api/v1/auth/me')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['authenticated'] is True
    assert payload['user']['display_name'] == 'Viewer'
    assert 'ot.view' in payload['user']['permissions']
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'password_hash' not in serialized


def test_orders_requires_authentication(client):
    response = client.get('/api/v1/orders')

    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def test_orders_requires_permission(app, client, login, ids):
    from db_config import db
    from models.usuario import Usuario, RolSistema
    with app.app_context():
        # Admin now explicitly owns OT administration in V1. Test a genuinely
        # ungranted account instead of treating Admin as denied by definition.
        role = RolSistema(clave='test_without_ot', nombre='Sin permisos OT', activo=True)
        db.session.get(Usuario, ids['users']['viewer']).roles = [role]
        db.session.commit()
    login('viewer')
    response = client.get('/api/v1/orders')

    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'PERMISSION_DENIED'


def test_orders_returns_explicit_paginated_contract(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?page=1&page_size=10')
    payload = response.get_json()

    assert response.status_code == 200
    assert payload['meta'] == {
        'page': 1,
        'page_size': 10,
        'total': 1,
        'total_pages': 1,
    }
    assert payload['data'][0] == {
        'id': payload['data'][0]['id'],
        'number': '2026-TEST',
        'production_mode': 'DETAILED',
        'simple_summary': None,
        'client': 'Cliente de prueba',
        'description': 'OT para pruebas de seguridad',
        'status': 'En Proceso',
        # `start`/`end` no dicen de qué fecha hablan. Las dos son transcripción
        # del documento que originó la OT —su inicio declarado y su compromiso
        # de entrega—, y los nombres con apellido son los que lo declaran. Los
        # antiguos siguen publicándose mientras haya clientes que los lean.
        'dates': {
            'start': '2026-07-30', 'end': '2026-09-30',
            'doc_start': '2026-07-30', 'doc_commitment': '2026-09-30',
        },
        # El ciclo real, cada fecha con su fuente. Sin revisión sellada ninguna
        # capacidad está disponible, así que todas llegan en blanco: es lo que
        # se sabe, no un fallo.
        'fechas': {
            'fecha_creacion': None, 'fecha_creacion_estimada': False,
            'fecha_inicio_fabricacion_real': None,
            'fecha_fin_fabricacion_real': None,
            'fecha_inicio_fabricacion_configurada': '2026-07-30',
            'fecha_fin_fabricacion_configurada': '2026-09-30',
            'fecha_termino_documental': None,
            'fecha_termino_documental_incierta': False,
            'fecha_despacho_planificada': None, 'fecha_despacho_real': None,
        },
        'nota': None,
        # Abastecimiento salió del listado; el recurso individual lo conserva.
        'progress': {'production': 0.0},
    }
    serialized = str(payload).lower()
    assert 'password' not in serialized
    assert 'process_weights' not in serialized


def test_orders_supports_real_search(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?search=NO-EXISTE')

    assert response.status_code == 200
    assert response.get_json()['data'] == []
    assert response.get_json()['meta']['total'] == 0


def test_orders_rejects_invalid_pagination(client, login):
    login('viewer')
    response = client.get('/api/v1/orders?page_size=101')

    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_PAGINATION'


def test_order_detail_returns_summary_from_real_read_models(client, login, app):
    login('viewer')
    with app.app_context():
        order_id = CatalogoOT.query.filter_by(ot='2026-TEST').one().item

    response = client.get(f'/api/v1/orders/{order_id}')
    payload = response.get_json()['data']

    assert response.status_code == 200
    assert payload['id'] == order_id
    assert payload['number'] == '2026-TEST'
    assert payload['site'] is None
    assert payload['summary']['packing_lists'] == 1
    assert payload['summary']['fabrication_items'] == 1
    assert payload['legacy_routes']['production'] == f'/produccion/{order_id}'
    assert 'warehouse' not in payload['legacy_routes']
    assert payload['dates']['start'] == '2026-07-30'


def test_order_detail_uses_versioned_json_404(client, login):
    login('viewer')
    response = client.get('/api/v1/orders/999999')

    assert response.status_code == 404
    assert response.get_json() == {
        'error': {
            'code': 'ORDER_NOT_FOUND',
            'message': 'La orden solicitada no existe.',
        },
    }
