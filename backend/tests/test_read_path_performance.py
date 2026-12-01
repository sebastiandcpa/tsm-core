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
from datetime import date, timedelta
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
                    categoria='reportes',
                    drive_file_id=f'perf-plan-{index}',
                    drive_folder_id='plans-folder',
                    nombre=f'plan-{index}.pdf',
                    mime_type='application/pdf',
                    carpeta_nombre='REPORTES',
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

        def __getattr__(self, name):
            # Como SchemaCapabilities: una capacidad no declarada es falsa.
            if name.startswith('supports_'):
                return False
            raise AttributeError(name)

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
    assert 'reportes' in data['documents']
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

    # Se declara el conjunto completo, no sólo la bandera que interesa: un
    # doble con un único atributo revienta en cuanto otro lector pregunta por
    # una capacidad distinta, y el fallo aparece lejos de aquí.
    class RouteVersionsAvailable(_SchemaFullyMigrated):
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


# --- the Dashboard ----------------------------------------------------------

class _SchemaFullyMigrated:
    """Every capability the Dashboard branches on, reported as available.

    The suite builds its schema with ``create_all`` and therefore has no
    Alembic revision, so ``get_schema_capabilities`` reports every flag false
    and the Dashboard takes its degraded branch - which never reaches the
    physical-progress calculation at all.  Forcing the flags on is what makes
    these tests exercise the path a migrated database actually runs.
    """

    alembic_revision = '20260912_0040'
    supports_v5_foundations = True
    supports_v5_packing_list_revisions = True
    supports_v5_production_route_versions = True
    supports_v5_production_execution = True
    supports_v5_production_backfill = True
    supports_v6_production_labor = True
    supports_manual_ot_routes = True
    supports_tracking_photo_capture_date = True
    supports_tracking_documents_v2 = True
    supports_work_date_origin = True
    supports_ot_origen = True
    supports_ot_planificacion = True
    supports_ot_fechas_de_cierre = True
    supports_ot_plan_proceso = True
    supports_ot_nota_operativa = True
    supports_ot_documento_origen = True


@pytest.fixture()
def migrated_schema(monkeypatch):
    """Report a fully migrated schema to every module that asks."""
    import read_models.dashboard_read_model as dashboard
    import services.production_progress as progress
    import utils.schema_capabilities as capabilities

    for module in (capabilities, dashboard, progress):
        if hasattr(module, 'get_schema_capabilities'):
            monkeypatch.setattr(
                module, 'get_schema_capabilities',
                lambda: _SchemaFullyMigrated(),
            )
    return _SchemaFullyMigrated()


@pytest.fixture()
def order_in_fabrication(app, ids):
    """Place the OT inside the Dashboard's period, which is what reaches the bug.

    ``_overlapping_orders`` only returns OTs that carry
    ``ot_produccion_meta.plan_inicio_fabricacion``.  Without that row the
    period query is empty, ``_physical_progress`` is called with no ids and
    returns immediately - so a test written without this never executes the
    code path it claims to protect.
    """
    from models.catalogo_ot import OTPlanificacion

    with app.app_context():
        existing = OTPlanificacion.query.filter_by(ot_id=ids['ot']).one_or_none()
        if existing is None:
            db.session.add(OTPlanificacion(
                ot_id=ids['ot'],
                plan_inicio_fabricacion=date.today() - timedelta(days=3),
            ))
            db.session.commit()
    return ids['ot']


def _dashboard_statements(app, client, ids, statements, *, components):
    _seed_components(app, ids, count=components)
    with statements as recorded:
        response = client.get('/api/v1/dashboard')
    assert response.status_code == 200, response.get_json()
    return list(recorded)


def test_dashboard_statement_count_does_not_grow_with_components(
    app, client, ids, login, statements, migrated_schema, order_in_fabrication,
):
    """The Dashboard used to read ``avances_proceso`` one component at a time.

    ``_physical_progress`` loaded the components without an eager-load option
    and then asked each one for its progress rows, so a catalog of 694
    components cost 694 extra round trips to compute a percentage.  Orders and
    the OT Workspace were already fixed; this pins the same guarantee here.
    """
    login('editor')
    # Warm-up: the suite's one-off RBAC seeding must not count as read traffic.
    assert client.get('/api/v1/dashboard').status_code == 200

    small = _dashboard_statements(app, client, ids, statements, components=5)
    large = _dashboard_statements(app, client, ids, statements, components=60)

    # 12x the components must not cost a single extra statement.
    assert len(large) <= len(small), (len(small), len(large))
    assert len(large) < 40, len(large)


