"""Real PostgreSQL collisions beyond the pre-existing pilot checks."""
import pytest

from conftest import TEST_DATABASE_URL
from db_config import db
from models.alcance_ot import AvanceLote
from models.notificacion import Notificacion
from models.soporte import SoporteReporte, UsuarioRecorrido
from test_postgres_concurrency import PARALLEL, run_together
from test_structure_batches import roles, towers  # noqa: F401

pytestmark = pytest.mark.skipif(not TEST_DATABASE_URL.startswith('postgresql'),
    reason='Requires independent PostgreSQL connections and row locks.')


def test_same_support_request_at_once_replays_one_report(app, ids, migrated_schema):
    payload = {'type': 'DUDA', 'description': 'Consulta concurrente', 'idempotency_key': 'concurrent-support'}
    results = run_together(app, [(ids['users']['viewer'], 'post', '/api/v1/support/reports',
        {'json': payload}) for _ in range(PARALLEL)])
    assert sorted(status for status, _ in results) == [200] * (PARALLEL - 1) + [201]
    assert len({body['data']['id'] for _, body in results}) == 1
    with app.app_context():
        assert SoporteReporte.query.count() == 1
        assert Notificacion.query.filter_by(tipo='SUPPORT_REPORT_CREATED').count() == 1


def test_same_structure_batch_at_once_returns_the_saved_receipt(app, ids, towers):
    payload = {'proceso_id': towers['procesos']['hab'],
        'estructura_ids': [towers['estructuras']['T01']], 'idempotency_key': 'concurrent-structures'}
    path = f"/api/v1/orders/{towers['order']}/structure-progress/batches"
    results = run_together(app, [(ids['users']['editor'], 'post', path,
        {'json': payload}) for _ in range(PARALLEL)])
    assert all(status == 200 for status, _ in results), results
    assert sum(body['lote']['replayed'] for _, body in results) == PARALLEL - 1
    with app.app_context():
        assert AvanceLote.query.count() == 1


def test_finishing_unassigned_tour_at_once_is_idempotent(app, ids, migrated_schema):
    results = run_together(app, [(ids['users']['viewer'], 'post', '/api/v1/onboarding/bienvenida',
        {'json': {'outcome': 'completed'}}) for _ in range(PARALLEL)])
    assert all(status == 200 for status, _ in results)
    with app.app_context():
        assert UsuarioRecorrido.query.count() == 1


def test_notification_foreign_key_failure_rolls_back_business_write(app, login, migrated_schema, monkeypatch):
    from services import notification_service
    monkeypatch.setattr(notification_service, '_recipients', lambda *args, **kwargs: [2**30])
    response = login('viewer').post('/api/v1/support/reports',
        json={'type': 'DUDA', 'description': 'No registrar si falla el destinatario'})
    assert response.status_code == 500
    with app.app_context():
        assert SoporteReporte.query.count() == 0
        assert Notificacion.query.count() == 0
