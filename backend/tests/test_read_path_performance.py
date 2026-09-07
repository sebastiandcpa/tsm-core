"""Bounds that keep the Orders read paths from regressing into N+1 again.

Profiling the real migrated dataset (204 OTs, 694 components, 5850 progress
rows) against revision 20260905_0027 showed one page of Orders issuing 917 SQL
statements and one OT Workspace issuing 1528, almost all of them a single-row
lookup repeated once per component.  On a managed PostgreSQL server at ~30 ms
per round trip that is the difference between half a second and half a minute.

These tests do not measure time - that would be flaky.  They assert what
actually caused it: the number of statements must not grow with the number of
components, and ordinary reads must never touch Google Drive.
"""

import pytest
from sqlalchemy import event

from db_config import db
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, ProcesoProduccion,
)
from models.catalogo_ot import CatalogoOT
from datetime import date
from decimal import Decimal


@pytest.fixture()
def statements(app):
    """Collect every SQL statement issued while the block runs."""
    recorded = []
    with app.app_context():
        engine = db.engine

    def _record(conn, cursor, statement, parameters, context, executemany):
        recorded.append(statement)

    class Recorder:
        def __enter__(self):
            recorded.clear()
            event.listen(engine, 'before_cursor_execute', _record)
            return recorded

        def __exit__(self, *_exception):
            event.remove(engine, 'before_cursor_execute', _record)
            return False

    return Recorder()


def _seed_components(app, ids, *, count):
    """Add ``count`` fabrication components with normalized progress rows."""
    with app.app_context():
        process = ProcesoProduccion.query.filter_by(codigo='perfhab').one_or_none()
        if process is None:
            process = ProcesoProduccion(
                codigo='perfhab', nombre='Habilitado', orden=40,
                peso_default=Decimal('10'), controla_cantidad=True,
            )
            db.session.add(process)
            db.session.flush()
        offset = ComponenteOT.query.filter_by(pl_id=ids['packing_list']).count()
        for index in range(offset, offset + count):
            component = ComponenteOT(
                pl_id=ids['packing_list'], marca=f'PERF-{index:03d}',
                cantidad=4, descripcion=f'Elemento {index}', longitud='1000',
                tipo='fabricacion', categoria='FABRICACION',
                peso_total_kg=Decimal('25.5'),
            )
            db.session.add(component)
            db.session.flush()
            db.session.add(AvanceElementoProceso(
                componente_id=component.id, proceso_id=process.id,
                orden=0, aplica=True, cantidad_completada=2,
            ))
        db.session.commit()


def _count_for(app, client, ids, statements, path, *, components):
    _seed_components(app, ids, count=components)
    with statements as recorded:
        response = client.get(path)
    assert response.status_code == 200, response.get_json()
    return len(recorded)


def test_orders_list_statement_count_does_not_grow_with_components(
    app, client, ids, login, statements,
):
    login('editor')
    small = _count_for(
        app, client, ids, statements,
        '/api/v1/orders?page=1&page_size=25', components=5,
    )
    large = _count_for(
        app, client, ids, statements,
        '/api/v1/orders?page=1&page_size=25', components=60,
    )

    # 12x the components must not mean more statements at all.
    assert large <= small, (small, large)
    assert large < 40, large


def test_orders_search_does_not_load_the_whole_catalog(
    app, client, ids, login, statements,
):
    """Filtering used to cost the same as not filtering: a full-catalog scan."""
    login('editor')
    _seed_components(app, ids, count=40)
    with statements as recorded:
        response = client.get('/api/v1/orders?page=1&page_size=25&search=2026')
    assert response.status_code == 200
    assert len(recorded) < 40, len(recorded)


def test_order_workspace_statement_count_does_not_grow_with_components(
    app, client, ids, login, statements,
):
    login('editor')
    path = f'/api/v1/orders/{ids["ot"]}/workspace'
    small = _count_for(app, client, ids, statements, path, components=5)
    large = _count_for(app, client, ids, statements, path, components=60)

    assert large <= small, (small, large)
    assert large < 50, large


