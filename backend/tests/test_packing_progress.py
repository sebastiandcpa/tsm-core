"""Real workbook contracts and exclusive distribution through the authenticated API."""
import base64
from concurrent.futures import ThreadPoolExecutor
from copy import deepcopy
from datetime import date, datetime, timezone
from decimal import Decimal
from io import BytesIO
import uuid
from types import SimpleNamespace

import pytest
from openpyxl import Workbook
from sqlalchemy import text
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.packing_progress import PackingProgress, PackingProgressEvent, PackingSourceFile
from models.produccion import AvanceElementoProceso, ComponenteOT, PackingList, RutaProduccionOT, RutaVersion
from models.usuario import Usuario, RolSistema
from services.packing_progress_service import summarize, STATES
from utils.production_schema import ensure_production_storage_schema
from utils.schema_capabilities import PACKING_PROGRESS_REVISION, reset_schema_capabilities

def grant(app, ids, role='admin', keys=('produccion_oficina',)):
    with app.app_context():
        ensure_production_storage_schema()
        db.session.get(Usuario, ids['users'][role]).roles = [RolSistema.query.filter_by(clave=k).one() for k in keys]
        db.session.commit()


def path(ids):
    return f"/api/v1/production/orders/{ids['ot']}/packing-lists/{ids['packing_list']}/avance"


def command(version=0, action='initialize', **kwargs):
    return dict(expected_version=version, packing_version=1, action=action, date='2026-11-25',
        confirmed=True, retry_key=str(uuid.uuid4()), **kwargs)


def setup(app, ids, login):
    grant(app, ids)
    with app.app_context():
        c = db.session.get(ComponenteOT, ids['component'])
        c.peso_total_kg = Decimal('162')
        db.session.commit()
    return login('admin')


def test_catalog_operational_only_counts_active_lots_and_included_pieces(app, ids, login, migrated_schema):
    session = setup(app, ids, login)
    from services.packing_progress_service import source_rows

    with app.app_context():
        packing = db.session.get(PackingList, ids['packing_list'])
        component = db.session.get(ComponenteOT, ids['component'])
        component.cantidad = 10
        component.operario = 'hab: Ana | sol: Ana, Luis'
        archived = PackingList(ot_id=ids['ot'], nombre='Archivado', archivado=True, orden=packing.orden + 1)
        untouched = PackingList(ot_id=ids['ot'], nombre='Sin registro de avance', orden=packing.orden + 2)
        db.session.add_all([archived, untouched])
        db.session.flush()
        db.session.add_all([
            ComponenteOT(pl_id=archived.id, marca='ARC', cantidad=50),
            ComponenteOT(pl_id=untouched.id, marca='NUE', cantidad=5, operario='Luis'),
        ])
        rows = source_rows(packing)
        target = next(row for row in rows if row['id'] == str(component.id))
        target['counts'].update(pending=2, enabled=2, process=1, ready=2, galvanized=3)
        for row in rows:
            row['included'] = row is target
        db.session.add(PackingProgress(pl_id=packing.id, packing_version=packing.version, rows=rows))
        db.session.commit()

    response = session.get('/api/v1/orders?include=operational')
    assert response.status_code == 200
    operational = next(row['operational'] for row in response.json['data'] if row['id'] == ids['ot'])
    assert operational['lots'] == 2
    assert operational['personnel'] == 2
    assert operational['pieces'] == {'pending': 7, 'fabrication': 3, 'ready': 2, 'galvanized': 3, 'complete': 0}


