from types import SimpleNamespace

import pytest

from services.production_metrics import PROCESS_DEFINITIONS
from services.production_progress import (
    component_progress_integrity,
    component_production_progress,
    component_weight_kg,
    production_progress_summaries,
    production_progress_summary,
    production_progress_summary_from_components,
)


def _object(**values):
    return SimpleNamespace(**values)


def _process(code, default_weight):
    return _object(codigo=code, peso_default=default_weight)


def _row(process, completed, *, applies=True):
    return _object(
        proceso=process,
        cantidad_completada=completed,
        aplica=applies,
    )


def _component(**overrides):
    values = {
        'cantidad': 10,
        'categoria': 'FABRICACION',
        'peso_total_kg': None,
        'peso_unitario_kg': None,
        'ruta': None,
        'avances_proceso': [],
    }
    values.update({field: -1 for _, _, field, _, _ in PROCESS_DEFINITIONS})
    values.update(overrides)
    return _object(**values)


def _work_order(**overrides):
    active = {code: False for code, *_ in PROCESS_DEFINITIONS}
    weights = {code: 0 for code, *_ in PROCESS_DEFINITIONS}
    values = {
        'item': 1,
        'ot': '2026-TEST',
        'active_processes': active,
        'process_weights': weights,
        'packing_lists': [],
    }
    values.update(overrides)
    return _object(**values)


def test_normalized_progress_prefers_route_weights_and_excludes_dispatch():
    habilitado = _process('hab', 10)
    armado = _process('arm', 70)
    despacho = _process('des', 20)
    route = _object(procesos=[
        _object(proceso=habilitado, peso=30),
        _object(proceso=armado, peso=None),
        _object(proceso=despacho, peso=100),
    ])
    component = _component(
        ruta=route,
        avances_proceso=[
            _row(habilitado, 5),
            _row(armado, 10),
            _row(despacho, 10),
        ],
    )

    assert component_production_progress(component) == pytest.approx(85.0)


def test_weighted_route_example_contributes_exactly_45_percent():
    habilitado = _process('hab', 0)
    armado = _process('arm', 0)
    soldadura = _process('sol', 0)
    route = _object(procesos=[
        _object(proceso=habilitado, peso=20),
        _object(proceso=armado, peso=30),
        _object(proceso=soldadura, peso=50),
    ])
    component = _component(
        ruta=route,
        avances_proceso=[
            _row(habilitado, 10),
            _row(armado, 5),
            _row(soldadura, 2),
        ],
    )

    assert component_production_progress(component) == 45.0


def test_normalized_rows_have_priority_and_ratios_are_clamped():
    habilitado = _process('hab', 50)
    armado = _process('arm', 50)
    work_order = _work_order(
        active_processes={
            code: code == 'hab' for code, *_ in PROCESS_DEFINITIONS
        },
        process_weights={
            code: (100 if code == 'hab' else 0)
            for code, *_ in PROCESS_DEFINITIONS
        },
    )
    component = _component(
        hab_real=10,
        avances_proceso=[
            _row(habilitado, 20),
            _row(armado, -5),
        ],
    )

    assert component_production_progress(component, work_order) == 50.0

    component.avances_proceso = [_row(habilitado, None)]
    assert component_production_progress(component, work_order) == 0.0


def test_legacy_fallback_runs_only_without_an_applicable_normalized_row():
    habilitado = _process('hab', 100)
    work_order = _work_order(
        active_processes={
            code: code == 'hab' for code, *_ in PROCESS_DEFINITIONS
        },
        process_weights={
            code: (100 if code == 'hab' else 0)
            for code, *_ in PROCESS_DEFINITIONS
        },
    )
    component = _component(
        hab_real=5,
        avances_proceso=[_row(habilitado, 10, applies=False)],
    )

    assert component_production_progress(component, work_order) == 50.0

    component.avances_proceso = [_row(habilitado, None)]
    assert component_production_progress(component, work_order) == 0.0


