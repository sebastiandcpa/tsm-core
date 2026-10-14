"""Draft review must never change official hours, costs or plant evidence."""
import importlib.util
import io
from pathlib import Path

from PIL import Image
import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations

from db_config import db
from models.labor_sheets import LaborSheet, LaborSheetRevision
from models.produccion import RegistroTareoProduccion
from models.production_labor_intervals import ProductionLaborInterval
from test_production_labor_intervals import plant

BASE = '/api/v1/production/labor/sheets'
DAY = '2026-09-21'


def photo():
    stream = io.BytesIO()
    Image.new('RGB', (32, 32), 'white').save(stream, format='PNG')
    return stream.getvalue()


def upload(client, *, day=DAY, content=None, filename='hoja.png'):
    return client.post(BASE, data={'fecha_trabajo': day,
        'file': (io.BytesIO(photo() if content is None else content), filename)})


def received(client):
    result = upload(client)
    assert result.status_code == 201, result.get_json()
    return result.get_json()['data']


def draft(plant, ids, **changes):
    values = {'personal_id': plant['person'], 'codigo_trabajador': '131',
        'nombre_escrito': 'Genaro Capcha', 'fecha_escrita': DAY, 'filas': [
            {'ot_id': ids['ot'], 'proceso_id': plant['process'], 'hora_inicio': '07:00',
             'hora_fin': '12:00', 'tipo_hora': 'JORNAL'},
            {'ot_id': ids['ot'], 'proceso_id': plant['process'], 'hora_inicio': '13:00',
             'hora_fin': '16:00', 'tipo_hora': 'JORNAL'},
        ]}
    values.update(changes)
    return values


def review(client, sheet, values, **changes):
    return client.patch(f"{BASE}/{sheet['id']}", json={
        'version': sheet['version'], 'motivo': 'Transcripción de la hoja original',
        'borrador': values, **changes})


def test_original_retry_and_selected_day_never_create_accounting(app, client, plant):
    sheet = received(client)
    repeat = upload(client)
    assert repeat.status_code == 200
    assert repeat.get_json()['duplicada'] is True
    assert repeat.get_json()['data']['id'] == sheet['id']
    assert upload(client, day='2026-09-22').status_code == 201
    original = client.get(sheet['original_url'])
    assert original.data == photo()
    assert original.headers['Cache-Control'] == 'private, no-store'
    assert original.mimetype == 'image/png'
    with app.app_context():
        assert LaborSheet.query.count() == 2
        assert LaborSheetRevision.query.count() == 2
        assert RegistroTareoProduccion.query.count() == 0
        assert ProductionLaborInterval.query.count() == 0


def test_review_has_versioned_history_without_hours_or_costs(app, client, plant, ids):
    sheet = received(client)
    response = review(client, sheet, draft(plant, ids))
    assert response.status_code == 200, response.get_json()
    updated = response.get_json()['data']
    assert updated['estado'] == 'BORRADOR'
    assert updated['version'] == 2
    assert updated['observaciones'] == []
    assert updated['borrador']['filas'][0]['horas_trabajadas'] is None
    assert 'costo_mano_obra_snapshot' not in str(updated)
    assert 'jornal_snapshot' not in str(updated)
    stale = review(client, sheet, draft(plant, ids, observaciones='Otra edición'))
    assert stale.status_code == 409
    assert stale.get_json()['error']['code'] == 'SHEET_VERSION_CONFLICT'
    duplicate = upload(client).get_json()['data']
    assert duplicate['version'] == 2
    assert duplicate['borrador'] == updated['borrador']
    history = client.get(f"{BASE}/{sheet['id']}/revisions").get_json()['data']
    assert len(history) == 2
    assert history[1]['antes']['borrador'] == {}
    assert history[1]['despues']['borrador'] == updated['borrador']
    assert history[1]['actor_id'] == ids['users']['editor']
    with app.app_context():
        assert RegistroTareoProduccion.query.count() == 0
        assert ProductionLaborInterval.query.count() == 0


def test_leading_zero_and_unknowns_are_preserved_without_inference(app, client, plant, ids):
    sheet = received(client)
    values = draft(plant, ids, codigo_trabajador='007', fecha_escrita='2026-09-20', filas=[{}])
    response = review(client, sheet, values)
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['estado'] == 'CON_OBSERVACIONES'
    assert data['borrador']['codigo_trabajador'] == '007'
    row = data['borrador']['filas'][0]
    for field in ('proceso_id', 'hora_inicio', 'hora_fin', 'horas_trabajadas', 'tipo_hora'):
        assert row[field] is None
    assert any('código escrito' in issue for issue in data['observaciones'])
    assert any('fecha escrita no coincide' in issue for issue in data['observaciones'])
    assert any('OT y proceso' in issue for issue in data['observaciones'])