@pytest.mark.parametrize('second_weight', [None, '1.83'])
def test_excel_import_initializes_progress_and_archives_original(app, ids, login, second_weight):
    grant(app, ids)
    code = '9997'
    rows = [
        {'marca': 'PL-01', 'cantidad': 20, 'peso_unitario_kg': '16.3', 'peso_total_kg': '326.1', 'subcategoria': 'MASTILES'},
        {'marca': 'PL-02', 'cantidad': 44, 'peso_total_kg': second_weight, 'subcategoria': 'EEMM_CERCO'},
        {'marca': 'PE-01', 'descripcion': 'Perno', 'tipo': 'perneria', 'cantidad': 12, 'peso_total_kg': '3.4'},
    ]
    workbook = Workbook()
    sheet = workbook.active
    sheet.title = 'PL'
    sheet.append([f'OT 2026-{code}'])
    sheet.append(['Marca', 'Cantidad', 'Peso total'])
    for row in rows:
        sheet.append([row['marca'], row['cantidad'], row['peso_total_kg']])
    buffer = BytesIO()
    workbook.save(buffer)
    workbook.close()
    original = buffer.getvalue()
    with app.app_context():
        ot = db.session.get(CatalogoOT, ids['ot'])
        ot.ot = f'2026-{code}'
        ot.cliente = ''
        db.session.commit()
    session = login('admin')
    payload = dict(pl_id=ids['packing_list'], expected_version=1, componentes=rows,
        source_file=dict(base64=base64.b64encode(original).decode(), rows=rows),
        import_meta=dict(schema_version=2, archivo=f'Packing List OT 26-{code}.xlsx', hoja='PL', ot_detectadas=[f'2026-{code}'],
                         avance_sin_ruta=True, alcance_fabricacion=dict(base='total', estructuras=10)))
    result = session.post('/api/produccion/importar', json=payload)
    assert result.status_code == 200, result.json
    loaded = session.get(path(ids)).json['data']
    assert loaded['initialized'] is False
    created = session.post(path(ids), json={
        **command(rows=[dict(id=r['id'], included=False) for r in loaded['rows'] if r['perneria']]),
        'packing_version': result.json['version']})
    assert created.status_code == 200, created.json
    data = created.json['data']
    assert data['structures'] == 10
    assert [row['section'] for row in data['rows'] if row['included']] == ['MASTILES', 'EEMM_CERCO']
    expected_weight = 326.1 if second_weight is None else 327.93
    assert (data['summary']['codes'], data['summary']['quantity'], data['summary']['weight']) == (2, 64, expected_weight)
    assert data['summary']['missing_weight_codes'] == (1 if second_weight is None else 0)
    assert data['summary']['states']['pending']['quantity_percent'] == 100
    assert data['summary']['states']['pending']['weight_percent'] == 100
    assert any(r['perneria'] and not r['included'] for r in data['rows'])
    assert data['client'] == ''
    assert Decimal(next(r for r in data['rows'] if r['code'] == 'PL-01')['weight']) == Decimal('326.1')
    second_row = next(r for r in data['rows'] if r['code'] == 'PL-02')
    assert (second_row['quantity'], second_row['included']) == (44, True)
    if second_weight is None:
        assert second_row['weight'] is None
    else:
        assert Decimal(second_row['weight']) == Decimal(second_weight)
    sources = session.get(path(ids).removesuffix('/avance') + '/sources').json['data']
    assert sources[0]['imported_rows'] == rows
    assert sources[0]['scope'] == {'base': 'total', 'estructuras': 10}
    download = session.get(path(ids).removesuffix('/avance') + f"/sources/{sources[0]['id']}")
    assert download.data == original


def test_ot161_quantity_and_weight_are_independent():
    rows=[]
    for state, quantity, weight in [('pending',150,'174'),('process',190,'1325'),('ready',530,'5807')]:
        rows.append(dict(included=True, quantity=quantity, weight=weight, counts={s: quantity if s == state else 0 for s in STATES}))
    total = summarize(rows)
    assert (total['quantity'],total['weight']) == (870,7306)
    for state, qty, weight in [('pending',17.24,2.38),('process',21.84,18.14),('ready',60.92,79.48)]:
        assert round(total['states'][state]['quantity_percent'],2) == qty
        assert round(total['states'][state]['weight_percent'],2) == weight


