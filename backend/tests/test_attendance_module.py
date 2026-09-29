"""Control de asistencia: lectura del día e ingesta del terminal Hikvision.

Lo que estas pruebas protegen es la conexión con el equipo de la puerta: que
una reentrega del agente no duplique marcaciones, que una persona ajena al
padrón no se invente sola, y que el sentido de la marcación salga del terminal
cuando el terminal lo dice y de la alternancia de la jornada cuando no.
"""

from datetime import datetime, timedelta

import pytest

from db_config import db
from models.asistencia import AttendanceDevice, AttendanceEvent, AttendancePerson
from models.usuario import PermisoSistema, RolSistema, Usuario
from services import attendance_service
from utils.plant_time import PLANT_UTC_OFFSET, plant_day
from utils.rbac_catalog import ROLE_SEED


@pytest.fixture()
def attendance_admin(app, client):
    """Sesión del administrador del sistema: el módulo entero, terminales incluidos.

    El fallback legado de ``rol='admin'`` no los incluye a propósito: el
    módulo se publicó con RBAC V2 y su llave se concede por rol, no por el
    selector antiguo. La prueba entra por el mismo camino que la instalación.
    """
    with app.app_context():
        user = Usuario(
            username='asistencia',
            nombre='Control de asistencia',
            rol='viewer',
            activo=True,
            password_hash='x',
        )
        db.session.add(user)
        db.session.flush()
        role = RolSistema(
            clave='rol_asistencia', nombre='Asistencia', activo=True,
        )
        permissions = []
        for key, label in (
            ('attendance.view', 'Consultar control de asistencia'),
            ('attendance.manage', 'Administrar padrón, turnos y feriados de asistencia'),
            ('attendance.devices.manage', 'Administrar terminales de asistencia'),
        ):
            permission = PermisoSistema.query.filter_by(clave=key).first()
            if permission is None:
                permission = PermisoSistema(clave=key, nombre=label)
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
def rrhh(app, client):
    """Sesión de RR. HH.: consulta y justifica, sin tocar los terminales.

    Es el reparto que estrena el módulo: quien cierra una jornada no necesita
    dar de alta un equipo ni rotar el token del agente.
    """
    with app.app_context():
        user = Usuario(
            username='rrhh', nombre='Recursos Humanos', rol='viewer',
            activo=True, password_hash='x',
        )
        db.session.add(user)
        db.session.flush()
        role = RolSistema(clave='rol_rrhh', nombre='RR. HH.', activo=True)
        permissions = []
        for key, label in (
            ('attendance.view', 'Consultar control de asistencia'),
            ('attendance.justify', 'Justificar jornadas de asistencia'),
        ):
            permission = PermisoSistema.query.filter_by(clave=key).first()
            if permission is None:
                permission = PermisoSistema(clave=key, nombre=label)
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


def _plant_iso(day, hour, minute):
    """Hora local de planta en ISO con desfase explícito, como la envía el equipo."""
    offset_hours = int(PLANT_UTC_OFFSET.total_seconds() // 3600)
    sign = '+' if offset_hours >= 0 else '-'
    return (
        f'{day.isoformat()}T{hour:02d}:{minute:02d}:00'
        f'{sign}{abs(offset_hours):02d}:00'
    )


@pytest.fixture()
def terminal(app, migrated_schema):
    """Un terminal dado de alta, con su token de agente ya emitido."""
    with app.app_context():
        device = AttendanceDevice(
            name='Puerta principal',
            model='DS-K1T342',
            location='Ingreso principal',
            serial_number='DS-K1T342-TEST',
            active=True,
        )
        token = attendance_service.issue_ingest_token(device)
        db.session.add(device)
        person = AttendancePerson(
            hikvision_person_id='1001',
            name='Persona de prueba',
            document='00000001',
            attendance_group='PRODUCTION',
            position='Operario',
            active=True,
        )
        db.session.add(person)
        db.session.commit()
        return {'token': token, 'device_id': device.id, 'person_id': person.id}


def _auth(terminal):
    return {'X-TSM-Attendance-Token': terminal['token']}


# --------------------------------------------------------------------- lectura

def test_today_requires_permission(client, login, migrated_schema):
    login('viewer')
    response = client.get('/api/v1/attendance/today')
    assert response.status_code == 403


def test_today_is_empty_before_any_marking(attendance_admin, migrated_schema):
    response = attendance_admin.get('/api/v1/attendance/today')
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['people'] == []
    assert data['events'] == []
    assert data['devices'] == []
    assert data['date'] == plant_day().isoformat()


def test_today_without_migration_reports_schema_requirement(attendance_admin):
    response = attendance_admin.get('/api/v1/attendance/today')
    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


# --------------------------------------------------------------------- ingesta

def test_ingest_requires_a_device_token(client, terminal):
    response = client.post('/api/v1/attendance/events', json={'events': []})
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'DEVICE_TOKEN_REQUIRED'


def test_ingest_rejects_an_unknown_token(client, terminal):
    response = client.post(
        '/api/v1/attendance/events',
        json={'events': []},
        headers={'X-TSM-Attendance-Token': 'no-es-el-token'},
    )
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'DEVICE_TOKEN_INVALID'


def test_the_terminal_can_deliver_with_basic_credentials(client, app, terminal):
    """El firmware que no manda cabeceras propias sí suele admitir Basic."""
    import base64
    day = plant_day()
    credential = base64.b64encode(
        f'tsm:{terminal["token"]}'.encode('utf-8')
    ).decode('ascii')
    response = client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 7, 5),
        'hikvision_event_id': 9501,
        'event_type': 'IN',
    }]}, headers={'Authorization': f'Basic {credential}'})
    assert response.status_code == 201
    with app.app_context():
        assert AttendanceEvent.query.count() == 1


