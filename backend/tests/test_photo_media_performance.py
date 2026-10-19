"""What a photograph actually costs: previews for cards, originals on demand.

A gallery card used to be served by downloading the original photograph from
Drive in 512 KB chunks, so painting one OT workspace meant tens of megabytes and
dozens of sequential Drive requests. These tests pin the cheap pipeline: cards
read a Drive-rendered thumbnail, the original is fetched only when somebody
opens it, both are revalidated by ETag, and withdrawing a published photograph
never touches Drive at all.
"""

import pytest

from controllers import gestion_ot_controller as tracking_controller
from controllers import reporte_fotografico_controller as report_controller
from db_config import db
from models.produccion import FotoSeguimiento
from models.usuario import PermisoSistema, RolSistema, Usuario
from services import drive_media
from utils.rbac_catalog import ROLE_SEED


def _jpeg(width, height):
    """A real JPEG, because the report opens what it is given with Pillow."""
    import io

    from PIL import Image

    buffer = io.BytesIO()
    Image.new('RGB', (width, height), (40, 80, 160)).save(buffer, format='JPEG')
    return buffer.getvalue()


ORIGINAL_BYTES = _jpeg(2400, 1800)
THUMBNAIL_BYTES = _jpeg(320, 240)


def _grant_catalog_role(user_id, role_key):
    _, role_name, permission_keys = next(
        role for role in ROLE_SEED if role[0] == role_key
    )
    role = RolSistema.query.filter_by(clave=role_key).one_or_none()
    if role is None:
        role = RolSistema(clave=role_key, nombre=role_name)
        db.session.add(role)
    permissions = []
    for key in permission_keys:
        permission = PermisoSistema.query.filter_by(clave=key).one_or_none()
        if permission is None:
            permission = PermisoSistema(clave=key, nombre=key)
            db.session.add(permission)
        permissions.append(permission)
    role.permisos = permissions
    user = db.session.get(Usuario, user_id)
    user.roles = [role]
    db.session.commit()
    return role


class DriveCalls:
    """Every Drive operation a request performs, counted."""

    def __init__(self):
        self.metadata = []
        self.media_downloads = []
        self.listings = 0
        self.deletes = []
        self.thumbnail_gets = []

    @property
    def total(self):
        return (
            len(self.metadata) + len(self.media_downloads)
            + self.listings + len(self.deletes) + len(self.thumbnail_gets)
        )


@pytest.fixture()
def drive(monkeypatch):
    """A Drive that answers, and records exactly what it was asked for."""
    calls = DriveCalls()

    class FakeFiles:
        def get(self, **kwargs):
            calls.metadata.append(kwargs.get('fileId'))
            file_id = kwargs.get('fileId')
            return _Executable({
                'id': file_id, 'name': f'{file_id}.jpg', 'mimeType': 'image/jpeg',
                'size': str(len(ORIGINAL_BYTES)), 'parents': ['ot-folder'],
                'trashed': False,
                'thumbnailLink': f'https://lh3.example/{file_id}=s220',
            })

        def get_media(self, **kwargs):
            calls.media_downloads.append(kwargs.get('fileId'))
            return _Executable({})

        def list(self, **kwargs):
            calls.listings += 1
            return _Executable({'files': []})

        def delete(self, **kwargs):
            calls.deletes.append(kwargs.get('fileId'))
            raise AssertionError('El archivo de Drive nunca debe eliminarse.')

    class _Executable:
        def __init__(self, payload):
            self.payload = payload

        def execute(self, **_options):
            return self.payload

    class FakeService:
        def files(self):
            return FakeFiles()

    class FakeResponse:
        status_code = 200
        headers = {'Content-Type': 'image/jpeg'}
        content = THUMBNAIL_BYTES

    class FakeSession:
        def get(self, url, timeout=None):
            calls.thumbnail_gets.append(url)
            return FakeResponse()

    service = FakeService()
    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: service)
    monkeypatch.setattr(
        report_controller, 'download_drive_image',
        lambda _service, _file_id, **_kwargs: (ORIGINAL_BYTES, 'image/jpeg'),
    )
    monkeypatch.setattr(drive_media, '_authorized_session', lambda: FakeSession())
    drive_media.reset_thumbnail_cache()
    calls.service = service
    return calls


