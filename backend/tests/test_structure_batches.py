"""Avance de producción por lote de estructuras iguales.

Caso real: una OT con 4 torres. T01–T02 son Tipo A, T03–T04 Tipo B, y a veces
las cuatro comparten plantilla. Se habilitan las 4 de una vez, pero el armado
sólo alcanza para 2. Estas pruebas protegen:

* una fila de avance por componente y proceso: el lote suma a la fila y deja
  el desglose por estructura en un libro aparte;
* cantidad por estructura = cantidad del PL ÷ N estructuras cubiertas;
* primero se atribuye lo que ya estaba sin estructura, después se avanza;
* nunca más de lo requerido, precedencia por fila y por estructura;
* sin sesiones inventadas; un lote = un evento de auditoría;
* anular compensa y no borra; OTs sin estructuras siguen igual.
"""

import pytest

from db_config import db
from models.alcance_ot import AvanceLote, AvanceLoteLinea, OTEstructura, PLCoberturaEstructura
from models.catalogo_ot import CatalogoOTV5, EventoAuditoria
from models.produccion import (
    AvanceElementoProcesoV5, ComponenteOT, EventoProduccion, PackingList,
    ProcesoProduccionV5, SesionPersonalProceso,
)
from models.usuario import RolSistema, Usuario
from services.production_execution_service import (
    ProductionExecutionError, ProductionExecutionService,
)
from utils.production_schema import ensure_production_storage_schema


MARCAS = (('M1', 8), ('M2', 4))


@pytest.fixture()
def roles(app, ids):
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


def _ok(response, status=200):
    assert response.status_code == status, response.get_json()
    return response.get_json()


def _plantilla(app, order_id, marcas=MARCAS, nombre='PL TORRES'):
    """Un PL con filas de avance normalizadas de Habilitado y Armado."""
    with app.app_context():
        pl = PackingList(ot_id=order_id, nombre=nombre, orden=PackingList.query.count() + 1)
        db.session.add(pl)
        db.session.flush()
        procesos = {
            p.codigo: p for p in ProcesoProduccionV5.query.filter(
                ProcesoProduccionV5.codigo.in_(['hab', 'arm'])
            )
        }
        componentes = {}
        for marca, cantidad in marcas:
            componente = ComponenteOT(
                pl_id=pl.id, marca=marca, cantidad=cantidad, tipo='fabricacion',
                estado_suministro='No requerido', peso_total_kg=cantidad * 10,
            )
            db.session.add(componente)
            db.session.flush()
            for codigo in ('hab', 'arm'):
                db.session.add(AvanceElementoProcesoV5(
                    componente_id=componente.id, proceso_id=procesos[codigo].id,
                    orden=procesos[codigo].orden, aplica=True,
                    cantidad_completada=0, estado='LISTO',
                ))
            componentes[marca] = componente.id
        db.session.commit()
        return pl.id, componentes, {codigo: p.id for codigo, p in procesos.items()}


def _fila(app, componente_id, proceso_id):
    with app.app_context():
        fila = AvanceElementoProcesoV5.query.filter_by(
            componente_id=componente_id, proceso_id=proceso_id,
        ).one()
        return int(fila.cantidad_completada or 0), fila.estado, fila.id


