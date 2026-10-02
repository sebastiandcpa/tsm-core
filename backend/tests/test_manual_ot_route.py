"""Contract tests for the OT-owned manual manufacturing route."""

from decimal import Decimal

import pytest
from sqlalchemy.exc import IntegrityError

from db_config import db
from models.produccion import (
    AvanceElementoProceso,
    AvanceElementoProcesoV5,
    ComponenteOT,
    ComponenteOTV5,
    ProcesoProduccionV5,
    RutaProduccion,
    RutaProduccionOT,
    RutaProceso,
    RutaVersion,
    RutaVersionProceso,
)
from services.production_progress import component_production_progress


@pytest.fixture(autouse=True)
def manual_route_schema(monkeypatch):
    """create_all has no Alembic row; expose the columns it just created."""
    from controllers import api_v1_controller, production_route_controller
    from read_models import production_order_read_model

    class Capabilities:
        supports_manual_ot_routes = True
        supports_v5_production_execution = True
        alembic_revision = None

        def __getattr__(self, name):
            # Como en SchemaCapabilities: una capacidad que este doble no
            # declara es, correctamente, falsa. Sin esto, cada capacidad nueva
            # que lee el workspace rompía la prueba con AttributeError.
            if name.startswith('supports_'):
                return False
            raise AttributeError(name)

    for module in (
        api_v1_controller,
        production_route_controller,
        production_order_read_model,
    ):
        monkeypatch.setattr(
            module, 'get_schema_capabilities', lambda: Capabilities()
        )


def _processes(app):
    with app.app_context():
        rows = []
        for index, (code, name) in enumerate((
            ('manual-hab', 'Habilitado'),
            ('manual-arm', 'Armado'),
            ('manual-lib', 'Liberación'),
        )):
            process = ProcesoProduccionV5(
                codigo=code,
                nombre=name,
                orden=70 + index,
                peso_default=0,
                controla_cantidad=True,
                activo=True,
                cuenta_avance_fisico=True,
            )
            db.session.add(process)
            rows.append(process)
        db.session.commit()
        return [process.id for process in rows]


def _draft_payload(process_ids, weights):
    return {
        'name': 'Ruta manual de la OT',
        'steps': [
            {'process_id': process_id, 'weight': weight}
            for process_id, weight in zip(process_ids, weights, strict=True)
        ],
    }


def test_viewer_cannot_configure_route(app, client, ids, login):
    process_ids = _processes(app)
    anonymous = client.put(
        f'/api/v1/production/orders/{ids["ot"]}/route',
        json=_draft_payload(process_ids, ('50.00', '30.00', '20.00')),
    )
    assert anonymous.status_code == 401
    login('viewer')

    response = client.put(
        f'/api/v1/production/orders/{ids["ot"]}/route',
        json=_draft_payload(process_ids, ('50.00', '30.00', '20.00')),
    )

    assert response.status_code == 403
    with app.app_context():
        assert RutaProduccionOT.query.filter_by(ot_id=ids['ot']).count() == 0


def test_administrator_is_not_a_superuser_over_the_route(app, client, ids, login):
    """``administrador_sistema`` never carries ``production.process.edit``.

    Roles are additive, so the account that maintains users and settings does
    not inherit production configuration by being an administrator.
    """
    process_ids = _processes(app)
    login('admin')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'

    assert client.put(
        endpoint, json=_draft_payload(process_ids, ('50.00', '30.00', '20.00')),
    ).status_code == 403
    assert client.post(f'{endpoint}/activate').status_code == 403
    with app.app_context():
        assert RutaProduccionOT.query.filter_by(ot_id=ids['ot']).count() == 0


def test_draft_can_be_partial_but_never_exceed_one_hundred(
    app, client, ids, login,
):
    process_ids = _processes(app)
    login('editor')

    partial = client.put(
        f'/api/v1/production/orders/{ids["ot"]}/route',
        json=_draft_payload(process_ids[:2], ('35.25', '44.70')),
    )
    assert partial.status_code == 200, partial.get_json()
    assert partial.get_json()['data']['total_weight'] == 79.95
    assert partial.get_json()['data']['state'] == 'BORRADOR'

    exceeded = client.put(
        f'/api/v1/production/orders/{ids["ot"]}/route',
        json=_draft_payload(process_ids, ('50.00', '40.00', '10.01')),
    )
    assert exceeded.status_code == 422
    assert exceeded.get_json()['error']['code'] == 'ROUTE_WEIGHT_EXCEEDED'

    with app.app_context():
        route = RutaProduccionOT.query.filter_by(ot_id=ids['ot']).one()
        draft = RutaVersion.query.filter_by(
            ruta_id=route.id, estado='BORRADOR'
        ).one()
        # The failed replacement rolls back; no normalization or rounding to
        # an apparently valid total is performed.
        assert sum(step.peso for step in draft.pasos) == Decimal('79.95')


