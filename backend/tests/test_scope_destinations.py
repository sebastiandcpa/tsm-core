"""Explicit Sub-OT/site flow, identity correction and unused lot deletion."""
from datetime import datetime
import pytest
from db_config import db
from models.alcance_ot import OTAlcance, OTEstructura, Site, PLCoberturaEstructura
from models.catalogo_ot import OTSubOTEstado, EventoAuditoria
from models.produccion import PackingList, PackingListRevision
from test_order_scope import roles


@pytest.fixture()
def destinations(app, roles, migrated_schema):
    with app.app_context():
        subs = [OTSubOTEstado(ot_id=roles['ot'], orden=i + 1, numero=f'2026-0136-{i + 1}',
            descripcion=f'Torre {height} m', cantidad=1, estado='VIGENTE') for i, height in enumerate((18, 42))]
        db.session.add_all(subs); db.session.flush()
        items = [OTAlcance(ot_id=roles['ot'], sub_ot_id=sub.id, granularidad='ESTRUCTURAS',
            unidad='TORRE', estado='BORRADOR' if i == 0 else 'CONFIRMADO',
            cantidad_confirmada=None if i == 0 else 1,
            fecha_confirmacion=None if i == 0 else datetime(2026, 10, 1)) for i, sub in enumerate(subs)]
        site = Site(nombre='GRANJA PULPINES', cliente='FAIPTEL')
        db.session.add_all([*items, site]); db.session.flush()
        tower = OTEstructura(ot_id=roles['ot'], alcance_id=items[0].id, codigo='T02', site_id=site.id, tipo_diseno='TV 42 m')
        db.session.add(tower); db.session.commit()
        return {'ot': roles['ot'], 'subs': [s.id for s in subs], 'items': [s.id for s in items], 'tower': tower.id, 'site': site.id}


def endpoint(data):
    return f"/api/v1/orders/{data['ot']}/scope/destinations"


def correction(data, **extra):
    return {'sub_ot_id': data['subs'][1], 'alcance_id': data['items'][1],
        'expected_alcance_version': 1, 'estructura_id': data['tower'], 'expected_version': 1,
        'site_id': data['site'], 'motivo': 'La torre de 42 m quedó en la partida de 18 m.', **extra}


def test_correcting_t02_preserves_identity_site_and_links_the_existing_pl(app, login, destinations):
    session = login('admin')
    response = session.post(endpoint(destinations), json=correction(destinations))
    assert response.status_code == 200, response.get_json()
    data = response.get_json()['data']
    assert len(data['estructuras']) == 1
    row = data['estructuras'][0]
    assert row['id'] == destinations['tower'] and row['codigo'] == 'T02'
    assert row['alcance_id'] == destinations['items'][1] and row['site']['id'] == destinations['site']
    created = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'TV-H42'})
    packing = created.get_json()['pl']
    linked = session.put(f"/api/produccion/packing_lists/{packing['id']}", json={
        'nombre': 'TV-H42', 'estructura_ids': [row['id']], 'expected_version': packing['version']})
    assert linked.status_code == 200, linked.get_json()
    assert linked.get_json()['pl']['site'] == 'GRANJA PULPINES'
    with app.app_context():
        assert EventoAuditoria.query.filter_by(accion='OT_ESTRUCTURA_ALCANCE_CORREGIDO').count() == 1


@pytest.mark.parametrize('change,code', [
    ({'expected_version': 99}, 'VERSION_CONFLICT'),
    ({'expected_alcance_version': 99}, 'VERSION_CONFLICT'),
    ({'motivo': ''}, 'REASON_REQUIRED'),
    ({'sub_ot_id': 99999}, 'SUB_OT_NOT_FOUND'),
])
def test_failed_correction_leaves_tower_untouched(app, login, destinations, change, code):
    response = login('admin').post(endpoint(destinations), json=correction(destinations, **change))
    assert response.get_json()['error']['code'] == code
    with app.app_context():
        assert db.session.get(OTEstructura, destinations['tower']).alcance_id == destinations['items'][0]


def test_site_failure_rolls_back_scope_confirmation_and_structure_creation(app, login, destinations):
    response = login('admin').post(endpoint(destinations), json={
        'sub_ot_id': destinations['subs'][0], 'site_id': 999999,
        'confirmacion': {'cantidad_confirmada': 2, 'unidad': 'TORRE', 'motivo': 'Revisión', 'referencia': 'Sub-OT 1'},
    })
    assert response.status_code == 404, response.get_json()
    with app.app_context():
        assert db.session.get(OTAlcance, destinations['items'][0]).estado == 'BORRADOR'
        assert OTEstructura.query.filter_by(ot_id=destinations['ot']).count() == 1


def test_site_registration_confirms_selected_sub_ot_and_generates_a_free_code(app, login, destinations):
    response = login('admin').post(endpoint(destinations), json={
        'sub_ot_id': destinations['subs'][0], 'site': {'nombre': 'TAYAL', 'cliente': 'FAIPTEL'},
        'confirmacion': {'cantidad_confirmada': 2, 'unidad': 'TORRE', 'motivo': 'Revisión', 'referencia': 'Sub-OT 1'},
    })
    assert response.status_code == 200, response.get_json()
    row = next(e for e in response.get_json()['data']['estructuras'] if e['id'] == response.get_json()['estructura_id'])
    assert row['codigo'] == 'T01' and row['site']['nombre'] == 'TAYAL'
    assert row['alcance_id'] == destinations['items'][0]


def test_blank_sub_ot_is_not_assigned_to_the_first_partida(app, login, destinations):
    response = login('admin').post(endpoint(destinations), json={'site_id': destinations['site']})
    assert response.status_code == 422
    assert response.get_json()['error']['code'] == 'SUB_OT_REQUIRED'


