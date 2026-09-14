"""El listado de Órdenes de trabajo: el ciclo real de cada OT y su nota.

La tabla principal tiene que contestar de un vistazo cuándo nació la OT, cuándo
se empezó y terminó de fabricar, cuándo debía terminar según su documento y
cuándo se despachó. Cada una de esas fechas tiene una sola fuente, y lo que
estas pruebas fijan sobre todo es que ninguna se deduce de otra: una fecha que
no consta llega en blanco, nunca como «hoy» ni como una aproximación.

La nota operativa es contexto. Guardarla no cambia el estado, las fechas ni el
avance, y lo que decía antes queda en la auditoría.
"""

from datetime import date, datetime

import pytest
from sqlalchemy import event

from db_config import db
from models.catalogo_ot import (
    CatalogoOT, CatalogoOTV5, EventoAuditoria, OTNotaOperativa, OTOrigen,
    OTPlanificacion,
)
from models.produccion import AvanceElementoProcesoV5, ProcesoProduccion
from models.usuario import RolSistema, Usuario
from utils.production_schema import ensure_production_storage_schema

CLAVES_FECHAS = {
    'fecha_creacion', 'fecha_creacion_estimada',
    'fecha_inicio_fabricacion_real', 'fecha_fin_fabricacion_real',
    'fecha_inicio_fabricacion_configurada', 'fecha_fin_fabricacion_configurada',
    'fecha_termino_documental', 'fecha_termino_documental_incierta',
    'fecha_despacho_planificada', 'fecha_despacho_real',
}


@pytest.fixture()
def admin(app, ids):
    with app.app_context():
        ensure_production_storage_schema()
        user = db.session.get(Usuario, ids['users']['admin'])
        user.roles = [RolSistema.query.filter_by(clave='administrador_sistema').one()]
        db.session.commit()
    return ids['users']['admin']


def _row(session, order_id):
    response = session.get('/api/v1/orders?page=1&page_size=25')
    assert response.status_code == 200, response.get_data(as_text=True)
    return next(item for item in response.get_json()['data'] if item['id'] == order_id)


def _proceso(codigo, orden):
    proceso = ProcesoProduccion.query.filter_by(codigo=codigo).first()
    if proceso is None:
        proceso = ProcesoProduccion(codigo=codigo, nombre=codigo.upper(), orden=orden)
        db.session.add(proceso)
        db.session.flush()
    return proceso


def _avance(component_id, codigo, orden, **values):
    proceso = _proceso(codigo, orden)
    fila = AvanceElementoProcesoV5.query.filter_by(
        componente_id=component_id, proceso_id=proceso.id,
    ).first()
    if fila is None:
        fila = AvanceElementoProcesoV5(
            componente_id=component_id, proceso_id=proceso.id, orden=orden,
            aplica=True, estado='PENDIENTE',
        )
        db.session.add(fila)
    for key, value in values.items():
        setattr(fila, key, value)
    db.session.flush()
    return fila


def _origen(order_id):
    origen = db.session.get(OTOrigen, order_id)
    if origen is None:
        origen = OTOrigen(ot_id=order_id)
        db.session.add(origen)
    return origen


# --- la forma ----------------------------------------------------------------

def test_configured_dates_do_not_create_real_lifecycle_dates(
    app, client, login, ids, admin, migrated_schema,
):
    """Editar OT configura fechas, pero no inventa hechos de ejecución."""
    row = _row(login('admin'), ids['ot'])

    assert set(row['fechas']) == CLAVES_FECHAS
    assert row['fechas']['fecha_inicio_fabricacion_configurada'] == '2026-07-30'
    assert row['fechas']['fecha_fin_fabricacion_configurada'] == '2026-09-30'
    assert row['fechas']['fecha_inicio_fabricacion_real'] is None
    assert row['fechas']['fecha_fin_fabricacion_real'] is None
    assert row['nota'] is None


def test_the_list_no_longer_carries_warehouse_progress(
    app, client, login, ids, admin, migrated_schema,
):
    row = _row(login('admin'), ids['ot'])

    assert set(row['progress']) == {'production'}


