import base64
import io
import re

import pytest
from PIL import Image

from controllers import reporte_fotografico_controller as photos
from db_config import db
from models.produccion import ComponenteOT, PackingList
from services.control_report_builder import CONTROL_REPORTS, build_control_report_html, validate_control_report
from test_photo_report_uses_ot_metadata import _grant_catalog_role, _login


@pytest.fixture()
def control_user(app, ids):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'produccion_oficina')
    return ids['users']['viewer']


def content(**overrides):
    return dict(client='Cliente de prueba', order='2026-TEST', structure='Torres',
                period='Del 13 al 18 de noviembre de 2026', lot='Lote de prueba',
                summary='Avance informado por producción.', **overrides)


@pytest.mark.parametrize('kind', CONTROL_REPORTS)
def test_four_control_templates_have_one_header_and_shared_brand(kind):
    report = validate_control_report(content(photos=[{'id': f'photo-{i}', 'title': f'Vista {i}', 'description': 'Proceso'} for i in range(5)]), kind)
    html = build_control_report_html(report, kind, '', preview=True)
    assert html.count('<header class="control-header">') == 1
    assert 'CÓDIGO:</b> TSM-PR-FOR-01' in html and 'VERSIÓN:</b> 01' in html
    assert CONTROL_REPORTS[kind].upper() in html
    assert 'TOP SOLUTION METAL S.A.C.' in html
    assert html.index('<div class="print-footer">') < html.index('<article class="control-document">')
    assert 'Planta: Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316' in html
    assert '80 %' not in html and '2026-0138' not in html
    if kind in ('weekly', 'evidence'):
        assert html.count('data-report-image=') == 5
        assert html.index('data-report-image="photo-0"') < html.index('data-report-image="photo-4"')
        assert 'data-crop-bottom="12"' in html


@pytest.mark.parametrize('count', [1, 2, 4, 6, 7, 10, 40])
def test_evidence_keeps_two_photos_first_then_four_per_sheet(count):
    report = validate_control_report(content(photos=[
        {'id': f'photo-{i}', 'title': f'Vista {i}', 'description': f'Explicación {i}'}
        for i in range(count)
    ]), 'evidence')
    html = build_control_report_html(report, 'evidence', '', preview=True)
    pages = re.split(r'<section class="control-page(?: control-page--photos)?">', html)[1:]
    assert len(pages) == 1 + (max(count - 2, 0) + 3) // 4
    for index, page in enumerate(pages):
        start = 0 if index == 0 else 2 + (index - 1) * 4
        end = min(count, 2 if index == 0 else start + 4)
        expected_ids = [f'photo-{i}' for i in range(start, end)]
        assert re.findall(r'data-report-image="([^"]+)"', page) == expected_ids
        for i in range(start, end):
            assert f'Fotografía {i + 1:02d}' in page and f'Explicación {i}' in page


@pytest.mark.parametrize('kind', ['weekly', 'manufacturing', 'logistics'])
def test_manual_reports_do_not_need_drive_or_images(client, ids, control_user, monkeypatch, kind):
    monkeypatch.setattr(photos, 'get_drive_service', lambda: pytest.fail('No Drive call expected'))
    _login(client, control_user)
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/control-report/{kind}', json={'report': content()})
    assert response.status_code == 200, response.get_data(as_text=True)
    assert response.get_json()['data']['image_count'] == 0


@pytest.mark.parametrize('kind', ['weekly', 'evidence'])
@pytest.mark.parametrize('prepared', [False, True])
def test_control_photo_crop_is_applied_to_output_only(client, ids, control_user, monkeypatch, kind, prepared):
    monkeypatch.setattr(photos, 'get_drive_service', lambda: pytest.fail('Local photos need no Drive'))
    source = io.BytesIO()
    Image.new('RGB', (100, 200), 'blue').save(source, format='PNG')
    original = source.getvalue()
    uri = 'data:image/png;base64,' + base64.b64encode(original).decode()
    _login(client, control_user)
    response = client.post(f'/api/v1/production/orders/{ids["ot"]}/control-report/{kind}', json={
        'report': content(cropBottom=12, photos=[{'id': 'local_a', 'title': '<script>bad</script>', 'description': 'Sin fecha visible', 'prepared': prepared}]),
        'selected_images': [{'image_id': 'local_a', 'process_name': 'AVANCE', 'image_label': 'Foto', 'data_uri': uri}],
    })
    assert response.status_code == 200, response.get_data(as_text=True)
    html = response.get_json()['data']['html_report']
    assert '<script>bad' not in html and '&lt;script&gt;bad&lt;/script&gt;' in html
    encoded = re.search(r'src="data:image/jpeg;base64,([^"]+)"', html).group(1)
    with Image.open(io.BytesIO(base64.b64decode(encoded))) as image:
        assert image.size == (100, 200 if prepared else 176)
    assert source.getvalue() == original


