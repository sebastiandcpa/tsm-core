import base64
import io
import re
from datetime import date, datetime
from decimal import Decimal

import pytest
from PIL import Image

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    AvanceElementoProceso, EventoProduccion, FotoSeguimiento, FotoSeguimientoCaptura, ProcesoProduccion,
)
from models.simple_production import SimpleProduction, SimpleProductionEvent
from services.general_production_report import validate_general_report, build_general_report_html
from test_photo_report_uses_ot_metadata import _grant_catalog_role, _login


@pytest.fixture()
def reporter(app, ids):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], 'produccion_oficina')
    return ids['users']['viewer']


def content(ot_id, **overrides):
    return dict(kind='period', start='2026-10-19', end='2026-10-21', title='Informe general',
        summary='Resumen revisado', activities=[dict(id='manual:1', orderId=ot_id, date='2026-10-20',
        process='Soldadura', work='Unión de piezas', status='En trabajo', observations='', dateBasis='manual')],
        photos=[], **overrides)


@pytest.mark.parametrize('path,method', [('source?start=2026-10-19&end=2026-10-21', 'get'), ('preview', 'post'), ('generate', 'post')])
@pytest.mark.parametrize('role', ['comercial', 'costos_presupuestos', 'produccion_planta'])
def test_general_endpoints_reject_non_generators(app, client, ids, path, method, role):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], role)
    _login(client, ids['users']['viewer'])
    assert getattr(client, method)('/api/v1/production/general-reports/' + path).status_code == 403


@pytest.mark.parametrize('role', ['produccion_oficina', 'administrador_sistema'])
def test_authorized_generation_is_independent_of_an_ot_detail(app, client, ids, role, monkeypatch):
    with app.app_context():
        _grant_catalog_role(ids['users']['viewer'], role)
    _login(client, ids['users']['viewer'])
    from controllers import reporte_fotografico_controller as photos
    monkeypatch.setattr(photos, 'get_drive_service', lambda: pytest.fail('A text report must not read Drive'))
    response = client.post('/api/v1/production/general-reports/generate', json={'report': content(ids['ot'])})
    assert response.status_code == 200, response.get_json()
    html = response.get_json()['data']['html_report']
    assert 'Unión de piezas' in html and 'TOP SOLUTION METAL S.A.C.' in html
    assert 'Planta: Urb. Fundo, Av. Chacra Cerro MZ c, Comas 15316' in html
    assert html.count('<header class="general-header">') == 1
    assert 'avance acumulado' in html and 'costo_hora' not in html


@pytest.mark.parametrize('patch', [dict(kind='bad'), dict(start='2026-02-30'), dict(end='2026-10-01'),
    dict(kind='daily'), dict(scope='selected', orderIds=[]), dict(scope='selected', orderIds=[True])])
def test_invalid_filters_and_templates_are_rejected(client, ids, reporter, patch):
    _login(client, reporter)
    data = content(ids['ot']); data.update(patch)
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data}).status_code == 400


def test_multi_order_dates_scope_and_manual_edit_validation(app, client, ids, reporter):
    _login(client, reporter)
    with app.app_context():
        other = CatalogoOT(ot='2026-OTHER', cliente='Cliente', descripcion='Segundo proyecto')
        db.session.add(other); db.session.commit(); other_id = other.item
    data = content(ids['ot'])
    data['activities'].append({**data['activities'][0], 'id': 'manual:2', 'orderId': other_id, 'date': '2026-10-19', 'work': '<script>bad()</script>'})
    response = client.post('/api/v1/production/general-reports/generate', json={'report': data})
    assert response.status_code == 200
    html = response.get_json()['data']['html_report']
    assert '&lt;script&gt;bad()&lt;/script&gt;' in html and '<script>bad()' not in html
    assert html.index('19/10/2026') < html.index('20/10/2026')
    data.update(scope='selected', orderIds=[ids['ot']])
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data}).status_code == 400
    data.update(scope='all'); data['activities'][1]['date'] = '2026-10-22'
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data}).status_code == 400


