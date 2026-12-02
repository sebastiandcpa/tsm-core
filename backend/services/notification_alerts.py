"""Alertas vigentes de la campana: condiciones actuales, calculadas al consultar.

No se guardan ni se «leen»: desaparecen cuando la condición deja de cumplirse
(la OT se cierra, la incidencia se resuelve, el periodo se aprueba, el
terminal vuelve). Lo único persistido es que un usuario ya **vio** una alerta
con cierta forma (``notificacion_alertas_vistas``), y eso sólo la saca del
contador.

Cada fuente se evalúa por separado. Una fuente que falla se informa como
``unavailable``: nunca se convierte en «no hay alertas».
"""

import hashlib
import json
import os
import time
from datetime import timedelta, timezone
from threading import Lock

from flask import current_app
from sqlalchemy import or_

from db_config import db
from models.catalogo_ot import CatalogoOT, CatalogoOTV5, OTOrigen
from models.notificacion import NotificacionAlertaVista, OTAvisoVencimiento, utc_now
from services import notification_catalog as catalog
from services import notification_service as notifications
from utils.plant_time import plant_day
from utils.clock import utc_now_aware


SEVERITY_RANK = {'critical': 0, 'warning': 1, 'info': 2}
#: Estados operacionales en los que ya no se recuerda el vencimiento.
DUE_EXCLUDED_STATES = ('CERRADA', 'CANCELADA')
#: Estado heredado de ``catalogo_ot`` que ya declara la OT terminada. Muchas
#: OT históricas sólo tienen éste y ninguna fila de ciclo de vida: sin esta
#: exclusión, todas aparecerían vencidas.
DUE_EXCLUDED_LEGACY_STATES = ('Terminado', 'Despachado', 'Anulado')
DEVICE_ERROR_STATUSES = ('UNREACHABLE', 'AUTH_FAILED', 'CLOCK_ERROR', 'SYNC_ERROR')


def _env_int(name, default, low, high):
    try:
        value = int(os.environ.get(name, str(default)))
    except (TypeError, ValueError):
        value = default
    return max(low, min(high, value))


def attendance_window_days():
    return _env_int('NOTIFICATIONS_ATTENDANCE_WINDOW_DAYS', 7, 1, 30)


def device_offline_seconds():
    return _env_int('NOTIFICATIONS_DEVICE_OFFLINE_SECONDS', 600, 60, 86400)


def cache_seconds():
    from utils.runtime_settings import local_operational_cache_allowed
    if not local_operational_cache_allowed():
        return 0
    return _env_int('NOTIFICATIONS_ALERT_CACHE_SECONDS', 60, 0, 3600)


def fingerprint(*parts):
    raw = json.dumps(parts, sort_keys=True, default=str)
    return hashlib.sha1(raw.encode('utf-8')).hexdigest()


def _alert(key, category, type_, severity, title, body, *, count=1, order=None,
           link=None, since=None, data=None, shape=()):
    return {
        'key': key,
        'category': category,
        'type': type_,
        'severity': severity,
        'title': title,
        'body': body,
        'count': count,
        'order': order,
        'link': link,
        'since': since,
        'fingerprint': fingerprint(type_, severity, *shape),
        'seen': False,
        'data': data or {},
    }


# ------------------------------------------------------------------ caché

_cache_lock = Lock()
_cache = {}


def reset_alert_cache():
    with _cache_lock:
        _cache.clear()


def _cached(name, compute):
    """Fuentes globales costosas: mismo resultado para todo usuario elegible.

    Sólo se guarda un resultado correcto; un fallo se vuelve a intentar.
    """
    ttl = cache_seconds()
    key = (name, plant_day().isoformat())
    if ttl:
        with _cache_lock:
            hit = _cache.get(key)
            if hit is not None and hit[0] > time.monotonic():
                return hit[1]
    value = compute()
    if ttl:
        with _cache_lock:
            _cache[key] = (time.monotonic() + ttl, value)
    return value


# ------------------------------------------------------------------ fuentes

def _day_text(value):
    return value.strftime('%d/%m/%Y')