def test_progress_import_uses_the_sheet_even_with_a_published_route(app, ids, login, monkeypatch):
    from controllers import produccion_controller

    grant(app, ids)
    with app.app_context():
        route = RutaProduccionOT(ot_id=ids['ot'], codigo='SOLO-HISTORIAL', nombre='Ruta anterior', activo=True)
        db.session.add(route)
        db.session.flush()
        db.session.add(RutaVersion(ruta_id=route.id, numero_version=1, estado='PUBLICADA', es_actual=True,
                                  fecha_publicacion=datetime.now(timezone.utc)))
        db.session.commit()
    monkeypatch.setattr(produccion_controller, 'get_schema_capabilities', lambda: SimpleNamespace(
        supports_manual_ot_routes=True, supports_v5_packing_list_revisions=False,
    ))
    session = login('admin')
    result = session.post('/api/produccion/importar', json={
        'pl_id': ids['packing_list'], 'expected_version': 1,
        'componentes': [{'marca': 'MA-20', 'cantidad': 20, 'peso_total_kg': '326.1',
                         'operario': 'Nombre de la hoja anterior', 'hab': 20}],
        'import_meta': {'schema_version': 2, 'avance_sin_ruta': True},
    })
    assert result.status_code == 200, result.json
    with app.app_context():
        row = ComponenteOT.query.filter_by(pl_id=ids['packing_list'], marca='MA-20').one()
        assert (row.ruta_id, row.operario, row.hab_real) == (None, '', None)
        assert AvanceElementoProceso.query.filter_by(componente_id=row.id).count() == 0
        assert RutaProduccionOT.query.filter_by(codigo='SOLO-HISTORIAL').one().activo
    progress = session.get(path(ids)).json['data']
    assert progress['rows'][0]['counts']['pending'] == 20
    assert progress['summary']['weight'] == 326.1


def test_direct_import_creates_the_packing_list_and_initial_progress_atomically(app, ids, login):
    session = setup(app, ids, login)
    with app.app_context():
        db.session.get(CatalogoOT, ids['ot']).ot = '2026-0146'
        db.session.commit()
    workbook = Workbook()
    workbook.active.append(['OT 2026-0146'])
    workbook.active.append(['Marca', 'Cantidad', 'Peso total'])
    workbook.active.append(['MA-01', 2, 32.61])
    original = BytesIO()
    workbook.save(original)
    workbook.close()
    rows = [{'marca': 'MA-01', 'cantidad': 2, 'peso_total_kg': 32.61, 'peso_unitario_kg': 16.3}]
    payload = {
        'ot_id': ids['ot'], 'nombre': 'Mástiles de prueba', 'componentes': rows,
        'import_meta': {'schema_version': 2, 'archivo': 'OT 2026-0146.xlsx', 'hoja': 'Sheet',
                        'ot_detectadas': ['2026-0146'], 'site': 'Taller'},
        'source_file': {'base64': base64.b64encode(original.getvalue()).decode(), 'rows': rows},
    }
    endpoint = '/api/produccion/packing_lists/importar'
    invalid = session.post(endpoint, json={**payload, 'source_file': {'base64': 'AA==', 'rows': rows}})
    assert invalid.status_code == 400, invalid.json
    with app.app_context():
        assert PackingList.query.filter_by(ot_id=ids['ot']).count() == 1
        assert PackingProgress.query.count() == 0
        assert not ComponenteOT.query.filter_by(marca='MA-01').count()

    imported = session.post(endpoint, json=payload)
    assert imported.status_code == 201, imported.json
    assert imported.json['pl']['site'] == 'Taller'
    pl_id = imported.json['pl']['id']
    progress = session.get(path({**ids, 'packing_list': pl_id})).json['data']
    assert progress['initialized'] is True and progress['version'] == 1
    assert progress['rows'][0]['counts']['pending'] == 2
    assert progress['summary']['weight'] == 32.61
    assert progress['history'][0]['observation'] == 'Packing list importado desde Excel.'
    assert session.post(endpoint, json=payload).status_code == 409
    with app.app_context():
        assert PackingList.query.filter_by(ot_id=ids['ot']).count() == 2
        source = PackingSourceFile.query.filter_by(pl_id=pl_id).one()
        assert source.content == original.getvalue() and source.scope is None


