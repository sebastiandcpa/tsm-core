"""Selecting an existing Google Drive file from the three OT file tabs.

Drive is the byte truth and TSM Core stores the reference: every test here
asserts that a file already living in the OT's own Drive folder can be
published without downloading it, and that the picker of one tab never offers
what belongs to another.
"""

import io

import controllers.documentos_seguimiento_controller as document_controller
import controllers.gestion_ot_controller as gestion_controller
import controllers.reporte_fotografico_controller as drive_controller
from db_config import db
from models.documento_seguimiento import DocumentoSeguimiento
from models.produccion import FotoSeguimiento, FotoSeguimientoCaptura
from services import drive_picker
from utils.schema_capabilities import SchemaCapabilities


PHOTO_JPG = {
    'id': 'photo-jpg',
    'name': 'avance-armado.jpg',
    'mimeType': 'image/jpeg',
    'size': '48211',
    'thumbnailLink': 'https://drive.example/thumb-jpg=s220',
    'imageMediaMetadata': {'time': '2026:09:08 10:15:00'},
    'createdTime': '2026-09-08T18:00:00.000Z',
}
PHOTO_PNG = {
    'id': 'photo-png',
    'name': 'detalle-soldadura.png',
    'mimeType': 'image/png',
    'size': '31004',
    'thumbnailLink': 'https://drive.example/thumb-png=s220',
    'createdTime': '2026-09-07T14:00:00.000Z',
}
PHOTO_LIKE_PDF = {
    'id': 'not-a-photo',
    'name': 'memoria-calculo.pdf',
    'mimeType': 'application/pdf',
    'size': '9001',
}
DRAWING_PDF = {
    'id': 'drive-plan-1',
    'name': 'plano-general.pdf',
    'mimeType': 'application/pdf',
    'size': '120400',
    'modifiedTime': '2026-09-04T10:00:00.000Z',
}
DRAWING_DWG = {
    'id': 'drive-plan-2',
    'name': 'estructura.dwg',
    'mimeType': 'application/acad',
    'size': '540300',
    'modifiedTime': '2026-09-03T09:00:00.000Z',
}
DOCUMENT_DOCX = {
    'id': 'drive-doc-1',
    'name': 'procedimiento.docx',
    'mimeType': (
        'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
    ),
    'size': '20480',
    'modifiedTime': '2026-09-02T08:00:00.000Z',
}
DOCUMENT_XLSX = {
    'id': 'drive-doc-2',
    'name': 'metrados.xlsx',
    'mimeType': (
        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'
    ),
    'size': '40960',
    'modifiedTime': '2026-09-01T08:00:00.000Z',
}


#: A database that already ran 20260908_0029, which implies every earlier
#: revision. Tests build it because ``alembic_version`` does not exist under
#: ``create_all``, so the real reader reports no capability at all.
CAPTURE_DATE_AVAILABLE = SchemaCapabilities(
    alembic_revision='20260908_0029',
    supports_v5_foundations=True,
    supports_v5_packing_list_revisions=True,
    supports_v5_production_route_versions=True,
    supports_v5_production_execution=True,
    supports_v5_production_backfill=True,
    supports_v6_production_labor=True,
    supports_manual_ot_routes=True,
    supports_tracking_photo_capture_date=True,
    supports_tracking_documents_v2=False,
)


def _photo_drive(monkeypatch, images, *, folder=('ot-folder', 'OT_2026-TEST')):
    """Wire a Drive that answers with ``images`` for this OT's photo folder."""
    seen = {}

    def fake_ot_folder(_service, ot_code):
        seen['ot_code'] = ot_code
        return folder

    def fake_images(_service, ot_code):
        seen.setdefault('image_ot_codes', []).append(ot_code)
        return True, list(images)

    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(drive_controller, 'get_ot_drive_folder', fake_ot_folder)
    monkeypatch.setattr(drive_controller, 'get_unique_images_for_ot', fake_images)
    return seen


