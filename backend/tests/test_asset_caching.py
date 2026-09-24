"""Qué puede cachear el navegador y qué no.

Los assets de Vite llevan la huella del contenido en el nombre, así que un
cambio produce un nombre distinto y el archivo antiguo no puede quedar obsoleto:
son cacheables para siempre. `index.html` es justo lo contrario —conserva su
nombre y es quien apunta a las huellas nuevas—, y si se cachease, un despliegue
no llegaría nunca.

En la misma carpeta viven los iconos, que NO llevan huella. La prueba los
separa porque es el error fácil: una regla por carpeta los congelaría un año.
"""

import re
from pathlib import Path

import pytest

from app import IMMUTABLE_ASSET_MAX_AGE, _is_content_hashed


ASSETS = Path(__file__).resolve().parent.parent.parent / 'frontend' / 'dist' / 'assets'


def _built(pattern):
    if not ASSETS.is_dir():
        pytest.skip('frontend/dist no está construido en este entorno')
    names = sorted(path.name for path in ASSETS.glob(pattern))
    if not names:
        pytest.skip(f'el build no contiene {pattern}')
    return names[0]


@pytest.mark.parametrize('pattern', ('index-*.js', 'index-*.css', 'AuthenticatedApp-*.js'))
def test_hashed_assets_are_cached_forever(client, pattern):
    name = _built(pattern)
    response = client.get(f'/assets/{name}')

    assert response.status_code == 200
    cache_control = response.headers.get('Cache-Control', '')
    assert 'immutable' in cache_control, cache_control
    assert f'max-age={IMMUTABLE_ASSET_MAX_AGE}' in cache_control, cache_control
    assert 'public' in cache_control, cache_control


def test_index_html_is_never_cached_hard(client):
    """Si `index.html` se congelase, un despliegue no llegaría a nadie."""
    response = client.get('/')

    assert response.status_code == 200
    cache_control = response.headers.get('Cache-Control', '')
    assert 'immutable' not in cache_control, cache_control
    assert 'max-age=31536000' not in cache_control, cache_control


def test_assets_without_a_content_hash_stay_revalidated():
    """Los iconos conservan su nombre: congelarlos impediría cambiarlos."""
    assert _is_content_hashed('index-BlQVOHW5.js') is True
    assert _is_content_hashed('exceljs.min-CHFnwBeF.js') is True
    assert _is_content_hashed('tsm-core-logo-dark-B4VwR9sB.png') is True
    # La huella es base64url y puede llevar guion, dentro o al final. Estos
    # tres son nombres reales de un build: cuando el guion quedó fuera del
    # patrón, la hoja de estilos principal se servía con `no-cache` y el
    # navegador volvía a pedirla en cada carga.
    assert _is_content_hashed('index-DQcf-JVw.css') is True
    assert _is_content_hashed('AuthenticatedApp-BBwxorW-.css') is True
    assert _is_content_hashed('exceljs.min-DYP-VwaA.js') is True

    assert _is_content_hashed('favicon.ico') is False
    assert _is_content_hashed('favicon.png') is False
    assert _is_content_hashed('apple-touch-icon.png') is False
    # Un sufijo corto no es una huella de Vite.
    assert _is_content_hashed('logo-v2.png') is False
    # Un nombre con guiones tampoco: `touch-icon` son once caracteres válidos,
    # pero no son los ocho exactos que escribe Vite.
    assert _is_content_hashed('apple-touch-icon-grande.png') is False


def test_conventional_favicon_path_is_served_and_revalidated(client):
    response = client.get('/favicon.ico')

    assert response.status_code == 200
    assert response.mimetype in {'image/vnd.microsoft.icon', 'image/x-icon'}
    assert response.data
    assert 'immutable' not in response.headers.get('Cache-Control', '')


def test_landing_webp_asset_has_image_content_type(client):
    response = client.get('/assets/hero-acero-chispas-ai-1200.webp')

    assert response.status_code == 200
    assert response.mimetype == 'image/webp'
    assert response.data.startswith(b'RIFF')


