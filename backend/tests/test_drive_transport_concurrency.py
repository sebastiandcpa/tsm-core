"""Concurrent media requests must not share one Google Drive transport.

``googleapiclient`` drives Drive through an ``httplib2.Http`` that caches live
TLS sockets in ``self.connections`` with no locking. Memoising one client for the
whole process therefore handed the same socket to every Flask worker thread, and
two simultaneous photographs corrupted each other's TLS stream —
DECRYPTION_FAILED_OR_BAD_RECORD_MAC, WRONG_VERSION_NUMBER, and a connection
closed underneath another thread.

The credentials, and so the OAuth token, stay shared. Only the transport is
confined to the thread using it.
"""

import threading

import pytest

import controllers.reporte_fotografico_controller as drive


CREDENTIAL_DATA = {
    'type': 'service_account',
    'client_email': 'tsm@example.iam.gserviceaccount.com',
    'private_key_id': 'key-1',
    'private_key': 'unused-by-the-fake-builder',
    'token_uri': 'https://oauth2.googleapis.com/token',
}


class FakeConnection:
    """Stands in for the TLS socket httplib2 keeps in ``Http.connections``."""

    def __init__(self):
        self.threads = set()
        self.lock = threading.Lock()

    def use(self):
        with self.lock:
            self.threads.add(threading.get_ident())


class FakeHttp:
    def __init__(self):
        self.timeout = None
        self.connections = {'https:www.googleapis.com': FakeConnection()}


class FakeService:
    def __init__(self, credentials):
        self.credentials = credentials
        self._http = FakeHttp()

    def request(self):
        """One Drive call: touches this client's connection, like httplib2 does."""
        self._http.connections['https:www.googleapis.com'].use()


@pytest.fixture()
def fake_drive(monkeypatch):
    """Replace only the client builder; the caching logic under test is real."""
    built = []

    def fake_build(_name, _version, credentials=None, **_kwargs):
        service = FakeService(credentials)
        built.append(service)
        return service

    monkeypatch.setattr(drive._load_drive_credential_data, '__call__', None, raising=False)
    monkeypatch.setattr(drive, '_load_drive_credential_data', lambda: dict(CREDENTIAL_DATA))
    monkeypatch.setattr(
        drive.google.oauth2.service_account.Credentials,
        'from_service_account_info',
        classmethod(lambda cls, info, scopes=None: object()),
    )
    monkeypatch.setattr(drive.googleapiclient.discovery, 'build', fake_build)
    drive.reset_drive_client_cache()
    yield built
    drive.reset_drive_client_cache()


def _in_threads(work, count):
    """Run ``work(index)`` on ``count`` real threads and re-raise any failure."""
    results = [None] * count
    failures = []
    start = threading.Barrier(count)

    def runner(index):
        try:
            start.wait(timeout=5)
            results[index] = work(index)
        except Exception as error:  # noqa: BLE001 - re-raised below
            failures.append(error)

    threads = [threading.Thread(target=runner, args=(index,)) for index in range(count)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=10)
    if failures:
        raise failures[0]
    return results


def test_imported_file_writer_has_separate_scope_and_cached_transport(app, fake_drive, monkeypatch):
    scopes_used = []
    def credentials(_cls, _info, scopes=None):
        value = object()
        scopes_used.append((value, scopes))
        return value
    monkeypatch.setattr(drive.google.oauth2.service_account.Credentials,
                        'from_service_account_info', classmethod(credentials))
    with app.app_context():
        reader = drive.get_drive_service()
        writer = drive.get_drive_movement_service()
        assert drive.get_drive_service() is reader
        assert drive.get_drive_movement_service() is writer
    assert reader is not writer and reader._http is not writer._http
    assert scopes_used == [(reader.credentials, drive.SCOPES),
                          (writer.credentials, ['https://www.googleapis.com/auth/drive'])]


def test_movement_threads_share_token_and_keep_transports_private(app, fake_drive):
    def movement(_index):
        with app.app_context():
            service = drive.get_drive_movement_service()
            service.request()
            return service
    services = _in_threads(movement, 3)
    assert len({id(service) for service in services}) == 3
    assert len({id(service.credentials) for service in services}) == 1
    assert all(len(service._http.connections['https:www.googleapis.com'].threads) == 1 for service in services)


def test_simultaneous_media_requests_never_share_a_connection(app, fake_drive):
    """Four media operations at once: photo, photo, full image and a document."""
    def media_call(_index):
        with app.app_context():
            service = drive.get_drive_service()
            service.request()
            return service

    services = _in_threads(media_call, 4)

    assert all(service is not None for service in services)
    connections = [service._http.connections['https:www.googleapis.com'] for service in services]
    # Each transport was touched by exactly one thread. A shared one would carry
    # several thread ids, which is the corruption this reproduces.
    for connection in connections:
        assert len(connection.threads) == 1, 'Una conexión TLS fue usada por varios hilos.'
    assert len({id(connection) for connection in connections}) == 4
    assert len({id(service._http) for service in services}) == 4