def test_the_single_order_still_carries_warehouse_progress(
    app, client, login, ids, admin, migrated_schema,
):
    """La vista de Almacén de una OT lo sigue leyendo: sólo salió del listado."""
    session = login('admin')
    data = session.get(f"/api/v1/orders/{ids['ot']}").get_json()['data']

    assert 'warehouse' in data['progress']
    assert set(data['fechas']) == CLAVES_FECHAS


# --- creación ----------------------------------------------------------------

def test_the_creation_date_is_the_plant_day_it_was_created(
    app, client, login, ids, admin, migrated_schema,
):
    """21:00 del 21 en Lima son las 02:00 del 22 en UTC."""
    with app.app_context():
        origen = _origen(ids['ot'])
        origen.fecha_creacion_ot = datetime(2026, 8, 22, 2, 0)
        origen.fecha_creacion_estimada = False
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_creacion'] == '2026-08-21'


def test_document_start_is_the_business_creation_date(
    app, client, login, ids, admin, migrated_schema,
):
    """El inicio confirmado del PDF manda sobre la fecha técnica del registro."""
    with app.app_context():
        origen = _origen(ids['ot'])
        origen.fecha_creacion_ot = datetime(2026, 8, 22, 2, 0)
        origen.fecha_creacion_estimada = False
        origen.doc_fecha_inicio = date(2026, 9, 2)
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_creacion'] == '2026-09-02'
    assert fechas['fecha_creacion_estimada'] is False


def test_an_estimated_creation_date_is_not_passed_off_as_the_real_one(
    app, client, login, ids, admin, migrated_schema,
):
    """Deducida del primer Packing List, es posterior a la real: no se muestra."""
    with app.app_context():
        origen = _origen(ids['ot'])
        origen.fecha_creacion_ot = datetime(2026, 8, 22, 15, 0)
        origen.fecha_creacion_estimada = True
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_creacion'] is None
    assert fechas['fecha_creacion_estimada'] is True


# --- fabricación -------------------------------------------------------------

def test_manufacturing_start_is_the_first_real_progress_of_a_fabrication_process(
    app, client, login, ids, admin, migrated_schema,
):
    with app.app_context():
        _avance(ids['component'], 'hab', 10, fecha_inicio=date(2026, 8, 24))
        _avance(ids['component'], 'sol', 30, fecha_inicio=date(2026, 8, 26))
        # Liberación y despacho no son fabricación, aunque tengan fecha antes.
        _avance(ids['component'], 'lib', 50, fecha_inicio=date(2026, 8, 2))
        _avance(ids['component'], 'des', 90, fecha_inicio=date(2026, 8, 1))
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_inicio_fabricacion_real'] == '2026-08-24'


def test_a_process_that_does_not_apply_does_not_start_manufacturing(
    app, client, login, ids, admin, migrated_schema,
):
    with app.app_context():
        _avance(
            ids['component'], 'hab', 10,
            aplica=False, estado='OMITIDO', fecha_inicio=date(2026, 8, 3),
        )
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_inicio_fabricacion_real'] is None


def test_manufacturing_end_is_the_declared_completion_in_plant_days(
    app, client, login, ids, admin, migrated_schema,
):
    """20:30 del 17 en Lima es la 01:30 del 18 en UTC."""
    with app.app_context():
        ciclo = db.session.get(CatalogoOTV5, ids['ot']) or CatalogoOTV5(ot_id=ids['ot'])
        ciclo.estado_operacional = 'COMPLETADA'
        ciclo.fecha_produccion_terminada = datetime(2026, 9, 18, 1, 30)
        db.session.add(ciclo)
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_fin_fabricacion_real'] == '2026-09-17'


# --- documento ---------------------------------------------------------------

def test_the_document_end_date_survives_a_reprogramming(
    app, client, login, ids, admin, migrated_schema,
):
    """La comparación que la columna existe para permitir."""
    with app.app_context():
        _origen(ids['ot']).comp_termino_original = date(2026, 9, 13)
        db.session.get(CatalogoOT, ids['ot']).fecha_termino = date(2026, 9, 20)
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_termino_documental'] == '2026-09-13'
    assert fechas['fecha_termino_documental_incierta'] is False