@pytest.fixture()
def published(app, ids):
    with app.app_context():
        db.session.add_all([
            FotoSeguimiento(ot_id=ids['ot'], drive_file_id='drive-photo-1', nombre='avance-01.jpg', orden=0),
            FotoSeguimiento(ot_id=ids['ot'], drive_file_id='drive-photo-2', nombre='avance-02.jpg', orden=1),
        ])
        db.session.commit()
        return [
            photo.id for photo in
            FotoSeguimiento.query.filter_by(ot_id=ids['ot']).order_by(FotoSeguimiento.orden).all()
        ]


@pytest.fixture()
def photo_reader(app, ids):
    """Quien consulta fotografías tiene ``photos.view``; ``ot.view`` sólo abre la OT.

    El usuario heredado «viewer» se sincroniza con Producción Planta, que no
    tiene ``photos.view``. Gerencia consulta el seguimiento sin publicar nada.
    """
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'gerencia')
    return ids['users']['viewer']


# --- cards read previews, not originals -------------------------------------

def test_the_workspace_offers_a_thumbnail_for_every_published_photograph(
    app, client, login, ids, published,
):
    login('editor')
    payload = client.get(f'/api/v1/orders/{ids["ot"]}/workspace').get_json()

    photos = payload['data']['tracking']['photos']
    assert len(photos) == 2
    for photo in photos:
        assert photo['thumbnail_url'].endswith('/miniatura')
        assert photo['image_url'].endswith('/imagen')
        # The card and the full photograph are different resources on purpose.
        assert photo['thumbnail_url'] != photo['image_url']


def test_a_card_costs_one_metadata_call_and_one_small_response(
    app, client, login, published, photo_reader, drive,
):
    login('viewer')
    response = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')

    assert response.status_code == 200
    assert response.data == THUMBNAIL_BYTES
    assert len(response.data) < len(ORIGINAL_BYTES) / 10
    assert drive.metadata == ['drive-photo-1']
    assert drive.thumbnail_gets == ['https://lh3.example/drive-photo-1=s320']
    # The original is never fetched to paint a card.
    assert drive.media_downloads == []
    assert drive.listings == 0


def test_a_second_viewer_of_the_same_card_reaches_no_drive_at_all(
    app, client, login, published, photo_reader, drive,
):
    login('viewer')
    first = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')
    assert first.status_code == 200
    before = drive.total

    again = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')

    assert again.status_code == 200
    assert again.data == THUMBNAIL_BYTES
    assert drive.total == before


def test_a_returning_browser_revalidates_instead_of_downloading(
    app, client, login, published, photo_reader, drive,
):
    login('viewer')
    first = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')
    etag = first.headers['ETag']
    assert first.headers['Cache-Control'] == 'private, max-age=86400'

    revisit = client.get(
        f'/seguimiento/fotos/{published[0]}/miniatura',
        headers={'If-None-Match': etag},
    )

    assert revisit.status_code == 304
    assert revisit.data == b''


def test_the_original_is_downloaded_only_when_the_photograph_is_opened(
    app, client, login, published, photo_reader, drive,
):
    login('viewer')
    client.get(f'/seguimiento/fotos/{published[0]}/miniatura')
    assert drive.media_downloads == []

    full = client.get(f'/seguimiento/fotos/{published[0]}/imagen')

    assert full.status_code == 200
    assert full.data == ORIGINAL_BYTES
    assert full.headers['ETag']


def test_a_requested_size_is_snapped_to_an_allowed_one(
    app, client, login, published, photo_reader, drive,
):
    """The endpoint serves previews, not arbitrary image resizing."""
    login('viewer')
    client.get(f'/seguimiento/fotos/{published[0]}/miniatura?s=99999')

    assert drive.thumbnail_gets == ['https://lh3.example/drive-photo-1=s1024']
    assert drive_media.normalize_size('nonsense') == drive_media.DEFAULT_THUMBNAIL_SIZE