def _document_drive(monkeypatch, files, *, subfolders=None):
    """Wire a Drive whose OT folder holds ``files`` under a themed subfolder."""
    seen = {'queries': []}

    def fake_list(_service, query, _fields, order_by=None):
        seen['queries'].append(query)
        return list(files)

    def fake_ot_folder(_service, ot_code):
        seen['ot_code'] = ot_code
        return 'ot-folder', 'OT_2026-TEST'

    monkeypatch.setattr(document_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(drive_controller, 'get_ot_drive_folder', fake_ot_folder)
    monkeypatch.setattr(
        drive_controller, 'get_drive_subfolders',
        lambda _service, folder_id: list(
            subfolders if subfolders is not None
            else [{'id': 'plans-folder', 'name': 'REPORTES'},
                  {'id': 'documents-folder', 'name': 'DOCUMENTOS'}]
        ),
    )
    monkeypatch.setattr(drive_controller, '_list_drive_files', fake_list)
    return seen


# --- Fotografías ------------------------------------------------------------

def test_the_photo_picker_offers_images_and_never_documents(
    app, client, login, ids, monkeypatch,
):
    _photo_drive(monkeypatch, [PHOTO_JPG, PHOTO_PNG, PHOTO_LIKE_PDF])
    login('editor')

    response = client.get(f'/api/seguimiento/{ids["ot"]}/fotos/candidatos')

    assert response.status_code == 200, response.get_json()
    payload = response.get_json()
    offered = {file_data['id'] for file_data in payload['files']}
    assert offered == {'photo-jpg', 'photo-png'}
    assert PHOTO_LIKE_PDF['id'] not in offered
    assert payload['presentation'] == 'gallery'


def test_the_photo_picker_reports_the_day_each_image_was_taken(
    app, client, login, ids, monkeypatch,
):
    """Capture is in UTC; Drive creation remains a separate fallback label."""
    undated = {'id': 'photo-undated', 'name': 'sin-fecha.jpg', 'mimeType': 'image/jpeg'}
    _photo_drive(monkeypatch, [PHOTO_JPG, PHOTO_PNG, undated])
    login('editor')

    files = client.get(
        f'/api/seguimiento/{ids["ot"]}/fotos/candidatos'
    ).get_json()['files']
    by_id = {file_data['id']: file_data for file_data in files}

    assert by_id['photo-jpg']['capture_date'].startswith('2026-09-08T15:15:00')
    assert by_id['photo-png']['capture_date'] is None
    assert by_id['photo-png']['created_time'].startswith('2026-09-07')
    assert by_id['photo-undated']['capture_date'] is None


def test_publishing_a_drive_photo_stores_a_reference_and_its_capture_date(
    app, client, login, ids, monkeypatch,
):
    _photo_drive(monkeypatch, [PHOTO_JPG])
    monkeypatch.setattr(
        gestion_controller, 'get_schema_capabilities', lambda: CAPTURE_DATE_AVAILABLE,
    )
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': [{'id': 'photo-jpg'}]},
    )

    assert response.status_code == 200, response.get_json()
    with app.app_context():
        photo = FotoSeguimientoCaptura.query.filter_by(ot_id=ids['ot']).one()
        assert photo.drive_file_id == 'photo-jpg'
        assert photo.nombre == 'avance-armado.jpg'
        assert photo.fecha_captura is not None
        assert photo.fecha_captura.date().isoformat() == '2026-09-08'
    assert response.get_json()['photos'][0]['capture_date'].startswith('2026-09-08')
    # The workspace the gallery actually reads carries the same date, so the
    # chronological grouping never needs a Drive round trip.
    workspace = client.get(f'/api/v1/orders/{ids["ot"]}/workspace').get_json()
    assert workspace['data']['tracking']['photos'][0]['capture_date'].startswith('2026-09-08')