def test_document_end_is_not_presented_as_fabrication_end(
    app, client, login, ids, admin, migrated_schema,
):
    with app.app_context():
        order = db.session.get(CatalogoOT, ids['ot'])
        _origen(ids['ot']).comp_termino_original = order.fecha_termino
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_termino_documental'] == '2026-09-30'
    assert fechas['fecha_fin_fabricacion_configurada'] is None


def test_an_uncertain_document_end_date_is_shown_with_its_flag(
    app, client, login, ids, admin, migrated_schema,
):
    with app.app_context():
        origen = _origen(ids['ot'])
        origen.comp_termino_original = date(2026, 9, 13)
        origen.comp_termino_incierto = True
        db.session.commit()

    fechas = _row(login('admin'), ids['ot'])['fechas']

    assert fechas['fecha_termino_documental'] == '2026-09-13'
    assert fechas['fecha_termino_documental_incierta'] is True


# --- despacho ----------------------------------------------------------------

def test_dispatch_is_real_only_once_everything_dispatchable_is_dispatched(
    app, client, login, ids, admin, migrated_schema,
):
    """Un despacho parcial no es la fecha de despacho de la OT."""
    with app.app_context():
        db.session.add(OTPlanificacion(ot_id=ids['ot'], plan_despacho=date(2026, 9, 18)))
        _avance(
            ids['component'], 'des', 90, estado='EN_EJECUCION',
            fecha_inicio=date(2026, 9, 15), fecha_fin=date(2026, 9, 16),
        )
        db.session.commit()

    session = login('admin')
    fechas = _row(session, ids['ot'])['fechas']
    assert fechas['fecha_despacho_real'] is None
    assert fechas['fecha_despacho_planificada'] == '2026-09-18'

    with app.app_context():
        _avance(ids['component'], 'des', 90, estado='COMPLETADO', fecha_fin=date(2026, 9, 19))
        db.session.commit()

    fechas = _row(session, ids['ot'])['fechas']
    assert fechas['fecha_despacho_real'] == '2026-09-19'
    # La planificada se sigue publicando aparte: son dos conceptos.
    assert fechas['fecha_despacho_planificada'] == '2026-09-18'


# --- rendimiento -------------------------------------------------------------

def test_the_list_costs_the_same_queries_for_one_order_or_many(
    app, client, login, ids, admin, migrated_schema,
):
    """Sin consultas por fila: hay más de 200 OT y la pantalla tiene que volar."""
    session = login('admin')

    def selects():
        with app.app_context():
            engine = db.engine
        statements = []

        def listener(_conn, _cursor, statement, *_args):
            if statement.lstrip().upper().startswith('SELECT'):
                statements.append(statement)

        event.listen(engine, 'before_cursor_execute', listener)
        try:
            assert session.get('/api/v1/orders?page=1&page_size=25').status_code == 200
        finally:
            event.remove(engine, 'before_cursor_execute', listener)
        return len(statements)

    selects()  # la primera paga lecturas únicas (capacidades, sesión)
    una = selects()

    with app.app_context():
        for index in range(6):
            order = CatalogoOT(
                ot=f'2026-N{index:03d}', cliente='Cliente', estado='En Proceso',
                fecha_iniciado=date(2026, 9, 1),
            )
            db.session.add(order)
            db.session.flush()
            db.session.add(OTOrigen(ot_id=order.item, comp_termino_original=date(2026, 9, 30)))
            db.session.add(OTNotaOperativa(
                ot_id=order.item, texto=f'Nota {index}', actualizado_por_nombre='Oficina',
            ))
        db.session.commit()

    assert selects() == una


# --- la nota -----------------------------------------------------------------

def _put(session, order_id, texto):
    return session.put(f'/api/v1/orders/{order_id}/note', json={'texto': texto})


