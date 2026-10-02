"""Alcance operativo de la OT: Sub-OT estable, estructuras, sites y aclaraciones.

Fase 1 de ``docs/product/FLUJO_PROPUESTO_PRODUCCION_SUBOTS_SITES_REVISIONES_ENTREGAS.md``.
Lo que estas pruebas protegen, con el criterio de aceptación de §15 al lado:

* A01 — una OT sin PDF ni Sub-OT prepara estructuras sin códigos inventados.
* A02 — «20 torres» frente a «40» en la tabla: se guarda la discrepancia, no se
  corrige por inferencia, y confirmar exige motivo y referencia.
* A03 — volver a confirmar el documento conserva la identidad de las Sub-OT y
  retira, en lugar de borrar, la que el alcance ya usa.
* A04/A05/A06 — dos estructuras iguales son dos identidades; pueden compartir
  site; cambiar el site conserva el id y deja historial.
* A27 — una OT cerrada no cambia su alcance, y una completada no lo amplía.
"""

import uuid
from datetime import timedelta

import pytest

from db_config import db
from models.alcance_ot import (
    OTAlcance, OTAlcanceAclaracion, OTEstructura, OTEstructuraSite, Site,
)
from models.catalogo_ot import (
    CatalogoOTV5, EventoAuditoria, OTDocumentoAnalisis, OTSubOTEstado, utc_now,
)
from models.produccion import PackingList
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


@pytest.fixture()
def roles(app, ids):
    """admin → administrador, editor → producción oficina, viewer → planta."""
    with app.app_context():
        ensure_production_storage_schema()
        for username, role in (
            ('admin', 'administrador_sistema'),
            ('editor', 'produccion_oficina'),
            ('viewer', 'produccion_planta'),
        ):
            user = db.session.get(Usuario, ids['users'][username])
            user.roles = [RolSistema.query.filter_by(clave=role).one()]
        db.session.commit()
    return ids


def _sub_ot(app, order_id, numero, descripcion, cantidad, orden=1):
    with app.app_context():
        fila = OTSubOTEstado(
            ot_id=order_id, orden=orden, numero=numero,
            descripcion=descripcion, cantidad=cantidad, estado='VIGENTE',
        )
        db.session.add(fila)
        db.session.commit()
        return fila.id


def _scope(session, order_id):
    response = session.get(f'/api/v1/orders/{order_id}/scope')
    assert response.status_code == 200, response.get_json()
    return response.get_json()['data']


def _item(scope, alcance_id):
    return next(item for item in scope['alcances'] if item['id'] == alcance_id)


def _prepare(session, order_id, **body):
    body.setdefault('granularidad', 'ESTRUCTURAS')
    body.setdefault('unidad', 'TORRE')
    response = session.post(f'/api/v1/orders/{order_id}/scope/items', json=body)
    assert response.status_code == 200, response.get_json()
    return response.get_json()['alcance_id'], response.get_json()['data']


def _confirm(session, order_id, alcance_id, version, cantidad, **extra):
    body = {
        'confirmar': True,
        'cantidad_confirmada': cantidad,
        'unidad': 'TORRE',
        'motivo': 'El cliente aclaró la cantidad por correo.',
        'referencia': 'Correo del cliente 25/09/2026',
        'expected_version': version,
    }
    body.update(extra)
    return session.post(
        f'/api/v1/orders/{order_id}/scope/items/{alcance_id}/clarifications', json=body,
    )


def _structures(session, order_id, alcance_id, dry_run=False, **body):
    suffix = '?dry_run=1' if dry_run else ''
    return session.post(
        f'/api/v1/orders/{order_id}/scope/items/{alcance_id}/structures{suffix}',
        json=body,
    )


def _actions(app, order_id):
    with app.app_context():
        return [
            evento.accion for evento in EventoAuditoria.query
            .filter_by(ot_id=order_id).order_by(EventoAuditoria.id)
        ]


# --- esquema y permisos ----------------------------------------------------------

def test_scope_requires_its_schema(login, roles):
    response = login('admin').get(f"/api/v1/orders/{roles['ot']}/scope")

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