def test_a_photograph_drive_has_no_thumbnail_for_fails_honestly(
    app, client, login, published, photo_reader, monkeypatch, drive,
):
    def no_thumbnail(*_args, **_kwargs):
        raise drive_media.ThumbnailUnavailable('sin miniatura')

    monkeypatch.setattr(drive_media, 'fetch_thumbnail', no_thumbnail)
    login('viewer')

    response = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')

    # 415 rather than a silent redirect to the multi-megabyte original.
    assert response.status_code == 415
    assert drive.media_downloads == []


# --- publishing and withdrawing ---------------------------------------------

def test_withdrawing_a_photograph_never_reaches_drive(
    app, client, login, ids, published, drive,
):
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': [{'id': 'drive-photo-1'}]},
    )

    assert response.status_code == 200, response.get_json()
    assert drive.total == 0, 'Retirar una fotografía es una operación de base de datos.'
    assert drive.deletes == []
    with app.app_context():
        remaining = FotoSeguimiento.query.filter_by(ot_id=ids['ot']).all()
        assert [photo.drive_file_id for photo in remaining] == ['drive-photo-1']
        assert remaining[0].nombre == 'avance-01.jpg'


def test_withdrawing_the_last_photograph_leaves_the_drive_file_alone(
    app, client, login, ids, published, drive,
):
    login('editor')

    response = client.put(f'/api/seguimiento/{ids["ot"]}/fotos', json={'photos': []})

    assert response.status_code == 200
    assert drive.deletes == []
    assert drive.total == 0
    with app.app_context():
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == 0


def test_withdrawing_twice_is_harmless(app, client, login, ids, published, drive):
    login('editor')
    path = f'/api/seguimiento/{ids["ot"]}/fotos'

    assert client.put(path, json={'photos': [{'id': 'drive-photo-1'}]}).status_code == 200
    assert client.put(path, json={'photos': [{'id': 'drive-photo-1'}]}).status_code == 200

    with app.app_context():
        assert [
            photo.drive_file_id for photo in
            FotoSeguimiento.query.filter_by(ot_id=ids['ot']).all()
        ] == ['drive-photo-1']


def test_publishing_a_new_photograph_scans_the_folder_once(
    app, client, login, ids, published, monkeypatch, drive,
):
    scans = []

    def fake_listing(_service, ot_code):
        scans.append(ot_code)
        return True, [{
            'id': 'drive-photo-3', 'name': 'avance-03.jpg', 'mimeType': 'image/jpeg',
            'createdTime': '2026-09-08T10:00:00.000Z',
        }]

    monkeypatch.setattr(report_controller, 'get_unique_images_for_ot', fake_listing)
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': [
            {'id': 'drive-photo-1'}, {'id': 'drive-photo-2'}, {'id': 'drive-photo-3'},
        ]},
    )

    assert response.status_code == 200, response.get_json()
    assert scans == ['2026-TEST'], 'Una sola lectura de la carpeta para todo el lote.'
    with app.app_context():
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == 3


# --- the report ---------------------------------------------------------------

@pytest.fixture()
def reporter(app, ids):
    """A user holding reports.generate, which only Comercial carries."""
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'comercial')
        return ids['users']['viewer']


def _login_as(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True


def _folder_with(monkeypatch, *file_ids):
    """La carpeta de Drive de la OT, que es de donde sale el reporte.

    El selector y el reporte ya no preguntan al seguimiento: documentan lo que
    hay en la carpeta, así que las pruebas tienen que decir qué hay en ella.
    """
    from controllers import reporte_fotografico_controller as report_controller

    monkeypatch.setattr(
        report_controller, 'get_unique_images_for_ot',
        lambda *_args: (True, [
            {'id': file_id, 'name': f'{file_id}.jpg',
             'thumbnailLink': f'https://lh3.example/{file_id}=s220'}
            for file_id in file_ids
        ]),
    )


def test_a_published_photograph_can_finally_be_put_in_a_report(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    """The 422 came from asking a stored reference for its MIME type."""
    from controllers import api_v1_controller

    monkeypatch.setattr(
        api_v1_controller, 'build_photo_report_html',
        lambda *_args, **_kwargs: '<html><body>reporte</body></html>',
    )
    _folder_with(monkeypatch, 'drive-photo-1', 'drive-photo-2')
    _login_as(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'avance-01.jpg'},
        ]},
    )

    assert response.status_code != 422, response.get_json()
    assert response.status_code == 200, response.get_json()
    # Only the selected photograph was described; the other published one was
    # never asked about, and no folder was listed.
    assert drive.metadata.count('drive-photo-1') >= 1
    assert 'drive-photo-2' not in drive.metadata
    assert drive.listings == 0


