"""Tareo diario de planta: horas imputadas a la OT y su proceso.

El registro real de planta conoce persona, OT, proceso, fecha y horas. El
elemento concreto casi nunca se sabe, y por eso no se exige ni se inventa.
"""

from datetime import date
from decimal import Decimal

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import (
    PersonalProduccion, ProcesoProduccion, PuestoProduccion, RegistroTareoProduccion,
)
from services.production_labor_service import (
    ProductionLaborError, ProductionLaborService, daily_labor, labor_metrics,
    split_day_hours, surcharge_for,
)


def _plant_setup(app, *, jornal='80.00'):
    with app.app_context():
        process = ProcesoProduccion(
            codigo='armado-d', nombre='Armado', orden=30,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        position = PuestoProduccion(codigo='ARMADOR-D', nombre='Armador')
        db.session.add_all([process, position])
        db.session.flush()
        person = PersonalProduccion(
            nombre='Genaro Capcha', nombre_clave='genaro capcha',
            codigo_trabajador='131', documento_identidad='40029215', linea='TELECOM',
            puesto_principal_id=position.id,
            jornal_actual=Decimal(jornal) if jornal else None,
            horas_base_jornal=Decimal('8.000') if jornal else None,
        )
        db.session.add(person)
        db.session.commit()
        return {
            'person': person.id, 'position': position.id, 'process': process.id,
        }


def _values(context, order_id, **overrides):
    payload = {
        'personal_id': context['person'],
        'ot_id': order_id,
        'proceso_id': context['process'],
        'fecha_trabajo': '2026-09-21',
        'horas_trabajadas': '6',
    }
    payload.update(overrides)
    return payload


def test_horas_se_imputan_a_la_ot_y_al_proceso_sin_elemento(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        record = ProductionLaborService.create(
            _values(context, ids['ot']), actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert record.avance_id is None
        assert record.ot_id == ids['ot']
        assert record.proceso_id == context['process']
        assert record.tipo_hora == 'JORNAL'
        # El puesto ejecutado se toma del principal de la persona: en planta
        # nadie lo escribe salvo que ese día haya hecho otro trabajo.
        assert record.puesto_ejecutado_id == context['position']
        assert Decimal(record.costo_hora_snapshot) == Decimal('10.0000')
        assert Decimal(record.costo_mano_obra_snapshot) == Decimal('60.00')
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('6.000')


def test_la_jornada_de_8_horas_separa_sola_el_jornal_de_las_extras(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        # Primera carga del día: 6 horas, todas dentro de la jornada.
        primero = ProductionLaborService.register_day_hours(
            _values(context, ids['ot'], horas_trabajadas='6'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert [(r.tipo_hora, str(Decimal(r.horas_trabajadas))) for r in primero] == [
            ('JORNAL', '6.000'),
        ]

        # La segunda carga cruza las 8: completa la jornada y abre las extras.
        # Al ser la misma OT y proceso, el jornal suma sobre la fila que ya
        # existía en vez de repetirla.
        segundo = ProductionLaborService.register_day_hours(
            _values(context, ids['ot'], horas_trabajadas='4'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert [(r.tipo_hora, str(Decimal(r.horas_trabajadas))) for r in segundo] == [
            ('JORNAL', '8.000'), ('H.S.', '2.000'),
        ]

        # Con la jornada ya completa, todo lo que sigue es hora extra.
        tercero = ProductionLaborService.register_day_hours(
            _values(context, ids['ot'], horas_trabajadas='1'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert [(r.tipo_hora, str(Decimal(r.horas_trabajadas))) for r in tercero] == [
            ('H.S.', '3.000'),
        ]

        records, totals = daily_labor(date(2026, 9, 21))
        # Dos filas, no cinco: una de jornal y una de extras.
        assert len(records) == 2
        assert totals[0]['horas'] == '11.000'


def test_el_reparto_no_inventa_filas_vacias(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        assert split_day_hours(context['person'], date(2026, 9, 21), Decimal('8')) == [
            ('JORNAL', Decimal('8')),
        ]


def test_la_ot_es_obligatoria_y_el_proceso_tambien(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        sin_ot = _values(context, None)
        sin_ot.pop('ot_id')
        try:
            ProductionLaborService.create(sin_ot, actor_id=ids['users']['editor'])
        except ProductionLaborError as exc:
            assert 'OT' in str(exc)
        else:  # pragma: no cover - la validación debe fallar
            raise AssertionError('se registró tareo sin OT')

        sin_proceso = _values(context, ids['ot'])
        sin_proceso.pop('proceso_id')
        try:
            ProductionLaborService.create(sin_proceso, actor_id=ids['users']['editor'])
        except ProductionLaborError as exc:
            assert 'proceso_id' in str(exc)
        else:  # pragma: no cover
            raise AssertionError('se registró tareo sin proceso')


def test_el_mismo_dia_ot_y_proceso_no_se_registra_dos_veces(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        ProductionLaborService.create(
            _values(context, ids['ot']), actor_id=ids['users']['editor'],
        )
        db.session.commit()
        try:
            ProductionLaborService.create(
                _values(context, ids['ot'], horas_trabajadas='2'),
                actor_id=ids['users']['editor'],
            )
        except ProductionLaborError as exc:
            assert 'ya tiene horas registradas' in str(exc)
        else:  # pragma: no cover
            raise AssertionError('se duplicó el registro del día')

        # Las horas suplementarias del mismo trabajo sí son otra fila: la
        # planilla las separa del jornal.
        extra = ProductionLaborService.create(
            _values(context, ids['ot'], horas_trabajadas='3', tipo_hora='H.S.'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert extra.tipo_hora == 'H.S.'


def test_un_total_diario_imposible_se_rechaza(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        ProductionLaborService.create(
            _values(context, ids['ot'], horas_trabajadas='11'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        try:
            ProductionLaborService.create(
                _values(context, ids['ot'], horas_trabajadas='7', tipo_hora='H.S.'),
                actor_id=ids['users']['editor'],
            )
        except ProductionLaborError as exc:
            assert '18' in str(exc)
        else:  # pragma: no cover
            raise AssertionError('se aceptaron 18 horas en un día')


def test_el_domingo_recarga_el_costo_pero_nunca_las_horas(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        # 2026-09-20 es domingo; 2026-09-21, lunes.
        assert surcharge_for(date(2026, 9, 20)) == Decimal('1.50')
        assert surcharge_for(date(2026, 9, 21)) == Decimal('1.00')
        record = ProductionLaborService.create(
            _values(context, ids['ot'], fecha_trabajo='2026-09-20', horas_trabajadas='8'),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert Decimal(record.horas_trabajadas) == Decimal('8.000')
        assert Decimal(record.factor_recargo) == Decimal('1.50')
        assert Decimal(record.costo_hora_snapshot) == Decimal('15.0000')
        assert Decimal(record.costo_mano_obra_snapshot) == Decimal('120.00')


def test_sin_jornal_las_horas_se_registran_y_quedan_pendientes_de_valorizar(app, ids):
    context = _plant_setup(app, jornal=None)
    with app.app_context():
        record = ProductionLaborService.create(
            _values(context, ids['ot']), actor_id=ids['users']['editor'],
        )
        db.session.commit()
        assert Decimal(record.horas_trabajadas) == Decimal('6.000')
        assert record.costo_mano_obra_snapshot is None
        assert record.to_dict()['pendiente_valorizar'] is True
        assert labor_metrics(order_id=ids['ot'])['unpriced_records'] == 1


def test_el_resumen_del_dia_totaliza_por_persona(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        other = PersonalProduccion(
            nombre='Ana Ruiz', nombre_clave='ana ruiz',
            puesto_principal_id=context['position'],
            jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'),
        )
        db.session.add(other)
        db.session.flush()
        ProductionLaborService.create(
            _values(context, ids['ot'], horas_trabajadas='6'),
            actor_id=ids['users']['editor'],
        )
        ProductionLaborService.create(
            _values(context, ids['ot'], horas_trabajadas='3', tipo_hora='H.S.'),
            actor_id=ids['users']['editor'],
        )
        ProductionLaborService.create(
            _values(context, ids['ot'], horas_trabajadas='8', personal_id=other.id),
            actor_id=ids['users']['editor'],
        )
        db.session.commit()
        records, totals = daily_labor(date(2026, 9, 21))
        assert len(records) == 3
        assert totals == [
            {'personal_id': other.id, 'nombre': 'Ana Ruiz', 'horas': '8.000', 'registros': 1},
            {'personal_id': context['person'], 'nombre': 'Genaro Capcha',
             'horas': '9.000', 'registros': 2},
        ]


def test_el_coordinador_de_planta_registra_horas_y_no_ve_dinero(app, client, ids, login):
    context = _plant_setup(app)
    with app.app_context():
        from models.usuario import RolSistema, Usuario
        from utils.production_schema import ensure_production_storage_schema
        # Los roles del catálogo se siembran junto con el esquema productivo.
        ensure_production_storage_schema()
        role = RolSistema.query.filter_by(clave='produccion_planta').one()
        coordinator = db.session.get(Usuario, ids['users']['editor'])
        coordinator.roles = [role]
        db.session.commit()
        assert coordinator.has_permission('production.labor.manage')
        assert not coordinator.has_permission('production.labor_cost.view')

    login('editor')

    roster = client.get('/api/v1/production/labor/roster')
    assert roster.status_code == 200
    catalog = roster.get_json()['data']
    assert [person['codigo_trabajador'] for person in catalog['personal']] == ['131']
    assert 'jornal_actual' not in catalog['personal'][0]
    assert catalog['ots'][0]['ot'] == '2026-TEST'

    created = client.post('/api/v1/production/labor', json=_values(context, ids['ot']))
    assert created.status_code == 201
    payload = created.get_json()['data']
    assert payload['ot_id'] == ids['ot']
    assert payload['tipo_hora'] == 'JORNAL'
    # Registra horas sin ver un solo sol.
    assert 'costo_mano_obra_snapshot' not in payload
    assert 'jornal_snapshot' not in payload

    day = client.get('/api/v1/production/labor/daily?fecha=2026-09-21')
    assert day.status_code == 200
    body = day.get_json()['data']
    assert body['totales_por_persona'][0]['horas'] == '6.000'
    assert 'costo_mano_obra_snapshot' not in body['registros'][0]


def test_las_horas_sin_ot_van_a_un_centro_de_costo(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        # Limpieza de nave: horas reales que no pertenecen a ninguna OT.
        registros = ProductionLaborService.register_day_hours({
            'personal_id': context['person'],
            'centro_costo': 'CCO-002',
            'fecha_trabajo': '2026-09-21',
            'horas_trabajadas': '4',
        }, actor_id=ids['users']['editor'])
        db.session.commit()
        assert len(registros) == 1
        registro = registros[0]
        assert registro.centro_costo == 'CCO-002'
        assert registro.ot_id is None
        assert registro.proceso_id is None
        # Esas horas no se cargan a ninguna OT.
        assert labor_metrics(order_id=ids['ot'])['man_hours'] == Decimal('0.000')

        # Un centro de costo que no existe se rechaza en lugar de guardarse.
        try:
            ProductionLaborService.register_day_hours({
                'personal_id': context['person'], 'centro_costo': 'INVENTADO',
                'fecha_trabajo': '2026-09-21', 'horas_trabajadas': '1',
            }, actor_id=ids['users']['editor'])
        except ProductionLaborError as exc:
            assert 'centro' in str(exc).lower()
        else:  # pragma: no cover
            raise AssertionError('se aceptó un centro de costo inexistente')


def test_no_se_imputa_a_una_ot_y_a_un_centro_de_costo_a_la_vez(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        try:
            ProductionLaborService.register_day_hours({
                'personal_id': context['person'], 'ot_id': ids['ot'],
                'centro_costo': 'CCO-002', 'proceso_id': context['process'],
                'fecha_trabajo': '2026-09-21', 'horas_trabajadas': '3',
            }, actor_id=ids['users']['editor'])
        except ProductionLaborError as exc:
            assert 'no a los dos' in str(exc)
        else:  # pragma: no cover
            raise AssertionError('se imputaron las mismas horas a dos destinos')


def test_una_ot_archivada_no_admite_tareo(app, ids):
    context = _plant_setup(app)
    with app.app_context():
        order = db.session.get(CatalogoOT, ids['ot'])
        order.archivado = True
        db.session.commit()
        try:
            ProductionLaborService.create(
                _values(context, ids['ot']), actor_id=ids['users']['editor'],
            )
        except ProductionLaborError as exc:
            assert 'OT no está disponible' in str(exc)
        else:  # pragma: no cover
            raise AssertionError('se registró tareo contra una OT archivada')
        finally:
            order.archivado = False
            db.session.commit()
        assert RegistroTareoProduccion.query.count() == 0
