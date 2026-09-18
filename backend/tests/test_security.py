from models.produccion import BitacoraOT, ComponenteOT
from models.usuario import Usuario
from werkzeug.security import check_password_hash


def test_report_routes_require_authentication(client, ids):
    api_routes = [
        ('get', '/api/v1/reports/orders'),
        ('post', f"/api/v1/production/orders/{ids['ot']}/photo-report"),
    ]

    for method, route in api_routes:
        response = getattr(client, method)(route)
        assert response.status_code == 401
        assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'

    for route in (
        f"/reporte/api/fotos/{ids['ot']}",
        f"/reporte/api/fotos/{ids['ot']}/conteo",
    ):
        response = client.get(route, headers={'Accept': 'application/json'})
        assert response.status_code == 401
        assert response.is_json
        assert response.get_json()['code'] == 'authentication_required'


def test_viewer_cannot_modify_production_or_generate_reports(client, login, ids):
    login('viewer')
    requests = [
        client.post(
            '/api/produccion/packing_lists',
            json={'ot_id': ids['ot'], 'nombre': 'NO PERMITIDA'},
        ),
        client.post(
            '/api/produccion/packing_lists/reordenar',
            json={'orden': [ids['packing_list']]},
        ),
        client.post(
            '/api/produccion/importar',
            json={'pl_id': ids['packing_list'], 'componentes': [{'marca': 'X'}]},
        ),
        client.post(
            '/api/produccion/actualizar_celda',
            json={'id': ids['component'], 'campo': 'alerta', 'valor': True},
        ),
        client.post(
            '/api/mensajes/enviar',
            json={'ot_id': ids['ot'], 'mensaje': 'No permitido'},
        ),
        client.post(
            f"/api/v1/production/orders/{ids['ot']}/photo-report",
            json={'selected_images': []},
        ),
    ]

    assert {response.status_code for response in requests} == {403}


def test_editor_cannot_update_forbidden_component_fields(app, client, login, ids):
    login('editor')

    response = client.post(
        '/api/produccion/actualizar_celda',
        json={
            'id': ids['component'],
            'campo': 'pl_id',
            'valor': ids['packing_list'] + 100,
        },
    )

    assert response.status_code == 400
    assert response.get_json()['success'] is False
    with app.app_context():
        component = db_get_component(ids['component'])
        assert component.pl_id == ids['packing_list']


def test_editor_can_update_allowed_component_field(app, client, login, ids):
    login('editor')

    response = client.post(
        '/api/produccion/actualizar_celda',
        json={
            'id': ids['component'],
            'campo': 'alerta',
            'valor': True,
            'expected_version': 1,
        },
    )

    assert response.status_code == 200
    assert response.get_json() == {'success': True, 'version': 2}
    with app.app_context():
        assert db_get_component(ids['component']).alerta is True
        audit = BitacoraOT.query.filter_by(ot_id=ids['ot'], tipo='audit').one()
        assert audit.usuario_nombre == 'Editor'
        assert 'alerta' in audit.mensaje


def test_progress_cannot_exceed_component_quantity(client, login, ids):
    login('editor')

    response = client.post(
        '/api/produccion/actualizar_celda',
        json={
            'id': ids['component'],
            'campo': 'hab_real',
            'valor': 11,
            'expected_version': 1,
        },
    )

    assert response.status_code == 400
    assert 'entre 0 y 10' in response.get_json()['error']


def test_report_image_count_is_limited(client, login, ids):
    login('admin')
    from controllers.reporte_fotografico_controller import MAX_REPORT_IMAGES

    selected_images = [
        {'process_name': 'PROCESO', 'image_id': f'imagen_{index}'}
        for index in range(MAX_REPORT_IMAGES + 1)
    ]

    response = client.post(
        f"/api/v1/production/orders/{ids['ot']}/photo-report",
        json={'selected_images': selected_images},
    )

    assert response.status_code == 413


def test_report_rejects_malformed_image_identifiers(client, login, ids):
    login('admin')

    response = client.post(
        f"/api/v1/production/orders/{ids['ot']}/photo-report",
        json={
            'selected_images': [{'process_name': 'PROCESO', 'image_id': '<script>alert(1)</script>'}],
        },
    )

    assert response.status_code == 400


def _solo_lectura_de_fabricacion(app, ids):
    """Configura un rol de consulta con acceso a Producción por OT.

    Ningún rol de la matriz abre el detalle de fabricación sin poder editarlo,
    de modo que la separación entre leer y editar se comprueba con un rol
    configurado a propósito, como el que un administrador puede crear.
    """
    from db_config import db
    from models.usuario import PermisoSistema, RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    concedidos = (
        'production.view', 'production.order.view', 'production.summary.view',
        'production.progress.view', 'messages.view', 'documents.view',
        'photos.view', 'ot.view',
    )
    with app.app_context():
        ensure_production_storage_schema()
        rol = RolSistema.query.filter_by(clave='consulta_fabricacion').first()
        if rol is None:
            rol = RolSistema(
                clave='consulta_fabricacion',
                nombre='Consulta de fabricación',
                activo=True,
            )
            db.session.add(rol)
        for clave in concedidos:
            permiso = PermisoSistema.query.filter_by(clave=clave).first()
            if permiso is None:
                permiso = PermisoSistema(clave=clave, nombre=clave)
                db.session.add(permiso)
            if permiso not in rol.permisos:
                rol.permisos.append(permiso)
        usuario = db.session.get(Usuario, ids['users']['viewer'])
        usuario.roles = [rol]
        db.session.commit()