def test_activation_requires_exact_decimal_total_and_synchronizes_execution(
    app, client, ids, login,
):
    process_ids = _processes(app)
    login('editor')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'
    assert client.put(
        endpoint,
        json=_draft_payload(process_ids[:2], ('70.00', '29.99')),
    ).status_code == 200

    invalid = client.post(f'{endpoint}/activate')
    assert invalid.status_code == 409
    assert invalid.get_json()['error']['code'] == 'ROUTE_NOT_ACTIVATABLE'

    saved = client.put(
        endpoint,
        json=_draft_payload(process_ids, ('40.00', '35.00', '25.00')),
    )
    assert saved.status_code == 200, saved.get_json()
    activated = client.post(f'{endpoint}/activate')
    assert activated.status_code == 200, activated.get_json()

    with app.app_context():
        route = RutaProduccionOT.query.filter_by(ot_id=ids['ot']).one()
        current = RutaVersion.query.filter_by(
            ruta_id=route.id, estado='PUBLICADA', es_actual=True
        ).one()
        component = db.session.get(ComponenteOT, ids['component'])
        component_v5 = db.session.get(ComponenteOTV5, ids['component'])
        rows = AvanceElementoProcesoV5.query.filter_by(
            componente_id=component.id, aplica=True
        ).order_by(AvanceElementoProceso.orden).all()

        assert component.ruta_id == route.id
        assert component_v5.ruta_version_id == current.id
        assert [row.proceso_id for row in rows] == process_ids
        assert [row.ruta_version_proceso_id for row in rows] == [
            step.id for step in current.pasos
        ]
        assert [row.estado for row in rows] == ['PENDIENTE'] * 3


def test_weighted_progress_includes_release_without_binary_float_drift(
    app, client, ids, login, monkeypatch,
):
    import utils.schema_capabilities as capabilities

    class RouteVersionsAvailable:
        supports_v5_production_route_versions = True
        supports_v5_production_execution = True

    monkeypatch.setattr(
        capabilities,
        'get_schema_capabilities',
        lambda: RouteVersionsAvailable(),
    )
    process_ids = _processes(app)
    login('editor')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'
    assert client.put(
        endpoint,
        json=_draft_payload(process_ids, ('33.33', '33.33', '33.34')),
    ).status_code == 200
    assert client.post(f'{endpoint}/activate').status_code == 200

    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        rows = AvanceElementoProcesoV5.query.filter_by(
            componente_id=component.id, aplica=True
        ).order_by(AvanceElementoProceso.orden).all()
        rows[0].cantidad_completada = 3
        rows[1].cantidad_completada = 7
        rows[2].cantidad_completada = 10
        db.session.commit()
        assert component_production_progress(component) == 66.67


def test_release_counts_only_inside_the_route_owned_by_the_ot(
    app, client, ids, login, monkeypatch,
):
    """``lib`` is fabrication work here because this OT weighted it itself.

    The seeded GALVANIZADO/PINTADO routes also list Liberación, and there it
    stays a quality gate that must never hold back production completion, so
    the inclusion has to depend on the route being owned by the OT.
    """
    import utils.schema_capabilities as capabilities

    class ManualRoutesAvailable:
        supports_manual_ot_routes = True
        supports_v5_production_route_versions = True
        supports_v5_production_execution = True

    monkeypatch.setattr(
        capabilities,
        'get_schema_capabilities',
        lambda: ManualRoutesAvailable(),
    )
    with app.app_context():
        process_ids = []
        for order, code in enumerate(('hab', 'arm', 'lib')):
            process = ProcesoProduccionV5.query.filter_by(codigo=code).first()
            if process is None:
                process = ProcesoProduccionV5(
                    codigo=code,
                    nombre=code.upper(),
                    orden=order,
                    peso_default=0,
                    controla_cantidad=True,
                    activo=True,
                    cuenta_avance_fisico=True,
                )
                db.session.add(process)
                db.session.flush()
            process_ids.append(process.id)
        db.session.commit()
    login('editor')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'
    assert client.put(
        endpoint,
        json=_draft_payload(process_ids, ('20.00', '70.00', '10.00')),
    ).status_code == 200
    assert client.post(f'{endpoint}/activate').status_code == 200

    with app.app_context():
        component = db.session.get(ComponenteOT, ids['component'])
        rows = {
            row.proceso_id: row
            for row in AvanceElementoProcesoV5.query.filter_by(
                componente_id=component.id, aplica=True
            )
        }
        assert set(rows) == set(process_ids)
        rows[process_ids[0]].cantidad_completada = component.cantidad
        rows[process_ids[1]].cantidad_completada = component.cantidad
        rows[process_ids[2]].cantidad_completada = 0
        db.session.commit()
        # Liberación owes its own 10 points instead of being dropped from the
        # denominator, which would have reported a finished component.
        assert component_production_progress(component) == 90.0