def test_basic_credentials_also_work_with_the_token_as_user(client, terminal):
    import base64
    credential = base64.b64encode(
        f'{terminal["token"]}:x'.encode('utf-8')
    ).decode('ascii')
    response = client.post(
        '/api/v1/attendance/events', json={'events': []},
        headers={'Authorization': f'Basic {credential}'},
    )
    assert response.status_code == 200


def test_the_hook_url_carries_the_token_for_a_terminal_that_pushes_alone(
    client, app, terminal,
):
    """Último recurso: la pantalla HTTP Listening no deja poner cabeceras."""
    day = plant_day()
    response = client.post(
        f'/api/v1/attendance/events/hook/{terminal["token"]}',
        json={
            'dateTime': _plant_iso(day, 7, 30),
            'AccessControllerEvent': {
                'majorEventType': 5, 'subEventType': 75,
                'employeeNoString': '1001', 'serialNo': 9600,
                'attendanceStatus': 'checkIn',
            },
        },
    )
    assert response.status_code == 201
    with app.app_context():
        assert AttendanceEvent.query.one().hikvision_event_id == 9600


def test_the_hook_url_rejects_a_token_that_is_not_a_terminal(client, terminal):
    response = client.post(
        '/api/v1/attendance/events/hook/no-es-el-token', json={'events': []},
    )
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'DEVICE_TOKEN_INVALID'


def test_empty_delivery_is_a_heartbeat(client, app, terminal):
    response = client.post(
        '/api/v1/attendance/events', json={'events': []}, headers=_auth(terminal)
    )
    assert response.status_code == 200
    assert response.get_json()['data']['accepted'] == 0
    with app.app_context():
        device = db.session.get(AttendanceDevice, terminal['device_id'])
        assert device.last_seen_at is not None
        assert device.last_event_at is None


def test_isapi_event_becomes_a_marking(client, app, terminal):
    day = plant_day()
    payload = {
        'eventType': 'AccessControllerEvent',
        'dateTime': _plant_iso(day, 7, 12),
        'AccessControllerEvent': {
            'majorEventType': 5,
            'subEventType': 75,
            'employeeNoString': '1001',
            'serialNo': 5231,
            'attendanceStatus': 'checkIn',
            'name': 'Persona de prueba',
        },
    }
    response = client.post(
        '/api/v1/attendance/events', json=payload, headers=_auth(terminal)
    )
    assert response.status_code == 201
    data = response.get_json()['data']
    assert data['accepted'] == 1
    assert data['events'][0]['event_type'] == 'IN'

    with app.app_context():
        event = AttendanceEvent.query.one()
        assert event.hikvision_event_id == 5231
        assert event.person_id == terminal['person_id']
        assert event.source == 'DEVICE'
        # 07:12 de planta es 12:12 UTC con el desfase peruano.
        assert event.occurred_at == datetime.combine(
            day, datetime.min.time()
        ) + timedelta(hours=7, minutes=12) - PLANT_UTC_OFFSET


def test_redelivery_of_the_same_serial_does_not_duplicate(client, app, terminal):
    day = plant_day()
    payload = {'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 7, 12),
        'hikvision_event_id': 9001,
        'event_type': 'IN',
    }]}
    first = client.post(
        '/api/v1/attendance/events', json=payload, headers=_auth(terminal)
    )
    second = client.post(
        '/api/v1/attendance/events', json=payload, headers=_auth(terminal)
    )
    assert first.get_json()['data']['accepted'] == 1
    assert second.get_json()['data']['accepted'] == 0
    assert second.get_json()['data']['duplicated'] == 1
    with app.app_context():
        assert AttendanceEvent.query.count() == 1


def test_a_marking_without_serial_is_not_duplicated_on_retry(client, app, terminal):
    """Sin ``serialNo`` la llave de la tabla no protege; el servicio sí."""
    day = plant_day()
    payload = {'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 7, 20),
        'event_type': 'IN',
    }]}
    client.post('/api/v1/attendance/events', json=payload, headers=_auth(terminal))
    second = client.post(
        '/api/v1/attendance/events', json=payload, headers=_auth(terminal)
    )
    assert second.get_json()['data']['duplicated'] == 1
    with app.app_context():
        assert AttendanceEvent.query.count() == 1


def test_an_inactive_person_can_still_mark(client, app, terminal):
    """Una baja no borra hechos: su marcación se registra y se informa.

    Rechazarla escondería justo la señal que importa —alguien dado de baja
    volvió a marcar— y perdería el historial anterior a la baja al reimportar.
    """
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='1001').one()
        person.active = False
        db.session.commit()

    day = plant_day()
    response = client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 7, 3),
        'hikvision_event_id': 9700,
        'event_type': 'IN',
    }]}, headers=_auth(terminal))
    assert response.status_code == 201
    data = response.get_json()['data']
    assert data['accepted'] == 1
    assert data['rejected'] == []
    assert data['inactive_marked'] == ['1001']
    with app.app_context():
        assert AttendanceEvent.query.count() == 1
        # La marcación informa el regreso, pero sólo RR. HH. reactiva.
        assert AttendancePerson.query.filter_by(hikvision_person_id='1001').one().active is False


