"""Cuántos viajes a Drive cuesta abrir el selector de fotografías.

Abrir el selector resolvía la carpeta de la OT, listaba sus subcarpetas y
listaba las imágenes: tres o cuatro llamadas secuenciales, pagadas otra vez en
cada apertura. La vista de Drive de una OT se memoriza durante
`DRIVE_LISTING_CACHE_TTL`, y cualquier escritura sobre esa carpeta la invalida.

Estas pruebas cuentan las llamadas reales al servicio de Drive: un contador es
lo único que distingue «se sirvió de la caché» de «volvió a preguntar».
"""

import pytest

from controllers import reporte_fotografico_controller as drive


class CountingDriveService:
    """Servicio de Drive falso que cuenta cada llamada `files().list()`."""

    def __init__(self, folders, images):
        self.calls = []
        self._folders = folders
        self._images = images

    def files(self):
        return self

    def list(self, **arguments):
        self.calls.append(arguments.get('q', ''))
        self._last_query = arguments.get('q', '')
        return self

    def execute(self, **_kwargs):
        query = self._last_query
        if "mimeType='application/vnd.google-apps.folder'" in query:
            matched = [
                folder for folder in self._folders
                if f"name='{folder['name']}'" in query
                or f"'{folder['parents'][0]}' in parents" in query
            ]
            return {'files': matched}
        if "mimeType contains 'image/'" in query:
            matched = [
                image for image in self._images
                if f"'{image['parents'][0]}' in parents" in query
            ]
            return {'files': matched}
        return {'files': []}

    @property
    def drive_calls(self):
        return len(self.calls)


def _service_for(ot_code, *, image_count=3):
    root, photos = f'root-{ot_code}', f'photos-{ot_code}'
    folders = [
        {'id': root, 'name': f'OT_{ot_code}', 'parents': ['parent-2026']},
        {'id': photos, 'name': 'FOTOGRAFIAS', 'parents': [root]},
    ]
    images = [
        {
            'id': f'{ot_code}-img-{index}', 'name': f'foto-{index}.jpg',
            'mimeType': 'image/jpeg', 'size': '2048', 'parents': [photos],
            'thumbnailLink': f'https://drive/{ot_code}-{index}=s220',
        }
        for index in range(image_count)
    ]
    return CountingDriveService(folders, images)


@pytest.fixture(autouse=True)
def clean_cache(monkeypatch):
    monkeypatch.setenv('DRIVE_PARENT_FOLDER_ID', 'parent-2026')
    monkeypatch.setenv('DRIVE_PARENT_FOLDER_ID_2026', 'parent-2026')
    drive.reset_drive_listing_cache()
    yield
    drive.reset_drive_listing_cache()


def test_a_second_open_within_the_ttl_costs_no_drive_call(app):
    service = _service_for('2026-0001')

    with app.app_context():
        found, first = drive.get_unique_images_for_ot(service, '2026-0001')
        after_first = service.drive_calls
        found_again, second = drive.get_unique_images_for_ot(service, '2026-0001')
        after_second = service.drive_calls

    assert found is True and found_again is True
    assert after_first > 0, 'la primera apertura debe consultar Drive'
    assert after_second == after_first, (
        f'la segunda apertura costó {after_second - after_first} llamadas'
    )
    assert [image['id'] for image in second] == [image['id'] for image in first]


def test_uploading_a_photograph_makes_it_visible_without_waiting_for_the_ttl(app):
    """Nadie debe esperar 60 s para ver la fotografía que acaba de subir."""
    service = _service_for('2026-0002')

    with app.app_context():
        drive.get_unique_images_for_ot(service, '2026-0002')
        warm = service.drive_calls
        # Una apertura más se sirve de la caché.
        drive.get_unique_images_for_ot(service, '2026-0002')
        assert service.drive_calls == warm

        drive.invalidate_drive_listing_cache('2026-0002')
        drive.get_unique_images_for_ot(service, '2026-0002')
        after_invalidation = service.drive_calls

    assert after_invalidation > warm, (
        'tras invalidar, el selector debe volver a preguntar a Drive'
    )


def test_two_work_orders_never_share_their_listing(app):
    first_service = _service_for('2026-0003', image_count=2)
    second_service = _service_for('2026-0004', image_count=5)

    with app.app_context():
        _, first = drive.get_unique_images_for_ot(first_service, '2026-0003')
        _, second = drive.get_unique_images_for_ot(second_service, '2026-0004')
        # Y la segunda OT consultó Drive por su cuenta, no reutilizó la otra.
        assert second_service.drive_calls > 0

    assert [image['id'] for image in first] == ['2026-0003-img-0', '2026-0003-img-1']
    assert len(second) == 5
    assert all(image['id'].startswith('2026-0004') for image in second)


def test_invalidating_one_work_order_leaves_the_others_warm(app):
    first_service = _service_for('2026-0005')
    second_service = _service_for('2026-0006')

    with app.app_context():
        drive.get_unique_images_for_ot(first_service, '2026-0005')
        drive.get_unique_images_for_ot(second_service, '2026-0006')
        first_warm = first_service.drive_calls
        second_warm = second_service.drive_calls

        drive.invalidate_drive_listing_cache('2026-0005')

        drive.get_unique_images_for_ot(first_service, '2026-0005')
        drive.get_unique_images_for_ot(second_service, '2026-0006')

    assert first_service.drive_calls > first_warm, 'la OT invalidada debe recargar'
    assert second_service.drive_calls == second_warm, (
        'invalidar una OT no puede tirar la vista de otra'
    )


def test_an_expired_entry_is_refetched(app, monkeypatch):
    service = _service_for('2026-0007')

    with app.app_context():
        drive.get_unique_images_for_ot(service, '2026-0007')
        warm = service.drive_calls
        # El TTL se mide con time.monotonic(); adelantarlo es lo que simula
        # el paso del tiempo sin dormir la prueba.
        real_monotonic = drive.time.monotonic
        monkeypatch.setattr(
            drive.time, 'monotonic',
            lambda: real_monotonic() + drive.DRIVE_LISTING_CACHE_TTL + 1,
        )
        drive.get_unique_images_for_ot(service, '2026-0007')

    assert service.drive_calls > warm, 'una entrada caducada debe releerse'


def test_the_cache_is_bounded(app, monkeypatch):
    """Una caché sin techo es una fuga; se comprueba el desalojo."""
    monkeypatch.setattr(drive, 'DRIVE_LISTING_CACHE_MAX_ITEMS', 4)
    drive.reset_drive_listing_cache()

    with app.app_context():
        for index in range(12):
            code = f'2026-1{index:03d}'
            drive.get_unique_images_for_ot(_service_for(code), code)

    assert len(drive._drive_listing_cache) <= 4, len(drive._drive_listing_cache)


def test_a_missing_folder_is_not_memoised(app):
    """Si la carpeta aún no existe, el siguiente flujo la crea: no cachear eso."""
    empty = CountingDriveService(folders=[], images=[])

    with app.app_context():
        found, images = drive.get_unique_images_for_ot(empty, '2026-0008')
        first = empty.drive_calls
        drive.get_unique_images_for_ot(empty, '2026-0008')

    assert found is False and images == []
    assert empty.drive_calls > first, (
        'una carpeta ausente no debe quedar memorizada como ausente'
    )
