"""Comparación de horas: marcador frente a tareo por OT del obrero de producción.

Protege que los dos módulos sigan independientes —vincular no cambia horas,
bajas ni fichas—, que la pareja sugerida no se guarde sola, que sólo entre el
obrero de producción y que la comparación sea, por ahora, sólo del
administrador del sistema.
"""

from datetime import date, datetime, timedelta
from decimal import Decimal

import pytest

from db_config import db
from models.asistencia import AttendancePerson
from models.produccion import PersonalProduccion, PuestoProduccion, RegistroTareoProduccion
from models.usuario import PermisoSistema, RolSistema, Usuario
from utils.rbac_catalog import ROLE_SEED
from test_attendance_module import rrhh, terminal, _plant_iso, _auth  # noqa: F401


MONDAY = date(2026, 9, 21)
TUESDAY = MONDAY + timedelta(days=1)
RANGE = f'from={MONDAY.isoformat()}&to={TUESDAY.isoformat()}'


@pytest.fixture()
def comparer(app, client):
    """Administrador del sistema: ve la comparación y puede vincular fichas."""
    with app.app_context():
        user = Usuario(username='comparacion', nombre='Comparación', rol='viewer',
                       activo=True, password_hash='x')
        db.session.add(user)
        db.session.flush()
        role = RolSistema(clave='rol_comparacion', nombre='Comparación', activo=True)
        permissions = []
        for key in ('attendance.view', 'attendance.manage', 'attendance.labor.compare'):
            permission = PermisoSistema.query.filter_by(clave=key).first()
            if permission is None:
                permission = PermisoSistema(clave=key, nombre=key)
                db.session.add(permission)
            permissions.append(permission)
        db.session.add(role)
        role.permisos = permissions
        user.roles = [role]
        db.session.commit()
        user_id = user.id
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True
    return client


@pytest.fixture()
def plant(app, terminal):
    """El obrero del marcador y dos fichas de producción Telecom."""
    with app.app_context():
        person = db.session.get(AttendancePerson, terminal['person_id'])
        person.worker_category = 'OBRERO'
        person.created_at = datetime(2020, 1, 1)
        position = PuestoProduccion(codigo='SOLD', nombre='Soldador', activo=True)
        own = PersonalProduccion(nombre='Persona de prueba', nombre_clave='persona de prueba',
                                 documento_identidad='00000001', linea='TELECOM', activo=True)
        other = PersonalProduccion(nombre='Otro Trabajador', nombre_clave='otro trabajador',
                                   linea='TELECOM', activo=True)
        grating = PersonalProduccion(nombre='Carlos Grating', nombre_clave='carlos grating',
                                     linea='GRATING', activo=True)
        db.session.add_all([position, own, other, grating])
        db.session.commit()
        return {**terminal, 'own': own.id, 'other': other.id, 'grating': grating.id,
                'position': position.id}


def _tareo(app, personal_id, position_id, day, hours, kind='JORNAL'):
    with app.app_context():
        db.session.add(RegistroTareoProduccion(
            centro_costo='LIMPIEZA', personal_id=personal_id, puesto_ejecutado_id=position_id,
            fecha_trabajo=day, horas_trabajadas=Decimal(hours), tipo_hora=kind,
            origen='MANUAL_VALIDADO', activo=True,
        ))
        db.session.commit()


def _deliver(client, terminal, marks, person='1001', start=9000):
    events = [{'hikvision_person_id': person, 'occurred_at': _plant_iso(day, hour, minute),
               'hikvision_event_id': start + index, 'event_type': kind}
              for index, (day, hour, minute, kind) in enumerate(marks)]
    assert client.post('/api/v1/attendance/events', json={'events': events},
                       headers=_auth(terminal)).status_code == 201


def test_only_the_system_administrator_is_granted_the_comparison():
    holders = [key for key, _label, permissions in ROLE_SEED if 'attendance.labor.compare' in permissions]
    assert holders == ['administrador_sistema']


def test_the_comparison_needs_its_own_permission(rrhh, plant):
    response = rrhh.get(f'/api/v1/attendance/labor-comparison?{RANGE}')
    assert response.status_code == 403


def test_a_suggested_pair_is_never_saved_on_its_own(comparer, app, plant):
    response = comparer.get(f'/api/v1/attendance/labor-comparison?{RANGE}')
    assert response.status_code == 200
    row = response.get_json()['data']['people'][0]
    assert row['production'] is None
    assert row['suggestion']['id'] == plant['own']
    assert row['suggestion']['basis'] == 'DNI'
    assert row['days'][MONDAY.isoformat()]['labor_minutes'] is None
    with app.app_context():
        assert db.session.get(AttendancePerson, plant['person_id']).production_person_id is None


