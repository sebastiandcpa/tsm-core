"""Packing List contract exactly as the React client calls it.

frontend/src/features/production/api.ts issues plain JSON fetches with
``credentials: 'include'`` and no CSRF token:

    POST   /api/produccion/packing_lists          {ot_id, nombre}
    PUT    /api/produccion/packing_lists/<id>     {nombre, site}
    DELETE /api/produccion/packing_lists/<id>
    POST   /api/produccion/importar               {pl_id, expected_version,
                                                   componentes, import_meta}

Every request below therefore omits the CSRF token deliberately: that is the
real client behaviour, and a 400 ``csrf_expired`` here means the SPA is broken
even when RBAC is correct.  Authorization is capability based - production.view
to read and production.edit to mutate - never role labels.
"""

from db_config import db
from models.produccion import ComponenteOT, PackingList
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema


def _assign(app, ids, *role_keys):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [
            RolSistema.query.filter_by(clave=key).one() for key in role_keys
        ]
        db.session.commit()


def _import_payload(packing_list_id, version, *, marca='IMP-001', cantidad=8):
    """The normalized payload the SPA builds from the parsed Excel sheet."""
    return {
        'pl_id': packing_list_id,
        'expected_version': version,
        'componentes': [{
            'marca': marca,
            'cantidad': cantidad,
            'descripcion': 'Elemento importado desde Excel',
            'tipo': 'fabricacion',
            'categoria': 'FABRICACION',
            'unidad': 'UND',
            'estado_suministro': 'No requerido',
            'peso_unitario_kg': '12.5',
            'alerta': False,
        }],
        'import_meta': {
            'schema_version': 1,
            'archivo': 'packing-list.xlsx',
            'hoja': 'Hoja1',
            'site': 'Planta 1',
            'ruta_codigo': 'GALVANIZADO',
            'ot_detectadas': ['2026-TEST'],
            'ot_diferencia_confirmada': False,
            'advertencias': [],
        },
    }


def test_packing_list_create_succeeds_without_a_csrf_token(app, client, ids, login):
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    response = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL desde React',
    })
    assert response.status_code == 201, response.get_data(as_text=True)
    body = response.get_json()
    assert body['success'] is True
    assert isinstance(body['pl']['id'], int)

    with app.app_context():
        # The domain normalizes packing-list names to upper case.
        assert PackingList.query.filter_by(nombre='PL DESDE REACT').one()


def test_packing_list_rename_and_archive_without_a_csrf_token(app, client, ids, login):
    # Archivar un lote es del administrador (production.lot.correct).
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    created = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL renombrable',
    })
    packing_list_id = created.get_json()['pl']['id']

    renamed = session.put(
        f'/api/produccion/packing_lists/{packing_list_id}',
        json={'nombre': 'PL ya renombrada', 'site': 'Frente norte'},
    )
    assert renamed.status_code == 200, renamed.get_data(as_text=True)
    with app.app_context():
        packing_list = db.session.get(PackingList, packing_list_id)
        assert packing_list.nombre == 'PL YA RENOMBRADA'
        assert packing_list.site == 'Frente norte'

    archived = session.delete(f'/api/produccion/packing_lists/{packing_list_id}')
    assert archived.status_code == 200, archived.get_data(as_text=True)
    with app.app_context():
        # Current semantics archive rather than destroy.
        assert db.session.get(PackingList, packing_list_id).archivado is True


def test_packing_list_import_applies_and_persists(app, client, ids, login):
    """create -> import (apply) -> reload: the data survives."""
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    packing_list_id = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL importable',
    }).get_json()['pl']['id']

    with app.app_context():
        version = db.session.get(PackingList, packing_list_id).version

    imported = session.post(
        '/api/produccion/importar',
        json=_import_payload(packing_list_id, version),
    )
    assert imported.status_code == 200, imported.get_data(as_text=True)
    body = imported.get_json()
    assert body['success'] is True
    assert body['version'] > version

    # Reload through the real read path: the imported element persisted.
    with app.app_context():
        components = ComponenteOT.query.filter_by(pl_id=packing_list_id).all()
        assert [component.marca for component in components] == ['IMP-001']
        assert components[0].cantidad == 8

    listed = session.get(f"/api/produccion/packing_lists/{ids['ot']}")
    assert listed.status_code == 200
    # The collection endpoint returns a bare JSON array of packing lists.
    names = [packing_list['nombre'] for packing_list in listed.get_json()]
    assert 'PL IMPORTABLE' in names


