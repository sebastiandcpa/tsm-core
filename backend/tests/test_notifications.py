"""Campana global: contrato de docs/NOTIFICATIONS_CONTRACT.md.

Lo que protegen estas pruebas:

* Cada aviso exige permisos efectivos al emitir y en cada lectura: contenido,
  contador, marcado y acceso al detalle.
* Los 11 roles de la matriz reciben exactamente lo que dice el contrato; un
  usuario multirrol recibe la unión.
* Una suscripción nunca eleva permisos.
* Repetir un hecho no repite el aviso.
* Leer no resuelve: la alerta sigue hasta que la condición desaparece.
* Una fuente que falla se informa; nunca se lee como «no hay alertas».
"""

from datetime import date, datetime, timedelta, timezone
from io import BytesIO
from pathlib import Path

import pytest

from db_config import db
from models.asistencia import (
    AttendanceDevice, AttendanceEvent, AttendancePerson, AttendanceTimesheetPeriod,
)
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, EventoAuditoria, OTOrigen
from models.notificacion import (
    MensajeOTImportante, MensajeOTLectura, Notificacion, NotificacionDestinatario,
    NotificacionSuscripcion, OTAvisoVencimiento, utc_now,
)
from models.produccion import BitacoraOT, IncidenciaProduccion
from models.usuario import RolSistema, Usuario
from services import notification_alerts, notification_service
from services import notification_catalog as catalog
from utils.plant_time import plant_day
from utils.production_schema import ensure_production_storage_schema
from utils.rbac_catalog import ROLE_KEYS


PDF_REAL = Path(__file__).resolve().parent / 'fixtures' / 'ot_2026-0133.pdf'

ALL_ROLES = sorted(ROLE_KEYS)
# Desde 20261201_0105 la planta sólo trabaja en Producción: sin Órdenes, así que no
# recibe los avisos de la OT (fechas ni mensajes importantes). Sigue leyendo y
# escribiendo los mensajes desde la producción de la OT.
NO_OT = {'recursos_humanos', 'produccion_planta'}
NO_CONTENT = {'recursos_humanos', 'produccion_planta'}
NO_MESSAGES = {'recursos_humanos', 'produccion_planta'}

O, D, S = 'O', 'D', 'S'
EXPECTED_MATRIX = {
    'order.fin_doc': {role: O for role in ALL_ROLES if role not in NO_OT},
    'order.due_reminder': {
        **{role: S for role in ALL_ROLES if role not in NO_OT},
        'administrador_sistema': D, 'produccion_oficina': D,
    },
    'order.important_message': {role: O for role in ALL_ROLES if role not in NO_MESSAGES},
    'order.photos': {role: S for role in ALL_ROLES if role not in NO_CONTENT},
    'order.documents.reportes': {role: S for role in ALL_ROLES if role not in NO_CONTENT},
    'order.documents.otros': {role: S for role in ALL_ROLES if role not in NO_CONTENT},
    'production.incident': {'administrador_sistema': O, 'produccion_oficina': O},
    'production.labor_difference': {
        role: D for role in ('administrador_sistema', 'planeamiento', 'gerencia')
    },
    'attendance.incident': {
        'administrador_sistema': D, 'recursos_humanos': D, 'gerencia': S, 'administracion': S,
    },
    'attendance.inactive_mark': {
        'administrador_sistema': O, 'recursos_humanos': O, 'gerencia': S, 'administracion': S,
    },
    'attendance.period_review': {'administrador_sistema': O, 'recursos_humanos': O},
    'attendance.device': {'administrador_sistema': O},
    # Buzón de soporte: quien atiende recibe lo nuevo; cada autor, su respuesta.
    'support.report': {'administrador_sistema': O},
    'support.reply': {role: O for role in ALL_ROLES},
}


# ---------------------------------------------------------------- entorno

def _make_users(app, ids):
    """Un usuario por rol de la matriz; los tres heredados quedan inactivos.

    Los heredados (``rol`` = admin/editor/viewer sin roles V2) resuelven sus
    permisos por el respaldo V1 y ensuciarían los destinatarios exactos.
    """
    with app.app_context():
        ensure_production_storage_schema()
        for legacy in ids['users'].values():
            db.session.get(Usuario, legacy).activo = False
        users = {}
        for key in ALL_ROLES:
            user = Usuario(
                username=f'u_{key}'[:50], nombre=f'Persona {key}', rol='custom',
                activo=True, password_hash='x',
            )
            user.roles = [RolSistema.query.filter_by(clave=key).one()]
            db.session.add(user)
            db.session.flush()
            users[key] = user.id
        db.session.commit()
    return users


@pytest.fixture()
def world(app, ids, migrated_schema, monkeypatch):
    monkeypatch.setenv('NOTIFICATIONS_ALERT_CACHE_SECONDS', '0')
    notification_alerts.reset_alert_cache()
    users = _make_users(app, ids)
    yield {'users': users, 'ot': ids['ot'], 'by_id': {v: k for k, v in users.items()}}
    notification_alerts.reset_alert_cache()


def as_user(client, user_id):
    with client.session_transaction() as session:
        session['_user_id'] = str(user_id)
        session['_fresh'] = True
    return client


def _user(user_id):
    return db.session.get(Usuario, user_id)


def _emit(app, tipo, categoria, key, *, ot_id, actor_id=None, datos=None, entidad='prueba'):
    with app.test_request_context():
        notification = notification_service.emit(
            tipo, categoria=categoria, dedupe_key=key, entidad_tipo=entidad,
            entidad_id=ot_id, ot_id=ot_id,
            actor=_user(actor_id) if actor_id else None, datos=datos or {},
        )
        db.session.commit()
        return notification.id


