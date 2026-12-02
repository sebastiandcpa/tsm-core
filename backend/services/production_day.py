"""Draft movements stay private until a whole work order's day is confirmed."""
from copy import deepcopy
from uuid import uuid4

from sqlalchemy import update

from db_config import db
from models.catalogo_ot import CatalogoOT
from models.packing_progress import PackingProgress, ProductionDay
from models.produccion import BitacoraOT, PackingList, utc_now
from services import packing_progress_service as progress
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities


def _order(order_id, *, lock=False):
    if not get_schema_capabilities().supports_production_days:
        raise progress.ProgressError('Actualiza la base de datos para habilitar los cierres de jornada.', 503)
    order = db.session.get(CatalogoOT, order_id, with_for_update=lock)
    if not order or order.archivado:
        raise progress.ProgressError('La OT no está disponible.', 404)
    from services.simple_production import is_simple
    if is_simple(order_id):
        raise progress.ProgressError('Esta OT utiliza el seguimiento por entregables.', 409)
    return order


def _open_days(order_id):
    return ProductionDay.query.filter_by(ot_id=order_id, closed_at=None).order_by(ProductionDay.work_date).all()


def has_open_lot_draft(order_id, lot_id):
    return get_schema_capabilities().supports_production_days and any(
        str(lot_id) in entry.drafts for entry in _open_days(order_id)
    )


def read(order_id, work_date=None):
    _order(order_id)
    day = progress.parse_date(work_date) if work_date is not None else plant_day()
    journal = db.session.get(ProductionDay, (order_id, day))
    return dict(date=day.isoformat(), today=plant_day().isoformat(), version=journal.version if journal else 0,
                drafts=journal.drafts if journal and not journal.closed_at else {},
                closed_at=journal.closed_at.isoformat() + 'Z' if journal and journal.closed_at else None,
                updated_at=journal.updated_at.isoformat() + 'Z' if journal else None,
                open_dates=[entry.work_date.isoformat() for entry in _open_days(order_id) if entry.drafts])


def _baseline(packing):
    control = db.session.get(PackingProgress, packing.id, populate_existing=True)
    source = progress.source_rows(packing)
    if control and progress.diff_source(control.rows, source):
        raise progress.ProgressError(f'{packing.nombre}: revisa el Excel antes de continuar con el avance.', 409)
    return control.version if control else 0, deepcopy(control.rows) if control else source


def _store(order_id, day, journal, version, drafts, *, closing_actor=None):
    now = utc_now()
    values = dict(version=version + 1, drafts=drafts, updated_at=now)
    if closing_actor:
        values.update(closed_at=now, closed_by=closing_actor.id)
    if journal is None:
        db.session.add(ProductionDay(ot_id=order_id, work_date=day, **values))
    else:
        result = db.session.execute(update(ProductionDay).where(
            ProductionDay.ot_id == order_id, ProductionDay.work_date == day,
            ProductionDay.version == version, ProductionDay.closed_at.is_(None),
        ).values(**values))
        if result.rowcount != 1:
            raise progress.ProgressError('Otra persona actualizó la jornada. Recarga antes de continuar.', 409)
    db.session.flush()


def _close(order, day, drafts, actor):
    previous = next((entry for entry in _open_days(order.item) if entry.work_date < day and entry.drafts), None)
    if previous:
        raise progress.ProgressError(f'Cierra primero el borrador del {previous.work_date:%d/%m/%Y}.', 409)
    packings = PackingList.query.filter_by(ot_id=order.item, archivado=False).order_by(PackingList.id).all()
    active_ids = {str(packing.id) for packing in packings}
    if not active_ids.issuperset(drafts):
        raise progress.ProgressError('Un lote con borrador ya no está activo. Retira su borrador antes de cerrar.', 409)
    published = 0
    for packing in packings:
        version, rows = _baseline(packing)
        draft = drafts.get(str(packing.id))
        if draft and (draft['base_version'] != version or draft['packing_version'] != packing.version):
            raise progress.ProgressError(f'{packing.nombre}: cambió el packing list o el avance base. Revisa su borrador.', 409)
        if not any(row['included'] for row in rows):
            continue
        progress.execute(order.item, packing.id, dict(
            action='save' if version else 'initialize', confirmed=True,
            expected_version=version, packing_version=packing.version, date=day.isoformat(),
            retry_key=f'jornada:{uuid4().hex}', observation=f'Cierre de jornada del {day:%d/%m/%Y}.',
        ), actor, journal_moves=draft['moves'] if draft else [])
        published += 1
    if not published:
        raise progress.ProgressError('Importa un packing list con piezas antes de cerrar la jornada.', 409)
    db.session.add(BitacoraOT(ot_id=order.item, usuario_id=actor.id, usuario_nombre=actor.nombre,
        tipo='audit', mensaje=f'Cerró la jornada del {day:%d/%m/%Y}. Lotes publicados: {published}.'))


def change(order_id, payload, actor):
    order = _order(order_id, lock=True)
    if not isinstance(payload, dict):
        raise progress.ProgressError('Solicitud inválida.')
    day = progress.parse_date(payload.get('date'))
    action = payload.get('action')
    journal = db.session.get(ProductionDay, (order_id, day), populate_existing=True)
    if journal and journal.closed_at:
        if action == 'close':
            return read(order_id, day.isoformat())
        raise progress.ProgressError('La jornada de esta fecha ya está cerrada.', 409)
    if day != plant_day() and journal is None:
        raise progress.ProgressError('Solo se puede abrir una jornada nueva para hoy.', 409)
    version = journal.version if journal else 0
    if type(payload.get('expected_version')) is not int or payload['expected_version'] != version:
        raise progress.ProgressError('Otra persona actualizó la jornada. Recarga antes de continuar.', 409)
    drafts = dict(journal.drafts) if journal else {}
    if action == 'close':
        _close(order, day, drafts, actor)
        _store(order_id, day, journal, version, {}, closing_actor=actor)
    elif action in ('save', 'discard'):
        lot_id = payload.get('packing_id')
        if type(lot_id) is not int:
            raise progress.ProgressError('Selecciona un packing list.')
        if action == 'discard' and str(lot_id) in drafts:
            del drafts[str(lot_id)]
        elif action == 'save':
            _, packing = progress.context(order_id, lot_id, lock=True)
            if packing.archivado:
                raise progress.ProgressError('El packing list está archivado.', 409)
            base_version, rows = _baseline(packing)
            if (type(payload.get('base_version')) is not int or payload['base_version'] != base_version
                    or type(payload.get('packing_version')) is not int or payload['packing_version'] != packing.version):
                raise progress.ProgressError('Cambió el packing list o el avance. Recarga antes de guardar.', 409)
            moves = payload.get('moves')
            if not isinstance(moves, list) or not 1 <= len(moves) <= 5000:
                raise progress.ProgressError('El borrador debe contener entre 1 y 5000 movimientos.')
            if any(not isinstance(move, dict) or set(move) != {'id', 'from', 'to', 'quantity'} for move in moves):
                raise progress.ProgressError('El borrador contiene movimientos inválidos.')
            progress.apply_moves(rows, moves)
            drafts[str(lot_id)] = dict(base_version=base_version, packing_version=packing.version, moves=moves,
                                       saved_at=utc_now().isoformat() + 'Z')
        else:
            raise progress.ProgressError('El lote no tiene un borrador en esta jornada.', 404)
        _store(order_id, day, journal, version, drafts)
    else:
        raise progress.ProgressError('Acción de jornada inválida.')
    return read(order_id, day.isoformat())
