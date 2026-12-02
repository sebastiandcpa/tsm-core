"""One authoritative calculation for the table, bars, history and documents.

Quantities are exclusive. Operation progress is deliberately never converted into
this distribution. Decimal arithmetic uses the recorded total, not rounded units.
"""
from copy import deepcopy
from datetime import date
from decimal import Decimal
import hashlib
import json

from sqlalchemy import update
from db_config import db
from models.catalogo_ot import CatalogoOT
from models.produccion import ComponenteOT, PackingList
from models.packing_progress import PackingProgress, PackingProgressEvent, PackingSourceFile, ProductionDay
from utils.plant_time import plant_day
from utils.schema_capabilities import get_schema_capabilities

STATES = ('pending', 'enabled', 'process', 'ready', 'galvanized', 'complete')
LABELS = ('Pendiente', 'Habilitado', 'En proceso', 'Listo', 'Galvanizado', 'Completo')
GROUPS = (('pending', ('pending',)), ('fabrication', ('enabled', 'process')),
          ('ready', ('ready',)), ('galvanized', ('galvanized',)), ('complete', ('complete',)))
PRODUCTION_TRANSITIONS = {
    'pending': ('enabled', 'process'),
    'enabled': ('process', 'ready'),
    'process': ('ready',),
    'ready': ('galvanized', 'complete'),
    'galvanized': ('complete',),
    'complete': (),
}


class ProgressError(ValueError):
    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def context(order_id, pl_id, *, lock=False):
    packing = db.session.get(PackingList, pl_id, with_for_update=lock, populate_existing=lock)
    order = db.session.get(CatalogoOT, order_id)
    if not order or not packing or packing.ot_id != order_id:
        raise ProgressError('El packing list no pertenece a esta OT.', 404)
    return order, packing


def source_rows(packing):
    result = []
    for c in ComponenteOT.query.filter_by(pl_id=packing.id).order_by(ComponenteOT.id):
        perneria = (c.categoria == 'PERNERIA' or c.tipo in ('p_template', 'p_torre', 'perneria'))
        section = c.subcategoria if c.categoria == 'FABRICACION' and c.subcategoria in ('MASTILES', 'EEMM_CERCO') else None
        result.append(dict(id=str(c.id), code=c.marca, description=c.descripcion or '',
            location=c.ubicacion or '', profile=c.perfil or '', material=c.material or '',
            quantity=c.cantidad, weight=None if c.peso_total_kg is None else str(c.peso_total_kg),
            unit_weight=None if c.peso_unitario_kg is None else str(c.peso_unitario_kg), section=section,
            included=c.cantidad > 0, perneria=perneria,
            counts={s: c.cantidad if s == 'pending' else 0 for s in STATES}))
    return result


def summarize(rows):
    selected = [r for r in rows if r['included']]
    quantity = sum(r['quantity'] for r in selected)
    known = [r for r in selected if r['weight'] is not None]
    weight = sum((Decimal(r['weight']) for r in known), Decimal(0))
    states = {}
    for s in STATES:
        count = sum(r['counts'][s] for r in selected)
        kilograms = sum((Decimal(r['weight']) * r['counts'][s] / r['quantity'] for r in known), Decimal(0))
        states[s] = dict(quantity=count, weight=float(kilograms) if known else None,
            quantity_percent=float(Decimal(count) * 100 / quantity) if quantity else 0,
            weight_percent=float(kilograms * 100 / weight) if weight > 0 else None)
    groups = {}
    for name, members in GROUPS:
        count = sum(states[s]['quantity'] for s in members)
        # Recompute in Decimal rather than adding serialized floats.
        kilograms = sum((Decimal(r['weight']) * sum(r['counts'][s] for s in members) / r['quantity'] for r in known), Decimal(0))
        groups[name] = dict(quantity=count, weight=float(kilograms) if known else None,
            quantity_percent=float(Decimal(count) * 100 / quantity) if quantity else 0,
            weight_percent=float(kilograms * 100 / weight) if weight > 0 else None)
    return dict(codes=len(selected), quantity=quantity, weight=float(weight) if known else None,
        known_weight_codes=len(known), missing_weight_codes=len(selected) - len(known),
        missing_weight_quantity=quantity - sum(r['quantity'] for r in known),
        coverage_complete=len(known) == len(selected), states=states, groups=groups,
        fabrication_finished_quantity=sum(states[s]['quantity'] for s in ('ready', 'galvanized', 'complete')))