def test_the_photo_gallery_keeps_working_before_the_capture_date_revision(
    app, client, login, ids, monkeypatch,
):
    """A database still on 0028 publishes photos without a capture date."""
    _photo_drive(monkeypatch, [PHOTO_JPG])
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/fotos',
        json={'photos': [{'id': 'photo-jpg'}]},
    )

    assert response.status_code == 200, response.get_json()
    assert response.get_json()['photos'][0]['capture_date'] is None
    with app.app_context():
        assert FotoSeguimiento.query.filter_by(ot_id=ids['ot']).count() == 1


# --- Planos y Otros documentos ---------------------------------------------

def test_the_drawing_picker_offers_technical_files_without_capture_dates(
    app, client, login, ids, monkeypatch,
):
    _document_drive(monkeypatch, [DRAWING_PDF, DRAWING_DWG, PHOTO_JPG])
    login('editor')

    response = client.get(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/candidatos'
    )

    assert response.status_code == 200, response.get_json()
    payload = response.get_json()
    assert {file_data['id'] for file_data in payload['files']} == {
        'drive-plan-1', 'drive-plan-2',
    }
    assert payload['presentation'] == 'documents'
    # Grouping by the day a photograph was taken is a Fotografías behaviour;
    # a drawing carries no such date and must not pretend to.
    assert all(file_data['capture_date'] is None for file_data in payload['files'])


def test_the_document_picker_offers_the_office_formats_the_company_uses(
    app, client, login, ids, monkeypatch,
):
    _document_drive(monkeypatch, [DOCUMENT_DOCX, DOCUMENT_XLSX, DRAWING_PDF])
    login('editor')

    payload = client.get(
        f'/api/seguimiento/{ids["ot"]}/documentos/otros/candidatos'
    ).get_json()

    assert {file_data['id'] for file_data in payload['files']} == {
        'drive-doc-1', 'drive-doc-2', 'drive-plan-1',
    }
    assert all(file_data['capture_date'] is None for file_data in payload['files'])


def test_an_existing_drive_drawing_is_published_by_reference(
    app, client, login, ids, monkeypatch,
):
    _document_drive(monkeypatch, [DRAWING_PDF])
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': 'drive-plan-1'},
    )

    assert response.status_code == 200, response.get_json()
    with app.app_context():
        document = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).one()
        assert document.drive_file_id == 'drive-plan-1'
        assert document.drive_folder_id == 'plans-folder'
        assert document.mime_type == 'application/pdf'
        assert document.tamano == 120400
        # Only metadata: the model has no column that could hold the bytes.
        assert not any(
            isinstance(getattr(document, column.name, None), (bytes, bytearray))
            for column in DocumentoSeguimiento.__table__.columns
        )


def test_an_existing_drive_document_is_published_by_reference(
    app, client, login, ids, monkeypatch,
):
    _document_drive(monkeypatch, [DOCUMENT_XLSX])
    login('editor')

    response = client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/otros',
        json={'file_id': 'drive-doc-2'},
    )

    assert response.status_code == 200, response.get_json()
    with app.app_context():
        document = DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='otros',
        ).one()
        assert document.drive_file_id == 'drive-doc-2'
        assert document.nombre == 'metrados.xlsx'


# --- Common guarantees ------------------------------------------------------

def test_a_picker_only_ever_reads_the_folder_of_its_own_ot(
    app, client, login, ids, monkeypatch,
):
    photo_calls = _photo_drive(monkeypatch, [PHOTO_JPG])
    login('editor')
    assert client.get(
        f'/api/seguimiento/{ids["ot"]}/fotos/candidatos'
    ).status_code == 200

    document_calls = _document_drive(monkeypatch, [DRAWING_PDF])
    assert client.get(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/candidatos'
    ).status_code == 200

    assert photo_calls['ot_code'] == '2026-TEST'
    assert photo_calls['image_ot_codes'] == ['2026-TEST']
    # Every Drive query is anchored to a folder this OT resolved to; no query
    # searches Drive globally or by file name.
    assert document_calls['queries']
    for query in document_calls['queries']:
        assert "'plans-folder' in parents" in query