def test_built_index_references_app_icons_on_every_page(client):
    """La landing y la aplicación llevan el mismo ícono de pestaña."""
    response = client.get('/')
    html = response.get_data(as_text=True)

    assert re.search(r'/assets/favicon-[A-Za-z0-9_-]+\.ico', html)
    assert re.search(r'/assets/favicon-[A-Za-z0-9_-]+\.png', html)
    assert re.search(r'/assets/apple-touch-icon-[A-Za-z0-9_-]+\.png', html)
    assert 'landingIcon' not in html


# --- el límite global de cuerpo ---------------------------------------------

def test_an_upload_just_below_the_limit_is_accepted(client, login, ids, monkeypatch):
    """El tope de la fotografía lo impone el flujo, no el tope global."""
    from controllers import gestion_ot_controller as tracking

    login('editor')
    limit = tracking.MAX_TRACKING_PHOTO_UPLOAD_BYTES

    uploaded = {}

    def fake_folder(_service, _ot_code, _category):
        return {'ot_folder_id': 'ot', 'ot_folder_name': 'OT', 
                'category_folder_id': 'photos', 'category_folder_name': 'FOTOGRAFIAS'}

    def fake_upload(_service, _folder_id, filename, _mime, content):
        uploaded['bytes'] = len(content)
        return {'id': 'nuevo', 'name': filename}

    from controllers import reporte_fotografico_controller as drive
    monkeypatch.setattr(drive, 'get_drive_service', lambda: object())
    monkeypatch.setattr(drive, 'ensure_ot_category_folder', fake_folder)
    monkeypatch.setattr(drive, 'upload_drive_file', fake_upload)

    payload = b'\xff\xd8\xff' + b'x' * (limit - 4)
    response = client.post(
        f"/api/seguimiento/{ids['ot']}/fotos/subir",
        data={'file': (__import__('io').BytesIO(payload), 'avance.jpg')},
        content_type='multipart/form-data',
    )

    assert response.status_code == 201, response.get_data(as_text=True)
    assert uploaded['bytes'] == len(payload)


def test_an_upload_just_above_the_limit_is_refused_with_its_own_message(
    client, login, ids,
):
    """Justo por encima debe explicar el límite, no cortar la conexión."""
    from controllers import gestion_ot_controller as tracking

    login('editor')
    payload = b'\xff\xd8\xff' + b'x' * tracking.MAX_TRACKING_PHOTO_UPLOAD_BYTES

    response = client.post(
        f"/api/seguimiento/{ids['ot']}/fotos/subir",
        data={'file': (__import__('io').BytesIO(payload), 'avance.jpg')},
        content_type='multipart/form-data',
    )

    assert response.status_code == 413, response.status_code
    assert 'MB' in response.get_json()['error']


def test_the_body_cap_covers_what_the_report_budget_allows():
    """Los dos límites viven en variables distintas y pueden separarse.

    Las fotografías editadas viajan en Base64 dentro del JSON, así que el
    presupuesto de imágenes del reporte exige un tercio más de cuerpo. Si
    `MAX_CONTENT_MB` queda por debajo, Werkzeug corta la petición antes de que
    el controlador pueda decir por qué, y el usuario ve un 413 mudo sobre un
    reporte que el servidor sí autoriza.
    """
    from app import app, required_body_bytes_for_reports
    from controllers import reporte_fotografico_controller as reports

    required = required_body_bytes_for_reports(reports.MAX_REPORT_TOTAL_BYTES)

    assert app.config['MAX_CONTENT_LENGTH'] >= required, (
        f'MAX_CONTENT_LENGTH={app.config["MAX_CONTENT_LENGTH"]} '
        f'no cubre los {required} bytes que exige '
        f'MAX_REPORT_TOTAL_BYTES={reports.MAX_REPORT_TOTAL_BYTES}'
    )
