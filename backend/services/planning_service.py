"""Application rules for work-order and process planning.

Planning records intent only. Production execution, documentary commitments and
their original values remain separate sources of truth.
"""

from __future__ import annotations

from datetime import date
from decimal import Decimal, InvalidOperation, ROUND_HALF_UP

from db_config import db
from models.catalogo_ot import (
    CatalogoOT, OTPlanificacion, OTPlanProceso, PrioridadNivel,
)
from services import audit_trail
from services.process_plan import order_scope
from services.production_lifecycle import is_closed_state, lifecycle_state


class PlanningError(ValueError):
    def __init__(self, code, message, status=422, *, current_version=None):
        super().__init__(message)
        self.code = code
        self.status = status
        self.current_version = current_version


def _date(value, field, *, required=False):
    if value in (None, ''):
        if required:
            raise PlanningError('INVALID_PLAN', f'{field} es obligatorio.')
        return None
    if not isinstance(value, str):
        raise PlanningError('INVALID_PLAN', f'{field} debe usar AAAA-MM-DD.')
    try:
        return date.fromisoformat(value)
    except ValueError as exc:
        raise PlanningError('INVALID_PLAN', f'{field} debe usar AAAA-MM-DD.') from exc


def _decimal(value, field):
    if value in (None, ''):
        return None
    try:
        number = Decimal(str(value))
    except (InvalidOperation, TypeError, ValueError) as exc:
        raise PlanningError('INVALID_PLAN', f'{field} debe ser numérico.') from exc
    if not number.is_finite() or number < 0:
        raise PlanningError('INVALID_PLAN', f'{field} no puede ser negativo.')
    # OTPlanProceso.kg_planificados is NUMERIC(14,4). Check before quantizing
    # and again after rounding, which can cross the upper bound.
    maximum = Decimal('9999999999.9999')
    if number > maximum:
        raise PlanningError('INVALID_PLAN', f'{field} supera el máximo permitido.')
    number = number.quantize(Decimal('0.0001'), rounding=ROUND_HALF_UP)
    if number > maximum:
        raise PlanningError('INVALID_PLAN', f'{field} supera el máximo permitido.')
    return number


def _locked_order(order_id, expected_version):
    order = db.session.get(
        CatalogoOT, order_id, with_for_update=True, populate_existing=True,
    )
    if order is None or order.archivado:
        raise PlanningError('PLANNING_ORDER_NOT_FOUND', 'La OT no está disponible.', 404)
    if is_closed_state(lifecycle_state(order_id)):
        raise PlanningError('PLANNING_ORDER_CLOSED', 'La OT cerrada no admite cambios de planeamiento.', 409)
    if type(expected_version) is not int or expected_version < 1:
        raise PlanningError('INVALID_PLAN', 'expected_version debe ser un entero positivo.')
    current = int(order.version or 1)
    if expected_version != current:
        raise PlanningError(
            'PLANNING_VERSION_CONFLICT',
            'Otra persona modificó la OT. Recarga el planeamiento antes de guardar.',
            409, current_version=current,
        )
    return order


def _plan_row(order_id):
    row = OTPlanificacion.query.filter_by(ot_id=order_id).with_for_update().first()
    if row is None:
        row = OTPlanificacion(ot_id=order_id)
        db.session.add(row)
        db.session.flush()
    return row


def update_order_plan(order_id, payload, actor):
    order = _locked_order(order_id, payload.get('expected_version'))
    plan = _plan_row(order_id)
    start = _date(payload.get('plan_inicio_fabricacion'), 'plan_inicio_fabricacion')
    end = _date(payload.get('plan_termino_fabricacion'), 'plan_termino_fabricacion')
    dispatch = _date(payload.get('plan_despacho'), 'plan_despacho')
    if start and end and end < start:
        raise PlanningError('INVALID_PLAN', 'El término del plan no puede ser anterior al inicio.')
    priority = payload.get('prioridad_nivel')
    if type(priority) is not int or db.session.get(PrioridadNivel, priority) is None:
        raise PlanningError('INVALID_PRIORITY', 'Selecciona una prioridad válida.')

    before = {
        'plan_inicio_fabricacion': plan.plan_inicio_fabricacion,
        'plan_termino_fabricacion': plan.plan_termino_fabricacion,
        'plan_despacho': plan.plan_despacho,
        'prioridad_nivel': plan.prioridad_nivel,
    }
    after = {
        'plan_inicio_fabricacion': start,
        'plan_termino_fabricacion': end,
        'plan_despacho': dispatch,
        'prioridad_nivel': priority,
    }
    priority_changed = before['prioridad_nivel'] != priority
    reason = str(payload.get('motivo') or '').strip()
    if priority_changed and not reason:
        raise PlanningError('PLANNING_REASON_REQUIRED', 'Indica el motivo del cambio de prioridad.')
    if before == after:
        return plan, order

    plan.plan_inicio_fabricacion = start
    plan.plan_termino_fabricacion = end
    plan.plan_despacho = dispatch
    plan.prioridad_nivel = priority
    order.incrementar_version()
    audit_trail.record_change(
        'OT_PLAN_MODIFICADO', entidad_tipo='ot_planificacion', entidad_id=order_id,
        ot_id=order_id, before={k: v for k, v in before.items() if k != 'prioridad_nivel'},
        after={k: v for k, v in after.items() if k != 'prioridad_nivel'}, actor=actor,
    )
    if priority_changed:
        audit_trail.record_change(
            'OT_PRIORIDAD_CAMBIADA', entidad_tipo='ot_planificacion', entidad_id=order_id,
            ot_id=order_id, before={'prioridad_nivel': before['prioridad_nivel']},
            after={'prioridad_nivel': priority}, motivo=reason, actor=actor,
        )
    return plan, order