def _recipients(app, world, key):
    with app.app_context():
        notification = Notificacion.query.filter_by(clave_dedupe=key).one()
        return {
            world['by_id'][row.usuario_id]
            for row in NotificacionDestinatario.query.filter_by(notificacion_id=notification.id)
        }


def _set_roles(app, user_id, *role_keys):
    with app.app_context():
        user = _user(user_id)
        user.roles = [RolSistema.query.filter_by(clave=key).one() for key in role_keys]
        db.session.commit()


def _summary(client, user_id):
    response = as_user(client, user_id).get('/api/v1/notifications/summary')
    assert response.status_code == 200, response.get_json()
    return response.get_json()['data']


def _notifications(client, user_id, **params):
    response = as_user(client, user_id).get('/api/v1/notifications', query_string=params)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def _alerts(client, user_id, **params):
    response = as_user(client, user_id).get('/api/v1/notifications/alerts', query_string=params)
    assert response.status_code == 200, response.get_json()
    return response.get_json()


def _origin(app, order_id, fin_doc, *, uncertain=False):
    with app.app_context():
        row = db.session.get(OTOrigen, order_id) or OTOrigen(
            ot_id=order_id, fecha_creacion_estimada=False,
        )
        row.comp_termino_original = fin_doc
        row.comp_termino_incierto = uncertain
        db.session.add(row)
        db.session.commit()


# ------------------------------------------------------------ matriz de roles

@pytest.mark.parametrize('role', ALL_ROLES)
def test_each_role_sees_exactly_the_categories_of_the_matrix(app, client, world, role):
    response = as_user(client, world['users'][role]).get('/api/v1/notifications/subscriptions')
    assert response.status_code == 200, response.get_json()
    listed = {item['category']: item for item in response.get_json()['data']}
    expected = {
        category: marks[role] for category, marks in EXPECTED_MATRIX.items() if role in marks
    }
    assert set(listed) == set(expected)
    for category, mark in expected.items():
        item = listed[category]
        assert item['mandatory'] is (mark == O), (role, category)
        assert item['default_enabled'] is (mark in (O, D)), (role, category)


def test_the_catalog_and_the_contract_matrix_agree():
    assert {category.key for category in catalog.CATEGORIES} == set(EXPECTED_MATRIX)


def test_an_important_message_reaches_every_role_with_messages_view_but_its_author(
    app, client, world,
):
    author = world['users']['produccion_oficina']
    response = as_user(client, author).post('/api/mensajes/enviar', json={
        'ot_id': world['ot'], 'mensaje': 'Faltan planchas de 1/4 para el lote 2.',
        'importante': True, 'etiqueta': 'FALTA_MATERIAL',
    })
    assert response.status_code == 200, response.get_json()
    message = response.get_json()['mensaje']
    assert message['importante']['etiqueta'] == 'FALTA_MATERIAL'
    assert _recipients(app, world, f'message:{message["id"]}') == (
        set(ALL_ROLES) - NO_MESSAGES - {'produccion_oficina'}
    )


def test_fin_doc_notices_reach_every_ot_viewer_and_production_incidents_only_editors(
    app, world,
):
    actor = world['users']['administrador_sistema']
    _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-fin', ot_id=world['ot'], actor_id=actor,
          datos={'previous': None, 'current': '2026-10-15'})
    assert _recipients(app, world, 'k-fin') == set(ALL_ROLES) - NO_OT - {'administrador_sistema'}

    _emit(app, 'PRODUCTION_INCIDENT_REPORTED', 'production.incident', 'k-inc',
          ot_id=world['ot'], datos={'incident_id': 1})
    assert _recipients(app, world, 'k-inc') == {'administrador_sistema', 'produccion_oficina'}


def test_optional_categories_reach_only_subscribers_for_that_order(app, client, world):
    gerencia = world['users']['gerencia']
    calidad = world['users']['calidad']
    assert as_user(client, gerencia).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': world['ot'], 'enabled': True,
    }).status_code == 200
    # Calidad se suscribe a todas las OT pero silencia ésta.
    as_user(client, calidad).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': None, 'enabled': True,
    })
    as_user(client, calidad).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': world['ot'], 'enabled': False,
    })
    _emit(app, 'PHOTOS_PUBLISHED', 'order.photos', 'k-photos', ot_id=world['ot'],
          datos={'count': 2})
    assert _recipients(app, world, 'k-photos') == {'gerencia'}

    item = _notifications(client, gerencia)['data'][0]
    assert item['type'] == 'PHOTOS_PUBLISHED'
    # Sin nombres de archivo ni miniaturas.
    assert item['data'] == {'count': 2}
    assert item['link'] == {'path': '/orders/2026-TEST', 'section': 'photos'}


def test_a_multirole_user_receives_the_union_and_nothing_more(app, client, world):
    user = world['users']['produccion_planta']
    _set_roles(app, user, 'produccion_planta', 'recursos_humanos')
    listed = {
        item['category'] for item in as_user(client, user).get(
            '/api/v1/notifications/subscriptions').get_json()['data']
    }
    assert listed == {
        'attendance.incident', 'attendance.inactive_mark', 'attendance.period_review',
        # Toda sesión puede reportar, así que toda sesión recibe su respuesta.
        'support.reply',
    }


def test_a_deactivated_user_receives_nothing_new(app, world):
    with app.app_context():
        _user(world['users']['gerencia']).activo = False
        db.session.commit()
    _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-inactive', ot_id=world['ot'])
    assert 'gerencia' not in _recipients(app, world, 'k-inactive')


# -------------------------------------------------- revocación y contadores

