import base64
import io
import re

import pytest
from PIL import Image

from controllers import reporte_fotografico_controller as photos
from services.written_report_builder import PROGRESS_TEMPLATES, build_written_report_html, validate_written_report
from test_photo_report_uses_ot_metadata import _grant_catalog_role, _login


@pytest.fixture()
def report_user(app, ids):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'produccion_oficina')
    return ids['users']['viewer']


def forbid_drive(monkeypatch):
    def forbidden(*args, **kwargs):
        raise AssertionError('Este informe no debe consultar Drive.')
    monkeypatch.setattr(photos, 'get_drive_service', forbidden)


def report_content(**kwargs):
    return {'client': 'Cliente', 'order': '2026-TEST', 'period': '19 al 24 de octubre',
            'summary': 'Se avanzó con las bridas.', **kwargs}


def test_production_report_and_preview_need_no_drive_or_pillow(app, client, ids, report_user, monkeypatch):
    forbid_drive(monkeypatch)
    monkeypatch.setattr(photos, 'Image', None)
    _login(client, report_user)
    data = report_content(activities=[{'item': 'Bridas', 'detail': 'Preparación de piezas', 'status': 'En proceso'}],
                          preparedBy='Ana', validatedBy='Luis', showPreparedBy=False, showValidatedBy=True)
    for suffix, extra in [('production-report', {}), ('report-preview', {'kind': 'production'})]:
        response = client.post(f'/api/v1/production/orders/{ids["ot"]}/{suffix}', json={'report': data, **extra})
        assert response.status_code == 200, response.get_data(as_text=True)
        html = response.get_json()['data']['html_report']
        assert 'Preparación de piezas' in html
        assert 'Informado por' not in html
        assert 'Validado por' in html and 'Luis' in html
        assert 'data:image/png;base64,data:' not in html


@pytest.mark.parametrize('suffix', ['production-report', 'progress-report', 'report-preview'])
def test_new_report_routes_require_generation_permission(app, client, ids, suffix):
    with app.app_context():
        _grant_catalog_role(ids['users']['editor'], 'comercial')
    _login(client, ids['users']['editor'])
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/{suffix}', json={'kind': 'production', 'report': report_content()})
    assert response.status_code == 403


@pytest.mark.parametrize('template', PROGRESS_TEMPLATES)
def test_progress_keeps_photo_order_and_captions_without_processes(app, client, ids, report_user, monkeypatch, template):
    forbid_drive(monkeypatch)
    buffer = io.BytesIO()
    Image.new('RGB', (64, 48), (90, 110, 130)).save(buffer, format='JPEG')
    uri = 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode()
    _login(client, report_user)
    report = report_content(template=template, photos=[
        {'id': 'local_second', 'title': 'Material para bridas', 'description': 'Se usará para unir los tramos.'},
        {'id': 'local_first', 'title': 'Operario en habilitado', 'description': 'Está preparando las planchas.'},
        {'id': 'local_last', 'title': 'Última foto impar', 'description': 'Cierre de avance.'},
    ])
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/progress-report', json={
        'report': report, 'selected_images': [
            {'process_name': 'AVANCE', 'image_id': p['id'], 'image_label': p['title'], 'data_uri': uri}
            for p in report['photos']
        ],
    })
    assert response.status_code == 200, response.get_data(as_text=True)
    result = response.get_json()['data']
    assert result['image_count'] == 3
    html = result['html_report']
    assert html.count('src="data:image/jpeg;base64,') == 3
    assert html.index('Material para bridas</h3>') < html.index('Operario en habilitado</h3>') < html.index('Última foto impar</h3>')
    assert 'Está preparando las planchas.' in html
    assert 'MUESTRA' not in html and 'PROPUESTA' not in html
    assert '<footer class="report-footer">' not in html and 'TSM CORE' not in html
    assert '<div class="report-end-rule" aria-hidden="true"></div>' in html


def test_invalid_progress_is_rejected_before_image_io(app, client, ids, report_user, monkeypatch):
    forbid_drive(monkeypatch)
    _login(client, report_user)
    content = report_content(photos=[{'id': 'drive-a', 'title': 'A'}, {'id': 'drive-a', 'title': 'B'}])
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/progress-report', json={'report': content})
    assert response.status_code == 400
    content['photos'].pop()
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/progress-report', json={
        'report': content, 'selected_images': [{'process_name': 'AVANCE', 'image_id': 'drive-b', 'image_label': 'B'}],
    })
    assert response.status_code == 400


def test_production_rejects_empty_and_oversized_content(client, ids, report_user):
    _login(client, report_user)
    url = f'/api/v1/production/orders/{ids["ot"]}/production-report'
    assert client.post(url, json={'report': {}}).status_code == 400
    assert client.post(url, json={'report': {'summary': 'x' * 2001}}).status_code == 400
    assert client.post(url, json={'report': report_content(showValidatedBy='false')}).status_code == 400


def test_production_reports_require_an_existing_ot(client, report_user):
    _login(client, report_user)
    assert client.post('/api/v1/production/orders/999999/production-report', json={'report': report_content()}).status_code == 404


def test_documents_escape_user_content_and_preview_never_embeds_untrusted_urls():
    report = validate_written_report(report_content(template='avance_dossier', photos=[
        {'id': 'photo" onerror="bad', 'title': '<script>bad()</script>', 'description': '<img src=x onerror=bad()>'},
    ]), 'progress')
    html = build_written_report_html(report, 'progress', '', preview=True)
    assert '<script>bad' not in html and '<img src=x' not in html
    assert '&lt;script&gt;bad()&lt;/script&gt;' in html
    assert 'data-report-image="photo&#34; onerror=&#34;bad"' in html


def test_progress_images_still_must_belong_to_the_ot(app, client, ids, report_user, monkeypatch):
    monkeypatch.setattr(photos, 'get_drive_service', lambda: object())
    monkeypatch.setattr(photos, 'images_for_report', lambda *args: (True, [{'id': 'own-photo'}]))
    _login(client, report_user)
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/progress-report', json={
        'report': report_content(photos=[{'id': 'foreign-photo', 'title': 'Ajena', 'description': ''}]),
        'selected_images': [{'process_name': 'AVANCE', 'image_id': 'foreign-photo', 'image_label': 'Ajena'}],
    })
    assert response.status_code == 409


def test_progress_keeps_the_full_portrait_photo(app, client, ids, report_user, monkeypatch):
    buffer = io.BytesIO()
    Image.new('RGB', (64, 128), (90, 110, 130)).save(buffer, format='JPEG')
    monkeypatch.setattr(photos, 'get_drive_service', lambda: object())
    monkeypatch.setattr(photos, 'images_for_report', lambda *args: (True, [
        {'id': 'portrait-photo', 'mimeType': 'image/jpeg', 'size': str(len(buffer.getvalue()))},
    ]))
    monkeypatch.setattr(photos, 'report_source_image', lambda *args: (buffer.getvalue(), 'image/jpeg'))
    _login(client, report_user)
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/progress-report', json={
        'report': report_content(photos=[{'id': 'portrait-photo', 'title': 'Material completo', 'description': ''}]),
        'selected_images': [{'process_name': 'AVANCE', 'image_id': 'portrait-photo', 'image_label': 'Foto vertical'}],
    })
    assert response.status_code == 200, response.get_data(as_text=True)
    encoded = re.search(r'src="data:image/jpeg;base64,([^"]+)"', response.get_json()['data']['html_report']).group(1)
    with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
        assert image.size == (64, 128)