def reprogram_commitment(order_id, payload, actor):
    order = _locked_order(order_id, payload.get('expected_version'))
    plan = _plan_row(order_id)
    commitment = _date(payload.get('comp_termino_vigente'), 'comp_termino_vigente', required=True)
    reason = str(payload.get('motivo') or '').strip()
    if not reason:
        raise PlanningError('PLANNING_REASON_REQUIRED', 'Indica el motivo de la reprogramación.')
    before = {'comp_termino_vigente': plan.comp_termino_vigente}
    if before['comp_termino_vigente'] == commitment:
        return plan, order
    plan.comp_termino_vigente = commitment
    order.incrementar_version()
    audit_trail.record_change(
        'OT_REPROGRAMADA', entidad_tipo='ot_planificacion', entidad_id=order_id,
        ot_id=order_id, before=before,
        after={'comp_termino_vigente': commitment}, motivo=reason, actor=actor,
    )
    return plan, order


def replace_process_plan(order_id, payload, actor):
    order = _locked_order(order_id, payload.get('expected_version'))
    raw_items = payload.get('items')
    if not isinstance(raw_items, list):
        raise PlanningError('INVALID_PROCESS_PLAN', 'items debe ser una lista.')
    scope = {entry['process_id']: entry for entry in order_scope(order_id)}
    received = set()
    normalized = []
    for index, item in enumerate(raw_items):
        if not isinstance(item, dict) or type(item.get('process_id')) is not int:
            raise PlanningError('INVALID_PROCESS_PLAN', f'Proceso inválido en la fila {index + 1}.')
        process_id = item['process_id']
        if process_id in received:
            raise PlanningError('INVALID_PROCESS_PLAN', 'El plan contiene procesos duplicados.')
        if process_id not in scope:
            raise PlanningError('PROCESS_OUT_OF_ROUTE', 'El plan contiene un proceso fuera de la ruta de la OT.')
        received.add(process_id)
        start = _date(item.get('plan_inicio'), 'plan_inicio')
        end = _date(item.get('plan_fin'), 'plan_fin')
        if start and end and end < start:
            raise PlanningError('INVALID_PROCESS_PLAN', f'El término de {scope[process_id]["name"]} precede al inicio.')
        normalized.append((process_id, start, end, _decimal(item.get('kg_planificados'), 'kg_planificados')))

    existing = {
        row.proceso_id: row
        for row in OTPlanProceso.query.filter_by(ot_id=order_id).with_for_update().all()
    }
    before = {str(pid): row.to_dict() for pid, row in existing.items()}
    for process_id, start, end, kilograms in normalized:
        row = existing.pop(process_id, None)
        if start is None and end is None and kilograms is None:
            if row is not None:
                db.session.delete(row)
            continue
        if row is None:
            row = OTPlanProceso(ot_id=order_id, proceso_id=process_id)
            db.session.add(row)
        row.plan_inicio = start
        row.plan_fin = end
        row.kg_planificados = kilograms
    for row in existing.values():
        db.session.delete(row)
    db.session.flush()
    after = {
        str(row.proceso_id): row.to_dict()
        for row in OTPlanProceso.query.filter_by(ot_id=order_id).all()
    }
    if before == after:
        return order
    order.incrementar_version()
    audit_trail.record_change(
        'OT_PLAN_MODIFICADO', entidad_tipo='ot_plan_proceso', entidad_id=order_id,
        ot_id=order_id, before={'procesos': before}, after={'procesos': after}, actor=actor,
    )
    return order