def test_dashboard_never_reads_progress_rows_one_component_at_a_time(
    app, client, ids, login, statements, migrated_schema, order_in_fabrication,
):
    """Name the regression directly, so a future change cannot reintroduce it.

    A per-component lazy load is recognisable in the SQL: SQLAlchemy emits the
    bound parameter on the left, ``WHERE ? = avance_elemento_proceso.componente_id``
    (``%(param_1)s`` on PostgreSQL - the right-hand side is what stays stable).
    The eager-loaded form filters by ``componente_id IN (...)`` instead, so the
    singular shape distinguishes the two without depending on a statement total
    that may legitimately move.
    """
    login('editor')
    assert client.get('/api/v1/dashboard').status_code == 200
    _seed_components(app, ids, count=60)

    with statements as recorded:
        response = client.get('/api/v1/dashboard')
    assert response.status_code == 200

    per_component = [
        statement for statement in recorded
        if 'FROM avance_elemento_proceso' in statement
        and '= avance_elemento_proceso.componente_id' in statement
    ]
    assert per_component == [], (
        f'{len(per_component)} cargas perezosas por componente; '
        'falta el selectinload en _physical_progress'
    )


# --- the Warehouse catalog --------------------------------------------------

def test_warehouse_catalog_cost_does_not_grow_with_the_catalog(
    app, client, ids, login, statements,
):
    """Un catálogo mayor no puede costar más: la página es lo que se paga.

    El endpoint cargaba todas las OT no archivadas con sus Packing Lists, sus
    componentes y todas sus filas de avance, para acabar mostrando una columna
    de porcentaje por fila.  Ahora el avance de producción se resuelve sólo
    para las OT de la página, así que ni las sentencias ni las filas devueltas
    dependen del tamaño del catálogo.
    """
    from datetime import date as _date

    from models.produccion import PackingList

    def add_orders(count, offset):
        with app.app_context():
            process = ProcesoProduccion.query.filter_by(codigo='perfhab').one_or_none()
            if process is None:
                process = ProcesoProduccion(
                    codigo='perfhab', nombre='Habilitado', orden=40,
                    peso_default=Decimal('10'), controla_cantidad=True,
                )
                db.session.add(process)
                db.session.flush()
            for index in range(offset, offset + count):
                work_order = CatalogoOT(
                    ot=f'2026-P{index:04d}', cliente='CLIENTE',
                    descripcion='Estructura', fecha_iniciado=_date(2026, 1, 1),
                    estado='En Proceso',
                )
                db.session.add(work_order)
                db.session.flush()
                packing_list = PackingList(ot_id=work_order.item, nombre='PL', orden=0)
                db.session.add(packing_list)
                db.session.flush()
                for number in range(4):
                    component = ComponenteOT(
                        pl_id=packing_list.id, marca=f'C{number}', cantidad=4,
                        peso_total_kg=Decimal('10'),
                        categoria='PERNERIA' if number == 0 else 'FABRICACION',
                        estado_suministro='Pendiente' if number == 0 else 'No requerido',
                    )
                    db.session.add(component)
                    db.session.flush()
                    db.session.add(AvanceElementoProceso(
                        componente_id=component.id, proceso_id=process.id,
                        orden=0, aplica=True, cantidad_completada=2,
                    ))
            db.session.commit()

    login('admin')
    path = '/api/v1/warehouse/orders?page=1&page_size=10'
    # Calentamiento: la siembra RBAC de la suite no es tráfico de lectura.
    assert client.get(path).status_code == 200

    add_orders(10, 0)
    with statements as recorded:
        small = client.get(path)
    small_statements = len(recorded)
    assert small.status_code == 200, small.get_json()

    add_orders(60, 10)
    with statements as recorded:
        large = client.get(path)
    large_statements = len(recorded)
    assert large.status_code == 200

    # 7x el catálogo, ni una sentencia más y la misma cantidad de filas.
    assert large_statements <= small_statements, (small_statements, large_statements)
    assert len(large.get_json()['data']) == 10
    assert len(small.get_json()['data']) == 10
    # Y el catálogo completo sigue estando contado, no truncado.
    assert large.get_json()['meta']['catalog_total'] > small.get_json()['meta']['catalog_total']


