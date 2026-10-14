"""Real workbook parsing, reconciliation and import boundaries on disposable DBs."""
from datetime import date
from decimal import Decimal
from io import BytesIO
import importlib.util
from pathlib import Path
import pytest
import sqlalchemy as sa
from alembic.migration import MigrationContext
from alembic.operations import Operations
from openpyxl import Workbook
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import PersonalProduccion, RegistroTareoProduccion
from models.labor_history import LaborHistoryFile, LaborHistoryBatch, LaborHistoryRow
from models.production_labor_intervals import ProductionLaborInterval
from services.labor_history_excel import inspect_excel
from services.production_labor_service import ProductionLaborError, ProductionLaborService
from test_production_labor_intervals import plant

BASE = '/api/v1/production/labor/history'


def workbook(rows, headers=None):
    book = Workbook()
    sheet = book.active
    sheet.title = 'Tareo 2026'
    sheet.append(headers or ['Fecha', 'Código trabajador', 'OT', 'Horas', 'Costo H.H.'])
    for row in rows:
        sheet.append(row)
    stream = BytesIO()
    book.save(stream)
    return stream.getvalue()


@pytest.fixture()
def ready(app, plant, ids, login):
    login('admin')
    with app.app_context():
        return db.session.get(CatalogoOT, ids['ot']).ot


def upload(client, content, name='base.xlsm'):
    response = client.post(BASE + '/files', data={'file': (BytesIO(content), name)})
    assert response.status_code in (200, 201), response.get_json()
    return response.get_json()['data']


def preview(client, file, **changes):
    body = {'hoja': 'Tareo 2026', 'encabezado': 1, 'columnas': {'fecha': 0, 'codigo': 1, 'ot': 2, 'horas': 3, 'costo': 4}, 'modo_costo': 'IMPORTE', 'moneda': 'PEN', **changes}
    return client.post(f"{BASE}/files/{file['id']}/preview", json=body)


def confirm(client, batch, **changes):
    return client.post(f"{BASE}/batches/{batch['id']}/confirm", json={'version': batch['version'], 'revisado': True, **changes})


def test_annual_hours_and_costs_keep_source_without_official_accounting(app, client, ready):
    content = workbook([[date(2026, 1, 4), '131', ready, 8, 0], [date(2026, 9, 4), '131', ready, '7,5', None]])
    file = upload(client, content)
    batch = preview(client, file).get_json()['data']
    assert batch['resumen']['horas_listas'] == '15.500'
    assert batch['resumen']['listas'] == 2
    assert batch['resumen']['sin_costo'] == 1
    assert batch['filas'][0]['importe'] == '0.00'
    assert batch['filas'][1]['importe'] is None
    assert confirm(client, batch, revisado=False).status_code == 409
    response = confirm(client, batch)
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['data']['estado'] == 'IMPORTADO'
    assert confirm(client, batch).status_code == 200
    assert upload(client, content)['id'] == file['id']
    assert preview(client, file).status_code == 409
    assert client.get(f"{BASE}/files/{file['id']}/original").data == content
    with app.app_context():
        assert LaborHistoryFile.query.count() == 1
        assert LaborHistoryRow.query.filter_by(estado='IMPORTADA').count() == 2
        assert RegistroTareoProduccion.query.count() == ProductionLaborInterval.query.count() == 0


def test_unknowns_formulas_and_duplicates_remain_visible(client, ready):
    file = upload(client, workbook([
        ['04/01/2026', '131', ready, 8, 80], ['04/01/2026', '131', ready, 8, 80],
        ['05/01/2026', '007', ready, 5, 50], ['06/01/2026', '131', ready, '=2+3', '#N/A'],
        ['07/01/2026', '131', ready, 4, 40],
    ]))
    batch = preview(client, file).get_json()['data']
    assert batch['resumen']['listas'] == 1
    assert batch['resumen']['pendientes'] == 4
    assert batch['filas'][2]['origen']['codigo'] == '007'
    assert 'fórmula' in str(batch['filas'][3]['pendientes'])
    imported = confirm(client, batch).get_json()['data']
    assert imported['resumen']['horas_listas'] == '4.000'
    pending = client.get(f"{BASE}/batches/{batch['id']}?pending=1").get_json()['data']
    assert pending['total'] == 4
    assert all(r['estado'] == 'PENDIENTE' for r in pending['filas'])