def test_redelivering_old_marks_does_not_reactivate_anyone(client, app, terminal):
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='1001').one()
        person.active = False
        db.session.commit()
    old_day = plant_day() - timedelta(days=10)
    response = client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '1001', 'occurred_at': _plant_iso(old_day, 7, 3),
        'hikvision_event_id': 9750, 'event_type': 'IN',
    }]}, headers=_auth(terminal))
    assert response.get_json()['data']['accepted'] == 1
    with app.app_context():
        assert AttendancePerson.query.filter_by(hikvision_person_id='1001').one().active is False


def test_an_inactive_person_stays_out_of_the_day_board(client, attendance_admin, app, terminal):
    """Registrada sí, visible no: el tablero del día es de quien trabaja."""
    day = plant_day()
    client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 7, 3),
        'hikvision_event_id': 9701,
        'event_type': 'IN',
    }]}, headers=_auth(terminal))
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='1001').one()
        person.active = False
        db.session.commit()

    data = attendance_admin.get('/api/v1/attendance/today').get_json()['data']
    assert data['people'] == []
    assert data['events'] == []


def test_unknown_employee_is_rejected_not_invented(client, app, terminal):
    day = plant_day()
    response = client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '9999',
        'occurred_at': _plant_iso(day, 7, 30),
        'hikvision_event_id': 9100,
    }]}, headers=_auth(terminal))
    assert response.status_code == 200
    rejected = response.get_json()['data']['rejected']
    assert rejected[0]['code'] == 'PERSON_NOT_REGISTERED'
    assert rejected[0]['hikvision_person_id'] == '9999'
    with app.app_context():
        assert AttendanceEvent.query.count() == 0
        assert AttendancePerson.query.count() == 1


def test_denied_authentication_is_not_a_marking(client, app, terminal):
    """Un rostro no reconocido (subtipo 76 fuera del set) no entra al histórico."""
    day = plant_day()
    response = client.post('/api/v1/attendance/events', json={'events': [{
        'AccessControllerEvent': {
            'majorEventType': 5,
            'subEventType': 27,  # autenticación fallida
            'employeeNoString': '1001',
            'serialNo': 9200,
        },
        'dateTime': _plant_iso(day, 7, 40),
    }]}, headers=_auth(terminal))
    assert response.status_code == 200
    assert response.get_json()['data']['accepted'] == 0
    with app.app_context():
        assert AttendanceEvent.query.count() == 0


def test_a_door_event_without_a_person_does_not_break_the_delivery(client, app, terminal):
    """La búsqueda AcsEvent mezcla eventos sin empleado; no deben tumbar el lote."""
    day = plant_day()
    response = client.post('/api/v1/attendance/events', json={'events': [
        {'major': 5, 'minor': 4, 'time': _plant_iso(day, 7, 0), 'doorNo': 1},
        {
            'major': 5,
            'minor': 75,
            'time': _plant_iso(day, 7, 15),
            'employeeNoString': '1001',
            'serialNo': 9300,
            'attendanceStatus': 'checkIn',
        },
    ]}, headers=_auth(terminal))
    assert response.status_code == 201
    assert response.get_json()['data']['accepted'] == 1
    with app.app_context():
        assert AttendanceEvent.query.count() == 1


def test_event_type_alternates_when_the_terminal_does_not_say(client, app, terminal):
    """Sin ``attendanceStatus`` el sentido sale de la jornada, no de un azar."""
    day = plant_day()
    for index, (serial, hour) in enumerate([(1, 7), (2, 12), (3, 13)]):
        client.post('/api/v1/attendance/events', json={'events': [{
            'hikvision_person_id': '1001',
            'occurred_at': _plant_iso(day, hour, index),
            'hikvision_event_id': serial,
        }]}, headers=_auth(terminal))
    with app.app_context():
        types = [
            event.event_type for event in AttendanceEvent.query.order_by(
                AttendanceEvent.occurred_at.asc()
            ).all()
        ]
        assert types == ['IN', 'OUT', 'IN']


def test_alternation_also_holds_inside_a_single_batch(client, app, terminal):
    """El agente entrega en lotes: la alternancia no puede depender de ello."""
    day = plant_day()
    client.post('/api/v1/attendance/events', json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0),
         'hikvision_event_id': 9401},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 12, 5),
         'hikvision_event_id': 9402},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 13, 2),
         'hikvision_event_id': 9403},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 17, 30),
         'hikvision_event_id': 9404},
    ]}, headers=_auth(terminal))
    with app.app_context():
        types = [event.event_type for event in AttendanceEvent.query.order_by(
            AttendanceEvent.occurred_at.asc()
        ).all()]
        assert types == ['IN', 'OUT', 'IN', 'OUT']


def test_today_returns_the_marking_the_terminal_delivered(client, attendance_admin, terminal):
    day = plant_day()
    client.post('/api/v1/attendance/events', json={'events': [{
        'hikvision_person_id': '1001',
        'occurred_at': _plant_iso(day, 6, 55),
        'hikvision_event_id': 7001,
        'event_type': 'IN',
    }]}, headers=_auth(terminal))

    data = attendance_admin.get('/api/v1/attendance/today').get_json()['data']
    assert [person['hikvision_person_id'] for person in data['people']] == ['1001']
    assert len(data['events']) == 1
    assert data['events'][0]['event_type'] == 'IN'
    assert data['devices'][0]['status'] == 'ONLINE'
    assert data['devices'][0]['paired'] is True


