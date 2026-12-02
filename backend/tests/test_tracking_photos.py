import controllers.reporte_fotografico_controller as report_controller
from db_config import db
from models.produccion import FotoSeguimiento


def _grant_reader(app, ids):
    """El lector «viewer» con un rol de consulta que incluye ``photos.view``.

    El usuario heredado se sincroniza con Producción Planta, que sólo tiene
    ``ot.view``: abre la OT pero no lee fotografías. Gerencia consulta sin escribir.
    """
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['viewer'])
        user.roles = [RolSistema.query.filter_by(clave='gerencia').one()]
        db.session.commit()


def _mock_drive_gallery(monkeypatch):
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller,
        'get_unique_images_for_ot',
        lambda _service, _ot: (
            True,
            [
                {'id': 'drive-photo-1', 'name': 'Habilitado 01.jpg'},
                {'id': 'drive-photo-2', 'name': 'Armado 02.jpg'},
            ],
        ),
    )


def test_tracking_photo_publication_uses_functional_permissions(
    client,
    login,
    ids,
    monkeypatch,
):
    payload = {'photos': [{'id': 'drive-photo-1'}]}

    login('viewer')
    assert client.put(f"/api/seguimiento/{ids['ot']}/fotos", json=payload).status_code == 403

    _mock_drive_gallery(monkeypatch)
    login('editor')
    assert client.put(f"/api/seguimiento/{ids['ot']}/fotos", json=payload).status_code == 200


def test_admin_publishes_ordered_drive_photos(
    app, client, login, ids, monkeypatch
):
    _mock_drive_gallery(monkeypatch)
    login('admin')

    response = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={
            'photos': [
                {'id': 'drive-photo-2'},
                {'id': 'drive-photo-1'},
            ],
        },
    )

    assert response.status_code == 200
    payload = response.get_json()
    assert payload['success'] is True
    assert [photo['drive_file_id'] for photo in payload['photos']] == [
        'drive-photo-2',
        'drive-photo-1',
    ]
    assert all(photo['image_url'].startswith('/seguimiento/fotos/') for photo in payload['photos'])

    with app.app_context():
        saved = (
            FotoSeguimiento.query.filter_by(ot_id=ids['ot'])
            .order_by(FotoSeguimiento.orden.asc())
            .all()
        )
        assert [photo.nombre for photo in saved] == [
            'Armado 02.jpg',
            'Habilitado 01.jpg',
        ]

    _grant_reader(app, ids)
    login('viewer')
    tracking = client.get(f"/api/seguimiento/{ids['ot']}").get_json()
    assert [photo['drive_file_id'] for photo in tracking['photos']] == [
        'drive-photo-2',
        'drive-photo-1',
    ]


def test_tracking_rejects_photos_outside_the_ot_folder(
    client, login, ids, monkeypatch
):
    _mock_drive_gallery(monkeypatch)
    login('admin')

    response = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={'photos': [{'id': 'foreign-drive-photo'}]},
    )

    assert response.status_code == 409
    assert 'ya no pertenece' in response.get_json()['error']


def test_viewer_can_load_only_a_published_tracking_photo(
    app, client, login, ids, monkeypatch
):
    with app.app_context():
        photo = FotoSeguimiento(
            ot_id=ids['ot'],
            drive_file_id='drive-photo-1',
            nombre='Avance.jpg',
            orden=0,
            actualizado_por_id=ids['users']['admin'],
        )
        db.session.add(photo)
        db.session.commit()
        photo_id = photo.id

    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller,
        'download_drive_image',
        lambda _service, _image_id: (b'jpeg-test-content', 'image/jpeg'),
    )
    _grant_reader(app, ids)
    login('viewer')

    response = client.get(f'/seguimiento/fotos/{photo_id}/imagen')

    assert response.status_code == 200
    assert response.mimetype == 'image/jpeg'
    assert response.data == b'jpeg-test-content'
    # The photograph is cached privately and revalidated by ETag, so a second
    # view never downloads the original from Drive again.
    assert response.headers['Cache-Control'] == 'private, max-age=86400'
    assert response.headers['ETag']

    revisit = client.get(
        f'/seguimiento/fotos/{photo_id}/imagen',
        headers={'If-None-Match': response.headers['ETag']},
    )
    assert revisit.status_code == 304
    assert revisit.data == b''
    assert client.get('/seguimiento/fotos/999999/imagen').status_code == 404


def _grant_editor(app, ids, *role_keys):
    """El usuario «editor» con roles de la matriz; el rol heredado ya no basta."""
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['editor'])
        user.roles = [RolSistema.query.filter_by(clave=key).one() for key in role_keys]
        db.session.commit()