def test_missing_legacy_value_remains_pending_but_explicit_na_is_excluded():
    work_order = _work_order(
        active_processes={
            code: code in {'hab', 'arm'} for code, *_ in PROCESS_DEFINITIONS
        },
        process_weights={
            code: {'hab': 20, 'arm': 80}.get(code, 0)
            for code, *_ in PROCESS_DEFINITIONS
        },
    )
    component = _component(hab_real=10, arm_real=None)

    assert component_production_progress(component, work_order) == 20.0

    component.arm_real = -1
    assert component_production_progress(component, work_order) == 100.0


def test_missing_normalized_route_step_stays_in_denominator_and_is_reported():
    habilitado = _process('hab', 20)
    armado = _process('arm', 80)
    route = _object(procesos=[
        _object(proceso=habilitado, peso=20),
        _object(proceso=armado, peso=80),
    ])
    component = _component(
        ruta=route,
        avances_proceso=[_row(habilitado, 10)],
    )

    assert component_production_progress(component) == 20.0
    assert component_progress_integrity(component) == {
        'mode': 'NORMALIZED',
        'calculable': True,
        'missing_route': False,
        'expected_processes': ['hab', 'arm'],
        'missing_processes': ['arm'],
    }


@pytest.mark.parametrize(
    ('component', 'expected'),
    [
        (_component(peso_total_kg=15, peso_unitario_kg=99), 15.0),
        (_component(cantidad=3, peso_total_kg=0, peso_unitario_kg=2), 6.0),
        (_component(cantidad=3, peso_total_kg=None, peso_unitario_kg=None), None),
        (_component(cantidad=0, peso_total_kg=0, peso_unitario_kg=2), None),
        (_component(cantidad=-3, peso_total_kg=0, peso_unitario_kg=-2), None),
    ],
)
def test_component_weight_uses_only_documented_sources(component, expected):
    assert component_weight_kg(component) == expected


def test_ot_summary_combines_packing_lists_by_kg_and_counts_missing_weight():
    habilitado = _process('hab', 100)
    half = _component(
        peso_total_kg=100,
        avances_proceso=[_row(habilitado, 5)],
    )
    complete = _component(
        cantidad=2,
        peso_total_kg=0,
        peso_unitario_kg=10,
        avances_proceso=[_row(habilitado, 2)],
    )
    unweighted = _component(avances_proceso=[_row(habilitado, 10)])
    supply = _component(
        categoria='PERNERIA',
        avances_proceso=[_row(habilitado, 10)],
    )
    archived_component = _component(
        peso_total_kg=500,
        avances_proceso=[_row(habilitado, 10)],
    )
    work_order = _work_order(packing_lists=[
        _object(archivado=False, componentes=[half, unweighted, supply]),
        _object(archivado=False, componentes=[complete]),
        _object(archivado=True, componentes=[archived_component]),
    ])

    summary = production_progress_summary(work_order)

    assert summary == pytest.approx({
        'progress': 70 / 120 * 100,
        'total_weight_kg': 120,
        'advanced_weight_kg': 70,
        'unweighted_components': 1,
    })


def test_flattened_and_batch_helpers_reuse_loaded_entities_without_queries():
    habilitado = _process('hab', 100)
    component = _component(
        peso_total_kg=25,
        avances_proceso=[_row(habilitado, 4)],
    )
    first = _work_order(item=7)
    second = _work_order(
        item=8,
        packing_lists=[_object(archivado=False, componentes=[component])],
    )

    flattened = production_progress_summary_from_components(
        first,
        [component],
    )
    batch = production_progress_summaries([first, second])

    assert flattened['progress'] == 40.0
    assert flattened['advanced_weight_kg'] == 10.0
    assert batch[7]['progress'] == 0.0
    assert batch[8] == flattened


def test_zero_weight_summary_is_safe_and_does_not_invent_kg():
    work_order = _work_order(packing_lists=[
        _object(
            archivado=False,
            componentes=[_component(peso_total_kg=0, peso_unitario_kg=0)],
        ),
    ])

    assert production_progress_summary(work_order) == {
        'progress': 0.0,
        'total_weight_kg': 0.0,
        'advanced_weight_kg': 0.0,
        'unweighted_components': 1,
    }
