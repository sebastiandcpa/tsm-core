"""Read models for the planning board and one work-order schedule."""

from __future__ import annotations

from datetime import timedelta

from sqlalchemy import or_, select

from db_config import db
from models.catalogo_ot import (
    BloqueoOT, OTOrigen, OTPlanificacion, OTPlanProceso, PrioridadNivel,
)
from read_models.order_read_model import get_order_summary, list_orders
from services.process_plan import process_plan
from utils.plant_time import plant_day


def _day(value):
    return value.isoformat() if value else None


def _risk(row, today):
    if row['standby']:
        return 'STANDBY'
    progress = row['progress']
    if progress >= 99.95:
        return 'COMPLETADA'
    start, end = row['plan_inicio_fabricacion'], row['plan_termino_fabricacion']
    if start is None or end is None:
        return 'SIN_PLAN'
    if today > end:
        return 'ATRASADA'
    real_start = row['fecha_inicio_real']
    if today > start and real_start is None:
        return 'ATRASADA'
    span = max((end - start).days + 1, 1)
    elapsed = min(max((today - start).days + 1, 0), span)
    expected = elapsed / span * 100
    return 'EN_RIESGO' if progress + 10 < expected else 'EN_PLAN'


def planning_orders(*, page=1, page_size=25, search=''):
    base = list_orders(page=page, page_size=page_size, search=search)
    ids = [item['id'] for item in base.items]
    plans = {
        row.ot_id: row for row in OTPlanificacion.query.filter(OTPlanificacion.ot_id.in_(ids)).all()
    } if ids else {}
    priorities = {row.nivel: row.to_dict() for row in PrioridadNivel.query.order_by(PrioridadNivel.nivel).all()}
    origins = {
        row.ot_id: row.comp_termino_original
        for row in OTOrigen.query.filter(OTOrigen.ot_id.in_(ids)).all()
    } if ids else {}
    standby_ids = set(db.session.execute(
        select(BloqueoOT.ot_id).where(BloqueoOT.ot_id.in_(ids), BloqueoOT.resuelto.is_(False))
    ).scalars().all()) if ids else set()
    today = plant_day()
    items = []
    for item in base.items:
        plan = plans.get(item['id'])
        priority_level = plan.prioridad_nivel if plan else 40
        row = {
            'id': item['id'], 'number': item['number'], 'client': item['client'],
            'description': item['description'], 'version': item.get('version'),
            'status': item['status'], 'progress': item['progress']['production'],
            'plan_inicio_fabricacion': plan.plan_inicio_fabricacion if plan else None,
            'plan_termino_fabricacion': plan.plan_termino_fabricacion if plan else None,
            'plan_despacho': plan.plan_despacho if plan else None,
            'comp_termino_original': origins.get(item['id']),
            'comp_termino_vigente': plan.comp_termino_vigente if plan else None,
            'prioridad': priorities.get(priority_level, {'nivel': priority_level, 'etiqueta': str(priority_level), 'tono': 'neutral'}),
            'fecha_inicio_real': item.get('fechas', {}).get('fecha_inicio_fabricacion_real'),
            'fecha_fin_real': item.get('fechas', {}).get('fecha_fin_fabricacion_real'),
            'standby': item['id'] in standby_ids,
        }
        row['risk'] = _risk(row, today)
        for key in ('plan_inicio_fabricacion', 'plan_termino_fabricacion', 'plan_despacho', 'comp_termino_original', 'comp_termino_vigente'):
            row[key] = _day(row[key])
        items.append(row)
    return {
        'items': items,
        'meta': {
            'page': base.page, 'page_size': base.page_size,
            'total': base.total, 'total_pages': base.total_pages,
        },
        'priorities': list(priorities.values()),
        'summary': {
            'total': base.total,
            'without_plan': sum(item['risk'] == 'SIN_PLAN' for item in items),
            'at_risk': sum(item['risk'] in {'ATRASADA', 'EN_RIESGO'} for item in items),
            'standby': sum(item['standby'] for item in items),
            'planned_kg': None,
        },
    }