def test_withdrawing_a_document_removes_the_reference_and_not_the_drive_file(
    app, client, login, ids, monkeypatch,
):
    class UnexpectedDriveMutation(AssertionError):
        pass

    class RefusingService:
        def files(self):
            raise UnexpectedDriveMutation(
                'Retirar del seguimiento no debe tocar el archivo de Drive.'
            )

    _document_drive(monkeypatch, [DRAWING_PDF])
    login('editor')
    assert client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': 'drive-plan-1'},
    ).status_code == 200

    monkeypatch.setattr(
        document_controller, 'get_drive_service', lambda: RefusingService(),
    )
    withdrawn = client.put(
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes',
        json={'file_id': ''},
    )

    assert withdrawn.status_code == 200, withdrawn.get_json()
    with app.app_context():
        assert DocumentoSeguimiento.query.filter_by(
            ot_id=ids['ot'], categoria='reportes',
        ).count() == 0


def test_browsing_drive_needs_the_production_capability(
    app, client, login, ids, monkeypatch,
):
    """Reading an OT is not permission to change what it publishes."""
    monkeypatch.setattr(drive_controller, 'get_drive_service', lambda: object())
    monkeypatch.setattr(document_controller, 'get_drive_service', lambda: object())
    login('viewer')

    for path in (
        f'/api/seguimiento/{ids["ot"]}/fotos/candidatos',
        f'/api/seguimiento/{ids["ot"]}/documentos/reportes/candidatos',
        f'/api/seguimiento/{ids["ot"]}/documentos/otros/candidatos',
    ):
        assert client.get(path).status_code == 403, path


def test_reading_the_workspace_never_opens_a_drive_picker(
    app, client, login, ids, monkeypatch,
):
    """Browsing Drive is an explicit action, never a side effect of rendering."""
    def explode(*_args, **_kwargs):
        raise AssertionError('Una lectura normal no debe contactar Google Drive.')

    for module in (document_controller, drive_controller):
        monkeypatch.setattr(module, 'get_drive_service', explode)
    monkeypatch.setattr(drive_controller, 'get_ot_drive_folder', explode)
    monkeypatch.setattr(drive_controller, 'get_unique_images_for_ot', explode)
    monkeypatch.setattr(drive_controller, '_list_drive_files', explode)
    login('editor')

    assert client.get(f'/api/v1/orders/{ids["ot"]}/workspace').status_code == 200
    assert client.get(f'/api/seguimiento/{ids["ot"]}/documentos').status_code == 200


def test_one_picker_layer_serves_the_three_tabs(app):
    """The modes differ in scope and presentation, never in infrastructure."""
    assert set(drive_picker.MODES) == {'photos', 'reports', 'documents'}
    assert drive_picker.get_mode('photos').accepts_images is True
    assert drive_picker.get_mode('reports').accepts_images is False
    assert drive_picker.get_mode('documents').accepts_images is False
    assert drive_picker.get_mode('photos').presentation == 'gallery'
    assert drive_picker.get_mode('reports').presentation == 'documents'
    assert drive_picker.DOCUMENT_CATEGORY_MODES == {
        'reportes': 'reports', 'otros': 'documents',
    }


def test_internal_document_preview_classifies_pdf_and_safe_raster_images():
    assert drive_picker.is_previewable({
        'id': 'pdf', 'name': 'plano.pdf', 'mimeType': 'application/pdf',
    }) is True
    assert drive_picker.is_previewable({
        'id': 'png', 'name': 'croquis.png', 'mimeType': 'image/png',
    }) is True
    assert drive_picker.is_safe_preview_image({
        'id': 'webp', 'name': 'evidencia.webp', 'mimeType': 'image/webp',
    }) is True
    assert drive_picker.is_safe_preview_image({
        'id': 'svg', 'name': 'vector.svg', 'mimeType': 'image/svg+xml',
    }) is False