def test_revoking_a_permission_hides_the_notice_from_list_count_and_marking(
    app, client, world,
):
    gerencia = world['users']['gerencia']
    notification_id = _emit(
        app, 'IMPORTANT_MESSAGE', 'order.important_message', 'k-rev',
        ot_id=world['ot'], datos={'message_id': 0, 'label': 'GENERAL'},
    )
    assert _summary(client, gerencia)['unread_count'] == 1

    # Sin messages.view: el aviso desaparece, no cuenta y no se puede marcar.
    _set_roles(app, gerencia, 'recursos_humanos')
    assert _summary(client, gerencia)['unread_count'] == 0
    assert _notifications(client, gerencia)['data'] == []
    marked = as_user(client, gerencia).post(
        '/api/v1/notifications/read', json={'ids': [notification_id]},
    ).get_json()['data']
    assert marked == {'updated': 0, 'unread_count': 0}

    # Un hecho emitido mientras no era elegible no se le atribuye después.
    _emit(app, 'IMPORTANT_MESSAGE', 'order.important_message', 'k-rev-2',
          ot_id=world['ot'], datos={'message_id': 0, 'label': 'GENERAL'})
    _set_roles(app, gerencia, 'gerencia')
    listed = _notifications(client, gerencia)['data']
    assert [item['id'] for item in listed] == [notification_id]
    assert listed[0]['read_at'] is None


def test_counters_follow_explicit_read_and_unread(app, client, world):
    admin = world['users']['administrador_sistema']
    first = _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-c1', ot_id=world['ot'],
                  datos={'current': '2026-10-01'})
    _emit(app, 'PRODUCTION_INCIDENT_REPORTED', 'production.incident', 'k-c2',
          ot_id=world['ot'], datos={'incident_id': 3})
    summary = _summary(client, admin)
    assert summary['unread_count'] == 2
    assert summary['badge_count'] == summary['unread_count'] + summary['unseen_alert_count']
    assert _notifications(client, admin, category='order.fin_doc')['meta']['unread_count'] == 2
    assert len(_notifications(client, admin, category='order.fin_doc')['data']) == 1

    # Listar no marca nada.
    _notifications(client, admin)
    assert _summary(client, admin)['unread_count'] == 2

    session = as_user(client, admin)
    assert session.post('/api/v1/notifications/read', json={'ids': [first]}).get_json()['data'] == {
        'updated': 1, 'unread_count': 1,
    }
    # Idempotente: conserva la primera lectura.
    assert session.post('/api/v1/notifications/read', json={'ids': [first]}).get_json()['data'][
        'updated'] == 0
    assert _notifications(client, admin, state='unread')['data'][0]['type'] == (
        'PRODUCTION_INCIDENT_REPORTED'
    )
    assert session.post('/api/v1/notifications/unread', json={'ids': [first]}).get_json()[
        'data']['unread_count'] == 2
    assert session.post('/api/v1/notifications/read', json={'all': True}).get_json()[
        'data'] == {'updated': 2, 'unread_count': 0}


def test_pagination_is_a_stable_cursor(app, client, world):
    admin = world['users']['administrador_sistema']
    created = [
        _emit(app, 'FIN_DOC_SET', 'order.fin_doc', f'k-p{n}', ot_id=world['ot'],
              datos={'current': '2026-10-01'})
        for n in range(5)
    ]
    first = _notifications(client, admin, limit=2)
    assert [item['id'] for item in first['data']] == created[:-3:-1]
    second = _notifications(client, admin, limit=2, before_id=first['meta']['next_before_id'])
    assert [item['id'] for item in second['data']] == created[2:0:-1]
    last = _notifications(client, admin, limit=2, before_id=second['meta']['next_before_id'])
    assert [item['id'] for item in last['data']] == created[:1]
    assert last['meta']['next_before_id'] is None


def test_nobody_can_mark_or_read_notices_of_someone_else(app, client, world):
    gerencia = world['users']['gerencia']
    outsider = world['users']['recursos_humanos']
    notification_id = _emit(
        app, 'IMPORTANT_MESSAGE', 'order.important_message', 'k-other',
        ot_id=world['ot'], datos={'message_id': 0, 'label': 'GENERAL'},
    )
    # RR. HH. no es destinataria: su intento no toca la fila de Gerencia.
    assert as_user(client, outsider).post(
        '/api/v1/notifications/read', json={'ids': [notification_id]},
    ).get_json()['data']['updated'] == 0
    assert _summary(client, gerencia)['unread_count'] == 1


def test_an_archived_order_hides_its_notices(app, client, world):
    admin = world['users']['administrador_sistema']
    _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-arch', ot_id=world['ot'])
    assert _summary(client, admin)['unread_count'] == 1
    with app.app_context():
        db.session.get(CatalogoOT, world['ot']).archivado = True
        db.session.commit()
    assert _summary(client, admin)['unread_count'] == 0


# -------------------------------------------------------------- suscripciones

def test_subscriptions_cannot_bypass_permissions(app, client, world):
    planta = as_user(client, world['users']['produccion_planta'])
    denied = planta.put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': None, 'enabled': True,
    })
    assert denied.status_code == 403
    assert denied.get_json()['error']['code'] == 'CATEGORY_NOT_PERMITTED'

    admin = as_user(client, world['users']['administrador_sistema'])
    mandatory = admin.put('/api/v1/notifications/subscriptions', json={
        'category': 'order.fin_doc', 'order_id': None, 'enabled': False,
    })
    assert (mandatory.status_code, mandatory.get_json()['error']['code']) == (
        409, 'SUBSCRIPTION_MANDATORY',
    )
    scope = admin.put('/api/v1/notifications/subscriptions', json={
        'category': 'attendance.incident', 'order_id': world['ot'], 'enabled': True,
    })
    assert (scope.status_code, scope.get_json()['error']['code']) == (
        422, 'SUBSCRIPTION_SCOPE_INVALID',
    )
    unknown = admin.put('/api/v1/notifications/subscriptions', json={
        'category': 'warehouse.movements', 'order_id': None, 'enabled': True,
    })
    assert unknown.status_code == 404
    missing = admin.put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': 999999, 'enabled': True,
    })
    assert (missing.status_code, missing.get_json()['error']['code']) == (404, 'ORDER_NOT_FOUND')