def order_packing_metrics(order_id):
    if not getattr(get_schema_capabilities(), 'supports_packing_progress', False):
        return None
    controls = PackingProgress.query.join(PackingList, PackingList.id == PackingProgress.pl_id).filter(
        PackingList.ot_id == order_id, PackingList.archivado.is_(False),
    )
    rows = [row for control in controls for row in control.rows]
    if not rows:
        return None
    summary = summarize(rows)
    return {
        'quantity': sum(summary['states'][state]['quantity_percent'] for state in ('ready', 'galvanized', 'complete'))
        if summary['quantity'] else None,
        'weight': sum(summary['states'][state]['weight_percent'] for state in ('ready', 'galvanized', 'complete'))
        if summary['weight'] else None,
    }


def order_packing_breakdowns(order_ids):
    """Distribución por estados (cantidad y peso) de todos los lotes vigentes de cada OT.

    Una sola consulta para la cola de Producción. Devuelve {ot_id: resumen} sólo para
    las OT que ya tienen avance de packing list.
    """
    ids = sorted({int(order_id) for order_id in order_ids})
    if not ids or not getattr(get_schema_capabilities(), 'supports_packing_progress', False):
        return {}
    controls = db.session.query(PackingProgress, PackingList.ot_id).join(
        PackingList, PackingList.id == PackingProgress.pl_id,
    ).filter(PackingList.ot_id.in_(ids), PackingList.archivado.is_(False)).all()
    rows_by_order = {}
    for control, order_id in controls:
        rows_by_order.setdefault(int(order_id), []).extend(control.rows or [])
    result = {}
    for order_id, rows in rows_by_order.items():
        summary = summarize(rows)
        if not summary['quantity']:
            continue
        result[order_id] = {
            'quantity': summary['quantity'], 'weight': summary['weight'],
            'coverage_complete': summary['coverage_complete'], 'groups': summary['groups'],
        }
    return result


def validate_counts(raw, quantity):
    if not isinstance(raw, dict) or set(raw) - set(STATES):
        raise ProgressError('La distribución contiene estados inválidos.')
    values = {s: raw.get(s, 0) for s in STATES if s != 'pending'}
    if any(type(v) is not int or v < 0 for v in values.values()):
        raise ProgressError('Las piezas deben ser cantidades enteras no negativas.')
    values['pending'] = quantity - sum(values.values())
    if values['pending'] < 0 or ('pending' in raw and (type(raw['pending']) is not int or raw['pending'] != values['pending'])):
        raise ProgressError('La suma de los seis estados debe coincidir con la cantidad total.')
    return {s: values[s] for s in STATES}


def apply_moves(rows, moves):
    by_id = {row['id']: row for row in rows}
    for move in moves:
        if not isinstance(move, dict):
            raise ProgressError('Movimiento inválido.')
        row_id = move.get('id')
        row = by_id.get(row_id) if isinstance(row_id, str) else None
        origin, destination, amount = move.get('from'), move.get('to'), move.get('quantity')
        if not row or not row['included'] or not isinstance(origin, str) or origin not in STATES:
            raise ProgressError('Selecciona un código incluido y su estado de origen.')
        if destination not in PRODUCTION_TRANSITIONS[origin]:
            raise ProgressError(f"{row['code']}: el destino no está permitido desde {LABELS[STATES.index(origin)]}.")
        if type(amount) is not int or not 0 < amount <= row['counts'][origin]:
            raise ProgressError(f"{row['code']}: ingresa una cantidad entera dentro del saldo disponible.")
        counts = dict(row['counts'])
        counts[origin] -= amount
        counts[destination] += amount
        row['counts'] = validate_counts(counts, row['quantity'])


def snapshot(control):
    return dict(rows=deepcopy(control.rows), client=control.client, packing_version=control.packing_version)