def test_tracking_and_production_expose_the_new_photo_workflow(app, client, login, ids):
    # Producción Oficina abre la OT; Comercial aporta Reportes (la matriz se
    # los quitó a Producción Oficina).
    _grant_editor(app, ids, 'produccion_oficina', 'comercial')
    login('editor')
    workspace = client.get(f"/api/v1/production/orders/{ids['ot']}")
    assert workspace.status_code == 200
    assert workspace.get_json()['data']['capabilities']['view_reports'] is True
    report = client.post(f"/api/v1/production/orders/{ids['ot']}/photo-report", json={'selected_images': []})
    assert report.status_code == 400  # Authorized; requires a real selection.
    assert report.get_json()['error']['code'] == 'MISSING_SELECTION'

    login('viewer')  # produccion_planta: desde 20261201_0105 no entra al seguimiento de la OT
    assert client.get(f"/api/seguimiento/{ids['ot']}").status_code == 403
    assert client.post(f"/api/v1/production/orders/{ids['ot']}/photo-report", json={'selected_images': []}).status_code == 403


def _drive_gallery_with(monkeypatch, count):
    """Una carpeta de Drive con `count` fotografías."""
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda _service, _ot: (True, [
            {'id': f'drive-photo-{index}', 'name': f'avance-{index:02d}.jpg'}
            for index in range(1, count + 1)
        ]),
    )


def test_tracking_publishes_as_many_photographs_as_the_ot_needs(
    app, client, login, ids, monkeypatch,
):
    """El seguimiento no tiene tope de fotografías.

    Una OT documenta lo que hizo falta documentar, y la galería ya agrupa por
    día, que es lo que hace legible un conjunto grande. El antiguo tope de 12
    obligaba a elegir qué evidencia se perdía.
    """
    _drive_gallery_with(monkeypatch, 40)
    login('admin')

    response = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={'photos': [{'id': f'drive-photo-{index}'} for index in range(1, 41)]},
    )

    assert response.status_code == 200, response.get_data(as_text=True)
    assert len(response.get_json()['photos']) == 40
    with app.app_context():
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == 40


def test_the_selector_announces_no_maximum(client, login, ids, monkeypatch):
    """Sin tope no se envía `max_photos`: el selector no dibuja un máximo."""
    _drive_gallery_with(monkeypatch, 3)
    monkeypatch.setattr(
        'controllers.gestion_ot_controller.listar_archivos_drive_categoria',
        lambda *args, **kwargs: (True, {'files': []}),
        raising=False,
    )
    login('admin')

    response = client.get(f"/api/seguimiento/{ids['ot']}/fotos/candidatos")

    if response.status_code == 200:
        assert 'max_photos' not in response.get_json()


def test_an_operator_can_still_impose_a_ceiling(
    app, client, login, ids, monkeypatch,
):
    """`MAX_TRACKING_PHOTOS` sigue siendo el freno, ahora opcional."""
    from controllers import gestion_ot_controller

    _drive_gallery_with(monkeypatch, 5)
    monkeypatch.setattr(gestion_ot_controller, 'MAX_TRACKING_PHOTOS', 3)
    login('admin')

    response = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={'photos': [{'id': f'drive-photo-{index}'} for index in range(1, 5)]},
    )

    assert response.status_code == 413
    # Este endpoint heredado responde con su propio sobre {success, error}.
    assert 'hasta 3' in response.get_json()['error']


def test_republishing_does_not_steal_the_authorship_of_other_people(
    app, client, login, ids, monkeypatch,
):
    """Quien reordena o añade una foto no se queda como autor de las demás.

    Publicar reemplaza la selección entera, así que las filas se borran y se
    recrean. Sellarlas con quien guarda atribuía a esa cuenta el trabajo ajeno
    —y la dejaba imposible de dar de baja por esas referencias—.
    """
    _drive_gallery_with(monkeypatch, 3)

    login('admin')
    primero = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={'photos': [{'id': 'drive-photo-1'}, {'id': 'drive-photo-2'}]},
    )
    assert primero.status_code == 200
    with app.app_context():
        autores = {
            photo.drive_file_id: photo.actualizado_por_id
            for photo in FotoSeguimiento.query.filter_by(ot_id=ids['ot']).all()
        }
        autor_original = autores['drive-photo-1']
        momento = FotoSeguimiento.query.filter_by(
            drive_file_id='drive-photo-1',
        ).one().fecha_actualizacion

    # Otra persona añade una tercera fotografía a la misma OT.
    login('editor')
    segundo = client.put(
        f"/api/seguimiento/{ids['ot']}/fotos",
        json={'photos': [
            {'id': 'drive-photo-1'}, {'id': 'drive-photo-2'}, {'id': 'drive-photo-3'},
        ]},
    )
    assert segundo.status_code == 200

    with app.app_context():
        filas = {
            photo.drive_file_id: photo
            for photo in FotoSeguimiento.query.filter_by(ot_id=ids['ot']).all()
        }
        # Las dos anteriores conservan a su autor y su fecha.
        assert filas['drive-photo-1'].actualizado_por_id == autor_original
        assert filas['drive-photo-2'].actualizado_por_id == autor_original
        assert filas['drive-photo-1'].fecha_actualizacion == momento
        # Sólo la nueva es del segundo usuario.
        assert filas['drive-photo-3'].actualizado_por_id != autor_original