def test_numeric_zero_padding_and_inactive_worker(app, client, ready, plant):
    with app.app_context():
        person = db.session.get(PersonalProduccion, plant['person'])
        person.codigo_trabajador, person.activo = '007', False
        db.session.commit()
    book = Workbook()
    sheet = book.active; sheet.title = 'Tareo 2026'
    sheet.append(['Fecha', 'Código', 'OT', 'Horas', 'Costo'])
    sheet.append([date(2026, 1, 8), 7, ready, 8, 80])
    sheet['B2'].number_format = '000'
    stream = BytesIO(); book.save(stream)
    batch = preview(client, upload(client, stream.getvalue())).get_json()['data']
    assert batch['resumen']['listas'] == 1
    assert batch['filas'][0]['origen']['codigo'] == '007'
    assert 'inactivo' in str(batch['filas'][0]['advertencias'])
    assert confirm(client, batch).status_code == 200


def test_cost_semantics_must_be_confirmed_and_rates_use_source(client, ready):
    file = upload(client, workbook([['08/01/2026', '131', ready, 8, 12]]))
    unconfirmed = preview(client, file, modo_costo='SIN_CONFIRMAR').get_json()['data']
    assert unconfirmed['resumen']['listas'] == 0
    assert confirm(client, unconfirmed).status_code == 400
    assert preview(client, file, version=999).status_code == 409
    batch = preview(client, file, modo_costo='TARIFA', version=unconfirmed['version']).get_json()['data']
    assert batch['resumen']['importe_listo'] == '96.00'
    assert batch['version'] > unconfirmed['version']
    assert confirm(client, unconfirmed).status_code == 409
    assert confirm(client, batch).status_code == 200


def test_cross_file_and_daily_coincidences_are_never_silently_merged(app, client, ready, plant, ids):
    first = upload(client, workbook([['08/01/2026', '131', ready, 8, 80]]))
    batch = preview(client, first).get_json()['data']
    assert confirm(client, batch).status_code == 200
    second = upload(client, workbook([['08/01/2026', '131', ready, 8, 80], ['09/01/2026', '131', ready, 4, 40]]))
    batch = preview(client, second).get_json()['data']
    assert batch['resumen']['listas'] == 1
    assert 'duplicado' in str(batch['filas'][0]['pendientes'])
    with app.app_context():
        ProductionLaborService.create({'personal_id': plant['person'], 'ot_id': ids['ot'], 'proceso_id': plant['process'], 'fecha_trabajo': '2026-01-09', 'horas_trabajadas': '4'}, actor_id=ids['users']['admin'])
        db.session.commit()
    assert confirm(client, batch).status_code == 409
    reviewed = preview(client, second, version=batch['version']).get_json()['data']
    assert reviewed['resumen']['listas'] == 0
    assert 'tareo diario' in str(reviewed['filas'][1]['pendientes'])


def test_cost_permissions_cover_list_original_and_mutations(client, ready, login):
    file = upload(client, workbook([['08/01/2026', '131', ready, 8, 80]]))
    login('editor')
    for suffix in ('/files', f"/files/{file['id']}", f"/files/{file['id']}/original"):
        assert client.get(BASE + suffix).status_code == 403
    assert preview(client, file).status_code == 403


@pytest.mark.parametrize('content', [b'', b'not an excel', b'PK broken'])
def test_invalid_workbooks_are_actionable(content):
    with pytest.raises(ProductionLaborError):
        inspect_excel(content)


def test_migration_is_additive_idempotent_and_refuses_source_loss(app):
    path = Path(__file__).parents[1] / 'migrations/versions/20261009_0093_labor_history.py'
    spec = importlib.util.spec_from_file_location('history_migration', path)
    migration = importlib.util.module_from_spec(spec); spec.loader.exec_module(migration)
    with app.app_context(), db.engine.begin() as connection:
        for model in (LaborHistoryRow, LaborHistoryBatch, LaborHistoryFile):
            model.__table__.drop(connection)
        with Operations.context(MigrationContext.configure(connection)):
            migration.upgrade(); migration.upgrade()
            tables = sa.inspect(connection).get_table_names()
            assert 'filas_historico_tareo' in tables
            connection.execute(LaborHistoryFile.__table__.insert().values(
                sha256='hash', nombre='test.xlsm', original=b'\x00',
                tamano=1, hojas=[],
            ))
            with pytest.raises(RuntimeError):
                migration.downgrade()