def test_source_uses_lima_registration_dates_and_simple_deltas(app, client, ids, reporter, migrated_schema):
    _login(client, reporter)
    with app.app_context():
        db.session.add(SimpleProduction(ot_id=ids['ot']))
        db.session.flush()
        # 04:59 UTC belongs to the prior production day in Lima.
        events = []
        for i, instant in enumerate([datetime(2026, 10, 20, 4, 59), datetime(2026, 10, 20, 5), datetime(2026, 10, 21, 5)]):
            events.append(SimpleProductionEvent(ot_id=ids['ot'], command='record', retry_key=f'g-{i}', fingerprint='x' * 64,
                actor_id=reporter, actor_name='Oficina', registered_at=instant,
                payload={'before': {'items': [{'id': 1, 'completed': '4'}]},
                    'after': {'items': [{'id': 1, 'completed': '6', 'description': 'Paneles', 'unit': 'UND'}]}}))
        db.session.add_all(events); db.session.commit()
    response = client.get('/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20')
    assert response.status_code == 200, response.get_json()
    rows = response.get_json()['data']['activities']
    assert len(rows) == 1 and rows[0]['date'] == '2026-10-20' and rows[0]['dateBasis'] == 'registration'
    assert '2 UND' in rows[0]['work'] and '6 UND' not in rows[0]['work']
    assert not any('cost' in key or 'jornal' in key for key in rows[0])
    filtered = client.get('/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20&order_id=999999')
    assert filtered.status_code == 400


def test_photos_are_optional_and_validate_ownership_before_bytes(app, client, ids, reporter):
    _login(client, reporter)
    data = content(ids['ot'])
    data['photos'] = [dict(id='published:1', imageId='not-owned', orderId=ids['ot'], date='2026-10-20', process='Armado', hidden=False)]
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data, 'images': {'published:1': 'bad'}}).status_code == 409
    data['photos'][0]['hidden'] = True
    response = client.post('/api/v1/production/general-reports/generate', json={'report': data})
    assert response.status_code == 200 and response.get_json()['data']['image_count'] == 0


def test_local_photos_keep_order_captions_and_original_aspect(client, ids, reporter):
    _login(client, reporter)
    buffer = io.BytesIO(); Image.new('RGB', (50, 100), 'steelblue').save(buffer, format='JPEG')
    uri = 'data:image/jpeg;base64,' + base64.b64encode(buffer.getvalue()).decode()
    data = content(ids['ot'])
    data['photos'] = [dict(id=key, orderId=ids['ot'], date='2026-10-20', process='Armado', title=title, description='Descripción revisada', hidden=False)
                      for key, title in [('local_b', 'Segunda toma'), ('local_a', 'Primera toma')]]
    response = client.post('/api/v1/production/general-reports/generate', json={'report': data, 'images': {'local_b': uri, 'local_a': uri}})
    assert response.status_code == 200, response.get_json()
    html = response.get_json()['data']['html_report']
    assert html.index('Segunda toma</h3>') < html.index('Primera toma</h3>')
    assert html.count('src="data:image/jpeg;base64,') == 2 and 'object-fit:contain' in html
    encoded = html.split('src="data:image/jpeg;base64,')[1].split('"')[0]
    image = Image.open(io.BytesIO(base64.b64decode(encoded)))
    assert image.size == (50, 100)
    data['photos'][0]['hidden'] = True
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data, 'images': {'local_a': uri}}).get_json()['data']['image_count'] == 1


def test_preview_never_accepts_source_html_or_image_data(client, ids, reporter):
    _login(client, reporter)
    data = content(ids['ot']); data['photos'] = [dict(id='local_a', orderId=ids['ot'], date='2026-10-20', process='', hidden=False,
        source='https://invalid.example/image', dataUri='data:image/png;base64,bad', title='<img onerror=bad>')]
    response = client.post('/api/v1/production/general-reports/preview', json={'report': data})
    assert response.status_code == 200
    html = response.get_json()['data']['html_report']
    assert 'invalid.example' not in html and 'base64,bad' not in html and '&lt;img onerror=bad&gt;' in html


def test_daily_accepts_one_day_and_empty_final_is_rejected(client, ids, reporter):
    _login(client, reporter)
    data = content(ids['ot']); data.update(kind='daily', start='2026-10-20', end='2026-10-20')
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data}).status_code == 200
    data['activities'] = []
    assert client.post('/api/v1/production/general-reports/generate', json={'report': data}).status_code == 400
    assert client.post('/api/v1/production/general-reports/preview', json={'report': data}).status_code == 200


