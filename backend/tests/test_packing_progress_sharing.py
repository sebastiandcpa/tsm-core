from datetime import datetime, timedelta
from hashlib import sha256
import uuid
from sqlalchemy import text

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.order_progress_access import OrderProgressSession
from models.packing_progress import PackingProgressEvent, PackingProgressLink
from models.produccion import BitacoraOT, ComponenteOT, PackingList, utc_now
from services import order_progress_access
from utils.plant_time import plant_day
from utils.schema_capabilities import PRODUCTION_DAYS_REVISION, reset_schema_capabilities
from test_packing_progress import command, grant, path, setup


PLANT = '/api/v1/shared/packing-progress'
VIEW = '/api/v1/shared/order-progress'


def bearer(token):
    return {'Authorization': f'Bearer {token}'}

def invitation_header(invitation):
    return {'X-OT-Invitation': invitation}


def link_path(ids):
    return f"/api/v1/production/orders/{ids['ot']}/avance/acceso"


def publish(office, ids, names=('Juan', 'María', 'Julián')):
    result = office.post(link_path(ids), json={'action': 'save', 'names': list(names)})
    assert result.status_code == 200, result.json
    return result.json['data']['token']


def enter(client, invitation, name, **kwargs):
    return client.post(VIEW + '/session', headers={**invitation_header(invitation), 'User-Agent': 'Test browser'}, json={'name': name}, **kwargs)


