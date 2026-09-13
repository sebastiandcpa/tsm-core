"""Contrato operativo del módulo de Planeamiento."""

from datetime import date
import importlib.util
from pathlib import Path

import pytest

from db_config import db
from models.catalogo_ot import OTPlanProceso, PrioridadNivel
from models.produccion import (
    ComponenteOT, ProcesoProduccion, RutaProceso, RutaProduccion,
)
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def planner(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        for level, label, tone in ((20, 'Alta', 'high'), (40, 'Normal', 'normal')):
            if db.session.get(PrioridadNivel, level) is None:
                db.session.add(PrioridadNivel(nivel=level, etiqueta=label, tono=tone))
        db.session.commit()
    return ids['users']['admin']


@pytest.fixture()
def routed_process(app, ids, planner):
    with app.app_context():
        process = ProcesoProduccion.query.filter_by(codigo='plan-test').first()
        if process is None:
            process = ProcesoProduccion(
                codigo='plan-test', nombre='Proceso de prueba', orden=10,
            )
            db.session.add(process)
            db.session.flush()
        route = RutaProduccion(codigo='RT-PLAN', nombre='Ruta de planeamiento')
        db.session.add(route)
        db.session.flush()
        db.session.add(RutaProceso(
            ruta_id=route.id, proceso_id=process.id, orden=10,
        ))
        component = db.session.get(ComponenteOT, ids['component'])
        component.ruta_id = route.id
        component.peso_total_kg = 70
        db.session.commit()
        return process.id


def test_planning_board_requires_its_schema(client, login, planner):
    response = login('admin').get('/api/v1/planning/orders')
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


def test_planning_board_is_guarded_by_planning_permission(
    client, login, migrated_schema,
):
    assert login('viewer').get('/api/v1/planning/orders').status_code == 403


def test_planning_board_returns_order_page_metadata(
    client, login, planner, migrated_schema,
):
    response = login('admin').get('/api/v1/planning/orders?page=1&page_size=1')

    assert response.status_code == 200, response.get_data(as_text=True)
    meta = response.get_json()['data']['meta']
    assert meta == {
        'page': 1,
        'page_size': 1,
        'total': 1,
        'total_pages': 1,
    }


def test_planner_can_save_dates_priority_and_get_a_version_conflict(
    app, client, login, ids, planner, routed_process, migrated_schema,
):
    session = login('admin')
    detail = session.get(f"/api/v1/planning/orders/{ids['ot']}")
    assert detail.status_code == 200
    version = detail.get_json()['data']['version']

    response = session.put(f"/api/v1/planning/orders/{ids['ot']}", json={
        'expected_version': version,
        'plan_inicio_fabricacion': '2026-09-14',
        'plan_termino_fabricacion': '2026-09-25',
        'plan_despacho': '2026-09-28',
        'prioridad_nivel': 20,
        'motivo': 'Atención contractual',
    })
    assert response.status_code == 200, response.get_data(as_text=True)
    saved = response.get_json()['data']
    assert saved['plan']['plan_inicio_fabricacion'] == '2026-09-14'
    assert saved['plan']['prioridad_nivel'] == 20
    assert saved['version'] == version + 1

    conflict = session.put(f"/api/v1/planning/orders/{ids['ot']}", json={
        'expected_version': version,
        'plan_inicio_fabricacion': '2026-09-15',
        'plan_termino_fabricacion': '2026-09-25',
        'plan_despacho': '2026-09-28',
        'prioridad_nivel': 20,
    })
    assert conflict.status_code == 409
    assert conflict.get_json()['error']['current_version'] == version + 1


def test_reprogramming_requires_a_reason(
    client, login, ids, planner, routed_process, migrated_schema,
):
    session = login('admin')
    version = session.get(
        f"/api/v1/planning/orders/{ids['ot']}"
    ).get_json()['data']['version']
    response = session.post(
        f"/api/v1/planning/orders/{ids['ot']}/reprogram",
        json={
            'expected_version': version,
            'comp_termino_vigente': '2026-10-02',
            'motivo': '',
        },
    )
    assert response.status_code == 422
    assert response.get_json()['error']['code'] == 'PLANNING_REASON_REQUIRED'


def test_process_plan_feeds_weekly_load(
    client, login, ids, planner, routed_process, migrated_schema,
):
    session = login('admin')
    version = session.get(
        f"/api/v1/planning/orders/{ids['ot']}"
    ).get_json()['data']['version']
    saved = session.put(
        f"/api/v1/planning/orders/{ids['ot']}/processes",
        json={
            'expected_version': version,
            'items': [{
                'process_id': routed_process,
                'plan_inicio': '2026-09-14',
                'plan_fin': '2026-09-20',
                'kg_planificados': None,
            }],
        },
    )
    assert saved.status_code == 200, saved.get_data(as_text=True)

    load = session.get(
        '/api/v1/planning/load?from=2026-09-14&to=2026-09-20'
    )
    assert load.status_code == 200, load.get_data(as_text=True)
    data = load.get_json()['data']
    assert data['total_kg'] == 70.0
    assert data['periods'][0]['total_kg'] == 70.0
    assert data['processes'][0]['id'] == routed_process

    with client.application.app_context():
        row = OTPlanProceso.query.filter_by(
            ot_id=ids['ot'], proceso_id=routed_process,
        ).one()
        assert row.plan_inicio == date(2026, 9, 14)


def test_planning_access_migration_follows_the_current_head():
    path = (
        Path(__file__).resolve().parent.parent / 'migrations' / 'versions'
        / '20260913_0046_planning_module_access.py'
    )
    spec = importlib.util.spec_from_file_location('planning_access_0046', path)
    migration = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(migration)
    assert migration.revision == '20260913_0046'
    assert migration.down_revision == '20260913_0045'
    assert {key for key, _name in migration.PERMISSIONS} == {
        'planning.view', 'planning.edit', 'planning.schedule.edit',
    }