def test_production_completion_uses_the_confirmed_packing_lists(app, ids, login):
    session = setup(app, ids, login)
    with app.app_context():
        db.session.execute(text('CREATE TABLE IF NOT EXISTS alembic_version (version_num VARCHAR(32) NOT NULL)'))
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(text('INSERT INTO alembic_version VALUES (:revision)'), {'revision': PACKING_PROGRESS_REVISION})
        other = PackingList(ot_id=ids['ot'], nombre='Segundo alcance', orden=2)
        db.session.add(other)
        db.session.flush()
        component = ComponenteOT(pl_id=other.id, marca='S-2', cantidad=2, tipo='fabricacion', categoria='FABRICACION')
        db.session.add(component)
        db.session.flush()
        other_id, component_id = other.id, component.id
        db.session.commit()
        reset_schema_capabilities()

    lifecycle = f'/api/v1/orders/{ids["ot"]}/lifecycle'
    assert session.post(path(ids), json=command(rows=[dict(id=str(ids['component']), counts=dict(ready=10))])).status_code == 200
    state = session.get(lifecycle).json['data']
    assert not state['ready_to_complete']
    assert 'Segundo alcance' in state['blocking_reason']
    other_path = path({**ids, 'packing_list': other_id})
    assert session.post(other_path, json=command(rows=[dict(id=str(component_id), counts=dict(galvanized=1, process=1))])).status_code == 200
    assert not session.get(lifecycle).json['data']['ready_to_complete']
    for version, origin, target in ((1, 'process', 'ready'), (2, 'ready', 'galvanized')):
        move = {'id': str(component_id), 'from': origin, 'to': target, 'quantity': 1}
        assert session.post(other_path, json=command(version, 'move', move=move)).status_code == 200
    state = session.get(lifecycle).json['data']
    assert state['ready_to_complete'] and state['progress'] == 100
    result = session.post(f'/api/v1/orders/{ids["ot"]}/commands/complete-production',
                          json={'expected_version': state['version']})
    assert result.status_code == 200, result.json


def test_move_atomic_idempotent_history_and_shared_read(app, ids, login):
    session=setup(app,ids,login)
    initial=command(rows=[dict(id=str(ids['component']),counts=dict(process=10))])
    assert session.post(path(ids),json=initial).status_code == 200
    move=command(1,'move',move=dict(id=str(ids['component']),**{'from':'process','to':'ready','quantity':8}))
    saved=session.post(path(ids),json=move)
    assert saved.status_code == 200, saved.json
    data=saved.json['data']
    assert data['summary']['states']['ready']['weight'] == 129.6
    assert data['summary']['states']['process']['weight'] == 32.4
    assert data['history'][0]['before']['rows'][0]['counts']['process'] == 10
    assert data['history'][0]['after']['rows'][0]['counts']['ready'] == 8
    assert data['history'][0]['user'] == 'Admin'
    assert session.post(path(ids),json=move).json['data']['version'] == 2
    assert session.post(path(ids),json={**move,'observation':'Different'}).status_code == 409
    assert session.post(path(ids),json={**move,'retry_key':str(uuid.uuid4())}).status_code == 409
    grant(app,ids,'editor')
    assert login('editor').get(path(ids)).json['data']['version'] == 2
    with app.app_context():
        assert PackingProgressEvent.query.count() == 2
        assert db.session.get(ComponenteOT,ids['component']).sol_real is None


