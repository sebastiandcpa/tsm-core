"""Dos personas a la vez, de verdad: conexiones independientes en PostgreSQL.

Las pruebas de reintento y de versión vieja del resto de la suite son
secuenciales, y SQLite no reproduce los bloqueos de fila. Aquí varias
peticiones salen juntas —cada una con su cliente, su contexto de aplicación y
su conexión— y se comprueban los invariantes: nada se duplica, nada se pierde y
el ciclo de vida se respeta.

Orden de bloqueos que estas pruebas sostienen (docs/operations/CONCURRENCY.md):
persona → foto → OT (por id) → filas hijas. Sólo corren contra PostgreSQL.
"""

import threading
import uuid
from decimal import Decimal

import pytest

from conftest import TEST_DATABASE_URL
from db_config import db
from test_photo_inbox import storage  # noqa: F401
from test_production_labor_intervals import plant  # noqa: F401

pytestmark = pytest.mark.skipif(
    not TEST_DATABASE_URL.startswith('postgresql'),
    reason='Los bloqueos de fila sólo existen en PostgreSQL.',
)

PARALLEL = 6


def run_together(app, calls):
    """Lanza ``calls`` [(user_id, método, ruta, kwargs)] a la vez."""
    barrier = threading.Barrier(len(calls))
    results = [None] * len(calls)

    def worker(index, user_id, method, path, kwargs):
        client = app.test_client()
        with client.session_transaction() as session:
            session['_user_id'] = str(user_id)
            session['_fresh'] = True
        barrier.wait(timeout=30)
        try:
            response = getattr(client, method)(path, **kwargs)
            results[index] = (response.status_code, response.get_json(silent=True))
        except Exception as error:  # el invariante falla, no el arnés
            results[index] = (599, {'exception': repr(error)})

    threads = [
        threading.Thread(target=worker, args=(index, *call))
        for index, call in enumerate(calls)
    ]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=120)
    assert all(result is not None for result in results), results
    # Ningún choque termina en 500: ni deadlock ni excepción sin traducir.
    assert all(status < 500 for status, _ in results), results
    return results


# --- requerimientos -------------------------------------------------------------

def test_requerimiento_editado_a_la_vez_guarda_una_sola_version(app, client, ids, login):
    session = login('admin')
    created = session.post('/api/v1/requirements', json={
        'numero': 'REQ-CONC', 'fecha': '2026-09-10', 'tipo': 'SERVICIO',
        'detalles': [{'nombre': 'Galvanizado'}],
    }).get_json()['data']
    base = [{'id': created['detalles'][0]['id'], 'nombre': 'Galvanizado'}]

    results = run_together(app, [
        (ids['users']['admin'], 'put', f"/api/v1/requirements/{created['id']}", {'json': {
            'expected_version': created['version'],
            'detalles': [*base, {'nombre': f'Servicio {index}'}],
        }})
        for index in range(PARALLEL)
    ])

    statuses = sorted(status for status, _ in results)
    assert statuses == [200] + [409] * (PARALLEL - 1)
    final = session.get(f"/api/v1/requirements/{created['id']}").get_json()['data']
    assert len(final['detalles']) == 2
    assert final['detalles'][0]['nombre'] == 'Galvanizado'


# --- tareo ------------------------------------------------------------------------

def test_tramos_solapados_a_la_vez_no_duplican_horas(app, client, ids, plant):
    from services.production_labor_service import labor_metrics
    from test_production_labor_intervals import BASE, payload

    results = run_together(app, [
        (ids['users']['editor'], 'post', BASE + '/intervals', {'json': payload(plant, ids)})
        for _ in range(PARALLEL)
    ])

    created = [body for status, body in results if status == 201]
    assert len(created) == 1, results
    assert all(status in (409, 422) for status, _ in results if status != 201), results
    with app.app_context():
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('2.000')


def test_el_mismo_envio_repetido_a_la_vez_es_un_solo_tramo(app, client, ids, plant):
    from models.production_labor_intervals import ProductionLaborInterval
    from test_production_labor_intervals import BASE, payload

    values = payload(plant, ids, idempotency_key=uuid.uuid4().hex)
    results = run_together(app, [
        (ids['users']['editor'], 'post', BASE + '/intervals', {'json': values})
        for _ in range(PARALLEL)
    ])

    created_ids = {body['data']['id'] for status, body in results if status == 201}
    assert len(created_ids) == 1, results
    with app.app_context():
        assert ProductionLaborInterval.query.filter_by(activo=True).count() == 1


def test_cerrar_la_ot_mientras_se_registran_horas(app, client, ids, plant):
    """Ninguna hora entra en una OT ya cerrada, gane quien gane el bloqueo."""
    from models.catalogo_ot import CatalogoOT
    from models.produccion import RegistroTareoProduccion as Registro
    from models.usuario import RolSistema, Usuario
    from services.production_lifecycle import lifecycle_row
    from test_production_labor_intervals import BASE, payload

    with app.app_context():
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        lifecycle_row(ids['ot'], create=True).estado_operacional = 'COMPLETADA'
        version = int(db.session.get(CatalogoOT, ids['ot']).version or 1)
        db.session.commit()

    calls = [(ids['users']['admin'], 'post', f"/api/v1/orders/{ids['ot']}/commands/close",
              {'json': {'expected_version': version}})]
    calls += [
        (ids['users']['editor'], 'post', BASE + '/daily', {'json': payload(
            plant, ids, hora_inicio=f'{8 + index:02d}:00', hora_fin=f'{9 + index:02d}:00',
            horas_trabajadas='1.000',
        )})
        for index in range(PARALLEL - 1)
    ]
    results = run_together(app, calls)

    assert results[0][0] == 200, results[0]
    with app.app_context():
        closed_at = lifecycle_row(ids['ot']).fecha_cierre
        records = Registro.query.filter_by(ot_id=ids['ot'], activo=True).all()
        assert all(record.fecha_creacion <= closed_at for record in records)
        assert len(records) == sum(status == 201 for status, _ in results[1:])
    for status, body in results[1:]:
        assert status in (201, 409, 422), body
        if status != 201:
            assert 'estado actual' in body['error']['message']