def due_reminders(today=None):
    """OT cuyo Fin doc. está dentro de su anticipación o ya pasó."""
    today = today or plant_day()
    default_days = notifications.default_due_days()
    rows = (
        db.session.query(
            CatalogoOT.item, CatalogoOT.ot,
            OTOrigen.comp_termino_original, OTOrigen.comp_termino_incierto,
            CatalogoOTV5.estado_operacional,
            OTAvisoVencimiento.activo, OTAvisoVencimiento.dias,
        )
        .join(OTOrigen, OTOrigen.ot_id == CatalogoOT.item)
        .outerjoin(CatalogoOTV5, CatalogoOTV5.ot_id == CatalogoOT.item)
        .outerjoin(OTAvisoVencimiento, OTAvisoVencimiento.ot_id == CatalogoOT.item)
        .filter(
            CatalogoOT.archivado.is_(False),
            OTOrigen.comp_termino_original.is_not(None),
            or_(
                CatalogoOT.estado.is_(None),
                CatalogoOT.estado.not_in(DUE_EXCLUDED_LEGACY_STATES),
            ),
        )
        .all()
    )
    alerts = []
    for order_id, number, fin_doc, uncertain, state, enabled, days in rows:
        if state in DUE_EXCLUDED_STATES or enabled is False:
            continue
        lead = days if days is not None else default_days
        order = {'id': order_id, 'number': number}
        link = {'path': notifications.order_path(number), 'section': 'dates'}
        if today > fin_doc:
            late = (today - fin_doc).days
            alerts.append(_alert(
                f'order.due_reminder:{order_id}', 'order.due_reminder',
                'ORDER_OVERDUE', 'critical',
                f'OT {number} vencida',
                f'Fin doc. {_day_text(fin_doc)} · {late} día(s) de atraso',
                order=order, link=link,
                since=(fin_doc + timedelta(days=1)).isoformat(),
                data={'fin_doc': fin_doc.isoformat(), 'fin_doc_uncertain': bool(uncertain),
                      'days': late, 'state': 'OVERDUE'},
                shape=(fin_doc.isoformat(),),
            ))
        elif today >= fin_doc - timedelta(days=lead):
            remaining = (fin_doc - today).days
            alerts.append(_alert(
                f'order.due_reminder:{order_id}', 'order.due_reminder',
                'ORDER_DUE_SOON', 'warning',
                f'OT {number} por vencer',
                (
                    f'Fin doc. {_day_text(fin_doc)} · vence hoy' if remaining == 0
                    else f'Fin doc. {_day_text(fin_doc)} · faltan {remaining} día(s)'
                ),
                order=order, link=link,
                since=(fin_doc - timedelta(days=lead)).isoformat(),
                data={'fin_doc': fin_doc.isoformat(), 'fin_doc_uncertain': bool(uncertain),
                      'days': remaining, 'state': 'DUE_SOON'},
                shape=(fin_doc.isoformat(),),
            ))
    return alerts


def open_production_incidents():
    from models.produccion import IncidenciaProduccion

    rows = (
        db.session.query(
            IncidenciaProduccion.ot_id, CatalogoOT.ot,
            IncidenciaProduccion.severidad, IncidenciaProduccion.fecha_reporte,
        )
        .join(CatalogoOT, CatalogoOT.item == IncidenciaProduccion.ot_id)
        .filter(
            CatalogoOT.archivado.is_(False),
            IncidenciaProduccion.estado.in_(('ABIERTA', 'EN_REVISION')),
        )
        .all()
    )
    rank = {'BAJA': 0, 'MEDIA': 1, 'ALTA': 2, 'CRITICA': 3}
    by_order = {}
    for order_id, number, severity, reported in rows:
        entry = by_order.setdefault(order_id, {
            'number': number, 'open': 0, 'max': 'BAJA', 'since': reported,
        })
        entry['open'] += 1
        if rank.get(severity, 0) > rank.get(entry['max'], 0):
            entry['max'] = severity
        if reported is not None and (entry['since'] is None or reported < entry['since']):
            entry['since'] = reported
    alerts = []
    for order_id, entry in by_order.items():
        since = entry['since']
        if since is not None and since.tzinfo is not None:
            since = since.astimezone(timezone.utc).replace(tzinfo=None)
        alerts.append(_alert(
            f'production.incident:{order_id}', 'production.incident',
            'PRODUCTION_INCIDENTS_OPEN',
            'critical' if entry['max'] in ('ALTA', 'CRITICA') else 'warning',
            f'Incidencias abiertas en la OT {entry["number"]}',
            f'{entry["open"]} incidencia(s) sin resolver',
            count=entry['open'],
            order={'id': order_id, 'number': entry['number']},
            link={'path': notifications.order_path(entry['number']), 'section': 'incidents'},
            since=notifications.iso_instant(since),
            data={'open': entry['open'], 'max_severity': entry['max']},
            shape=(entry['open'], entry['max']),
        ))
    return alerts