def test_a_subscription_left_behind_by_a_revoked_permission_has_no_effect(
    app, client, world,
):
    gerencia = world['users']['gerencia']
    assert as_user(client, gerencia).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': None, 'enabled': True,
    }).status_code == 200
    _set_roles(app, gerencia, 'produccion_planta')
    _emit(app, 'PHOTOS_PUBLISHED', 'order.photos', 'k-stale', ot_id=world['ot'],
          datos={'count': 1})
    assert _recipients(app, world, 'k-stale') == set()
    listed = {
        item['category'] for item in as_user(client, gerencia).get(
            '/api/v1/notifications/subscriptions').get_json()['data']
    }
    assert 'order.photos' not in listed


def test_clearing_an_override_returns_to_the_default(app, client, world):
    oficina = as_user(client, world['users']['produccion_oficina'])
    muted = oficina.put('/api/v1/notifications/subscriptions', json={
        'category': 'order.due_reminder', 'order_id': None, 'enabled': False,
    }).get_json()['data']
    assert (muted['global_enabled'], muted['global_override']) == (False, False)
    assert oficina.delete(
        '/api/v1/notifications/subscriptions?category=order.due_reminder',
    ).status_code == 204
    item = next(
        entry for entry in oficina.get('/api/v1/notifications/subscriptions').get_json()['data']
        if entry['category'] == 'order.due_reminder'
    )
    assert (item['global_enabled'], item['global_override']) == (True, None)


# -------------------------------------------------------- repetición de hechos

def test_emitting_the_same_fact_twice_leaves_one_notice(app, world):
    first = _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-dup', ot_id=world['ot'])
    second = _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-dup', ot_id=world['ot'])
    assert first == second
    with app.app_context():
        assert Notificacion.query.filter_by(clave_dedupe='k-dup').count() == 1


def test_retrying_an_important_message_with_its_key_creates_nothing_new(app, client, world):
    author = as_user(client, world['users']['produccion_oficina'])
    body = {
        'ot_id': world['ot'], 'mensaje': 'Soldadura detenida por falta de gas.',
        'importante': True, 'etiqueta': 'FALTA_MATERIAL', 'idempotency_key': 'envio-1',
    }
    first = author.post('/api/mensajes/enviar', json=body).get_json()
    again = author.post('/api/mensajes/enviar', json=body).get_json()
    assert (first['replayed'], again['replayed']) == (False, True)
    assert again['mensaje']['id'] == first['mensaje']['id']
    with app.app_context():
        assert BitacoraOT.query.filter_by(ot_id=world['ot'], tipo='manual').count() == 1
        assert Notificacion.query.filter_by(tipo='IMPORTANT_MESSAGE').count() == 1


def test_an_important_message_needs_a_known_label(client, world):
    response = as_user(client, world['users']['produccion_oficina']).post(
        '/api/mensajes/enviar', json={
            'ot_id': world['ot'], 'mensaje': 'x', 'importante': True, 'etiqueta': 'URGENTISIMO',
        },
    )
    assert response.status_code == 400


def _analyze(session, order_id=None):
    data = {'file': (BytesIO(PDF_REAL.read_bytes()), '2026-0133.pdf')}
    if order_id is not None:
        data['order_id'] = str(order_id)
    response = session.post(
        '/api/v1/orders/origin-document/analyses', data=data,
        content_type='multipart/form-data',
    )
    assert response.status_code in (200, 201), response.get_json()
    return response.get_json()['data']


def test_fin_doc_is_notified_when_first_recorded_on_an_existing_order(app, client, world):
    """La OT de prueba no tiene origen: el documento fija su Fin doc. por primera vez."""
    admin = as_user(client, world['users']['administrador_sistema'])
    analysis = _analyze(admin)
    edit = admin.patch(f'/api/v1/orders/{world["ot"]}', json={
        'ot': '2026-TEST', 'cliente': 'Cliente de prueba',
        'descripcion': 'OT para pruebas de seguridad', 'fecha_iniciado': '2026-07-30',
        'fecha_termino': '2026-09-30', 'estado': 'En Proceso', 'expected_version': 1,
        'documento_origen': {'analisis_id': analysis['id'], 'datos': analysis['propuesta']},
    })
    assert edit.status_code == 200, edit.get_json()
    item = _notifications(client, world['users']['gerencia'])['data'][0]
    assert item['type'] == 'FIN_DOC_SET'
    assert item['data'] == {'previous': None, 'current': '2026-09-13'}
    assert item['link']['section'] == 'dates'
    # El actor no se notifica a sí mismo.
    assert _notifications(client, world['users']['administrador_sistema'])['data'] == []