@pytest.mark.parametrize('counts', [dict(ready=-1),dict(ready=1.5),dict(ready=11),dict(ready=True),dict(pending=9,ready=2),dict(parcial=4)])
def test_invalid_distributions_do_not_write(app,ids,login,counts):
    session=setup(app,ids,login)
    result=session.post(path(ids),json=command(rows=[dict(id=str(ids['component']),counts=counts)]))
    assert result.status_code == 400, result.json
    with app.app_context(): assert PackingProgress.query.count() == PackingProgressEvent.query.count() == 0


def test_multiple_rows_rollback_together(app,ids,login):
    session=setup(app,ids,login)
    with app.app_context():
        other=ComponenteOT(pl_id=ids['packing_list'],marca='SECOND',cantidad=3,tipo='fab')
        db.session.add(other); db.session.commit(); other_id=other.id
    assert session.post(path(ids),json=command()).status_code == 200
    result=session.post(path(ids),json=command(1,'save',rows=[dict(id=str(ids['component']),counts=dict(ready=5)),dict(id=str(other_id),counts=dict(ready=4))]))
    assert result.status_code == 400
    assert session.get(path(ids)).json['data']['summary']['states']['ready']['quantity'] == 0


def test_asof_accumulated_and_dates(app,ids,login):
    session=setup(app,ids,login)
    first={**command(),'date':'2026-11-23'}
    assert session.post(path(ids),json=first).status_code == 200
    later=command(1,'save',rows=[dict(id=str(ids['component']),counts=dict(process=5))])
    assert session.post(path(ids),json=later).status_code == 200
    historical=session.get(path(ids)+'?as_of=2026-11-24').json['data']
    assert historical['summary']['states']['pending']['quantity'] == 10
    assert session.get(path(ids)+'?as_of=2026-11-22').json['data']['exists_at_date'] is False
    assert session.post(path(ids),json={**command(2,'save'),'date':'2026-11-24'}).status_code == 409
    assert session.get(path(ids)+'?as_of=bad-date').status_code == 400


def test_reconciliation_never_resets_advanced_pieces(app,ids,login):
    session=setup(app,ids,login)
    grant(app,ids,keys=('administrador_sistema',))  # revisar el alcance es del administrador
    assert session.post(path(ids),json=command(rows=[dict(id=str(ids['component']),counts=dict(ready=8))])).status_code == 200
    with app.app_context():
        c=db.session.get(ComponenteOT,ids['component']); c.cantidad=15; c.peso_total_kg=Decimal('200.5')
        p=db.session.get(PackingList,ids['packing_list']);p.incrementar_version();db.session.commit()
    assert session.get(path(ids)).json['data']['reconciliation']
    assert session.post(path(ids),json={**command(1,'save'),'packing_version':2}).status_code == 409
    result=session.post(path(ids),json={**command(1,'reconcile',observation='Alcance real revisado'),'packing_version':2})
    assert result.status_code == 200,result.json
    row=result.json['data']['rows'][0]
    assert row['counts']['ready'] == 8 and row['counts']['pending'] == 7 and Decimal(row['weight']) == Decimal('200.5')
    with app.app_context():
        db.session.get(ComponenteOT,ids['component']).cantidad=5;db.session.commit()
    assert session.post(path(ids),json={**command(2,'reconcile',observation='Reducción'),'packing_version':2}).status_code == 400
    assert session.get(path(ids)).json['data']['rows'][0]['quantity'] == 15