def diff_source(rows, source):
    before = {r['id']: r for r in rows}
    after = {r['id']: r for r in source}
    fields = ('code', 'description', 'location', 'profile', 'material', 'quantity', 'weight', 'unit_weight', 'perneria')

    def comparable(row, field):
        value = row[field]
        return Decimal(value) if field in ('weight', 'unit_weight') and value is not None else value

    return [dict(id=key, code=(after.get(key) or before[key])['code'],
                 before={f: before[key][f] for f in fields} if key in before else None,
                 after={f: after[key][f] for f in fields} if key in after else None)
            for key in dict.fromkeys([*before, *after])
            if key not in before or key not in after or any(
                comparable(before[key], field) != comparable(after[key], field) for field in fields)]


def _stamp(moment):
    return moment.isoformat() + 'Z'


def _event_change(event):
    """El cambio que registró un evento: el código que más piezas movió, de qué estado a cuál.

    Sin estado previo (distribución inicial) las piezas parten de Pendiente. Devuelve también
    cuántos códigos cambiaron, para decir «y N más».
    """
    before = {row['id']: row['counts'] for row in ((event.before or {}).get('rows') or [])}
    changed = []
    for row in (event.after or {}).get('rows') or []:
        old = before.get(row['id']) or {state: (row.get('quantity') or 0) if state == 'pending' else 0 for state in STATES}
        delta = {state: (row['counts'].get(state) or 0) - (old.get(state) or 0) for state in STATES}
        if any(delta.values()):
            source = min(STATES, key=lambda state: delta[state])
            target = max(STATES, key=lambda state: delta[state])
            moved = delta[target]
            if moved > 0 and delta[source] < 0:
                changed.append(dict(code=row['code'], **{'from': source, 'to': target, 'quantity': moved}))
    if not changed:
        return None
    main = max(changed, key=lambda item: item['quantity'])
    return dict(main, codes=len(changed))


def _draft_change(draft, rows):
    """El último movimiento del borrador, con el código de la fila."""
    moves = draft.get('moves') or []
    if not moves or not isinstance(moves[-1], dict):
        return None
    move = moves[-1]
    code = next((row['code'] for row in rows if row['id'] == move.get('id')), move.get('id'))
    return dict(code=code, **{'from': move.get('from'), 'to': move.get('to'), 'quantity': move.get('quantity')},
                codes=len({item.get('id') for item in moves if isinstance(item, dict)}))


def last_saved(order_id, pl_id, shown_event, *, include_draft=True, rows=()):
    """Cuándo se guardó por última vez el avance del lote: lo publicado y, si hay, el borrador abierto.

    ``shown_event`` es el evento que produjo lo que se está viendo (el último, o el del corte).
    Cada uno lleva su último cambio (código y estados). El borrador es de la jornada de la OT;
    el enlace compartido sólo muestra su fecha y hora.
    """
    published = dict(at=_stamp(shown_event.registered_at), date=shown_event.effective_date.isoformat(),
                     kind=shown_event.kind, user=shown_event.actor_name,
                     change=_event_change(shown_event)) if shown_event else None
    draft = None
    if include_draft and get_schema_capabilities().supports_production_days:
        key = str(pl_id)
        journal = next((day for day in ProductionDay.query.filter_by(ot_id=order_id, closed_at=None)
                        .order_by(ProductionDay.work_date.desc()) if key in (day.drafts or {})), None)
        if journal is not None:
            saved_at = journal.drafts[key].get('saved_at')
            draft = dict(at=saved_at if isinstance(saved_at, str) else _stamp(journal.updated_at),
                         date=journal.work_date.isoformat(), change=_draft_change(journal.drafts[key], rows))
    return dict(published=published, draft=draft)