def test_named_order_access_audits_login_and_separates_plant_writes(app, ids, login):
    office = setup(app, ids, login)
    visitor = app.test_client()
    base = path(ids)
    assert visitor.get(link_path(ids)).status_code == 401
    assert office.get(link_path(ids)).status_code == 403
    assert office.post(link_path(ids), json={'action': 'save', 'names': ['Juan']}).status_code == 403
    assert office.get(link_path(ids) + '/ingresos').status_code == 403
    grant(app, ids, keys=('produccion_oficina', 'administrador_sistema'))
    with app.app_context():
        db.session.execute(text('CREATE TABLE IF NOT EXISTS alembic_version (version_num VARCHAR(32) NOT NULL)'))
        db.session.execute(text('DELETE FROM alembic_version'))
        db.session.execute(text('INSERT INTO alembic_version VALUES (:revision)'), {'revision': PRODUCTION_DAYS_REVISION})
        db.session.add(ComponenteOT(pl_id=ids['packing_list'], marca='ALMACEN', cantidad=8, tipo='p_torre'))
        other_order = CatalogoOT(ot='2026-7002', cliente='Otro cliente')
        db.session.add(other_order)
        db.session.flush()
        db.session.add_all([
            BitacoraOT(ot_id=ids['ot'], mensaje='Aviso de esta OT', tipo='manual'),
            BitacoraOT(ot_id=other_order.item, mensaje='Mensaje de otra OT', tipo='manual'),
        ])
        db.session.commit()
        reset_schema_capabilities()
    rows = office.get(base).json['data']['rows']
    excluded = next(row for row in rows if row['code'] == 'ALMACEN')
    start = {**command(rows=[{'id': excluded['id'], 'included': False}]), 'date': (plant_day() - timedelta(days=1)).isoformat()}
    assert office.post(base, json=start).status_code == 200
    invite = publish(office, ids)
    assert order_progress_access.INVITATION_CODE.fullmatch(invite)
    assert office.get(link_path(ids)).json['data']['token'] == invite
    assert publish(office, ids) == invite
    customer = invitation_header(invite)
    assert visitor.get(VIEW, headers=customer).status_code == 401
    denied = enter(visitor, invite, 'Pedro')
    assert denied.status_code == 403
    assert denied.json['error']['message'] == 'Ese nombre no tiene autorización para ver los detalles de esta OT.'
    login_result = enter(visitor, invite, '  mArIa  ', environ_overrides={'REMOTE_ADDR': '203.0.113.34'})
    assert login_result.status_code == 201, login_result.json
    assert login_result.json == {'data': {}}
    cookie_header = login_result.headers['Set-Cookie']
    assert all(attribute in cookie_header for attribute in ('HttpOnly', 'SameSite=Strict', f'Path={VIEW}'))
    cookie = visitor.get_cookie(order_progress_access.cookie_name(invite), path=VIEW)
    with app.test_client() as other_browser:
        assert other_browser.get(VIEW, headers=customer).status_code == 401
        assert other_browser.get(VIEW, headers={**customer, **bearer(cookie.value)}).status_code == 401
    assert visitor.get(VIEW, headers=invitation_header('A' * 32)).status_code == 401
    visible = visitor.get(VIEW, headers=customer)
    assert visible.status_code == 200 and visible.headers['Cache-Control'] == 'no-store'
    assert visible.json['data']['name'] == 'María'
    assert [row['code'] for row in visible.json['data']['progress']['rows']] == ['TEST-001']
    assert visible.json['data']['progress'].get('can_edit') is None
    assert visitor.get(VIEW + '?packing_id=999999', headers=customer).status_code == 404
    assert visitor.get(VIEW + '/detail', headers=bearer(invite)).status_code == 401
    detail = visitor.get(VIEW + '/detail', headers=customer)
    assert detail.status_code == 200 and detail.headers['Cache-Control'] == 'no-store'
    assert detail.json['data']['number'] == visible.json['data']['order']
    assert [event['text'] for event in detail.json['data']['messages']] == ['Aviso de esta OT']
    assert detail.json['data']['packing'] == {'quantity': 0, 'weight': 0}
    # El enlace muestra el mismo expediente que la OT con sesión.
    assert {'origin', 'fechas', 'nota', 'site', 'dates'} <= set(detail.json['data']['order'])
    # Una foto que no es de esta OT no se sirve por el enlace.
    assert visitor.get(VIEW + '/photos/999999/thumbnail', headers=customer).status_code == 404
    assert visitor.get(VIEW + '/photos/1/image', headers=bearer(invite)).status_code == 401
    # Reportes y Documentos del enlace: sólo los de esta OT, y sólo con sesión del invitado.
    assert visitor.get(VIEW + '/documents/999999/thumbnail', headers=customer).status_code == 404
    assert visitor.get(VIEW + '/documents/999999/download', headers=customer).status_code == 404
    assert visitor.get(VIEW + '/documents/999999/content', headers=customer).status_code == 404
    # Nada del enlace lleva a Drive.
    assert 'drive.google.com' not in detail.get_data(as_text=True)
    assert visitor.get(VIEW + '/documents/1/download', headers=bearer(invite)).status_code == 401
    assert visitor.get(VIEW + '/cover', headers=customer).status_code == 404
    audit = office.get(link_path(ids) + '/ingresos').json['data']
    assert len(audit) == 1 and audit[0]['name'] == 'María'
    assert audit[0]['ip'] == '203.0.113.34' and audit[0]['user_agent'] == 'Test browser'
    assert audit[0]['started_at'] and audit[0]['expires_at'] and audit[0]['ended_at'] is None
    assert '203.0.113.34' not in str(visible.json)

    management = base + '/sharing'
    assert office.post(management, json={'action': 'create', 'mode': 'view', 'label': 'Anterior'}).status_code == 400
    plant = office.post(management, json={'action': 'create', 'mode': 'plant', 'label': 'Encargada'}).json['token']
    with app.app_context():
        db.session.add(PackingProgressLink(pl_id=ids['packing_list'], mode='view', label='Anterior',
            token_digest=sha256(('A' * 43).encode()).hexdigest(), created_by=ids['users']['admin']))
        db.session.commit()
    assert visitor.get(PLANT, headers=bearer('A' * 43)).status_code == 404
    edit = dict(action='save', expected_version=1, packing_version=1, retry_key=str(uuid.uuid4()),
                rows=[dict(id=str(ids['component']), counts=dict(process=6, pending=4))], observation='Turno mañana')
    assert visitor.post(PLANT, json=edit, headers=customer).status_code == 404
    assert visitor.post(PLANT, json={**edit, 'rows': [{'id': excluded['id'], 'counts': {}}]}, headers=bearer(plant)).status_code == 400
    skipped = {**edit, 'rows': [dict(id=str(ids['component']), counts=dict(ready=6, pending=4))]}
    assert visitor.post(PLANT, json=skipped, headers=bearer(plant)).status_code == 400
    saved = visitor.post(PLANT, json=edit, headers=bearer(plant))
    assert saved.status_code == 200, saved.json
    assert saved.json['data']['summary']['states']['process']['weight'] == 97.2
    assert visitor.post(PLANT, json=edit, headers=bearer(plant)).json['data']['version'] == 2
    move = dict(action='move', expected_version=2, packing_version=1, retry_key=str(uuid.uuid4()),
                move={'id': str(ids['component']), 'from': 'process', 'to': 'ready', 'quantity': 6})
    assert visitor.post(PLANT, json=move, headers=bearer(plant)).status_code == 200

    read = visitor.get(VIEW, headers=customer).json['data']['progress']
    assert read['rows'][0]['counts']['ready'] == 6
    assert read['days'][0]['changes'][0]['delta']['ready'] == 6
    assert 'Turno mañana' not in str(read)
    old = visitor.get(VIEW + '?as_of=' + start['date'], headers=customer).json['data']['progress']
    assert old['rows'][0]['counts']['pending'] == 10
    with app.app_context():
        event = PackingProgressEvent.query.filter_by(version=2).one()
        assert event.actor_name == 'Encargada' and event.actor_id is None and event.share_link_id is not None
        assert OrderProgressSession.query.one().token_digest == sha256(cookie.value.encode()).hexdigest()

    assert publish(office, ids, ['Juan']) == invite
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert publish(office, ids, ['Juan', 'María']) == invite
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert enter(visitor, invite, 'Juan').status_code == 201
    with app.app_context():
        legacy = order_progress_access._serializer().dumps([ids['ot'], invite])
    with app.test_client() as legacy_browser:
        assert enter(legacy_browser, legacy, 'Juan').status_code == 201
        assert legacy_browser.get(VIEW, headers=invitation_header(legacy)).status_code == 200