@pytest.mark.parametrize('value', ['101', '-1', 'NaN', 'inf', 'abc'])
def test_invalid_percentage_is_rejected(value):
    with pytest.raises(ValueError):
        validate_control_report(content(progressPercent=value), 'weekly')


@pytest.mark.parametrize('crop', [-1, 41, True, '12', float('nan')])
def test_invalid_crop_is_rejected(crop):
    with pytest.raises(ValueError):
        validate_control_report(content(cropBottom=crop), 'weekly')


@pytest.mark.parametrize('kind', CONTROL_REPORTS)
def test_preview_is_empty_safe_and_period_is_required_only_on_generation(client, ids, control_user, kind):
    _login(client, control_user)
    url = f'/api/v1/production/orders/{ids["ot"]}'
    assert client.post(url + '/report-preview', json={'kind': kind, 'report': {}}).status_code == 200
    assert client.post(url + '/control-report/' + kind, json={'report': {}}).status_code == 400
    if kind == 'evidence':
        assert client.post(url + '/control-report/evidence', json={'report': content()}).status_code == 400
    assert client.post(url + '/report-preview', json={'kind': ['weekly'], 'report': {}}).status_code == 400


def test_logistic_source_stays_within_ot_and_never_invents_stock(app, client, ids, control_user):
    with app.app_context():
        packing = PackingList(ot_id=ids['ot'], nombre='Lista específica', orden=55)
        db.session.add(packing)
        db.session.flush()
        db.session.add(ComponenteOT(pl_id=packing.id, marca='S-CONTROL', cantidad=8, descripcion='Empalme', ubicacion='Castillo', perfil='PL 6 x 64'))
        db.session.commit()
        packing_id = packing.id
    _login(client, control_user)
    url = f'/api/v1/production/orders/{ids["ot"]}/control-report-source'
    result = client.get(url + f'?packing_list_id={packing_id}')
    assert result.status_code == 200, result.get_data(as_text=True)
    rows = result.get_json()['data']['components']
    assert rows == [{'mark': 'S-CONTROL', 'quantity': '8', 'detail': 'Empalme / Castillo', 'profile': 'PL 6 x 64', 'status': 'Por confirmar'}]
    assert client.get(url + '?packing_list_id=999999').status_code == 404
    assert client.get('/api/v1/production/orders/999999/control-report-source').status_code == 404
    assert client.post('/api/v1/production/orders/999999/control-report/weekly', json={'report': content()}).status_code == 404
    with app.app_context():
        row = db.session.get(PackingList, packing_id)
        assert row.componentes[0].cantidad == 8


@pytest.mark.parametrize('role', ['comercial', 'costos_presupuestos'])
def test_control_routes_keep_existing_report_permissions(app, client, ids, role):
    with app.app_context():
        _grant_catalog_role(ids['users']['editor'], role)
    _login(client, ids['users']['editor'])
    for kind in CONTROL_REPORTS:
        assert client.post(f'/api/v1/production/orders/{ids["ot"]}/control-report/{kind}', json={'report': content()}).status_code == 403
    assert client.get(f'/api/v1/production/orders/{ids["ot"]}/control-report-source').status_code == 403


def test_logistics_rejects_invalid_status_and_oversized_list():
    row = dict(mark='A', quantity='2', detail='', profile='', status='Desconocido')
    with pytest.raises(ValueError):
        validate_control_report(content(components=[row]), 'logistics')
    row['status'] = 'Disponible'
    with pytest.raises(ValueError):
        validate_control_report(content(components=[row] * 1001), 'logistics')
