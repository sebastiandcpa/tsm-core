"""El atraso de una OT se decide con el día de la planta, no con el del servidor.

El contenedor corre en UTC. Desde las 19:00 de Lima ``date.today()`` ya
devuelve el día siguiente, así que una OT que vence hoy aparecía «fuera de
fecha» en la tarde y «a tiempo» en la mañana, según qué pantalla calculara con
qué reloj. Aquí se congela el reloj a ambos lados de la medianoche UTC y se
exige la misma respuesta en el catálogo de OT, Producción, el Dashboard y
Planeamiento.
"""

from datetime import date, datetime, timezone

import pytest

import utils.plant_time as plant_time
from db_config import db
from models.catalogo_ot import CatalogoOT, OTPlanificacion
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema

DUE = date(2026, 10, 9)
#: 21:00 del 9 en Lima; el servidor ya está en el 10.
EVENING_IN_LIMA = datetime(2026, 10, 10, 2, 0, tzinfo=timezone.utc)
#: 01:00 del 10 en Lima: la OT ya venció.
AFTER_PLANT_MIDNIGHT = datetime(2026, 10, 10, 6, 0, tzinfo=timezone.utc)


class _FrozenClock(datetime):
    instant = EVENING_IN_LIMA

    @classmethod
    def now(cls, tz=None):
        return cls.instant if tz is None else cls.instant.astimezone(tz)


@pytest.fixture()
def clock(monkeypatch):
    # El único reloj vive en utils/clock.py (TSM-DB-001).
    monkeypatch.setattr('utils.clock.datetime', _FrozenClock)

    def set_instant(instant):
        _FrozenClock.instant = instant

    return set_instant


@pytest.fixture()
def due_today(app, ids, migrated_schema):
    with app.app_context():
        ensure_production_storage_schema()
        admin = db.session.get(Usuario, ids['users']['admin'])
        admin.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        order = db.session.get(CatalogoOT, ids['ot'])
        order.estado = 'En Proceso'
        order.fecha_iniciado = date(2026, 9, 1)
        order.fecha_termino = DUE
        db.session.add(OTPlanificacion(
            ot_id=order.item,
            # Inicio y fin el mismo día: «atrasada» por no haber empezado
            # tampoco puede adelantarse con el reloj del servidor.
            plan_inicio_fabricacion=DUE,
            plan_termino_fabricacion=DUE,
        ))
        db.session.commit()
    return ids


def _delay_everywhere(session, order_id):
    orders = session.get('/api/v1/orders?page=1&page_size=50').get_json()
    production = session.get('/api/v1/production/orders').get_json()
    dashboard = session.get('/api/v1/dashboard').get_json()['data']
    planning = session.get('/api/v1/planning/orders').get_json()['data']
    row = next(item for item in production['data'] if item['id'] == order_id)
    plan = next(item for item in planning['items'] if item['id'] == order_id)
    return {
        'catalogo': orders['summary']['fuera_de_fecha'] == 1,
        'produccion': 'DUE_DATE_PASSED' in row['attention_codes'],
        'produccion_resumen': production['summary']['delayed'] == 1,
        'dashboard': dashboard['summary']['delayed_orders'] == 1,
        'planeamiento': plan['risk'] == 'ATRASADA',
    }


def test_en_la_tarde_de_lima_la_ot_que_vence_hoy_no_esta_atrasada(client, login, due_today, clock):
    clock(EVENING_IN_LIMA)
    assert plant_time.plant_day() == DUE

    assert _delay_everywhere(login('admin'), due_today['ot']) == {
        'catalogo': False, 'produccion': False, 'produccion_resumen': False,
        'dashboard': False, 'planeamiento': False,
    }


def test_pasada_la_medianoche_de_la_planta_esta_atrasada_en_todas_partes(client, login, due_today, clock):
    clock(AFTER_PLANT_MIDNIGHT)

    assert _delay_everywhere(login('admin'), due_today['ot']) == {
        'catalogo': True, 'produccion': True, 'produccion_resumen': True,
        'dashboard': True, 'planeamiento': True,
    }


def test_una_fecha_de_trabajo_de_hoy_en_planta_no_es_futura(app, clock):
    from controllers.produccion_controller import ValidationError, _declared_work_date

    clock(datetime(2026, 10, 9, 13, 0, tzinfo=timezone.utc))  # 08:00 del 9 en Lima
    with app.app_context():
        assert _declared_work_date("2026-10-09") == date(2026, 10, 9)
        with pytest.raises(ValidationError, match='no puede ser futura'):
            _declared_work_date("2026-10-10")