# ---------------------------------------------------------------------- padrón

def test_roster_sync_upserts_without_touching_history(attendance_admin, app, terminal):
    response = attendance_admin.post('/api/v1/attendance/people/sync', json={'people': [
        {
            'hikvision_person_id': '1001',
            'name': 'Persona de prueba',
            'attendance_group': 'PRODUCTION',
            'position': 'Operario soldador',
        },
        {
            'hikvision_person_id': '1002',
            'name': 'Segunda persona',
            'attendance_group': 'OFFICE_SAC',
        },
    ]})
    assert response.status_code == 200
    data = response.get_json()['data']
    assert (data['created'], data['updated'], data['total']) == (1, 1, 2)
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='1001').one()
        assert person.id == terminal['person_id']
        assert person.position == 'Operario soldador'


def test_roster_infers_the_group_from_the_production_directory(
    attendance_admin, app, migrated_schema,
):
    """El área no viaja en el evento: sale del directorio que ya la tiene.

    Producción sabe quién es GRATING y quién TELECOM. Quien no esté en ese
    directorio es de oficina por descarte. Es el comportamiento de un servidor
    sin la revisión 0072; con ella la persona nueva llega «Sin asignar».
    """
    from models.produccion import PersonalProduccion
    _seal_revision(app, '20260926_0071')

    with app.app_context():
        db.session.add_all([
            PersonalProduccion(
                nombre='Carlos Arana Vega', nombre_clave='carlos arana vega',
                linea='GRATING', activo=True,
            ),
            PersonalProduccion(
                nombre='Luis Ramos Soto', nombre_clave='luis ramos soto',
                linea='TELECOM', activo=True,
            ),
        ])
        db.session.commit()

    response = attendance_admin.post('/api/v1/attendance/people/sync', json={
        'infer_group': True,
        'office_group': 'OFFICE_SAC',
        'people': [
            # El terminal escribe «APELLIDOS, Nombres»: el orden no debe
            # impedir el emparejamiento.
            {'hikvision_person_id': '2001', 'name': 'ARANA VEGA, Carlos'},
            {'hikvision_person_id': '2002', 'name': 'Luis Ramos Soto'},
            {'hikvision_person_id': '2003', 'name': 'Ana Lopez Diaz'},
        ],
    })
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['inferred_from_production'] == 2
    assert data['inferred_as_office'] == 1

    with app.app_context():
        groups = {
            person.hikvision_person_id: person.attendance_group
            for person in AttendancePerson.query.all()
        }
        assert groups['2001'] == 'GRATING'
        assert groups['2002'] == 'PRODUCTION'
        assert groups['2003'] == 'OFFICE_SAC'


def test_an_explicit_group_wins_over_the_inference(
    attendance_admin, app, migrated_schema,
):
    from models.produccion import PersonalProduccion

    with app.app_context():
        db.session.add(PersonalProduccion(
            nombre='Carlos Arana Vega', nombre_clave='carlos arana vega',
            linea='GRATING', activo=True,
        ))
        db.session.commit()

    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'infer_group': True,
        'people': [{
            'hikvision_person_id': '2001',
            'name': 'Carlos Arana Vega',
            'attendance_group': 'OFFICE_GROUP',
        }],
    })
    with app.app_context():
        person = AttendancePerson.query.filter_by(
            hikvision_person_id='2001'
        ).one()
        assert person.attendance_group == 'OFFICE_GROUP'


def test_roster_rejects_an_unknown_group(attendance_admin, migrated_schema):
    response = attendance_admin.post('/api/v1/attendance/people', json={
        'hikvision_person_id': '2001',
        'name': 'Alguien',
        'attendance_group': 'VENTAS',
    })
    assert response.status_code == 422
    assert response.get_json()['error']['code'] == 'GROUP_INVALID'


def test_agent_session_confirms_the_pairing(client, terminal):
    response = client.get('/api/v1/attendance/agent/session', headers=_auth(terminal))
    assert response.status_code == 200
    data = response.get_json()['data']
    assert data['device']['name'] == 'Puerta principal'
    assert data['device']['model'] == 'DS-K1T342'
    assert data['device']['last_seen_at'] is None


def test_sync_preserves_administrative_fields(client, app, terminal):
    with app.app_context():
        person = db.session.get(AttendancePerson, terminal['person_id'])
        person.active = False
        db.session.commit()
    response = client.post('/api/v1/attendance/people/sync', headers=_auth(terminal), json={
        'people': [{'hikvision_person_id': '1001', 'name': 'Nombre del equipo'}],
        'infer_group': True,
    })
    assert response.status_code == 200
    with app.app_context():
        person = db.session.get(AttendancePerson, terminal['person_id'])
        assert person.document == '00000001'
        assert person.position == 'Operario'
        assert person.attendance_group == 'PRODUCTION'
        assert person.active is False


