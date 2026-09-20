"""Lo que costó una OT, abierto por proceso y por persona."""

from datetime import date
from decimal import Decimal

from db_config import db
from models.produccion import (
    PersonalProduccion, ProcesoProduccion, PuestoProduccion,
)
from services.production_labor_service import (
    ProductionLaborService, order_labor_breakdown,
)

WORK_DATE = date(2026, 9, 21)


def _setup(app):
    with app.app_context():
        armado = ProcesoProduccion(
            codigo='arm-bd', nombre='Armado', orden=10,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        soldeo = ProcesoProduccion(
            codigo='sol-bd', nombre='Soldadura', orden=20,
            peso_default=Decimal('0'), controla_cantidad=True,
        )
        puesto = PuestoProduccion(codigo='ARM-BD', nombre='Armador')
        db.session.add_all([armado, soldeo, puesto])
        db.session.flush()
        con_jornal = PersonalProduccion(
            nombre='Jose Lamper', nombre_clave='jose lamper bd',
            puesto_principal_id=puesto.id,
            jornal_actual=Decimal('80'), horas_base_jornal=Decimal('8'),
        )
        # A esta persona le falta el jornal: sus horas existen y no valen nada.
        sin_jornal = PersonalProduccion(
            nombre='Neuber Curitima', nombre_clave='neuber curitima bd',
            puesto_principal_id=puesto.id,
        )
        db.session.add_all([con_jornal, sin_jornal])
        db.session.commit()
        return {
            'armado': armado.id, 'soldeo': soldeo.id,
            'con_jornal': con_jornal.id, 'sin_jornal': sin_jornal.id,
        }


def _register(ids, people, *, person, process, hours, hour_type=None):
    values = {
        'personal_id': people[person], 'ot_id': ids['ot'],
        'proceso_id': people[process], 'fecha_trabajo': WORK_DATE.isoformat(),
        'horas_trabajadas': hours,
    }
    if hour_type:
        values['tipo_hora'] = hour_type
    return ProductionLaborService.register_day_hours(
        values, actor_id=ids['users']['editor'],
    )


def test_las_horas_se_agrupan_por_proceso(app, ids):
    people = _setup(app)
    with app.app_context():
        _register(ids, people, person='con_jornal', process='armado', hours='8')
        _register(ids, people, person='sin_jornal', process='armado', hours='6')
        _register(ids, people, person='con_jornal', process='soldeo', hours='2')
        db.session.commit()

        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        armado, soldeo = breakdown['procesos']
        assert (armado['proceso'], armado['personas']) == ('Armado', 2)
        assert armado['horas_total'] == '14.000'
        # Las 2 horas de soldeo pasan la jornada de 8: son suplementarias.
        assert (soldeo['proceso'], soldeo['horas_extra']) == ('Soldadura', '2.000')
        assert soldeo['horas_jornal'] == '0.000'
        assert breakdown['totales']['horas_total'] == '16.000'
        assert breakdown['totales']['personas'] == 2


def test_las_horas_sin_costo_no_se_esconden(app, ids):
    """Un total que las incluyera aparentaría un gasto que no está completo."""
    people = _setup(app)
    with app.app_context():
        _register(ids, people, person='sin_jornal', process='armado', hours='5')
        db.session.commit()

        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        assert breakdown['sin_valorizar'] == {'horas': '5.000', 'registros': 1}
        assert breakdown['procesos'][0]['costo'] == '0.00'


def test_sin_permiso_el_costo_no_sale_del_servidor(app, ids):
    people = _setup(app)
    with app.app_context():
        _register(ids, people, person='con_jornal', process='armado', hours='8')
        db.session.commit()

        breakdown = order_labor_breakdown(ids['ot'], include_cost=False)
        assert 'costo' not in breakdown['procesos'][0]
        assert 'costo' not in breakdown['personas'][0]
        assert 'costo' not in breakdown['totales']
        assert breakdown['incluye_costo'] is False
        # Las horas sí: quien registra en planta necesita verlas.
        assert breakdown['procesos'][0]['horas_total'] == '8.000'


def test_el_desglose_por_persona_suma_sus_procesos(app, ids):
    people = _setup(app)
    with app.app_context():
        _register(ids, people, person='con_jornal', process='armado', hours='5')
        _register(ids, people, person='con_jornal', process='soldeo', hours='3')
        db.session.commit()

        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        assert len(breakdown['personas']) == 1
        fila = breakdown['personas'][0]
        assert (fila['nombre'], fila['procesos']) == ('Jose Lamper', 2)
        assert fila['horas_total'] == '8.000'
        assert fila['puesto'] == 'Armador'
        assert fila['dias'] == 1


def test_el_tipo_de_hora_pedido_manda_sobre_el_reparto(app, ids):
    """Las extra se completan más tarde, cuando aún no se llegó a 8 horas."""
    people = _setup(app)
    with app.app_context():
        registros = _register(
            ids, people, person='con_jornal', process='armado',
            hours='3', hour_type='H.S.',
        )
        db.session.commit()
        assert [record.tipo_hora for record in registros] == ['H.S.']

        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        assert breakdown['totales']['horas_extra'] == '3.000'
        assert breakdown['totales']['horas_jornal'] == '0.000'


def test_sin_tipo_pedido_las_primeras_ocho_siguen_siendo_jornal(app, ids):
    people = _setup(app)
    with app.app_context():
        _register(ids, people, person='con_jornal', process='armado', hours='10')
        db.session.commit()

        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        assert breakdown['totales']['horas_jornal'] == '8.000'
        assert breakdown['totales']['horas_extra'] == '2.000'


def test_una_ot_sin_tareo_responde_vacia_y_no_falla(app, ids):
    _setup(app)
    with app.app_context():
        breakdown = order_labor_breakdown(ids['ot'], include_cost=True)
        assert breakdown['procesos'] == []
        assert breakdown['totales']['horas_total'] == '0.000'
        assert breakdown['totales']['personas'] == 0