def planning_order(order_id):
    order = get_order_summary(order_id)
    if order is None:
        return None
    plan = OTPlanificacion.query.filter_by(ot_id=order_id).first()
    priorities = [row.to_dict() for row in PrioridadNivel.query.order_by(PrioridadNivel.nivel).all()]
    return {
        'order': order,
        'version': order.get('version'),
        'plan': {
            'plan_inicio_fabricacion': _day(plan.plan_inicio_fabricacion) if plan else None,
            'plan_termino_fabricacion': _day(plan.plan_termino_fabricacion) if plan else None,
            'plan_despacho': _day(plan.plan_despacho) if plan else None,
            'comp_termino_vigente': _day(plan.comp_termino_vigente) if plan else None,
            'prioridad_nivel': plan.prioridad_nivel if plan else 40,
        },
        'priorities': priorities,
        'process_plan': process_plan(order_id),
    }


def planning_load(date_from, date_to):
    """Distribute planned process kilograms over calendar weeks.

    This is deliberately load, not capacity: a kilogram here is planned work
    taken from the OT process plan. No availability or throughput is inferred.
    """
    if date_to < date_from:
        raise ValueError('La fecha final no puede ser anterior a la inicial.')
    if (date_to - date_from).days > 180:
        raise ValueError('Consulta como máximo 181 días por vez.')

    rows = db.session.execute(
        select(OTPlanProceso).where(
            OTPlanProceso.plan_inicio.is_not(None),
            OTPlanProceso.plan_inicio <= date_to,
            or_(OTPlanProceso.plan_fin.is_(None), OTPlanProceso.plan_fin >= date_from),
        )
    ).scalars().all()
    order_ids = sorted({row.ot_id for row in rows})
    plans = {order_id: process_plan(order_id) for order_id in order_ids}
    kg_by_key = {
        (order_id, item['process_id']): float(item['kg'])
        for order_id, plan in plans.items() if plan
        for item in plan['items']
    }
    process_meta = {}
    buckets = {}
    cursor = date_from - timedelta(days=date_from.weekday())
    last_bucket = date_to - timedelta(days=date_to.weekday())
    while cursor <= last_bucket:
        buckets[cursor] = {}
        cursor += timedelta(days=7)

    for row in rows:
        plan = plans.get(row.ot_id)
        item = next(
            (entry for entry in (plan or {}).get('items', [])
             if entry['process_id'] == row.proceso_id),
            None,
        )
        if item is None:
            continue
        process_meta[row.proceso_id] = {
            'id': row.proceso_id, 'code': item['code'], 'name': item['name'],
            'order': item['order'],
        }
        start = row.plan_inicio
        end = row.plan_fin or start
        duration = max((end - start).days + 1, 1)
        daily_kg = kg_by_key.get((row.ot_id, row.proceso_id), 0.0) / duration
        day_cursor = max(start, date_from)
        clipped_end = min(end, date_to)
        while day_cursor <= clipped_end:
            week = day_cursor - timedelta(days=day_cursor.weekday())
            buckets[week][row.proceso_id] = buckets[week].get(row.proceso_id, 0.0) + daily_kg
            day_cursor += timedelta(days=1)

    processes = sorted(process_meta.values(), key=lambda item: (item['order'], item['code']))
    periods = []
    total = 0.0
    for week, values in buckets.items():
        rounded = {str(key): round(value, 1) for key, value in values.items()}
        period_total = round(sum(values.values()), 1)
        total += sum(values.values())
        periods.append({
            'start': week.isoformat(),
            'end': (week + timedelta(days=6)).isoformat(),
            'by_process': rounded,
            'total_kg': period_total,
        })
    return {
        'from': date_from.isoformat(), 'to': date_to.isoformat(),
        'bucket': 'week', 'processes': processes, 'periods': periods,
        'total_kg': round(total, 1),
        'method': 'Kg distribuidos uniformemente entre los días calendario del plan.',
    }