def test_viewer_reads_production_and_tracking_without_edit_capability(app, client, login, ids):
    _solo_lectura_de_fabricacion(app, ids)
    login('viewer')

    response = client.get(f"/api/v1/production/orders/{ids['ot']}")
    assert response.status_code == 200
    assert response.get_json()['data']['capabilities']['edit'] is False
    assert response.get_json()['data']['capabilities']['view_tracking'] is True
    tracking = client.get('/api/v1/production/tracking')
    assert tracking.status_code == 200
    assert 'processes' in tracking.get_json()['data']
    assert 'orders' in tracking.get_json()['data']


def test_editor_keeps_production_controls(client, login, ids):
    login('editor')

    response = client.get(f"/api/v1/production/orders/{ids['ot']}")

    assert response.status_code == 200
    assert response.get_json()['data']['capabilities']['edit'] is True
    assert 'production.edit' in client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']


def test_viewer_catalog_uses_explicit_read_only_actions(client, login):
    login('viewer')

    response = client.get('/api/v1/orders')

    assert response.status_code == 200
    assert len(response.get_json()['data']) == 1
    permissions = client.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    assert 'ot.view' in permissions
    assert 'ot.edit' not in permissions
    assert 'ot.archive' not in permissions
    assert 'reports.generate' not in permissions


def test_viewer_cannot_open_photographic_report(client, login, ids):
    login('viewer')

    report = client.post(f"/api/v1/production/orders/{ids['ot']}/photo-report", json={'selected_images': []})
    photos_api = client.get(f"/reporte/api/fotos/{ids['ot']}")
    count_api = client.get(f"/reporte/api/fotos/{ids['ot']}/conteo")

    assert report.status_code == 403
    assert photos_api.status_code == 403
    assert count_api.status_code == 403


def test_tracking_view_summarizes_progress_personnel_and_log(app, client, login, ids):
    with app.app_context():
        from db_config import db

        component = db_get_component(ids['component'])
        for field_name in (
            'hab_real', 'arm_real', 'sol_real',
            'lim_real', 'lib_real', 'gal_real',
        ):
            setattr(component, field_name, 5)
        component.operario = 'hab:Ana Operaria|arm:Ana Operaria'
        db.session.add(BitacoraOT(
            ot_id=ids['ot'],
            usuario_nombre='Supervisor',
            mensaje='Avance validado en planta.',
        ))
        db.session.commit()

    _solo_lectura_de_fabricacion(app, ids)
    login('viewer')
    response = client.get(f"/api/v1/production/orders/{ids['ot']}")

    assert response.status_code == 200
    assert response.get_json()['data']['components'][0]['progress'] == 50.0

    tracking = client.get(f"/api/seguimiento/{ids['ot']}")
    assert tracking.status_code == 200
    personnel = tracking.get_json()['personnel']
    assert any(row['mensaje'] == 'Avance validado en planta.' for row in tracking.get_json()['manual_messages'])
    assert len(personnel) == 1
    assert personnel[0]['name'] == 'Ana Operaria'
    assert personnel[0]['component_count'] == 1
    assert personnel[0]['elements'] == [{
        'id': ids['component'],
        'code': 'TEST-001',
        'brand': 'TEST-001',
        'description': 'Componente de prueba',
        'lot': 'PL DE PRUEBA',
        'processes': 'Armado, Habilitado',
        'start_date': None,
        'end_date': None,
    }]


def test_saved_personnel_is_preserved_against_destructive_legacy_replacement(client, login, ids):
    login('editor')

    first_save = client.post(
        '/api/produccion/actualizar_celda',
        json={
            'id': ids['component'],
            'campo': 'operario',
            'valor': 'hab:Ana Operaria',
            'expected_version': 1,
        },
    )
    assert first_save.status_code == 200

    second_save = client.post(
        '/api/produccion/actualizar_celda',
        json={
            'id': ids['component'],
            'campo': 'operario',
            'valor': 'hab:Ana Operaria|arm:Ana Operaria',
            'expected_version': first_save.get_json()['version'],
        },
    )
    assert second_save.status_code == 409
    assert 'historial operativo' in second_save.get_json()['error']

    tracking = client.get(f"/api/seguimiento/{ids['ot']}")
    assert tracking.status_code == 200
    personnel = tracking.get_json()['personnel']
    assert [person['name'] for person in personnel] == ['Ana Operaria']
    assert personnel[0]['processes'] == 'Habilitado'