@pytest.fixture()
def towers(app, client, login, roles, migrated_schema):
    """OT con T01–T02 (Tipo A) y T03–T04 (Tipo B) que comparten plantilla."""
    session = login('admin')
    order = roles['ot']
    alcance = _ok(session.post(f'/api/v1/orders/{order}/scope/items', json={
        'granularidad': 'ESTRUCTURAS', 'unidad': 'TORRE',
    }))['alcance_id']
    tipos = {}
    for codigo in ('A', 'B'):
        tipos[codigo] = _ok(session.post(f'/api/v1/orders/{order}/scope/types', json={
            'codigo': codigo.lower(), 'nombre': f'Torre tipo {codigo}',
        }))['tipo_id']
    estructuras = {}
    for codigo, inicio in (('A', 1), ('B', 3)):
        creadas = _ok(session.post(
            f'/api/v1/orders/{order}/scope/items/{alcance}/structures',
            json={'prefijo': 'T', 'inicio': inicio, 'cantidad': 2, 'tipo_id': tipos[codigo]},
        ))['creadas']['ids']
        for numero, estructura_id in zip((inicio, inicio + 1), creadas):
            estructuras[f'T{numero:02d}'] = estructura_id
    pl_id, marcas, procesos = _plantilla(app, order)
    for codigo in ('A', 'B'):
        _ok(session.post(
            f'/api/v1/orders/{order}/scope/types/{tipos[codigo]}/template',
            json={'pl_id': pl_id, 'expected_version': 1},
        ))
    return {
        'order': order, 'alcance': alcance, 'tipos': tipos, 'estructuras': estructuras,
        'pl': pl_id, 'marcas': marcas, 'procesos': procesos,
    }


def _batch(session, t, proceso, codigos, key=None, dry_run=False, **extra):
    body = {
        'proceso_id': t['procesos'][proceso],
        'estructura_ids': [t['estructuras'][c] for c in codigos],
        **extra,
    }
    if key:
        body['idempotency_key'] = key
    suffix = '?dry_run=1' if dry_run else ''
    return session.post(f"/api/v1/orders/{t['order']}/structure-progress/batches{suffix}", json=body)


def _resumen(data, t, proceso):
    return next(r for r in data['resumen'] if r['proceso_id'] == t['procesos'][proceso])


# --- tipos y plantilla ---------------------------------------------------------------

def test_types_structures_and_shared_template(app, client, login, towers):
    t = towers
    scope = _ok(login('admin').get(f"/api/v1/orders/{t['order']}/scope"))['data']

    tipos = {tipo['codigo']: tipo for tipo in scope['tipos']}
    assert set(tipos) == {'A', 'B'}
    assert tipos['A']['plantilla']['n'] == 4
    assert tipos['A']['plantilla']['cubre'] == ['T01', 'T02', 'T03', 'T04']
    assert tipos['A']['desfase'] is False
    por_tipo = {}
    for estructura in scope['estructuras']:
        por_tipo.setdefault(estructura['tipo_id'], []).append(estructura['codigo'])
    assert por_tipo[t['tipos']['A']] == ['T01', 'T02']
    assert por_tipo[t['tipos']['B']] == ['T03', 'T04']


def test_template_preview_reports_marks_that_do_not_split(app, login, roles, migrated_schema):
    session = login('admin')
    order = roles['ot']
    alcance = _ok(session.post(f'/api/v1/orders/{order}/scope/items', json={
        'granularidad': 'ESTRUCTURAS', 'unidad': 'TORRE'}))['alcance_id']
    tipo = _ok(session.post(f'/api/v1/orders/{order}/scope/types', json={'codigo': 'A'}))['tipo_id']
    _ok(session.post(f'/api/v1/orders/{order}/scope/items/{alcance}/structures',
                     json={'codigos': ['T01', 'T02'], 'tipo_id': tipo}))
    pl_id, _marcas, _p = _plantilla(app, order, marcas=(('M1', 8), ('M9', 3)))

    preview = _ok(session.post(
        f'/api/v1/orders/{order}/scope/types/{tipo}/template?dry_run=1',
        json={'pl_id': pl_id, 'expected_version': 1},
    ))['data']['plantilla']

    assert preview['n'] == 2
    assert preview['no_divisibles'] == [{'componente_id': _marcas['M9'], 'marca': 'M9', 'cantidad': 3}]
    with app.app_context():
        # La vista previa no fija nada.
        assert PLCoberturaEstructura.query.count() == 0


def test_a_duplicate_type_code_is_rejected(login, towers):
    response = login('admin').post(f"/api/v1/orders/{towers['order']}/scope/types", json={'codigo': ' a '})

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'TYPE_CODE_EXISTS'


# --- el caso: Habilitado ×4, Armado ×2 ------------------------------------------------

