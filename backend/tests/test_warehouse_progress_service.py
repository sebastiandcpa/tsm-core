from services.warehouse_progress import (
    canonical_warehouse_state,
    warehouse_progress_summary,
    warehouse_work_order_state,
)


def test_warehouse_progress_uses_one_quantity_weighted_contract():
    summary = warehouse_progress_summary([
        {'quantity': 10, 'state': 'En compra'},
        {'quantity': 20, 'state': 'Comprado'},
        {'quantity': 5, 'state': 'No requerido'},
    ])

    assert summary['requirements'] == 3
    assert summary['eligible_quantity'] == 30
    assert summary['advanced_quantity'] == 12.5
    assert summary['progress'] == 41.7
    assert summary['in_progress'] == 2


def test_warehouse_progress_is_zero_safe_and_flags_observations():
    empty = warehouse_progress_summary([])
    observation = warehouse_progress_summary([
        {'quantity': 0, 'state': 'No comprado'},
    ])

    assert empty['progress'] == 0
    assert warehouse_work_order_state(empty) == 'Sin pernería'
    assert observation['progress'] == 0
    assert warehouse_work_order_state(observation) == 'Con observaciones'


def test_warehouse_states_are_case_insensitive_for_historical_rows():
    assert canonical_warehouse_state('PENDIENTE') == 'Pendiente'
    assert canonical_warehouse_state('en almacen') == 'En almacén'
    summary = warehouse_progress_summary([
        {'state': 'EN COMPRA', 'quantity': 4},
        {'state': 'DESPACHADO', 'quantity': 4},
    ])
    assert summary['in_purchase'] == 1
    assert summary['dispatched'] == 1
    assert summary['progress'] == 62.5