def test_a_document_with_another_fin_doc_is_notified_once_and_changes_nothing(
    app, client, world,
):
    admin = as_user(client, world['users']['administrador_sistema'])
    # Desde 3f1eee2 el compromiso original sólo viene del documento, no del
    # término de fabricación: la OT nace con el suyo y el PDF trae otro.
    created = admin.post('/api/v1/orders', json={
        'ot': '2026-0133', 'cliente': 'MORA HOUSE CONSTRUCTOR S.A.C.',
        'descripcion': 'ADECUACION', 'fecha_iniciado': '2026-09-11',
        'fecha_termino': '2026-09-20', 'estado': 'No Empezado',
        'doc_fecha_termino': '2026-09-20',
    })
    assert created.status_code == 201, created.get_json()
    order = created.get_json()['data']
    # Crear la OT no es un cambio de Fin doc.
    with app.app_context():
        assert Notificacion.query.filter_by(categoria='order.fin_doc').count() == 0

    version = order['version']
    for _attempt in range(2):
        analysis = _analyze(admin, order_id=order['id'])
        edit = admin.patch(f'/api/v1/orders/{order["id"]}', json={
            'ot': '2026-0133', 'cliente': 'MORA HOUSE CONSTRUCTOR S.A.C.',
            'descripcion': 'ADECUACION', 'fecha_iniciado': '2026-09-11',
            'fecha_termino': '2026-09-20', 'estado': 'No Empezado',
            'expected_version': version,
            'documento_origen': {'analisis_id': analysis['id'], 'datos': analysis['propuesta']},
        })
        assert edit.status_code == 200, edit.get_json()
        version = edit.get_json()['data']['version']
        assert edit.get_json()['data']['origin']['comp_termino_original'] == '2026-09-20'
    with app.app_context():
        rows = Notificacion.query.filter_by(categoria='order.fin_doc').all()
        assert [(row.tipo, row.datos) for row in rows] == [
            ('FIN_DOC_DISCREPANCY', {'current': '2026-09-20', 'document': '2026-09-13'}),
        ]


def test_reprogramming_the_fabrication_end_is_not_a_fin_doc_change(app, client, world):
    admin = as_user(client, world['users']['administrador_sistema'])
    response = admin.put(f'/api/produccion/ot/{world["ot"]}/fecha-termino', json={
        'fecha_termino': '2026-10-30', 'motivo': 'Cliente pidió más plazo', 'expected_version': 1,
    })
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert Notificacion.query.count() == 0


# ------------------------------------------- vencimiento: límites de fechas

def _due(app, today):
    with app.app_context():
        return {
            alert['order']['id']: alert
            for alert in notification_alerts.due_reminders(today=today)
        }


def test_due_reminder_boundaries_follow_the_configured_lead(app, world):
    fin_doc = date(2026, 10, 10)
    _origin(app, world['ot'], fin_doc)
    with app.app_context():
        db.session.add(OTAvisoVencimiento(ot_id=world['ot'], activo=True, dias=5))
        db.session.commit()
    order = world['ot']
    assert order not in _due(app, fin_doc - timedelta(days=6))
    soon = _due(app, fin_doc - timedelta(days=5))[order]
    assert (soon['type'], soon['data']['days'], soon['since']) == (
        'ORDER_DUE_SOON', 5, '2026-10-05',
    )
    same_day = _due(app, fin_doc)[order]
    assert (same_day['type'], same_day['data']['days']) == ('ORDER_DUE_SOON', 0)
    late = _due(app, fin_doc + timedelta(days=1))[order]
    assert (late['type'], late['severity'], late['data']['days']) == ('ORDER_OVERDUE', 'critical', 1)
    assert late['fingerprint'] != same_day['fingerprint']


def test_zero_lead_warns_only_on_the_day_and_default_applies_without_setting(
    app, world, monkeypatch,
):
    fin_doc = date(2026, 10, 10)
    _origin(app, world['ot'], fin_doc, uncertain=True)
    monkeypatch.setenv('NOTIFICATIONS_DUE_REMINDER_DEFAULT_DAYS', '3')
    assert world['ot'] in _due(app, fin_doc - timedelta(days=3))
    assert world['ot'] not in _due(app, fin_doc - timedelta(days=4))
    assert _due(app, fin_doc)[world['ot']]['data']['fin_doc_uncertain'] is True
    with app.app_context():
        db.session.add(OTAvisoVencimiento(ot_id=world['ot'], activo=True, dias=0))
        db.session.commit()
    assert world['ot'] not in _due(app, fin_doc - timedelta(days=1))
    assert world['ot'] in _due(app, fin_doc)


@pytest.mark.parametrize('state', ['CERRADA', 'CANCELADA'])
def test_closed_or_cancelled_orders_are_not_reminded(app, world, state):
    fin_doc = date(2026, 10, 10)
    _origin(app, world['ot'], fin_doc)
    with app.app_context():
        values = {'ot_id': world['ot'], 'estado_operacional': state}
        if state == 'CANCELADA':
            values.update(motivo_cancelacion='x', cancelada_por_nombre='y',
                          fecha_cancelacion=utc_now())
        db.session.add(CatalogoOTV5(**values))
        db.session.commit()
    assert world['ot'] not in _due(app, fin_doc + timedelta(days=3))


@pytest.mark.parametrize('state', ['Terminado', 'Despachado', 'Anulado'])
def test_a_legacy_finished_order_is_not_reminded(app, world, state):
    """Los estados finales del catálogo también excluyen los recordatorios."""
    _origin(app, world['ot'], date(2025, 3, 1))
    with app.app_context():
        db.session.get(CatalogoOT, world['ot']).estado = state
        db.session.commit()
    assert _due(app, date(2026, 9, 25)) == {}


def test_a_disabled_reminder_or_a_missing_fin_doc_produces_nothing(app, world):
    assert _due(app, date(2026, 10, 10)) == {}
    _origin(app, world['ot'], date(2026, 10, 10))
    with app.app_context():
        db.session.add(OTAvisoVencimiento(ot_id=world['ot'], activo=False, dias=None))
        db.session.commit()
    assert _due(app, date(2026, 10, 12)) == {}


def test_the_reminder_day_is_the_plant_day_not_the_utc_day(app, client, world, monkeypatch):
    _origin(app, world['ot'], date(2026, 9, 25))
    admin = world['users']['administrador_sistema']
    # 04:59 UTC del 26 todavía es el 25 en la planta (UTC−5).
    monkeypatch.setattr(notification_alerts, 'plant_day', lambda *_a: plant_day(
        datetime(2026, 9, 26, 4, 59, tzinfo=timezone.utc)))
    alert = _alerts(client, admin, category='order.due_reminder')['data'][0]
    assert (alert['type'], alert['data']['days']) == ('ORDER_DUE_SOON', 0)
    monkeypatch.setattr(notification_alerts, 'plant_day', lambda *_a: plant_day(
        datetime(2026, 9, 26, 5, 0, tzinfo=timezone.utc)))
    alert = _alerts(client, admin, category='order.due_reminder')['data'][0]
    assert alert['type'] == 'ORDER_OVERDUE'