def test_enable_four_then_assemble_two(app, login, towers):
    t = towers
    session = login('editor')

    preview = _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], dry_run=True))['data']
    with app.app_context():
        assert AvanceLote.query.count() == 0
    assert preview['totales'] == {'marcas': 2, 'nuevo': 12, 'atribuir': 0}
    assert preview['por_tipo'] == [
        {'tipo': 'A', 'estructuras': ['T01', 'T02']},
        {'tipo': 'B', 'estructuras': ['T03', 'T04']},
    ]
    assert preview['bloqueos'] == []

    habilitado = _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], key='hab-4'))
    armado = _ok(_batch(session, t, 'arm', ['T01', 'T02'], key='arm-2'))

    # Una fila por componente y proceso, con el total.
    assert _fila(app, t['marcas']['M1'], t['procesos']['hab'])[:2] == (8, 'COMPLETADO')
    assert _fila(app, t['marcas']['M2'], t['procesos']['hab'])[:2] == (4, 'COMPLETADO')
    assert _fila(app, t['marcas']['M1'], t['procesos']['arm'])[:2] == (4, 'EN_EJECUCION')
    assert _fila(app, t['marcas']['M2'], t['procesos']['arm'])[:2] == (2, 'EN_EJECUCION')
    estado = armado['data']
    assert _resumen(estado, t, 'hab')['completas'] == 4
    arm = _resumen(estado, t, 'arm')
    assert (arm['completas'], arm['total'], arm['pendientes']) == (2, 4, ['T03', 'T04'])
    t01 = next(e for e in estado['estructuras'] if e['codigo'] == 'T01')
    assert t01['procesos'][str(t['procesos']['arm'])] == {'estado': 'COMPLETO', 'hecho': 3, 'requerido': 3}
    assert habilitado['lote']['totales']['nuevo'] == 12
    with app.app_context():
        # 2 marcas × 2 procesos: ninguna fila nueva por estructura.
        assert AvanceElementoProcesoV5.query.count() == 4
        eventos = EventoProduccion.query.order_by(EventoProduccion.id).all()
        tipos_evento = [e.tipo_evento for e in eventos]
        assert tipos_evento.count('PRODUCTION_PROGRESS_RECORDED') == 4
        assert tipos_evento.count('PROCESS_COMPLETED') == 2
        assert all(e.sesion_id is None and e.asignacion_id is None for e in eventos)
        assert SesionPersonalProceso.query.count() == 0
        auditoria = EventoAuditoria.query.filter_by(accion='AVANCE_LOTE_REGISTRADO').all()
        assert len(auditoria) == 2
        assert auditoria[1].despues_json['estructuras'] == ['T01', 'T02']
        # El libro dice qué es de cada torre y nunca supera el total de la fila.
        lineas = AvanceLoteLinea.query.filter_by(lote_id=armado['lote']['lote_id']).all()
        assert {(l.estructura_id, int(l.cantidad)) for l in lineas if l.avance_id == _fila(app, t['marcas']['M1'], t['procesos']['arm'])[2]} == {
            (t['estructuras']['T01'], 2), (t['estructuras']['T02'], 2),
        }


def test_marks_scope_only_advances_the_chosen_marks(app, login, towers):
    t = towers
    session = login('editor')

    _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], key='hab-m2',
               componente_ids=[t['marcas']['M2']]))

    assert _fila(app, t['marcas']['M2'], t['procesos']['hab'])[0] == 4
    assert _fila(app, t['marcas']['M1'], t['procesos']['hab'])[0] == 0
    with app.app_context():
        assert AvanceLote.query.one().alcance == 'MARCAS'


def test_assembly_cannot_run_ahead_of_enabling_per_structure(app, login, towers):
    t = towers
    session = login('editor')
    _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='hab-2'))

    preview = _ok(_batch(session, t, 'arm', ['T03'], dry_run=True))['data']
    blocked = _batch(session, t, 'arm', ['T03'], key='arm-t03')

    assert {b['marca'] for b in preview['bloqueos']} == {'M1', 'M2'}
    assert blocked.status_code == 409
    assert blocked.get_json()['error']['code'] == 'BATCH_BLOCKED'
    assert _fila(app, t['marcas']['M1'], t['procesos']['arm'])[0] == 0