def _report_downloads(monkeypatch):
    """Originales que el reporte bajó de Drive, en orden."""
    downloaded = []

    def download(_service, file_id, **_kwargs):
        downloaded.append(file_id)
        return ORIGINAL_BYTES, 'image/jpeg'

    monkeypatch.setattr(report_controller, 'download_drive_image', download)
    return downloaded


def test_the_report_asks_drive_for_a_reduced_photo_instead_of_the_original(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    """El reporte sale a 800 px: bajar 12–16 MP por foto era tiempo y memoria."""
    from controllers import api_v1_controller

    monkeypatch.setattr(
        api_v1_controller, 'build_photo_report_html',
        lambda *_args, **_kwargs: '<html><body>reporte</body></html>',
    )
    downloaded = _report_downloads(monkeypatch)
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'avance-01.jpg'},
        ]},
    )

    assert response.status_code == 200, response.get_json()
    assert downloaded == []
    assert drive.media_downloads == []
    assert drive.thumbnail_gets == ['https://lh3.example/drive-photo-1=s1600']
    # Tamaño de reporte, no de tarjeta: no ocupa la caché de miniaturas.
    assert drive_media.cached_thumbnail('drive-photo-1', 1600) is None


def test_without_a_reduced_version_the_report_falls_back_to_the_original(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    from controllers import api_v1_controller

    monkeypatch.setattr(
        api_v1_controller, 'build_photo_report_html',
        lambda *_args, **_kwargs: '<html><body>reporte</body></html>',
    )
    downloaded = _report_downloads(monkeypatch)

    def no_rendition(*_args, **_kwargs):
        raise drive_media.ThumbnailUnavailable('sin miniatura')

    monkeypatch.setattr(drive_media, 'fetch_rendition', no_rendition)
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'avance-01.jpg'},
        ]},
    )

    assert response.status_code == 200, response.get_json()
    assert downloaded == ['drive-photo-1']


def test_a_third_simultaneous_report_waits_its_turn_instead_of_exhausting_memory(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    """Two reports at once already hold ~760 MB; a third is asked to retry."""
    import threading

    from controllers import api_v1_controller

    slots = threading.BoundedSemaphore(1)
    monkeypatch.setattr(api_v1_controller, '_report_slots', slots)
    monkeypatch.setattr(api_v1_controller, 'REPORT_SLOT_WAIT_SECONDS', 0)
    monkeypatch.setattr(
        api_v1_controller, 'build_photo_report_html',
        lambda *_args, **_kwargs: '<html><body>reporte</body></html>',
    )
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)
    body = {'selected_images': [
        {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'avance-01.jpg'},
    ]}
    url = f'/api/v1/production/orders/{ids["ot"]}/photo-report'

    slots.acquire()  # otro reporte en curso
    asked_before = len(drive.metadata)
    busy = client.post(url, json=body)
    assert busy.status_code == 429
    assert busy.get_json()['error']['code'] == 'REPORTS_BUSY'
    assert len(drive.metadata) == asked_before  # ni siquiera llegó a Drive

    slots.release()
    assert client.post(url, json=body).status_code == 200
    # El turno se devuelve al terminar: el siguiente también entra.
    assert client.post(url, json=body).status_code == 200