def labor_differences():
    from services.labor_reconciliation import daily_differences

    def compute():
        work_date = plant_day() - timedelta(days=1)
        result = daily_differences(work_date, now=utc_now_aware())
        # Sólo conteos: ni nombres, ni horas, ni costos.
        return {
            'date': result['fecha'],
            'work_without_tareo': len(result['trabajo_sin_tareo']),
            'hours_without_assignment': len(result['horas_sin_asignacion']),
            'open_sessions': len(result['sesiones_abiertas']),
            'hours_on_closed_orders': len(result['horas_en_ot_cerrada']),
            'total': int(result['total']),
        }

    summary = _cached('labor_differences', compute)
    if not summary['total']:
        return []
    return [_alert(
        'production.labor_difference', 'production.labor_difference',
        'LABOR_DIFFERENCES', 'warning',
        'Diferencias entre producción y tareo',
        f'{summary["total"]} diferencia(s) del {summary["date"]}',
        count=summary['total'],
        link={'path': '/labor', 'section': None},
        since=summary['date'],
        data={key: value for key, value in summary.items() if key != 'total'},
        shape=(summary['date'], summary['total']),
    )]


def _attendance_summary():
    from services.attendance_reporting import history_report

    def compute():
        today = plant_day()
        window = attendance_window_days()
        start = today - timedelta(days=window)
        yesterday = today - timedelta(days=1)
        closed = history_report({
            'from': start.isoformat(), 'to': yesterday.isoformat(),
            'incidents': 'true', 'page_size': 1,
        })
        by_issue = {
            issue: count for issue, count in closed['summary']['issues'].items()
            if issue != 'INACTIVE_MARK' and count
        }
        inactive = history_report({
            'from': start.isoformat(), 'to': today.isoformat(),
            'incidents': 'true', 'issue': 'INACTIVE_MARK', 'page_size': 1,
        })
        return {
            'incidents': {
                'from': start.isoformat(), 'to': yesterday.isoformat(),
                'total': sum(by_issue.values()), 'by_issue': by_issue,
            },
            'inactive': {
                'from': start.isoformat(), 'to': today.isoformat(),
                'total': int(inactive['summary']['issues'].get('INACTIVE_MARK', 0)),
            },
        }

    return _cached('attendance_summary', compute)


def attendance_incidents():
    summary = _attendance_summary()['incidents']
    if not summary['total']:
        return []
    return [_alert(
        'attendance.incident', 'attendance.incident',
        'ATTENDANCE_INCIDENTS_PENDING', 'warning',
        'Incidencias de asistencia pendientes',
        f'{summary["total"]} incidencia(s) sin resolver',
        count=summary['total'],
        link={'path': '/attendance?attendance=incidents', 'section': None},
        since=summary['from'],
        data=summary,
        shape=(summary['total'], sorted(summary['by_issue'].items())),
    )]


def attendance_inactive_marks():
    summary = _attendance_summary()['inactive']
    if not summary['total']:
        return []
    return [_alert(
        'attendance.inactive_mark', 'attendance.inactive_mark',
        'ATTENDANCE_INACTIVE_MARKS', 'critical',
        'Marcación durante una baja',
        f'{summary["total"]} jornada(s) con marcación de personal dado de baja',
        count=summary['total'],
        link={'path': '/attendance?attendance=incidents', 'section': None},
        since=summary['from'],
        data=summary,
        shape=(summary['total'],),
    )]


GROUP_TEXT = {
    '': 'todo el personal', 'OFFICE_SAC': 'oficina SAC', 'OFFICE_GROUP': 'oficina grupo',
    'PRODUCTION': 'producción', 'GRATING': 'grating', 'UNASSIGNED': 'sin asignar',
}


def attendance_periods_in_review():
    from models.asistencia import AttendanceTimesheetPeriod

    rows = AttendanceTimesheetPeriod.query.filter_by(status='REVIEW').order_by(
        AttendanceTimesheetPeriod.starts_on.asc(), AttendanceTimesheetPeriod.id.asc(),
    ).all()
    return [
        _alert(
            f'attendance.period_review:{row.id}', 'attendance.period_review',
            'ATTENDANCE_PERIOD_IN_REVIEW', 'warning',
            'Periodo de tareo en revisión',
            f'{_day_text(row.starts_on)} – {_day_text(row.ends_on)} · '
            f'{GROUP_TEXT.get(row.attendance_group, row.attendance_group)}',
            link={'path': '/attendance?attendance=timesheet', 'section': None},
            since=notifications.iso_instant(row.updated_at),
            data={'period_id': row.id, 'from': row.starts_on.isoformat(),
                  'to': row.ends_on.isoformat(), 'group': row.attendance_group},
            shape=(row.id,),
        )
        for row in rows
    ]