def test_execution_source_uses_real_event_names_and_ignores_migration_snapshots(app, client, ids, reporter, migrated_schema):
    _login(client, reporter)
    with app.app_context():
        process = ProcesoProduccion(codigo='G-ARM', nombre='Armado', orden=2)
        db.session.add(process); db.session.flush()
        progress = AvanceElementoProceso(componente_id=ids['component'], proceso_id=process.id, orden=2, aplica=True, cantidad_completada=8)
        db.session.add(progress); db.session.flush()
        for index, kind in enumerate(['PROCESS_STARTED', 'PRODUCTION_PROGRESS_RECORDED', 'PROCESS_COMPLETED', 'MIGRATION_SNAPSHOT']):
            db.session.add(EventoProduccion(ot_id=ids['ot'], avance_id=progress.id, tipo_evento=kind,
                cantidad_delta=Decimal('2') if kind == 'PRODUCTION_PROGRESS_RECORDED' else None,
                payload_json={'entry_mode': 'MIGRATION'} if kind == 'MIGRATION_SNAPSHOT' else {},
                actor_nombre='Oficina', idempotency_key=f'general-event-{index}', fecha_hora=datetime(2026, 10, 20, 12)))
        db.session.commit()
    response = client.get('/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20')
    assert response.status_code == 200, response.get_json()
    data = response.get_json()['data']
    assert [r['status'] for r in data['activities']] == ['Inicio registrado', 'Avance registrado', 'Término registrado']
    assert all(r['process'] == 'Armado' and r['dateBasis'] == 'registration' for r in data['activities'])
    assert '2 unidades' in data['activities'][1]['work'] and '8 unidades' not in data['activities'][1]['work']


def test_photos_without_capture_dates_are_not_assigned_to_a_day(app, client, ids, reporter, migrated_schema):
    _login(client, reporter)
    with app.app_context():
        db.session.add_all([
            FotoSeguimientoCaptura(ot_id=ids['ot'], drive_file_id='dated', nombre='Con fecha', orden=0, fecha_captura=datetime(2026, 10, 20, 14)),
            FotoSeguimientoCaptura(ot_id=ids['ot'], drive_file_id='undated', nombre='Sin fecha', orden=1, fecha_captura=None),
            FotoSeguimientoCaptura(ot_id=ids['ot'], drive_file_id='outside', nombre='Fuera del período', orden=2, fecha_captura=datetime(2026, 10, 21, 5)),
        ]); db.session.commit()
    response = client.get('/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20')
    data = response.get_json()['data']
    assert [p['imageId'] for p in data['photos']] == ['dated']
    assert data['photos'][0]['date'] == '2026-10-20' and data['photos'][0]['hidden'] is True
    assert next(o for o in data['orders'] if o['id'] == ids['ot'])['hasActivity'] is True


def test_labor_source_only_returns_notes_and_keeps_stable_ids_when_filtering(app, client, ids, reporter, migrated_schema):
    from models.produccion import RegistroTareoProduccion, PersonalProduccion, PuestoProduccion
    _login(client, reporter)
    with app.app_context():
        process = ProcesoProduccion(codigo='G-HAB', nombre='Habilitado', orden=0)
        person = PersonalProduccion(nombre='Operario de prueba', nombre_clave='operario de prueba')
        job = PuestoProduccion(codigo='G-JOB', nombre='Puesto de prueba')
        db.session.add_all([process, person, job]); db.session.flush()
        db.session.add(RegistroTareoProduccion(ot_id=ids['ot'], proceso_id=process.id, personal_id=person.id, puesto_ejecutado_id=job.id,
            fecha_trabajo=date(2026, 10, 20), horas_trabajadas=Decimal('7'), nota='Corte de piezas',
            jornal_snapshot=Decimal('999'), costo_mano_obra_snapshot=Decimal('888'), activo=True))
        db.session.commit()
    url = '/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20'
    all_rows = client.get(url).get_json()['data']['activities']
    selected_rows = client.get(url + f'&order_id={ids["ot"]}').get_json()['data']['activities']
    assert all_rows == selected_rows and len(all_rows) == 1
    assert all_rows[0]['work'] == 'Corte de piezas' and all_rows[0]['dateBasis'] == 'work'
    assert '999' not in str(all_rows) and '888' not in str(all_rows)
    assert not any('cost' in key or 'jornal' in key or 'horas' in key for key in all_rows[0])


def test_selected_ot_is_not_blocked_by_over_a_thousand_other_inbox_photos(app, client, ids, reporter, migrated_schema):
    from models.photo_inbox import PhotoInbox
    _login(client, reporter)
    with app.app_context():
        other = CatalogoOT(ot='GENERAL-OTHER', cliente='Otro cliente')
        process = ProcesoProduccion(codigo='G-PHOTO', nombre='Armado', orden=2)
        db.session.add_all([other, process]); db.session.flush()
        db.session.add(FotoSeguimientoCaptura(ot_id=ids['ot'], drive_file_id='selected-photo', nombre='Elegida', orden=0,
            fecha_captura=datetime(2026, 10, 20, 15)))
        for index in range(1002):
            selected = index == 1001
            db.session.add(PhotoInbox(token=f'general-photo-{index}', sha256=f'{index:064x}', nombre='Evidencia',
                mime_type='image/jpeg', captura=datetime(2026, 10, 20, 15), origen_captura='MANUAL',
                estado='PUBLICADA', almacenada=True, revisar_pendiente=False,
                ot_id=ids['ot'] if selected else other.item, proceso_id=process.id,
                drive_file_id='selected-photo' if selected else f'other-photo-{index}'))
        db.session.commit()
    response = client.get(f'/api/v1/production/general-reports/source?start=2026-10-20&end=2026-10-20&order_id={ids["ot"]}')
    assert response.status_code == 200, response.get_json()
    assert [(p['imageId'], p['process']) for p in response.get_json()['data']['photos']] == [('selected-photo', 'Armado')]