def test_one_order_link_lists_packings_and_reports_and_can_end_access(app, ids, login):
    office = setup(app, ids, login)
    visitor = app.test_client()
    base = path(ids)
    day = plant_day().isoformat()
    assert office.post(base, json={**command(), 'date': day}).status_code == 200
    with app.app_context():
        second = PackingList(ot_id=ids['ot'], nombre='Segundo packing', orden=2)
        db.session.add(second)
        db.session.flush()
        db.session.add(ComponenteOT(pl_id=second.id, marca='P-02', cantidad=2, tipo='fab'))
        second_id = second.id
        db.session.commit()
    assert office.post(path({**ids, 'packing_list': second_id}), json={**command(), 'date': day}).status_code == 200
    grant(app, ids, keys=('produccion_oficina', 'administrador_sistema'))
    invite = publish(office, ids)
    assert enter(visitor, invite, 'Julián').status_code == 201
    customer = invitation_header(invite)
    report = dict(action='save_report', date=day)
    management = base + '/sharing'
    assert office.post(management, json={**report, 'url': 'https://drive.google.com.example/file/d/AAA'}).status_code == 400
    url = 'https://drive.google.com/file/d/EXAMPLE_2/view'
    assert office.post(management, json={**report, 'url': url}).status_code == 200
    data = visitor.get(f'{VIEW}?packing_id={second_id}', headers=customer).json['data']
    assert {x['id'] for x in data['packings']} == {ids['packing_list'], second_id}
    assert data['progress']['rows'][0]['code'] == 'P-02'
    assert data['reports'] == [{'date': day, 'url': url}]
    assert visitor.post(VIEW + '/logout', headers=customer, json={}).status_code == 200
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert enter(visitor, invite, 'Juan').status_code == 201
    with app.app_context():
        latest = OrderProgressSession.query.order_by(OrderProgressSession.id.desc()).first()
        latest.expires_at = utc_now() - timedelta(seconds=1)
        db.session.commit()
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert enter(visitor, invite, 'Juan').status_code == 201
    assert office.post(link_path(ids), json={'action': 'revoke'}).status_code == 200
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert enter(visitor, invite, 'Juan').status_code == 404
    assert publish(office, ids) != invite


def test_invitation_and_sessions_expire_three_days_after_issue(app, ids, login, monkeypatch):
    office = setup(app, ids, login)
    grant(app, ids, keys=('administrador_sistema',))
    visitor = app.test_client()
    issued_at = datetime(2026, 11, 27, 15)
    now = issued_at
    monkeypatch.setattr(order_progress_access, 'utc_now', lambda: now)
    invite = publish(office, ids)
    expires_at = issued_at + timedelta(days=3)
    assert office.get(link_path(ids)).json['data']['expires_at'] == expires_at.isoformat() + 'Z'

    now = expires_at - timedelta(seconds=1)
    assert publish(office, ids, ('Juan', 'María')) == invite
    assert enter(visitor, invite, 'Juan').status_code == 201
    customer = invitation_header(invite)
    with app.app_context():
        assert OrderProgressSession.query.one().expires_at == expires_at
    visible = visitor.get(VIEW, headers=customer)
    assert visible.status_code == 200
    assert visible.json['data']['progress'] is None

    now = expires_at
    assert visitor.get(VIEW, headers=customer).status_code == 401
    assert visitor.get(VIEW + '/detail', headers=customer).status_code == 401
    assert enter(visitor, invite, 'Juan').status_code == 410
    settings = office.get(link_path(ids)).json['data']
    assert settings['expired'] is True and settings['active'] is False and settings['token'] is None
    renewal = publish(office, ids, ('Juan', 'María'))
    assert renewal != invite
    assert enter(visitor, invite, 'Juan').status_code == 404
    assert enter(visitor, renewal, 'Juan').status_code == 201
