"""Membrete del reporte fotográfico: cabecera de control y pie de página.

Son datos del formato, no del documento que se imprime. La cabecera lleva
exactamente tres líneas —CÓDIGO, VERSIÓN y FECHA— y el pie lleva la razón
social con la dirección de planta y los contactos, repetido en todas las hojas.

Este módulo los fija porque son texto que cualquiera puede «mejorar» sin
saberlo: el formato está controlado y su membrete no se improvisa.
"""

import re
import pytest

from services.photo_report_builder import (
    DOCUMENT_CODE,
    DOCUMENT_REVISION_DATE,
    DOCUMENT_VERSION,
    build_photo_report_html,
    REPORT_TEMPLATES,
    TEMPLATE_BY_PROCESS,
)

FOOTER_ADDRESS = 'Planta: Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316'
FOOTER_CONTACT = 'Web: www.topsolutionmetal.com | Email: roxana.cardenas@topsolutionmetal.com'


def _report():
    return build_photo_report_html(
        {'ot': '2026-0126', 'descripcion': 'Suministro de monopolo'},
        [{'nombre': 'ARMADO', 'imagenes': []}],
        '',
        '11/09/2026',
    )


def test_the_control_box_carries_the_three_format_fields():
    html = _report()

    assert f'<strong>CÓDIGO:</strong> {DOCUMENT_CODE}' in html
    assert f'<strong>VERSIÓN:</strong> {DOCUMENT_VERSION}' in html
    assert f'<strong>FECHA:</strong> {DOCUMENT_REVISION_DATE}' in html


def test_the_control_box_does_not_announce_when_it_was_printed():
    """La fecha de generación no pertenece al formato.

    El llamador la sigue calculando y pasando; el documento no la imprime.
    """
    html = _report()

    assert 'GENERADO' not in html
    assert '11/09/2026' not in html


def test_the_footer_carries_the_company_letterhead_verbatim():
    html = _report()

    assert 'TOP SOLUTION METAL S.A.C.' in html
    assert FOOTER_ADDRESS in html
    assert FOOTER_CONTACT in html


def test_the_footer_repeats_on_every_printed_page():
    """Va dentro del `tfoot` de la tabla que envuelve el documento, y el
    navegador repite ese grupo en cada hoja al imprimir."""
    html = _report()

    assert 'tfoot' in html
    assert 'display: table-footer-group' in html
    footer_cell = re.search(r'<tfoot>.*?</tfoot>', html, re.DOTALL)
    assert footer_cell is not None
    assert 'TOP SOLUTION METAL S.A.C.' in footer_cell.group(0)
    assert FOOTER_ADDRESS in footer_cell.group(0)


def test_process_report_header_does_not_belong_to_a_repeating_table_head():
    report = _report()
    wrapper = report[report.index('<table class="main-wrapper">'):]
    assert '<thead>' not in wrapper
    assert report.count('class="header-box"') == 1
    assert report.index('DATOS GENERALES DEL PROYECTO') < report.index('<tfoot>')


@pytest.mark.parametrize('template', [t for t in REPORT_TEMPLATES if t != TEMPLATE_BY_PROCESS])
def test_progress_templates_keep_their_repeating_letterhead(template):
    report = build_photo_report_html({'ot': '2025-0153'}, [], template=template)
    assert re.search(r'<table class="main-wrapper">\s*<thead>', report)


@pytest.mark.parametrize('template', REPORT_TEMPLATES)
def test_print_button_works_with_the_app_csp_without_an_inline_handler(template):
    report = build_photo_report_html({'ot': '2026-0126'}, [], template=template)
    button = re.search(r'<button[^>]*data-photo-report-print[^>]*>', report)
    assert button is not None
    assert 'type="button"' in button.group(0)
    assert 'onclick=' not in button.group(0)
    assert 'Guardar PDF' in report