def test_due_reminders_reach_editors_by_default_and_viewers_only_by_subscription(
    app, client, world, monkeypatch,
):
    _origin(app, world['ot'], date(2026, 9, 25))
    monkeypatch.setattr(notification_alerts, 'plant_day', lambda *_a: date(2026, 9, 24))
    assert len(_alerts(client, world['users']['produccion_oficina'],
                       category='order.due_reminder')['data']) == 1
    gerencia = world['users']['gerencia']
    assert _alerts(client, gerencia, category='order.due_reminder')['data'] == []
    as_user(client, gerencia).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.due_reminder', 'order_id': world['ot'], 'enabled': True,
    })
    assert len(_alerts(client, gerencia, category='order.due_reminder')['data']) == 1
    # Recursos Humanos no ve OT: no hay fuente que listar.
    rrhh = _alerts(client, world['users']['recursos_humanos'])
    assert 'order.due_reminder' not in {source['source'] for source in rrhh['meta']['sources']}


def test_the_due_reminder_setting_needs_ot_edit_and_is_audited(app, client, world):
    planta = as_user(client, world['users']['comercial'])
    view = planta.get(f'/api/v1/orders/{world["ot"]}/due-reminder')
    assert view.status_code == 200
    assert view.get_json()['capabilities'] == {'edit': False}
    assert view.get_json()['data']['source'] == 'DEFAULT'
    assert planta.put(f'/api/v1/orders/{world["ot"]}/due-reminder',
                      json={'enabled': True, 'days': 5}).status_code == 403

    oficina = as_user(client, world['users']['produccion_oficina'])
    assert oficina.put(f'/api/v1/orders/{world["ot"]}/due-reminder',
                       json={'enabled': True, 'days': 61}).status_code == 400
    saved = oficina.put(f'/api/v1/orders/{world["ot"]}/due-reminder',
                        json={'enabled': True, 'days': 5})
    assert saved.status_code == 200, saved.get_json()
    data = saved.get_json()['data']
    assert (data['days'], data['effective_days'], data['source']) == (5, 5, 'ORDER')
    with app.app_context():
        event = EventoAuditoria.query.filter_by(accion='OT_AVISO_VENCIMIENTO_CONFIGURADO').one()
        assert event.despues_json == {'dias': 5}


# --------------------------------------- incidencias: leer no es resolver

def test_reading_an_incident_notice_does_not_resolve_its_alert(app, client, world):
    admin = world['users']['administrador_sistema']
    with app.app_context():
        incident = IncidenciaProduccion(
            ot_id=world['ot'], tipo='CALIDAD', severidad='ALTA', estado='ABIERTA',
            descripcion='Fisura en soldadura', reportada_por_nombre='Rosa Quispe',
            fecha_reporte=datetime(2026, 9, 20, 13, tzinfo=timezone.utc),
        )
        db.session.add(incident)
        db.session.commit()
        incident_id = incident.id
    notification_id = _emit(app, 'PRODUCTION_INCIDENT_REPORTED', 'production.incident',
                            f'incident:{incident_id}:reported', ot_id=world['ot'],
                            datos={'incident_id': incident_id})
    as_user(client, admin).post('/api/v1/notifications/read', json={'ids': [notification_id]})
    alerts = _alerts(client, admin, category='production.incident')['data']
    assert [(alert['type'], alert['severity'], alert['count']) for alert in alerts] == [
        ('PRODUCTION_INCIDENTS_OPEN', 'critical', 1),
    ]
    assert alerts[0]['link'] == {'path': '/orders/2026-TEST', 'section': 'incidents'}
    with app.app_context():
        assert db.session.get(IncidenciaProduccion, incident_id).estado == 'ABIERTA'
        db.session.get(IncidenciaProduccion, incident_id).estado = 'RESUELTA'
        db.session.commit()
    assert _alerts(client, admin, category='production.incident')['data'] == []
    # Comercial ve la OT pero no gestiona incidencias.
    assert 'production.incident' not in {
        source['source'] for source in _alerts(client, world['users']['comercial'])['meta']['sources']
    }


def test_seen_alerts_leave_the_badge_until_they_change_shape(app, client, world, monkeypatch):
    admin = world['users']['administrador_sistema']
    _origin(app, world['ot'], date(2026, 9, 25))
    monkeypatch.setattr(notification_alerts, 'plant_day', lambda *_a: date(2026, 9, 24))
    alert = _alerts(client, admin, category='order.due_reminder')['data'][0]
    before = _summary(client, admin)['unseen_alert_count']
    seen = as_user(client, admin).post('/api/v1/notifications/alerts/seen', json={
        'alerts': [{'key': alert['key'], 'fingerprint': alert['fingerprint']}],
    })
    assert seen.status_code == 200
    assert _summary(client, admin)['unseen_alert_count'] == before - 1
    assert _alerts(client, admin, category='order.due_reminder')['data'][0]['seen'] is True
    # Al vencer cambia de forma y vuelve a contar.
    monkeypatch.setattr(notification_alerts, 'plant_day', lambda *_a: date(2026, 9, 26))
    assert _alerts(client, admin, category='order.due_reminder')['data'][0]['seen'] is False


# ------------------------------------------------------------- asistencia