def test_packing_list_import_is_version_guarded(app, client, ids, login):
    """A replacement never silently overwrites a concurrent import."""
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    packing_list_id = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL versionada',
    }).get_json()['pl']['id']

    with app.app_context():
        version = db.session.get(PackingList, packing_list_id).version

    first = session.post(
        '/api/produccion/importar',
        json=_import_payload(packing_list_id, version, marca='V1-001'),
    )
    assert first.status_code == 200

    stale = session.post(
        '/api/produccion/importar',
        json=_import_payload(packing_list_id, version, marca='V2-001'),
    )
    assert stale.status_code == 409, stale.get_data(as_text=True)

    with app.app_context():
        marcas = {
            component.marca
            for component in ComponenteOT.query.filter_by(pl_id=packing_list_id)
        }
        assert marcas == {'V1-001'}


def test_administrator_manages_packing_lists_under_the_role_matrix(app, client, ids, login):
    """La matriz del 11/09 da al administrador «acceso a todo», producción incluida."""
    _assign(app, ids, 'administrador_sistema')
    session = login('admin')
    created = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL del administrador',
    })
    assert created.status_code == 201, created.get_data(as_text=True)
    assert session.get(
        f"/api/produccion/packing_lists/{ids['ot']}"
    ).status_code == 200


def test_production_office_generates_reports_without_warehouse_or_labor_cost(app, client, ids, login):
    """Producción Oficina carga el packing list y genera informes sin acceder
    a Almacén ni al costo de mano de obra."""
    _assign(app, ids, 'produccion_oficina')
    session = login('admin')
    permissions = set(
        session.get('/api/v1/auth/me').get_json()['data']['user']['permissions']
    )
    assert 'production.edit' in permissions
    assert 'warehouse.view' not in permissions
    assert 'reports.generate' in permissions
    assert 'production.labor_cost.view' not in permissions


def test_role_union_reaches_the_whole_packing_list_workflow(app, client, ids, login):
    _assign(app, ids, 'administrador_sistema', 'produccion_oficina')
    session = login('admin')

    created = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL por unión',
    })
    assert created.status_code == 201
    packing_list_id = created.get_json()['pl']['id']

    assert session.put(
        f'/api/produccion/packing_lists/{packing_list_id}',
        json={'nombre': 'PL por unión editada'},
    ).status_code == 200

    with app.app_context():
        version = db.session.get(PackingList, packing_list_id).version
    assert session.post(
        '/api/produccion/importar',
        json=_import_payload(packing_list_id, version, marca='UNION-001'),
    ).status_code == 200

    assert session.get(
        f"/api/produccion/packing_lists/{ids['ot']}"
    ).status_code == 200



def test_commercial_reads_but_cannot_change_packing_lists(app, client, ids, login):
    """Comercial consulta el seguimiento (production.view), no lo edita."""
    _assign(app, ids, 'comercial')
    session = login('admin')
    assert session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL comercial',
    }).status_code == 403
    assert session.get(
        f"/api/produccion/packing_lists/{ids['ot']}"
    ).status_code == 200


def test_unauthenticated_packing_list_mutation_is_not_a_csrf_error(app, client, ids):
    """Anonymous callers must get an auth failure, never a CSRF failure."""
    response = client.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL anónima',
    })
    assert response.status_code in (401, 302)
    body = response.get_json()
    if body:
        assert body.get('code') != 'csrf_expired'


def test_archiving_renumbers_without_colliding_with_archived_orders(
    app, client, ids, login
):
    """Regression: the UNIQUE (ot_id, orden) spans archived rows too.

    Archiving moves the archived packing list to the highest order and then
    renumbers the survivors.  The temporary staging range used during that
    renumbering was computed only from the survivors, so it collided with the
    order just assigned to the archived row and the request failed with 500.
    """
    _assign(app, ids, 'administrador_sistema')  # archivar es del administrador
    session = login('admin')

    created = []
    for name in ('PL UNO', 'PL DOS', 'PL TRES'):
        response = session.post('/api/produccion/packing_lists', json={
            'ot_id': ids['ot'], 'nombre': name,
        })
        assert response.status_code == 201, response.get_data(as_text=True)
        created.append(response.get_json()['pl']['id'])

    # Archive the middle one: the survivors must be renumbered contiguously.
    archived = session.delete(f'/api/produccion/packing_lists/{created[1]}')
    assert archived.status_code == 200, archived.get_data(as_text=True)

    listed = session.get(f"/api/produccion/packing_lists/{ids['ot']}")
    assert listed.status_code == 200
    survivors = listed.get_json()
    orders = [packing_list['orden'] for packing_list in survivors]
    assert orders == list(range(len(survivors))), orders
    names = {packing_list['nombre'] for packing_list in survivors}
    assert 'PL DOS' not in names
    assert {'PL UNO', 'PL TRES'} <= names

    with app.app_context():
        assert db.session.get(PackingList, created[1]).archivado is True

    # Archiving again keeps working once several rows are already archived.
    assert session.delete(
        f'/api/produccion/packing_lists/{created[0]}'
    ).status_code == 200