def test_real_execution_freezes_route_and_preserves_published_steps(
    app, client, ids, login,
):
    process_ids = _processes(app)
    login('editor')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'
    assert client.put(
        endpoint,
        json=_draft_payload(process_ids, ('40.00', '35.00', '25.00')),
    ).status_code == 200
    assert client.post(f'{endpoint}/activate').status_code == 200

    with app.app_context():
        route = RutaProduccionOT.query.filter_by(ot_id=ids['ot']).one()
        version = RutaVersion.query.filter_by(
            ruta_id=route.id, estado='PUBLICADA', es_actual=True
        ).one()
        version_id = version.id
        step_snapshot = [
            (step.id, step.proceso_id, step.orden, step.peso)
            for step in version.pasos
        ]
        progress = AvanceElementoProceso.query.filter_by(
            componente_id=ids['component'], proceso_id=process_ids[0]
        ).one()
        progress.cantidad_completada = 1
        db.session.commit()
        progress_id = progress.id

    blocked = client.put(
        endpoint,
        json=_draft_payload(process_ids[:2], ('50.00', '50.00')),
    )
    assert blocked.status_code == 409
    assert blocked.get_json()['error']['code'] == 'ROUTE_LOCKED'

    with app.app_context():
        assert [
            (step.id, step.proceso_id, step.orden, step.peso)
            for step in RutaVersionProceso.query.filter_by(
                ruta_version_id=version_id
            ).order_by(RutaVersionProceso.orden)
        ] == step_snapshot
        assert db.session.get(AvanceElementoProceso, progress_id).cantidad_completada == 1


def test_database_allows_only_one_owned_route_per_ot(app, ids):
    with app.app_context():
        db.session.add_all([
            RutaProduccionOT(ot_id=ids['ot'], codigo='OWNED-A', nombre='A'),
            RutaProduccionOT(ot_id=ids['ot'], codigo='OWNED-B', nombre='B'),
        ])
        with pytest.raises(IntegrityError):
            db.session.commit()
        db.session.rollback()


def test_workspace_exposes_the_real_active_route_and_authoritative_capabilities(
    app, client, ids, login,
):
    process_ids = _processes(app)
    login('editor')
    endpoint = f'/api/v1/production/orders/{ids["ot"]}/route'
    assert client.put(
        endpoint,
        json=_draft_payload(process_ids, ('40.00', '35.00', '25.00')),
    ).status_code == 200
    assert client.post(f'{endpoint}/activate').status_code == 200

    response = client.get(f'/api/v1/production/orders/{ids["ot"]}')
    assert response.status_code == 200, response.get_json()
    data = response.get_json()['data']
    route = data['route_configuration']
    assert route['mode'] == 'MANUAL'
    assert route['state'] == 'ACTIVE'
    assert route['active_route_code'] == f'OTM-{ids["ot"]}'
    assert [step['process_id'] for step in route['steps']] == process_ids
    assert [step['weight'] for step in route['steps']] == [40.0, 35.0, 25.0]
    assert route['total_weight'] == 100.0
    assert data['capabilities']['configure_route'] is True
    assert data['capabilities']['execute'] is True
    assert [cell['state'] for cell in data['components'][0]['processes']] == [
        'PENDIENTE', 'PENDIENTE', 'PENDIENTE',
    ]

    # Desde fd511b9 abrir la producción de una OT pide production.order.view,
    # que sólo traen los roles que la editan: quien sólo consulta ni la abre.
    login('viewer')
    assert client.get(f'/api/v1/production/orders/{ids["ot"]}').status_code == 403


def test_legacy_route_is_reported_honestly_without_inventing_weights(
    app, client, ids, login,
):
    process_id = _processes(app)[0]
    with app.app_context():
        route = RutaProduccion(
            codigo='LEGACY-ONLY', nombre='Ruta heredada', activo=True
        )
        db.session.add(route)
        db.session.flush()
        db.session.add(RutaProceso(
            ruta_id=route.id,
            proceso_id=process_id,
            orden=0,
            obligatorio=True,
            peso=None,
        ))
        db.session.get(ComponenteOT, ids['component']).ruta_id = route.id
        db.session.commit()

    login('editor')
    response = client.get(f'/api/v1/production/orders/{ids["ot"]}')
    assert response.status_code == 200, response.get_json()
    route = response.get_json()['data']['route_configuration']
    assert route['mode'] == 'LEGACY'
    assert route['state'] == 'LEGACY'
    assert route['name'] == 'Ruta heredada'
    assert route['steps'][0]['weight'] is None
    assert route['total_weight'] == 0
    with app.app_context():
        assert RutaProduccionOT.query.filter_by(ot_id=ids['ot']).count() == 0