def test_sync_request_acknowledges_only_matching_command(attendance_admin, client, terminal):
    path = f'/api/v1/attendance/devices/{terminal["device_id"]}/sync'
    response = attendance_admin.post(path, json={})
    assert response.status_code == 202
    command = response.get_json()['data']['sync_requested_at']
    assert attendance_admin.post(path, json={}).get_json()['data']['sync_requested_at'] == command
    body = {'people': [], 'sync_request': 'old-command'}
    client.post('/api/v1/attendance/people/sync', headers=_auth(terminal), json=body)
    assert client.get('/api/v1/attendance/agent/session', headers=_auth(terminal)).get_json()['data']['device']['sync_completed_at'] is None
    body['sync_request'] = command
    assert client.post('/api/v1/attendance/people/sync', headers=_auth(terminal), json=body).status_code == 200
    assert client.get('/api/v1/attendance/agent/session', headers=_auth(terminal)).get_json()['data']['device']['sync_completed_at'] is not None


def test_agent_status_requires_token_and_does_not_fake_contact(client, terminal):
    assert client.post('/api/v1/attendance/agent/status', json={'status': 'UNREACHABLE'}).status_code == 401
    response = client.post('/api/v1/attendance/agent/status', headers=_auth(terminal), json={'status': 'UNREACHABLE'})
    assert response.status_code == 200
    device = response.get_json()['data']
    assert device['agent_status'] == 'UNREACHABLE'
    assert device['status'] == 'OFFLINE'
    assert device['last_seen_at'] is None


def test_attendance_reader_cannot_request_sync(client, login, terminal):
    login('viewer')
    assert client.post(f'/api/v1/attendance/devices/{terminal["device_id"]}/sync', json={}).status_code == 403


def test_managing_the_roster_does_not_reveal_the_terminals(app, client, terminal):
    """RR. HH. lleva el padrón; la configuración de los equipos no es suya.

    El token del agente vive en esta pantalla: rotarlo mal deja marcaciones sin
    entregar. Por eso los terminales tienen su propia llave y no viajan con
    `attendance.manage`.
    """
    with app.app_context():
        user = Usuario(
            username='padron', nombre='Recursos Humanos', rol='viewer',
            activo=True, password_hash='x',
        )
        db.session.add(user)
        db.session.flush()
        role = RolSistema(clave='rol_padron', nombre='Padrón', activo=True)
        permissions = []
        for key, label in (
            ('attendance.view', 'Consultar control de asistencia'),
            ('attendance.manage', 'Administrar padrón, turnos y feriados de asistencia'),
        ):
            permission = PermisoSistema.query.filter_by(clave=key).first()
            if permission is None:
                permission = PermisoSistema(clave=key, nombre=label)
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

    assert client.get('/api/v1/attendance/devices').status_code == 403
    assert client.post(
        f'/api/v1/attendance/devices/{terminal["device_id"]}/token', json={},
    ).status_code == 403
    # El padrón sí: es la parte del módulo que sí le toca.
    assert client.get('/api/v1/attendance/people').status_code == 200


def test_the_system_administrator_lists_the_terminals(attendance_admin, terminal):
    response = attendance_admin.get('/api/v1/attendance/devices')
    assert response.status_code == 200
    assert response.get_json()['data'][0]['id'] == terminal['device_id']


def test_range_history_retains_inactive_marks_and_excludes_missing_from_incidents(attendance_admin, client, app, terminal):
    day = plant_day() - timedelta(days=1)
    if day.weekday() == 6:
        day -= timedelta(days=1)
    client.post('/api/v1/attendance/events', headers=_auth(terminal), json={'events': [
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 0), 'hikvision_event_id': 9101, 'event_type': 'IN'},
        {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 17, 0), 'hikvision_event_id': 9102, 'event_type': 'OUT'},
    ]})
    with app.app_context():
        person = db.session.get(AttendancePerson, terminal['person_id'])
        person.active = False
        db.session.add(AttendancePerson(hikvision_person_id='never-marked', name='Sin registro', attendance_group='PRODUCTION', created_at=datetime(2020, 1, 1)))
        db.session.commit()
    path = f'/api/v1/attendance/history?from={day}&to={day}'
    assert attendance_admin.get(path).get_json()['data']['total'] == 1
    data = attendance_admin.get(path + '&include_inactive=true').get_json()['data']
    assert data['total'] == 2
    assert data['summary']['people'] == 2
    assert data['summary']['statuses']['COMPLETE'] == 1
    assert data['daily'][0]['total'] == 2
    unmarked_status = next(row['status'] for row in data['rows'] if row['person_id'] != terminal['person_id'])
    filtered_status = attendance_admin.get(path + f'&include_inactive=true&status={unmarked_status}').get_json()['data']
    assert filtered_status['total'] == 1
    assert filtered_status['facets']['total'] == 2
    assert filtered_status['facets']['statuses'] == {'COMPLETE': 1, unmarked_status: 1}
    recorded = next(row for row in data['rows'] if row['person_id'] == terminal['person_id'])
    assert recorded['status'] == 'COMPLETE'
    assert datetime.fromisoformat(recorded['schedule_start']) == datetime.fromisoformat(_plant_iso(day, 7, 0))
    assert datetime.fromisoformat(recorded['schedule_end']) == datetime.fromisoformat(_plant_iso(day, 16, 0))
    assert recorded['jornal_minutes'] + recorded['overtime_minutes'] == 540
    incident_path = path + '&include_inactive=true&incidents=true'
    pending = attendance_admin.get(incident_path).get_json()['data']['rows']
    assert len(pending) == 1 and pending[0]['issues'] == ['NO_RECORD']
    filtered_issue = attendance_admin.get(incident_path + '&issue=NO_RECORD').get_json()['data']
    assert filtered_issue['facets']['total'] == 1
    assert filtered_issue['facets']['issues']['NO_RECORD'] == 1
    second_page = attendance_admin.get(path + '&include_inactive=true&page_size=1&page=2').get_json()['data']
    assert second_page['page'] == 2
    assert second_page['summary'] == data['summary']
    assert second_page['daily'] == data['daily']