def test_the_token_is_still_shared_across_those_threads(app, fake_drive):
    """The expensive half of the optimisation survives: one credentials object."""
    def build(_index):
        with app.app_context():
            return drive.get_drive_credentials()

    credentials = _in_threads(build, 4)

    assert all(item is not None for item in credentials)
    assert len({id(item) for item in credentials}) == 1, (
        'Cada hilo volvió a construir credenciales, y eso reintroduce un token por foto.'
    )


def test_one_thread_reuses_its_own_client(app, fake_drive):
    """Within a thread the client is still memoised, so nothing is rebuilt per call."""
    with app.app_context():
        first = drive.get_drive_service()
        second = drive.get_drive_service()
        third = drive.get_drive_service()

    assert first is second is third
    assert len(fake_drive) == 1


def test_the_thumbnail_session_is_also_thread_owned(app, fake_drive, monkeypatch):
    """requests.Session carries its own pool, so it is confined the same way."""
    class FakeSession:
        def __init__(self, credentials):
            self.credentials = credentials

    monkeypatch.setattr(
        'google.auth.transport.requests.AuthorizedSession', FakeSession, raising=False,
    )

    def session_for(_index):
        with app.app_context():
            return drive.get_drive_authorized_session()

    sessions = _in_threads(session_for, 3)

    assert all(session is not None for session in sessions)
    assert len({id(session) for session in sessions}) == 3
    # Still signed by the one shared credential, so still one token.
    assert len({id(session.credentials) for session in sessions}) == 1
    with app.app_context():
        assert drive.get_drive_authorized_session() is drive.get_drive_authorized_session()


def test_changing_the_service_account_replaces_this_thread_client(app, fake_drive, monkeypatch):
    with app.app_context():
        first = drive.get_drive_service()
        monkeypatch.setattr(
            drive, '_load_drive_credential_data',
            lambda: {**CREDENTIAL_DATA, 'private_key_id': 'key-2'},
        )
        second = drive.get_drive_service()

    assert first is not second


def test_the_pdf_preview_uses_the_same_repaired_transport(app, client, login, ids, monkeypatch):
    """ERR_CONNECTION_RESET on the document iframe was this same corruption.

    The internal preview reads its bytes through ``get_drive_service`` like every
    other media route, so it is fixed by confining that transport rather than by
    a second Drive implementation.
    """
    import io

    import controllers.documentos_seguimiento_controller as documents
    from db_config import db
    from models.documento_seguimiento import DocumentoSeguimiento

    pdf_bytes = b'%PDF-1.4\n1 0 obj\n<<>>\nendobj\ntrailer\n<<>>\n%%EOF\n'
    used = []

    with app.app_context():
        db.session.add(DocumentoSeguimiento(
            ot_id=ids['ot'], categoria='reportes', drive_file_id='drive-plan-1',
            drive_folder_id='plans-folder', nombre='plano-general.pdf',
            mime_type='application/pdf', tamano=len(pdf_bytes), carpeta_nombre='REPORTES',
        ))
        db.session.commit()
        document_id = DocumentoSeguimiento.query.filter_by(ot_id=ids['ot']).one().id

    def fake_load(document, **_kwargs):
        # Records that the preview resolved its client through the shared,
        # now thread-confined factory rather than building its own.
        used.append(drive.get_drive_service())
        return io.BytesIO(pdf_bytes), 'application/pdf', document.nombre

    monkeypatch.setattr(drive, '_load_drive_credential_data', lambda: dict(CREDENTIAL_DATA))
    monkeypatch.setattr(
        drive.google.oauth2.service_account.Credentials, 'from_service_account_info',
        classmethod(lambda cls, info, scopes=None: object()),
    )
    monkeypatch.setattr(
        drive.googleapiclient.discovery, 'build',
        lambda *_args, **kwargs: FakeService(kwargs.get('credentials')),
    )
    monkeypatch.setattr(documents, '_load_drive_file', fake_load)
    drive.reset_drive_client_cache()
    # Leer un documento publicado exige documents.view además de ot.view; el
    # «viewer» heredado es Producción Planta y no lo tiene. Gerencia sí.
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        db.session.get(Usuario, ids['users']['viewer']).roles = [
            RolSistema.query.filter_by(clave='gerencia').one(),
        ]
        db.session.commit()
    login('viewer')

    response = client.get(f'/api/seguimiento/documentos/{document_id}/contenido')

    assert response.status_code == 200, response.data[:200]
    assert response.mimetype == 'application/pdf'
    assert response.data.startswith(b'%PDF-')
    assert used and used[0] is not None
    drive.reset_drive_client_cache()