def read(order_id, pl_id, as_of=None, *, include_source=True):
    order, packing = context(order_id, pl_id)
    control = db.session.get(PackingProgress, pl_id)
    source = source_rows(packing) if include_source or not control else []
    data = snapshot(control) if control else dict(rows=source, client=order.cliente or '', packing_version=packing.version)
    events = PackingProgressEvent.query.filter_by(pl_id=pl_id).filter(
        PackingProgressEvent.version <= (control.version if control else 0),
    ).order_by(PackingProgressEvent.version.desc()).all()
    exists_at_date = bool(control)
    shown_event = events[0] if events else None
    if as_of:
        cutoff = parse_date(as_of)
        event = next((e for e in events if e.effective_date <= cutoff), None)
        exists_at_date = event is not None
        shown_event = event
        data = deepcopy(event.after) if event else dict(rows=[], client='', packing_version=0)
    changes = diff_source(control.rows, source) if control and include_source else []
    scope_row = db.session.query(PackingSourceFile.scope).filter_by(
        pl_id=pl_id, packing_version=data['packing_version'],
    ).order_by(PackingSourceFile.id.desc()).first() if data['packing_version'] else None
    scope = scope_row.scope if scope_row else None
    units = scope.get('estructuras') if isinstance(scope, dict) and scope.get('base') in ('total', 'estructura') else None
    return dict(**data, version=control.version if control else 0, initialized=bool(control),
        exists_at_date=exists_at_date, current_packing_version=packing.version, as_of=as_of,
        structures=units if type(units) is int and 1 <= units <= 100000 else None,
        order=order.ot, packing_name=packing.nombre, site=packing.site or '',
        reconciliation=changes, summary=summarize(data['rows']),
        last_saved=last_saved(order.item, pl_id, shown_event, include_draft=not as_of,
                              rows=(control.rows if control else source)),
        history=[dict(id=e.id, version=e.version, kind=e.kind, date=e.effective_date.isoformat(),
            registered_at=e.registered_at.isoformat(), user=e.actor_name, observation=e.observation,
            before=e.before, after=e.after) for e in events])


def parse_date(raw):
    try:
        value = date.fromisoformat(raw)
    except (ValueError, TypeError):
        raise ProgressError('La fecha debe tener formato AAAA-MM-DD.') from None
    if value > plant_day():
        raise ProgressError('La fecha del avance no puede estar en el futuro.')
    return value