def test_linked_hours_are_compared_day_by_day_without_touching_either_side(comparer, client, app, plant):
    _deliver(client, plant, [(MONDAY, 7, 0, 'IN'), (MONDAY, 19, 0, 'OUT')])   # 8 h + 3 h extras
    _tareo(app, plant['own'], plant['position'], MONDAY, '8.000')
    _tareo(app, plant['own'], plant['position'], TUESDAY, '4.000')             # sin marcación
    saved = comparer.put(f'/api/v1/attendance/people/{plant["person_id"]}/production-link',
                         json={'production_person_id': plant['own']})
    assert saved.status_code == 200
    assert saved.get_json()['data']['production']['id'] == plant['own']

    data = comparer.get(f'/api/v1/attendance/labor-comparison?{RANGE}').get_json()['data']
    row = data['people'][0]
    monday, tuesday = row['days'][MONDAY.isoformat()], row['days'][TUESDAY.isoformat()]
    assert (monday['attendance_minutes'], monday['labor_minutes']) == (660, 480)
    assert (monday['difference_minutes'], monday['flag']) == (180, 'UNALLOCATED')
    assert (tuesday['attendance_minutes'], tuesday['labor_minutes'], tuesday['flag']) == (0, 240, 'NO_MARKS')
    assert row['totals'] == {'attendance_minutes': 660, 'labor_minutes': 720,
                             'difference_minutes': -60, 'flagged_days': 2}
    assert data['summary']['linked'] == 1
    # Ofrecer sólo Telecom (o sin línea): grating marca en su propio grupo.
    assert plant['grating'] not in {option['id'] for option in data['production_options']}

    with app.app_context():
        # Vincular no cambia ninguna ficha ni ninguna hora de los dos módulos.
        assert db.session.get(PersonalProduccion, plant['own']).activo is True
        assert RegistroTareoProduccion.query.filter_by(activo=True).count() == 2
        person = db.session.get(AttendancePerson, plant['person_id'])
        assert person.active is True and person.attendance_group == 'PRODUCTION'


def test_one_production_record_belongs_to_one_attendance_person(comparer, app, plant):
    with app.app_context():
        twin = AttendancePerson(hikvision_person_id='1002', name='Gemelo', attendance_group='PRODUCTION',
                                worker_category='OBRERO', active=True)
        office = AttendancePerson(hikvision_person_id='1003', name='Oficina', attendance_group='OFFICE_SAC',
                                  worker_category='EMPLEADO', active=True)
        db.session.add_all([twin, office])
        db.session.commit()
        twin_id, office_id = twin.id, office.id
    assert comparer.put(f'/api/v1/attendance/people/{plant["person_id"]}/production-link',
                        json={'production_person_id': plant['own']}).status_code == 200
    taken = comparer.put(f'/api/v1/attendance/people/{twin_id}/production-link',
                         json={'production_person_id': plant['own']})
    assert taken.status_code == 409
    not_eligible = comparer.put(f'/api/v1/attendance/people/{office_id}/production-link',
                                json={'production_person_id': plant['other']})
    assert not_eligible.status_code == 422
    grating = comparer.put(f'/api/v1/attendance/people/{twin_id}/production-link',
                           json={'production_person_id': plant['grating']})
    assert grating.status_code == 422
    cleared = comparer.put(f'/api/v1/attendance/people/{plant["person_id"]}/production-link',
                           json={'production_person_id': None})
    assert cleared.status_code == 200
    with app.app_context():
        assert db.session.get(AttendancePerson, plant['person_id']).production_person_id is None


def test_only_production_workers_enter_the_comparison(comparer, app, plant):
    with app.app_context():
        db.session.add_all([
            AttendancePerson(hikvision_person_id='1004', name='Sin categoría', attendance_group='PRODUCTION',
                             active=True, created_at=datetime(2020, 1, 1)),
            AttendancePerson(hikvision_person_id='1005', name='Obrero grating', attendance_group='GRATING',
                             worker_category='OBRERO', active=True, created_at=datetime(2020, 1, 1)),
            AttendancePerson(hikvision_person_id='1006', name='Empleado planta', attendance_group='PRODUCTION',
                             worker_category='EMPLEADO', active=True, created_at=datetime(2020, 1, 1)),
        ])
        db.session.commit()
    data = comparer.get(f'/api/v1/attendance/labor-comparison?{RANGE}').get_json()['data']
    assert [row['name'] for row in data['people']] == ['Persona de prueba']
    assert data['uncategorized'] == 1


def test_a_link_needs_the_roster_permission_too(app, client, plant):
    with app.app_context():
        user = Usuario(username='solo_compara', nombre='Solo compara', rol='viewer',
                       activo=True, password_hash='x')
        db.session.add(user)
        db.session.flush()
        role = RolSistema(clave='rol_solo_compara', nombre='Solo compara', activo=True)
        permission = PermisoSistema.query.filter_by(clave='attendance.labor.compare').first() \
            or PermisoSistema(clave='attendance.labor.compare', nombre='Comparar')
        db.session.add_all([role, permission])
        role.permisos = [permission]
        user.roles = [role]
        db.session.commit()
        user_id = user.id
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True
    assert client.get(f'/api/v1/attendance/labor-comparison?{RANGE}').status_code == 200
    response = client.put(f'/api/v1/attendance/people/{plant["person_id"]}/production-link',
                          json={'production_person_id': plant['own']})
    assert response.status_code == 403