def test_manual_project_correction_on_another_row_remains_visible(client, ids, reporter):
    _login(client, reporter)
    data = content(ids['ot'])
    data['activities'].append({**data['activities'][0], 'id': 'manual:other', 'project': 'Proyecto corregido por oficina'})
    response = client.post('/api/v1/production/general-reports/generate', json={'report': data})
    assert response.status_code == 200
    assert 'Proyecto: Proyecto corregido por oficina' in response.get_json()['data']['html_report']


@pytest.mark.parametrize('count', [1, 3, 4, 7, 40])
def test_each_ot_keeps_its_dated_processes_above_one_photo_row(app, ids, count):
    with app.app_context():
        data = content(ids['ot'])
        data['activities'] = [dict(id=f'manual:{i}', orderId=ids['ot'], date=day, process=process,
            work=work, status='Revisado', observations='', dateBasis='manual') for i, (day, process, work) in enumerate([
                ('2026-10-19', 'Habilitado', 'Habilitado de planchas'),
                ('2026-10-20', 'Armado', 'Armado de soportes'),
                ('2026-10-21', 'Soldadura', 'Unión de soportes'),
            ])]
        data['photos'] = [dict(id=f'photo:{i}', orderId=ids['ot'], date=data['activities'][i % 3]['date'],
            process=data['activities'][i % 3]['process'], title=f'Toma {i + 1}', description='Descripción conservada', hidden=False)
            for i in range(count)]
        cleaned = validate_general_report(data, preview=True)
        html = build_general_report_html(cleaned, '', preview=True)
    assert html.count('<section class="general-order"') == 1
    assert html.count('<table class="general-work-table">') == 1
    assert html.index('Habilitado de planchas') < html.index('Armado de soportes') < html.index('Unión de soportes')
    gallery = re.search(r'<table class="general-photo-table".*?</table>', html, re.S).group()
    strips = re.findall(r'<tr class="general-photo-strip">(.*?)</tr>', gallery, re.S)
    assert len(strips) == 1 and strips[0].count('data-report-image=') == count
    assert 'Foto 1' in html and f'Foto {count}' in html
    assert html.count('Descripción conservada') == count
    assert '<th>Fecha</th>' in html and '<td>19/10/2026</td>' in html


def test_photo_numbers_follow_each_ot_selection_order_without_cross_ot_references(app, ids):
    with app.app_context():
        other = CatalogoOT(ot='EJEMPLO-OTHER', cliente='Cliente', descripcion='Otro proyecto')
        db.session.add(other); db.session.commit()
        data = content(ids['ot'])
        data['activities'].append({**data['activities'][0], 'id': 'manual:other', 'orderId': other.item})
        data['photos'] = [dict(id='photo:other', orderId=other.item, date='2026-10-20', process='Soldadura', hidden=False),
            dict(id='photo:second', orderId=ids['ot'], date='2026-10-21', process='Armado', hidden=False),
            dict(id='photo:first', orderId=ids['ot'], date='2026-10-20', process='Soldadura', hidden=False)]
        html = build_general_report_html(validate_general_report(data, preview=True), '', preview=True)
    assert html.count('<section class="general-order"') == 2
    blocks = re.findall(r'<section class="general-order".*?(?=</section>\s*(?:<section class="general-order"|<p class="general-prepared"|</article>))', html, re.S)
    own = next(block for block in blocks if 'photo:second' in block)
    assert 'photo:other' not in own and '<small>Foto 2</small>' in own
    assert own.index('data-report-image="photo:second"') < own.index('data-report-image="photo:first"')


@pytest.mark.parametrize('title,expected', [
    ('', 'Informe de avance de producción'),
    ('Informe de producción por período', 'Informe de avance de producción'),
    ('Avance de soportes para el cliente', 'Avance de soportes para el cliente'),
])
def test_progress_title_updates_defaults_and_keeps_custom_titles(app, ids, title, expected):
    with app.app_context():
        data = content(ids['ot']); data['title'] = title
        html = build_general_report_html(validate_general_report(data), '')
    assert f'<h1>{expected}</h1>' in html
    assert 'Trabajos realizados por OT durante el período' in html
    assert 'Resumen y detalle diario por orden de trabajo' not in html