def execute(order_id, pl_id, payload, actor=None, *, share_link=None, journal_moves=None):
    if not isinstance(payload, dict):
        raise ProgressError('Solicitud inválida.')
    order, packing = context(order_id, pl_id, lock=True)
    if packing.archivado or order.archivado:
        raise ProgressError('La OT o el packing list está archivado.', 409)
    key = payload.get('retry_key')
    if not isinstance(key, str) or not 8 <= len(key) <= 100:
        raise ProgressError('Se requiere una clave de reintento válida.')
    # A retry of a plant command can arrive the following day. Its date is assigned by the server.
    fingerprint_payload = {k: v for k, v in payload.items() if k != 'date'} if share_link else payload
    fingerprint = hashlib.sha256(json.dumps(fingerprint_payload, sort_keys=True, ensure_ascii=False).encode()).hexdigest()
    prior = PackingProgressEvent.query.filter_by(pl_id=pl_id, retry_key=key).one_or_none()
    if prior:
        if prior.fingerprint != fingerprint or prior.share_link_id != (share_link.id if share_link else None):
            raise ProgressError('Esta clave de reintento corresponde a otra operación.', 409)
        return
    control = db.session.get(PackingProgress, pl_id)
    version = control.version if control else 0
    if type(payload.get('expected_version')) is not int or payload['expected_version'] != version:
        raise ProgressError('Otra persona modificó Avance. Recarga y revisa tus cambios.', 409)
    if payload.get('packing_version') != packing.version:
        raise ProgressError('El packing list cambió. Recarga y revisa el alcance.', 409)
    day = parse_date(payload.get('date'))
    last = PackingProgressEvent.query.filter_by(pl_id=pl_id).order_by(PackingProgressEvent.version.desc()).first()
    if last and day < last.effective_date:
        raise ProgressError('La fecha no puede preceder al último avance. Registra una corrección a la fecha vigente.', 409)
    observation = payload.get('observation', '')
    if not isinstance(observation, str) or len(observation) > 2000:
        raise ProgressError('La observación admite hasta 2000 caracteres.')
    action = payload.get('action')
    if journal_moves is None:
        if get_schema_capabilities().supports_production_days:
            journal = db.session.get(ProductionDay, (order_id, day))
            if journal and (journal.closed_at or action != 'reconcile'):
                raise ProgressError('Usa la jornada de Producción para registrar o consultar el corte de esta fecha.', 409)
    source = source_rows(packing)
    before = snapshot(control) if control else None
    rows = deepcopy(control.rows) if control else source
    changes = diff_source(rows, source) if control else []
    if action == 'initialize':
        if control or payload.get('confirmed') is not True or not source:
            raise ProgressError('Revisa y confirma la distribución inicial y su alcance.', 409)
    elif not control:
        raise ProgressError('Confirma primero la distribución inicial.', 409)
    elif action == 'reconcile':
        if payload.get('confirmed') is not True or not observation.strip():
            raise ProgressError('Confirma los cambios de alcance y explica la revisión.')
        old = {r['id']: r for r in rows}
        new = {r['id']: r for r in source}
        for key, r in old.items():
            if key not in new and any(r['counts'][s] for s in STATES if s != 'pending'):
                raise ProgressError(f"{r['code']}: no se puede retirar un código con avance. Revisa su distribución.", 409)
        rows = source
        for r in rows:
            if r['id'] in old:
                previous = old[r['id']]
                r['included'] = previous['included']
                r['counts'] = validate_counts({s: previous['counts'][s] for s in STATES if s != 'pending'}, r['quantity'])
    elif changes:
        raise ProgressError('Revisa y reconcilia los cambios del packing list antes de guardar avances.', 409)
    elif action not in ('save', 'move'):
        raise ProgressError('Acción de Avance inválida.')
    by_id = {r['id']: r for r in rows}
    patches = payload.get('rows', [])
    if not isinstance(patches, list) or len(patches) > len(rows):
        raise ProgressError('Las filas de la distribución son inválidas.')
    seen = set()
    for patch in patches:
        if not isinstance(patch, dict) or not isinstance(patch.get('id'), str) or patch['id'] not in by_id or patch['id'] in seen:
            raise ProgressError('Cada fila debe pertenecer al packing list y aparecer una sola vez.')
        seen.add(patch['id'])
        r = by_id[patch['id']]
        if 'included' in patch:
            if action not in ('initialize', 'reconcile') or type(patch['included']) is not bool:
                raise ProgressError('Cambia el alcance únicamente en una revisión confirmada.')
            r['included'] = patch['included']
        if 'counts' in patch:
            if share_link and not r['included']:
                raise ProgressError('El código está excluido de este control.')
            counts = validate_counts(patch['counts'], r['quantity'])
            if action != 'initialize':
                pending_decrease = r['counts']['pending'] - counts['pending']
                prepared_increase = sum(max(0, counts[s] - r['counts'][s]) for s in PRODUCTION_TRANSITIONS['pending'])
                if pending_decrease > prepared_increase:
                    raise ProgressError(f"{r['code']}: mueve las piezas pendientes a Habilitado o En proceso primero.")
            r['counts'] = counts
    if action == 'move':
        if patches:
            raise ProgressError('Un movimiento no puede contener otras distribuciones.')
        apply_moves(rows, [payload.get('move')])
    if journal_moves:
        apply_moves(rows, journal_moves)
    for r in rows:
        if r['included'] and r['quantity'] <= 0:
            raise ProgressError('Incluye únicamente códigos con una cantidad mayor que cero.')
        validate_counts(r['counts'], r['quantity'])
    if not any(r['included'] for r in rows):
        raise ProgressError('Incluye al menos un código en el control.')
    client = payload.get('client', control.client if control else order.cliente or '')
    if not isinstance(client, str) or len(client) > 250:
        raise ProgressError('El cliente admite hasta 250 caracteres.')
    after = dict(rows=rows, client=client.strip(), packing_version=packing.version)
    if control:
        updated = db.session.execute(update(PackingProgress).where(
            PackingProgress.pl_id == pl_id, PackingProgress.version == version,
        ).values(rows=rows, client=after['client'], packing_version=packing.version, version=version + 1))
        if updated.rowcount != 1:
            raise ProgressError('Guardado simultáneo detectado. Recarga y revisa.', 409)
    else:
        db.session.add(PackingProgress(pl_id=pl_id, version=1, **after))
    db.session.add(PackingProgressEvent(pl_id=pl_id, version=version + 1, retry_key=key,
        fingerprint=fingerprint, kind=action, effective_date=day, actor_id=actor.id if actor else None,
        share_link_id=share_link.id if share_link else None,
        actor_name=share_link.label if share_link else actor.nombre or actor.username,
        observation=observation.strip(), before=before, after=after))
    db.session.flush()