def _attendance_world(app):
    now = utc_now()
    with app.app_context():
        device = AttendanceDevice(
            name='Puerta planta', model='DS-K1T342', ingest_token_hash='hash',
            active=True, last_seen_at=now - timedelta(hours=1),
        )
        person = AttendancePerson(
            hikvision_person_id='9001', name='Persona de baja', attendance_group='PRODUCTION',
            active=False, created_at=datetime(2020, 1, 1),
        )
        db.session.add_all([device, person])
        db.session.flush()
        db.session.add(AttendanceEvent(
            person_id=person.id, device_id=device.id, occurred_at=now - timedelta(hours=2),
            event_type='IN', inactive_at_ingest=True,
        ))
        db.session.add(AttendanceTimesheetPeriod(
            starts_on=date(2026, 9, 1), ends_on=date(2026, 9, 15),
            attendance_group='', status='REVIEW',
        ))
        db.session.commit()


def test_attendance_alerts_follow_their_own_permissions(app, client, world):
    _attendance_world(app)
    admin = {alert['type'] for alert in _alerts(client, world['users']['administrador_sistema'])['data']}
    assert {'ATTENDANCE_DEVICE_OFFLINE', 'ATTENDANCE_PERIOD_IN_REVIEW',
            'ATTENDANCE_INACTIVE_MARKS'} <= admin

    rrhh = {alert['type'] for alert in _alerts(client, world['users']['recursos_humanos'])['data']}
    assert {'ATTENDANCE_PERIOD_IN_REVIEW', 'ATTENDANCE_INACTIVE_MARKS'} <= rrhh
    # Los fallos técnicos del terminal son sólo del administrador.
    assert 'ATTENDANCE_DEVICE_OFFLINE' not in rrhh

    # Gerencia ve asistencia pero no aprueba periodos; la marcación durante
    # baja le llega sólo si se suscribe.
    gerencia = world['users']['gerencia']
    assert not {alert['type'] for alert in _alerts(client, gerencia)['data']} & {
        'ATTENDANCE_PERIOD_IN_REVIEW', 'ATTENDANCE_INACTIVE_MARKS', 'ATTENDANCE_DEVICE_OFFLINE',
    }
    as_user(client, gerencia).put('/api/v1/notifications/subscriptions', json={
        'category': 'attendance.inactive_mark', 'order_id': None, 'enabled': True,
    })
    assert 'ATTENDANCE_INACTIVE_MARKS' in {
        alert['type'] for alert in _alerts(client, gerencia)['data']
    }

    # Sin attendance.view no hay nada de asistencia, ni siquiera la fuente.
    for role in ('produccion_oficina', 'comercial', 'produccion_planta'):
        payload = _alerts(client, world['users'][role])
        assert not any(alert['category'].startswith('attendance.') for alert in payload['data'])
        assert not any(source['source'].startswith('attendance.')
                       for source in payload['meta']['sources'])


def test_attendance_alerts_carry_counts_never_names(app, client, world):
    _attendance_world(app)
    for alert in _alerts(client, world['users']['recursos_humanos'])['data']:
        assert 'Persona de baja' not in str(alert)


def test_an_approved_period_stops_alerting(app, client, world):
    _attendance_world(app)
    with app.app_context():
        AttendanceTimesheetPeriod.query.one().status = 'APPROVED'
        db.session.commit()
    assert 'ATTENDANCE_PERIOD_IN_REVIEW' not in {
        alert['type'] for alert in _alerts(client, world['users']['recursos_humanos'])['data']
    }


def test_labor_differences_are_counts_for_auditors_only(app, client, world, monkeypatch):
    from services import labor_reconciliation

    monkeypatch.setattr(labor_reconciliation, 'daily_differences', lambda work_date, now: {
        'fecha': work_date.isoformat(),
        'trabajo_sin_tareo': [{'personal_id': 1, 'nombre': 'Obrero', 'sesiones': 2}],
        'horas_sin_asignacion': [], 'sesiones_abiertas': [{'nombre': 'Otro'}],
        'horas_en_ot_cerrada': [], 'total': 2,
    })
    alert = _alerts(client, world['users']['gerencia'], category='production.labor_difference')
    item = alert['data'][0]
    assert (item['type'], item['count']) == ('LABOR_DIFFERENCES', 2)
    assert item['data']['work_without_tareo'] == 1 and item['data']['open_sessions'] == 1
    assert 'Obrero' not in str(item) and 'costo' not in str(item).lower()
    assert item['link'] == {'path': '/labor', 'section': None}
    # Planta registra tareo pero no audita diferencias.
    assert _alerts(client, world['users']['produccion_planta'],
                   category='production.labor_difference')['data'] == []


# ------------------------------------------------- fuentes no disponibles

def test_a_failing_source_is_reported_never_read_as_no_alerts(app, client, world, monkeypatch):
    _attendance_world(app)

    def broken():
        raise RuntimeError('boom')

    monkeypatch.setitem(notification_alerts.SOURCES, 'attendance.period_review', broken)
    rrhh = world['users']['recursos_humanos']
    summary = _summary(client, rrhh)
    assert summary['complete'] is False
    assert [item['source'] for item in summary['unavailable_sources']] == [
        'attendance.period_review',
    ]
    payload = _alerts(client, rrhh)
    assert payload['meta']['complete'] is False
    statuses = {source['source']: source['status'] for source in payload['meta']['sources']}
    assert statuses['attendance.period_review'] == 'unavailable'
    # Lo demás sigue disponible.
    assert 'ATTENDANCE_INACTIVE_MARKS' in {alert['type'] for alert in payload['data']}


# ------------------------------------------ mensajes: lectura y confirmación

def _important(client, world, text='Falta perfil W8x31.'):
    response = as_user(client, world['users']['produccion_oficina']).post(
        '/api/mensajes/enviar', json={
            'ot_id': world['ot'], 'mensaje': text, 'importante': True, 'etiqueta': 'FALTA_MATERIAL',
        })
    assert response.status_code == 200, response.get_json()
    return response.get_json()['mensaje']['id']