def test_existing_unassigned_progress_is_attributed_not_duplicated(app, login, towers):
    t = towers
    with app.app_context():
        fila = AvanceElementoProcesoV5.query.filter_by(
            componente_id=t['marcas']['M1'], proceso_id=t['procesos']['hab'],
        ).one()
        fila.cantidad_completada = 8  # cargado antes en la matriz, sin estructura
        db.session.commit()
    session = login('editor')

    preview = _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], dry_run=True))['data']
    _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], key='hab-attr'))

    m1 = next(m for m in preview['marcas'] if m['marca'] == 'M1')
    assert (m1['atribuir'], m1['nuevo']) == (8, 0)
    assert _fila(app, t['marcas']['M1'], t['procesos']['hab'])[0] == 8
    with app.app_context():
        fila_id = _fila(app, t['marcas']['M1'], t['procesos']['hab'])[2]
        assert EventoProduccion.query.filter_by(
            avance_id=fila_id, tipo_evento='PRODUCTION_PROGRESS_RECORDED',
        ).count() == 0
        assert {l.tipo for l in AvanceLoteLinea.query.filter_by(avance_id=fila_id)} == {'ATRIBUCION'}


def test_repeating_a_batch_adds_nothing_and_a_retry_replays(app, login, towers):
    t = towers
    session = login('editor')
    first = _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='hab-a'))
    replay = _ok(_batch(session, t, 'hab', ['T01', 'T02'], key='hab-a'))
    again = _batch(session, t, 'hab', ['T01', 'T02'], key='hab-b')

    assert replay['lote']['replayed'] is True
    assert replay['lote']['lote_id'] == first['lote']['lote_id']
    assert again.status_code == 409
    assert again.get_json()['error']['code'] == 'NOTHING_TO_RECORD'
    assert _fila(app, t['marcas']['M1'], t['procesos']['hab'])[0] == 4


def test_a_retired_structure_cannot_receive_a_batch(app, login, towers):
    t = towers
    session = login('admin')
    _ok(session.post(
        f"/api/v1/orders/{t['order']}/structures/{t['estructuras']['T04']}/retire",
        json={'expected_version': 1, 'motivo': 'Torre anulada por el cliente.'},
    ))

    response = _batch(session, t, 'hab', ['T03', 'T04'], key='hab-ret')

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'STRUCTURE_RETIRED'


# --- deshacer ------------------------------------------------------------------------------

def test_annulling_a_batch_compensates_and_keeps_history(app, login, towers):
    t = towers
    session = login('editor')
    _ok(_batch(session, t, 'hab', ['T01', 'T02', 'T03', 'T04'], key='hab-4'))
    arm = _ok(_batch(session, t, 'arm', ['T01', 'T02'], key='arm-2'))['lote']['lote_id']
    hab = arm - 1
    base = f"/api/v1/orders/{t['order']}/structure-progress/batches"

    no_reason = session.post(f'{base}/{arm}/annul', json={'idempotency_key': 'x'})
    blocked = session.post(f'{base}/{hab}/annul', json={'motivo': 'Error', 'idempotency_key': 'annul-hab'})
    annulled = _ok(session.post(f'{base}/{arm}/annul', json={
        'motivo': 'Se cargó el armado en la OT equivocada.', 'idempotency_key': 'annul-arm',
    }))
    twice = session.post(f'{base}/{arm}/annul', json={'motivo': 'Otra vez', 'idempotency_key': 'annul-arm-2'})

    assert no_reason.status_code == 422
    assert blocked.status_code == 409
    assert blocked.get_json()['error']['code'] == 'ANNUL_BLOCKED'
    assert _fila(app, t['marcas']['M1'], t['procesos']['arm'])[:2] == (0, 'PENDIENTE')
    assert _resumen(annulled['data'], t, 'arm')['completas'] == 0
    assert next(l for l in annulled['data']['lotes'] if l['id'] == arm)['anulado'] is True
    assert twice.status_code == 409
    with app.app_context():
        # Nada se borró: el lote original, sus líneas y la compensación siguen ahí.
        assert AvanceLote.query.count() == 3
        assert AvanceLoteLinea.query.filter_by(lote_id=arm).count() > 0
        ajustes = EventoProduccion.query.filter_by(tipo_evento='PRODUCTION_ADJUSTED').all()
        assert {int(e.cantidad_delta) for e in ajustes} == {-4, -2}
        assert all(e.motivo == 'Se cargó el armado en la OT equivocada.' for e in ajustes)
        assert EventoAuditoria.query.filter_by(accion='AVANCE_LOTE_ANULADO').count() == 1


