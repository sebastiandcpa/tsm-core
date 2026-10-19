"""Plantillas del reporte fotográfico: por proceso y las dos de avance.

El dueño eligió en el muestrario del 2026-09-27 dos diseños para el «Avance
fotográfico de producción»: E (formato controlado) y F (mosaico). Llevan el
mismo contenido que el formato por proceso —logo, datos generales, fotos por
proceso y pie de la empresa— con otra disposición.
"""

import pytest

from services.photo_report_builder import (
    PROGRESS_FORMATS,
    PROGRESS_REPORT_TITLE,
    REPORT_TITLE,
    TEMPLATE_BY_PROCESS,
    TEMPLATE_PROGRESS_FORM,
    TEMPLATE_PROGRESS_MOSAIC,
    build_photo_report_html,
)

PHOTO = 'data:image/jpeg;base64,/9j/4AAQ'
OT = {'ot': '2026-0126', 'cliente': 'Cliente <b>QA</b>', 'descripcion': 'Monopolo 29.50 m', 'fecha_iniciado': '01/09/2026'}


def _photos(count):
    return [{'url': PHOTO, 'label': f'foto-{n}.jpg'} for n in range(count)]


def _report(template, processes):
    return build_photo_report_html(OT, processes, '', '27/09/2026', template=template)


def test_the_default_is_still_the_report_by_process():
    html = build_photo_report_html(OT, [{'nombre': 'ARMADO', 'imagenes': _photos(1)}], '', '27/09/2026')

    assert REPORT_TITLE in html
    assert PROGRESS_REPORT_TITLE not in html
    assert html == _report(TEMPLATE_BY_PROCESS, [{'nombre': 'ARMADO', 'imagenes': _photos(1)}])


def test_the_controlled_form_labels_every_photo_with_its_process():
    html = _report(TEMPLATE_PROGRESS_FORM, [
        {'nombre': '01_HABILITADO', 'imagenes': _photos(4)},
        {'nombre': 'ARMADO', 'imagenes': _photos(2)},
    ])
    control = PROGRESS_FORMATS[TEMPLATE_PROGRESS_FORM]

    assert PROGRESS_REPORT_TITLE in html
    assert f'<td class="k">Código</td><td class="v">{control["code"]}</td>' in html
    assert '01. HABILITADO' in html and '02. ARMADO' in html
    # Cuatro fotos: una fila de tres y otra de una, cada una con su rótulo.
    assert 'Foto 01.1 ' in html and 'Foto 01.4 ' in html and 'Foto 02.2 ' in html
    assert html.count('<tbody><tr><td><div class="img">') == 3
    assert html.count('<img src="data:image/jpeg') == 6


def test_the_mosaic_puts_the_first_photo_large_and_the_rest_in_rows():
    html = _report(TEMPLATE_PROGRESS_MOSAIC, [
        {'nombre': 'SOLDADO', 'imagenes': _photos(5)},
        {'nombre': 'PINTADO', 'imagenes': _photos(2)},
        {'nombre': 'DESPACHO', 'imagenes': _photos(1)},
    ])
    control = PROGRESS_FORMATS[TEMPLATE_PROGRESS_MOSAIC]

    assert 'Avance fotográfico<br>de producción' in html
    # El título va en la cabecera, entre el logo y el cuadro de control, y se
    # repite en cada hoja con ella; ya no abre el cuerpo.
    head = html[html.index('<div class="mo-head">'):html.index('<div class="mo-bars">')]
    assert head.index('class="mo-title"') < head.index('class="mo-control"')
    assert html.count('class="mo-title"') == 1
    assert f'<th>CÓDIGO</th><td>{control["code"]}</td>' in html
    assert '<div class="mo-bars">' in html
    assert '<span class="mo-tag"><i>01</i>SOLDADO</span>' in html
    assert 'class="mo-grid n3"' in html and 'class="mo-grid rest"' in html
    assert 'class="mo-grid n2"' in html and 'class="mo-grid n1"' in html
    assert html.count('<img src="data:image/jpeg') == 8


@pytest.mark.parametrize('template', [TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC])
def test_progress_templates_keep_the_same_general_data_and_escape_it(template):
    html = _report(template, [{'nombre': 'ARMADO', 'imagenes': _photos(1)}])

    for label in ('Cliente', 'Site', 'Estructura', 'Orden (OT)', 'Proceso', 'Fecha inicio'):
        assert label in html
    assert 'Cliente &lt;b&gt;QA&lt;/b&gt;' in html
    assert '<b>QA</b>' not in html
    assert '2026-0126' in html and 'Monopolo 29.50 m' in html
    assert 'AVANCE DE PRODUCCIÓN' in html
    assert 'TOP SOLUTION METAL S.A.C.' in html


@pytest.mark.parametrize('template', [TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC])
def test_a_process_without_usable_photos_is_left_out(template):
    html = _report(template, [
        {'nombre': 'VACIO', 'imagenes': [{'url': 'https://externa/foto.jpg'}]},
        {'nombre': 'ARMADO', 'imagenes': _photos(1)},
    ])

    assert 'VACIO' not in html
    assert 'https://externa' not in html


def test_an_unknown_template_is_rejected():
    with pytest.raises(ValueError):
        _report('otra', [{'nombre': 'ARMADO', 'imagenes': _photos(1)}])


@pytest.mark.parametrize('template', [TEMPLATE_BY_PROCESS, TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC])
def test_each_template_prints_the_process_description_escaped(template):
    html = _report(template, [
        {'nombre': 'ARMADO', 'imagenes': _photos(2), 'descripcion': 'Se armó el tramo 1 <script>x</script>'},
        {'nombre': 'SOLDADO', 'imagenes': _photos(1), 'descripcion': ''},
    ])

    assert '<b>Descripción:</b> Se armó el tramo 1 &lt;script&gt;x&lt;/script&gt;' in html
    assert '<script>x</script>' not in html
    assert html.count('<b>Descripción:</b>') == 1


@pytest.mark.parametrize('template', [TEMPLATE_BY_PROCESS, TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC])
def test_each_template_prints_the_site_when_there_is_one(template):
    with_site = build_photo_report_html(
        {**OT, 'site': 'Site Norte'}, [{'nombre': 'ARMADO', 'imagenes': _photos(1)}], '', '', template=template,
    )
    without = _report(template, [{'nombre': 'ARMADO', 'imagenes': _photos(1)}])

    assert 'Site Norte' in with_site
    assert 'Site Norte' not in without


@pytest.mark.parametrize('template', [TEMPLATE_BY_PROCESS, TEMPLATE_PROGRESS_FORM, TEMPLATE_PROGRESS_MOSAIC])
def test_each_template_prints_all_six_edited_fields_and_escapes_them(template):
    edited = {
        'cliente': 'Cliente <nuevo>', 'site': 'Site <nuevo>', 'descripcion': 'Estructura <nueva>',
        'ot': 'OT <documental>', 'proceso': 'Proceso <editado>', 'fecha_iniciado': '19/10/2026',
    }
    html = build_photo_report_html(edited, [], template=template)
    for value in ('Cliente &lt;nuevo&gt;', 'Site &lt;nuevo&gt;', 'Estructura &lt;nueva&gt;',
                  'OT &lt;documental&gt;', 'Proceso &lt;editado&gt;', '19/10/2026'):
        assert value in html
    assert '<editado>' not in html