def test_lunch_overlap_and_inconsistent_hours_stay_unresolved(client, plant, ids):
    sheet = received(client)
    rows = [
        {'ot_id': ids['ot'], 'proceso_id': plant['process'], 'hora_inicio': '07:00', 'hora_fin': '16:00', 'tipo_hora': 'JORNAL'},
        {'ot_id': ids['ot'], 'proceso_id': plant['process'], 'hora_inicio': '10:00', 'hora_fin': '11:00', 'tipo_hora': 'H.S.'},
        {'hora_inicio': '17:00', 'hora_fin': '18:00', 'horas_trabajadas': '2'},
    ]
    data = review(client, sheet, draft(plant, ids, filas=rows)).get_json()['data']
    assert data['estado'] == 'CON_OBSERVACIONES'
    assert any('descanso' in issue for issue in data['observaciones'])
    assert any('solapa' in issue for issue in data['observaciones'])
    assert any('horas deben coincidir' in issue for issue in data['observaciones'])


@pytest.mark.parametrize('changes', [
    {'codigo_trabajador': 7}, {'costo': '120.00'}, {'filas': [{'costo_hora_snapshot': '10'}]},
    {'filas': [{'fin_dia_siguiente': 'false'}]}, {'filas': [{'horas_trabajadas': 0}]},
])
def test_invalid_or_financial_fields_roll_back(app, client, plant, ids, changes):
    sheet = received(client)
    assert review(client, sheet, draft(plant, ids, **changes)).status_code == 400
    assert review(client, sheet, draft(plant, ids), motivo='').status_code == 400
    with app.app_context():
        assert db.session.get(LaborSheet, sheet['id']).version == 1
        assert LaborSheetRevision.query.count() == 1


def test_missing_photo_invalid_bytes_and_mime_sniffing(client, plant):
    assert client.post(BASE, data={'fecha_trabajo': DAY}).status_code == 400
    assert upload(client, content=b'<svg onload="alert(1)"></svg>').status_code == 400
    assert upload(client, content=b'a' * (8 * 1024 * 1024 + 1)).status_code == 400
    assert upload(client, day='20260921').status_code == 400
    # Neither the file extension nor an uploaded content type is authoritative.
    valid = upload(client, filename='../../hoja.html')
    assert valid.status_code == 201
    assert valid.get_json()['data']['mime_type'] == 'image/png'
    assert '/' not in valid.get_json()['data']['nombre']


def test_permissions_missing_schema_and_pagination(app, client, plant, ids, login, monkeypatch):
    sheet = received(client)
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        db.session.get(Usuario, ids['users']['viewer']).roles = [RolSistema.query.filter_by(clave='gerencia').one()]
        db.session.commit()
    login('viewer')
    assert client.get(BASE + '?fecha=' + DAY).status_code == 200
    assert client.get(sheet['original_url']).status_code == 200
    assert upload(client).status_code == 403
    assert review(client, sheet, {}).status_code == 403
    assert client.get(BASE + '?fecha=' + DAY + '&offset=-1').status_code == 400
    assert client.get(BASE + '?fecha=' + DAY + '&offset=50').get_json()['data']['hojas'] == []
    monkeypatch.setattr('services.labor_sheets.available', lambda: False)
    response = client.get(BASE + '?fecha=' + DAY)
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


def test_migration_is_additive_idempotent_and_guards_originals(tmp_path):
    path = Path(__file__).resolve().parents[1] / 'migrations/versions/20261009_0092_labor_sheets.py'
    spec = importlib.util.spec_from_file_location('sheet_migration', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)
    engine = sa.create_engine('sqlite:///' + (tmp_path / 'sheets.sqlite').as_posix())
    with engine.begin() as connection:
        connection.execute(sa.text('CREATE TABLE usuarios (id INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('CREATE TABLE registros_tareo_produccion (id INTEGER PRIMARY KEY)'))
        connection.execute(sa.text('INSERT INTO registros_tareo_produccion VALUES (42)'))
        module.op = Operations(MigrationContext.configure(connection))
        module.upgrade()
        module.upgrade()
        connection.execute(sa.text("INSERT INTO hojas_tareo (fecha_trabajo,sha256,nombre,mime_type,original,tamano,origen,estado,borrador,version,fecha_creacion,fecha_actualizacion) VALUES ('2026-09-21','hash','hoja.png','image/png',X'01',1,'MES','RECIBIDA','{}',1,CURRENT_TIMESTAMP,CURRENT_TIMESTAMP)"))
        with pytest.raises(RuntimeError, match='historial'):
            module.downgrade()
        connection.execute(sa.text('DELETE FROM hojas_tareo'))
        module.downgrade()
        assert 'hojas_tareo' not in sa.inspect(connection).get_table_names()
        assert connection.execute(sa.text('SELECT id FROM registros_tareo_produccion')).scalar() == 42
    engine.dispose()