def test_messages_and_audit_history_are_returned_separately(app, client, login, ids):
    with app.app_context():
        from db_config import db

        db.session.add_all([
            BitacoraOT(
                ot_id=ids['ot'],
                usuario_nombre='Coordinador',
                mensaje='Confirmar fecha de despacho.',
                tipo='manual',
            ),
            BitacoraOT(
                ot_id=ids['ot'],
                usuario_nombre='Editor',
                mensaje='Actualizó avance armado de 0 a 5.',
                tipo='audit',
            ),
        ])
        db.session.commit()

    _solo_lectura_de_fabricacion(app, ids)
    login('viewer')
    messages = client.get(f"/api/mensajes/{ids['ot']}")
    tracking = client.get(f"/api/seguimiento/{ids['ot']}")

    assert messages.status_code == 200
    assert [item['mensaje'] for item in messages.get_json()] == [
        'Confirmar fecha de despacho.',
    ]
    assert tracking.status_code == 200
    payload = tracking.get_json()
    assert [item['mensaje'] for item in payload['manual_messages']] == [
        'Confirmar fecha de despacho.',
    ]
    assert [item['mensaje'] for item in payload['audit_events']] == [
        'Actualizó avance armado de 0 a 5.',
    ]


def test_audit_event_cannot_be_deleted_from_messages(app, client, login, ids):
    with app.app_context():
        from db_config import db

        audit = BitacoraOT(
            ot_id=ids['ot'],
            usuario_nombre='Editor',
            mensaje='Evento protegido.',
            tipo='audit',
        )
        db.session.add(audit)
        db.session.commit()
        audit_id = audit.id

    login('admin')
    response = client.delete(f'/api/mensajes/eliminar/{audit_id}')

    assert response.status_code == 403
    with app.app_context():
        assert db.session.get(BitacoraOT, audit_id) is not None


def test_only_admin_can_open_user_management(client, login):
    for role in ('viewer', 'editor'):
        login(role)
        assert client.get('/api/v1/users').status_code == 403
        assert client.post('/api/v1/users', json={}).status_code == 403

    login('admin')
    response = client.get('/api/v1/users')
    assert response.status_code == 200
    assert len(response.get_json()['data']['users']) == 3


def test_admin_can_create_and_manage_user(app, client, login):
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
    login('admin')

    created = client.post(
        '/api/v1/users',
        json={
            'nombre': 'Nuevo Lector',
            'username': 'nuevo.lector',
            'roles': ['produccion_planta'],
            'password': 'password-segura',
            'password_confirmation': 'password-segura',
        },
    )
    assert created.status_code == 201, created.get_json()

    with app.app_context():
        user = Usuario.query.filter_by(username='nuevo.lector').one()
        user_id = user.id
        assert user.rol == 'viewer'
        assert 'produccion_planta' in user.role_keys
        assert user.activo is True
        assert check_password_hash(user.password_hash, 'password-segura')

    updated = client.put(
        f'/api/v1/users/{user_id}',
        json={
            'nombre': 'Nuevo Editor',
            'username': 'nuevo.editor',
            'roles': ['produccion_oficina'],
            'activo': False,
            'password': 'password-renovada',
        },
    )
    assert updated.status_code == 200, updated.get_json()

    with app.app_context():
        user = db_get_user(user_id)
        assert user.nombre == 'Nuevo Editor'
        assert user.username == 'nuevo.editor'
        assert user.rol == 'editor'
        assert 'produccion_oficina' in user.role_keys
        assert 'produccion_planta' not in user.role_keys
        assert user.activo is False
        assert check_password_hash(user.password_hash, 'password-renovada')


def test_admin_cannot_deactivate_own_account(app, client, login, ids):
    login('admin')

    response = client.put(
        f"/api/v1/users/{ids['users']['admin']}",
        json={
            'nombre': 'Admin',
            'username': 'admin',
            'roles': ['administrador_sistema'],
            'activo': False,
        },
    )
    assert response.status_code == 403
    assert response.get_json()['error']['code'] == 'SELF_EDIT'

    with app.app_context():
        assert db_get_user(ids['users']['admin']).activo is True


def test_deactivated_user_session_is_rejected(app, client, login, ids):
    login('viewer')
    with app.app_context():
        viewer = db_get_user(ids['users']['viewer'])
        viewer.activo = False
        from db_config import db
        db.session.commit()

    response = client.get('/api/v1/orders')
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'


def db_get_component(component_id):
    from db_config import db

    return db.session.get(ComponenteOT, component_id)


def db_get_user(user_id):
    from db_config import db

    return db.session.get(Usuario, user_id)


def test_every_response_asks_search_engines_not_to_index(client):
    for path in ('/login', '/api/v1/auth/me', '/health/live'):
        response = client.get(path)
        assert response.headers['X-Robots-Tag'] == 'noindex, nofollow, noarchive, nosnippet'