def test_the_report_still_refuses_a_file_that_is_not_an_image(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    class NotAnImage:
        def files(self):
            return self

        def get(self, **kwargs):
            return self

        def execute(self, **_options):
            return {
                'id': 'drive-photo-1', 'name': 'notas.pdf',
                'mimeType': 'application/pdf', 'size': '2048',
            }

    monkeypatch.setattr(report_controller, 'get_drive_service', lambda: NotAnImage())
    # El archivo está en la carpeta de la OT; lo que lo descalifica es su tipo.
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'notas.pdf'},
        ]},
    )

    assert response.status_code == 422
    assert response.get_json()['error']['code'] == 'INVALID_IMAGE_TYPE'


def test_generating_a_report_stays_a_reports_capability(
    app, client, login, ids, published, drive,
):
    """Editing production is not permission to issue a client-facing report."""
    login('editor')

    response = client.post(
        f'/api/v1/production/orders/{ids["ot"]}/photo-report',
        json={'selected_images': [
            {'process_name': 'HABILITADO', 'image_id': 'drive-photo-1', 'image_label': 'avance-01.jpg'},
        ]},
    )

    assert response.status_code == 403


# --- when Drive is not configured at all -------------------------------------

def test_media_says_when_the_server_has_no_drive_credentials(
    app, client, login, published, photo_reader, monkeypatch,
):
    """A 503 that names the real problem instead of blaming the network.

    A Flask process started without GOOGLE_CREDENTIALS* answers 503 to every
    photograph. Saying "no fue posible conectar" sent an operator hunting a
    transport fault that was not there, so the two causes now read differently.
    """
    monkeypatch.setattr(report_controller, '_load_drive_credential_data', lambda: None)
    report_controller.reset_drive_client_cache()
    login('viewer')

    thumbnail = client.get(f'/seguimiento/fotos/{published[0]}/miniatura?s=1024')
    full = client.get(f'/seguimiento/fotos/{published[0]}/imagen')

    for response in (thumbnail, full):
        assert response.status_code == 503
        body = response.get_data(as_text=True)
        assert body == report_controller.DRIVE_NOT_CONFIGURED
        assert 'credencial' in body
    report_controller.reset_drive_client_cache()


def test_a_configured_but_failing_client_still_reads_as_unreachable(
    app, client, login, published, photo_reader, monkeypatch,
):
    monkeypatch.setattr(
        report_controller, '_load_drive_credential_data',
        lambda: {'type': 'service_account', 'client_email': 'a@b', 'private_key_id': 'k',
                 'private_key': 'x', 'token_uri': 't'},
    )
    monkeypatch.setattr(
        report_controller.googleapiclient.discovery, 'build',
        lambda *_args, **_kwargs: (_ for _ in ()).throw(RuntimeError('boom')),
    )
    report_controller.reset_drive_client_cache()
    login('viewer')

    response = client.get(f'/seguimiento/fotos/{published[0]}/miniatura')

    assert response.status_code == 503
    assert response.get_data(as_text=True) == report_controller.DRIVE_UNREACHABLE
    report_controller.reset_drive_client_cache()


def test_a_report_gallery_card_costs_one_drive_call(app, client, ids, reporter, drive, monkeypatch):
    """La miniatura del reporte usa el enlace del listado: sin consulta de metadatos.

    En una galería de 40 fotos eso son 40 llamadas a Drive en vez de 80, y la
    segunda vez que se abre la galería sale de la caché sin tocar Drive.
    """
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)

    first = client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1')
    second = client.get(f'/reporte/api/fotos/{ids["ot"]}/drive/drive-photo-1')

    assert first.status_code == 200 and second.status_code == 200
    assert first.data == THUMBNAIL_BYTES
    assert drive.metadata == []
    assert drive.thumbnail_gets == ['https://lh3.example/drive-photo-1=s640']