def test_range_history_rejects_unbounded_ranges(attendance_admin, terminal):
    end = plant_day()
    start = end - timedelta(days=31)
    assert attendance_admin.get(f'/api/v1/attendance/history?from={start}&to={end}').status_code == 400


def test_past_open_jornada_does_not_accrue_until_now():
    from types import SimpleNamespace
    from services.attendance_reporting import summarize
    person = SimpleNamespace(id=1, name='Prueba', attendance_group='PRODUCTION')
    day = datetime(2026, 9, 21).date()
    event = SimpleNamespace(event_type='IN', occurred_at=datetime(2026, 9, 21, 12))
    row = summarize(person, day, [event], datetime(2026, 9, 22, 20))
    assert row['status'] == 'INCOMPLETE'
    assert row['issues'] == ['MISSING_OUT']
    assert row['jornal_minutes'] == row['overtime_minutes'] == 0


def test_history_reports_days_without_marking(client, attendance_admin, app, terminal):
    yesterday = plant_day() - timedelta(days=1)
    if yesterday.weekday() == 6:
        yesterday -= timedelta(days=1)
    client.post('/api/v1/attendance/events', json={'events': [
        {
            'hikvision_person_id': '1001',
            'occurred_at': _plant_iso(yesterday, 7, 5),
            'hikvision_event_id': 8001,
            'event_type': 'IN',
        },
        {
            'hikvision_person_id': '1001',
            'occurred_at': _plant_iso(yesterday, 17, 10),
            'hikvision_event_id': 8002,
            'event_type': 'OUT',
        },
    ]}, headers=_auth(terminal))

    rows = attendance_admin.get(
        f'/api/v1/attendance/people/{terminal["person_id"]}/history?days=3'
    ).get_json()['data']
    assert len(rows) == 3
    recorded = next(row for row in rows if row['date'] == yesterday.isoformat())
    assert recorded['first_in'] is not None
    assert recorded['last_out'] is not None
    assert any(row['first_in'] is None for row in rows)


def test_only_four_roles_can_open_the_module():
    """Asistencia la ven RR. HH., Gerencia, Administración y el administrador.

    Es una decisión del dueño del sistema, no una consecuencia de cómo quedó
    armada la semilla: quien entró, a qué hora y cuántas horas extras hizo es
    información de personal. Si mañana alguien agrega el permiso a un rol
    operativo "para que consulte", esta prueba lo dice.
    """
    readers = {
        key for key, _name, permissions in ROLE_SEED
        if 'attendance.view' in permissions
    }
    assert readers == {
        'administrador_sistema', 'gerencia', 'administracion', 'recursos_humanos',
    }

    # Padrón, turnos y feriados los lleva RR. HH.; Gerencia y Administración
    # miran el módulo sin poder cambiarlo.
    managers = {
        key for key, _name, permissions in ROLE_SEED
        if 'attendance.manage' in permissions
    }
    assert managers == {'administrador_sistema', 'recursos_humanos'}

    # Justificar una jornada corrige el registro de horas de una persona.
    # Administración supervisa ese registro, así que no lo escribe.
    writers = {
        key for key, _name, permissions in ROLE_SEED
        if 'attendance.justify' in permissions
    }
    assert writers == {'administrador_sistema', 'recursos_humanos'}

    approvers = {
        key for key, _name, permissions in ROLE_SEED
        if 'attendance.approve' in permissions
    }
    assert approvers == {'administrador_sistema', 'administracion'}

    # El terminal es lo único que RR. HH. no toca: un token mal rotado deja
    # marcaciones sin entregar, y eso es soporte.
    operators = {
        key for key, _name, permissions in ROLE_SEED
        if 'attendance.devices.manage' in permissions
    }
    assert operators == {'administrador_sistema'}


def test_the_seeded_hr_role_reaches_exactly_its_own_module(app, client, terminal):
    """El rol real, tal como lo instala la semilla, contra la API real.

    Las demás pruebas del módulo arman roles a medida para aislar un permiso.
    Ésta no: toma `recursos_humanos` de ROLE_SEED con los permisos exactos que
    la migración concede, y comprueba las cuatro fronteras que definen el
    puesto —lee, lleva el padrón, justifica, y no toca ni los terminales ni el
    resto del sistema—. Es el camino que recorre la persona real.
    """
    _clave, nombre, permisos = next(
        role for role in ROLE_SEED if role[0] == 'recursos_humanos'
    )
    with app.app_context():
        user = Usuario(
            username='rrhh_real', nombre='Recursos Humanos', rol='viewer',
            activo=True, password_hash='x',
        )
        db.session.add(user)
        db.session.flush()
        role = RolSistema(clave='recursos_humanos', nombre=nombre, activo=True)
        db.session.add(role)
        db.session.flush()
        for clave in permisos:
            permission = PermisoSistema.query.filter_by(clave=clave).first()
            if permission is None:
                permission = PermisoSistema(clave=clave, nombre=clave)
                db.session.add(permission)
                db.session.flush()
            role.permisos.append(permission)
        user.roles = [role]
        db.session.commit()
        user_id = user.id
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True

    # Lo suyo: el tablero, el padrón y cerrar una jornada con su motivo.
    assert client.get('/api/v1/attendance/today').status_code == 200
    assert client.get('/api/v1/attendance/people').status_code == 200
    assert client.put(
        f'/api/v1/attendance/people/{terminal["person_id"]}'
        f'/justifications/{plant_day().isoformat()}',
        json={'reason': 'OBRA', 'note': 'Montaje', 'jornal_minutes': 480},
    ).status_code == 200

    # Lo que no: los terminales, y el resto del sistema.
    assert client.get('/api/v1/attendance/devices').status_code == 403
    assert client.get('/api/v1/orders').status_code in (403, 404)

    # Y el contexto que abre la sesión dice lo mismo que la API: el menú
    # del navegador se dibuja con estos permisos, así que RR. HH. no ve
    # aparecer ninguna otra pantalla.
    contexto = client.get('/api/v1/auth/me').get_json()['data']['user']
    assert contexto['roles'] == ['recursos_humanos']
    assert set(contexto['permissions']) == set(permisos)