def test_reading_the_conversation_is_separate_from_the_bell(app, client, world):
    message_id = _important(client, world)
    gerencia = world['users']['gerencia']
    session = as_user(client, gerencia)

    # Abrir la campana y la conversación no registra lecturas.
    notice = _notifications(client, gerencia)['data'][0]
    assert notice['data']['excerpt'] == 'Falta perfil W8x31.'
    listed = session.get(f'/api/mensajes/{world["ot"]}').get_json()
    assert listed[0]['importante']['etiqueta'] == 'FALTA_MATERIAL'
    assert listed[0]['mi_lectura'] is None and listed[0]['lecturas'] is None

    # Marcar la notificación no es leer el mensaje.
    session.post('/api/v1/notifications/read', json={'ids': [notice['id']]})
    with app.app_context():
        assert MensajeOTLectura.query.count() == 0
    session.post('/api/v1/notifications/unread', json={'ids': [notice['id']]})

    # Mostrar el mensaje en la conversación sí, y consume su aviso.
    result = session.post(f'/api/v1/orders/{world["ot"]}/messages/read',
                          json={'message_ids': [message_id, 999999]}).get_json()['data']
    assert result == {'recorded': [message_id], 'already_read': [], 'ignored': [999999]}
    assert _summary(client, gerencia)['unread_count'] == 0
    again = session.post(f'/api/v1/orders/{world["ot"]}/messages/read',
                         json={'message_ids': [message_id]}).get_json()['data']
    assert again['already_read'] == [message_id]


def test_only_the_author_sees_who_read_an_important_message(app, client, world):
    message_id = _important(client, world)
    as_user(client, world['users']['gerencia']).post(
        f'/api/v1/orders/{world["ot"]}/messages/read', json={'message_ids': [message_id]},
    )
    path = f'/api/v1/orders/{world["ot"]}/messages/{message_id}/reads'
    denied = as_user(client, world['users']['gerencia']).get(path)
    assert (denied.status_code, denied.get_json()['error']['code']) == (403, 'READS_FORBIDDEN')
    # Planta no entra a Órdenes (20261201_0105): ni siquiera llega a la lista de lecturas.
    planta = as_user(client, world['users']['produccion_planta']).get(path)
    assert planta.status_code == 403

    reads = as_user(client, world['users']['produccion_oficina']).get(path).get_json()['data']
    assert [reader['name'] for reader in reads['read']] == ['Persona gerencia']
    assert reads['recipients'] == len(set(ALL_ROLES) - NO_MESSAGES - {'produccion_oficina'})
    assert 'Persona gerencia' not in {pending['name'] for pending in reads['pending']}
    summary = as_user(client, world['users']['produccion_oficina']).get(
        f'/api/mensajes/{world["ot"]}').get_json()[0]['lecturas']
    assert summary == {'leidos': 1, 'destinatarios': reads['recipients']}


def test_deleting_an_important_message_retires_its_notice(app, client, world):
    message_id = _important(client, world)
    gerencia = world['users']['gerencia']
    as_user(client, gerencia).post(
        f'/api/v1/orders/{world["ot"]}/messages/read', json={'message_ids': [message_id]},
    )
    as_user(client, gerencia).post('/api/v1/notifications/unread', json={
        'ids': [_notifications(client, gerencia)['data'][0]['id']],
    })
    assert _summary(client, gerencia)['unread_count'] == 1
    deleted = as_user(client, world['users']['produccion_oficina']).delete(
        f'/api/mensajes/eliminar/{message_id}')
    assert deleted.status_code == 200
    assert _summary(client, gerencia)['unread_count'] == 0
    assert _notifications(client, gerencia)['data'] == []
    with app.app_context():
        assert Notificacion.query.one().retirado_en is not None
        assert MensajeOTImportante.query.count() == 0
        assert MensajeOTLectura.query.count() == 0


def test_a_user_who_only_received_notices_can_still_be_deleted(app, client, world):
    gerencia = world['users']['gerencia']
    _emit(app, 'FIN_DOC_SET', 'order.fin_doc', 'k-del', ot_id=world['ot'])
    as_user(client, gerencia).put('/api/v1/notifications/subscriptions', json={
        'category': 'order.photos', 'order_id': None, 'enabled': True,
    })
    response = as_user(client, world['users']['administrador_sistema']).delete(
        f'/api/v1/users/{gerencia}')
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert NotificacionDestinatario.query.filter_by(usuario_id=gerencia).count() == 0
        assert NotificacionSuscripcion.query.filter_by(usuario_id=gerencia).count() == 0


# ---------------------------------------------------- esquema sin migrar

def test_without_the_migration_the_api_says_so_and_business_keeps_working(app, client, ids):
    users = _make_users(app, ids)
    oficina = as_user(client, users['produccion_oficina'])
    response = oficina.get('/api/v1/notifications/summary')
    assert (response.status_code, response.get_json()['error']['code']) == (
        409, 'NOTIFICATIONS_SCHEMA_REQUIRED',
    )
    sent = oficina.post('/api/mensajes/enviar', json={'ot_id': ids['ot'], 'mensaje': 'Hola'})
    assert sent.status_code == 200, sent.get_json()
    assert sent.get_json()['mensaje']['importante'] is None
    important = oficina.post('/api/mensajes/enviar', json={
        'ot_id': ids['ot'], 'mensaje': 'Falta', 'importante': True, 'etiqueta': 'GENERAL',
    })
    assert important.status_code == 409
    with app.app_context():
        assert Notificacion.query.count() == 0


def test_unauthenticated_requests_get_json_401(client):
    response = client.get('/api/v1/notifications/summary')
    assert response.status_code == 401
    assert response.get_json()['error']['code'] == 'AUTHENTICATION_REQUIRED'