def test_dashboard_computes_physical_progress_once_per_request(
    app, client, ids, login, migrated_schema, order_in_fabrication, monkeypatch,
):
    """El avance físico se calculaba dos veces por petición.

    ``build_dashboard`` lo pedía para las OT del periodo y ``_current_dashboard``
    lo volvía a pedir para todo el catálogo: los mismos componentes y las
    mismas filas de avance hidratados dos veces. El periodo es un subconjunto
    del catálogo no archivado y el porcentaje de una OT no depende del lote,
    así que basta calcularlo una vez sobre el conjunto mayor.

    Contar las invocaciones es lo que impide que una futura refactorización
    vuelva a introducir el segundo cálculo sin que nadie lo note: no cambia el
    JSON, sólo lo hace el doble de caro.
    """
    import read_models.dashboard_read_model as dashboard

    calls = []
    original = dashboard._physical_progress

    def counted(order_ids, *args, **kwargs):
        calls.append(len(order_ids) if order_ids is not None else None)
        return original(order_ids, *args, **kwargs)

    monkeypatch.setattr(dashboard, '_physical_progress', counted)
    login('editor')
    _seed_components(app, ids, count=20)

    response = client.get('/api/v1/dashboard')
    assert response.status_code == 200, response.get_json()
    assert len(calls) == 1, (
        f'_physical_progress se ejecutó {len(calls)} veces (lotes {calls}); '
        'debe calcularse una sola vez por construcción del Dashboard'
    )


def test_dashboard_progress_covers_orders_outside_the_period(
    app, client, ids, login, migrated_schema, order_in_fabrication,
):
    """El cálculo único se hace sobre el catálogo, no sobre el periodo.

    Si alguien lo redujera al periodo para "ahorrar", las OT sin metadatos de
    fabricación —que no entran en el periodo pero sí en el panel de estado
    actual— perderían su avance y pasarían a mostrar 0 % en silencio.
    """
    from datetime import date as _date

    from models.produccion import PackingList

    with app.app_context():
        outside = CatalogoOT(
            ot='2026-FUERA', cliente='CLIENTE', descripcion='Sin metadatos',
            fecha_iniciado=_date(2026, 1, 1), estado='En Proceso',
        )
        db.session.add(outside)
        db.session.flush()
        packing_list = PackingList(ot_id=outside.item, nombre='PL', orden=0)
        db.session.add(packing_list)
        db.session.flush()
        process = ProcesoProduccion.query.filter_by(codigo='perfhab').one_or_none()
        if process is None:
            process = ProcesoProduccion(
                codigo='perfhab', nombre='Habilitado', orden=40,
                peso_default=Decimal('10'), controla_cantidad=True,
            )
            db.session.add(process)
            db.session.flush()
        component = ComponenteOT(
            pl_id=packing_list.id, marca='FUERA-001', cantidad=4,
            categoria='FABRICACION', peso_total_kg=Decimal('50'),
        )
        db.session.add(component)
        db.session.flush()
        db.session.add(AvanceElementoProceso(
            componente_id=component.id, proceso_id=process.id,
            orden=0, aplica=True, cantidad_completada=4,
        ))
        db.session.commit()
        outside_id = outside.item

    login('editor')
    response = client.get('/api/v1/dashboard')
    assert response.status_code == 200
    current = response.get_json()['data']['current']

    row = next(
        (item for item in current['orders'] if item['ot_id'] == outside_id), None,
    )
    assert row is not None, 'la OT sin metadatos desapareció del estado actual'
    # Su único proceso está completo: el avance debe reflejarlo, no salir en 0.
    assert row['progress'] > 0, row