def test_orders_page_scopes_its_snapshot_to_the_page(app, client, ids, login):
    """A second OT outside the page must not be aggregated for that page."""
    with app.app_context():
        other = CatalogoOT(
            ot='2026-OTHER', cliente='Otro cliente', estado='En Proceso',
            descripcion='OT fuera de la pagina',
            fecha_iniciado=date(2026, 8, 1), fecha_termino=date(2026, 10, 1),
        )
        db.session.add(other)
        db.session.commit()
        other_id = other.item

    login('editor')
    response = client.get('/api/v1/orders?page=1&page_size=1')
    assert response.status_code == 200
    payload = response.get_json()
    assert [row['id'] for row in payload['data']] == [other_id]
    # The catalog-wide KPI strip still counts every OT.
    assert payload['summary']['total'] == 2
    assert payload['meta']['total'] == 2


# --- Google Drive must stay out of ordinary reads ---------------------------

@pytest.fixture()
def forbid_drive(monkeypatch):
    """Fail loudly if a read path builds a Drive client."""
    from controllers import documentos_seguimiento_controller as documents
    from controllers import reporte_fotografico_controller as reports

    def explode(*_args, **_kwargs):
        raise AssertionError(
            'Una lectura normal no debe contactar Google Drive; los metadatos '
            'ya estan en la base de datos.'
        )

    for module in (documents, reports):
        monkeypatch.setattr(module, 'get_drive_service', explode)
    monkeypatch.setattr(reports, 'get_unique_images_for_ot', explode)
    monkeypatch.setattr(reports, 'get_ot_drive_folder', explode)
    monkeypatch.setattr(reports, 'get_images_in_folder', explode)


def test_orders_list_never_contacts_google_drive(app, client, ids, login, forbid_drive):
    login('editor')
    assert client.get('/api/v1/orders?page=1&page_size=25').status_code == 200


def test_order_workspace_never_contacts_google_drive(app, client, ids, login, forbid_drive):
    """Plans, documents and photos are served from stored Drive metadata."""
    login('editor')
    response = client.get(f'/api/v1/orders/{ids["ot"]}/workspace')

    assert response.status_code == 200
    data = response.get_json()['data']
    assert 'planos' in data['documents']
    assert 'photos' in data['tracking']


def test_document_listing_never_contacts_google_drive(app, client, ids, login, forbid_drive):
    login('editor')
    assert client.get(f'/api/seguimiento/{ids["ot"]}/documentos').status_code == 200


def test_dashboard_never_contacts_google_drive(app, client, ids, login, forbid_drive):
    login('editor')
    assert client.get('/api/v1/dashboard').status_code == 200


# --- the frozen V5 route lookup ---------------------------------------------

def test_v5_route_weights_are_resolved_in_bulk_not_per_component(
    app, client, ids, login, statements, monkeypatch,
):
    """The single worst offender: two queries per component, 694 components.

    ``ComponenteOTV5`` maps the same table as ``ComponenteOT`` through a
    different mapper, so an already-loaded component never satisfied
    ``session.get(ComponenteOTV5, id)`` and every component paid for its own
    round trip.  The capability is forced on here because the suite builds its
    schema with create_all and therefore reports no Alembic revision.
    """
    import utils.schema_capabilities as capabilities

    class RouteVersionsAvailable:
        supports_v5_production_route_versions = True

    monkeypatch.setattr(
        capabilities, 'get_schema_capabilities', lambda: RouteVersionsAvailable(),
    )
    _seed_components(app, ids, count=50)
    login('editor')
    # One warm-up request so the suite's one-off RBAC seeding (AUTO_REPAIR is
    # on only for tests) is not counted as read-path traffic.
    assert client.get(f'/api/v1/orders/{ids["ot"]}/workspace').status_code == 200

    with statements as recorded:
        response = client.get(f'/api/v1/orders/{ids["ot"]}/workspace')

    assert response.status_code == 200
    per_component = [
        statement for statement in recorded
        if 'FROM componentes_ot' in statement and 'componentes_ot.id = ' in statement
    ]
    assert per_component == []
    assert len(recorded) < 50, len(recorded)
