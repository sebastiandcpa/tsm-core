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
from sqlalchemy import event, insert

from db_config import db
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, ProcesoProduccion,
)
from models.catalogo_ot import CatalogoOT
from models.documento_seguimiento import DocumentoSeguimiento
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


def _seed_matrix_rows(app, ids, *, component_count, start_at=0):
    """Add ten normalized processes per component with no operational history."""
    with app.app_context():
        processes = []
        for index in range(10):
            process = ProcesoProduccion.query.filter_by(
                codigo=f'matrix{index:02d}'
            ).one_or_none()
            if process is None:
                process = ProcesoProduccion(
                    codigo=f'matrix{index:02d}',
                    nombre=f'Proceso matriz {index}',
                    orden=100 + index,
                    peso_default=Decimal('10'),
                    controla_cantidad=True,
                )
                db.session.add(process)
            processes.append(process)
        db.session.flush()

        components = [
            ComponenteOT(
                pl_id=ids['packing_list'],
                marca=f'MATRIX-{start_at + index:04d}',
                cantidad=1,
                descripcion=f'Fila grande {start_at + index}',
                longitud='1000',
                tipo='fabricacion',
                categoria='FABRICACION',
                peso_total_kg=Decimal('1'),
                estado_suministro='No requerido',
            )
            for index in range(component_count)
        ]
        db.session.add_all(components)
        db.session.flush()
        db.session.execute(insert(AvanceElementoProceso), [
            {
                'componente_id': component.id,
                'proceso_id': process.id,
                'orden': order,
                'aplica': True,
                'cantidad_completada': None,
            }
            for component in components
            for order, process in enumerate(processes)
        ])
        db.session.commit()


def _request_statement_metrics(app, client, path):
    metrics = {'count': 0, 'max_parameters': 0}
    with app.app_context():
        engine = db.engine

    def parameter_count(parameters):
        if parameters is None:
            return 0
        if isinstance(parameters, dict):
            return len(parameters)
        if isinstance(parameters, (list, tuple)):
            if parameters and isinstance(parameters[0], (dict, list, tuple)):
                return max(parameter_count(row) for row in parameters)
            return len(parameters)
        return 1

    def record(_conn, _cursor, _statement, parameters, _context, _executemany):
        metrics['count'] += 1
        metrics['max_parameters'] = max(
            metrics['max_parameters'], parameter_count(parameters)
        )

    event.listen(engine, 'before_cursor_execute', record)
    try:
        response = client.get(path)
    finally:
        event.remove(engine, 'before_cursor_execute', record)
    return response, metrics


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


def test_order_workspace_document_queries_do_not_grow_with_document_count(
    app, client, ids, login, statements,
):
    login('editor')
    path = f'/api/v1/orders/{ids["ot"]}/workspace'

    def add_documents(start, stop):
        with app.app_context():
            for index in range(start, stop):
                db.session.add(DocumentoSeguimiento(
                    ot_id=ids['ot'],
                    categoria='planos',
                    drive_file_id=f'perf-plan-{index}',
                    drive_folder_id='plans-folder',
                    nombre=f'plan-{index}.pdf',
                    mime_type='application/pdf',
                    carpeta_nombre='PLANOS',
                    actualizado_por_id=ids['users']['editor'],
                ))
            db.session.commit()

    add_documents(0, 1)
    with statements as recorded:
        assert client.get(path).status_code == 200
    small = len(recorded)

    add_documents(1, 50)
    with statements as recorded:
        response = client.get(path)
    assert response.status_code == 200
    large = len(recorded)

    assert large <= small, (small, large)


def test_production_workspace_statement_count_does_not_grow_with_components(
    app, client, ids, login, statements,
):
    """The route configuration and process menu remain one batched snapshot."""
    login('editor')
    path = f'/api/v1/production/orders/{ids["ot"]}'
    small = _count_for(app, client, ids, statements, path, components=5)
    large = _count_for(app, client, ids, statements, path, components=60)

    assert large <= small, (small, large)
    assert large < 50, large


def test_large_production_matrix_uses_bounded_relational_history_queries(
    app, client, ids, login,
):
    """The OT read path must not expand every progress id into an IN clause.

    The production incident had 1,791 progress rows. The previous history
    guard materialized all of their ids, then queried an ORM entity whose
    joined relationships also pulled a schema-newer personnel position table.
    This exercises both the incident scale and a 5,000-row safety margin.
    """
    login('editor')
    path = f'/api/v1/production/orders/{ids["ot"]}'
    assert client.get(path).status_code == 200  # one-off test RBAC setup

    _seed_matrix_rows(app, ids, component_count=180)
    incident_response, incident = _request_statement_metrics(app, client, path)
    assert incident_response.status_code == 200, incident_response.get_json()
    incident_rows = incident_response.get_json()['data']['components']
    assert sum(
        process['progress_id'] is not None
        for component in incident_rows
        for process in component['processes']
    ) == 1800

    _seed_matrix_rows(app, ids, component_count=320, start_at=180)
    large_response, large = _request_statement_metrics(app, client, path)
    assert large_response.status_code == 200, large_response.get_json()
    large_rows = large_response.get_json()['data']['components']
    assert sum(
        process['progress_id'] is not None
        for component in large_rows
        for process in component['processes']
    ) == 5000

    # SQLAlchemy batches select-in relationship loading at 500 parent keys.
    # History checks themselves bind only the OT id and fixed evidence values.
    assert incident['max_parameters'] <= 500, incident
    assert large['max_parameters'] <= 500, large
    assert incident['count'] < 25, incident
    assert large['count'] < 25, large


def test_manual_route_workspace_does_not_query_per_component(
    app, client, ids, login, statements, monkeypatch,
):
    """The bound above is measured with the manual-route branch switched on.

    ``alembic_version`` is absent under ``create_all``, so every capability
    reads False and the plain workspace test only ever exercises the legacy
    branch. The owned route, its versions, the process catalogue and the
    per-row progress metadata are exactly the reads that could go per
    component, so they are the ones that need the bound.
    """
    import utils.schema_capabilities as capabilities
    from controllers import api_v1_controller
    from read_models import production_order_read_model

    class ManualRoutesAvailable:
        supports_manual_ot_routes = True
        supports_v5_production_route_versions = True
        supports_v5_production_execution = True
        supports_v5_foundations = True
        supports_v6_production_labor = True

    for module in (
        capabilities, api_v1_controller, production_order_read_model,
    ):
        monkeypatch.setattr(
            module, 'get_schema_capabilities', lambda: ManualRoutesAvailable()
        )

    login('editor')
    path = f'/api/v1/production/orders/{ids["ot"]}'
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