def test_internal_preview_serves_a_stored_raster_inline(
    app, client, login, ids, monkeypatch,
):
    with app.app_context():
        document = DocumentoSeguimiento(
            ot_id=ids['ot'],
            categoria='otros',
            drive_file_id='drive-raster-preview',
            drive_folder_id='documents-folder',
            nombre='croquis.png',
            mime_type='image/png',
            tamano=7,
            carpeta_nombre='DOCUMENTOS',
        )
        db.session.add(document)
        db.session.commit()
        document_id = document.id

    def fake_load(stored, *, allow_preview_image=False):
        assert stored.id == document_id
        assert allow_preview_image is True
        return io.BytesIO(b'png-test'), 'image/png', 'croquis.png'

    monkeypatch.setattr(document_controller, '_load_drive_file', fake_load)
    login('editor')

    response = client.get(
        f'/api/seguimiento/documentos/{document_id}/contenido'
    )

    assert response.status_code == 200
    assert response.mimetype == 'image/png'
    assert response.headers['Content-Disposition'].startswith('inline')
    assert response.headers['X-Content-Type-Options'] == 'nosniff'


# --- Miniaturas del selector (mismo origen) -----------------------------------

def _thumbnail_fetches(monkeypatch):
    from services import drive_media

    fetches = []

    def fake_fetch(_service, file_id, size, **kwargs):
        fetches.append((file_id, size, kwargs.get('thumbnail_link')))
        return b'thumb-bytes', 'image/jpeg'

    monkeypatch.setattr(drive_media, 'fetch_thumbnail', fake_fetch)
    return fetches


def test_the_picker_thumbnail_is_served_by_tsm_core(app, client, login, ids, monkeypatch):
    """El navegador no pide el `thumbnailLink` de Google: la CSP lo bloquea."""
    drive_controller.invalidate_drive_listing_cache()
    seen = _photo_drive(monkeypatch, [PHOTO_JPG, PHOTO_PNG])
    fetches = _thumbnail_fetches(monkeypatch)
    login('editor')

    listing = client.get(f'/api/seguimiento/{ids["ot"]}/fotos/candidatos').get_json()
    thumbnail = next(item['thumbnail_url'] for item in listing['files'] if item['id'] == 'photo-jpg')
    assert thumbnail == f'/api/seguimiento/{ids["ot"]}/drive/photos/photo-jpg/miniatura'

    response = client.get(thumbnail)

    assert response.status_code == 200
    assert response.data == b'thumb-bytes'
    # Una sola llamada: el enlace sale del listado que acaba de hacerse.
    assert fetches == [('photo-jpg', 640, 'https://drive.example/thumb-jpg=s600')]
    assert len(seen['image_ot_codes']) == 1


def test_the_picker_never_serves_a_file_it_did_not_offer(app, client, login, ids, monkeypatch):
    drive_controller.invalidate_drive_listing_cache()
    _photo_drive(monkeypatch, [PHOTO_JPG])
    fetches = _thumbnail_fetches(monkeypatch)
    login('editor')

    for path in (
        f'/api/seguimiento/{ids["ot"]}/drive/photos/otro-archivo/miniatura',
        f'/api/seguimiento/{ids["ot"]}/drive/modo-falso/photo-jpg/miniatura',
    ):
        assert client.get(path).status_code == 404, path
    assert fetches == []


def test_the_picker_thumbnail_needs_the_production_capability(app, client, login, ids, monkeypatch):
    _photo_drive(monkeypatch, [PHOTO_JPG])
    fetches = _thumbnail_fetches(monkeypatch)
    login('viewer')

    assert client.get(f'/api/seguimiento/{ids["ot"]}/drive/photos/photo-jpg/miniatura').status_code == 403
    assert fetches == []