def test_the_report_uses_the_template_the_person_chose(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    """Sin plantilla sale el formato por proceso; una desconocida se rechaza."""
    from controllers import api_v1_controller

    chosen = []
    monkeypatch.setattr(
        api_v1_controller, 'build_photo_report_html',
        lambda *_args, **kwargs: chosen.append(kwargs.get('template')) or '<html></html>',
    )
    _report_downloads(monkeypatch)
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)
    selection = [{'process_name': 'ARMADO', 'image_id': 'drive-photo-1', 'image_label': 'a.jpg'}]
    url = f'/api/v1/production/orders/{ids["ot"]}/photo-report'

    assert client.post(url, json={'selected_images': selection}).status_code == 200
    assert client.post(url, json={'selected_images': selection, 'template': 'avance_mosaico'}).status_code == 200
    rejected = client.post(url, json={'selected_images': selection, 'template': 'inventada'})

    assert chosen == ['proceso', 'avance_mosaico']
    assert rejected.status_code == 400
    assert rejected.get_json()['error']['code'] == 'INVALID_REPORT_TEMPLATE'


def test_the_report_carries_what_the_person_wrote_about_each_process(
    app, client, ids, reporter, published, drive, monkeypatch,
):
    from controllers import api_v1_controller

    captured = {}

    def fake_builder(ot, processes, *_args, **_kwargs):
        captured['ot'] = ot
        captured['processes'] = processes
        return '<html></html>'

    monkeypatch.setattr(api_v1_controller, 'build_photo_report_html', fake_builder)
    _report_downloads(monkeypatch)
    _folder_with(monkeypatch, 'drive-photo-1')
    _login_as(client, reporter)
    url = f'/api/v1/production/orders/{ids["ot"]}/photo-report'
    selection = [{'process_name': 'ARMADO', 'image_id': 'drive-photo-1', 'image_label': 'a.jpg'}]

    response = client.post(url, json={
        'selected_images': selection,
        'site_custom': 'Site Norte',
        'client_custom': 'Cliente del documento',
        'order_number_custom': 'OT documental 126',
        'process_custom': 'CONTROL DE GALVANIZADO',
        'structure_custom': 'Estructura del documento',
        'date_custom': '19/10/2026',
        'process_descriptions': {'ARMADO': '  Tramo 1 armado.  ', 'PINTADO': 'sin fotos'},
    })
    too_long = client.post(url, json={
        'selected_images': selection, 'process_descriptions': {'ARMADO': 'x' * 601},
    })

    assert response.status_code == 200
    assert captured['ot']['site'] == 'Site Norte'
    assert captured['ot']['cliente'] == 'Cliente del documento'
    assert captured['ot']['ot'] == 'OT documental 126'
    assert captured['ot']['proceso'] == 'CONTROL DE GALVANIZADO'
    assert captured['ot']['descripcion'] == 'Estructura del documento'
    assert captured['ot']['fecha_iniciado'] == '19/10/2026'
    from models.catalogo_ot import CatalogoOT
    with app.app_context():
        original = db.session.get(CatalogoOT, ids['ot'])
        assert original.ot != 'OT documental 126'
        assert original.cliente != 'Cliente del documento'
    assert captured['processes'][0]['descripcion'] == 'Tramo 1 armado.'
    assert too_long.status_code == 400
    assert too_long.get_json()['error']['code'] == 'INVALID_REPORT_DESCRIPTION'

    cleared = client.post(url, json={
        'selected_images': selection, 'client_custom': '', 'order_number_custom': '',
        'process_custom': '', 'structure_custom': '', 'site_custom': '', 'date_custom': '',
    })
    assert cleared.status_code == 200
    assert all(captured['ot'][key] == '' for key in (
        'cliente', 'ot', 'proceso', 'descripcion', 'site', 'fecha_iniciado',
    ))


@pytest.mark.parametrize('field,value', [
    ('client_custom', 'x' * 201), ('order_number_custom', 'x' * 51),
    ('process_custom', 'x' * 101), ('client_custom', {'nombre': 'inválido'}),
])
def test_report_header_overrides_reject_invalid_values(client, reporter, ids, field, value):
    _login_as(client, reporter)
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/photo-report', json={
        'selected_images': [{'process_name': 'ARMADO', 'image_id': 'drive-photo-1', 'image_label': 'a.jpg'}],
        field: value,
    })
    assert response.status_code == 400
    assert response.get_json()['error']['code'] == 'INVALID_REPORT_HEADER'
