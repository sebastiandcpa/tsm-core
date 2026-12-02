"""Caracterización: cómo la importación de una packing list elige la ruta.

Fijan el comportamiento de ``_importar_excel`` antes de extraer la elección
de ruta a una función propia (TSM-CODE-001). No cambian reglas.
"""
from db_config import db
from models.produccion import ComponenteOT, PackingList
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema

from controllers.produccion_controller import _resolve_import_route_code


def _session(app, ids, login):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='produccion_oficina').one()]
        db.session.commit()
    session = login('admin')
    packing_list_id = session.post('/api/produccion/packing_lists', json={
        'ot_id': ids['ot'], 'nombre': 'PL ruta',
    }).get_json()['pl']['id']
    with app.app_context():
        version = db.session.get(PackingList, packing_list_id).version
    return session, packing_list_id, version


def _component(marca, ruta):
    return {
        'marca': marca, 'cantidad': 2, 'descripcion': 'Elemento', 'tipo': 'fabricacion',
        'categoria': 'FABRICACION', 'unidad': 'UND', 'estado_suministro': 'No requerido',
        'peso_unitario_kg': '1.5', 'alerta': False, 'ruta_codigo': ruta,
    }


def _payload(packing_list_id, version, components, ruta=''):
    return {
        'pl_id': packing_list_id,
        'expected_version': version,
        'componentes': components,
        'import_meta': {
            'schema_version': 1, 'archivo': 'pl.xlsx', 'hoja': 'Hoja1', 'site': 'Planta 1',
            'ruta_codigo': ruta, 'ot_detectadas': ['2026-TEST'],
            'ot_diferencia_confirmada': False, 'advertencias': [],
        },
    }


def test_two_component_routes_without_a_chosen_route_are_refused(app, client, ids, login):
    session, packing_list_id, version = _session(app, ids, login)

    response = session.post('/api/produccion/importar', json=_payload(
        packing_list_id, version, [_component('A-1', 'GALVANIZADO'), _component('A-2', 'PINTURA')],
    ))

    assert response.status_code == 400
    assert 'más de una ruta' in response.get_json()['error']


def test_a_single_component_route_becomes_the_import_route(app, client, ids, login):
    session, packing_list_id, version = _session(app, ids, login)

    response = session.post('/api/produccion/importar', json=_payload(
        packing_list_id, version, [_component('B-1', 'GALVANIZADO'), _component('B-2', 'GALVANIZADO')],
    ))

    assert response.status_code == 200, response.get_data(as_text=True)
    with app.app_context():
        assert ComponenteOT.query.filter_by(pl_id=packing_list_id).count() == 2


def test_an_unknown_chosen_route_is_refused(app, client, ids, login):
    session, packing_list_id, version = _session(app, ids, login)

    response = session.post('/api/produccion/importar', json=_payload(
        packing_list_id, version, [_component('C-1', '')], ruta='NO-EXISTE',
    ))

    assert response.status_code == 400
    assert response.get_json()['error'] == 'La ruta de fabricación seleccionada no existe.'


def test_resolver_rules():
    fab = lambda ruta: {'categoria': 'FABRICACION', 'ruta_codigo': ruta}  # noqa: E731
    pern = {'categoria': 'PERNERIA', 'ruta_codigo': 'OTRA'}

    meta = {'ruta_codigo': ''}
    assert _resolve_import_route_code(meta, [fab('R1'), fab('R1'), pern], progress_only=False) is None
    assert meta['ruta_codigo'] == 'R1'

    meta = {'ruta_codigo': 'ELEGIDA'}
    assert _resolve_import_route_code(meta, [fab('R1'), fab('R2')], progress_only=False) is None
    assert meta['ruta_codigo'] == 'ELEGIDA'

    meta = {'ruta_codigo': ''}
    assert 'más de una ruta' in _resolve_import_route_code(meta, [fab('R1'), fab('R2')], progress_only=False)

    meta = {'ruta_codigo': 'ELEGIDA'}
    assert _resolve_import_route_code(meta, [fab('R1'), fab('R2')], progress_only=True) is None
    assert meta['ruta_codigo'] == ''