def test_excel_revision_preserves_component_and_operations(app,ids,login):
    session=setup(app,ids,login)
    grant(app,ids,keys=('administrador_sistema',))  # revisar un lote con avance es del administrador
    with app.app_context():
        db.session.get(ComponenteOT,ids['component']).sol_real=6;db.session.commit()
    assert session.post(path(ids),json=command(rows=[dict(id=str(ids['component']),counts=dict(ready=6))])).status_code == 200
    payload=dict(pl_id=ids['packing_list'],expected_version=1,componentes=[dict(marca='TEST-001',cantidad=12,peso_total_kg=200,categoria='FABRICACION',tipo='fab')],
        import_meta=dict(schema_version=1),reconcile_avance=True,expected_progress_version=1,revision_observation='Dos piezas adicionales',revision_date='2026-11-25',revision_retry_key=str(uuid.uuid4()))
    blocked=session.post('/api/produccion/importar',json={**payload,'reconcile_avance':False})
    assert blocked.status_code == 409
    revised=session.post('/api/produccion/importar',json=payload)
    assert revised.status_code == 200,revised.json
    with app.app_context():
        c=db.session.get(ComponenteOT,ids['component']); assert (c.cantidad,c.sol_real)==(12,6)
    row=session.get(path(ids)).json['data']['rows'][0]
    assert row['counts']['ready']==6 and row['counts']['pending']==6
    assert session.get(path(ids)).json['data']['reconciliation']==[]


def test_permissions_membership_and_export_use_same_calculation(app,ids,login,client):
    assert client.get(path(ids)).status_code == 401
    assert login('viewer').post(path(ids),json=command()).status_code == 403
    session=setup(app,ids,login)
    assert session.post(path(ids),json=command(client='<script>alert(1)</script>',rows=[dict(id=str(ids['component']),counts=dict(ready=8))])).status_code == 200
    assert session.get(path(ids).replace(f"orders/{ids['ot']}", 'orders/999999')).status_code == 404
    data=session.get(path(ids)).json['data']
    report=session.post(path(ids)+'/document',json={})
    assert report.status_code == 200,report.json
    assert report.json['data']['summary'] == data['summary']
    html=report.json['data']['html_report']
    assert '<script>alert(1)</script>' not in html and '&lt;script&gt;' in html
    assert 'data-photo-report-print' in html and '129.60' not in html  # totals, never arbitrary progress credits
    # Formato aprobado TSM-PR-FOR-01: encabezado de control y el avance por código.
    assert 'TSM-PR-FOR-01' in html and 'INFORME DE AVANCE DE PRODUCCIÓN' in html and 'DEPARTAMENTO DE PRODUCCIÓN' in html
    assert '<th class="num">LISTO</th>' in html and '<td class="num">8</td>' in html
    manual=session.post(path(ids)+'/document',json=dict(manual=True)).json['data']['html_report']
    assert 'CONTROL PARA COMPLETAR A MANO' in manual and 'TSM-PR-FOR-01' in manual
    # A mano: los estados en blanco, sin el avance registrado.
    assert '<td class="num is-blank"></td>' in manual and '<td class="num is-blank">8</td>' not in manual
    assert 'Avance general del lote' not in manual
    # Sin firmas al pie; la leyenda de abreviaturas va como cuadro bajo la tabla.
    assert 'Responsable de planta' not in manual and 'Producción oficina' not in manual
    assert '<strong>COMP.</strong><span>Completo / despachado</span>' in manual
    assert login('viewer').post(path(ids)+'/document',json={}).status_code == 403


def test_unknown_weights_and_zero_denominator():
    unknown=dict(included=True,quantity=132,weight=None,counts={s:132 if s=='pending' else 0 for s in STATES})
    total=summarize([unknown])
    assert total['weight'] is None and total['quantity']==132 and total['missing_weight_codes']==1
    assert total['states']['pending']['weight_percent'] is None
    zero={**unknown,'weight':'0'}
    assert summarize([zero])['states']['pending']['weight_percent'] is None