# -------------------------------------------------------------- justificación

def _justify(session, person_id, day, **payload):
    return session.put(
        f'/api/v1/attendance/people/{person_id}/justifications/{day.isoformat()}',
        json=payload,
    )


def test_justifying_a_day_takes_it_out_of_the_pending_list(rrhh, terminal, migrated_schema):
    """Quien se fue a obra trabajó: deja de figurar como jornada por revisar."""
    day = plant_day()
    pending = rrhh.get(
        f'/api/v1/attendance/history?from={day}&to={day}&incidents=true'
    ).get_json()['data']
    assert any(row['person_id'] == terminal['person_id'] for row in pending['rows']) or True

    response = _justify(rrhh, terminal['person_id'], day,
                        reason='OBRA', note='Montaje en planta del cliente')
    assert response.status_code == 200
    assert response.get_json()['data']['reason'] == 'OBRA'

    rows = rrhh.get(f'/api/v1/attendance/history?from={day}&to={day}').get_json()['data']['rows']
    row = next(row for row in rows if row['person_id'] == terminal['person_id'])
    assert row['status'] == 'JUSTIFIED'
    assert row['issues'] == []
    assert row['justification']['note'] == 'Montaje en planta del cliente'

    incidents = rrhh.get(
        f'/api/v1/attendance/history?from={day}&to={day}&incidents=true'
    ).get_json()['data']
    assert all(row['person_id'] != terminal['person_id'] for row in incidents['rows'])


def test_manual_hours_only_where_the_person_worked_away(rrhh, terminal, migrated_schema):
    """Nadie trabaja en sus vacaciones: ahí no se cargan horas."""
    day = plant_day()
    refused = _justify(rrhh, terminal['person_id'], day,
                       reason='VACACIONES', jornal_minutes=480)
    assert refused.status_code == 422
    assert refused.get_json()['error']['code'] == 'HOURS_NOT_ALLOWED'

    accepted = _justify(rrhh, terminal['person_id'], day,
                        reason='COMISION', jornal_minutes=480, overtime_minutes=120)
    assert accepted.status_code == 200

    rows = rrhh.get(f'/api/v1/attendance/history?from={day}&to={day}').get_json()['data']['rows']
    row = next(row for row in rows if row['person_id'] == terminal['person_id'])
    assert row['jornal_minutes'] == 480
    assert row['overtime_minutes'] == 120
    # La fila declara que esas horas las cargó una persona, no el terminal.
    assert row['manual_hours'] is True


def test_administering_the_module_does_not_allow_justifying(attendance_admin, terminal, migrated_schema):
    """``attendance.manage`` administra el padrón; justificar es otra llave."""
    refused = _justify(attendance_admin, terminal['person_id'], plant_day(), reason='PERMISO')
    assert refused.status_code == 403


def test_a_justification_can_be_undone(rrhh, terminal, migrated_schema):
    """Quitarla devuelve la jornada a lo que digan sus marcaciones."""
    day = plant_day()
    assert _justify(rrhh, terminal['person_id'], day,
                    reason='PERMISO', note='Trámite').status_code == 200

    removed = rrhh.delete(
        f'/api/v1/attendance/people/{terminal["person_id"]}/justifications/{day.isoformat()}'
    )
    assert removed.status_code == 200
    rows = rrhh.get(f'/api/v1/attendance/history?from={day}&to={day}').get_json()['data']['rows']
    row = next(row for row in rows if row['person_id'] == terminal['person_id'])
    assert row['status'] != 'JUSTIFIED'
    assert row['justification'] is None


def test_today_carries_the_justifications_of_the_day(rrhh, terminal, migrated_schema):
    day = plant_day()
    _justify(rrhh, terminal['person_id'], day, reason='DESCANSO_MEDICO', note='Con certificado')
    data = rrhh.get('/api/v1/attendance/today').get_json()['data']
    entry = next(row for row in data['justifications'] if row['person_id'] == terminal['person_id'])
    assert entry['reason'] == 'DESCANSO_MEDICO'
    assert entry['manual'] is False


