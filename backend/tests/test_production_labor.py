from datetime import date
from decimal import Decimal

import pytest

from db_config import db
from services.production_lifecycle import lifecycle_row
from models.catalogo_ot import CatalogoOT, CatalogoOTV5
from models.produccion import (
    AvanceElementoProceso, ComponenteOT, PackingList, PersonalProduccion, ProcesoProduccion,
    PuestoProduccion, RegistroTareoProduccion,
)
from services.production_labor_service import (
    ProductionLaborError, ProductionLaborService, labor_metrics,
)
from utils.schema_capabilities import reset_schema_capabilities


def _labor_setup(app, ids):
    with app.app_context():
        process = ProcesoProduccion(
            codigo='tareohab', nombre='Habilitado tareo', orden=20,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        primary = PuestoProduccion(codigo='HABILITADOR', nombre='Habilitador')
        secondary = PuestoProduccion(codigo='ARMADOR', nombre='Armador')
        unrelated = PuestoProduccion(codigo='SOLDADOR', nombre='Soldador')
        db.session.add_all([process, primary, secondary, unrelated])
        db.session.flush()
        person = PersonalProduccion(
            nombre='Miguel Torres', nombre_clave='miguel torres',
            puesto_principal_id=primary.id, jornal_actual=Decimal('80.00'),
            horas_base_jornal=Decimal('8.000'),
        )
        person.puestos_secundarios = [secondary]
        progress = AvanceElementoProceso(
            componente_id=ids['component'], proceso_id=process.id, orden=0,
            aplica=True,
        )
        db.session.add_all([person, progress])
        db.session.commit()
        return {
            'person': person.id, 'primary': primary.id, 'secondary': secondary.id,
            'unrelated': unrelated.id, 'progress': progress.id,
        }


def _record_values(context, *, hours='5', position=None, progress=None):
    return {
        'avance_id': progress or context['progress'],
        'personal_id': context['person'],
        'puesto_ejecutado_id': position or context['primary'],
        'fecha_trabajo': '2026-09-10',
        'horas_trabajadas': hours,
        'nota': 'Validado desde Excel',
    }


def test_personnel_positions_and_validated_tareo_snapshot(app, ids):
    context = _labor_setup(app, ids)
    with app.app_context():
        record = ProductionLaborService.create(_record_values(context), actor_id=ids['users']['editor'])
        db.session.commit()
        assert record.jornal_snapshot == Decimal('80.00')
        assert record.horas_base_snapshot == Decimal('8.000')
        assert record.costo_hora_snapshot == Decimal('10.0000')
        assert record.costo_mano_obra_snapshot == Decimal('50.00')

        # Principal and secondary positions are both valid executed positions.
        secondary = ProductionLaborService.create(
            _record_values(context, hours='3', position=context['secondary']),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert secondary.puesto_ejecutado_id == context['secondary']

        with pytest.raises(ProductionLaborError, match='no está habilitado'):
            ProductionLaborService.create(
                _record_values(context, position=context['unrelated']),
                actor_id=ids['users']['editor'],
            )

        person = db.session.get(PersonalProduccion, context['person'])
        person.jornal_actual = Decimal('95.00')
        db.session.commit()
        preserved = db.session.get(RegistroTareoProduccion, record.id)
        assert preserved.costo_mano_obra_snapshot == Decimal('50.00')


def test_allocated_tareo_alone_counts_as_operational_history(app, ids, monkeypatch):
    """Labour is evidence even when nothing else on the row has moved.

    Tareo needs no assignment, no session, no completed quantity and no dates,
    so an OT can hold validated cost while every other evidence check still
    reports a blank component. The route-freeze and scope-replacement guards
    both read this, and either one would otherwise rewrite the rows the cost
    snapshots hang from.
    """
    import utils.schema_capabilities as capabilities
    from services.scope_integrity import has_operational_history

    class LaborAvailable:
        supports_v6_production_labor = True
        supports_v5_production_execution = False

    monkeypatch.setattr(
        capabilities, 'get_schema_capabilities', lambda: LaborAvailable()
    )
    context = _labor_setup(app, ids)
    with app.app_context():
        assert has_operational_history([ids['component']]) is False
        ProductionLaborService.create(_record_values(context), actor_id=None)
        db.session.commit()
        progress = db.session.get(AvanceElementoProceso, context['progress'])
        assert progress.cantidad_completada is None
        assert progress.fecha_inicio is None and progress.fecha_fin is None
        assert has_operational_history([ids['component']]) is True


def test_tareo_update_multiple_contexts_and_inactive_personnel(app, ids):
    context = _labor_setup(app, ids)
    with app.app_context():
        first = ProductionLaborService.create(_record_values(context), actor_id=ids['users']['editor'])
        db.session.commit()
        ProductionLaborService.update(first.id, {'horas_trabajadas': '6.5'}, actor_id=ids['users']['editor'])
        db.session.commit()
        assert db.session.get(RegistroTareoProduccion, first.id).costo_mano_obra_snapshot == Decimal('65.00')

        # A worker can validly allocate the same day to a different OT.
        second_order = CatalogoOT(
            ot='2026-SECOND', cliente='Segundo cliente',
            fecha_iniciado=date(2026, 9, 1), fecha_termino=date(2026, 9, 30),
        )
        db.session.add(second_order)
        db.session.flush()
        second_packing = PackingList(ot_id=second_order.item, nombre='PL SEGUNDO', orden=0)
        db.session.add(second_packing)
        db.session.flush()
        second_component = ComponenteOT(
            pl_id=second_packing.id, marca='SECOND-001', cantidad=1,
            descripcion='Segundo componente', longitud='1000', tipo='fabricacion',
            estado_suministro='No requerido',
        )
        db.session.add(second_component)
        db.session.flush()
        second_progress = AvanceElementoProceso(
            componente_id=second_component.id,
            proceso_id=db.session.get(AvanceElementoProceso, context['progress']).proceso_id,
            orden=0, aplica=True,
        )
        db.session.add(second_progress)
        db.session.flush()
        second = ProductionLaborService.create(
            _record_values(context, hours='3', progress=second_progress.id), actor_id=ids['users']['editor']
        )
        db.session.commit()
        assert {first.id, second.id} == {row.id for row in RegistroTareoProduccion.query.all()}
        assert second.avance.componente_id == second_component.id

        person = db.session.get(PersonalProduccion, context['person'])
        person.activo = False
        db.session.commit()
        with pytest.raises(ProductionLaborError, match='inactivo'):
            ProductionLaborService.create(_record_values(context), actor_id=ids['users']['editor'])
        with pytest.raises(ProductionLaborError, match='mayor que cero'):
            ProductionLaborService.create(
                {**_record_values(context), 'horas_trabajadas': '0'}, actor_id=ids['users']['editor']
            )


def test_labor_metrics_count_effective_days_worker_days_and_hours(app, ids):
    context = _labor_setup(app, ids)
    with app.app_context():
        second_person = PersonalProduccion(
            nombre='Ana Ruiz', nombre_clave='ana ruiz', puesto_principal_id=context['primary'],
            jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'),
        )
        db.session.add(second_person)
        db.session.flush()
        first = ProductionLaborService.create(_record_values(context, hours='5'), actor_id=ids['users']['editor'])
        second_values = _record_values(context, hours='3')
        second_values['personal_id'] = second_person.id
        ProductionLaborService.create(second_values, actor_id=ids['users']['editor'])
        later = _record_values(context, hours='2')
        later['fecha_trabajo'] = '2026-09-12'
        ProductionLaborService.create(later, actor_id=ids['users']['editor'])
        db.session.commit()
        metrics = labor_metrics(progress_id=context['progress'])
        assert metrics == {
            'effective_days': 2,
            'worker_days': 3,
            'man_hours': Decimal('10.000'),
            # Todas las personas de esta prueba tienen jornal cargado.
            'unpriced_records': 0,
        }
        assert first.activo is True


def test_labor_api_hides_costs_and_restricts_cost_configuration(app, client, ids, login):
    context = _labor_setup(app, ids)
    login('editor')
    created = client.post('/api/v1/production/labor', json=_record_values(context))
    assert created.status_code == 201
    operational_payload = created.get_json()['data']
    assert 'jornal_snapshot' not in operational_payload
    assert 'costo_mano_obra_snapshot' not in operational_payload

    forbidden = client.patch(
        f"/api/v1/production/labor/personnel/{context['person']}",
        json={'jornal_actual': '90'},
    )
    assert forbidden.status_code == 403

    # Administrator has personnel management, but no operational tareo nor
    # confidential labor cost visibility. Gerencia receives the latter.
    login('admin')
    listed = client.get('/api/v1/production/labor')
    assert listed.status_code == 403


def test_personnel_management_endpoints_are_admin_only(app, client, ids, login):
    login('editor')
    forbidden = client.get('/api/v1/production/labor/personnel')
    assert forbidden.status_code == 403

    login('admin')
    position = client.post('/api/v1/production/labor/positions', json={
        'codigo': 'HAB', 'nombre': 'Habilitador',
    })
    assert position.status_code == 201
    position_id = position.get_json()['data']['id']
    person = client.post('/api/v1/production/labor/personnel', json={
        'nombre': 'Rosa Medina', 'activo': True,
        'puesto_principal_id': position_id, 'puestos_secundarios_ids': [],
    })
    assert person.status_code == 201
    assert person.get_json()['data']['puesto_principal']['nombre'] == 'Habilitador'
    updated = client.patch(
        f'/api/v1/production/labor/personnel/{person.get_json()["data"]["id"]}',
        json={'nombre': 'Rosa M. Medina', 'activo': False},
    )
    assert updated.status_code == 200
    assert updated.get_json()['data']['activo'] is False
    renamed = client.patch(
        f'/api/v1/production/labor/positions/{position_id}',
        json={'nombre': 'Habilitador senior', 'activo': False},
    )
    assert renamed.status_code == 200
    assert renamed.get_json()['data']['activo'] is False


def test_fabrication_dates_are_explicit_validated_and_closed_guarded(app, client, ids, login):
    login('editor')
    accepted = client.patch(
        f"/api/v1/production/orders/{ids['ot']}/fabrication-dates",
        json={'fecha_inicio_fabricacion': '2026-09-10', 'fecha_fin_produccion': '2026-09-12'},
    )
    assert accepted.status_code == 200
    assert accepted.get_json()['data']['fecha_inicio_fabricacion'] == '2026-09-10'
    invalid = client.patch(
        f"/api/v1/production/orders/{ids['ot']}/fabrication-dates",
        json={'fecha_fin_produccion': '2026-09-09'},
    )
    assert invalid.status_code == 409
    with app.app_context():
        # The OT lifecycle lives in ot_ciclo_vida and is only consulted once
        # the V5.1 foundations revision is applied, so declare it explicitly
        # instead of depending on state leaked by another module.
        db.session.execute(db.text(
            'CREATE TABLE IF NOT EXISTS alembic_version '
            '(version_num VARCHAR(32) NOT NULL)'
        ))
        db.session.execute(db.text('DELETE FROM alembic_version'))
        db.session.execute(db.text(
            "INSERT INTO alembic_version VALUES ('20260905_0027')"
        ))
        db.session.commit()
        reset_schema_capabilities()
        lifecycle_row(ids['ot'], create=True).estado_operacional = 'CERRADA'
        db.session.commit()
    blocked = client.patch(
        f"/api/v1/production/orders/{ids['ot']}/fabrication-dates",
        json={'fecha_fin_produccion': '2026-09-13'},
    )
    assert blocked.status_code == 409
    with app.app_context():
        db.session.execute(db.text('DROP TABLE IF EXISTS alembic_version'))
        db.session.commit()
        reset_schema_capabilities()