def test_concurrent_saves_only_one_version_wins(app,ids,login):
    session=setup(app,ids,login)
    assert session.post(path(ids),json=command()).status_code == 200
    def write(amount):
        with app.test_client() as c:
            with c.session_transaction() as auth:
                auth['_user_id']=str(ids['users']['admin']);auth['_fresh']=True
            return c.post(path(ids),json=command(1,'save',rows=[dict(id=str(ids['component']),counts=dict(process=amount))])).status_code
    with ThreadPoolExecutor(max_workers=2) as pool: results=list(pool.map(write,[4,8]))
    assert sorted(results)==[200,409]
    assert session.get(path(ids)).json['data']['version']==2


def quantity_path(ids):
    return f"/api/v1/production/orders/{ids['ot']}/packing-lists/{ids['packing_list']}/codes/{ids['component']}/quantity"


def test_admin_reduces_a_code_keeping_its_progress_and_recalculating_weight(app, ids, login):
    session = setup(app, ids, login)
    grant(app, ids, keys=('administrador_sistema',))
    with app.app_context():
        c = db.session.get(ComponenteOT, ids['component'])
        c.cantidad, c.peso_unitario_kg, c.peso_total_kg = 10, Decimal('16.2'), Decimal('162')
        db.session.commit()
    assert session.post(path(ids), json=command(rows=[dict(id=str(ids['component']), counts=dict(ready=4))])).status_code == 200

    # No se puede bajar por debajo de lo que ya tiene avance.
    too_low = session.post(quantity_path(ids), json={'quantity': 3, 'expected_quantity': 10})
    assert too_low.status_code == 409 and 'Puedes bajar hasta 4' in too_low.json['error']['message']

    result = session.post(quantity_path(ids), json={'quantity': 6, 'expected_quantity': 10, 'observation': 'Lote de prueba'})
    assert result.status_code == 200, result.json
    row = result.json['data']['progress']['rows'][0]
    assert row['quantity'] == 6 and row['counts']['ready'] == 4 and row['counts']['pending'] == 2
    assert Decimal(row['weight']) == Decimal('97.2')
    with app.app_context():
        assert db.session.get(ComponenteOT, ids['component']).cantidad == 6

    # Un dato viejo no pisa la corrección.
    stale = session.post(quantity_path(ids), json={'quantity': 5, 'expected_quantity': 10})
    assert stale.status_code == 409


def test_only_the_administrator_corrects_lots(app, ids, login):
    session = setup(app, ids, login)  # Producción Oficina
    assert session.post(path(ids), json=command(rows=[dict(id=str(ids['component']), counts=dict(ready=1))])).status_code == 200
    assert session.post(quantity_path(ids), json={'quantity': 5, 'expected_quantity': 10}).status_code == 403
    removal = session.post(path(ids), json=command(1, 'reconcile', observation='Quitar',
        rows=[dict(id=str(ids['component']), included=False)]))
    assert removal.status_code == 403
    assert session.delete(f"/api/produccion/packing_lists/{ids['packing_list']}").status_code == 403


def test_progress_report_pdf_downloads_the_approved_format(app, ids, login):
    session = setup(app, ids, login)
    url = path(ids) + '/informe.pdf'
    # Sin distribución confirmada no hay informe.
    assert session.get(url).status_code == 409
    assert session.post(path(ids), json=command(rows=[dict(id=str(ids['component']), counts=dict(ready=8))])).status_code == 200
    response = session.get(url)
    assert response.status_code == 200, response.get_data(as_text=True)[:300]
    assert response.mimetype == 'application/pdf'
    assert response.data.startswith(b'%PDF')
    assert 'attachment' in response.headers['Content-Disposition'] and 'Informe_Avance_OT_' in response.headers['Content-Disposition']
    from io import BytesIO
    from pypdf import PdfReader
    text = PdfReader(BytesIO(response.data)).pages[0].extract_text()
    for expected in ('INFORME GENERAL DE AVANCE', 'TSM-PR-FOR-01', 'A. DATOS GENERALES DEL PROYECTO', 'B. AVANCE GENERAL', 'C. AVANCE POR C'):
        assert expected in text
    assert login('viewer').get(url).status_code == 403