# --- planeamiento (OT con versión) --------------------------------------------------


def test_transfer_waiting_for_source_order_lock_respects_new_closure(app, ids, monkeypatch, migrated_schema):
    """La sesión leyó la OT abierta, pero otra conexión la cierra antes del lock."""
    from sqlalchemy import text
    from models.produccion import RegistroTareoProduccion
    from services.production_labor_service import ProductionLaborService as Labor
    from services.production_lifecycle import lifecycle_row
    from test_tareo_diario import _plant_setup, _values

    plant = _plant_setup(app)
    with app.app_context():
        record = Labor.create(_values(plant, ids['ot']), actor_id=ids['users']['editor'])
        lifecycle_row(ids['ot'], create=True)
        db.session.commit()
        record_id = record.id
        connection = db.engine.connect()
    transaction = connection.begin()
    connection.execute(text('SELECT item FROM catalogo_ot WHERE item = :id FOR UPDATE'), {'id': ids['ot']})
    connection.execute(text("UPDATE ot_ciclo_vida SET estado_operacional = 'CERRADA' WHERE ot_id = :id"), {'id': ids['ot']})
    waiting = threading.Event()
    original = Labor._order

    def observed_lock(order_id, *, writable=False):
        if writable and order_id == ids['ot']:
            waiting.set()
        return original(order_id, writable=writable)

    monkeypatch.setattr(Labor, '_order', staticmethod(observed_lock))
    results = []
    def transfer():
        client = app.test_client()
        with client.session_transaction() as session:
            session['_user_id'] = str(ids['users']['editor'])
            session['_fresh'] = True
        response = client.patch(f'/api/v1/production/labor/{record_id}',
            json={'ot_id': None, 'centro_costo': 'CCO-002'})
        results.append((response.status_code, response.get_json()))
    worker = threading.Thread(target=transfer)
    try:
        worker.start()
        assert waiting.wait(timeout=30), 'La transferencia no llegó al bloqueo de origen.'
        transaction.commit()
        worker.join(timeout=30)
        assert not worker.is_alive()
        assert results[0][0] == 409, results
        assert 'estado actual' in results[0][1]['error']['message']
    finally:
        if transaction.is_active:
            transaction.rollback()
        connection.close()
        worker.join(timeout=30)
    with app.app_context():
        saved = db.session.get(RegistroTareoProduccion, record_id)
        assert saved.ot_id == ids['ot'] and saved.centro_costo is None


def test_legacy_packing_edits_at_once_keep_one_version(app, ids, migrated_schema):
    from models.produccion import PackingList
    from utils.production_schema import ensure_production_storage_schema
    with app.app_context():
        ensure_production_storage_schema()
        db.session.commit()
    results = run_together(app, [
        (ids['users']['admin'], 'put', f"/api/produccion/packing_lists/{ids['packing_list']}",
         {'json': {'nombre': f'Concurrent {index}', 'estructura_ids': [], 'expected_version': 1}})
        for index in range(PARALLEL)
    ])
    assert sorted(status for status, _ in results) == [200] + [409] * (PARALLEL - 1), results
    with app.app_context():
        assert db.session.get(PackingList, ids['packing_list']).version == 2

def test_dos_planificadores_a_la_vez_no_se_pisan(app, client, ids, login, migrated_schema):
    from models.catalogo_ot import CatalogoOT
    from models.usuario import RolSistema, Usuario
    from utils.production_schema import ensure_production_storage_schema

    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        version = int(db.session.get(CatalogoOT, ids['ot']).version or 1)
        db.session.commit()

    results = run_together(app, [
        (ids['users']['admin'], 'put', f"/api/v1/planning/orders/{ids['ot']}", {'json': {
            'expected_version': version, 'prioridad_nivel': 20 if index % 2 else 40,
            'plan_inicio_fabricacion': f'2026-10-{10 + index:02d}',
            'plan_termino_fabricacion': '2026-10-30', 'plan_despacho': '2026-11-02',
            'motivo': f'Planificador {index}',
        }})
        for index in range(PARALLEL)
    ])

    statuses = sorted(status for status, _ in results)
    assert statuses.count(200) == 1, results
    assert all(status == 409 for status in statuses if status != 200), results
    with app.app_context():
        assert int(db.session.get(CatalogoOT, ids['ot']).version) == version + 1


# --- fotografías ------------------------------------------------------------------

def test_publicar_la_misma_foto_a_la_vez_la_publica_una_vez(app, client, ids, plant, storage):
    from models.produccion import FotoSeguimientoOrigen
    from test_photo_inbox import INBOX, upload
    from test_production_labor_intervals import create, payload

    photo = upload(client, plant['person'])
    create(client, payload(plant, ids))
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 1

    results = run_together(app, [
        (ids['users']['editor'], 'post', INBOX + f"/{photo['id']}/retry", {'json': {}})
        for _ in range(PARALLEL)
    ])

    assert all(status == 200 for status, _ in results), results
    with app.app_context():
        assert FotoSeguimientoOrigen.query.count() == 1
    assert len(storage.files) == 1