def test_an_authorised_user_writes_the_note_and_the_list_shows_it(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    texto = 'Esperando perfiles de 3", se continúa con soportes.'

    response = _put(session, ids['ot'], texto)

    assert response.status_code == 200, response.get_data(as_text=True)
    nota = response.get_json()['data']
    with app.app_context():
        nombre = db.session.get(Usuario, admin).nombre
    assert nota['texto'] == texto
    assert nota['actualizada_por'] == nombre
    assert nota['actualizada_en'].endswith('Z')
    assert _row(session, ids['ot'])['nota'] == nota


def test_every_change_keeps_the_previous_text_in_the_audit_trail(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    _put(session, ids['ot'], 'Primera')
    _put(session, ids['ot'], 'Segunda')

    with app.app_context():
        eventos = EventoAuditoria.query.filter_by(
            accion='OT_NOTA_OPERATIVA_ACTUALIZADA',
        ).order_by(EventoAuditoria.id.asc()).all()
        cambios = [(e.antes_json, e.despues_json) for e in eventos]
        autores = {e.usuario_id for e in eventos}
        ots = {e.ot_id for e in eventos}
        instantes = [e.fecha_creacion for e in eventos]

    assert cambios == [
        ({'texto': None}, {'texto': 'Primera'}),
        ({'texto': 'Primera'}, {'texto': 'Segunda'}),
    ]
    assert autores == {admin}
    assert ots == {ids['ot']}
    assert all(instante is not None for instante in instantes)


def test_saving_the_same_text_writes_no_event(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    _put(session, ids['ot'], 'Igual')
    _put(session, ids['ot'], '  Igual  ')

    with app.app_context():
        assert EventoAuditoria.query.filter_by(
            accion='OT_NOTA_OPERATIVA_ACTUALIZADA',
        ).count() == 1


def test_clearing_the_note_removes_it_and_is_recorded(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')
    _put(session, ids['ot'], 'Algo pasa')

    response = _put(session, ids['ot'], '   ')

    assert response.status_code == 200
    assert response.get_json()['data'] is None
    assert _row(session, ids['ot'])['nota'] is None
    with app.app_context():
        assert db.session.get(OTNotaOperativa, ids['ot']) is None
        ultimo = EventoAuditoria.query.filter_by(
            accion='OT_NOTA_OPERATIVA_ACTUALIZADA',
        ).order_by(EventoAuditoria.id.desc()).first()
        assert ultimo.despues_json == {'texto': None}
        assert ultimo.antes_json == {'texto': 'Algo pasa'}


def test_the_note_does_not_touch_state_dates_or_progress(
    app, client, login, ids, admin, migrated_schema,
):
    """Una OT puede seguir en proceso con una nota que dice que está detenida."""
    session = login('admin')
    antes = _row(session, ids['ot'])

    _put(session, ids['ot'], 'Producción detenida desde ayer por falta de material.')

    despues = _row(session, ids['ot'])
    for clave in ('status', 'fechas', 'progress', 'dates'):
        assert despues[clave] == antes[clave], clave


def test_a_note_longer_than_the_limit_is_refused(
    app, client, login, ids, admin, migrated_schema,
):
    session = login('admin')

    response = _put(session, ids['ot'], 'x' * 501)

    assert response.status_code == 422
    with app.app_context():
        assert db.session.get(OTNotaOperativa, ids['ot']) is None


def test_a_user_without_the_permission_cannot_write_it(
    app, client, login, ids, migrated_schema,
):
    assert _put(login('viewer'), ids['ot'], 'No debería').status_code == 403


def test_only_the_administrator_and_office_production_hold_the_permission():
    from utils.rbac_catalog import ROLE_SEED

    titulares = {
        rol for rol, _nombre, permisos in ROLE_SEED if 'ot.note.edit' in permisos
    }
    assert titulares == {'administrador_sistema', 'produccion_oficina'}


def test_an_archived_order_has_no_note_to_edit(
    app, client, login, ids, admin, migrated_schema,
):
    with app.app_context():
        db.session.get(CatalogoOT, ids['ot']).archivado = True
        db.session.commit()

    assert _put(login('admin'), ids['ot'], 'Tarde').status_code == 404


def test_without_the_migration_the_endpoint_says_so_and_the_list_still_answers(
    app, client, login, ids, admin,
):
    session = login('admin')

    assert _put(session, ids['ot'], 'Sin tabla').status_code == 409
    assert _row(session, ids['ot'])['nota'] is None