def attendance_devices(now=None):
    from models.asistencia import AttendanceDevice

    now = now or utc_now()
    limit = device_offline_seconds()
    alerts = []
    for device in AttendanceDevice.query.filter_by(active=True).order_by(AttendanceDevice.id).all():
        if not device.ingest_token_hash:
            continue  # Todavía no emparejado: no es una caída.
        seen = device.last_seen_at or device.created_at
        silent = seen is None or (now - seen).total_seconds() > limit
        failing = device.agent_status in DEVICE_ERROR_STATUSES
        if not silent and not failing:
            continue
        type_ = 'ATTENDANCE_DEVICE_OFFLINE' if silent else 'ATTENDANCE_DEVICE_ERROR'
        alerts.append(_alert(
            f'attendance.device:{device.id}', 'attendance.device', type_, 'critical',
            f'Terminal {device.name} sin conexión' if silent
            else f'Terminal {device.name} con error',
            'El agente no reporta' if silent else f'Estado del agente: {device.agent_status}',
            link={'path': '/attendance?attendance=devices', 'section': None},
            since=notifications.iso_instant(
                seen if silent else (device.agent_reported_at or seen)
            ),
            data={'device_id': device.id, 'device_name': device.name,
                  'agent_status': device.agent_status,
                  'last_seen_at': notifications.iso_instant(device.last_seen_at)},
            shape=(device.agent_status,),
        ))
    return alerts


#: Categoría -> fuente. Una categoría con alerta vigente tiene exactamente una.
SOURCES = {
    'order.due_reminder': due_reminders,
    'production.incident': open_production_incidents,
    'production.labor_difference': labor_differences,
    'attendance.incident': attendance_incidents,
    'attendance.inactive_mark': attendance_inactive_marks,
    'attendance.period_review': attendance_periods_in_review,
    'attendance.device': attendance_devices,
}

#: Ruta del enlace -> permiso que la abre. Sin él, el enlace se omite.
LINK_PERMISSIONS = {
    '/labor': 'production.labor.view',
    '/attendance?attendance=incidents': 'attendance.view',
    '/attendance?attendance=timesheet': 'attendance.view',
    '/attendance?attendance=devices': 'attendance.devices.manage',
}


def alerts_for(user, *, category=None):
    """``(alertas, fuentes)`` visibles para el usuario, ya filtradas."""
    overrides = notifications.user_overrides(user.id)
    seen = {
        row.alerta_clave: row.huella
        for row in NotificacionAlertaVista.query.filter_by(usuario_id=user.id).all()
    }
    alerts, sources = [], []
    for key, source in SOURCES.items():
        definition = catalog.get(key)
        if category is not None and key != category:
            continue
        if not definition.eligible(user):
            continue
        # Sin interés en ninguna OT ni en el global: no hace falta calcularla.
        if not definition.mandatory(user) and not any(
            notifications.wants(user, definition, ot_id, overrides)
            for ot_id in {None} | {ot for (cat, ot) in overrides if cat == key}
        ):
            sources.append({'source': key, 'status': 'ok'})
            continue
        try:
            produced = source()
        except Exception as error:  # noqa: BLE001 - se informa, no se oculta
            db.session.rollback()
            current_app.logger.exception(
                'notification_alert_source_failed source=%s exception_type=%s',
                key, type(error).__name__,
            )
            sources.append({
                'source': key, 'status': 'unavailable', 'code': 'SOURCE_UNAVAILABLE',
                'message': 'No se pudo calcular este aviso en este momento.',
            })
            continue
        sources.append({'source': key, 'status': 'ok'})
        for alert in produced:
            order_id = (alert.get('order') or {}).get('id')
            if not notifications.wants(user, definition, order_id, overrides):
                continue
            alert = dict(alert)
            link = alert.get('link')
            required = LINK_PERMISSIONS.get((link or {}).get('path'))
            if required and not user.has_permission(required):
                alert['link'] = None
            alert['seen'] = seen.get(alert['key']) == alert['fingerprint']
            alerts.append(alert)
    alerts.sort(key=lambda item: (SEVERITY_RANK.get(item['severity'], 9), str(item['since'] or '')))
    return alerts, sources


def mark_seen(user, items):
    if not isinstance(items, list) or not items or len(items) > 200:
        raise notifications.NotificationError(
            'INVALID_REQUEST', 'Indica entre 1 y 200 alertas.', 400,
        )
    eligible = catalog.eligible_keys(user)
    updated = 0
    now = utc_now()
    for item in items:
        if not isinstance(item, dict):
            raise notifications.NotificationError('INVALID_REQUEST', 'Alerta no válida.', 400)
        key, huella = item.get('key'), item.get('fingerprint')
        if not isinstance(key, str) or not isinstance(huella, str) or not (
            0 < len(key) <= 120 and 0 < len(huella) <= 64
        ):
            raise notifications.NotificationError('INVALID_REQUEST', 'Alerta no válida.', 400)
        if key.split(':', 1)[0] not in eligible:
            continue
        row = db.session.get(NotificacionAlertaVista, (user.id, key))
        if row is None:
            row = NotificacionAlertaVista(usuario_id=user.id, alerta_clave=key)
            db.session.add(row)
        row.huella = huella
        row.visto_en = now
        updated += 1
    db.session.flush()
    return updated