def test_full_scope_rejects_an_extra_destination(app, login, destinations):
    session = login('admin')
    assert session.post(endpoint(destinations), json=correction(destinations)).status_code == 200
    extra = session.post(endpoint(destinations), json={'sub_ot_id': destinations['subs'][1], 'site_id': destinations['site']})
    assert extra.status_code == 409 and extra.get_json()['error']['code'] == 'SCOPE_EXCEEDED'


def test_site_change_refreshes_linked_packing_list_site_and_version(app, login, destinations):
    session = login('admin')
    fixed = session.post(endpoint(destinations), json=correction(destinations)).get_json()['data']['estructuras'][0]
    packing = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'TV-H42', 'estructura_ids': [fixed['id']]}).get_json()['pl']
    with app.app_context():
        other = Site(nombre='Nuevo destino'); db.session.add(other); db.session.commit(); site_id = other.id
    response = session.post(f"/api/v1/orders/{destinations['ot']}/structures/site", json={'site_id': site_id,
        'motivo': 'Corrección de destino', 'estructuras': [{'id': fixed['id'], 'version': fixed['version']}]})
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        row = db.session.get(PackingList, packing['id'])
        assert row.site == 'Nuevo destino' and row.version > packing['version']


def test_empty_packing_list_is_deleted_and_order_is_compacted(app, login, destinations):
    session = login('admin')
    created = [session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': name}).get_json()['pl'] for name in ('Error', 'Conservar')]
    response = session.delete(f"/api/produccion/packing_lists/{created[0]['id']}?permanent=1&expected_version={created[0]['version']}")
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert db.session.get(PackingList, created[0]['id']) is None
        assert db.session.get(PackingList, created[1]['id']).orden == 1
        assert EventoAuditoria.query.filter_by(accion='PL_BORRADO').count() == 1


def test_delete_refuses_imported_packing_list_and_stale_version(app, login, roles, migrated_schema):
    session = login('admin')
    response = session.delete(f"/api/produccion/packing_lists/{roles['packing_list']}?permanent=1&expected_version=1")
    assert response.status_code == 409 and response.get_json()['code'] == 'PACKING_LIST_IN_USE'
    created = session.post('/api/produccion/packing_lists', json={'ot_id': roles['ot'], 'nombre': 'Error'}).get_json()['pl']
    stale = session.delete(f"/api/produccion/packing_lists/{created['id']}?permanent=1&expected_version=99")
    assert stale.status_code == 409 and stale.get_json()['code'] == 'VERSION_CONFLICT'
    with app.app_context():
        assert db.session.get(PackingList, created['id']) is not None


def test_plant_cannot_use_destination_or_delete_endpoints(login, roles, migrated_schema):
    session = login('viewer')
    assert session.post(f"/api/v1/orders/{roles['ot']}/scope/destinations", json={}).status_code == 403
    assert session.delete(f"/api/produccion/packing_lists/{roles['packing_list']}?permanent=1&expected_version=1").status_code == 403


def test_correction_cannot_move_a_structure_already_used_by_a_pl(app, login, destinations):
    session = login('admin')
    packing = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'Vinculado'}).get_json()['pl']
    with app.app_context():
        db.session.add(PLCoberturaEstructura(ot_id=destinations['ot'], pl_id=packing['id'], estructura_id=destinations['tower']))
        db.session.commit()
    response = session.post(endpoint(destinations), json=correction(destinations))
    assert response.status_code == 409 and response.get_json()['error']['code'] == 'STRUCTURE_SCOPE_FROZEN'
    with app.app_context():
        assert db.session.get(OTEstructura, destinations['tower']).alcance_id == destinations['items'][0]


def test_deleting_empty_linked_pl_keeps_the_site_and_structure(app, login, destinations):
    session = login('admin')
    assert session.post(endpoint(destinations), json=correction(destinations)).status_code == 200
    packing = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'Error', 'estructura_ids': [destinations['tower']]}).get_json()['pl']
    response = session.delete(f"/api/produccion/packing_lists/{packing['id']}?permanent=1&expected_version={packing['version']}")
    assert response.status_code == 200, response.get_json()
    with app.app_context():
        assert PLCoberturaEstructura.query.filter_by(pl_id=packing['id']).count() == 0
        assert db.session.get(OTEstructura, destinations['tower']).site_id == destinations['site']


def test_empty_pl_with_revision_is_preserved(app, login, destinations):
    session = login('admin')
    packing = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'Con historial'}).get_json()['pl']
    with app.app_context():
        db.session.add(PackingListRevision(pl_id=packing['id'], origen_revision='MANUAL', numero_revision=1, estado='ACTIVA'))
        db.session.commit()
    response = session.delete(f"/api/produccion/packing_lists/{packing['id']}?permanent=1&expected_version={packing['version']}")
    assert response.status_code == 409 and response.get_json()['code'] == 'PACKING_LIST_IN_USE'
    with app.app_context():
        assert db.session.get(PackingList, packing['id']) is not None


def test_identity_rename_cannot_replace_a_linked_site_with_free_text(app, login, destinations):
    session = login('admin')
    assert session.post(endpoint(destinations), json=correction(destinations)).status_code == 200
    packing = session.post('/api/produccion/packing_lists', json={'ot_id': destinations['ot'], 'nombre': 'TV-H42', 'estructura_ids': [destinations['tower']]}).get_json()['pl']
    response = session.put(f"/api/produccion/packing_lists/{packing['id']}", json={'nombre': 'TV-H42 corregido', 'site': 'Otro texto'})
    assert response.status_code == 200, response.get_json()
    assert response.get_json()['pl']['site'] == 'GRANJA PULPINES'
