"""Logotipo del encabezado del reporte fotográfico.

El encabezado caía al texto «TSM CORE» porque no había ningún logotipo
configurado. El asset vive ahora en el repositorio y es el valor por defecto,
de modo que el reporte sale con marca también dentro del contenedor, donde no
existe ninguna carpeta personal de la que leerlo.
"""

import base64
from pathlib import Path

from controllers.reporte_fotografico_controller import get_logo_base64
from services.photo_report_builder import build_photo_report_html

LOGO_PATH = Path(__file__).resolve().parent.parent / 'static' / 'images' / 'nuevologo.png'


def test_logo_asset_lives_in_the_repository():
    assert LOGO_PATH.exists(), 'Falta static/images/nuevologo.png'


def test_default_configuration_points_at_the_repository_asset(app):
    assert app.config['ORGANIZATION_LOGO_FILENAME'] == 'nuevologo.png'


def test_logo_is_embedded_as_a_data_uri(app):
    with app.app_context():
        data_uri = get_logo_base64()
    assert data_uri.startswith('data:image/png;base64,')
    # Es exactamente el archivo del repositorio, no un placeholder.
    assert base64.b64decode(data_uri.split(',', 1)[1]) == LOGO_PATH.read_bytes()


def test_header_renders_the_logo_instead_of_the_product_name(app):
    with app.app_context():
        html = build_photo_report_html(
            {'ot': '2026-0068', 'cliente': 'J & RE'},
            [],
            get_logo_base64(),
            '09/09/2026',
            product_name='TSM Core',
        )

    header = html[html.index('<div class="header-box">'):html.index('<div class="header-title">')]
    # Arriba a la izquierda: la caja del logotipo es la primera del encabezado.
    assert 'header-logo' in header
    assert '<img src="data:image/png;base64,' in header
    assert '<strong>TSM CORE</strong>' not in header


def test_header_keeps_its_layout_around_the_logo(app):
    """El resto del encabezado no se toca: título, subtítulo y metadatos."""
    with app.app_context():
        html = build_photo_report_html(
            {'ot': '2026-0068'}, [], get_logo_base64(), '09/09/2026',
        )

    assert 'REPORTE FOTOGRÁFICO DE FABRICACIÓN' in html
    assert 'DEPARTAMENTO DE PRODUCCIÓN' in html
    assert 'header-meta' in html
    # `object-fit: contain` es lo que impide que el logotipo se deforme.
    assert '.header-logo img' in html and 'object-fit: contain' in html


def test_without_a_configured_logo_the_header_still_renders(app):
    """Sin logotipo el encabezado vuelve al texto, sin romperse."""
    html = build_photo_report_html({'ot': '2026-0068'}, [], '', '09/09/2026',
                                   product_name='TSM Core')
    assert '<strong>TSM CORE</strong>' in html