def test_a_manual_adjustment_cannot_go_below_the_structures(app, login, towers):
    t = towers
    _ok(_batch(login('editor'), t, 'hab', ['T01', 'T02'], key='hab-2'))
    fila_id = _fila(app, t['marcas']['M1'], t['procesos']['hab'])[2]

    with app.app_context():
        with pytest.raises(ProductionExecutionError, match='atribuidas a estructuras'):
            ProductionExecutionService.adjust_progress(
                fila_id, 2, 'Conteo', 'adj-1', 'Supervisor',
            )
        db.session.rollback()


def test_coverage_is_frozen_once_structures_have_progress(app, login, towers):
    t = towers
    session = login('admin')
    _ok(_batch(login('editor'), t, 'hab', ['T01'], key='hab-1'))

    response = session.post(
        f"/api/v1/orders/{t['order']}/scope/types/{t['tipos']['B']}/template",
        json={'pl_id': None, 'expected_version': 2},
    )

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'COVERAGE_FROZEN'


# --- límites y compatibilidad --------------------------------------------------------------

def test_permissions(login, towers):
    t = towers
    path = f"/api/v1/orders/{t['order']}/structure-progress"

    # Desde 2026-11-30 la planta abre la producción de la OT y lee el avance,
    # pero gestionar lotes sigue reservado a production.edit.
    assert login('viewer').get(path).status_code == 200
    assert _batch(login('viewer'), t, 'hab', ['T01'], key='k').status_code == 403
    assert login('editor').get(path).status_code == 200


def test_a_closed_order_does_not_accept_batches(app, login, towers):
    t = towers
    with app.app_context():
        db.session.add(CatalogoOTV5(ot_id=t['order'], estado_operacional='CERRADA'))
        db.session.commit()

    response = _batch(login('editor'), t, 'hab', ['T01'], key='k')

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'ORDER_CLOSED'


def test_an_order_without_structures_reads_empty(login, roles, migrated_schema):
    data = _ok(login('editor').get(f"/api/v1/orders/{roles['ot']}/structure-progress"))['data']

    assert data['estructuras'] == [] and data['plantillas'] == [] and data['lotes'] == []


def test_requires_its_schema(login, roles):
    response = login('editor').get(f"/api/v1/orders/{roles['ot']}/structure-progress")

    assert response.status_code == 409
    assert response.get_json()['error']['code'] == 'SCHEMA_REQUIRED'


def test_the_migration_hangs_from_the_previous_head():
    import importlib.util
    from pathlib import Path

    path = (
        Path(__file__).resolve().parents[1] / 'migrations' / 'versions'
        / '20260928_0074_avance_por_estructuras.py'
    )
    spec = importlib.util.spec_from_file_location('migration_0074', path)
    module = importlib.util.module_from_spec(spec)
    spec.loader.exec_module(module)

    assert (module.revision, module.down_revision) == ('20260928_0074', '20260928_0073')


def test_the_production_workspace_says_when_the_order_has_templates(login, roles, migrated_schema, app, client):
    path = f"/api/v1/production/orders/{roles['ot']}"
    before = _ok(login('editor').get(path))['data']['capabilities']

    assert before['structure_batches'] is False


def test_the_production_workspace_flags_orders_with_templates(login, towers):
    path = f"/api/v1/production/orders/{towers['order']}"

    assert _ok(login('editor').get(path))['data']['capabilities']['structure_batches'] is True