def test_plant_cannot_read_or_prepare_full_scope(login, roles, migrated_schema):
    session = login('viewer')

    read = session.get(f"/api/v1/orders/{roles['ot']}/scope")
    denied = session.post(
        f"/api/v1/orders/{roles['ot']}/scope/items",
        json={'granularidad': 'ESTRUCTURAS', 'unidad': 'TORRE'},
    )

    assert read.status_code == 403
    assert denied.status_code == 403


@pytest.mark.parametrize('role_keys, allowed', [
    (('administrador_sistema',), True),
    (('produccion_oficina',), True),
    (('produccion_planta',), False),
    (('comercial',), False),
    (('produccion_oficina', 'produccion_planta'), True),
])
def test_scope_visibility_matches_direct_access(app, login, roles, migrated_schema, role_keys, allowed):
    with app.app_context():
        user = db.session.get(Usuario, roles['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave=key).one() for key in role_keys]
        db.session.commit()
    session = login('admin')
    workspace = session.get(f"/api/v1/orders/{roles['ot']}/workspace")
    assert workspace.status_code == 200
    assert workspace.get_json()['data']['capabilities']['view_scope'] is allowed
    assert session.get(f"/api/v1/orders/{roles['ot']}/scope").status_code == (200 if allowed else 403)


def test_office_production_prepares_and_confirms(login, roles, migrated_schema):
    session = login('editor')

    alcance_id, scope = _prepare(session, roles['ot'])
    confirmed = _confirm(session, roles['ot'], alcance_id, 1, 2)

    assert scope['permisos']['ampliar'] is True
    assert confirmed.status_code == 200, confirmed.get_json()


# --- A01: OT sin PDF ni Sub-OT ------------------------------------------------------

def test_an_order_without_sub_ot_prepares_structures_directly(
    app, login, roles, migrated_schema,
):
    session = login('admin')

    alcance_id, scope = _prepare(session, roles['ot'], unidad='poste')
    created = _structures(session, roles['ot'], alcance_id, prefijo='P', cantidad=3)

    assert scope['sub_ots'] == []
    assert _item(scope, alcance_id)['sub_ot'] is None
    assert _item(scope, alcance_id)['estado'] == 'BORRADOR'
    assert _item(scope, alcance_id)['unidad'] == 'POSTE'
    assert created.status_code == 200, created.get_json()
    data = created.get_json()['data']
    assert [row['codigo'] for row in data['estructuras']] == ['P01', 'P02', 'P03']
    # Preparar no inventa ningún código documental.
    with app.app_context():
        assert OTSubOTEstado.query.filter_by(ot_id=roles['ot']).count() == 0


# --- A02: descripción 20, columna 40 -----------------------------------------------

def test_the_document_quantity_is_kept_and_the_discrepancy_is_visible(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    sub_ot_id = _sub_ot(
        app, roles['ot'], '2026-0138-1', 'SUMINISTRO DE 20 TAC 21 MTS', 40,
    )

    alcance_id, scope = _prepare(session, roles['ot'], sub_ot_id=sub_ot_id)

    item = _item(scope, alcance_id)
    assert item['estado'] == 'BORRADOR'
    assert item['documental'] == {'cantidad': 40, 'texto': 'SUMINISTRO DE 20 TAC 21 MTS'}
    unconfirmed = next(a for a in item['alertas'] if a['code'] == 'SCOPE_UNCONFIRMED')
    assert '40 (sin unidad declarada)' in unconfirmed['message']
    # Nada se generó a partir del 40: ni estructuras ni una cantidad confirmada.
    assert item['cantidad_confirmada'] is None
    assert scope['estructuras'] == []


def test_confirming_requires_reason_and_reference_and_keeps_the_document(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    sub_ot_id = _sub_ot(app, roles['ot'], '2026-0138-1', '20 TAC 21 MTS', 40)
    alcance_id, _ = _prepare(session, roles['ot'], sub_ot_id=sub_ot_id)

    without_reference = _confirm(session, roles['ot'], alcance_id, 1, 20, referencia='')
    without_reason = _confirm(session, roles['ot'], alcance_id, 1, 20, motivo='  ')
    confirmed = _confirm(session, roles['ot'], alcance_id, 1, 20)

    assert without_reference.status_code == 422
    assert without_reason.status_code == 422
    assert without_reason.get_json()['error']['code'] == 'REASON_REQUIRED'
    assert confirmed.status_code == 200, confirmed.get_json()
    item = _item(confirmed.get_json()['data'], alcance_id)
    assert item['estado'] == 'CONFIRMADO'
    assert item['cantidad_confirmada'] == 20
    assert item['unidad'] == 'TORRE'
    assert [a['code'] for a in item['alertas']] == ['DOCUMENT_DIFFERS', 'STRUCTURES_MISSING']
    assert item['aclaraciones'][0]['cantidad_documental'] == 40
    assert item['aclaraciones'][0]['referencia'] == 'Correo del cliente 25/09/2026'
    with app.app_context():
        # El documento sigue diciendo 40: confirmar no lo reescribe.
        assert db.session.get(OTSubOTEstado, sub_ot_id).cantidad == 40
        aclaracion = OTAlcanceAclaracion.query.filter_by(alcance_id=alcance_id).one()
        assert aclaracion.confirma is True
        assert aclaracion.texto_documental == '2026-0138-1 · 20 TAC 21 MTS'
        evento = EventoAuditoria.query.filter_by(accion='OT_ALCANCE_CONFIRMADO').one()
        assert evento.motivo == 'El cliente aclaró la cantidad por correo.'
        assert evento.despues_json['cantidad_confirmada'] == '20.000'


def test_a_clarification_without_confirming_leaves_the_draft(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])

    response = session.post(
        f"/api/v1/orders/{roles['ot']}/scope/items/{alcance_id}/clarifications",
        json={'motivo': 'Se consultó al cliente qué representa el 40.'},
    )

    assert response.status_code == 200, response.get_json()
    item = _item(response.get_json()['data'], alcance_id)
    assert item['estado'] == 'BORRADOR'
    assert item['aclaraciones'][0]['confirma'] is False
    assert 'OT_ALCANCE_ACLARADO' in _actions(app, roles['ot'])


def test_a_clarification_is_append_only(app, login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    _confirm(session, roles['ot'], alcance_id, 1, 5)

    with app.app_context():
        aclaracion = OTAlcanceAclaracion.query.filter_by(alcance_id=alcance_id).one()
        aclaracion.motivo = 'reescrito'
        with pytest.raises(ValueError, match='append-only'):
            db.session.flush()
        db.session.rollback()


# --- estructuras -------------------------------------------------------------------

def test_a_series_is_previewed_created_and_bounded_by_the_confirmed_scope(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    assert _confirm(session, roles['ot'], alcance_id, 1, 20).status_code == 200

    preview = _structures(session, roles['ot'], alcance_id, dry_run=True, prefijo='T', cantidad=20)
    with app.app_context():
        assert OTEstructura.query.count() == 0
    created = _structures(session, roles['ot'], alcance_id, prefijo='T', cantidad=20)
    one_more = _structures(session, roles['ot'], alcance_id, codigos=['T21'])
    repeated = _structures(session, roles['ot'], alcance_id, codigos=['t01'])
    below = _confirm(session, roles['ot'], alcance_id, 2, 18)

    assert preview.status_code == 200, preview.get_json()
    assert preview.get_json()['data']['codigos'][0] == 'T01'
    assert preview.get_json()['data']['codigos'][-1] == 'T20'
    assert preview.get_json()['data']['activas_despues'] == 20
    assert created.status_code == 200, created.get_json()
    assert len(created.get_json()['creadas']['ids']) == 20
    assert one_more.status_code == 409
    assert one_more.get_json()['error']['code'] == 'SCOPE_EXCEEDED'
    assert one_more.get_json()['error']['details'] == {
        'confirmada': 20, 'activas': 20, 'solicitadas': 1,
    }
    # Un código se compara normalizado: «t01» es T01.
    assert repeated.status_code == 409
    assert repeated.get_json()['error']['code'] in {'SCOPE_EXCEEDED', 'STRUCTURE_CODE_EXISTS'}
    assert below.status_code == 409
    assert below.get_json()['error']['code'] == 'SCOPE_BELOW_STRUCTURES'
    item = _item(created.get_json()['data'], alcance_id)
    assert item['estructuras'] == {'activas': 20, 'retiradas': 0, 'sin_site': 20}
    assert 'STRUCTURES_MISSING' not in [a['code'] for a in item['alertas']]


def test_a_repeated_code_is_rejected_in_a_draft_scope(login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    _structures(session, roles['ot'], alcance_id, codigos=['T01'])

    repeated = _structures(session, roles['ot'], alcance_id, codigos=[' t01 '])
    in_list = _structures(session, roles['ot'], alcance_id, codigos=['T05', 'T05'])

    assert repeated.status_code == 409
    assert repeated.get_json()['error']['code'] == 'STRUCTURE_CODE_EXISTS'
    assert in_list.status_code == 422
    assert in_list.get_json()['error']['code'] == 'DUPLICATE_STRUCTURE_CODE'


def test_a_series_keeps_its_width_when_it_crosses_a_power_of_ten(
    login, roles, migrated_schema,
):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])

    preview = _structures(
        session, roles['ot'], alcance_id, dry_run=True, prefijo='T', inicio=98, cantidad=3,
    )

    assert preview.get_json()['data']['codigos'] == ['T098', 'T099', 'T100']


def test_a_quantity_scope_does_not_identify_structures(login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'], granularidad='CANTIDAD', unidad='UND')

    response = _structures(session, roles['ot'], alcance_id, codigos=['X1'])

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCOPE_NOT_STRUCTURED'


def test_a_retired_structure_keeps_its_code_reserved(app, login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    created = _structures(session, roles['ot'], alcance_id, codigos=['T01', 'T02'])
    t01 = created.get_json()['creadas']['ids'][0]

    without_reason = session.post(
        f"/api/v1/orders/{roles['ot']}/structures/{t01}/retire",
        json={'expected_version': 1},
    )
    retired = session.post(
        f"/api/v1/orders/{roles['ot']}/structures/{t01}/retire",
        json={'expected_version': 1, 'motivo': 'El cliente anuló la torre.'},
    )
    reused = _structures(session, roles['ot'], alcance_id, codigos=['T01'])
    retire_scope = session.post(
        f"/api/v1/orders/{roles['ot']}/scope/items/{alcance_id}/retire",
        json={'expected_version': 1, 'motivo': 'Ya no aplica.'},
    )

    assert without_reason.status_code == 422
    assert retired.status_code == 200, retired.get_json()
    assert _item(retired.get_json()['data'], alcance_id)['estructuras']['retiradas'] == 1
    assert reused.status_code == 409
    assert reused.get_json()['error']['code'] == 'STRUCTURE_CODE_EXISTS'
    assert retire_scope.status_code == 409
    assert retire_scope.get_json()['error']['code'] == 'SCOPE_HAS_STRUCTURES'
    assert 'OT_ESTRUCTURA_RETIRADA' in _actions(app, roles['ot'])


def test_editing_a_structure_keeps_its_identity(app, login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    ids = _structures(session, roles['ot'], alcance_id, codigos=['T01', 'T02']).get_json()['creadas']['ids']

    renamed = session.patch(
        f"/api/v1/orders/{roles['ot']}/structures/{ids[0]}",
        json={'expected_version': 1, 'codigo': 't-01', 'codigo_cliente': 'SITE-TW-881'},
    )
    clash = session.patch(
        f"/api/v1/orders/{roles['ot']}/structures/{ids[0]}",
        json={'expected_version': 2, 'codigo': 'T02'},
    )
    stale = session.patch(
        f"/api/v1/orders/{roles['ot']}/structures/{ids[0]}",
        json={'expected_version': 1, 'tipo_diseno': 'TAC 21 m'},
    )

    assert renamed.status_code == 200, renamed.get_json()
    estructura = next(
        row for row in renamed.get_json()['data']['estructuras'] if row['id'] == ids[0]
    )
    assert estructura['codigo'] == 'T-01'
    assert estructura['codigo_cliente'] == 'SITE-TW-881'
    assert clash.status_code == 409
    assert stale.status_code == 409
    assert stale.get_json()['error']['current_version'] == 2


# --- sites: A05 y A06 --------------------------------------------------------------

def _site(session, **body):
    response = session.post('/api/v1/sites', json=body)
    assert response.status_code == 201, response.get_json()
    return response.get_json()['data']['id']


def test_structures_share_a_site_and_a_change_keeps_identity_and_history(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    norte = _site(session, nombre='Site Norte', cliente='Cliente de prueba', codigo='N-01')
    sur = _site(session, nombre='Site Sur', cliente='Cliente de prueba')
    alcance_id, _ = _prepare(session, roles['ot'])
    t01, t02 = _structures(session, roles['ot'], alcance_id, codigos=['T01', 'T02']).get_json()['creadas']['ids']

    shared = session.post(f"/api/v1/orders/{roles['ot']}/structures/site", json={
        'site_id': norte, 'estructuras': [{'id': t01, 'version': 1}, {'id': t02, 'version': 1}],
    })
    without_reason = session.post(f"/api/v1/orders/{roles['ot']}/structures/site", json={
        'site_id': sur, 'estructuras': [{'id': t01, 'version': 2}],
    })
    moved = session.post(f"/api/v1/orders/{roles['ot']}/structures/site", json={
        'site_id': sur, 'motivo': 'Reasignación del cliente, correo 26/09.',
        'estructuras': [{'id': t01, 'version': 2}],
    })

    assert shared.status_code == 200, shared.get_json()
    assert shared.get_json()['resultado'] == {'actualizadas': 2, 'sin_cambio': 0}
    assert without_reason.status_code == 422
    assert without_reason.get_json()['error']['code'] == 'REASON_REQUIRED'
    assert moved.status_code == 200, moved.get_json()
    rows = {row['id']: row for row in moved.get_json()['data']['estructuras']}
    assert rows[t01]['site']['id'] == sur
    assert rows[t01]['codigo'] == 'T01'
    assert rows[t02]['site']['id'] == norte
    with app.app_context():
        history = [
            (row.site_anterior_id, row.site_nuevo_id, row.motivo)
            for row in OTEstructuraSite.query.filter_by(estructura_id=t01)
            .order_by(OTEstructuraSite.id)
        ]
        assert history == [
            (None, norte, None),
            (norte, sur, 'Reasignación del cliente, correo 26/09.'),
        ]
        assert OTEstructura.query.filter_by(ot_id=roles['ot']).count() == 2


def test_a_stale_structure_blocks_the_whole_site_assignment(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    norte = _site(session, nombre='Site Norte')
    alcance_id, _ = _prepare(session, roles['ot'])
    t01, t02 = _structures(session, roles['ot'], alcance_id, codigos=['T01', 'T02']).get_json()['creadas']['ids']
    session.patch(
        f"/api/v1/orders/{roles['ot']}/structures/{t02}",
        json={'expected_version': 1, 'tipo_diseno': 'TAC'},
    )

    response = session.post(f"/api/v1/orders/{roles['ot']}/structures/site", json={
        'site_id': norte, 'estructuras': [{'id': t01, 'version': 1}, {'id': t02, 'version': 1}],
    })

    assert response.status_code == 409
    assert response.get_json()['error']['details'] == {'codigos': ['T02']}
    with app.app_context():
        assert OTEstructura.query.filter(OTEstructura.site_id.isnot(None)).count() == 0
        assert OTEstructuraSite.query.count() == 0


def test_site_codes_are_unique_per_client_and_homonyms_need_confirmation(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    _site(session, nombre='Site Norte', cliente='Cliente X', codigo='N1')

    same_code = session.post('/api/v1/sites', json={
        'nombre': 'Otro nombre', 'cliente': 'cliente x', 'codigo': 'n1',
    })
    homonym = session.post('/api/v1/sites', json={'nombre': 'site norte', 'cliente': 'Cliente Y'})
    confirmed = session.post('/api/v1/sites', json={
        'nombre': 'site norte', 'cliente': 'Cliente Y', 'permitir_homonimo': True,
    })
    listed = session.get('/api/v1/sites?search=norte')

    assert same_code.status_code == 409
    assert same_code.get_json()['error']['code'] == 'SITE_CODE_EXISTS'
    assert homonym.status_code == 409
    assert homonym.get_json()['error']['code'] == 'SITE_HOMONYM'
    assert homonym.get_json()['error']['details']['coincidencias'][0]['cliente'] == 'Cliente X'
    assert confirmed.status_code == 201
    assert [site['cliente'] for site in listed.get_json()['data']] == ['Cliente X', 'Cliente Y']
    with app.app_context():
        assert Site.query.count() == 2


def test_a_legacy_packing_list_site_is_shown_but_not_converted(
    app, login, roles, migrated_schema,
):
    with app.app_context():
        packing_list = db.session.get(PackingList, roles['packing_list'])
        packing_list.site = '  SE CHILCA  '
        db.session.commit()

    scope = _scope(login('admin'), roles['ot'])

    assert scope['sites_heredados'] == [{
        'packing_list_id': roles['packing_list'],
        'packing_list': 'PL DE PRUEBA',
        'site': 'SE CHILCA',
    }]
    with app.app_context():
        assert Site.query.count() == 0


# --- A27: ciclo de vida --------------------------------------------------------------

def _set_state(app, order_id, state):
    with app.app_context():
        row = db.session.get(CatalogoOTV5, order_id) or CatalogoOTV5(ot_id=order_id)
        row.estado_operacional = state
        db.session.add(row)
        db.session.commit()


def test_a_closed_order_does_not_change_its_scope(app, login, roles, migrated_schema):
    session = login('admin')
    alcance_id, _ = _prepare(session, roles['ot'])
    _set_state(app, roles['ot'], 'CERRADA')

    prepare = session.post(
        f"/api/v1/orders/{roles['ot']}/scope/items",
        json={'granularidad': 'ESTRUCTURAS', 'unidad': 'TORRE'},
    )
    edit = session.patch(
        f"/api/v1/orders/{roles['ot']}/scope/items/{alcance_id}",
        json={'expected_version': 1, 'descripcion': 'x'},
    )

    assert prepare.status_code == 409
    assert prepare.get_json()['error']['code'] == 'ORDER_CLOSED'
    assert edit.status_code == 409
    assert _scope(session, roles['ot'])['permisos'] == {
        'editar': False, 'ampliar': False, 'aclarar': False, 'confirmar': False,
    }


def test_a_completed_order_is_not_expanded_but_still_assigns_sites(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    norte = _site(session, nombre='Site Norte')
    alcance_id, _ = _prepare(session, roles['ot'])
    t01 = _structures(session, roles['ot'], alcance_id, codigos=['T01']).get_json()['creadas']['ids'][0]
    _set_state(app, roles['ot'], 'COMPLETADA')

    more = _structures(session, roles['ot'], alcance_id, codigos=['T02'])
    confirm = _confirm(session, roles['ot'], alcance_id, 1, 2)
    site = session.post(f"/api/v1/orders/{roles['ot']}/structures/site", json={
        'site_id': norte, 'estructuras': [{'id': t01, 'version': 1}],
    })

    assert more.status_code == 409
    assert more.get_json()['error']['code'] == 'ORDER_COMPLETED'
    assert confirm.status_code == 409
    assert site.status_code == 200, site.get_json()


# --- A03: Sub-OT estable al volver a confirmar el documento ----------------------------

def _work_order_body(version):
    return {
        'ot': '2026-TEST',
        'cliente': 'Cliente de prueba',
        'descripcion': 'OT para pruebas de seguridad',
        'fecha_iniciado': '2026-07-30',
        'fecha_termino': '2026-09-30',
        'estado': 'En Proceso',
        'expected_version': version,
    }


def _confirm_document(app, session, ids, sub_ot):
    """Confirma sobre la OT un documento ya analizado con estas Sub-OT."""
    with app.app_context():
        analysis = OTDocumentoAnalisis(
            id=str(uuid.uuid4()),
            usuario_id=ids['users']['admin'],
            ot_id=ids['ot'],
            nombre_archivo='origen.pdf',
            tamano=5,
            sha256='0' * 64,
            contenido=b'%PDF-',
            estado='ANALIZADO',
            resultado={'propuesta': {}, 'analizador_version': 'test'},
            creado_en=utc_now(),
            expira_en=utc_now() + timedelta(hours=1),
        )
        db.session.add(analysis)
        db.session.commit()
        analysis_id = analysis.id
    order = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']
    response = session.patch(f"/api/v1/orders/{ids['ot']}", json={
        **_work_order_body(order['version']),
        'documento_origen': {'analisis_id': analysis_id, 'datos': {'sub_ot': sub_ot}},
    })
    assert response.status_code == 200, response.get_json()
    return response.get_json()['data']['origin']['sub_ot']


def test_reconfirming_the_document_keeps_sub_ot_identity(
    app, login, roles, migrated_schema,
):
    session = login('admin')
    first = _confirm_document(app, session, roles, [
        {'numero': '2026-TEST-1', 'descripcion': '20 TAC 21 MTS', 'cantidad': 40},
        {'numero': '2026-TEST-2', 'descripcion': 'PERNERIA', 'cantidad': 2},
    ])
    tac_id = first[0]['id']
    alcance_id, _ = _prepare(session, roles['ot'], sub_ot_id=tac_id)

    # La edición devuelve el id de la primera y cambia su descripción; la
    # segunda desaparece del documento y nada la usa; llega una tercera.
    second = _confirm_document(app, session, roles, [
        {'id': tac_id, 'numero': '2026-TEST-1', 'descripcion': 'TAC 21 M', 'cantidad': 40},
        {'numero': '2026-TEST-3', 'descripcion': 'PLATAFORMA', 'cantidad': 1},
    ])
    # Un documento posterior deja de listar la que el alcance usa.
    third = _confirm_document(app, session, roles, [
        {'numero': '2026-TEST-3', 'descripcion': 'PLATAFORMA', 'cantidad': 1},
    ])

    assert second[0]['id'] == tac_id
    assert second[0]['descripcion'] == 'TAC 21 M'
    assert [row['numero'] for row in third] == ['2026-TEST-3']
    with app.app_context():
        # Por número y no por id: SQLite reutiliza el id de la fila borrada.
        assert OTSubOTEstado.query.filter_by(numero='2026-TEST-2').count() == 0
        tac = db.session.get(OTSubOTEstado, tac_id)
        assert tac.estado == 'RETIRADA'
        assert tac.fecha_retiro is not None
        assert db.session.get(OTAlcance, alcance_id).sub_ot_id == tac_id
    scope = _scope(session, roles['ot'])
    assert 'SUB_OT_RETIRED' in [a['code'] for a in _item(scope, alcance_id)['alertas']]
    assert [row['estado'] for row in scope['sub_ots']] == ['VIGENTE', 'RETIRADA']

    # Si vuelve a aparecer por número exacto, recupera su identidad.
    fourth = _confirm_document(app, session, roles, [
        {'numero': '2026-test-1', 'descripcion': 'TAC 21 M', 'cantidad': 40},
        {'numero': '2026-TEST-3', 'descripcion': 'PLATAFORMA', 'cantidad': 1},
    ])
    assert fourth[0]['id'] == tac_id
    with app.app_context():
        assert db.session.get(OTSubOTEstado, tac_id).estado == 'VIGENTE'
        evento = (
            EventoAuditoria.query.filter_by(accion='OT_DOCUMENTO_ORIGEN_CARGADO')
            .order_by(EventoAuditoria.id.desc()).first()
        )
        assert evento.metadata_json['sub_ot_sincronizacion']['reactivadas'] == ['2026-test-1']


def test_a_sub_ot_id_from_another_order_is_rejected(app, login, roles, migrated_schema):
    session = login('admin')

    with app.app_context():
        analysis = OTDocumentoAnalisis(
            id=str(uuid.uuid4()), usuario_id=roles['users']['admin'], ot_id=roles['ot'],
            nombre_archivo='origen.pdf', tamano=5, sha256='0' * 64, contenido=b'%PDF-',
            estado='ANALIZADO', resultado={'propuesta': {}}, creado_en=utc_now(),
            expira_en=utc_now() + timedelta(hours=1),
        )
        db.session.add(analysis)
        db.session.commit()
        analysis_id = analysis.id
    order = session.get(f"/api/v1/orders/{roles['ot']}").get_json()['data']
    response = session.patch(f"/api/v1/orders/{roles['ot']}", json={
        **_work_order_body(order['version']),
        'documento_origen': {
            'analisis_id': analysis_id,
            'datos': {'sub_ot': [{'id': 999, 'numero': 'X', 'descripcion': None, 'cantidad': 1}]},
        },
    })

    assert response.status_code == 422
    with app.app_context():
        assert OTSubOTEstado.query.count() == 0


def test_the_migration_hangs_from_the_previous_head():
    import importlib.util
    from pathlib import Path

    path = (
        Path(__file__).resolve().parents[1] / 'migrations' / 'versions'
        / '20260928_0073_alcance_estructuras_sites.py'
    )
    spec = importlib.util.spec_from_file_location('migration_0073', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    assert module.revision == '20260928_0073'
    assert module.down_revision == '20260928_0072'
    assert module.ROLES_PERMITIDOS == ('administrador_sistema', 'produccion_oficina')