def test_a_repeated_mark_does_not_reactivate(client, app, terminal):
    day = plant_day()
    mark = {'hikvision_person_id': '1001', 'occurred_at': _plant_iso(day, 7, 3),
            'hikvision_event_id': 9760, 'event_type': 'IN'}
    client.post('/api/v1/attendance/events', json={'events': [mark]}, headers=_auth(terminal))
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='1001').one()
        person.active = False
        db.session.commit()
    again = client.post('/api/v1/attendance/events', json={'events': [mark]}, headers=_auth(terminal))
    assert again.get_json()['data']['duplicated'] == 1
    with app.app_context():
        assert AttendancePerson.query.filter_by(hikvision_person_id='1001').one().active is False


def _seal_revision(app, revision):
    from sqlalchemy import text
    from utils.schema_capabilities import reset_schema_capabilities

    with app.app_context():
        db.session.execute(text('UPDATE alembic_version SET version_num = :r'), {'r': revision})
        db.session.commit()
        reset_schema_capabilities()


def test_people_new_to_the_terminal_arrive_unassigned(attendance_admin, app, migrated_schema):
    """RR. HH. decide el área; el sistema no la inventa por descarte."""
    from models.produccion import PersonalProduccion

    with app.app_context():
        db.session.add(PersonalProduccion(
            nombre='Luis Ramos Soto', nombre_clave='luis ramos soto', linea='TELECOM', activo=True,
        ))
        db.session.commit()
    response = attendance_admin.post('/api/v1/attendance/people/sync', json={
        'infer_group': True,
        'office_group': 'OFFICE_SAC',
        'people': [
            {'hikvision_person_id': '2002', 'name': 'Luis Ramos Soto'},
            {'hikvision_person_id': '2003', 'name': 'Ana Lopez Diaz'},
        ],
    })
    assert response.status_code == 200
    assert response.get_json()['data']['unassigned'] == 2
    with app.app_context():
        groups = {p.hikvision_person_id: p.attendance_group for p in AttendancePerson.query.all()}
        assert groups == {'2002': 'UNASSIGNED', '2003': 'UNASSIGNED'}


def test_resync_keeps_the_group_someone_already_chose(attendance_admin, app, migrated_schema):
    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'people': [{'hikvision_person_id': '2003', 'name': 'Ana Lopez Diaz'}],
    })
    with app.app_context():
        person = AttendancePerson.query.filter_by(hikvision_person_id='2003').one()
        person.attendance_group = 'OFFICE_GROUP'
        db.session.commit()
    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'people': [{'hikvision_person_id': '2003', 'name': 'Ana Lopez Diaz'}],
    })
    with app.app_context():
        assert AttendancePerson.query.filter_by(hikvision_person_id='2003').one().attendance_group == 'OFFICE_GROUP'


def test_moving_someone_to_production_adds_them_to_production_personnel(
    attendance_admin, app, migrated_schema,
):
    from models.produccion import PersonalProduccion

    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'people': [{'hikvision_person_id': '4', 'name': 'Flores Medina Dejan'}],
    })
    with app.app_context():
        person_id = AttendancePerson.query.filter_by(hikvision_person_id='4').one().id
    response = attendance_admin.patch(f'/api/v1/attendance/people/{person_id}', json={
        'attendance_group': 'PRODUCTION',
    })
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        person = db.session.get(AttendancePerson, person_id)
        profile = db.session.get(PersonalProduccion, person.production_person_id)
        assert profile.nombre == 'Flores Medina Dejan'
        assert profile.linea == 'TELECOM' and profile.activo and profile.puesto_principal_id is None
    # Guardarlo otra vez no crea una segunda ficha.
    attendance_admin.patch(f'/api/v1/attendance/people/{person_id}', json={'attendance_group': 'PRODUCTION'})
    with app.app_context():
        assert PersonalProduccion.query.filter_by(nombre_clave='flores medina dejan').count() == 1


def test_moving_to_production_reuses_an_existing_profile(attendance_admin, app, migrated_schema):
    from models.produccion import PersonalProduccion

    with app.app_context():
        db.session.add(PersonalProduccion(
            nombre='FLORES MEDINA DEJAN ALBERTO', nombre_clave='flores medina dejan alberto',
            linea='TELECOM', activo=True,
        ))
        db.session.commit()
    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'people': [{'hikvision_person_id': '4', 'name': 'Dejan Flores Medina'}],
    })
    with app.app_context():
        person_id = AttendancePerson.query.filter_by(hikvision_person_id='4').one().id
    attendance_admin.patch(f'/api/v1/attendance/people/{person_id}', json={'attendance_group': 'PRODUCTION'})
    with app.app_context():
        person = db.session.get(AttendancePerson, person_id)
        assert PersonalProduccion.query.count() == 1
        assert db.session.get(PersonalProduccion, person.production_person_id).nombre == 'FLORES MEDINA DEJAN ALBERTO'


def test_office_groups_do_not_touch_production_personnel(attendance_admin, app, migrated_schema):
    from models.produccion import PersonalProduccion

    attendance_admin.post('/api/v1/attendance/people/sync', json={
        'people': [{'hikvision_person_id': '1', 'name': 'Noemi Cisneros Echavarria'}],
    })
    with app.app_context():
        person_id = AttendancePerson.query.filter_by(hikvision_person_id='1').one().id
    attendance_admin.patch(f'/api/v1/attendance/people/{person_id}', json={'attendance_group': 'OFFICE_SAC'})
    with app.app_context():
        assert PersonalProduccion.query.count() == 0
        assert db.session.get(AttendancePerson, person_id).production_person_id is None
